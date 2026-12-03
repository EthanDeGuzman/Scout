import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { GetEmailResponseDto } from './dto/get-email-response.dto';
import { EmailListItemDto } from './dto/list-emails-response.dto';
import { ListEmailsRequestDto } from './dto/list-emails-request.dto';
import { LATEST_CLASSIFICATION } from '../../database/latest-classification';
import {
  MailMessage,
  MailState,
} from '../../integrations/microsoft-graph/mail-source';

@Injectable()
export class EmailsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findAll(
    userId: string,
    query: ListEmailsRequestDto,
  ): Promise<{ rows: EmailListItemDto[]; total: number }> {
    const { where, params } = this.buildWhere(userId, query);
    const offset = (query.page - 1) * query.pageSize;

    const rows: EmailListItemDto[] = await this.dataSource.query(
      `SELECT e.id, e.subject, e.sender_name AS "senderName",
              e.sender_address AS "senderAddress", e.received_at AS "receivedAt",
              e.is_read AS "isRead", e.processing_status AS "processingStatus",
              c.category, c.requires_action AS "requiresAction",
              c.needs_review AS "needsReview", c.confidence
         FROM emails e ${LATEST_CLASSIFICATION}
        WHERE ${where}
        ORDER BY e.received_at DESC, e.id
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, query.pageSize, offset],
    );

    const counted: { total: number }[] = await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM emails e ${LATEST_CLASSIFICATION}
        WHERE ${where}`,
      params,
    );
    return { rows, total: counted[0].total };
  }

  async findById(
    userId: string,
    id: string,
  ): Promise<GetEmailResponseDto | null> {
    const rows: GetEmailResponseDto[] = await this.dataSource.query(
      `SELECT e.id, e.subject, e.sender_name AS "senderName",
              e.sender_address AS "senderAddress", e.to_addresses AS "toAddresses",
              e.body_text AS "bodyText", e.received_at AS "receivedAt",
              e.is_read AS "isRead", e.processing_status AS "processingStatus",
              e.last_error AS "lastError",
              c.category, c.requires_action AS "requiresAction",
              c.needs_review AS "needsReview", c.confidence, c.reason, c.extracted
         FROM emails e ${LATEST_CLASSIFICATION}
        WHERE e.user_id = $1 AND e.id = $2`,
      [userId, id],
    );
    return rows[0] ?? null;
  }

  /** The id Outlook uses for this email, or null if the user has no such email. */
  async findGraphMessageId(userId: string, id: string): Promise<string | null> {
    const rows: { graphMessageId: string }[] = await this.dataSource.query(
      `SELECT graph_message_id AS "graphMessageId"
         FROM emails WHERE user_id = $1 AND id = $2`,
      [userId, id],
    );
    return rows[0]?.graphMessageId ?? null;
  }

  private buildWhere(userId: string, f: ListEmailsRequestDto) {
    const conditions = ['e.user_id = $1'];
    const params: unknown[] = [userId];
    // Pushes a value and swaps every "?" in the SQL for its $n placeholder.
    const add = (sql: string, value: unknown) => {
      params.push(value);
      conditions.push(sql.replaceAll('?', `$${params.length}`));
    };

    if (f.category) add('c.category = ?', f.category);
    if (f.requiresAction !== undefined)
      add('c.requires_action = ?', f.requiresAction);
    if (f.needsReview !== undefined) add('c.needs_review = ?', f.needsReview);
    if (f.q) {
      // Escape \ % _ so a user's "%" isn't treated as a wildcard.
      const pattern = `%${f.q.replace(/[\\%_]/g, '\\$&')}%`;
      add(
        '(e.subject ILIKE ? OR e.sender_name ILIKE ? OR e.sender_address ILIKE ?)',
        pattern,
      );
    }
    return { where: conditions.join(' AND '), params };
  }

  /**
   * Inserts new messages as PENDING and refreshes the ones we already have.
   * processing_status is never touched on update, so a replayed page cannot
   * re-queue a classified email.
   */
  async upsertSynced(
    userId: string,
    messages: MailMessage[],
  ): Promise<{ created: number; updated: number }> {
    let created = 0;
    await this.dataSource.transaction(async (manager) => {
      for (const m of messages) {
        const rows: { inserted: boolean }[] = await manager.query(
          `INSERT INTO emails
             (user_id, graph_message_id, conversation_id, subject, sender_name,
              sender_address, to_addresses, body_text, received_at, is_read)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (user_id, graph_message_id) DO UPDATE
              SET conversation_id = EXCLUDED.conversation_id,
                  subject = EXCLUDED.subject,
                  sender_name = EXCLUDED.sender_name,
                  sender_address = EXCLUDED.sender_address,
                  to_addresses = EXCLUDED.to_addresses,
                  body_text = EXCLUDED.body_text,
                  received_at = EXCLUDED.received_at,
                  is_read = EXCLUDED.is_read,
                  updated_at = now()
           RETURNING (xmax = 0) AS inserted`,
          [
            userId,
            m.graphMessageId,
            m.conversationId,
            m.subject,
            m.senderName,
            m.senderAddress,
            m.toAddresses,
            m.bodyText,
            m.receivedAt,
            m.isRead,
          ],
        );
        if (rows[0].inserted) created++;
      }
    });
    return { created, updated: messages.length - created };
  }

  /** Sets is_read to Outlook's value where it differs. Returns how many changed. */
  async updateReadFlags(userId: string, states: MailState[]): Promise<number> {
    const rows: { count: number }[] = await this.dataSource.query(
      `WITH changed AS (
         UPDATE emails e
            SET is_read = s.is_read, updated_at = now()
           FROM unnest($2::text[], $3::boolean[]) AS s(graph_message_id, is_read)
          WHERE e.user_id = $1
            AND e.graph_message_id = s.graph_message_id
            AND e.is_read <> s.is_read
         RETURNING 1
       )
       SELECT count(*)::int AS count FROM changed`,
      [
        userId,
        states.map((s) => s.graphMessageId),
        states.map((s) => s.isRead),
      ],
    );
    return rows[0].count;
  }

  /** Ids of emails received since `since` that are not in `listedIds`. */
  async findMissing(
    userId: string,
    since: Date,
    listedIds: string[],
  ): Promise<string[]> {
    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT graph_message_id AS id FROM emails
        WHERE user_id = $1
          AND received_at >= $2
          AND NOT (graph_message_id = ANY($3::text[]))`,
      [userId, since, listedIds],
    );
    return rows.map((r) => r.id);
  }

  /** Deletes emails Outlook says are gone. Cascades to their classifications and drafts. */
  async deleteSynced(
    userId: string,
    graphMessageIds: string[],
  ): Promise<number> {
    const rows: { count: number }[] = await this.dataSource.query(
      `WITH deleted AS (
         DELETE FROM emails
          WHERE user_id = $1 AND graph_message_id = ANY($2)
         RETURNING 1
       )
       SELECT count(*)::int AS count FROM deleted`,
      [userId, graphMessageIds],
    );
    return rows[0].count;
  }
}
