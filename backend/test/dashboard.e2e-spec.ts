import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { DEMO_USER_EMAIL } from '../src/database/demo-user';
import { DashboardSummaryResponseDto } from '../src/modules/dashboard/dto/dashboard-summary-response.dto';
import { GetJobResponseDto } from '../src/modules/jobs/dto/job-response.dto';
import { JobStatus } from '../src/modules/jobs/job-status.enum';
import { createTestApp } from './helpers/create-test-app';
import { assertTestDatabase, insertEmail, upsertUser } from './helpers/seed';

const daysFromNow = (days: number): string =>
  new Date(Date.now() + days * 86_400_000).toISOString();

describe('Dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let demoUserId: string;
  let otherUserId: string;
  let charlieId: string;

  const http = () => request(app.getHttpServer());

  async function createJob(companyName: string): Promise<GetJobResponseDto> {
    const res = await http()
      .post('/api/v1/jobs')
      .send({ companyName, jobTitle: 'Engineer' })
      .expect(201);
    return res.body as GetJobResponseDto;
  }

  const applyTo = (id: string) =>
    http().patch(`/api/v1/jobs/${id}`).send({ status: 'APPLIED' }).expect(200);

  const addEvent = (
    id: string,
    body: { eventType: string; description: string; eventDate?: string },
  ) => http().post(`/api/v1/jobs/${id}/events`).send(body).expect(201);

  const summary = async (): Promise<DashboardSummaryResponseDto> =>
    (await http().get('/api/v1/dashboard/summary').expect(200))
      .body as DashboardSummaryResponseDto;

  async function clean(): Promise<void> {
    const users = [demoUserId, otherUserId];
    await dataSource.query(
      `DELETE FROM job_applications WHERE user_id = ANY($1)`,
      [users],
    );
    await dataSource.query(`DELETE FROM emails WHERE user_id = ANY($1)`, [
      users,
    ]);
  }

  beforeAll(async () => {
    app = await createTestApp({ silent: true });
    dataSource = app.get(DataSource);
    await assertTestDatabase(dataSource);
    demoUserId = await upsertUser(dataSource, DEMO_USER_EMAIL, 'Demo User');
    otherUserId = await upsertUser(
      dataSource,
      'other@scout.test',
      'Other User',
    );
    await clean();

    // Demo user: 4 emails, 2 job-related, 2 needing action, 1 needing review.
    await insertEmail(dataSource, demoUserId, {
      key: 'dash-job',
      category: 'JOB_OPPORTUNITY',
      requiresAction: true,
    });
    await insertEmail(dataSource, demoUserId, {
      key: 'dash-interview',
      category: 'INTERVIEW',
      requiresAction: true,
      needsReview: true,
    });
    await insertEmail(dataSource, demoUserId, {
      key: 'dash-news',
      category: 'NEWSLETTER',
    });
    await insertEmail(dataSource, demoUserId, { key: 'dash-pending' });

    // Another user's data must never show up in the demo user's figures.
    await insertEmail(dataSource, otherUserId, {
      key: 'dash-other',
      category: 'INTERVIEW',
      requiresAction: true,
    });
    const [otherJob]: { id: string }[] = await dataSource.query(
      `INSERT INTO job_applications (user_id, company_name, job_title, status)
       VALUES ($1, 'Other Co', 'Role', 'OFFER') RETURNING id`,
      [otherUserId],
    );
    await dataSource.query(
      `INSERT INTO application_events
         (job_application_id, event_type, description, event_date)
       VALUES ($1, 'INTERVIEW', 'other user interview', $2)`,
      [otherJob.id, daysFromNow(3)],
    );

    // Demo user's jobs. The calls are ordered: recentEvents sorts by when
    // each event was recorded.
    const alpha = await createJob('Alpha');
    const bravo = await createJob('Bravo');
    const charlie = await createJob('Charlie');
    charlieId = charlie.id;
    await applyTo(alpha.id);
    await applyTo(bravo.id);
    await addEvent(alpha.id, {
      eventType: 'INTERVIEW',
      description: 'Alpha final round',
      eventDate: daysFromNow(2),
    });
    await addEvent(bravo.id, {
      eventType: 'INTERVIEW',
      description: 'Bravo phone screen',
      eventDate: daysFromNow(1),
    });
    await addEvent(alpha.id, {
      eventType: 'INTERVIEW',
      description: 'Alpha first round',
      eventDate: daysFromNow(-2),
    });
    await addEvent(charlie.id, {
      eventType: 'NOTE',
      description: 'Follow-up note',
    });
  });

  afterAll(async () => {
    await clean();
    await dataSource.query(`DELETE FROM users WHERE id = $1`, [otherUserId]);
    await app.close();
  });

  it("counts the user's emails", async () => {
    expect(await summary()).toMatchObject({
      totalEmails: 4,
      jobRelatedEmails: 2,
      awaitingReply: 2,
      needsReview: 1,
    });
  });

  it('counts applications for every status', async () => {
    const { applicationsByStatus } = await summary();
    const expected: Partial<Record<JobStatus, number>> = {
      [JobStatus.APPLIED]: 2,
      [JobStatus.DISCOVERED]: 1,
    };

    expect(applicationsByStatus).toEqual(
      Object.values(JobStatus).map((status) => ({
        status,
        count: expected[status] ?? 0,
      })),
    );
  });

  it('lists upcoming interviews soonest first and skips past ones', async () => {
    const { upcomingInterviews } = await summary();

    expect(
      upcomingInterviews.map((i) => [i.companyName, i.description]),
    ).toEqual([
      ['Bravo', 'Bravo phone screen'],
      ['Alpha', 'Alpha final round'],
    ]);
  });

  it('lists recent events, newest recorded first, for this user only', async () => {
    const { recentEvents } = await summary();

    expect(recentEvents).toHaveLength(6);
    expect(recentEvents[0]).toMatchObject({
      companyName: 'Charlie',
      eventType: 'NOTE',
      description: 'Follow-up note',
    });
    expect(recentEvents[5]).toMatchObject({
      companyName: 'Alpha',
      eventType: 'STATUS_CHANGE',
    });
    expect(recentEvents.map((e) => e.companyName)).not.toContain('Other Co');
  });

  // Keep this last: it adds events to the data above.
  it('caps recent events at ten', async () => {
    for (let i = 0; i < 5; i++) {
      await addEvent(charlieId, {
        eventType: 'NOTE',
        description: `extra ${i}`,
      });
    }

    expect((await summary()).recentEvents).toHaveLength(10);
  });
});
