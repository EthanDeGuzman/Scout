import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateJobApplications1796033760164 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE job_applications (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                source_email_id uuid REFERENCES emails(id) ON DELETE SET NULL,
                company_name text NOT NULL,
                job_title text NOT NULL,
                location text,
                salary_text text,
                recruiter_name text,
                recruiter_email text,
                status text NOT NULL DEFAULT 'DISCOVERED' CHECK (status IN (
                    'DISCOVERED','INTERESTED','CONTACTED','APPLIED',
                    'INTERVIEW','OFFER','REJECTED','WITHDRAWN')),
                notes text,
                applied_at date,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz
            )
        `);
    await queryRunner.query(
      `CREATE INDEX idx_jobs_user_status ON job_applications (user_id, status)`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_jobs_user_created ON job_applications (user_id, created_at DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_jobs_source_email ON job_applications (source_email_id)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX uq_jobs_user_source_email
         ON job_applications (user_id, source_email_id)
        WHERE source_email_id IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE job_applications`);
  }
}
