import { GraphTokenSource } from './graph-token-source';

export interface MailWriter {
  /** Creates a reply draft in Outlook with `text` above the quoted original. Returns the draft's id. */
  createReplyDraft(
    tokens: GraphTokenSource,
    graphMessageId: string,
    text: string,
    clientRequestId: string,
  ): Promise<string>;

  /**
   * Replaces the reply text in an existing draft. Returns false when the draft
   * is gone (deleted or moved out of Drafts in Outlook, or already sent), so
   * the caller can create a new one.
   */
  updateReplyDraft(
    tokens: GraphTokenSource,
    draftId: string,
    text: string,
    clientRequestId: string,
  ): Promise<boolean>;

  /** Best effort: removes a draft Scout created but could not record. Never throws. */
  discardDraft(
    tokens: GraphTokenSource,
    draftId: string,
    clientRequestId: string,
  ): Promise<void>;
}

export const MAIL_WRITER = Symbol('MAIL_WRITER');
