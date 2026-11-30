import { Injectable } from '@nestjs/common';
import { JobStatus } from '../jobs/job-status.enum';
import { DashboardRepository } from './dashboard.repository';
import { DashboardSummaryResponseDto } from './dto/dashboard-summary-response.dto';

@Injectable()
export class DashboardService {
  constructor(private readonly repo: DashboardRepository) {}

  async getSummary(userId: string): Promise<DashboardSummaryResponseDto> {
    // The four queries don't depend on each other, so run them together.
    const [emailCounts, statusRows, upcomingInterviews, recentEvents] =
      await Promise.all([
        this.repo.countEmails(userId),
        this.repo.countApplicationsByStatus(userId),
        this.repo.findUpcomingInterviews(userId),
        this.repo.findRecentEvents(userId),
      ]);

    // Always return every status, in enum order, so clients don't handle gaps.
    const counts = new Map(statusRows.map((r) => [r.status, r.count]));
    const applicationsByStatus = Object.values(JobStatus).map((status) => ({
      status,
      count: counts.get(status) ?? 0,
    }));

    return {
      ...emailCounts,
      applicationsByStatus,
      upcomingInterviews,
      recentEvents,
    };
  }
}
