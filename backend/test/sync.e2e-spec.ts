import './helpers/microsoft-env'; // must come first
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  AI_PROVIDER,
  ClassificationResult,
} from '../src/ai/ai-provider.interface';
import { OutlookReconnectRequiredException } from '../src/common/errors/outlook-reconnect-required.exception';
import { GraphRequestError } from '../src/integrations/microsoft-graph/graph-request.error';
import {
  MAIL_SOURCE,
  MailMessage,
  MailPage,
} from '../src/integrations/microsoft-graph/mail-source';
import { MicrosoftAccountsRepository } from '../src/modules/auth/microsoft-accounts.repository';
import { EmailsRepository } from '../src/modules/emails/emails.repository';
import { EmailCategory } from '../src/domain/email-category';
import { createTestApp } from './helpers/create-test-app';
import { Agent, createFakeMicrosoft, signIn } from './helpers/fake-microsoft';
import { assertTestDatabase } from './helpers/seed';

const USER = { email: 'syncer@e2e-ms.test', homeAccountId: 'e2e-home-syncer' };
const OTHER = {
  email: 'other-syncer@e2e-ms.test',
  homeAccountId: 'e2e-home-other',
};
const DELTA_1 = 'https://graph.microsoft.com/v1.0/me/delta?$deltatoken=one';
const DELTA_2 = 'https://graph.microsoft.com/v1.0/me/delta?$deltatoken=two';
const NEXT = 'https://graph.microsoft.com/v1.0/me/delta?$skiptoken=page2';

const aiResult: ClassificationResult = {
  category: EmailCategory.JOB_OPPORTUNITY,
  confidence: 0.9,
  requiresAction: true,
  reason: 'fake',
  extracted: {
    company: null,
    jobTitle: null,
    location: null,
    salary: null,
    recruiterName: null,
  },
  needsReview: false,
  modelName: 'fake-model',
  promptVersion: 'fake_v1',
  durationMs: 1,
};

const message = (id: string, subject = `Subject ${id}`): MailMessage => ({
  graphMessageId: id,
  conversationId: `conv-${id}`,
  subject,
  senderName: 'Sender',
  senderAddress: 'sender@example.com',
  toAddresses: 'me@outlook.com',
  bodyText: `Body of ${id}`,
  receivedAt: '2026-06-01T10:00:00Z',
  isRead: false,
});

const page = (overrides: Partial<MailPage> = {}): MailPage => ({
  messages: [],
  removedIds: [],
  nextLink: null,
  deltaLink: DELTA_1,
  ...overrides,
});

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

