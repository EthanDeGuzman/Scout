import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateApplicationEvents1796033760349 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE application_events (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                job_application_id uuid NOT NULL
                    REFERENCES job_applications(id) ON DELETE CASCADE,
                event_type text NOT NULL
                    CHECK (event_type IN ('STATUS_CHANGE','INTERVIEW','NOTE')),
                description text NOT NULL,
                event_date timestamptz NOT NULL DEFAULT now(),
                created_at timestamptz NOT NULL DEFAULT now()
            )
        `);
    await queryRunner.query(
      `CREATE INDEX idx_events_job_date ON application_events (job_application_id, event_date DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX idx_events_type_date ON application_events (event_type, event_date)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE application_events`);
  }
}
