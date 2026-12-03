import { Injectable, Logger } from '@nestjs/common';
import { GraphClient } from './graph-client';
import { GraphRequestError } from './graph-request.error';
import { GraphTokenSource } from './graph-token-source';
import {
  FetchPageOptions,
  MailMessage,
  MailPage,
  MailSource,
  MailState,
} from './mail-source';
import { cleanBodyText } from './clean-body';

const INBOX_PATH = '/me/mailFolders/inbox/messages';
const INBOX_DELTA_PATH = `${INBOX_PATH}/delta`;
const STATES_PAGE_SIZE = 500;
const MAX_STATE_PAGES = 100;
const MESSAGE_FIELDS =
  'id,conversationId,subject,from,toRecipients,body,receivedDateTime,isRead';

/**
 * Immutable ids survive a move between folders. Plain-text bodies. 50 per page.
 * Sent on every page, though the delta tokens already carry the query options.
 */
const PREFER = [
  'IdType="ImmutableId"',
  'odata.maxpagesize=50',
  'outlook.body-content-type="text"',
].join(', ');

interface GraphAddress {
  emailAddress?: { name?: string | null; address?: string | null };
}

interface GraphDeltaItem {
  id: string;
  '@removed'?: { reason?: string };
  conversationId?: string | null;
  subject?: string | null;
  from?: GraphAddress | null;
  toRecipients?: GraphAddress[] | null;
  body?: { content?: string | null } | null;
  receivedDateTime?: string;
  isRead?: boolean;
}

interface GraphDeltaResponse {
  value: GraphDeltaItem[];
  '@odata.nextLink'?: string;
  '@odata.deltaLink'?: string;
}

interface GraphListResponse {
  value: { id: string; isRead?: boolean }[];
  '@odata.nextLink'?: string;
}

/** PostgreSQL text cannot hold NUL characters. */
function clean(value: string | null | undefined): string {
  return (value ?? '').replaceAll('\u0000', '');
}

@Injectable()
export class GraphMailService implements MailSource {
  private readonly logger = new Logger(GraphMailService.name);

  constructor(private readonly graph: GraphClient) {}

  async fetchPage(
    tokens: GraphTokenSource,
    cursor: string | null,
    options: FetchPageOptions,
  ): Promise<MailPage> {
    const response = await this.graph.request<GraphDeltaResponse>(
      tokens,
      cursor ?? this.firstUrl(options.since),
      {
        headers: { Prefer: PREFER },
        clientRequestId: options.clientRequestId,
      },
    );

    const messages: MailMessage[] = [];
    const removedIds: string[] = [];
    for (const item of response.value) {
      if (item['@removed']) {
        removedIds.push(item.id);
      } else if (item.receivedDateTime) {
        messages.push(this.toMessage(item, item.receivedDateTime));
      }
    }

    const skipped = response.value.length - messages.length - removedIds.length;
    if (skipped > 0) {
      this.logger.warn(
        `${skipped} entries had no received date and were skipped`,
      );
    }

    return {
      messages,
      removedIds,
      nextLink: response['@odata.nextLink'] ?? null,
      deltaLink: response['@odata.deltaLink'] ?? null,
    };
  }

  async listStates(
    tokens: GraphTokenSource,
    since: Date,
    clientRequestId: string,
  ): Promise<MailState[]> {
    const filter = encodeURIComponent(
      `receivedDateTime ge ${since.toISOString()}`,
    );
    let url: string | null =
      `${INBOX_PATH}?$select=id,isRead&$filter=${filter}&$top=${STATES_PAGE_SIZE}`;
    const states: MailState[] = [];

    for (let page = 1; url !== null; page++) {
      if (page > MAX_STATE_PAGES) {
        throw new Error(`Graph returned more than ${MAX_STATE_PAGES} pages`);
      }
      const response: GraphListResponse = await this.graph.request(
        tokens,
        url,
        // Same id format as the delta sync, or the ids would not match.
        { headers: { Prefer: 'IdType="ImmutableId"' }, clientRequestId },
      );
      for (const item of response.value) {
        states.push({ graphMessageId: item.id, isRead: item.isRead ?? false });
      }
      url = response['@odata.nextLink'] ?? null;
    }
    return states;
  }

  async confirmGone(
    tokens: GraphTokenSource,
    graphMessageIds: string[],
    clientRequestId: string,
  ): Promise<string[]> {
    if (graphMessageIds.length === 0) return [];
    const options = {
      headers: { Prefer: 'IdType="ImmutableId"' },
      clientRequestId,
    };
    const inbox = await this.graph.request<{ id: string }>(
      tokens,
      `${INBOX_PATH.replace('/messages', '')}?$select=id`,
      options,
    );

    const gone: string[] = [];
    for (const id of graphMessageIds) {
      try {
        const message = await this.graph.request<{ parentFolderId?: string }>(
          tokens,
          `/me/messages/${encodeURIComponent(id)}?$select=parentFolderId`,
          options,
        );
        if (message.parentFolderId !== inbox.id) gone.push(id); // moved out
      } catch (error) {
        if (error instanceof GraphRequestError && error.status === 404) {
          gone.push(id);
        } else {
          throw error;
        }
      }
    }
    return gone;
  }

  async fetchBodyHtml(
    tokens: GraphTokenSource,
    graphMessageId: string,
    clientRequestId: string,
  ): Promise<string | null> {
    try {
      const message = await this.graph.request<{
        body?: { contentType?: string; content?: string | null } | null;
      }>(
        tokens,
        `/me/messages/${encodeURIComponent(graphMessageId)}?$select=body`,
        {
          headers: {
            Prefer: 'IdType="ImmutableId", outlook.body-content-type="html"',
          },
          clientRequestId,
        },
      );
      // A plain-text message comes back as text even when HTML is asked for.
      if (message.body?.contentType?.toLowerCase() !== 'html') return null;
      return clean(message.body.content) || null;
    } catch (error) {
      if (error instanceof GraphRequestError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /** Query options go on the first request only. The tokens carry them forward. */
  private firstUrl(since: Date): string {
    const filter = encodeURIComponent(
      `receivedDateTime ge ${since.toISOString()}`,
    );
    return `${INBOX_DELTA_PATH}?$select=${MESSAGE_FIELDS}&$filter=${filter}`;
  }

  private toMessage(item: GraphDeltaItem, receivedAt: string): MailMessage {
    const to = (item.toRecipients ?? [])
      .map((r) => r.emailAddress?.address)
      .filter((address): address is string => !!address);

    return {
      graphMessageId: item.id,
      conversationId: item.conversationId ?? null,
      subject: clean(item.subject),
      senderName: clean(item.from?.emailAddress?.name) || null,
      senderAddress: clean(item.from?.emailAddress?.address),
      toAddresses: to.length > 0 ? clean(to.join(', ')) : null,
      bodyText: cleanBodyText(clean(item.body?.content)),
      receivedAt,
      isRead: item.isRead ?? false,
    };
  }
}
