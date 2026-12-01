import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMicrosoftAccounts1796125071803 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        CREATE TABLE microsoft_accounts (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
            home_account_id text NOT NULL UNIQUE,
            encrypted_token_cache text NOT NULL,
            status text NOT NULL DEFAULT 'CONNECTED'
                CHECK (status IN ('CONNECTED','NEEDS_RECONNECT')),
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        )
`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE microsoft_accounts`);
  }
}
