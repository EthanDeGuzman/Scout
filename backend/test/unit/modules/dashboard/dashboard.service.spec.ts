import { DashboardRepository } from '../../../../src/modules/dashboard/dashboard.repository';
import { DashboardService } from '../../../../src/modules/dashboard/dashboard.service';
import { JobStatus } from '../../../../src/modules/jobs/job-status.enum';

const emailCounts = {
  totalEmails: 5,
  jobRelatedEmails: 2,
  awaitingReply: 1,
  needsReview: 0,
};

describe('DashboardService', () => {
  let repo: Record<
    | 'countEmails'
    | 'countApplicationsByStatus'
    | 'findUpcomingInterviews'
    | 'findRecentEvents',
    jest.Mock
  >;
  let service: DashboardService;

  beforeEach(() => {
    repo = {
      countEmails: jest.fn().mockResolvedValue(emailCounts),
      countApplicationsByStatus: jest.fn().mockResolvedValue([]),
      findUpcomingInterviews: jest.fn().mockResolvedValue([]),
      findRecentEvents: jest.fn().mockResolvedValue([]),
    };
    service = new DashboardService(repo as unknown as DashboardRepository);
  });

  it('lists every status in enum order, with zero for missing ones', async () => {
    repo.countApplicationsByStatus.mockResolvedValue([
      { status: JobStatus.OFFER, count: 1 },
      { status: JobStatus.APPLIED, count: 3 },
    ]);

    const summary = await service.getSummary('user-1');

    expect(summary.applicationsByStatus.map((s) => s.status)).toEqual(
      Object.values(JobStatus),
    );
    expect(
      Object.fromEntries(
        summary.applicationsByStatus.map((s) => [s.status, s.count]),
      ),
    ).toMatchObject({ APPLIED: 3, OFFER: 1, DISCOVERED: 0, WITHDRAWN: 0 });
  });

  it('puts the email counts at the top level next to the lists', async () => {
    const upcomingInterviews = [{ eventId: 'ev-1' }];
    const recentEvents = [{ eventId: 'ev-2' }];
    repo.findUpcomingInterviews.mockResolvedValue(upcomingInterviews);
    repo.findRecentEvents.mockResolvedValue(recentEvents);

    await expect(service.getSummary('user-1')).resolves.toMatchObject({
      ...emailCounts,
      upcomingInterviews,
      recentEvents,
    });
  });

  it('queries every figure for the same user', async () => {
    await service.getSummary('user-1');

    for (const method of Object.values(repo)) {
      expect(method).toHaveBeenCalledWith('user-1');
    }
  });
});
