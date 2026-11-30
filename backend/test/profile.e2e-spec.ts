import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { DEMO_USER_EMAIL } from '../src/database/demo-user';
import { ProfileResponseDto } from '../src/modules/profile/dto/profile-response.dto';
import { createTestApp } from './helpers/create-test-app';
import { assertTestDatabase, upsertUser } from './helpers/seed';

const API = '/api/v1/profile';

const validProfile = {
  fullName: 'Alex Doe',
  currentTitle: 'Software Engineer',
  yearsExperience: 4,
  summary: 'Backend engineer.',
  skills: ['TypeScript', 'NestJS'],
  preferredTitles: ['Backend Engineer'],
  preferredLocations: ['Remote'],
};

describe('Profile (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let demoUserId: string;
  let otherUserId: string;

  const http = () => request(app.getHttpServer());
  const put = (body: Record<string, unknown>) => http().put(API).send(body);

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
  });

  beforeEach(async () => {
    await dataSource.query(
      `DELETE FROM career_profiles WHERE user_id = ANY($1)`,
      [[demoUserId, otherUserId]],
    );
  });

  afterAll(async () => {
    await dataSource.query(
      `DELETE FROM career_profiles WHERE user_id = ANY($1)`,
      [[demoUserId, otherUserId]],
    );
    await dataSource.query(`DELETE FROM users WHERE id = $1`, [otherUserId]);
    await app.close();
  });

  describe('GET /profile', () => {
    it('returns 404 when there is no profile', async () => {
      const res = await http().get(API).expect(404);

      expectErrorCode(res, 'NOT_FOUND');
    });

    it('returns the saved profile', async () => {
      await put(validProfile).expect(200);

      const res = await http().get(API).expect(200);

      expect(res.body).toMatchObject({
        ...validProfile,
        preferredTone: 'PROFESSIONAL',
      });
    });

    it("does not return another user's profile", async () => {
      await dataSource.query(
        `INSERT INTO career_profiles
           (user_id, full_name, current_title, years_experience, summary)
         VALUES ($1, 'Other', 'Dev', 1, 'Other summary')`,
        [otherUserId],
      );

      await http().get(API).expect(404);
    });
  });

  describe('PUT /profile', () => {
    it('creates the profile with PROFESSIONAL as the default tone', async () => {
      const res = await put(validProfile).expect(200);

      expect(res.body).toMatchObject({
        ...validProfile,
        preferredTone: 'PROFESSIONAL',
      });
    });

    it('replaces every field on a second put and keeps one row', async () => {
      await put(validProfile).expect(200);

      const res = await put({
        ...validProfile,
        fullName: 'Alex Smith',
        skills: [],
        preferredTone: 'FRIENDLY',
      }).expect(200);

      const body = res.body as ProfileResponseDto;
      expect(body.fullName).toBe('Alex Smith');
      expect(body.skills).toEqual([]);
      expect(body.preferredTone).toBe('FRIENDLY');
      const [{ n }]: { n: number }[] = await dataSource.query(
        `SELECT count(*)::int AS n FROM career_profiles WHERE user_id = $1`,
        [demoUserId],
      );
      expect(n).toBe(1);
    });

    it('trims text and drops blank list entries', async () => {
      const res = await put({
        ...validProfile,
        fullName: '  Alex Doe  ',
        skills: [' TypeScript ', '', '   '],
      }).expect(200);

      const body = res.body as ProfileResponseDto;
      expect(body.fullName).toBe('Alex Doe');
      expect(body.skills).toEqual(['TypeScript']);
    });

    it.each([
      ['a missing full name', { fullName: undefined }],
      ['a blank full name', { fullName: '   ' }],
      ['negative years of experience', { yearsExperience: -1 }],
      ['fractional years of experience', { yearsExperience: 2.5 }],
      ['an unknown tone', { preferredTone: 'ANGRY' }],
      ['skills that are not a list', { skills: 'TypeScript' }],
      ['a non-string skill', { skills: [1] }],
      ['an unknown field', { nickname: 'Al' }],
    ])('rejects %s with 400', async (_name, change) => {
      const res = await put({ ...validProfile, ...change }).expect(400);

      expectErrorCode(res, 'VALIDATION_ERROR');
    });
  });
});
