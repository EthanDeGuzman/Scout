import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReplyDrafts1796041555374 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE reply_drafts (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                email_id uuid NOT NULL REFERENCES emails(id) ON DELETE CASCADE,
                tone text NOT NULL CHECK (tone IN (
                    'PROFESSIONAL','FRIENDLY','ENTHUSIASTIC','CONCISE')),
                generated_body text NOT NULL,
                edited_body text,
                status text NOT NULL DEFAULT 'DRAFT'
                    CHECK (status IN ('DRAFT','SAVED_TO_OUTLOOK')),
                graph_draft_id text,
                model_name text NOT NULL,
                prompt_version text NOT NULL,
                duration_ms integer NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz
            )
        `);
    await queryRunner.query(
      `CREATE INDEX idx_drafts_email_created ON reply_drafts (email_id, created_at DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_drafts_user ON reply_drafts (user_id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE reply_drafts`);
  }
}