// Real routes, sessions, database and event bus. Microsoft's mail, the AI and
// MSAL are fakes, so no network or Ollama is needed.
describe('Sync (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let user: Agent;
  let userId: string;
  let otherUserId: string;
  let clockOffset = 0;
  const fake = createFakeMicrosoft();
  const fetchPage = jest.fn();
  const listStates = jest.fn();
  const confirmGone = jest.fn();
  const classifyEmail = jest.fn();

  /** Moves the clock the service sees forward, to get past the 10 second cooldown. */
  const advanceClock = (ms: number) => {
    clockOffset += ms;
  };

  const startSync = (agent: Agent = user) => agent.post('/api/v1/sync');
  const status = async (agent: Agent = user) =>
    (await agent.get('/api/v1/sync/status').expect(200)).body as {
      status: string;
      lastSyncedAt: string | null;
      lastError: string | null;
      lastErrorCode: string | null;
    };

  /** Polls until the sync is no longer RUNNING. */
  async function untilDone(agent: Agent = user) {
    for (let i = 0; i < 200; i++) {
      const s = await status(agent);
      if (s.status !== 'RUNNING') return s;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('The sync never finished');
  }

  /** Starts a sync and waits for it to end. */
  async function syncAndWait(agent: Agent = user) {
    advanceClock(11_000);
    await startSync(agent).expect(202);
    return untilDone(agent);
  }

  async function until(check: () => Promise<boolean>, what: string) {
    for (let i = 0; i < 200; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`Timed out waiting for ${what}`);
  }

  const emailRows = (
    id = userId,
  ): Promise<
    { graph_message_id: string; processing_status: string; subject: string }[]
  > =>
    dataSource.query(
      `SELECT graph_message_id, processing_status, subject
         FROM emails WHERE user_id = $1 ORDER BY graph_message_id`,
      [id],
    );

  const deltaLink = async (id = userId): Promise<string | null> => {
    const [row]: { delta_link: string | null }[] = await dataSource.query(
      `SELECT delta_link FROM sync_state WHERE user_id = $1`,
      [id],
    );
    return row?.delta_link ?? null;
  };

  const classifiedCount = async (id = userId) => {
    const [row]: { count: number }[] = await dataSource.query(
      `SELECT count(*)::int AS count FROM email_classifications c
         JOIN emails e ON e.id = c.email_id WHERE e.user_id = $1`,
      [id],
    );
    return row.count;
  };

  async function cleanUp() {
    await dataSource.query(
      `DELETE FROM users WHERE email LIKE '%@e2e-ms.test'`,
    );
    await dataSource.query(`DELETE FROM session`);
  }

  async function resetData() {
    await dataSource.query(`DELETE FROM emails WHERE user_id = ANY($1)`, [
      [userId, otherUserId],
    ]);
    await dataSource.query(`DELETE FROM sync_state WHERE user_id = ANY($1)`, [
      [userId, otherUserId],
    ]);
    await dataSource.query(
      `UPDATE microsoft_accounts SET status = 'CONNECTED' WHERE user_id = ANY($1)`,
      [[userId, otherUserId]],
    );
  }

  beforeAll(async () => {
    const realNow = Date.now.bind(Date);
    jest.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffset);

    app = await createTestApp({
      silent: true,
      override: (builder) =>
        fake
          .override(builder)
          .overrideProvider(MAIL_SOURCE)
          .useValue({
            fetchPage,
            listStates,
            confirmGone,
            fetchBodyHtml: jest.fn(),
          })
          .overrideProvider(AI_PROVIDER)
          .useValue({ classifyEmail }),
    });
    fake.attach(app);
    dataSource = app.get(DataSource);
    await assertTestDatabase(dataSource);
    await cleanUp();

    user = request.agent(app.getHttpServer());
    await signIn(user, fake, USER);
    await signIn(request.agent(app.getHttpServer()), fake, OTHER);
    const ids: { id: string; email: string }[] = await dataSource.query(
      `SELECT id, email FROM users WHERE email LIKE '%@e2e-ms.test'`,
    );
    userId = ids.find((u) => u.email === USER.email)!.id;
    otherUserId = ids.find((u) => u.email === OTHER.email)!.id;
  });

  beforeEach(async () => {
    await resetData();
    fetchPage.mockReset().mockResolvedValue(page());
    // By default Outlook agrees with the database, so the reconcile changes nothing.
    listStates.mockReset().mockImplementation(async () => {
      const rows: { graph_message_id: string; is_read: boolean }[] =
        await dataSource.query(`SELECT graph_message_id, is_read FROM emails`);
      return rows.map((r) => ({
        graphMessageId: r.graph_message_id,
        isRead: r.is_read,
      }));
    });
    // By default Graph confirms every suspect is gone.
    confirmGone
      .mockReset()
      .mockImplementation((_t: unknown, ids: string[]) => Promise.resolve(ids));
    classifyEmail.mockReset().mockResolvedValue(aiResult);
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
    jest.restoreAllMocks();
  });

  describe('access', () => {
    it('needs a session', async () => {
      await request(app.getHttpServer()).post('/api/v1/sync').expect(401);
      await request(app.getHttpServer()).get('/api/v1/sync/status').expect(401);
    });

    it('reports NEVER before the first sync', async () => {
      expect(await status()).toEqual({
        status: 'NEVER',
        lastSyncedAt: null,
        lastError: null,
        lastErrorCode: null,
      });
    });
  });

  describe('the first sync', () => {
    it('answers 202 at once, runs in the background and records success', async () => {
      fetchPage.mockResolvedValue(
        page({ messages: [message('m1'), message('m2')] }),
      );

      advanceClock(11_000);
      const started = await startSync().expect(202);
      expect(['RUNNING', 'SUCCESS']).toContain(
        (started.body as { status: string }).status,
      );
      const done = await untilDone();

      expect(done.status).toBe('SUCCESS');
      expect(done.lastSyncedAt).not.toBeNull();
      expect(done.lastError).toBeNull();
      expect(done.lastErrorCode).toBeNull();
    });

    it('stores the emails as the user’s own, with every field', async () => {
      fetchPage.mockResolvedValue(page({ messages: [message('m1')] }));

      await syncAndWait();

      const [row]: Record<string, unknown>[] = await dataSource.query(
        `SELECT * FROM emails WHERE user_id = $1`,
        [userId],
      );
      expect(row).toMatchObject({
        graph_message_id: 'm1',
        conversation_id: 'conv-m1',
        subject: 'Subject m1',
        sender_name: 'Sender',
        sender_address: 'sender@example.com',
        to_addresses: 'me@outlook.com',
        body_text: 'Body of m1',
        is_read: false,
      });
      expect(new Date(row.received_at as string).toISOString()).toBe(
        '2026-06-01T10:00:00.000Z',
      );
    });

    it('classifies the new emails after the sync, with no further request', async () => {
      fetchPage.mockResolvedValue(
        page({ messages: [message('m1'), message('m2')] }),
      );

      await syncAndWait();
      await until(
        async () =>
          (await emailRows()).every(
            (e) => e.processing_status === 'CLASSIFIED',
          ),
        'classification',
      );

      expect(classifyEmail).toHaveBeenCalledTimes(2);
      expect(await classifiedCount()).toBe(2);
    });

    it('saves the delta link', async () => {
      fetchPage.mockResolvedValue(page({ deltaLink: DELTA_1 }));

      await syncAndWait();

      expect(await deltaLink()).toBe(DELTA_1);
    });

    it('follows pages until Graph returns the delta link', async () => {
      fetchPage
        .mockResolvedValueOnce(
          page({ messages: [message('m1')], nextLink: NEXT, deltaLink: null }),
        )
        .mockResolvedValueOnce(page({ messages: [message('m2')] }));

      await syncAndWait();

      expect(fetchPage).toHaveBeenCalledTimes(2);
      expect((fetchPage.mock.calls as unknown[][])[1][1]).toBe(NEXT);
      expect((await emailRows()).map((e) => e.graph_message_id)).toEqual([
        'm1',
        'm2',
      ]);
    });

    it('asks for the lookback window only', async () => {
      await syncAndWait();

      const options = (fetchPage.mock.calls as unknown[][])[0][2] as {
        since: Date;
      };
      const days = (Date.now() - options.since.getTime()) / 86_400_000;
      expect(Math.round(days)).toBe(30); // SYNC_LOOKBACK_DAYS in .env.test
    });
  });

  describe('syncing again', () => {
    it('with the same Graph response creates no duplicates', async () => {
      const same = page({ messages: [message('m1'), message('m2')] });
      fetchPage.mockResolvedValue(same);

      await syncAndWait();
      await syncAndWait();
      await syncAndWait();

      expect(await emailRows()).toHaveLength(2);
    });

    it('uses the saved delta link the second time', async () => {
      fetchPage
        .mockResolvedValueOnce(page({ deltaLink: DELTA_1 }))
        .mockResolvedValueOnce(page({ deltaLink: DELTA_2 }));

      await syncAndWait();
      await syncAndWait();

      const cursors = (fetchPage.mock.calls as unknown[][]).map((c) => c[1]);
      expect(cursors).toEqual([null, DELTA_1]);
      expect(await deltaLink()).toBe(DELTA_2);
    });

    it('does not re-queue an email that was already classified', async () => {
      fetchPage.mockResolvedValue(page({ messages: [message('m1')] }));
      await syncAndWait();
      await until(
        async () => (await emailRows())[0].processing_status === 'CLASSIFIED',
        'classification',
      );

      await syncAndWait();

      expect((await emailRows())[0].processing_status).toBe('CLASSIFIED');
      expect(classifyEmail).toHaveBeenCalledTimes(1);
      expect(await classifiedCount()).toBe(1);
    });

    it('updates an email that changed, and classifies only the new one', async () => {
      fetchPage.mockResolvedValueOnce(page({ messages: [message('m1')] }));
      await syncAndWait();
      await until(
        async () => (await emailRows())[0].processing_status === 'CLASSIFIED',
        'classification',
      );
      fetchPage.mockResolvedValueOnce(
        page({
          messages: [message('m1', 'Edited subject'), message('m2')],
          deltaLink: DELTA_2,
        }),
      );

      await syncAndWait();
      await until(
        async () =>
          (await emailRows()).every(
            (e) => e.processing_status === 'CLASSIFIED',
          ),
        'classification',
      );

      const rows = await emailRows();
      expect(rows.map((r) => r.subject)).toEqual([
        'Edited subject',
        'Subject m2',
      ]);
      expect(classifyEmail).toHaveBeenCalledTimes(2);
    });

    it('copes with the same message twice in one page, and in two pages', async () => {
      fetchPage
        .mockResolvedValueOnce(
          page({
            messages: [message('m1'), message('m1')],
            nextLink: NEXT,
            deltaLink: null,
          }),
        )
        .mockResolvedValueOnce(page({ messages: [message('m1')] }));

      const done = await syncAndWait();

      expect(done.status).toBe('SUCCESS');
      expect(await emailRows()).toHaveLength(1);
    });
  });

  describe('messages Graph says are gone', () => {
    it('deletes them, with their classification', async () => {
      fetchPage.mockResolvedValueOnce(
        page({ messages: [message('keep'), message('gone')] }),
      );
      await syncAndWait();
      await until(
        async () => (await classifiedCount()) === 2,
        'classification',
      );
      fetchPage.mockResolvedValueOnce(
        page({ removedIds: ['gone'], deltaLink: DELTA_2 }),
      );

      await syncAndWait();

      expect((await emailRows()).map((e) => e.graph_message_id)).toEqual([
        'keep',
      ]);
      expect(await classifiedCount()).toBe(1);
    });

    it('ignores an id that was never stored', async () => {
      fetchPage.mockResolvedValue(page({ removedIds: ['never-seen'] }));

      expect((await syncAndWait()).status).toBe('SUCCESS');
    });

    it('never touches another user’s emails, even with the same Graph id', async () => {
      await dataSource.query(
        `INSERT INTO emails (user_id, graph_message_id, subject, sender_address, received_at)
         VALUES ($1, 'shared-id', 'Theirs', 'x@y.example', now())`,
        [otherUserId],
      );
      fetchPage.mockResolvedValue(page({ removedIds: ['shared-id'] }));

      await syncAndWait();

      expect(await emailRows(otherUserId)).toHaveLength(1);
    });
  });

  describe('an expired delta link', () => {
    it.each([
      ['410 Gone', () => new GraphRequestError(410, null, 'req-1', 'c')],
      [
        'syncStateNotFound',
        () => new GraphRequestError(400, 'syncStateNotFound', 'req-1', 'c'),
      ],
    ])('after a %s, runs a full sync and carries on', async (_n, makeError) => {
      fetchPage.mockResolvedValueOnce(
        page({ messages: [message('m1')], deltaLink: DELTA_1 }),
      );
      await syncAndWait();
      fetchPage.mockRejectedValueOnce(makeError()).mockResolvedValueOnce(
        page({
          messages: [message('m1'), message('m2')],
          deltaLink: DELTA_2,
        }),
      );

      const done = await syncAndWait();

      const cursors = (fetchPage.mock.calls as unknown[][]).map((c) => c[1]);
      expect(cursors).toEqual([null, DELTA_1, null]);
      expect(done.status).toBe('SUCCESS');
      expect(await deltaLink()).toBe(DELTA_2);
      expect(await emailRows()).toHaveLength(2); // no duplicates
    });

    it('keeps the emails it already had', async () => {
      fetchPage.mockResolvedValueOnce(page({ messages: [message('old')] }));
      await syncAndWait();
      fetchPage
        .mockRejectedValueOnce(new GraphRequestError(410, null, null, 'c'))
        .mockResolvedValueOnce(page({ messages: [message('new')] }));

      await syncAndWait();

      expect((await emailRows()).map((e) => e.graph_message_id)).toEqual([
        'new',
        'old',
      ]);
    });
  });

  describe('when the sync fails', () => {
    it('records a refresh failure as OUTLOOK_RECONNECT_REQUIRED, and keeps the delta link', async () => {
      fetchPage.mockResolvedValueOnce(page({ deltaLink: DELTA_1 }));
      await syncAndWait();
      fetchPage.mockRejectedValueOnce(new OutlookReconnectRequiredException());

      const done = await syncAndWait();

      expect(done).toMatchObject({
        status: 'FAILED',
        lastError: 'Outlook needs to be reconnected',
        lastErrorCode: 'OUTLOOK_RECONNECT_REQUIRED',
      });
      expect(await deltaLink()).toBe(DELTA_1);
    });

    it('records a Graph failure, without any internal detail', async () => {
      fetchPage.mockRejectedValue(
        new GraphRequestError(503, 'serviceNotAvailable', 'req-9', 'c'),
      );

      const done = await syncAndWait();

      expect(done).toMatchObject({
        status: 'FAILED',
        lastErrorCode: 'UPSTREAM_ERROR',
        lastError: 'Graph request failed with status 503 (serviceNotAvailable)',
      });
    });

    it('records an unexpected failure with a fixed message', async () => {
      fetchPage.mockRejectedValue(
        new Error('duplicate key value violates unique constraint'),
      );

      const done = await syncAndWait();

      expect(done).toMatchObject({
        status: 'FAILED',
        lastError: 'Sync failed unexpectedly',
        lastErrorCode: 'INTERNAL_ERROR',
      });
    });

    it('does not classify anything', async () => {
      fetchPage.mockRejectedValue(new Error('boom'));

      await syncAndWait();

      expect(classifyEmail).not.toHaveBeenCalled();
    });

    it('works again after the failure, and clears the error', async () => {
      fetchPage.mockRejectedValueOnce(new Error('boom'));
      await syncAndWait();
      fetchPage.mockResolvedValueOnce(page({ messages: [message('m1')] }));

      const done = await syncAndWait();

      expect(done).toMatchObject({
        status: 'SUCCESS',
        lastError: null,
        lastErrorCode: null,
      });
    });
  });

  describe('when Outlook needs reconnecting', () => {
    it('answers 409 OUTLOOK_RECONNECT_REQUIRED and starts nothing', async () => {
      await dataSource.query(
        `UPDATE microsoft_accounts SET status = 'NEEDS_RECONNECT' WHERE user_id = $1`,
        [userId],
      );

      advanceClock(11_000);
      const res = await startSync().expect(409);

      expect(res.body).toMatchObject({
        error: { code: 'OUTLOOK_RECONNECT_REQUIRED' },
      });
      expect(fetchPage).not.toHaveBeenCalled();
      expect((await status()).status).toBe('NEVER');
    });

    it('is reported by /auth/me, and a new login lets sync work again', async () => {
      await dataSource.query(
        `UPDATE microsoft_accounts SET status = 'NEEDS_RECONNECT' WHERE user_id = $1`,
        [userId],
      );
      const me = await user.get('/api/v1/auth/me').expect(200);
      expect((me.body as { outlookStatus: string }).outlookStatus).toBe(
        'NEEDS_RECONNECT',
      );

      await signIn(user, fake, USER);
      fetchPage.mockResolvedValue(page({ messages: [message('m1')] }));
      const done = await syncAndWait();

      expect(done.status).toBe('SUCCESS');
      expect(await emailRows()).toHaveLength(1);
    });

    it('answers 409 for a user with no Outlook connection at all', async () => {
      await dataSource.query(
        `DELETE FROM microsoft_accounts WHERE user_id = $1`,
        [otherUserId],
      );
      const other = request.agent(app.getHttpServer());
      await signIn(other, fake, OTHER); // sign in connects again, so remove it again
      await dataSource.query(
        `DELETE FROM microsoft_accounts WHERE user_id = $1`,
        [otherUserId],
      );

      advanceClock(11_000);
      const res = await startSync(other).expect(409);

      expect(res.body).toMatchObject({
        error: { code: 'OUTLOOK_RECONNECT_REQUIRED' },
      });
    });
  });

  describe('two syncs at once', () => {
    it('answers 409 CONFLICT to the second, and runs the sync once', async () => {
      const gate = deferred<MailPage>();
      fetchPage.mockReturnValueOnce(gate.promise);
      advanceClock(11_000);
      await startSync().expect(202);

      const second = await startSync().expect(409);

      expect(second.body).toMatchObject({ error: { code: 'CONFLICT' } });
      expect((await status()).status).toBe('RUNNING');
      gate.resolve(page({ messages: [message('m1')] }));
      expect((await untilDone()).status).toBe('SUCCESS');
      expect(fetchPage).toHaveBeenCalledTimes(1);
      expect(await emailRows()).toHaveLength(1);
    });

    it('lets only one of two simultaneous requests start', async () => {
      const gate = deferred<MailPage>();
      fetchPage.mockReturnValueOnce(gate.promise);
      advanceClock(11_000);

      const results = await Promise.all([startSync(), startSync()]);

      expect(results.map((r) => r.status).sort()).toEqual([202, 409]);
      gate.resolve(page());
      await untilDone();
      expect(fetchPage).toHaveBeenCalledTimes(1);
    });

    it('does not let one user’s sync block another’s', async () => {
      const other = request.agent(app.getHttpServer());
      await signIn(other, fake, OTHER);
      const gate = deferred<MailPage>();
      fetchPage.mockReturnValueOnce(gate.promise);
      advanceClock(11_000);
      await startSync().expect(202);

      await startSync(other).expect(202);
      await untilDone(other);

      gate.resolve(page());
      await untilDone();
    });

    it('takes the database lock too, so a sync left RUNNING by another process blocks', async () => {
      await dataSource.query(
        `INSERT INTO sync_state (user_id, folder, last_status) VALUES ($1, 'inbox', 'RUNNING')`,
        [userId],
      );
      advanceClock(11_000);

      const res = await startSync().expect(409);

      expect(res.body).toMatchObject({ error: { code: 'CONFLICT' } });
      expect(fetchPage).not.toHaveBeenCalled();
    });
  });

  describe('requests that come too fast', () => {
    it('answers 429 RATE_LIMIT_EXCEEDED for a request right after a finished sync', async () => {
      await syncAndWait();

      const res = await startSync().expect(429);

      expect(res.body).toMatchObject({
        error: { code: 'RATE_LIMIT_EXCEEDED' },
      });
      expect(fetchPage).toHaveBeenCalledTimes(1);
    });

    it('accepts a request once 10 seconds have passed', async () => {
      await syncAndWait();
      advanceClock(10_000);

      await startSync().expect(202);
      await untilDone();
    });
  });

  describe('isolation', () => {
    it('keeps each user’s emails and status apart', async () => {
      const other = request.agent(app.getHttpServer());
      await signIn(other, fake, OTHER);
      fetchPage.mockResolvedValueOnce(page({ messages: [message('mine')] }));
      await syncAndWait();

      expect(await emailRows(otherUserId)).toHaveLength(0);
      expect((await status(other)).status).toBe('NEVER');
      const list = await other.get('/api/v1/emails').expect(200);
      expect((list.body as { total: number }).total).toBe(0);
    });
  });

  describe('startup', () => {
    it('does not run interval syncs in these tests (SYNC_INTERVAL_MINUTES is 0)', async () => {
      await new Promise((r) => setTimeout(r, 100));

      expect(fetchPage).not.toHaveBeenCalled();
    });
  });
  describe('switching Microsoft account on an existing user', () => {
    const cache = '{"cache":"x"}';

    it('clears the delta link, because it belongs to the old mailbox', async () => {
      await syncAndWait();
      expect(await deltaLink()).toBe(DELTA_1);

      await app
        .get(MicrosoftAccountsRepository)
        .upsert(userId, 'a-different-home-account', cache);

      expect(await deltaLink()).toBeNull();
    });

    it('keeps the delta link when the same account reconnects', async () => {
      await syncAndWait();
      const [row]: { home_account_id: string }[] = await dataSource.query(
        `SELECT home_account_id FROM microsoft_accounts WHERE user_id = $1`,
        [userId],
      );

      await app
        .get(MicrosoftAccountsRepository)
        .upsert(userId, row.home_account_id, cache);

      expect(await deltaLink()).toBe(DELTA_1);
    });
  });

  describe('reconcile', () => {
    const recent = () =>
      new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const readFlag = async (id: string) => {
      const [row]: { is_read: boolean; processing_status: string }[] =
        await dataSource.query(
          `SELECT is_read, processing_status FROM emails WHERE graph_message_id = $1`,
          [id],
        );
      return row;
    };

    it('fixes a read flag that delta missed and leaves processing_status alone', async () => {
      fetchPage.mockResolvedValue(
        page({ messages: [{ ...message('r1'), receivedAt: recent() }] }),
      );
      await syncAndWait();
      await dataSource.query(
        `UPDATE emails SET processing_status = 'CLASSIFIED' WHERE graph_message_id = 'r1'`,
      );

      fetchPage.mockResolvedValue(page({ deltaLink: DELTA_2 })); // delta reports nothing
      listStates.mockResolvedValue([{ graphMessageId: 'r1', isRead: true }]);
      await syncAndWait();

      expect(await readFlag('r1')).toEqual({
        is_read: true,
        processing_status: 'CLASSIFIED',
      });
    });

    it('removes an email in the window that Outlook no longer lists', async () => {
      fetchPage.mockResolvedValue(
        page({
          messages: [
            { ...message('gone'), receivedAt: recent() },
            { ...message('kept'), receivedAt: recent() },
          ],
        }),
      );
      await syncAndWait();

      listStates.mockResolvedValue([{ graphMessageId: 'kept', isRead: false }]);
      await syncAndWait();

      expect((await emailRows()).map((r) => r.graph_message_id)).toEqual([
        'kept',
      ]);
    });

    it('never removes an email older than the lookback window', async () => {
      fetchPage.mockResolvedValue(
        page({
          messages: [{ ...message('old'), receivedAt: '2020-01-01T00:00:00Z' }],
        }),
      );
      await syncAndWait();

      listStates.mockResolvedValue([]);
      await syncAndWait();

      expect((await emailRows()).map((r) => r.graph_message_id)).toEqual([
        'old',
      ]);
    });

    it("only changes the signed-in user's emails", async () => {
      const other = request.agent(app.getHttpServer());
      await signIn(other, fake, OTHER);
      await dataSource.query(
        `INSERT INTO emails (user_id, graph_message_id, subject, sender_address, body_text, received_at, is_read)
         VALUES ($1, 'theirs', 's', 'a@b.c', 'b', now(), false)`,
        [otherUserId],
      );

      listStates.mockResolvedValue([]);
      await syncAndWait();

      expect((await emailRows(otherUserId)).length).toBe(1);
    });

    it('still finishes the sync when the list call fails', async () => {
      listStates.mockRejectedValue(new Error('boom'));

      const result = await syncAndWait();

      expect(result.status).toBe('SUCCESS');
    });

    it('keeps an email that Graph says still exists, even if the list skipped it', async () => {
      fetchPage.mockResolvedValue(
        page({
          messages: [
            { ...message('skipped'), receivedAt: recent() },
            { ...message('listed'), receivedAt: recent() },
          ],
        }),
      );
      await syncAndWait();

      listStates.mockResolvedValue([
        { graphMessageId: 'listed', isRead: false },
      ]);
      confirmGone.mockResolvedValue([]); // Graph: "skipped" is still in the Inbox
      await syncAndWait();

      expect((await emailRows()).map((r) => r.graph_message_id)).toEqual([
        'listed',
        'skipped',
      ]);
    });

    it('counts changes: zero when nothing differs', async () => {
      fetchPage.mockResolvedValue(
        page({
          messages: [
            { ...message('c1'), receivedAt: recent() },
            { ...message('c2'), receivedAt: recent() },
          ],
        }),
      );
      await syncAndWait();
      const repository = app.get(EmailsRepository);
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      expect(
        await repository.updateReadFlags(userId, [
          { graphMessageId: 'c1', isRead: false },
          { graphMessageId: 'c2', isRead: false },
        ]),
      ).toBe(0);
      expect(
        await repository.updateReadFlags(userId, [
          { graphMessageId: 'c1', isRead: true },
        ]),
      ).toBe(1);
      expect(await repository.findMissing(userId, since, ['c1'])).toEqual([
        'c2',
      ]);
    });
  });
});
