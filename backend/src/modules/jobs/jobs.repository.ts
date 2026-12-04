import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateJobRequestDto } from './dto/create-job-request.dto';
import { JobDto, JobEventDto, JobListItemDto } from './dto/job-response.dto';
import { ListJobsRequestDto } from './dto/list-jobs-request.dto';
import { JobStatus } from './job-status.enum';
import { UpdateJobRequestDto } from './dto/update-job-request.dto';
import { CreateJobEventRequestDto } from './dto/create-job-event-request.dto';

// "date" columns come back from node-pg as JS Dates and shift with the
// timezone, so applied_at is formatted as plain YYYY-MM-DD text instead.
const JOB_COLUMNS = `
  id, source_email_id AS "sourceEmailId", company_name AS "companyName",
  job_title AS "jobTitle", location, salary_text AS "salaryText",
  recruiter_name AS "recruiterName", recruiter_email AS "recruiterEmail",
  status, notes, to_char(applied_at, 'YYYY-MM-DD') AS "appliedAt",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

// Whitelist of updatable fields. Column names come from here, never from user input.
const UPDATE_COLUMNS: Record<keyof UpdateJobRequestDto, string> = {
  companyName: 'company_name',
  jobTitle: 'job_title',
  location: 'location',
  salaryText: 'salary_text',
  recruiterName: 'recruiter_name',
  recruiterEmail: 'recruiter_email',
  status: 'status',
  notes: 'notes',
  appliedAt: 'applied_at',
};

@Injectable()
export class JobsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async emailExists(userId: string, emailId: string): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM emails WHERE user_id = $1 AND id = $2`,
      [userId, emailId],
    );
    return rows.length > 0;
  }

  async create(userId: string, dto: CreateJobRequestDto): Promise<JobDto> {
    const rows: JobDto[] = await this.dataSource.query(
      `INSERT INTO job_applications
         (user_id, company_name, job_title, location, salary_text,
          recruiter_name, recruiter_email, status, notes, applied_at,
          source_email_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING ${JOB_COLUMNS}`,
      [
        userId,
        dto.companyName,
        dto.jobTitle,
        dto.location ?? null,
        dto.salaryText ?? null,
        dto.recruiterName ?? null,
        dto.recruiterEmail ?? null,
        dto.status ?? JobStatus.DISCOVERED,
        dto.notes ?? null,
        dto.appliedAt ?? null,
        dto.sourceEmailId ?? null,
      ],
    );
    return rows[0];
  }

  async findAll(
    userId: string,
    query: ListJobsRequestDto,
  ): Promise<{ rows: JobListItemDto[]; total: number }> {
    const params: unknown[] = [userId];
    let where = 'user_id = $1';
    if (query.status) {
      params.push(query.status);
      where += ` AND status = $${params.length}`;
    }
    const offset = (query.page - 1) * query.pageSize;

    // The interview cutoff (start of today) matches the dashboard's upcoming interviews.
    const rows: JobListItemDto[] = await this.dataSource.query(
      `SELECT ${JOB_COLUMNS},
              (SELECT min(ev.event_date)
                 FROM application_events ev
                WHERE ev.job_application_id = job_applications.id
                  AND ev.event_type = 'INTERVIEW'
                  AND ev.event_date >= date_trunc('day', now()))
                AS "nextInterviewAt"
         FROM job_applications
        WHERE ${where}
        ORDER BY created_at DESC, id
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, query.pageSize, offset],
    );
    const counted: { total: number }[] = await this.dataSource.query(
      `SELECT count(*)::int AS total FROM job_applications WHERE ${where}`,
      params,
    );
    return { rows, total: counted[0].total };
  }

  async findById(userId: string, id: string): Promise<JobDto | null> {
    const rows: JobDto[] = await this.dataSource.query(
      `SELECT ${JOB_COLUMNS} FROM job_applications
        WHERE user_id = $1 AND id = $2`,
      [userId, id],
    );
    return rows[0] ?? null;
  }

  findEvents(userId: string, jobId: string): Promise<JobEventDto[]> {
    return this.dataSource.query(
      `SELECT e.id, e.event_type AS "eventType", e.description,
              e.event_date AS "eventDate", e.created_at AS "createdAt"
         FROM application_events e
         JOIN job_applications j ON j.id = e.job_application_id
        WHERE j.user_id = $1 AND e.job_application_id = $2
        ORDER BY e.event_date DESC, e.id`,
      [userId, jobId],
    );
  }

  async delete(userId: string, id: string): Promise<boolean> {
    // TypeORM returns [rows, affectedCount] for DELETE, not just rows.
    const [, affected]: [unknown[], number] = await this.dataSource.query(
      `DELETE FROM job_applications WHERE user_id = $1 AND id = $2`,
      [userId, id],
    );
    return affected > 0;
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateJobRequestDto,
  ): Promise<JobDto | null> {
    return this.dataSource.transaction(async (manager) => {
      // FOR UPDATE locks the row, so two concurrent status changes can't both
      // read the same "old" status and write contradictory history.
      const current: { status: JobStatus }[] = await manager.query(
        `SELECT status FROM job_applications
          WHERE user_id = $1 AND id = $2 FOR UPDATE`,
        [userId, id],
      );
      if (!current[0]) return null;

      const params: unknown[] = [userId, id];
      const sets = ['updated_at = now()'];
      for (const [field, column] of Object.entries(UPDATE_COLUMNS)) {
        const value = dto[field as keyof UpdateJobRequestDto];
        if (value === undefined) continue;
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      }

      // TypeORM returns [rows, affectedCount] for UPDATE.
      const [rows]: [JobDto[], number] = await manager.query(
        `UPDATE job_applications SET ${sets.join(', ')}
          WHERE user_id = $1 AND id = $2
          RETURNING ${JOB_COLUMNS}`,
        params,
      );

      if (dto.status && dto.status !== current[0].status) {
        await manager.query(
          `INSERT INTO application_events
             (job_application_id, event_type, description)
           VALUES ($1, 'STATUS_CHANGE', $2)`,
          [id, `Status changed from ${current[0].status} to ${dto.status}`],
        );
      }
      return rows[0];
    });
  }

  // Inserts only if the job belongs to the user, in one statement, so there is
  // no gap between "check ownership" and "write". null means no such job.
  async createEvent(
    userId: string,
    jobId: string,
    dto: CreateJobEventRequestDto,
  ): Promise<JobEventDto | null> {
    const rows: JobEventDto[] = await this.dataSource.query(
      `INSERT INTO application_events
         (job_application_id, event_type, description, event_date)
       SELECT id, $3::text, $4::text, COALESCE($5::timestamptz, now())
         FROM job_applications
        WHERE id = $1 AND user_id = $2
       RETURNING id, event_type AS "eventType", description,
                 event_date AS "eventDate", created_at AS "createdAt"`,
      [jobId, userId, dto.eventType, dto.description, dto.eventDate ?? null],
    );
    return rows[0] ?? null;
  }
}
