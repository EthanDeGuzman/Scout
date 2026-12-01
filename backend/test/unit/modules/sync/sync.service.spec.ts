import { ConflictException, HttpException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SchedulerRegistry } from '@nestjs/schedule';
import { ErrorCode } from '../../../../src/common/errors/error-code.enum';
import { OutlookReconnectRequiredException } from '../../../../src/common/errors/outlook-reconnect-required.exception';
import {
  EMAILS_SYNCED,
  EmailsSyncedEvent,
} from '../../../../src/common/events/emails-synced.event';
import { EnvironmentVariables } from '../../../../src/config/env.validation';
import { GraphRequestError } from '../../../../src/integrations/microsoft-graph/graph-request.error';
import {
  MailMessage,
  MailPage,
} from '../../../../src/integrations/microsoft-graph/mail-source';
import { MicrosoftAccountStatus } from '../../../../src/modules/auth/microsoft-account-status.enum';
import { MicrosoftAccountsRepository } from '../../../../src/modules/auth/microsoft-accounts.repository';
import { MsalService } from '../../../../src/modules/auth/msal.service';
import { EmailsService } from '../../../../src/modules/emails/emails.service';
import { SyncRepository } from '../../../../src/modules/sync/sync.repository';
import { SyncService } from '../../../../src/modules/sync/sync.service';

const USER = 'user-1';
const DELTA_LINK = 'https://graph.microsoft.com/v1.0/me/delta?$deltatoken=old';
const NEW_DELTA_LINK =
  'https://graph.microsoft.com/v1.0/me/delta?$deltatoken=new';
const NEXT_LINK = 'https://graph.microsoft.com/v1.0/me/delta?$skiptoken=p2';
const NOW = new Date('2026-06-15T12:00:00Z').getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

const message = (id: string): MailMessage => ({
  graphMessageId: id,
  conversationId: null,
  subject: `Subject ${id}`,
  senderName: null,
  senderAddress: 'sender@example.com',
  toAddresses: null,
  bodyText: 'Body',
  receivedAt: '2026-06-14T10:00:00Z',
  isRead: false,
});

const page = (overrides: Partial<MailPage> = {}): MailPage => ({
  messages: [],
  removedIds: [],
  nextLink: null,
  deltaLink: NEW_DELTA_LINK,
  ...overrides,
});

