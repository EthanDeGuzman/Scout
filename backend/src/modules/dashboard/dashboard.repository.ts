import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LATEST_CLASSIFICATION } from '../../database/latest-classification';
import { EmailCategory } from '../emails/email-category.enum';
import {
  EmailCountsDto,
  RecentEventDto,
  StatusCountDto,
  UpcomingInterviewDto,
} from './dto/dashboard-summary-response.dto';

const JOB_RELATED_CATEGORIES = [
  EmailCategory.JOB_OPPORTUNITY,
  EmailCategory.INTERVIEW,
  EmailCategory.APPLICATION_UPDATE,
];
const LIST_LIMIT = 10;

@Injectable()
export class DashboardRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // One pass over the user's emails. FILTER counts only the rows matching its
  // condition, and NULLs (emails with no classification) never match.
  async countEmails(userId: string): Promise<EmailCountsDto> {
    const rows: EmailCountsDto[] = await this.dataSource.query(
      `SELECT count(*)::int AS "totalEmails",
              count(*) FILTER (WHERE c.category = ANY($2::text[]))::int
                AS "jobRelatedEmails",
              count(*) FILTER (WHERE c.requires_action)::int AS "awaitingReply",
              count(*) FILTER (WHERE c.needs_review)::int AS "needsReview"
         FROM emails e ${LATEST_CLASSIFICATION}
        WHERE e.user_id = $1`,
      [userId, JOB_RELATED_CATEGORIES],
    );
    return rows[0];
  }

  // Only statuses that have rows come back. The service adds the zeros.
  countApplicationsByStatus(userId: string): Promise<StatusCountDto[]> {
    return this.dataSource.query(
      `SELECT status, count(*)::int AS count
         FROM job_applications
        WHERE user_id = $1
        GROUP BY status`,
      [userId],
    );
  }

  // "Today or later" is measured from midnight in the database's timezone.
  findUpcomingInterviews(userId: string): Promise<UpcomingInterviewDto[]> {
    return this.dataSource.query(
      `SELECT ev.id AS "eventId", j.id AS "jobId",
              j.company_name AS "companyName", j.job_title AS "jobTitle",
              ev.description, ev.event_date AS "eventDate"
         FROM application_events ev
         JOIN job_applications j ON j.id = ev.job_application_id
        WHERE j.user_id = $1
          AND ev.event_type = 'INTERVIEW'
          AND ev.event_date >= date_trunc('day', now())
        ORDER BY ev.event_date ASC, ev.id
        LIMIT $2`,
      [userId, LIST_LIMIT],
    );
  }

  findRecentEvents(userId: string): Promise<RecentEventDto[]> {
    return this.dataSource.query(
      `SELECT ev.id AS "eventId", j.id AS "jobId",
              j.company_name AS "companyName", j.job_title AS "jobTitle",
              ev.event_type AS "eventType", ev.description,
              ev.created_at AS "createdAt"
         FROM application_events ev
         JOIN job_applications j ON j.id = ev.job_application_id
        WHERE j.user_id = $1
        ORDER BY ev.created_at DESC, ev.id
        LIMIT $2`,
      [userId, LIST_LIMIT],
    );
  }
}
