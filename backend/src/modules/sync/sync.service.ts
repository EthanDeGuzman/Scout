import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SchedulerRegistry } from '@nestjs/schedule';
import {
  EMAILS_SYNCED,
  EmailsSyncedEvent,
} from '../../common/events/emails-synced.event';
import { ErrorCode } from '../../common/errors/error-code.enum';
import { OutlookReconnectRequiredException } from '../../common/errors/outlook-reconnect-required.exception';
import { EnvironmentVariables } from '../../config/env.validation';
import { GraphRequestError } from '../../integrations/microsoft-graph/graph-request.error';
import { GraphTokenSource } from '../../integrations/microsoft-graph/graph-token-source';
import { MAIL_SOURCE } from '../../integrations/microsoft-graph/mail-source';
import { MicrosoftAccountStatus } from '../auth/microsoft-account-status.enum';
import { MicrosoftAccountsRepository } from '../auth/microsoft-accounts.repository';
import { MsalService } from '../auth/msal.service';
import { EmailsService } from '../emails/emails.service';
import { SyncStatusResponseDto } from './dto/sync-status-response.dto';
import { SyncRepository } from './sync.repository';
import type { MailSource } from '../../integrations/microsoft-graph/mail-source';

const INTERVAL_NAME = 'inbox-sync';
const REQUEST_COOLDOWN_MS = 10_000;
const MAX_PAGES = 500;
/** Most missing emails the reconcile asks Graph about in one sync. */
const MAX_CONFIRMATIONS = 50;
/** Graph returns at most this many messages for a filtered delta query. */
const FILTERED_DELTA_CAP = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface SyncResult {
  deltaLink: string;
  created: number;
  updated: number;
  removed: number;
  received: number;
}

