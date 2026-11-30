import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateJobRequestDto } from './dto/create-job-request.dto';
import { JobDto, JobEventDto } from './dto/job-response.dto';
import { ListJobsRequestDto } from './dto/list-jobs-request.dto';
import { JobStatus } from './job-status.enum';

// "date" columns come back from node-pg as JS Dates and shift with the
// timezone, so applied_at is formatted as plain YYYY-MM-DD text instead.
const JOB_COLUMNS = `
  id, source_email_id AS "sourceEmailId", company_name AS "companyName",
  job_title AS "jobTitle", location, salary_text AS "salaryText",
  recruiter_name AS "recruiterName", recruiter_email AS "recruiterEmail",
  status, notes, to_char(applied_at, 'YYYY-MM-DD') AS "appliedAt",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

@Injectable()
export class JobsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async create(userId: string, dto: CreateJobRequestDto): Promise<JobDto> {
    const rows: JobDto[] = await this.dataSource.query(
      `INSERT INTO job_applications
         (user_id, company_name, job_title, location, salary_text,
          recruiter_name, recruiter_email, status, notes, applied_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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
      ],
    );
    return rows[0];
  }

  async findAll(
    userId: string,
    query: ListJobsRequestDto,
  ): Promise<{ rows: JobDto[]; total: number }> {
    const params: unknown[] = [userId];
    let where = 'user_id = $1';
    if (query.status) {
      params.push(query.status);
      where += ` AND status = $${params.length}`;
    }
    const offset = (query.page - 1) * query.pageSize;

    const rows: JobDto[] = await this.dataSource.query(
      `SELECT ${JOB_COLUMNS}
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
}
