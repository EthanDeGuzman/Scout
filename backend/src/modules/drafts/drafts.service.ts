import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AiAttemptFailedException } from '../../ai/ai-attempt-failed.exception';
import { AI_PROVIDER } from '../../ai/ai-provider.interface';
import type { AIProvider } from '../../ai/ai-provider.interface';
import { OutlookReconnectRequiredException } from '../../common/errors/outlook-reconnect-required.exception';
import { GraphTokenSource } from '../../integrations/microsoft-graph/graph-token-source';
import { GraphRequestError } from '../../integrations/microsoft-graph/graph-request.error';
import { MAIL_WRITER } from '../../integrations/microsoft-graph/mail-writer';
import type { MailWriter } from '../../integrations/microsoft-graph/mail-writer';
import { MicrosoftAccountStatus } from '../auth/microsoft-account-status.enum';
import { MicrosoftAccountsRepository } from '../auth/microsoft-accounts.repository';
import { MsalService } from '../auth/msal.service';
import { ProfileRepository } from '../profile/profile.repository';
import { DraftForSave, DraftsRepository } from './drafts.repository';
import { DraftDto } from './dto/draft-response.dto';
import { GenerateDraftRequestDto } from './dto/generate-draft-request.dto';
import { UpdateDraftRequestDto } from './dto/update-draft-request.dto';

@Injectable()
export class DraftsService {
  private readonly logger = new Logger(DraftsService.name);
  /** Drafts being saved right now, so a double click can't create two Outlook drafts. */
  private readonly saving = new Set<string>();

  constructor(
    private readonly repo: DraftsRepository,
    private readonly profiles: ProfileRepository,
    private readonly accounts: MicrosoftAccountsRepository,
    private readonly msal: MsalService,
    @Inject(AI_PROVIDER) private readonly ai: AIProvider,
    @Inject(MAIL_WRITER) private readonly writer: MailWriter,
  ) {}

  /** Each call writes a new draft; earlier ones are kept. */
  async generate(
    userId: string,
    emailId: string,
    dto: GenerateDraftRequestDto,
  ): Promise<DraftDto> {
    const email = await this.repo.findEmailForAI(userId, emailId);
    if (!email) throw new NotFoundException('Email not found');

    const profile = await this.profiles.findByUser(userId);
    if (!profile) {
      throw new ConflictException(
        'Create a career profile first (PUT /profile)',
      );
    }

    const tone = dto.tone ?? profile.preferredTone;

    let result;
    try {
      result = await this.ai.generateReply({ email, profile, tone });
    } catch (err) {
      // AiUnavailableException passes through as a 503. Bad output becomes a
      // 502 with a fixed message, so no email text can leak into the error.
      if (err instanceof AiAttemptFailedException) {
        throw new BadGatewayException(
          'The AI could not produce a valid reply. Try again.',
        );
      }
      throw err;
    }

    return this.repo.create(userId, emailId, {
      tone,
      generatedBody: result.body,
      modelName: result.modelName,
      promptVersion: result.promptVersion,
      durationMs: result.durationMs,
    });
  }

  async listForEmail(userId: string, emailId: string): Promise<DraftDto[]> {
    if (!(await this.repo.emailExists(userId, emailId))) {
      throw new NotFoundException('Email not found');
    }
    return this.repo.findByEmail(userId, emailId);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateDraftRequestDto,
  ): Promise<DraftDto> {
    const draft = await this.repo.updateEditedBody(userId, id, dto.editedBody);
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }

  /** Creates the Outlook draft the first time, updates it after that. Never sends. */
  async saveToOutlook(userId: string, id: string): Promise<DraftDto> {
    // First thing, before any await: the draft is read below, so a request
    // must not read it while another save of it is still running.
    const key = `${userId}:${id}`;
    if (this.saving.has(key)) {
      throw new ConflictException('This draft is already being saved');
    }
    this.saving.add(key);

    let created: {
      tokens: GraphTokenSource;
      id: string;
      requestId: string;
    } | null = null;
    try {
      const draft = await this.repo.findForSave(userId, id);
      if (!draft) throw new NotFoundException('Draft not found');

      // Demo mode has no Microsoft account, so it stops here with a 409.
      const account = await this.accounts.find(userId);
      if (!account) {
        throw new OutlookReconnectRequiredException('Outlook is not connected');
      }
      if (account.status !== MicrosoftAccountStatus.CONNECTED) {
        throw new OutlookReconnectRequiredException();
      }

      const outlook = await this.upsertOutlookDraft(userId, draft);
      if (outlook.created) created = outlook;

      const saved = await this.repo.markSaved(
        userId,
        id,
        outlook.id,
        draft.text,
      );
      if (!saved) throw new NotFoundException('Draft not found');
      return saved;
    } catch (error) {
      // Outlook has a draft that Scout failed to record. A retry would make
      // a second one, so remove it. Best effort: it never throws.
      if (created) {
        await this.writer.discardDraft(
          created.tokens,
          created.id,
          created.requestId,
        );
      }
      throw this.toHttpError(error);
    } finally {
      this.saving.delete(key);
    }
  }

  private async upsertOutlookDraft(
    userId: string,
    draft: DraftForSave,
  ): Promise<{
    id: string;
    created: boolean;
    tokens: GraphTokenSource;
    requestId: string;
  }> {
    const tokens = this.msal.forUser(userId);
    const requestId = randomUUID(); // ties this save's Graph calls together

    if (draft.graphDraftId) {
      const updated = await this.writer.updateReplyDraft(
        tokens,
        draft.graphDraftId,
        draft.text,
        requestId,
      );
      if (updated) {
        return { id: draft.graphDraftId, created: false, tokens, requestId };
      }
      this.logger.log('The Outlook draft is gone, creating a new one');
    }
    const id = await this.writer.createReplyDraft(
      tokens,
      draft.graphMessageId,
      draft.text,
      requestId,
    );
    return { id, created: true, tokens, requestId };
  }

  /** A GraphRequestError is not an HttpException, so left alone it would become a 500. */
  private toHttpError(error: unknown): unknown {
    if (!(error instanceof GraphRequestError)) return error;
    if (error.status === 403 && error.code === 'ErrorAccessDenied') {
      // The token has no Mail.ReadWrite: the user has not approved it yet.
      // Any other 403 is not fixed by signing in again, so it is a 502.
      return new OutlookReconnectRequiredException(
        'Outlook needs to be reconnected to allow saving drafts',
      );
    }
    if (error.status === 404) {
      // A missing draft is handled earlier, so this is the original email.
      return new NotFoundException(
        'The original email no longer exists in Outlook',
      );
    }
    // Fixed message: nothing from Graph reaches the client.
    return new BadGatewayException(
      'Outlook could not save the draft. Try again.',
    );
  }
}
