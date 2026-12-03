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

/** An email's id and read flag, as Outlook has them now. */
export interface MailState {
  graphMessageId: string;
  isRead: boolean;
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

  /**
   * Every Inbox message received since `since`, with only its read flag. Delta
   * can miss read-state changes, so Scout compares against this list.
   */
  listStates(
    tokens: GraphTokenSource,
    since: Date,
    clientRequestId: string,
  ): Promise<MailState[]>;

  /**
   * Of these ids, the ones that are really gone from the Inbox (deleted or
   * moved). A paged list can skip a message that still exists, so a missing id
   * is only a suspect until Graph confirms it.
   */
  confirmGone(
    tokens: GraphTokenSource,
    graphMessageIds: string[],
    clientRequestId: string,
  ): Promise<string[]>;

  /**
   * The message's original HTML body, fetched when someone opens it. Scout does
   * not store it. Null when the message no longer exists in Outlook.
   */
  fetchBodyHtml(
    tokens: GraphTokenSource,
    graphMessageId: string,
    clientRequestId: string,
  ): Promise<string | null>;
}

export const MAIL_SOURCE = Symbol('MAIL_SOURCE');
