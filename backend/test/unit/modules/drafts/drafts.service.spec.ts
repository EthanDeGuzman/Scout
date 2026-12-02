import {
  BadGatewayException,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OutlookReconnectRequiredException } from '../../../../src/common/errors/outlook-reconnect-required.exception';
import { GraphRequestError } from '../../../../src/integrations/microsoft-graph/graph-request.error';
import { MailWriter } from '../../../../src/integrations/microsoft-graph/mail-writer';
import { MicrosoftAccountStatus } from '../../../../src/modules/auth/microsoft-account-status.enum';
import { MicrosoftAccountsRepository } from '../../../../src/modules/auth/microsoft-accounts.repository';
import { MsalService } from '../../../../src/modules/auth/msal.service';
import { AiAttemptFailedException } from '../../../../src/ai/ai-attempt-failed.exception';
import {
  EmailForAI,
  ReplyResult,
} from '../../../../src/ai/ai-provider.interface';
import { AiUnavailableException } from '../../../../src/common/errors/ai-unavailable.exception';
import { DraftsRepository } from '../../../../src/modules/drafts/drafts.repository';
import { DraftsService } from '../../../../src/modules/drafts/drafts.service';
import { ProfileResponseDto } from '../../../../src/modules/profile/dto/profile-response.dto';
import { ProfileRepository } from '../../../../src/modules/profile/profile.repository';
import { ReplyTone } from '../../../../src/domain/reply-tone.enum';

const email: EmailForAI = {
  subject: 'Backend role',
  senderName: 'Sarah',
  senderAddress: 'sarah@acme.example',
  bodyText: 'Interested?',
};

const profile: ProfileResponseDto = {
  id: 'p1',
  fullName: 'Alex Doe',
  currentTitle: 'Engineer',
  yearsExperience: 4,
  summary: 'Backend engineer.',
  skills: ['TypeScript'],
  preferredTitles: [],
  preferredLocations: [],
  preferredTone: ReplyTone.FRIENDLY,
  updatedAt: new Date(),
};

const reply: ReplyResult = {
  body: 'Hi Sarah, thanks. Alex Doe',
  modelName: 'fake',
  promptVersion: 'fake_reply_v1',
  durationMs: 5,
};

const tokens = { getAccessToken: () => Promise.resolve('token') };

const forSave = {
  text: 'My reply',
  graphDraftId: null as string | null,
  graphMessageId: 'AAMk-original',
};

