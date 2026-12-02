import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  EMAILS_SYNCED,
  EmailsSyncedEvent,
} from '../../common/events/emails-synced.event';
import { ClassificationService } from './classification.service';

/** Classifies new emails when a sync finishes. */
@Injectable()
export class ClassificationListener {
  constructor(private readonly classification: ClassificationService) {}

  @OnEvent(EMAILS_SYNCED)
  handleEmailsSynced(event: EmailsSyncedEvent): Promise<void> {
    return this.classification.runPending(event.userId);
  }
}