/** A promise we resolve by hand, to hold a sync open. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** Lets every already-resolved fake finish. The background run needs this. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

describe('SyncService', () => {
  const repository = {
    find: jest.fn(),
    tryStart: jest.fn(),
    markSuccess: jest.fn(),
    markFailed: jest.fn(),
    clearDeltaLink: jest.fn(),
    resetInterrupted: jest.fn(),
  };
  const emails = {
    saveSynced: jest.fn(),
    removeSynced: jest.fn(),
    updateReadFlags: jest.fn(),
    findMissing: jest.fn(),
  };
  const accounts = { find: jest.fn(), findConnectedUserIds: jest.fn() };
  const forUser = jest.fn();
  const fetchPage = jest.fn();
  const listStates = jest.fn();
  const confirmGone = jest.fn();
  const emit = jest.fn();
  const scheduler = {
    addInterval: jest.fn(),
    deleteInterval: jest.fn(),
    doesExist: jest.fn(),
  };
  const tokens = { getAccessToken: jest.fn() };
  let settings: Record<string, number>;
  let now: number;
  let service: SyncService;
  let warn: jest.SpyInstance;
  let errorLog: jest.SpyInstance;
  let debug: jest.SpyInstance;

  const build = () =>
    new SyncService(
      repository as unknown as SyncRepository,
      emails as unknown as EmailsService,
      accounts as unknown as MicrosoftAccountsRepository,
      { forUser } as unknown as MsalService,
      { fetchPage, listStates, confirmGone },
      {
        get: (key: string) => settings[key],
      } as unknown as ConfigService<EnvironmentVariables, true>,
      { emit } as unknown as EventEmitter2,
      scheduler as unknown as SchedulerRegistry,
    );

  /** The arguments of the nth fetchPage call. */
  const callArgs = (n: number) => (fetchPage.mock.calls as unknown[][])[n];
  /** The link or null each fetchPage call started from. */
  const cursors = () =>
    (fetchPage.mock.calls as unknown[][]).map((call) => call[1]);

  /** Requests a sync and waits for the background run to finish. */
  const syncAndWait = async () => {
    await service.requestSync(USER);
    await settle();
  };

  beforeEach(() => {
    jest.resetAllMocks();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    debug = jest.spyOn(Logger.prototype, 'debug').mockImplementation();

    now = NOW;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    settings = { SYNC_LOOKBACK_DAYS: 30, SYNC_INTERVAL_MINUTES: 0 };

    accounts.find.mockResolvedValue({
      homeAccountId: 'h',
      encryptedTokenCache: 'x',
      status: MicrosoftAccountStatus.CONNECTED,
    });
    repository.tryStart.mockResolvedValue({ deltaLink: null });
    repository.find.mockResolvedValue({
      status: 'RUNNING',
      lastSyncedAt: null,
      lastError: null,
      lastErrorCode: null,
    });
    forUser.mockReturnValue(tokens);
    fetchPage.mockResolvedValue(page());
    emails.saveSynced.mockResolvedValue({ created: 0, updated: 0 });
    emails.removeSynced.mockResolvedValue(0);
    listStates.mockResolvedValue([]);
    emails.updateReadFlags.mockResolvedValue(0);
    emails.findMissing.mockResolvedValue([]);
    confirmGone.mockResolvedValue([]);
    service = build();
  });

  afterEach(() => jest.restoreAllMocks());

  describe('reconcile after the delta pull', () => {
    const states = [{ graphMessageId: 'a', isRead: true }];
    const since = () => new Date(NOW - 30 * 24 * 60 * 60 * 1000);
    /** Every id passed to removeSynced, from the delta pull and the reconcile. */
    const removedIds = () =>
      (emails.removeSynced.mock.calls as [string, string[]][]).flatMap(
        (call) => call[1],
      );

    it("lists Outlook's states for the lookback window and fixes read flags", async () => {
      listStates.mockResolvedValue(states);

      await syncAndWait();

      expect(listStates).toHaveBeenCalledTimes(1);
      expect(listStates.mock.calls[0]).toEqual([
        tokens,
        since(),
        expect.any(String),
      ]);
      expect(emails.updateReadFlags).toHaveBeenCalledWith(USER, states);
    });

    it('asks which emails are missing from that list', async () => {
      listStates.mockResolvedValue(states);

      await syncAndWait();

      expect(emails.findMissing).toHaveBeenCalledWith(USER, since(), ['a']);
    });

    it('deletes only the emails Graph confirms are gone', async () => {
      emails.findMissing.mockResolvedValue(['x', 'y']);
      confirmGone.mockResolvedValue(['x']);

      await syncAndWait();

      expect((confirmGone.mock.calls as unknown[][])[0][1]).toEqual(['x', 'y']);
      expect(emails.removeSynced).toHaveBeenCalledWith(USER, ['x']);
    });

    it('keeps an email that Graph says still exists', async () => {
      emails.findMissing.mockResolvedValue(['skipped-by-paging']);
      confirmGone.mockResolvedValue([]);

      await syncAndWait();

      expect(emails.removeSynced).toHaveBeenCalledWith(USER, []);
    });

    it('checks at most 50 missing emails per sync and warns about the rest', async () => {
      const ids = Array.from({ length: 80 }, (_, i) => `m${i}`);
      emails.findMissing.mockResolvedValue(ids);

      await syncAndWait();

      expect((confirmGone.mock.calls as unknown[][])[0][1]).toEqual(
        ids.slice(0, 50),
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('80 emails are missing'),
      );
    });

    it('runs after the delta pull, not before', async () => {
      const order: string[] = [];
      fetchPage.mockImplementation(() => {
        order.push('delta');
        return Promise.resolve(page());
      });
      listStates.mockImplementation(() => {
        order.push('states');
        return Promise.resolve([]);
      });

      await syncAndWait();

      expect(order).toEqual(['delta', 'states']);
    });

    it('does not fail the sync when the list call fails', async () => {
      listStates.mockRejectedValue(new Error('boom'));

      await syncAndWait();

      expect(repository.markSuccess).toHaveBeenCalledTimes(1);
      expect(repository.markFailed).not.toHaveBeenCalled();
      expect(removedIds()).toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Reconcile stopped early'),
      );
    });

    it('deletes nothing when the confirmation call fails', async () => {
      emails.findMissing.mockResolvedValue(['x']);
      confirmGone.mockRejectedValue(new Error('boom'));

      await syncAndWait();

      expect(removedIds()).toEqual([]);
      expect(repository.markSuccess).toHaveBeenCalledTimes(1);
    });

    it('does not fail the sync when saving fails', async () => {
      emails.updateReadFlags.mockRejectedValue(new Error('db down'));

      await syncAndWait();

      expect(repository.markSuccess).toHaveBeenCalledTimes(1);
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it('does not run when the delta pull fails', async () => {
      fetchPage.mockRejectedValue(new Error('boom'));

      await syncAndWait();

      expect(listStates).not.toHaveBeenCalled();
      expect(repository.markFailed).toHaveBeenCalledTimes(1);
    });
  });

  describe('a full first sync', () => {
    it('starts without a delta link and asks for the lookback window only', async () => {
      await syncAndWait();

      expect(fetchPage).toHaveBeenCalledTimes(1);
      const [source, cursor, options] = fetchPage.mock.calls[0] as [
        unknown,
        string | null,
        { since: Date; clientRequestId: string },
      ];
      expect(source).toBe(tokens);
      expect(cursor).toBeNull();
      expect(options.since.getTime()).toBe(NOW - 30 * DAY_MS);
      expect(options.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('saves the new delta link and reports success', async () => {
      await syncAndWait();

      expect(repository.markSuccess).toHaveBeenCalledWith(USER, NEW_DELTA_LINK);
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it('returns right away with the current status, before the sync finishes', async () => {
      fetchPage.mockReturnValue(new Promise(() => undefined)); // never ends

      const status = await service.requestSync(USER);

      expect(status.status).toBe('RUNNING');
      expect(repository.markSuccess).not.toHaveBeenCalled();
    });

    it('uses the lookback setting', async () => {
      settings.SYNC_LOOKBACK_DAYS = 7;

      await syncAndWait();

      const options = callArgs(0)[2] as { since: Date };
      expect(options.since.getTime()).toBe(NOW - 7 * DAY_MS);
    });

    it('gives every request of one sync the same client-request-id', async () => {
      fetchPage
        .mockResolvedValueOnce(page({ nextLink: NEXT_LINK, deltaLink: null }))
        .mockResolvedValueOnce(page());

      await syncAndWait();

      const ids = (fetchPage.mock.calls as unknown[][]).map(
        (c) => (c[2] as { clientRequestId: string }).clientRequestId,
      );
      expect(ids).toHaveLength(2);
      expect(ids[0]).toBe(ids[1]);
    });
  });

  describe('a delta sync', () => {
    it('continues from the saved delta link', async () => {
      repository.tryStart.mockResolvedValue({ deltaLink: DELTA_LINK });

      await syncAndWait();

      expect(callArgs(0)[1]).toBe(DELTA_LINK);
      expect(repository.markSuccess).toHaveBeenCalledWith(USER, NEW_DELTA_LINK);
    });
  });

  describe('logging', () => {
    it('logs each page as a full or a delta sync, with counts only', async () => {
      fetchPage
        .mockResolvedValueOnce(
          page({
            messages: [message('a')],
            nextLink: NEXT_LINK,
            deltaLink: null,
          }),
        )
        .mockResolvedValueOnce(page({ removedIds: ['x'] }));

      await syncAndWait();

      expect(debug).toHaveBeenCalledWith(
        'Full sync page 1: 1 messages, 0 removed, more pages to come',
      );
      expect(debug).toHaveBeenCalledWith(
        'Full sync page 2: 0 messages, 1 removed, last page',
      );
    });

    it('says Delta when a saved link is used', async () => {
      repository.tryStart.mockResolvedValue({ deltaLink: DELTA_LINK });

      await syncAndWait();

      expect(debug).toHaveBeenCalledWith(
        'Delta sync page 1: 0 messages, 0 removed, last page',
      );
    });
  });

  describe('paging', () => {
    it('follows nextLinks until a deltaLink arrives, saving every page', async () => {
      fetchPage
        .mockResolvedValueOnce(
          page({
            messages: [message('a'), message('b')],
            nextLink: NEXT_LINK,
            deltaLink: null,
          }),
        )
        .mockResolvedValueOnce(page({ messages: [message('c')] }));
      emails.saveSynced
        .mockResolvedValueOnce({ created: 2, updated: 0 })
        .mockResolvedValueOnce({ created: 1, updated: 0 });

      await syncAndWait();

      expect(cursors()).toEqual([null, NEXT_LINK]);
      expect(emails.saveSynced).toHaveBeenCalledTimes(2);
      expect(repository.markSuccess).toHaveBeenCalledWith(USER, NEW_DELTA_LINK);
      expect(emit).toHaveBeenCalledWith(
        EMAILS_SYNCED,
        new EmailsSyncedEvent(USER, 3),
      );
    });

    it('fails when a page has neither a nextLink nor a deltaLink', async () => {
      fetchPage.mockResolvedValue(page({ deltaLink: null, nextLink: null }));

      await syncAndWait();

      expect(repository.markSuccess).not.toHaveBeenCalled();
      expect(repository.markFailed).toHaveBeenCalledWith(
        USER,
        'Sync failed unexpectedly',
        ErrorCode.INTERNAL_ERROR,
      );
    });

    it('stops after 500 pages, in case Graph never stops', async () => {
      fetchPage.mockResolvedValue(
        page({ nextLink: NEXT_LINK, deltaLink: null }),
      );

      await syncAndWait();

      expect(fetchPage).toHaveBeenCalledTimes(500);
      expect(repository.markFailed).toHaveBeenCalled();
      expect(repository.markSuccess).not.toHaveBeenCalled();
    });
  });

  describe('removed messages', () => {
    it('deletes what Graph says was removed', async () => {
      fetchPage.mockResolvedValue(
        page({ removedIds: ['gone-1', 'gone-2'], messages: [message('a')] }),
      );

      await syncAndWait();

      expect(emails.removeSynced).toHaveBeenCalledWith(USER, [
        'gone-1',
        'gone-2',
      ]);
      expect(emails.saveSynced).toHaveBeenCalledWith(USER, [message('a')]);
    });

    it('removes before it saves, so an email listed both ways is kept', async () => {
      const order: string[] = [];
      emails.removeSynced.mockImplementation(() => {
        order.push('remove');
        return Promise.resolve(1);
      });
      emails.saveSynced.mockImplementation(() => {
        order.push('save');
        return Promise.resolve({ created: 0, updated: 1 });
      });
      fetchPage.mockResolvedValue(
        page({ removedIds: ['x'], messages: [message('x')] }),
      );

      await syncAndWait();

      expect(order).toEqual(['remove', 'save']);
    });
  });

  describe('an expired delta link', () => {
    it.each([
      ['a 410 Gone', new GraphRequestError(410, null, 'r', 'c')],
      [
        'syncStateNotFound',
        new GraphRequestError(400, 'syncStateNotFound', 'r', 'c'),
      ],
    ])('clears the link and runs a full sync after %s', async (_n, expired) => {
      repository.tryStart.mockResolvedValue({ deltaLink: DELTA_LINK });
      fetchPage
        .mockRejectedValueOnce(expired)
        .mockResolvedValueOnce(page({ messages: [message('a')] }));
      emails.saveSynced.mockResolvedValue({ created: 1, updated: 0 });

      await syncAndWait();

      expect(repository.clearDeltaLink).toHaveBeenCalledWith(USER);
      expect(cursors()).toEqual([DELTA_LINK, null]);
      expect(repository.markSuccess).toHaveBeenCalledWith(USER, NEW_DELTA_LINK);
      expect(repository.markFailed).not.toHaveBeenCalled();
    });

    it('does not loop when the full sync itself fails with an expired link', async () => {
      repository.tryStart.mockResolvedValue({ deltaLink: DELTA_LINK });
      fetchPage.mockRejectedValue(new GraphRequestError(410, null, 'r', 'c'));

      await syncAndWait();

      expect(fetchPage).toHaveBeenCalledTimes(2); // delta, then one full
      expect(repository.markFailed).toHaveBeenCalledTimes(1);
    });

    it('does not run a second full sync when the first sync was already full', async () => {
      fetchPage.mockRejectedValue(new GraphRequestError(410, null, 'r', 'c'));

      await syncAndWait();

      expect(fetchPage).toHaveBeenCalledTimes(1);
      expect(repository.clearDeltaLink).not.toHaveBeenCalled();
    });

    it('does not treat other Graph errors as an expired link', async () => {
      repository.tryStart.mockResolvedValue({ deltaLink: DELTA_LINK });
      fetchPage.mockRejectedValue(
        new GraphRequestError(403, 'denied', 'r', 'c'),
      );

      await syncAndWait();

      expect(repository.clearDeltaLink).not.toHaveBeenCalled();
      expect(fetchPage).toHaveBeenCalledTimes(1);
    });
  });

  describe('the 5,000 message limit', () => {
    const bigPage = (count: number) =>
      page({
        messages: Array.from({ length: count }, (_, i) => message(`m${i}`)),
      });

    it('warns when a full sync reaches the limit', async () => {
      fetchPage.mockResolvedValue(bigPage(5000));

      await syncAndWait();

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('5000'));
      expect(repository.markSuccess).toHaveBeenCalled();
    });

    it('stays quiet just below the limit', async () => {
      fetchPage.mockResolvedValue(bigPage(4999));

      await syncAndWait();

      expect(warn).not.toHaveBeenCalled();
    });

    it('does not warn for a delta sync, which has no such limit', async () => {
      repository.tryStart.mockResolvedValue({ deltaLink: DELTA_LINK });
      fetchPage.mockResolvedValue(bigPage(5000));

      await syncAndWait();

      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('the emails.synced event', () => {
    it('is emitted after success, with the number of new emails', async () => {
      emails.saveSynced.mockResolvedValue({ created: 4, updated: 1 });
      fetchPage.mockResolvedValue(page({ messages: [message('a')] }));

      await syncAndWait();

      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith(
        EMAILS_SYNCED,
        new EmailsSyncedEvent(USER, 4),
      );
    });

    it('is not emitted when the sync fails', async () => {
      fetchPage.mockRejectedValue(new Error('boom'));

      await syncAndWait();

      expect(emit).not.toHaveBeenCalled();
    });
  });

  describe('failures', () => {
    it('records a refresh failure as OUTLOOK_RECONNECT_REQUIRED and keeps the delta link', async () => {
      repository.tryStart.mockResolvedValue({ deltaLink: DELTA_LINK });
      fetchPage.mockRejectedValue(new OutlookReconnectRequiredException());

      await syncAndWait();

      expect(repository.markFailed).toHaveBeenCalledWith(
        USER,
        'Outlook needs to be reconnected',
        ErrorCode.OUTLOOK_RECONNECT_REQUIRED,
      );
      expect(repository.clearDeltaLink).not.toHaveBeenCalled();
    });

    it('records a Graph failure with its status, as UPSTREAM_ERROR', async () => {
      fetchPage.mockRejectedValue(
        new GraphRequestError(503, 'serviceNotAvailable', 'r', 'c'),
      );

      await syncAndWait();

      expect(repository.markFailed).toHaveBeenCalledWith(
        USER,
        'Graph request failed with status 503 (serviceNotAvailable)',
        ErrorCode.UPSTREAM_ERROR,
      );
    });

    it('never stores internal error text, such as SQL, in the status', async () => {
      fetchPage.mockRejectedValue(
        new Error('duplicate key value violates unique constraint "x"'),
      );

      await syncAndWait();

      const [, message_, code] = repository.markFailed.mock.calls[0] as [
        string,
        string,
        string,
      ];
      expect(message_).toBe('Sync failed unexpectedly');
      expect(code).toBe(ErrorCode.INTERNAL_ERROR);
      expect(errorLog).toHaveBeenCalledWith(
        expect.stringContaining('duplicate key'), // the log keeps the detail
      );
    });

    it('does not crash when the failure itself cannot be recorded', async () => {
      fetchPage.mockRejectedValue(new Error('boom'));
      repository.markFailed.mockRejectedValue(new Error('database down'));

      await expect(syncAndWait()).resolves.toBeUndefined();
      expect(errorLog).toHaveBeenCalledWith(
        'Could not record the sync failure',
      );
    });

    it('lets the next sync run after a failure', async () => {
      fetchPage.mockRejectedValueOnce(new Error('boom'));
      await syncAndWait();
      now += 11_000;

      await syncAndWait();

      expect(repository.markSuccess).toHaveBeenCalledTimes(1);
    });
  });

  describe('refusing to start', () => {
    it.each([
      ['no Outlook account', null],
      [
        'an account that needs reconnecting',
        {
          homeAccountId: 'h',
          encryptedTokenCache: 'x',
          status: MicrosoftAccountStatus.NEEDS_RECONNECT,
        },
      ],
    ])('answers with a reconnect error for %s', async (_n, account) => {
      accounts.find.mockResolvedValue(account);

      await expect(service.requestSync(USER)).rejects.toBeInstanceOf(
        OutlookReconnectRequiredException,
      );
      expect(repository.tryStart).not.toHaveBeenCalled();
      expect(fetchPage).not.toHaveBeenCalled();
    });

    it('can start again after a refusal', async () => {
      accounts.find.mockResolvedValueOnce(null);
      await expect(service.requestSync(USER)).rejects.toBeInstanceOf(
        OutlookReconnectRequiredException,
      );
      now += 11_000;

      await syncAndWait();

      expect(repository.markSuccess).toHaveBeenCalled();
    });

    it('answers 409 when another process already holds the sync', async () => {
      repository.tryStart.mockResolvedValue(null);

      await expect(service.requestSync(USER)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(fetchPage).not.toHaveBeenCalled();
    });

    it('releases the user after losing that race', async () => {
      repository.tryStart.mockResolvedValueOnce(null);
      await expect(service.requestSync(USER)).rejects.toBeInstanceOf(
        ConflictException,
      );
      now += 11_000;

      await expect(service.requestSync(USER)).resolves.toBeDefined();
    });
  });

  describe('two syncs at once', () => {
    it('answers 409 to a second request while the first is running', async () => {
      const gate = deferred<MailPage>();
      fetchPage.mockReturnValue(gate.promise);

      await service.requestSync(USER);
      await settle();
      const second = service.requestSync(USER);

      await expect(second).rejects.toBeInstanceOf(ConflictException);
      await expect(second).rejects.toThrow('already running');

      gate.resolve(page());
      await settle();
      expect(fetchPage).toHaveBeenCalledTimes(1);
      expect(repository.markSuccess).toHaveBeenCalledTimes(1);
    });

    it('lets only one of two simultaneous requests through', async () => {
      const gate = deferred<MailPage>();
      fetchPage.mockReturnValue(gate.promise);

      const results = await Promise.allSettled([
        service.requestSync(USER),
        service.requestSync(USER),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect(repository.tryStart).toHaveBeenCalledTimes(1);
      gate.resolve(page());
      await settle();
    });

    it('does not block a different user', async () => {
      const gate = deferred<MailPage>();
      fetchPage.mockReturnValue(gate.promise);

      await service.requestSync('user-1');
      await expect(service.requestSync('user-2')).resolves.toBeDefined();

      gate.resolve(page());
      await settle();
    });

    it('frees the user when the running sync ends', async () => {
      const gate = deferred<MailPage>();
      fetchPage.mockReturnValueOnce(gate.promise);
      await service.requestSync(USER);

      gate.resolve(page());
      await settle();
      now += 11_000;

      await expect(service.requestSync(USER)).resolves.toBeDefined();
    });
  });

  describe('requests that come too fast', () => {
    it('answers 429 when a second request follows within 10 seconds', async () => {
      await syncAndWait();
      now += 9_999;

      const error = await service.requestSync(USER).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    });

    it('accepts a request after 10 seconds', async () => {
      await syncAndWait();
      now += 10_000;

      await expect(service.requestSync(USER)).resolves.toBeDefined();
    });

    it('counts the cooldown per user', async () => {
      await service.requestSync('user-1');

      await expect(service.requestSync('user-2')).resolves.toBeDefined();
    });
  });

  describe('getStatus', () => {
    it('reports NEVER before any sync', async () => {
      repository.find.mockResolvedValue(null);

      await expect(service.getStatus(USER)).resolves.toEqual({
        status: 'NEVER',
        lastSyncedAt: null,
        lastError: null,
        lastErrorCode: null,
      });
    });

    it('reports what is stored', async () => {
      const stored = {
        status: 'FAILED',
        lastSyncedAt: new Date('2026-06-01T00:00:00Z'),
        lastError: 'Outlook needs to be reconnected',
        lastErrorCode: 'OUTLOOK_RECONNECT_REQUIRED',
      };
      repository.find.mockResolvedValue(stored);

      await expect(service.getStatus(USER)).resolves.toEqual(stored);
    });
  });

  describe('starting up and the interval', () => {
    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'Date'] });
    });

    afterEach(() => jest.useRealTimers());

    it('marks syncs left running by a crash as failed', async () => {
      await service.onModuleInit();

      expect(repository.resetInterrupted).toHaveBeenCalledTimes(1);
    });

    it('registers no interval when SYNC_INTERVAL_MINUTES is 0', async () => {
      await service.onModuleInit();

      expect(scheduler.addInterval).not.toHaveBeenCalled();
    });

    it('syncs every connected user on each tick, with no request cooldown', async () => {
      settings.SYNC_INTERVAL_MINUTES = 5;
      accounts.findConnectedUserIds.mockResolvedValue(['user-1', 'user-2']);
      await service.onModuleInit();
      expect(scheduler.addInterval).toHaveBeenCalledWith(
        'inbox-sync',
        expect.anything(),
      );

      await jest.advanceTimersByTimeAsync(5 * 60_000);
      await settle();
      expect(repository.tryStart).toHaveBeenCalledTimes(2);

      await jest.advanceTimersByTimeAsync(5 * 60_000); // no 10 s wait applies
      await settle();
      expect(repository.tryStart).toHaveBeenCalledTimes(4);

      service.onModuleDestroy();
    });

    it('skips a user whose sync is still running, without failing the others', async () => {
      settings.SYNC_INTERVAL_MINUTES = 5;
      accounts.findConnectedUserIds.mockResolvedValue(['user-1', 'user-2']);
      repository.tryStart.mockResolvedValueOnce(null); // user-1 is busy
      await service.onModuleInit();

      await jest.advanceTimersByTimeAsync(5 * 60_000);
      await settle();

      expect(repository.tryStart).toHaveBeenCalledTimes(2);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Interval sync skipped'),
      );
      service.onModuleDestroy();
    });

    it('survives a failure to list the users', async () => {
      settings.SYNC_INTERVAL_MINUTES = 5;
      accounts.findConnectedUserIds.mockRejectedValue(new Error('db down'));
      await service.onModuleInit();

      await jest.advanceTimersByTimeAsync(5 * 60_000);
      await settle();

      expect(errorLog).toHaveBeenCalledWith(
        'Interval sync could not list connected users',
      );
      service.onModuleDestroy();
    });

    it('removes its interval on shutdown', () => {
      scheduler.doesExist.mockReturnValue(true);

      service.onModuleDestroy();

      expect(scheduler.deleteInterval).toHaveBeenCalledWith('inbox-sync');
    });

    it('does nothing on shutdown when no interval was registered', () => {
      scheduler.doesExist.mockReturnValue(false);

      service.onModuleDestroy();

      expect(scheduler.deleteInterval).not.toHaveBeenCalled();
    });
  });
});
