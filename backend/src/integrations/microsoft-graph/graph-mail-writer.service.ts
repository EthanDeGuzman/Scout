import { Injectable, Logger } from '@nestjs/common';
import { GraphClient } from './graph-client';
import { GraphRequestError } from './graph-request.error';
import { GraphTokenSource } from './graph-token-source';
import { MailWriter } from './mail-writer';
import { hasReplyBlock, replyBlock, withReply } from './reply-html';

/** Same id format as the sync, so the ids we store match the ones Graph sends back. */
const IMMUTABLE = { Prefer: 'IdType="ImmutableId"' };

interface GraphDraft {
  id: string;
  isDraft?: boolean;
  parentFolderId?: string;
  body?: { content?: string | null } | null;
}

function isNotFound(error: unknown): boolean {
  return error instanceof GraphRequestError && error.status === 404;
}

@Injectable()
export class GraphMailWriter implements MailWriter {
  private readonly logger = new Logger(GraphMailWriter.name);

  constructor(private readonly graph: GraphClient) {}

  async createReplyDraft(
    tokens: GraphTokenSource,
    graphMessageId: string,
    text: string,
    clientRequestId: string,
  ): Promise<string> {
    // POST is not retried by GraphClient: a retry after a lost response
    // could leave two drafts in Outlook.
    const created = await this.graph.request<GraphDraft>(
      tokens,
      `/me/messages/${encodeURIComponent(graphMessageId)}/createReply`,
      { method: 'POST', body: {}, headers: IMMUTABLE, clientRequestId },
    );

    try {
      await this.patchBody(
        tokens,
        created.id,
        withReply(created.body?.content ?? '', text),
        clientRequestId,
      );
    } catch (error) {
      // The draft exists but we would never store its id, so a retry would
      // make a second one. Remove it, then report the original failure.
      await this.discardDraft(tokens, created.id, clientRequestId);
      throw error;
    }
    return created.id;
  }

  async updateReplyDraft(
    tokens: GraphTokenSource,
    draftId: string,
    text: string,
    clientRequestId: string,
  ): Promise<boolean> {
    try {
      const current = await this.graph.request<GraphDraft>(
        tokens,
        `/me/messages/${encodeURIComponent(draftId)}?$select=id,isDraft,parentFolderId,body`,
        { headers: IMMUTABLE, clientRequestId },
      );
      // Sent from Outlook: the id now points at a sent message. Never edit that.
      if (current.isDraft === false) return false;

      // Deleting a draft in Outlook only moves it to Deleted Items, and the
      // id keeps working there. Outside the Drafts folder it counts as gone.
      const drafts = await this.graph.request<{ id: string }>(
        tokens,
        '/me/mailFolders/drafts?$select=id',
        { headers: IMMUTABLE, clientRequestId },
      );
      if (current.parentFolderId !== drafts.id) return false;

      const html = current.body?.content ?? '';
      let next: string;
      if (hasReplyBlock(html)) {
        next = withReply(html, text);
      } else {
        // Outlook rewrote or removed our block, so there is nothing to swap.
        // Replace the whole body (this loses the quoted original).
        this.logger.warn('Reply block not found in the Outlook draft');
        next = replyBlock(text);
      }
      await this.patchBody(tokens, draftId, next, clientRequestId);
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  private async patchBody(
    tokens: GraphTokenSource,
    draftId: string,
    html: string,
    clientRequestId: string,
  ): Promise<void> {
    await this.graph.request(
      tokens,
      `/me/messages/${encodeURIComponent(draftId)}`,
      {
        method: 'PATCH',
        body: { body: { contentType: 'html', content: html } },
        headers: IMMUTABLE,
        // Same body twice gives the same result, so retrying is safe.
        idempotent: true,
        clientRequestId,
      },
    );
  }

  async discardDraft(
    tokens: GraphTokenSource,
    draftId: string,
    clientRequestId: string,
  ): Promise<void> {
    try {
      await this.graph.request(
        tokens,
        `/me/messages/${encodeURIComponent(draftId)}`,
        {
          method: 'DELETE',
          headers: IMMUTABLE,
          clientRequestId,
        },
      );
    } catch {
      this.logger.warn('Could not remove the half-created Outlook draft');
    }
  }
}