@Injectable()
export class SyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SyncService.name);
  private readonly running = new Set<string>();
  private readonly lastRequestedAt = new Map<string, number>();

  constructor(
    private readonly repository: SyncRepository,
    private readonly emails: EmailsService,
    private readonly accounts: MicrosoftAccountsRepository,
    private readonly msal: MsalService,
    @Inject(MAIL_SOURCE) private readonly mail: MailSource,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly events: EventEmitter2,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.repository.resetInterrupted();

    const minutes = this.config.get('SYNC_INTERVAL_MINUTES', { infer: true });
    if (minutes > 0) {
      const handle = setInterval(
        () => void this.syncEveryone(),
        minutes * 60_000,
      );
      this.scheduler.addInterval(INTERVAL_NAME, handle);
    }
  }

  onModuleDestroy(): void {
    if (this.scheduler.doesExist('interval', INTERVAL_NAME)) {
      this.scheduler.deleteInterval(INTERVAL_NAME);
    }
  }

  /** POST /sync: starts a sync in the background and returns the current status. */
  async requestSync(userId: string): Promise<SyncStatusResponseDto> {
    await this.start(userId, true);
    return this.getStatus(userId);
  }

  async getStatus(userId: string): Promise<SyncStatusResponseDto> {
    return (
      (await this.repository.find(userId)) ?? {
        status: 'NEVER',
        lastSyncedAt: null,
        lastError: null,
        lastErrorCode: null,
      }
    );
  }

  private async start(userId: string, manual: boolean): Promise<void> {
    if (this.running.has(userId)) {
      throw new ConflictException('A sync is already running');
    }
    if (manual) this.enforceCooldown(userId);

    // Claim the user before any await, so two requests can't both get through.
    this.running.add(userId);
    let deltaLink: string | null;
    try {
      const account = await this.accounts.find(userId);
      if (!account || account.status !== MicrosoftAccountStatus.CONNECTED) {
        throw new OutlookReconnectRequiredException();
      }
      const state = await this.repository.tryStart(userId);
      if (!state) throw new ConflictException('A sync is already running');
      deltaLink = state.deltaLink;
    } catch (error) {
      this.running.delete(userId);
      throw error;
    }

    void this.run(userId, deltaLink); // run() never rejects
  }

  private enforceCooldown(userId: string): void {
    const now = Date.now();
    const last = this.lastRequestedAt.get(userId);
    if (last !== undefined && now - last < REQUEST_COOLDOWN_MS) {
      throw new HttpException(
        'Sync was requested too recently. Try again in a few seconds',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.lastRequestedAt.set(userId, now);
  }

  private async run(userId: string, deltaLink: string | null): Promise<void> {
    const clientRequestId = randomUUID(); // ties this sync's Graph calls together
    try {
      const result = await this.syncInbox(userId, deltaLink, clientRequestId);
      const fixed = await this.reconcile(userId, clientRequestId);
      await this.repository.markSuccess(userId, result.deltaLink);
      this.logger.log(
        `Sync finished: ${result.created} new, ${result.updated} updated, ${result.removed} removed; reconcile fixed ${fixed.updated} read flags and removed ${fixed.removed} (client-request-id ${clientRequestId})`,
      );
      this.events.emit(
        EMAILS_SYNCED,
        new EmailsSyncedEvent(userId, result.created),
      );
    } catch (error) {
      const { code, message } = this.describe(error);
      this.logger.error(
        `Sync failed (${code}, client-request-id ${clientRequestId}): ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      try {
        await this.repository.markFailed(userId, message, code);
      } catch {
        this.logger.error('Could not record the sync failure');
      }
    } finally {
      this.running.delete(userId);
    }
  }

  /**
   * Graph's delta did not report read-state changes for a personal account, so
   * after each sync we compare the lookback window with Outlook's current list.
   * A failure here is logged and retried next sync: the delta result still stands.
   */
  private async reconcile(
    userId: string,
    clientRequestId: string,
  ): Promise<{ updated: number; removed: number }> {
    const fixed = { updated: 0, removed: 0 };
    try {
      const lookbackDays = this.config.get('SYNC_LOOKBACK_DAYS', {
        infer: true,
      });
      const since = new Date(Date.now() - lookbackDays * DAY_MS);
      const tokens = this.msal.forUser(userId);
      const states = await this.mail.listStates(tokens, since, clientRequestId);

      fixed.updated = await this.emails.updateReadFlags(userId, states);

      // A paged list can skip a message that still exists, so a missing email
      // is only a suspect. Graph confirms each one before we delete anything.
      const missing = await this.emails.findMissing(
        userId,
        since,
        states.map((s) => s.graphMessageId),
      );
      if (missing.length > MAX_CONFIRMATIONS) {
        this.logger.warn(
          `${missing.length} emails are missing from Outlook's list. Checking ${MAX_CONFIRMATIONS} now, the rest next sync`,
        );
      }
      if (missing.length > 0) {
        const gone = await this.mail.confirmGone(
          tokens,
          missing.slice(0, MAX_CONFIRMATIONS),
          clientRequestId,
        );
        fixed.removed = await this.emails.removeSynced(userId, gone);
      }
    } catch (error) {
      this.logger.warn(
        `Reconcile stopped early (client-request-id ${clientRequestId}): ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
    return fixed;
  }

  /** Delta sync. If Graph says the saved link expired, start over with a full sync. */
  private async syncInbox(
    userId: string,
    deltaLink: string | null,
    clientRequestId: string,
  ): Promise<SyncResult> {
    const tokens = this.msal.forUser(userId);
    try {
      return await this.pull(userId, tokens, deltaLink, clientRequestId);
    } catch (error) {
      if (
        deltaLink !== null &&
        error instanceof GraphRequestError &&
        error.isDeltaExpired
      ) {
        this.logger.warn('Saved delta link expired, running a full sync');
        await this.repository.clearDeltaLink(userId);
        return this.pull(userId, tokens, null, clientRequestId);
      }
      throw error;
    }
  }

  /** Follows nextLinks until Graph returns a deltaLink. `startLink` null = full sync. */
  private async pull(
    userId: string,
    tokens: GraphTokenSource,
    startLink: string | null,
    clientRequestId: string,
  ): Promise<SyncResult> {
    const lookbackDays = this.config.get('SYNC_LOOKBACK_DAYS', { infer: true });
    const since = new Date(Date.now() - lookbackDays * DAY_MS);
    const result: SyncResult = {
      deltaLink: '',
      created: 0,
      updated: 0,
      removed: 0,
      received: 0,
    };

    let link = startLink;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await this.mail.fetchPage(tokens, link, {
        since,
        clientRequestId,
      });

      this.logger.debug(
        `${startLink === null ? 'Full' : 'Delta'} sync page ${page}: ${batch.messages.length} messages, ${batch.removedIds.length} removed, ${batch.nextLink ? 'more pages to come' : 'last page'}`,
      );

      // Removals first: if a page lists the same id both ways, keeping the email
      // is the safer mistake.
      result.removed += await this.emails.removeSynced(
        userId,
        batch.removedIds,
      );
      const saved = await this.emails.saveSynced(userId, batch.messages);
      result.created += saved.created;
      result.updated += saved.updated;
      result.received += batch.messages.length;

      if (batch.nextLink) {
        link = batch.nextLink;
        continue;
      }
      if (!batch.deltaLink) {
        throw new Error('Graph returned neither a nextLink nor a deltaLink');
      }
      if (startLink === null && result.received >= FILTERED_DELTA_CAP) {
        this.logger.warn(
          `The full sync returned ${result.received} messages, which reaches Graph's ${FILTERED_DELTA_CAP}-message limit for filtered queries. Older emails in the window may be missing`,
        );
      }
      result.deltaLink = batch.deltaLink;
      return result;
    }
    throw new Error(`Graph returned more than ${MAX_PAGES} pages`);
  }

  /** The interval tick: sync every user whose Outlook login works. */
  private async syncEveryone(): Promise<void> {
    try {
      for (const userId of await this.accounts.findConnectedUserIds()) {
        try {
          await this.start(userId, false);
        } catch (error) {
          this.logger.warn(
            `Interval sync skipped: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        }
      }
    } catch {
      this.logger.error('Interval sync could not list connected users');
    }
  }

  /** What we store and show. Never raw errors: they can hold SQL or internals. */
  private describe(error: unknown): { code: ErrorCode; message: string } {
    if (error instanceof OutlookReconnectRequiredException) {
      return {
        code: ErrorCode.OUTLOOK_RECONNECT_REQUIRED,
        message: 'Outlook needs to be reconnected',
      };
    }
    if (error instanceof GraphRequestError) {
      return { code: ErrorCode.UPSTREAM_ERROR, message: error.message };
    }
    return {
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Sync failed unexpectedly',
    };
  }
}
