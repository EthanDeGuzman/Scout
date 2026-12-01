import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  EMAILS_SYNCED,
  EmailsSyncedEvent,
} from '../../common/events/emails-synced.event';
import { ClassificationService } from './classification.service';

/** Classifies new emails when a sync finishes. */
@Injectable()
export class ClassificationListener {
  private readonly logger = new Logger(ClassificationListener.name);
  /** Users with a batch in progress. Ollama handles one request at a time. */
  private readonly running = new Set<string>();
  /** Users whose sync finished while their batch was still running. */
  private readonly rerun = new Set<string>();

  constructor(private readonly classification: ClassificationService) {}

  @OnEvent(EMAILS_SYNCED)
  async handleEmailsSynced(event: EmailsSyncedEvent): Promise<void> {
    const { userId } = event;

    if (this.running.has(userId)) {
      // The running batch took its list before these emails arrived.
      this.rerun.add(userId);
      return;
    }

    this.running.add(userId);
    try {
      do {
        this.rerun.delete(userId);
        const summary = await this.classification.classifyPending(userId);
        this.logger.log(
          `Classified after sync: ${summary.classified} of ${summary.found}, ${summary.failed} failed`,
        );
      } while (this.rerun.has(userId));
    } catch (error) {
      // No HTTP response to put this in. Emails stay PENDING for the next run.
      this.logger.warn(
        `Classification after sync stopped: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      this.running.delete(userId);
      this.rerun.delete(userId);
    }
  }
}
