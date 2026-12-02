import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { AiAttemptFailedException } from '../../ai/ai-attempt-failed.exception';
import { AI_PROVIDER } from '../../ai/ai-provider.interface';
import type { AIProvider } from '../../ai/ai-provider.interface';
import { AiUnavailableException } from '../../common/errors/ai-unavailable.exception';
import { GetEmailResponseDto } from '../emails/dto/get-email-response.dto';
import { EmailsService } from '../emails/emails.service';
import {
  ClaimedEmail,
  ClassificationRepository,
} from './classification.repository';
import { EmailCategory } from '../../domain/email-category';

export interface ClassifyPendingSummary {
  found: number;
  classified: number;
  failed: number;
}

@Injectable()
export class ClassificationService implements OnModuleInit {
  private readonly logger = new Logger(ClassificationService.name);
  /** Users with a batch in progress. Ollama handles one request at a time. */
  private readonly running = new Set<string>();
  /** Users with new pending emails while their batch was still running. */
  private readonly rerun = new Set<string>();

  constructor(
    private readonly repo: ClassificationRepository,
    private readonly emails: EmailsService,
    @Inject(AI_PROVIDER) private readonly ai: AIProvider,
  ) {}

  /** On startup, free any email a crash left stuck in PROCESSING. */
  async onModuleInit(): Promise<void> {
    const reset = await this.repo.resetStuck();
    if (reset > 0) {
      this.logger.warn(`Reset ${reset} email(s) left in PROCESSING`);
    }
  }

  /** Classify (or re-classify) one email, then return it as it now stands. */
  async classifyOne(userId: string, id: string): Promise<GetEmailResponseDto> {
    const email = await this.claimOrThrow(userId, id);
    await this.process(email);
    return this.emails.getById(userId, id);
  }

  /**
   * Start a batch in the background and say how many emails are waiting. If a
   * batch is already running, it picks the new emails up on its next pass.
   */
  async startPending(userId: string): Promise<{ pending: number }> {
    const pending = await this.repo.countPending(userId);
    void this.runPending(userId);
    return { pending };
  }

  /**
   * Run batches for one user until nothing new arrives. Only one batch runs per
   * user at a time. Never rejects: on an error it logs and stops, and the
   * emails stay PENDING for the next run.
   */
  async runPending(userId: string): Promise<void> {
    if (this.running.has(userId)) {
      // The running batch took its list before these emails arrived.
      this.rerun.add(userId);
      return;
    }

    this.running.add(userId);
    try {
      do {
        this.rerun.delete(userId);
        const summary = await this.classifyPending(userId);
        this.logger.log(
          `Classified pending: ${summary.classified} of ${summary.found}, ${summary.failed} failed`,
        );
      } while (this.rerun.has(userId));
    } catch (error) {
      this.logger.warn(
        `Classification stopped: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      this.running.delete(userId);
      this.rerun.delete(userId);
    }
  }

  /** Classify every pending email, one at a time. */
  async classifyPending(userId: string): Promise<ClassifyPendingSummary> {
    const ids = await this.repo.findPendingIds(userId);
    const summary: ClassifyPendingSummary = {
      found: ids.length,
      classified: 0,
      failed: 0,
    };

    for (const id of ids) {
      const email = await this.repo.claim(userId, id);
      if (!email) continue; // something else took it first

      const outcome = await this.process(email);
      if (outcome === 'classified') summary.classified++;
      else if (outcome !== 'gone') summary.failed++;

      // Ollama itself returned an error. That usually hits every email, so
      // stop here rather than spend an attempt on each one.
      if (outcome === 'server-error') {
        throw new AiUnavailableException('Ollama returned a server error');
      }
    }
    return summary;
  }

  private async claimOrThrow(
    userId: string,
    id: string,
  ): Promise<ClaimedEmail> {
    // An explicit request may re-run an email that is already classified.
    const email = await this.repo.claim(userId, id, true);
    if (email) return email;

    const status = await this.repo.findStatus(userId, id);
    if (status === null) throw new NotFoundException('Email not found');
    throw new ConflictException('Email is already being classified');
  }

  /**
   * Ask the AI and save the outcome. Returns 'classified', 'gone' if the
   * email was deleted meanwhile, or, when the attempt failed (an attempt is
   * counted): 'server-error' for an Ollama 5xx and 'failed' for bad output or
   * a timeout. Anything else (Ollama down, a database error) releases the
   * email without counting an attempt and is rethrown.
   */
  private async process(
    email: ClaimedEmail,
  ): Promise<'classified' | 'failed' | 'server-error' | 'gone'> {
    try {
      const result = await this.ai.classifyEmail(email);
      const saved = await this.repo.saveResult(email.id, result);
      return saved ? 'classified' : 'gone';
    } catch (err) {
      if (err instanceof AiAttemptFailedException) {
        // The message is a fixed string: it never contains email content.
        await this.repo.markFailed(email.id, err.message);
        return err.serverError ? 'server-error' : 'failed';
      }
      await this.repo.release(email.id);
      throw err;
    }
  }

  /** Record a person's correction, then return the email as it now stands. */
  async setCategory(
    userId: string,
    id: string,
    category: EmailCategory,
  ): Promise<GetEmailResponseDto> {
    const saved = await this.repo.saveManualCategory(userId, id, category);
    if (!saved) {
      const status = await this.repo.findStatus(userId, id);
      if (status === null) throw new NotFoundException('Email not found');
      throw new ConflictException(
        'Email is being classified right now; try again in a moment',
      );
    }
    return this.emails.getById(userId, id);
  }
}