describe('DraftsService', () => {
  let repo: Record<keyof DraftsRepository, jest.Mock>;
  let findProfile: jest.Mock;
  let generateReply: jest.Mock;
  let classifyEmail: jest.Mock;
  let findAccount: jest.Mock;
  let forUser: jest.Mock;
  let writer: Record<keyof MailWriter, jest.Mock>;
  let service: DraftsService;

  beforeEach(() => {
    repo = {
      emailExists: jest.fn(),
      findEmailForAI: jest.fn().mockResolvedValue(email),
      create: jest.fn().mockResolvedValue({ id: 'd1' }),
      findByEmail: jest.fn(),
      updateEditedBody: jest.fn(),
      findForSave: jest.fn(),
      markSaved: jest.fn(),
    };
    findProfile = jest.fn().mockResolvedValue(profile);
    generateReply = jest.fn().mockResolvedValue(reply);
    classifyEmail = jest.fn();
    findAccount = jest
      .fn()
      .mockResolvedValue({ status: MicrosoftAccountStatus.CONNECTED });
    forUser = jest.fn().mockReturnValue(tokens);
    writer = {
      createReplyDraft: jest.fn(),
      updateReplyDraft: jest.fn(),
      discardDraft: jest.fn().mockResolvedValue(undefined),
    };
    service = new DraftsService(
      repo as unknown as DraftsRepository,
      { findByUser: findProfile } as unknown as ProfileRepository,
      { find: findAccount } as unknown as MicrosoftAccountsRepository,
      { forUser } as unknown as MsalService,
      { generateReply, classifyEmail },
      writer,
    );
  });

  describe('generate', () => {
    it('sends the email, profile and tone to the AI and stores the result', async () => {
      const draft = await service.generate('u1', 'e1', {
        tone: ReplyTone.CONCISE,
      });

      expect(generateReply).toHaveBeenCalledWith({
        email,
        profile,
        tone: ReplyTone.CONCISE,
      });
      expect(repo.create).toHaveBeenCalledWith('u1', 'e1', {
        tone: ReplyTone.CONCISE,
        generatedBody: reply.body,
        modelName: 'fake',
        promptVersion: 'fake_reply_v1',
        durationMs: 5,
      });
      expect(draft).toEqual({ id: 'd1' });
    });

    it('falls back to the profile tone when none is given', async () => {
      await service.generate('u1', 'e1', {});

      expect(generateReply).toHaveBeenCalledWith(
        expect.objectContaining({ tone: ReplyTone.FRIENDLY }),
      );
      expect(repo.create).toHaveBeenCalledWith(
        'u1',
        'e1',
        expect.objectContaining({ tone: ReplyTone.FRIENDLY }),
      );
    });

    it('throws NotFoundException when the email does not exist', async () => {
      repo.findEmailForAI.mockResolvedValue(null);

      await expect(service.generate('u1', 'e1', {})).rejects.toThrow(
        NotFoundException,
      );
      expect(generateReply).not.toHaveBeenCalled();
    });

    it('throws ConflictException when there is no profile, without calling the AI', async () => {
      findProfile.mockResolvedValue(null);

      await expect(service.generate('u1', 'e1', {})).rejects.toThrow(
        ConflictException,
      );
      expect(generateReply).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('turns invalid AI output into a BadGatewayException and stores nothing', async () => {
      generateReply.mockRejectedValue(new AiAttemptFailedException());

      await expect(service.generate('u1', 'e1', {})).rejects.toThrow(
        BadGatewayException,
      );
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('lets AiUnavailableException through and stores nothing', async () => {
      generateReply.mockRejectedValue(new AiUnavailableException());

      await expect(service.generate('u1', 'e1', {})).rejects.toThrow(
        AiUnavailableException,
      );
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('listForEmail', () => {
    it('returns the drafts for an email that exists', async () => {
      repo.emailExists.mockResolvedValue(true);
      repo.findByEmail.mockResolvedValue([{ id: 'd1' }]);

      await expect(service.listForEmail('u1', 'e1')).resolves.toEqual([
        { id: 'd1' },
      ]);
    });

    it('throws NotFoundException when the email does not exist', async () => {
      repo.emailExists.mockResolvedValue(false);

      await expect(service.listForEmail('u1', 'e1')).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.findByEmail).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('saves the edited text and returns the draft', async () => {
      repo.updateEditedBody.mockResolvedValue({ id: 'd1', editedBody: 'Hi' });

      await expect(
        service.update('u1', 'd1', { editedBody: 'Hi' }),
      ).resolves.toEqual({ id: 'd1', editedBody: 'Hi' });
      expect(repo.updateEditedBody).toHaveBeenCalledWith('u1', 'd1', 'Hi');
    });

    it('throws NotFoundException when the draft does not exist', async () => {
      repo.updateEditedBody.mockResolvedValue(null);

      await expect(
        service.update('u1', 'd1', { editedBody: 'Hi' }),
      ).rejects.toThrow(NotFoundException);
    });
  });
  describe('saveToOutlook', () => {
    afterEach(() => jest.restoreAllMocks());

    beforeEach(() => {
      jest.spyOn(Logger.prototype, 'log').mockImplementation();
      repo.findForSave.mockResolvedValue({ ...forSave });
      repo.markSaved.mockResolvedValue({
        id: 'd1',
        status: 'SAVED_TO_OUTLOOK',
      });
      writer.createReplyDraft.mockResolvedValue('draft-new');
      writer.updateReplyDraft.mockResolvedValue(true);
    });

    it('creates a reply to the original email on the first save and stores the draft id', async () => {
      const saved = await service.saveToOutlook('u1', 'd1');

      expect(writer.createReplyDraft).toHaveBeenCalledWith(
        tokens,
        'AAMk-original',
        'My reply',
        expect.any(String),
      );
      expect(writer.updateReplyDraft).not.toHaveBeenCalled();
      expect(repo.markSaved).toHaveBeenCalledWith(
        'u1',
        'd1',
        'draft-new',
        'My reply',
      );
      expect(saved).toEqual({ id: 'd1', status: 'SAVED_TO_OUTLOOK' });
    });

    it('updates the existing Outlook draft on later saves and keeps its id', async () => {
      repo.findForSave.mockResolvedValue({
        ...forSave,
        graphDraftId: 'draft-old',
      });

      await service.saveToOutlook('u1', 'd1');

      expect(writer.updateReplyDraft).toHaveBeenCalledWith(
        tokens,
        'draft-old',
        'My reply',
        expect.any(String),
      );
      expect(writer.createReplyDraft).not.toHaveBeenCalled();
      expect(repo.markSaved).toHaveBeenCalledWith(
        'u1',
        'd1',
        'draft-old',
        'My reply',
      );
    });

    it('creates a new draft and stores the new id when the old one is gone', async () => {
      repo.findForSave.mockResolvedValue({
        ...forSave,
        graphDraftId: 'draft-old',
      });
      writer.updateReplyDraft.mockResolvedValue(false);

      await service.saveToOutlook('u1', 'd1');

      expect(writer.createReplyDraft).toHaveBeenCalledTimes(1);
      expect(repo.markSaved).toHaveBeenCalledWith(
        'u1',
        'd1',
        'draft-new',
        'My reply',
      );
    });

    it('uses one client-request-id for all the Graph calls of a save', async () => {
      repo.findForSave.mockResolvedValue({
        ...forSave,
        graphDraftId: 'draft-old',
      });
      writer.updateReplyDraft.mockResolvedValue(false);

      await service.saveToOutlook('u1', 'd1');

      const updateId = (writer.updateReplyDraft.mock.calls[0] as unknown[])[3];
      const createId = (writer.createReplyDraft.mock.calls[0] as unknown[])[3];
      expect(updateId).toBe(createId);
    });

    it('throws NotFoundException when the draft does not exist', async () => {
      repo.findForSave.mockResolvedValue(null);

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        NotFoundException,
      );
      expect(writer.createReplyDraft).not.toHaveBeenCalled();
    });

    it('throws OutlookReconnectRequiredException without a Microsoft account (demo mode)', async () => {
      findAccount.mockResolvedValue(null);

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        OutlookReconnectRequiredException,
      );
      expect(writer.createReplyDraft).not.toHaveBeenCalled();
    });

    it('throws OutlookReconnectRequiredException when the account needs reconnecting', async () => {
      findAccount.mockResolvedValue({
        status: MicrosoftAccountStatus.NEEDS_RECONNECT,
      });

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        OutlookReconnectRequiredException,
      );
      expect(writer.createReplyDraft).not.toHaveBeenCalled();
    });

    it('lets a reconnect error from the token source through', async () => {
      writer.createReplyDraft.mockRejectedValue(
        new OutlookReconnectRequiredException(),
      );

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        OutlookReconnectRequiredException,
      );
      expect(repo.markSaved).not.toHaveBeenCalled();
    });

    it('turns a Graph 403 into a reconnect error (Mail.ReadWrite not approved)', async () => {
      writer.createReplyDraft.mockRejectedValue(
        new GraphRequestError(403, 'ErrorAccessDenied', 'r1', 'c1'),
      );

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        OutlookReconnectRequiredException,
      );
    });

    it('turns a Graph 404 into NotFoundException (the original email is gone)', async () => {
      writer.createReplyDraft.mockRejectedValue(
        new GraphRequestError(404, 'ErrorItemNotFound', 'r1', 'c1'),
      );

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.markSaved).not.toHaveBeenCalled();
    });

    it('turns other Graph failures into BadGatewayException with a fixed message', async () => {
      writer.createReplyDraft.mockRejectedValue(
        new GraphRequestError(500, 'secret-detail', 'r1', 'c1'),
      );

      const error: unknown = await service
        .saveToOutlook('u1', 'd1')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadGatewayException);
      expect(
        JSON.stringify((error as BadGatewayException).getResponse()),
      ).not.toContain('secret-detail');
    });

    it('does not mark the draft saved when Outlook fails', async () => {
      writer.createReplyDraft.mockRejectedValue(new Error('boom'));

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow('boom');
      expect(repo.markSaved).not.toHaveBeenCalled();
    });

    it('rejects a second save of the same draft while the first is running', async () => {
      let finish!: (id: string) => void;
      writer.createReplyDraft.mockReturnValue(
        new Promise<string>((resolve) => (finish = resolve)),
      );

      const first = service.saveToOutlook('u1', 'd1');
      await new Promise((r) => setImmediate(r)); // let the first reach Graph
      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        'already being saved',
      );

      finish('draft-new');
      await first;
      expect(writer.createReplyDraft).toHaveBeenCalledTimes(1);
    });

    it('turns another kind of Graph 403 into a 502: signing in again would not help', async () => {
      writer.createReplyDraft.mockRejectedValue(
        new GraphRequestError(403, 'ErrorSomethingElse', 'r1', 'c1'),
      );

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('takes the lock before reading the draft, so a second request never reads stale data', async () => {
      let release!: (draft: typeof forSave) => void;
      repo.findForSave.mockReturnValueOnce(
        new Promise((resolve) => (release = resolve)),
      );

      const first = service.saveToOutlook('u1', 'd1');
      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        'already being saved',
      );
      expect(repo.findForSave).toHaveBeenCalledTimes(1);

      release({ ...forSave });
      await first;
    });

    it('does not block the same draft id for another user', async () => {
      let finish!: (id: string) => void;
      writer.createReplyDraft.mockReturnValueOnce(
        new Promise<string>((resolve) => (finish = resolve)),
      );

      const first = service.saveToOutlook('u1', 'd1');
      await new Promise((r) => setImmediate(r));
      await expect(service.saveToOutlook('u2', 'd1')).resolves.toBeDefined();

      finish('draft-new');
      await first;
    });

    it('deletes the new Outlook draft when the database update fails', async () => {
      repo.markSaved.mockRejectedValue(new Error('db down'));

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        'db down',
      );

      expect(writer.discardDraft).toHaveBeenCalledWith(
        tokens,
        'draft-new',
        expect.any(String),
      );
    });

    it('deletes the new Outlook draft when the Scout draft vanished meanwhile', async () => {
      repo.markSaved.mockResolvedValue(null);

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        NotFoundException,
      );
      expect(writer.discardDraft).toHaveBeenCalledTimes(1);
    });

    it('never deletes an existing Outlook draft that was only updated', async () => {
      repo.findForSave.mockResolvedValue({
        ...forSave,
        graphDraftId: 'draft-old',
      });
      repo.markSaved.mockRejectedValue(new Error('db down'));

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow(
        'db down',
      );

      expect(writer.discardDraft).not.toHaveBeenCalled();
    });

    it('does not try to delete anything when creating the draft failed', async () => {
      writer.createReplyDraft.mockRejectedValue(new Error('boom'));

      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow('boom');

      expect(writer.discardDraft).not.toHaveBeenCalled();
    });

    it('allows another save once the first has failed', async () => {
      writer.createReplyDraft.mockRejectedValueOnce(new Error('boom'));
      await expect(service.saveToOutlook('u1', 'd1')).rejects.toThrow('boom');

      await expect(service.saveToOutlook('u1', 'd1')).resolves.toBeDefined();
    });
  });
});
