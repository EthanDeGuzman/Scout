import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { DEMO_USER_EMAIL } from '../src/database/demo-user';
import { createTestApp } from './helpers/create-test-app';
import { assertTestDatabase, upsertUser } from './helpers/seed';

// Demo mode is the default in .env.test. Microsoft login must not exist, and
// the destructive routes must not reach the seeded demo user.
describe('Auth in demo mode (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp({ silent: true });
    dataSource = app.get(DataSource);
    await assertTestDatabase(dataSource);
    await upsertUser(dataSource, DEMO_USER_EMAIL, 'Demo User');
  });

  afterAll(async () => {
    await app.close();
  });

  it('shows the demo user, with no Outlook connection', async () => {
    const res = await http().get('/api/v1/auth/me').expect(200);

    expect(res.body).toMatchObject({
      email: DEMO_USER_EMAIL,
      authMode: 'demo',
      outlookStatus: 'NOT_CONNECTED',
    });
  });

  it.each([
    '/api/v1/auth/microsoft/login',
    '/api/v1/auth/microsoft/callback?code=c&state=s',
  ])('answers 404 on %s, as if sign-in did not exist', async (path) => {
    const res = await http().get(path).expect(404);

    expect(res.body).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it('refuses DELETE /me with 403, so the demo user survives', async () => {
    const res = await http().delete('/api/v1/me').expect(403);

    expect(res.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    const rows: unknown[] = await dataSource.query(
      `SELECT 1 FROM users WHERE email = $1`,
      [DEMO_USER_EMAIL],
    );
    expect(rows).toHaveLength(1);
  });

  it('answers 409 OUTLOOK_RECONNECT_REQUIRED to POST /sync, as there is no Outlook account', async () => {
    const res = await http().post('/api/v1/sync').expect(409);

    expect(res.body).toMatchObject({
      error: { code: 'OUTLOOK_RECONNECT_REQUIRED' },
    });
  });

  it('reports NEVER for the sync status', async () => {
    const res = await http().get('/api/v1/sync/status').expect(200);

    expect(res.body).toMatchObject({ status: 'NEVER' });
  });

  it('accepts logout and disconnect without harm', async () => {
    await http().post('/api/v1/auth/logout').expect(204);
    await http().post('/api/v1/auth/microsoft/disconnect').expect(204);
  });
});
