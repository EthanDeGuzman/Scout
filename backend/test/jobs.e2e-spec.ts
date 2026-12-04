import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { DEMO_USER_EMAIL } from '../src/database/demo-user';
import {
  GetJobResponseDto,
  JobEventDto,
  ListJobsResponseDto,
} from '../src/modules/jobs/dto/job-response.dto';
import { createTestApp } from './helpers/create-test-app';
import { assertTestDatabase, insertEmail, upsertUser } from './helpers/seed';

const API = '/api/v1/jobs';
const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

describe('Jobs (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let demoUserId: string;
  let otherUserId: string;

  const http = () => request(app.getHttpServer());

  async function createJob(
    body: Record<string, unknown> = {},
  ): Promise<GetJobResponseDto> {
    const res = await http()
      .post(API)
      .send({
        companyName: 'Northwind',
        jobTitle: 'Software Engineer',
        ...body,
      })
      .expect(201);
    return res.body as GetJobResponseDto;
  }

  async function getJob(id: string): Promise<GetJobResponseDto> {
    const res = await http().get(`${API}/${id}`).expect(200);
    return res.body as GetJobResponseDto;
  }

  async function insertOtherUsersJob(): Promise<string> {
    const [row]: { id: string }[] = await dataSource.query(
      `INSERT INTO job_applications (user_id, company_name, job_title)
       VALUES ($1, 'Other Co', 'Other Role') RETURNING id`,
      [otherUserId],
    );
    return row.id;
  }

  async function countRows(sql: string, params: unknown[]): Promise<number> {
    const [{ n }]: { n: number }[] = await dataSource.query(sql, params);
    return n;
  }

  async function dropFailTrigger(): Promise<void> {
    await dataSource.query(
      `DROP TRIGGER IF EXISTS e2e_fail_event ON application_events`,
    );
    await dataSource.query(`DROP FUNCTION IF EXISTS e2e_fail_event()`);
  }

  const expectErrorCode = (res: request.Response, code: string) =>
    expect(res.body).toMatchObject({ error: { code } });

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
    // Leftovers from a run that was cut off would collide with the emails
    // this file inserts.
    await dataSource.query(`DELETE FROM emails WHERE user_id = ANY($1)`, [
      [demoUserId, otherUserId],
    ]);
  });

  beforeEach(async () => {
    await dataSource.query(
      `DELETE FROM job_applications WHERE user_id = ANY($1)`,
      [[demoUserId, otherUserId]],
    );
  });

  afterAll(async () => {
    await dataSource.query(
      `DELETE FROM job_applications WHERE user_id = ANY($1)`,
      [[demoUserId, otherUserId]],
    );
    await dataSource.query(`DELETE FROM emails WHERE user_id = ANY($1)`, [
      [demoUserId, otherUserId],
    ]);
    await dataSource.query(`DELETE FROM users WHERE id = $1`, [otherUserId]);
    await app.close();
  });

  describe('POST /jobs', () => {
    it('creates a job with defaults and an empty history', async () => {
      const job = await createJob();

      expect(job).toMatchObject({
        companyName: 'Northwind',
        jobTitle: 'Software Engineer',
        status: 'DISCOVERED',
        location: null,
        salaryText: null,
        recruiterName: null,
        recruiterEmail: null,
        notes: null,
        appliedAt: null,
        sourceEmailId: null,
        updatedAt: null,
        events: [],
      });
    });

    it('trims text and stores blank optional fields as null', async () => {
      const job = await createJob({
        companyName: '  Northwind  ',
        location: '   ',
        notes: '',
      });

      expect(job.companyName).toBe('Northwind');
      expect(job.location).toBeNull();
      expect(job.notes).toBeNull();
    });

    it('returns appliedAt as the same YYYY-MM-DD it was given', async () => {
      const job = await createJob({ appliedAt: '2026-11-30' });

      expect(job.appliedAt).toBe('2026-11-30');
      expect((await getJob(job.id)).appliedAt).toBe('2026-11-30');
    });

    it.each([
      ['a missing company', { companyName: undefined }],
      ['a blank job title', { jobTitle: '   ' }],
      ['an unknown status', { status: 'MAYBE' }],
      ['an impossible date', { appliedAt: '2026-02-31' }],
      ['a date with a time', { appliedAt: '2026-11-30T10:00:00Z' }],
      ['an invalid recruiter email', { recruiterEmail: 'nope' }],
      ['an unknown field', { favourite: true }],
    ])('rejects %s with 400', async (_name, patch) => {
      const res = await http()
        .post(API)
        .send({ companyName: 'Northwind', jobTitle: 'Engineer', ...patch })
        .expect(400);

      expectErrorCode(res, 'VALIDATION_ERROR');
    });
  });

  describe('POST /jobs with sourceEmailId', () => {
    it('links the application to the email', async () => {
      const emailId = await insertEmail(dataSource, demoUserId, {
        key: 'jobs-a',
      });

      const job = await createJob({ sourceEmailId: emailId });

      expect(job.sourceEmailId).toBe(emailId);
    });

    it('returns 409 for a second application from the same email', async () => {
      const emailId = await insertEmail(dataSource, demoUserId, {
        key: 'jobs-b',
      });
      await createJob({ sourceEmailId: emailId });

      const res = await http()
        .post(API)
        .send({
          companyName: 'Other',
          jobTitle: 'Role',
          sourceEmailId: emailId,
        })
        .expect(409);

      expectErrorCode(res, 'CONFLICT');
      expect(
        await countRows(
          `SELECT count(*)::int AS n FROM job_applications WHERE source_email_id = $1`,
          [emailId],
        ),
      ).toBe(1);
    });

    it('allows many applications that have no source email', async () => {
      await createJob();
      await createJob();

      const res = await http().get(API).expect(200);

      expect((res.body as ListJobsResponseDto).total).toBe(2);
    });

    it("returns 404 for an unknown email and for another user's email", async () => {
      const othersEmail = await insertEmail(dataSource, otherUserId, {
        key: 'jobs-other',
      });

      for (const sourceEmailId of [NO_SUCH_ID, othersEmail]) {
        const res = await http()
          .post(API)
          .send({ companyName: 'X', jobTitle: 'Y', sourceEmailId })
          .expect(404);
        expectErrorCode(res, 'NOT_FOUND');
      }
    });

    it('rejects a sourceEmailId that is not a UUID', async () => {
      await http()
        .post(API)
        .send({ companyName: 'X', jobTitle: 'Y', sourceEmailId: 'abc' })
        .expect(400);
    });

    it('keeps the application when its email is deleted', async () => {
      const emailId = await insertEmail(dataSource, demoUserId, {
        key: 'jobs-c',
      });
      const job = await createJob({ sourceEmailId: emailId });

      await dataSource.query(`DELETE FROM emails WHERE id = $1`, [emailId]);

      expect((await getJob(job.id)).sourceEmailId).toBeNull();
    });
  });

  describe('GET /jobs', () => {
    it('lists newest first with paging details', async () => {
      await createJob({ companyName: 'A' });
      await createJob({ companyName: 'B' });
      await createJob({ companyName: 'C' });

      const first = (await http().get(`${API}?pageSize=2`).expect(200))
        .body as ListJobsResponseDto;
      const second = (await http().get(`${API}?pageSize=2&page=2`).expect(200))
        .body as ListJobsResponseDto;

      expect(first.data.map((j) => j.companyName)).toEqual(['C', 'B']);
      expect(second.data.map((j) => j.companyName)).toEqual(['A']);
      expect(first).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    });

    it('filters by status and pages within the filtered set', async () => {
      const a = await createJob({ companyName: 'A' });
      const b = await createJob({ companyName: 'B' });
      await createJob({ companyName: 'C' });
      for (const job of [a, b]) {
        await http()
          .patch(`${API}/${job.id}`)
          .send({ status: 'APPLIED' })
          .expect(200);
      }

      const res = (
        await http().get(`${API}?status=APPLIED&pageSize=1&page=2`).expect(200)
      ).body as ListJobsResponseDto;

      expect(res.total).toBe(2);
      expect(res.data).toHaveLength(1);
      expect(res.data[0].companyName).toBe('A');
    });

    it('gives each job its soonest upcoming interview, or null', async () => {
      const withInterviews = await createJob({ companyName: 'Booked' });
      await createJob({ companyName: 'Quiet' });
      for (const eventDate of [
        '2020-01-01T10:00:00Z', // in the past, so ignored
        '2099-06-01T10:00:00Z',
        '2098-03-01T10:00:00Z', // the soonest of the future ones
      ]) {
        await http()
          .post(`${API}/${withInterviews.id}/events`)
          .send({ eventType: 'INTERVIEW', description: 'Call', eventDate })
          .expect(201);
      }
      // Only interviews count, not notes.
      await http()
        .post(`${API}/${withInterviews.id}/events`)
        .send({
          eventType: 'NOTE',
          description: 'Note',
          eventDate: '2097-01-01T10:00:00Z',
        })
        .expect(201);

      const res = (await http().get(API).expect(200))
        .body as ListJobsResponseDto;
      const byName = Object.fromEntries(
        res.data.map((j) => [j.companyName, j.nextInterviewAt]),
      );

      expect(new Date(byName.Booked as unknown as string).toISOString()).toBe(
        '2098-03-01T10:00:00.000Z',
      );
      expect(byName.Quiet).toBeNull();
    });

    it("does not include another user's jobs", async () => {
      await insertOtherUsersJob();
      await createJob();

      const res = (await http().get(API).expect(200))
        .body as ListJobsResponseDto;

      expect(res.total).toBe(1);
      expect(res.data.map((j) => j.companyName)).toEqual(['Northwind']);
    });

    it.each(['status=BOGUS', 'pageSize=0', 'page=abc'])(
      'rejects ?%s with 400',
      async (query) => {
        await http().get(`${API}?${query}`).expect(400);
      },
    );
  });

  describe('GET /jobs/:id', () => {
    it('returns the job', async () => {
      const job = await createJob();

      expect(await getJob(job.id)).toMatchObject({ id: job.id, events: [] });
    });

    it("returns 404 for an unknown id and for another user's job", async () => {
      const othersJob = await insertOtherUsersJob();

      for (const id of [NO_SUCH_ID, othersJob]) {
        expectErrorCode(
          await http().get(`${API}/${id}`).expect(404),
          'NOT_FOUND',
        );
      }
    });

    it('returns 400 for an id that is not a UUID', async () => {
      await http().get(`${API}/abc`).expect(400);
    });
  });

  describe('PATCH /jobs/:id', () => {
    it('updates the given fields only and sets updatedAt', async () => {
      const job = await createJob({ location: 'Remote' });

      const res = await http()
        .patch(`${API}/${job.id}`)
        .send({ jobTitle: 'Staff Engineer' })
        .expect(200);
      const updated = res.body as GetJobResponseDto;

      expect(updated.jobTitle).toBe('Staff Engineer');
      expect(updated.location).toBe('Remote');
      expect(updated.companyName).toBe('Northwind');
      expect(updated.updatedAt).not.toBeNull();
    });

    it('records a STATUS_CHANGE event when the status changes', async () => {
      const job = await createJob();

      const res = await http()
        .patch(`${API}/${job.id}`)
        .send({ status: 'APPLIED' })
        .expect(200);
      const updated = res.body as GetJobResponseDto;

      expect(updated.status).toBe('APPLIED');
      expect(updated.events).toHaveLength(1);
      expect(updated.events[0]).toMatchObject({
        eventType: 'STATUS_CHANGE',
        description: 'Status changed from DISCOVERED to APPLIED',
      });
    });

    it('records no event when the status is sent unchanged', async () => {
      const job = await createJob({ status: 'APPLIED' });

      await http()
        .patch(`${API}/${job.id}`)
        .send({ status: 'APPLIED' })
        .expect(200);

      expect((await getJob(job.id)).events).toEqual([]);
    });

    it('clears optional fields with null or a blank string', async () => {
      const job = await createJob({
        location: 'Remote',
        salaryText: '€70k',
        notes: 'note',
      });

      const res = await http()
        .patch(`${API}/${job.id}`)
        .send({ location: null, salaryText: '   ', notes: null })
        .expect(200);

      expect(res.body).toMatchObject({
        location: null,
        salaryText: null,
        notes: null,
      });
    });

    it.each([
      ['null companyName', { companyName: null }],
      ['null jobTitle', { jobTitle: null }],
      ['null status', { status: null }],
      ['an unknown status', { status: 'MAYBE' }],
      ['an empty body', {}],
      ['sourceEmailId', { sourceEmailId: NO_SUCH_ID }],
    ])('rejects %s with 400', async (_name, body) => {
      const job = await createJob();

      const res = await http().patch(`${API}/${job.id}`).send(body).expect(400);

      expectErrorCode(res, 'VALIDATION_ERROR');
    });

    it("returns 404 for an unknown id and leaves another user's job alone", async () => {
      const othersJob = await insertOtherUsersJob();

      await http()
        .patch(`${API}/${NO_SUCH_ID}`)
        .send({ notes: 'x' })
        .expect(404);
      await http()
        .patch(`${API}/${othersJob}`)
        .send({ status: 'OFFER' })
        .expect(404);

      const [row]: { status: string }[] = await dataSource.query(
        `SELECT status FROM job_applications WHERE id = $1`,
        [othersJob],
      );
      expect(row.status).toBe('DISCOVERED');
    });

    it('rolls back the status change when the history event cannot be saved', async () => {
      const job = await createJob();
      // A trigger that makes every event insert fail simulates a database
      // error halfway through the transaction.
      // A run that was cut off earlier may have left the trigger behind.
      await dropFailTrigger();
      try {
        await dataSource.query(`
          CREATE OR REPLACE FUNCTION e2e_fail_event() RETURNS trigger AS $$
          BEGIN RAISE EXCEPTION 'forced failure'; END $$ LANGUAGE plpgsql`);
        await dataSource.query(`
          CREATE TRIGGER e2e_fail_event BEFORE INSERT ON application_events
          FOR EACH ROW EXECUTE FUNCTION e2e_fail_event()`);
        const res = await http()
          .patch(`${API}/${job.id}`)
          .send({ status: 'APPLIED', notes: 'must not be saved' })
          .expect(500);
        expectErrorCode(res, 'INTERNAL_ERROR');
      } finally {
        await dropFailTrigger();
      }

      const after = await getJob(job.id);
      expect(after.status).toBe('DISCOVERED');
      expect(after.notes).toBeNull();
      expect(after.events).toEqual([]);
    });
  });

  describe('POST /jobs/:id/events', () => {
    const eventsUrl = (id: string) => `${API}/${id}/events`;

    it('adds a note dated now when no date is given', async () => {
      const job = await createJob();

      const res = await http()
        .post(eventsUrl(job.id))
        .send({ eventType: 'NOTE', description: 'Sent a follow-up' })
        .expect(201);
      const event = res.body as JobEventDto;

      expect(event).toMatchObject({
        eventType: 'NOTE',
        description: 'Sent a follow-up',
      });
      expect(
        Math.abs(Date.now() - new Date(event.eventDate).getTime()),
      ).toBeLessThan(60_000);
    });

    it('stores an interview at the instant given, whatever the offset', async () => {
      const job = await createJob();

      const res = await http()
        .post(eventsUrl(job.id))
        .send({
          eventType: 'INTERVIEW',
          description: 'Phone screen',
          eventDate: '2026-12-10T15:00:00+01:00',
        })
        .expect(201);

      expect(new Date((res.body as JobEventDto).eventDate).toISOString()).toBe(
        '2026-12-10T14:00:00.000Z',
      );
    });

    it('shows events on the job, latest eventDate first', async () => {
      const job = await createJob();
      for (const [description, eventDate] of [
        ['early', '2026-12-01T10:00:00Z'],
        ['late', '2026-12-20T10:00:00Z'],
      ]) {
        await http()
          .post(eventsUrl(job.id))
          .send({ eventType: 'INTERVIEW', description, eventDate })
          .expect(201);
      }

      const events = (await getJob(job.id)).events;

      expect(events.map((e) => e.description)).toEqual(['late', 'early']);
    });

    it.each([
      ['an interview without a date', { eventType: 'INTERVIEW' }],
      [
        'a date without a timezone',
        { eventType: 'INTERVIEW', eventDate: '2026-12-10T14:00:00' },
      ],
      [
        'an impossible date',
        { eventType: 'NOTE', eventDate: '2026-02-31T10:00:00Z' },
      ],
      ['a STATUS_CHANGE type', { eventType: 'STATUS_CHANGE' }],
      ['a blank description', { eventType: 'NOTE', description: '  ' }],
      ['an unknown field', { eventType: 'NOTE', extra: 1 }],
    ])('rejects %s with 400', async (_name, patch) => {
      const job = await createJob();

      const res = await http()
        .post(eventsUrl(job.id))
        .send({ description: 'Something happened', ...patch })
        .expect(400);

      expectErrorCode(res, 'VALIDATION_ERROR');
    });

    it("returns 404 for an unknown job and adds nothing to another user's", async () => {
      const othersJob = await insertOtherUsersJob();
      const body = { eventType: 'NOTE', description: 'hello' };

      await http().post(eventsUrl(NO_SUCH_ID)).send(body).expect(404);
      await http().post(eventsUrl(othersJob)).send(body).expect(404);

      expect(
        await countRows(
          `SELECT count(*)::int AS n FROM application_events WHERE job_application_id = $1`,
          [othersJob],
        ),
      ).toBe(0);
    });
  });

  describe('DELETE /jobs/:id', () => {
    it('deletes the job and its events', async () => {
      const job = await createJob();
      await http()
        .post(`${API}/${job.id}/events`)
        .send({ eventType: 'NOTE', description: 'x' })
        .expect(201);

      await http().delete(`${API}/${job.id}`).expect(204);

      await http().get(`${API}/${job.id}`).expect(404);
      expect(
        await countRows(
          `SELECT count(*)::int AS n FROM application_events WHERE job_application_id = $1`,
          [job.id],
        ),
      ).toBe(0);
    });

    it('returns 404 the second time', async () => {
      const job = await createJob();
      await http().delete(`${API}/${job.id}`).expect(204);

      await http().delete(`${API}/${job.id}`).expect(404);
    });

    it("returns 404 for another user's job and leaves it in place", async () => {
      const othersJob = await insertOtherUsersJob();

      await http().delete(`${API}/${othersJob}`).expect(404);

      expect(
        await countRows(
          `SELECT count(*)::int AS n FROM job_applications WHERE id = $1`,
          [othersJob],
        ),
      ).toBe(1);
    });
  });
});
