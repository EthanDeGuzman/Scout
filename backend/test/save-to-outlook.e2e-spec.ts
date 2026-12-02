import './helpers/microsoft-env'; // must come first
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { GraphRequestError } from '../src/integrations/microsoft-graph/graph-request.error';
import { MAIL_WRITER } from '../src/integrations/microsoft-graph/mail-writer';
import { createTestApp } from './helpers/create-test-app';
import { Agent, createFakeMicrosoft, signIn } from './helpers/fake-microsoft';
import { assertTestDatabase } from './helpers/seed';

const USER = {
  email: 'drafter@e2e-ms.test',
  homeAccountId: 'e2e-home-drafter',
};
const OTHER = {
  email: 'other-drafter@e2e-ms.test',
  homeAccountId: 'e2e-home-other-drafter',
};
const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

interface DraftRow {
  status: string;
  graph_draft_id: string | null;
}

// Real routes, sessions and database. Microsoft sign-in and the Outlook writer are fakes.
describe('Save to Outlook (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let user: Agent;
  let userId: string;
  let otherUserId: string;
  const fake = createFakeMicrosoft();
  const createReplyDraft = jest.fn();
  const updateReplyDraft = jest.fn();
  const discardDraft = jest.fn();

  const save = (id: string, agent: Agent = user) =>
    agent.post(`/api/v1/drafts/${id}/save-to-outlook`);

  async function insertDraft(
    owner: string,
    options: { graphDraftId?: string; edited?: string } = {},
  ): Promise<string> {
    const [email]: { id: string }[] = await dataSource.query(
      `INSERT INTO emails
         (user_id, graph_message_id, subject, sender_address, body_text, received_at)
       VALUES ($1, $2, 'Interview', 'sender@example.com', 'Body', now())
       RETURNING id`,
      [owner, `e2e-graph-${Math.random()}`],
    );
    const [draft]: { id: string }[] = await dataSource.query(
      `INSERT INTO reply_drafts
         (user_id, email_id, tone, generated_body, edited_body, graph_draft_id,
          model_name, prompt_version, duration_ms)
       VALUES ($1, $2, 'FRIENDLY', 'Generated text', $3, $4, 'fake', 'v', 1)
       RETURNING id`,
      [owner, email.id, options.edited ?? null, options.graphDraftId ?? null],
    );
    return draft.id;
  }

  const row = async (id: string): Promise<DraftRow> => {
    const [found]: DraftRow[] = await dataSource.query(
      `SELECT status, graph_draft_id FROM reply_drafts WHERE id = $1`,
      [id],
    );
    return found;
  };

  const graphMessageIdOf = async (draftId: string): Promise<string> => {
    const [found]: { graph_message_id: string }[] = await dataSource.query(
      `SELECT e.graph_message_id FROM reply_drafts d
         JOIN emails e ON e.id = d.email_id WHERE d.id = $1`,
      [draftId],
    );
    return found.graph_message_id;
  };

  async function cleanUp() {
    await dataSource.query(
      `DELETE FROM users WHERE email LIKE '%@e2e-ms.test'`,
    );
    await dataSource.query(`DELETE FROM session`);
  }

  beforeAll(async () => {
    app = await createTestApp({
      silent: true,
      override: (builder) =>
        fake
          .override(builder)
          .overrideProvider(MAIL_WRITER)
          .useValue({ createReplyDraft, updateReplyDraft, discardDraft }),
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
    await dataSource.query(`DELETE FROM reply_drafts WHERE user_id = ANY($1)`, [
      [userId, otherUserId],
    ]);
    await dataSource.query(`DELETE FROM emails WHERE user_id = ANY($1)`, [
      [userId, otherUserId],
    ]);
    await dataSource.query(
      `UPDATE microsoft_accounts SET status = 'CONNECTED' WHERE user_id = ANY($1)`,
      [[userId, otherUserId]],
    );
    createReplyDraft.mockReset().mockResolvedValue('outlook-draft-1');
    updateReplyDraft.mockReset().mockResolvedValue(true);
    discardDraft.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('needs a session', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/drafts/${NO_SUCH_ID}/save-to-outlook`)
      .expect(401);
  });

  describe('the first save', () => {
    it('replies to the original email, stores the Outlook id and marks the draft saved', async () => {
      const id = await insertDraft(userId);

      const res = await save(id).expect(200);

      expect(res.body).toMatchObject({
        id,
        status: 'SAVED_TO_OUTLOOK',
        graphDraftId: 'outlook-draft-1',
      });
      expect(createReplyDraft).toHaveBeenCalledWith(
        expect.anything(),
        await graphMessageIdOf(id),
        'Generated text',
        expect.any(String),
      );
      expect(updateReplyDraft).not.toHaveBeenCalled();
      expect(await row(id)).toMatchObject({
        status: 'SAVED_TO_OUTLOOK',
        graph_draft_id: 'outlook-draft-1',
      });
    });

    it('saves your edited text instead of the generated text', async () => {
      const id = await insertDraft(userId, { edited: 'My own wording' });

      await save(id).expect(200);

      expect(createReplyDraft).toHaveBeenCalledWith(
        expect.anything(),
        expect.any(String),
        'My own wording',
        expect.any(String),
      );
    });
  });

  describe('saving again', () => {
    it('updates the existing Outlook draft and keeps its id', async () => {
      const id = await insertDraft(userId, { graphDraftId: 'outlook-old' });

      const res = await save(id).expect(200);

      expect(updateReplyDraft).toHaveBeenCalledWith(
        expect.anything(),
        'outlook-old',
        'Generated text',
        expect.any(String),
      );
      expect(createReplyDraft).not.toHaveBeenCalled();
      expect(res.body).toMatchObject({ graphDraftId: 'outlook-old' });
    });

    it('goes back to DRAFT when edited, and the next save updates the same Outlook draft', async () => {
      const id = await insertDraft(userId);
      await save(id).expect(200);

      const edited = await user
        .patch(`/api/v1/drafts/${id}`)
        .send({ editedBody: 'Changed my mind' })
        .expect(200);

      expect(edited.body).toMatchObject({
        status: 'DRAFT',
        graphDraftId: 'outlook-draft-1',
      });

      const res = await save(id).expect(200);

      expect(updateReplyDraft).toHaveBeenCalledWith(
        expect.anything(),
        'outlook-draft-1',
        'Changed my mind',
        expect.any(String),
      );
      expect(createReplyDraft).toHaveBeenCalledTimes(1);
      expect(res.body).toMatchObject({
        status: 'SAVED_TO_OUTLOOK',
        graphDraftId: 'outlook-draft-1',
      });
    });

    it('creates a new Outlook draft and replaces the id when the old one is gone', async () => {
      const id = await insertDraft(userId, { graphDraftId: 'outlook-old' });
      updateReplyDraft.mockResolvedValue(false);

      const res = await save(id).expect(200);

      expect(createReplyDraft).toHaveBeenCalledTimes(1);
      expect(res.body).toMatchObject({ graphDraftId: 'outlook-draft-1' });
      expect((await row(id)).graph_draft_id).toBe('outlook-draft-1');
    });
  });

  describe('errors', () => {
    it('returns 400 for an id that is not a UUID', async () => {
      await save('not-a-uuid').expect(400);
    });

    it('returns 404 for a draft that does not exist', async () => {
      await save(NO_SUCH_ID).expect(404);
    });

    it("returns 404 for another user's draft and never calls Outlook", async () => {
      const others = await insertDraft(otherUserId);

      await save(others).expect(404);

      expect(createReplyDraft).not.toHaveBeenCalled();
      expect((await row(others)).status).toBe('DRAFT');
    });

    it('returns 409 OUTLOOK_RECONNECT_REQUIRED when the account needs reconnecting', async () => {
      const id = await insertDraft(userId);
      await dataSource.query(
        `UPDATE microsoft_accounts SET status = 'NEEDS_RECONNECT' WHERE user_id = $1`,
        [userId],
      );

      const res = await save(id).expect(409);

      expect(res.body).toMatchObject({
        error: { code: 'OUTLOOK_RECONNECT_REQUIRED' },
      });
      expect(createReplyDraft).not.toHaveBeenCalled();
    });

    it('returns 409 OUTLOOK_RECONNECT_REQUIRED when Graph refuses the write (403)', async () => {
      const id = await insertDraft(userId);
      createReplyDraft.mockRejectedValue(
        new GraphRequestError(403, 'ErrorAccessDenied', 'r', 'c'),
      );

      const res = await save(id).expect(409);

      expect(res.body).toMatchObject({
        error: { code: 'OUTLOOK_RECONNECT_REQUIRED' },
      });
      expect((await row(id)).status).toBe('DRAFT');
    });

    it('returns 502 for a 403 that signing in again would not fix', async () => {
      const id = await insertDraft(userId);
      createReplyDraft.mockRejectedValue(
        new GraphRequestError(403, 'ErrorSomethingElse', 'r', 'c'),
      );

      await save(id).expect(502);
    });

    it('deletes the new Outlook draft when Scout cannot record it', async () => {
      const id = await insertDraft(userId);
      createReplyDraft.mockImplementation(async () => {
        await dataSource.query(`DELETE FROM reply_drafts WHERE id = $1`, [id]);
        return 'outlook-draft-1';
      });

      await save(id).expect(404);

      expect(discardDraft).toHaveBeenCalledWith(
        expect.anything(),
        'outlook-draft-1',
        expect.any(String),
      );
    });

    it('returns 404 when the original email is gone from Outlook', async () => {
      const id = await insertDraft(userId);
      createReplyDraft.mockRejectedValue(
        new GraphRequestError(404, 'ErrorItemNotFound', 'r', 'c'),
      );

      await save(id).expect(404);
      expect((await row(id)).status).toBe('DRAFT');
    });

    it('returns 502 with a fixed message and leaves the draft unsaved when Outlook fails', async () => {
      const id = await insertDraft(userId);
      createReplyDraft.mockRejectedValue(
        new GraphRequestError(500, 'secret-graph-detail', 'r', 'c'),
      );

      const res = await save(id).expect(502);

      expect(res.body).toMatchObject({ error: { code: 'UPSTREAM_ERROR' } });
      expect(JSON.stringify(res.body)).not.toContain('secret-graph-detail');
      expect(await row(id)).toMatchObject({
        status: 'DRAFT',
        graph_draft_id: null,
      });
    });

    it('rejects a second save while the first is still running (409)', async () => {
      const id = await insertDraft(userId);
      let finish!: (value: string) => void;
      createReplyDraft.mockReturnValue(
        new Promise<string>((resolve) => (finish = resolve)),
      );

      const first = save(id).then((r) => r);
      await until(() => createReplyDraft.mock.calls.length > 0);
      const second = await save(id).expect(409);
      // A plain 409 could also be a reconnect error, so check which one it is.
      expect(second.body).toMatchObject({
        error: {
          code: 'CONFLICT',
          message: 'This draft is already being saved',
        },
      });

      finish('outlook-draft-1');
      expect((await first).status).toBe(200);
      expect(createReplyDraft).toHaveBeenCalledTimes(1);
    });

    it('stays DRAFT when the text is edited while a save is running', async () => {
      const id = await insertDraft(userId);
      let finish!: (value: string) => void;
      createReplyDraft.mockReturnValue(
        new Promise<string>((resolve) => (finish = resolve)),
      );

      const first = save(id).then((r) => r);
      await until(() => createReplyDraft.mock.calls.length > 0);
      // Outlook is getting "Generated text", but the user has moved on.
      await user
        .patch(`/api/v1/drafts/${id}`)
        .send({ editedBody: 'Edited during the save' })
        .expect(200);

      finish('outlook-draft-1');
      const res = await first;
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        status: 'DRAFT',
        graphDraftId: 'outlook-draft-1',
      });
      expect(await row(id)).toEqual({
        status: 'DRAFT',
        graph_draft_id: 'outlook-draft-1',
      });
    });
  });
});

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out');
}
