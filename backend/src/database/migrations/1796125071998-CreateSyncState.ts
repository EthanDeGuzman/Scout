import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSyncState1796125071998 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE sync_state (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            folder text NOT NULL DEFAULT 'inbox',
            delta_link text,
            last_synced_at timestamptz,
            last_status text NOT NULL
                CHECK (last_status IN ('SUCCESS','FAILED','RUNNING')),
            last_error text,
            last_error_code text,
            updated_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (user_id, folder)
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE sync_state`);
  }
}
