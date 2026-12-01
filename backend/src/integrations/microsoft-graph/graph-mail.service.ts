import { Injectable } from '@nestjs/common';
import { GraphClient } from './graph-client';
import { GraphTokenSource } from './graph-token-source';
import {
  FetchPageOptions,
  MailMessage,
  MailPage,
  MailSource,
} from './mail-source';

const INBOX_DELTA_PATH = '/me/mailFolders/inbox/messages/delta';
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

/** PostgreSQL text cannot hold NUL characters. */
function clean(value: string | null | undefined): string {
  return (value ?? '').replaceAll('\u0000', '');
}

@Injectable()
export class GraphMailService implements MailSource {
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

    return {
      messages,
      removedIds,
      nextLink: response['@odata.nextLink'] ?? null,
      deltaLink: response['@odata.deltaLink'] ?? null,
    };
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
      bodyText: clean(item.body?.content),
      receivedAt,
      isRead: item.isRead ?? false,
    };
  }
}
