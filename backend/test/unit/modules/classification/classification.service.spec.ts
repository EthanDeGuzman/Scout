import { ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { AiAttemptFailedException } from '../../../../src/ai/ai-attempt-failed.exception';
import { ClassificationResult } from '../../../../src/ai/ai-provider.interface';
import { AiUnavailableException } from '../../../../src/common/errors/ai-unavailable.exception';
import { GetEmailResponseDto } from '../../../../src/modules/emails/dto/get-email-response.dto';
import { EmailsService } from '../../../../src/modules/emails/emails.service';
import {
  ClaimedEmail,
  ClassificationRepository,
} from '../../../../src/modules/classification/classification.repository';
import { ClassificationService } from '../../../../src/modules/classification/classification.service';
import { EmailCategory } from '../../../../src/domain/email-category';

const claimed: ClaimedEmail = {
  id: 'e1',
  subject: 'Backend role',
  senderName: 'Sarah',
  senderAddress: 'sarah@acme.example',
  bodyText: 'Interested?',
};

/** A promise we resolve by hand, to hold a batch open. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

const result: ClassificationResult = {
  category: EmailCategory.JOB_OPPORTUNITY,
  confidence: 0.9,
  requiresAction: true,
  reason: 'recruiter outreach',
  extracted: {
    company: null,
    jobTitle: null,
    location: null,
    salary: null,
    recruiterName: null,
  },
  needsReview: false,
  modelName: 'fake',
  promptVersion: 'fake_v1',
  durationMs: 1,
};

describe('ClassificationService', () => {
  let repo: Record<keyof ClassificationRepository, jest.Mock>;
  let getById: jest.Mock;
  let classifyEmail: jest.Mock;
  let service: ClassificationService;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    repo = {
      claim: jest.fn(),
      findPendingIds: jest.fn(),
      countPending: jest.fn(),
      saveResult: jest.fn(),
      markFailed: jest.fn(),
      release: jest.fn(),
      resetStuck: jest.fn(),
      findStatus: jest.fn(),
      saveManualCategory: jest.fn(),
    };
    repo.saveResult.mockResolvedValue(true);
    getById = jest.fn();
    classifyEmail = jest.fn();

    service = new ClassificationService(
      repo as unknown as ClassificationRepository,
      { getById } as unknown as EmailsService,
      { classifyEmail, generateReply: jest.fn(), checkHealth: jest.fn() },
    );
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('onModuleInit', () => {
    it('resets emails stuck in PROCESSING', async () => {
      repo.resetStuck.mockResolvedValue(2);

      await service.onModuleInit();

      expect(repo.resetStuck).toHaveBeenCalledTimes(1);
    });
  });

  describe('classifyOne', () => {
    it('claims, classifies, saves and returns the updated email', async () => {
      const detail = { id: 'e1' } as GetEmailResponseDto;
      repo.claim.mockResolvedValue(claimed);
      classifyEmail.mockResolvedValue(result);
      getById.mockResolvedValue(detail);

      await expect(service.classifyOne('u1', 'e1')).resolves.toBe(detail);

      // An explicit request may re-run an already classified email.
      expect(repo.claim).toHaveBeenCalledWith('u1', 'e1', true);
      expect(classifyEmail).toHaveBeenCalledWith(claimed);
      expect(repo.saveResult).toHaveBeenCalledWith('e1', result);
    });

    it('throws NotFoundException when the email does not exist', async () => {
      repo.claim.mockResolvedValue(null);
      repo.findStatus.mockResolvedValue(null);

      await expect(service.classifyOne('u1', 'nope')).rejects.toThrow(
        NotFoundException,
      );
      expect(classifyEmail).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the email is already being processed', async () => {
      repo.claim.mockResolvedValue(null);
      repo.findStatus.mockResolvedValue('PROCESSING');

      await expect(service.classifyOne('u1', 'e1')).rejects.toThrow(
        ConflictException,
      );
    });

    it('records a failed attempt and still returns the email when the output is invalid', async () => {
      const detail = { id: 'e1' } as GetEmailResponseDto;
      repo.claim.mockResolvedValue(claimed);
      classifyEmail.mockRejectedValue(new AiAttemptFailedException());
      getById.mockResolvedValue(detail);

      await expect(service.classifyOne('u1', 'e1')).resolves.toBe(detail);

      expect(repo.markFailed).toHaveBeenCalledWith(
        'e1',
        'AI output failed validation',
      );
      expect(repo.saveResult).not.toHaveBeenCalled();
    });

    it('stores the exception message, such as a timeout, as the error', async () => {
      repo.claim.mockResolvedValue(claimed);
      classifyEmail.mockRejectedValue(
        new AiAttemptFailedException('AI request timed out'),
      );
      getById.mockResolvedValue({ id: 'e1' });

      await service.classifyOne('u1', 'e1');

      expect(repo.markFailed).toHaveBeenCalledWith(
        'e1',
        'AI request timed out',
      );
    });

    it('records the attempt and returns the email on an Ollama 5xx', async () => {
      repo.claim.mockResolvedValue(claimed);
      classifyEmail.mockRejectedValue(
        new AiAttemptFailedException('AI request failed', true),
      );
      getById.mockResolvedValue({ id: 'e1' });

      await expect(service.classifyOne('u1', 'e1')).resolves.toEqual({
        id: 'e1',
      });
      expect(repo.markFailed).toHaveBeenCalledWith('e1', 'AI request failed');
    });

    it('releases the email without counting an attempt when the AI is unavailable', async () => {
      repo.claim.mockResolvedValue(claimed);
      classifyEmail.mockRejectedValue(new AiUnavailableException());

      await expect(service.classifyOne('u1', 'e1')).rejects.toThrow(
        AiUnavailableException,
      );

      expect(repo.release).toHaveBeenCalledWith('e1');
      expect(repo.markFailed).not.toHaveBeenCalled();
    });

    it('releases the email and rethrows when saving fails', async () => {
      repo.claim.mockResolvedValue(claimed);
      classifyEmail.mockResolvedValue(result);
      repo.saveResult.mockRejectedValue(new Error('db down'));

      await expect(service.classifyOne('u1', 'e1')).rejects.toThrow('db down');

      expect(repo.release).toHaveBeenCalledWith('e1');
    });
  });

  describe('classifyPending', () => {
    it('classifies every pending email and counts the results', async () => {
      repo.findPendingIds.mockResolvedValue(['a', 'b', 'c']);
      repo.claim.mockImplementation((_user: string, id: string) =>
        Promise.resolve({ ...claimed, id }),
      );
      classifyEmail
        .mockResolvedValueOnce(result)
        .mockRejectedValueOnce(new AiAttemptFailedException())
        .mockResolvedValueOnce(result);

      await expect(service.classifyPending('u1')).resolves.toEqual({
        found: 3,
        classified: 2,
        failed: 1,
      });
    });

    it('only claims emails that are still pending, never re-runs classified ones', async () => {
      repo.findPendingIds.mockResolvedValue(['a']);
      repo.claim.mockResolvedValue({ ...claimed, id: 'a' });
      classifyEmail.mockResolvedValue(result);

      await service.classifyPending('u1');

      // Exactly two arguments: no `allowRerun` flag.
      expect(repo.claim).toHaveBeenCalledWith('u1', 'a');
    });

    it('skips emails that another request already claimed', async () => {
      repo.findPendingIds.mockResolvedValue(['a', 'b']);
      repo.claim
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...claimed, id: 'b' });
      classifyEmail.mockResolvedValue(result);

      await expect(service.classifyPending('u1')).resolves.toEqual({
        found: 2,
        classified: 1,
        failed: 0,
      });
      expect(classifyEmail).toHaveBeenCalledTimes(1);
    });

    it('returns zeros when nothing is pending', async () => {
      repo.findPendingIds.mockResolvedValue([]);

      await expect(service.classifyPending('u1')).resolves.toEqual({
        found: 0,
        classified: 0,
        failed: 0,
      });
    });

    it('stops at the first outage and leaves the rest pending', async () => {
      repo.findPendingIds.mockResolvedValue(['a', 'b', 'c']);
      repo.claim.mockImplementation((_user: string, id: string) =>
        Promise.resolve({ ...claimed, id }),
      );
      classifyEmail
        .mockResolvedValueOnce(result)
        .mockRejectedValueOnce(new AiUnavailableException());

      await expect(service.classifyPending('u1')).rejects.toThrow(
        AiUnavailableException,
      );

      expect(repo.saveResult).toHaveBeenCalledTimes(1);
      expect(repo.release).toHaveBeenCalledWith('b');
      expect(repo.claim).toHaveBeenCalledTimes(2); // 'c' was never touched
    });

    it('counts an attempt on an Ollama 5xx, then stops so the rest keep theirs', async () => {
      repo.findPendingIds.mockResolvedValue(['a', 'b']);
      repo.claim.mockImplementation((_user: string, id: string) =>
        Promise.resolve({ ...claimed, id }),
      );
      classifyEmail.mockRejectedValue(
        new AiAttemptFailedException('AI request failed', true),
      );

      await expect(service.classifyPending('u1')).rejects.toThrow(
        AiUnavailableException,
      );

      expect(repo.markFailed).toHaveBeenCalledTimes(1);
      expect(repo.markFailed).toHaveBeenCalledWith('a', 'AI request failed');
      expect(repo.release).not.toHaveBeenCalled();
      expect(repo.claim).toHaveBeenCalledTimes(1); // 'b' was never touched
    });
  });

  describe('a deleted email', () => {
    it('is counted as neither classified nor failed, and nothing is rethrown', async () => {
      repo.findPendingIds.mockResolvedValue(['a', 'b']);
      repo.claim.mockImplementation((_user: string, id: string) =>
        Promise.resolve({ ...claimed, id }),
      );
      classifyEmail.mockResolvedValue(result);
      repo.saveResult.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      await expect(service.classifyPending('u1')).resolves.toEqual({
        found: 2,
        classified: 1,
        failed: 0,
      });
      expect(repo.markFailed).not.toHaveBeenCalled();
      expect(repo.release).not.toHaveBeenCalled();
    });
  });

  describe('runPending', () => {
    beforeEach(() => {
      repo.findPendingIds.mockResolvedValue([]);
    });

    it('classifies the pending emails of the user', async () => {
      await service.runPending('user-1');

      expect(repo.findPendingIds).toHaveBeenCalledTimes(1);
      expect(repo.findPendingIds).toHaveBeenCalledWith('user-1');
    });

    it('runs a second batch when more arrives during the first, and only one more', async () => {
      const first = deferred<string[]>();
      repo.findPendingIds
        .mockReturnValueOnce(first.promise)
        .mockResolvedValue([]);

      const running = service.runPending('user-1');
      await tick();
      // Two more requests arrive while the first batch is still working.
      await service.runPending('user-1');
      await service.runPending('user-1');
      expect(repo.findPendingIds).toHaveBeenCalledTimes(1); // never two at once

      first.resolve([]);
      await running;

      expect(repo.findPendingIds).toHaveBeenCalledTimes(2);
    });

    it('never runs two batches at the same time for one user', async () => {
      let active = 0;
      let maxActive = 0;
      repo.findPendingIds.mockImplementation(async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await tick();
        active--;
        return [];
      });

      await Promise.all([
        service.runPending('user-1'),
        service.runPending('user-1'),
        service.runPending('user-1'),
      ]);

      expect(maxActive).toBe(1);
    });

    it('does not make one user wait for another', async () => {
      const first = deferred<string[]>();
      repo.findPendingIds.mockReturnValueOnce(first.promise);

      const running = service.runPending('user-1');
      await tick();
      await service.runPending('user-2');

      expect(repo.findPendingIds).toHaveBeenCalledWith('user-2');
      first.resolve([]);
      await running;
    });

    it('logs and swallows an error, leaving the emails pending', async () => {
      repo.findPendingIds.mockRejectedValue(
        new Error('AI service is unavailable'),
      );

      await expect(service.runPending('user-1')).resolves.toBeUndefined();

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('AI service is unavailable'),
      );
    });

    it('can run again after an error', async () => {
      repo.findPendingIds
        .mockRejectedValueOnce(new Error('down'))
        .mockResolvedValueOnce([]);

      await service.runPending('user-1');
      await service.runPending('user-1');

      expect(repo.findPendingIds).toHaveBeenCalledTimes(2);
    });

    it('does not repeat the batch forever when nothing new arrives', async () => {
      await service.runPending('user-1');

      expect(repo.findPendingIds).toHaveBeenCalledTimes(1);
    });
  });

  describe('startPending', () => {
    it('returns the pending count and starts the batch in the background', async () => {
      const first = deferred<string[]>();
      repo.countPending.mockResolvedValue(3);
      repo.findPendingIds.mockReturnValue(first.promise);

      await expect(service.startPending('u1')).resolves.toEqual({
        pending: 3,
      });
      await tick();
      expect(repo.findPendingIds).toHaveBeenCalledWith('u1');

      first.resolve([]);
      await tick();
    });
  });

  describe('setCategory', () => {
    it('saves the correction and returns the updated email', async () => {
      const detail = { id: 'e1' } as GetEmailResponseDto;
      repo.saveManualCategory.mockResolvedValue(true);
      getById.mockResolvedValue(detail);

      await expect(
        service.setCategory('u1', 'e1', EmailCategory.PERSONAL),
      ).resolves.toBe(detail);

      expect(repo.saveManualCategory).toHaveBeenCalledWith(
        'u1',
        'e1',
        EmailCategory.PERSONAL,
      );
    });

    it('throws NotFoundException when the email is not found', async () => {
      repo.saveManualCategory.mockResolvedValue(false);
      repo.findStatus.mockResolvedValue(null);

      await expect(
        service.setCategory('u1', 'nope', EmailCategory.PERSONAL),
      ).rejects.toThrow(NotFoundException);
      expect(getById).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the email is being classified right now', async () => {
      repo.saveManualCategory.mockResolvedValue(false);
      repo.findStatus.mockResolvedValue('PROCESSING');

      await expect(
        service.setCategory('u1', 'e1', EmailCategory.PERSONAL),
      ).rejects.toThrow(ConflictException);
      expect(getById).not.toHaveBeenCalled();
    });
  });
});
