import './helpers/microsoft-env'; // must come first
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  Agent,
  createFakeMicrosoft,
  FAKE_CACHE_SECRET,
  signIn,
} from './helpers/fake-microsoft';
import { createTestApp } from './helpers/create-test-app';
import { assertTestDatabase } from './helpers/seed';

const ALICE = { email: 'alice@e2e-ms.test', homeAccountId: 'e2e-home-alice' };
const BOB = { email: 'bob@e2e-ms.test', homeAccountId: 'e2e-home-bob' };

// Real routes, real sessions, real database. Only Microsoft is a fake.
describe('Microsoft sign-in (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let frontendUrl: string;
  const fake = createFakeMicrosoft();

  const agent = (): Agent => request.agent(app.getHttpServer());
  const me = (a: Agent) => a.get('/api/v1/auth/me');

  const count = async (sql: string, params: unknown[] = []) => {
    const [row]: { count: number }[] = await dataSource.query(sql, params);
    return row.count;
  };
  const userIdOf = async (email: string) => {
    const [row]: { id: string }[] = await dataSource.query(
      `SELECT id FROM users WHERE email = $1`,
      [email],
    );
    return row?.id;
  };

  async function cleanUp() {
    await dataSource.query(
      `DELETE FROM users WHERE email LIKE '%@e2e-ms.test'`,
    );
    await dataSource.query(`DELETE FROM session`);
  }

  beforeAll(async () => {
    app = await createTestApp({ silent: true, override: fake.override });
    fake.attach(app);
    dataSource = app.get(DataSource);
    await assertTestDatabase(dataSource);
    frontendUrl = new URL(
      app
        .get<ConfigService<{ FRONTEND_URL: string }, true>>(ConfigService)
        .get('FRONTEND_URL', { infer: true }),
    ).toString();
  });

  beforeEach(async () => {
    fake.reset();
    await cleanUp();
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  describe('without a session', () => {
    it('answers 401 on a protected route', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .expect(401);

      expect(res.body).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    });

    it.each(['/api/v1/emails', '/api/v1/sync/status', '/api/v1/jobs'])(
      'answers 401 on %s',
      async (path) => {
        await request(app.getHttpServer()).get(path).expect(401);
      },
    );

    it('still serves public routes', async () => {
      await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    });

    it('gives logout to anyone, harmlessly', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .expect(204);
    });
  });

  describe('starting the login', () => {
    it('redirects to Microsoft and starts a session cookie', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/microsoft/login')
        .expect(302);

      expect(res.header.location).toMatch(
        /^https:\/\/login\.example\/authorize\?state=state-1$/,
      );
      const cookie = (res.header['set-cookie'] as unknown as string[]).join(
        ';',
      );
      expect(cookie).toContain('scout.sid=');
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    });

    it('stores the state and PKCE verifier in the session, not in the cookie', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/microsoft/login')
        .expect(302);

      const cookie = (res.header['set-cookie'] as unknown as string[]).join(
        ';',
      );
      expect(cookie).not.toContain('state-1');
      expect(cookie).not.toContain('verifier-1');
      const [row]: {
        sess: { oauth: { state: string; codeVerifier: string } };
      }[] = await dataSource.query(`SELECT sess FROM session`);
      expect(row.sess.oauth).toEqual({
        state: 'state-1',
        codeVerifier: 'verifier-1',
      });
    });
  });

  describe('the callback and its state', () => {
    it('rejects a wrong state, and creates no user, account or login', async () => {
      const a = agent();
      await a.get('/api/v1/auth/microsoft/login').expect(302);

      const res = await a
        .get('/api/v1/auth/microsoft/callback?code=fake-code&state=wrong')
        .expect(302);

      expect(res.header.location).toBe(`${frontendUrl}?login=failed`);
      expect(fake.msal.completeLogin).not.toHaveBeenCalled();
      expect(
        await count(`SELECT count(*)::int AS count FROM microsoft_accounts`),
      ).toBe(0);
      await me(a).expect(401);
    });

    it('rejects a callback with no state at all', async () => {
      const a = agent();
      await a.get('/api/v1/auth/microsoft/login').expect(302);

      const res = await a
        .get('/api/v1/auth/microsoft/callback?code=fake-code')
        .expect(302);

      expect(res.header.location).toBe(`${frontendUrl}?login=failed`);

      expect(fake.msal.completeLogin).not.toHaveBeenCalled();
    });

    it('rejects a callback from a browser that never started a login', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/microsoft/callback?code=fake-code&state=state-1')
        .expect(302);

      expect(res.header.location).toBe(`${frontendUrl}?login=failed`);
      expect(fake.msal.completeLogin).not.toHaveBeenCalled();
    });

    it("rejects another browser's state", async () => {
      const victim = agent();
      const attacker = agent();
      const started = await victim
        .get('/api/v1/auth/microsoft/login')
        .expect(302);
      const victimState = new URL(started.header.location).searchParams.get(
        'state',
      );
      await attacker.get('/api/v1/auth/microsoft/login').expect(302);

      const res = await attacker
        .get(
          `/api/v1/auth/microsoft/callback?code=fake-code&state=${victimState}`,
        )
        .expect(302);

      expect(res.header.location).toBe(`${frontendUrl}?login=failed`);
    });

    it('rejects a replayed callback, because each login attempt works once', async () => {
      const a = agent();
      const started = await a.get('/api/v1/auth/microsoft/login').expect(302);
      const state = new URL(started.header.location).searchParams.get('state');
      const url = `/api/v1/auth/microsoft/callback?code=fake-code&state=${state}`;

      await a.get(url).expect(302);
      const replay = await a.get(url).expect(302);

      expect(replay.header.location).toBe(`${frontendUrl}?login=failed`);
      expect(fake.msal.completeLogin).toHaveBeenCalledTimes(1);
    });

    it('sends the browser back to the frontend when the user declines', async () => {
      const a = agent();
      const started = await a.get('/api/v1/auth/microsoft/login').expect(302);
      const state = new URL(started.header.location).searchParams.get('state');

      const res = await a
        .get(
          `/api/v1/auth/microsoft/callback?state=${state}&error=access_denied&error_description=secret`,
        )
        .expect(302);

      expect(res.header.location).toBe(`${frontendUrl}?login=denied`);
      expect(res.header.location).not.toContain('secret');
      await me(a).expect(401);
    });

    it('sends the browser to the frontend, not a JSON page, when Microsoft rejects the code', async () => {
      const a = agent();
      const started = await a.get('/api/v1/auth/microsoft/login').expect(302);
      const state = new URL(started.header.location).searchParams.get('state');
      fake.msal.completeLogin.mockRejectedValueOnce(new Error('invalid_grant'));

      const res = await a
        .get(`/api/v1/auth/microsoft/callback?code=bad&state=${state}`)
        .expect(302);

      expect(res.header.location).toBe(`${frontendUrl}?login=failed`);
      await me(a).expect(401);
    });

    it('sends the browser to the frontend when the profile cannot be read', async () => {
      const a = agent();
      const started = await a.get('/api/v1/auth/microsoft/login').expect(302);
      const state = new URL(started.header.location).searchParams.get('state');
      fake.graphRequest.mockRejectedValueOnce(new Error('graph down'));

      const res = await a
        .get(`/api/v1/auth/microsoft/callback?code=c&state=${state}`)
        .expect(302);

      expect(res.header.location).toBe(`${frontendUrl}?login=failed`);
      expect(await userIdOf('e2e-user@e2e-ms.test')).toBeUndefined();
    });
  });

  describe('a good login', () => {
    it('lands on the frontend and opens a session for the new user', async () => {
      const a = agent();

      const res = await signIn(a, fake, ALICE);

      expect(res.header.location).toBe(frontendUrl);
      const body = (await me(a).expect(200)).body as Record<string, unknown>;
      expect(body).toMatchObject({
        email: ALICE.email,
        displayName: 'E2E User',
        authMode: 'microsoft',
        outlookStatus: 'CONNECTED',
      });
    });

    it('creates the user from the Outlook email, lower-cased', async () => {
      fake.graphRequest.mockReset();

      await signIn(agent(), fake, {
        email: 'MiXeD@E2E-MS.test',
        homeAccountId: 'e2e-home-mixed',
      });

      expect(await userIdOf('mixed@e2e-ms.test')).toBeDefined();
    });

    it('stores the token cache encrypted, never as plain text', async () => {
      await signIn(agent(), fake, ALICE);

      const [row]: { encrypted_token_cache: string; status: string }[] =
        await dataSource.query(
          `SELECT encrypted_token_cache, status FROM microsoft_accounts`,
        );
      expect(row.encrypted_token_cache).toMatch(/^v1\./);
      expect(row.encrypted_token_cache).not.toContain(FAKE_CACHE_SECRET);
      expect(row.status).toBe('CONNECTED');
    });

    it('gives the browser a new session id at login', async () => {
      const a = agent();
      const started = await a.get('/api/v1/auth/microsoft/login').expect(302);
      const before = (
        started.header['set-cookie'] as unknown as string[]
      )[0].split(';')[0];
      const state = new URL(started.header.location).searchParams.get('state');

      const res = await a
        .get(`/api/v1/auth/microsoft/callback?code=c&state=${state}`)
        .expect(302);

      const after = (res.header['set-cookie'] as unknown as string[])[0].split(
        ';',
      )[0];
      expect(after).not.toBe(before);
    });

    it('never returns token data from /auth/me', async () => {
      const a = agent();
      await signIn(a, fake, ALICE);

      const text = JSON.stringify((await me(a)).body);

      expect(text).not.toContain(FAKE_CACHE_SECRET);
      expect(text).not.toMatch(/token|home|cache/i);
    });

    it('keeps the same user when the account comes back with a different email', async () => {
      await signIn(agent(), fake, ALICE);
      const first = await userIdOf(ALICE.email);

      const returning = agent();
      await signIn(returning, fake, {
        email: 'alice-new-alias@e2e-ms.test',
        homeAccountId: ALICE.homeAccountId,
      });

      expect(await userIdOf('alice-new-alias@e2e-ms.test')).toBeUndefined();
      expect(((await me(returning)).body as { id: string }).id).toBe(first);
      expect(
        await count(
          `SELECT count(*)::int AS count FROM users WHERE email LIKE '%@e2e-ms.test'`,
        ),
      ).toBe(1);
    });
  });

  describe('two users', () => {
    it('keeps each session on its own user, and hides the other one’s data', async () => {
      const alice = agent();
      const bob = agent();
      await signIn(alice, fake, ALICE);
      await signIn(bob, fake, BOB);
      const aliceId = await userIdOf(ALICE.email);
      const [mail]: { id: string }[] = await dataSource.query(
        `INSERT INTO emails (user_id, graph_message_id, subject, sender_address, received_at)
         VALUES ($1, 'e2e-ms-private', 'Private', 'x@y.example', now()) RETURNING id`,
        [aliceId],
      );

      expect(((await me(alice)).body as { email: string }).email).toBe(
        ALICE.email,
      );
      expect(((await me(bob)).body as { email: string }).email).toBe(BOB.email);
      await alice.get(`/api/v1/emails/${mail.id}`).expect(200);
      await bob.get(`/api/v1/emails/${mail.id}`).expect(404);
    });
  });

  describe('logout', () => {
    it('ends the session and removes it from the database', async () => {
      const a = agent();
      await signIn(a, fake, ALICE);
      expect(await count(`SELECT count(*)::int AS count FROM session`)).toBe(1);

      await a.post('/api/v1/auth/logout').expect(204);

      await me(a).expect(401);
      expect(await count(`SELECT count(*)::int AS count FROM session`)).toBe(0);
    });

    it('keeps the user and the Outlook connection', async () => {
      const a = agent();
      await signIn(a, fake, ALICE);

      await a.post('/api/v1/auth/logout').expect(204);

      expect(await userIdOf(ALICE.email)).toBeDefined();
      expect(
        await count(`SELECT count(*)::int AS count FROM microsoft_accounts`),
      ).toBe(1);
    });
  });

  describe('disconnect', () => {
    it('deletes the stored tokens but keeps the login and the emails', async () => {
      const a = agent();
      await signIn(a, fake, ALICE);
      const userId = await userIdOf(ALICE.email);
      await dataSource.query(
        `INSERT INTO emails (user_id, graph_message_id, subject, sender_address, received_at)
         VALUES ($1, 'e2e-ms-keep', 'Keep me', 'x@y.example', now())`,
        [userId],
      );

      await a.post('/api/v1/auth/microsoft/disconnect').expect(204);

      expect(
        await count(`SELECT count(*)::int AS count FROM microsoft_accounts`),
      ).toBe(0);
      expect(
        ((await me(a).expect(200)).body as { outlookStatus: string })
          .outlookStatus,
      ).toBe('NOT_CONNECTED');
      expect(
        await count(
          `SELECT count(*)::int AS count FROM emails WHERE user_id = $1`,
          [userId],
        ),
      ).toBe(1);
    });

    it('can be called twice', async () => {
      const a = agent();
      await signIn(a, fake, ALICE);

      await a.post('/api/v1/auth/microsoft/disconnect').expect(204);
      await a.post('/api/v1/auth/microsoft/disconnect').expect(204);
    });

    it('needs a session', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/microsoft/disconnect')
        .expect(401);
    });
  });

  describe('a login that needs reconnecting', () => {
    it('shows in /auth/me, and signing in again clears it', async () => {
      const a = agent();
      await signIn(a, fake, ALICE);
      await dataSource.query(
        `UPDATE microsoft_accounts SET status = 'NEEDS_RECONNECT'`,
      );

      expect(
        ((await me(a)).body as { outlookStatus: string }).outlookStatus,
      ).toBe('NEEDS_RECONNECT');

      await signIn(a, fake, ALICE);

      expect(
        ((await me(a)).body as { outlookStatus: string }).outlookStatus,
      ).toBe('CONNECTED');
      expect(
        await count(`SELECT count(*)::int AS count FROM microsoft_accounts`),
      ).toBe(1);
    });
  });

  describe('DELETE /me', () => {
    it('deletes the user and everything they own, and ends every session', async () => {
      const laptop = agent();
      const phone = agent();
      await signIn(laptop, fake, ALICE);
      await signIn(phone, fake, ALICE);
      const userId = await userIdOf(ALICE.email);
      await dataSource.query(
        `INSERT INTO emails (user_id, graph_message_id, subject, sender_address, received_at)
         VALUES ($1, 'e2e-ms-gone', 'Gone', 'x@y.example', now())`,
        [userId],
      );
      await signIn(agent(), fake, BOB); // someone else, who must be left alone

      await laptop.delete('/api/v1/me').expect(204);

      expect(await userIdOf(ALICE.email)).toBeUndefined();
      expect(
        await count(
          `SELECT count(*)::int AS count FROM emails WHERE user_id = $1`,
          [userId],
        ),
      ).toBe(0);
      expect(
        await count(
          `SELECT count(*)::int AS count FROM microsoft_accounts WHERE user_id = $1`,
          [userId],
        ),
      ).toBe(0);
      await me(laptop).expect(401);
      await me(phone).expect(401); // the other browser is logged out too
      expect(await userIdOf(BOB.email)).toBeDefined();
      expect(
        await count(
          `SELECT count(*)::int AS count FROM session WHERE sess->>'userId' = $1`,
          [userId],
        ),
      ).toBe(0);
    });

    it('needs a session', async () => {
      await request(app.getHttpServer()).delete('/api/v1/me').expect(401);
    });
  });
});
