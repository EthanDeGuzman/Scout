import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCareerProfiles1796041555187 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE career_profiles (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
                full_name text NOT NULL,
                current_title text NOT NULL,
                years_experience integer NOT NULL CHECK (years_experience >= 0),
                summary text NOT NULL,
                skills text[] NOT NULL DEFAULT '{}',
                preferred_titles text[] NOT NULL DEFAULT '{}',
                preferred_locations text[] NOT NULL DEFAULT '{}',
                preferred_tone text NOT NULL DEFAULT 'PROFESSIONAL' CHECK (preferred_tone IN (
                    'PROFESSIONAL','FRIENDLY','ENTHUSIASTIC','CONCISE')),
                updated_at timestamptz NOT NULL DEFAULT now()
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE career_profiles`);
  }
}
