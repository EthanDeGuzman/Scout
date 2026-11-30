import {
  BadGatewayException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AiInvalidOutputException } from '../../../../src/ai/ai-invalid-output.exception';
import {
  EmailForAI,
  ReplyResult,
} from '../../../../src/ai/ai-provider.interface';
import { AiUnavailableException } from '../../../../src/common/errors/ai-unavailable.exception';
import { DraftsRepository } from '../../../../src/modules/drafts/drafts.repository';
import { DraftsService } from '../../../../src/modules/drafts/drafts.service';
import { ProfileResponseDto } from '../../../../src/modules/profile/dto/profile-response.dto';
import { ProfileRepository } from '../../../../src/modules/profile/profile.repository';
import { ReplyTone } from '../../../../src/modules/profile/reply-tone.enum';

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

describe('DraftsService', () => {
  let repo: Record<keyof DraftsRepository, jest.Mock>;
  let findProfile: jest.Mock;
  let generateReply: jest.Mock;
  let classifyEmail: jest.Mock;
  let service: DraftsService;

  beforeEach(() => {
    repo = {
      emailExists: jest.fn(),
      findEmailForAI: jest.fn().mockResolvedValue(email),
      create: jest.fn().mockResolvedValue({ id: 'd1' }),
      findByEmail: jest.fn(),
      updateEditedBody: jest.fn(),
    };
    findProfile = jest.fn().mockResolvedValue(profile);
    generateReply = jest.fn().mockResolvedValue(reply);
    classifyEmail = jest.fn();
    service = new DraftsService(
      repo as unknown as DraftsRepository,
      { findByUser: findProfile } as unknown as ProfileRepository,
      { generateReply, classifyEmail },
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
      generateReply.mockRejectedValue(new AiInvalidOutputException());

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
});
