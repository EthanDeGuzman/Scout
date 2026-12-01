import { GraphTokenSource } from './graph-token-source';

/** One email in Scout's own shape. Nothing outside the integration reads Graph JSON. */
export interface MailMessage {
  graphMessageId: string;
  conversationId: string | null;
  subject: string;
  senderName: string | null;
  senderAddress: string;
  toAddresses: string | null;
  bodyText: string;
  /** ISO 8601 timestamp. */
  receivedAt: string;
  isRead: boolean;
}

export interface MailPage {
  messages: MailMessage[];
  /** Ids of messages Graph says were deleted or moved out of the Inbox. */
  removedIds: string[];
  /** More pages in this round: pass it to the next fetchPage call. */
  nextLink: string | null;
  /** The round is finished. Save it and pass it next time to get only changes. */
  deltaLink: string | null;
}

export interface FetchPageOptions {
  /** Oldest message to fetch. Only used when `cursor` is null (a full sync). */
  since: Date;
  /** Ties every request of one sync together in Microsoft's logs. */
  clientRequestId: string;
}

export interface MailSource {
  /** `cursor` is null for the first request of a full sync, else a nextLink or deltaLink. */
  fetchPage(
    tokens: GraphTokenSource,
    cursor: string | null,
    options: FetchPageOptions,
  ): Promise<MailPage>;
}

export const MAIL_SOURCE = Symbol('MAIL_SOURCE');
