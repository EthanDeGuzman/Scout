import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EmailForAI } from '../../ai/ai-provider.interface';
import { DraftDto } from './dto/draft-response.dto';
import { ReplyTone } from '../../domain/reply-tone.enum';

const DRAFT_COLUMNS = `
  id, email_id AS "emailId", tone, generated_body AS "generatedBody",
  edited_body AS "editedBody", status, graph_draft_id AS "graphDraftId",
  model_name AS "modelName", prompt_version AS "promptVersion",
  duration_ms AS "durationMs", created_at AS "createdAt",
  updated_at AS "updatedAt"`;

export interface NewDraft {
  tone: ReplyTone;
  generatedBody: string;
  modelName: string;
  promptVersion: string;
  durationMs: number;
}

export interface DraftForSave {
  /** The edit if there is one, else what the model wrote. */
  text: string;
  /** Set after the first save. */
  graphDraftId: string | null;
  /** The email being replied to, as Outlook knows it. */
  graphMessageId: string;
}

@Injectable()
export class DraftsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async emailExists(userId: string, emailId: string): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM emails WHERE user_id = $1 AND id = $2`,
      [userId, emailId],
    );
    return rows.length > 0;
  }

  /** Only the fields the model is allowed to see. */
  async findEmailForAI(
    userId: string,
    emailId: string,
  ): Promise<EmailForAI | null> {
    const rows: EmailForAI[] = await this.dataSource.query(
      // sender_name is nullable, but the AI provider expects a string.
      `SELECT subject, COALESCE(sender_name, '') AS "senderName",
              sender_address AS "senderAddress", body_text AS "bodyText"
         FROM emails WHERE user_id = $1 AND id = $2`,
      [userId, emailId],
    );
    return rows[0] ?? null;
  }

  async create(
    userId: string,
    emailId: string,
    draft: NewDraft,
  ): Promise<DraftDto> {
    const rows: DraftDto[] = await this.dataSource.query(
      `INSERT INTO reply_drafts
         (user_id, email_id, tone, generated_body, model_name,
          prompt_version, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${DRAFT_COLUMNS}`,
      [
        userId,
        emailId,
        draft.tone,
        draft.generatedBody,
        draft.modelName,
        draft.promptVersion,
        draft.durationMs,
      ],
    );
    return rows[0];
  }

  findByEmail(userId: string, emailId: string): Promise<DraftDto[]> {
    return this.dataSource.query(
      `SELECT ${DRAFT_COLUMNS} FROM reply_drafts
        WHERE user_id = $1 AND email_id = $2
        ORDER BY created_at DESC`,
      [userId, emailId],
    );
  }

  /**
   * Store an edit. The Outlook copy is now out of date, so the status goes back
   * to DRAFT. graph_draft_id stays, so the next save updates the same draft.
   */
  async updateEditedBody(
    userId: string,
    id: string,
    editedBody: string,
  ): Promise<DraftDto | null> {
    // TypeORM returns [rows, affectedCount] for UPDATE.
    const [rows]: [DraftDto[], number] = await this.dataSource.query(
      `UPDATE reply_drafts
          SET edited_body = $3, status = 'DRAFT', updated_at = now()
        WHERE user_id = $1 AND id = $2
        RETURNING ${DRAFT_COLUMNS}`,
      [userId, id, editedBody],
    );
    return rows[0] ?? null;
  }

  /** The text to save plus the two Outlook ids, in one read. */
  async findForSave(userId: string, id: string): Promise<DraftForSave | null> {
    const rows: DraftForSave[] = await this.dataSource.query(
      `SELECT COALESCE(d.edited_body, d.generated_body) AS text,
              d.graph_draft_id AS "graphDraftId",
              e.graph_message_id AS "graphMessageId"
         FROM reply_drafts d
         JOIN emails e ON e.id = d.email_id
        WHERE d.user_id = $1 AND d.id = $2`,
      [userId, id],
    );
    return rows[0] ?? null;
  }

  /**
   * Records the Outlook id. `savedText` is what went to Outlook: if the draft
   * was edited while the save ran, Outlook has the older text, so the status
   * stays DRAFT. The id is kept either way, so the next save updates it.
   */
  async markSaved(
    userId: string,
    id: string,
    graphDraftId: string,
    savedText: string,
  ): Promise<DraftDto | null> {
    // TypeORM returns [rows, affectedCount] for UPDATE.
    const [rows]: [DraftDto[], number] = await this.dataSource.query(
      `UPDATE reply_drafts
          SET status = CASE
                WHEN COALESCE(edited_body, generated_body) = $4
                THEN 'SAVED_TO_OUTLOOK' ELSE 'DRAFT' END,
              graph_draft_id = $3, updated_at = now()
        WHERE user_id = $1 AND id = $2
        RETURNING ${DRAFT_COLUMNS}`,
      [userId, id, graphDraftId, savedText],
    );
    return rows[0] ?? null;
  }
}
