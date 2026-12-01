/** Emitted when a sync finishes. The classification module listens for it. */
export const EMAILS_SYNCED = 'emails.synced';

export class EmailsSyncedEvent {
  constructor(
    readonly userId: string,
    readonly newEmails: number,
  ) {}
}
