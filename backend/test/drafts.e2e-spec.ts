import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AiAttemptFailedException } from '../src/ai/ai-attempt-failed.exception';
import {
  AI_PROVIDER,
  ReplyInput,
  ReplyResult,
} from '../src/ai/ai-provider.interface';
import { FakeAIProvider } from '../src/ai/fake-ai.provider';
import { AiUnavailableException } from '../src/common/errors/ai-unavailable.exception';
import { DEMO_USER_EMAIL } from '../src/database/demo-user';
import { DraftDto } from '../src/modules/drafts/dto/draft-response.dto';
import { createTestApp } from './helpers/create-test-app';
import { assertTestDatabase, insertEmail, upsertUser } from './helpers/seed';

const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

// The real routes and database, with only the AI swapped for a fake.
describe('Drafts (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let demoUserId: string;
  let otherUserId: string;
  let emailId: string;
  const generateReply = jest.fn();
  const fake = new FakeAIProvider();

  const http = () => request(app.getHttpServer());
  const generate = (id: string, body: Record<string, unknown> = {}) =>
    http().post(`/api/v1/emails/${id}/drafts`).send(body);

  const expectErrorCode = (res: request.Response, code: string) =>
    expect(res.body).toMatchObject({ error: { code } });

  async function insertProfile(
    userId: string,
    tone = 'FRIENDLY',
  ): Promise<void> {
    await dataSource.query(
      `INSERT INTO career_profiles
         (user_id, full_name, current_title, years_experience, summary,
          skills, preferred_tone)
       VALUES ($1, 'Alex Doe', 'Engineer', 4, 'Backend engineer.',
               ARRAY['TypeScript'], $2)`,
      [userId, tone],
    );
  }

  async function countDrafts(): Promise<number> {
    const [{ n }]: { n: number }[] = await dataSource.query(
      `SELECT count(*)::int AS n FROM reply_drafts WHERE user_id = $1`,
      [demoUserId],
    );
    return n;
  }

  async function cleanUp(): Promise<void> {
    const users = [demoUserId, otherUserId];
    await dataSource.query(`DELETE FROM reply_drafts WHERE user_id = ANY($1)`, [
      users,
    ]);
    await dataSource.query(
      `DELETE FROM career_profiles WHERE user_id = ANY($1)`,
      [users],
    );
    await dataSource.query(`DELETE FROM emails WHERE user_id = ANY($1)`, [
      users,
    ]);
  }

  beforeAll(async () => {
    app = await createTestApp({
      silent: true,
      override: (builder) =>
        builder.overrideProvider(AI_PROVIDER).useValue({ generateReply }),
    });
    dataSource = app.get(DataSource);
    await assertTestDatabase(dataSource);
    demoUserId = await upsertUser(dataSource, DEMO_USER_EMAIL, 'Demo User');
    otherUserId = await upsertUser(
      dataSource,
      'other@scout.test',
      'Other User',
    );
    await cleanUp();
  });

  beforeEach(async () => {
    await cleanUp();
    generateReply.mockReset();
    generateReply.mockImplementation((input: ReplyInput) =>
      fake.generateReply(input),
    );
    emailId = await insertEmail(dataSource, demoUserId, {
      key: 'draft-1',
      subject: 'Interview invitation',
      category: 'INTERVIEW',
    });
    await insertProfile(demoUserId);
  });

  afterAll(async () => {
    await cleanUp();
    await dataSource.query(`DELETE FROM users WHERE id = $1`, [otherUserId]);
    await app.close();
  });

  describe('POST /emails/:id/drafts', () => {
    it('creates a draft using the profile tone when none is given', async () => {
      const res = await generate(emailId).expect(201);

      expect(res.body).toMatchObject({
        emailId,
        tone: 'FRIENDLY',
        status: 'DRAFT',
        editedBody: null,
        graphDraftId: null,
        modelName: 'fake',
        promptVersion: 'fake_reply_v1',
        updatedAt: null,
      });
      expect((res.body as DraftDto).generatedBody).toContain('Alex Doe');
    });

    it('uses the tone from the request over the profile tone', async () => {
      const res = await generate(emailId, { tone: 'CONCISE' }).expect(201);

      expect(res.body).toMatchObject({ tone: 'CONCISE' });
    });

    it('gives the AI the email and the profile', async () => {
      await generate(emailId).expect(201);

      const [input] = generateReply.mock.calls[0] as [ReplyInput];
      expect(input.email.subject).toBe('Interview invitation');
      expect(input.profile.fullName).toBe('Alex Doe');
      expect(input.tone).toBe('FRIENDLY');
    });

    it('creates a new draft each time and keeps the old ones', async () => {
      await generate(emailId).expect(201);
      await generate(emailId).expect(201);

      expect(await countDrafts()).toBe(2);
    });

    it('returns 400 for an unknown tone', async () => {
      const res = await generate(emailId, { tone: 'ANGRY' }).expect(400);

      expectErrorCode(res, 'VALIDATION_ERROR');
    });

    it('returns 400 for an id that is not a UUID', async () => {
      await generate('not-a-uuid').expect(400);
    });

    it('returns 404 for an email that does not exist', async () => {
      const res = await generate(NO_SUCH_ID).expect(404);

      expectErrorCode(res, 'NOT_FOUND');
      expect(generateReply).not.toHaveBeenCalled();
    });

    it("returns 404 for another user's email", async () => {
      const others = await insertEmail(dataSource, otherUserId, {
        key: 'draft-other',
      });

      await generate(others).expect(404);
      expect(generateReply).not.toHaveBeenCalled();
    });

    it('returns 409 when there is no profile, without calling the AI', async () => {
      await dataSource.query(`DELETE FROM career_profiles WHERE user_id = $1`, [
        demoUserId,
      ]);

      const res = await generate(emailId).expect(409);

      expectErrorCode(res, 'CONFLICT');
      expect(generateReply).not.toHaveBeenCalled();
    });

    it('returns 502 and stores nothing when the AI output is invalid', async () => {
      generateReply.mockRejectedValue(new AiAttemptFailedException());

      const res = await generate(emailId).expect(502);

      expectErrorCode(res, 'UPSTREAM_ERROR');
      expect(await countDrafts()).toBe(0);
    });

    it('returns 503 and stores nothing when the AI is unavailable', async () => {
      generateReply.mockRejectedValue(new AiUnavailableException());

      const res = await generate(emailId).expect(503);

      expectErrorCode(res, 'AI_UNAVAILABLE');
      expect(await countDrafts()).toBe(0);
    });

    it('stores the model details the AI reports', async () => {
      const result: ReplyResult = {
        body: 'Custom reply',
        modelName: 'test-model',
        promptVersion: 'reply_v9',
        durationMs: 321,
      };
      generateReply.mockResolvedValue(result);

      const res = await generate(emailId).expect(201);

      expect(res.body).toMatchObject({
        generatedBody: 'Custom reply',
        modelName: 'test-model',
        promptVersion: 'reply_v9',
        durationMs: 321,
      });
    });
  });

  describe('GET /emails/:id/drafts', () => {
    it('returns an empty list when there are no drafts', async () => {
      const res = await http()
        .get(`/api/v1/emails/${emailId}/drafts`)
        .expect(200);

      expect(res.body).toEqual([]);
    });

    it('lists the drafts newest first', async () => {
      const first = (await generate(emailId, { tone: 'CONCISE' }))
        .body as DraftDto;
      const second = (await generate(emailId, { tone: 'FRIENDLY' }))
        .body as DraftDto;

      const res = await http()
        .get(`/api/v1/emails/${emailId}/drafts`)
        .expect(200);

      expect((res.body as DraftDto[]).map((d) => d.id)).toEqual([
        second.id,
        first.id,
      ]);
    });

    it('returns 404 for an email that does not exist', async () => {
      await http().get(`/api/v1/emails/${NO_SUCH_ID}/drafts`).expect(404);
    });

    it("returns 404 for another user's email", async () => {
      const others = await insertEmail(dataSource, otherUserId, {
        key: 'draft-other-list',
      });

      await http().get(`/api/v1/emails/${others}/drafts`).expect(404);
    });
  });

  describe('POST /drafts/:id/save-to-outlook', () => {
    it('returns 409 in demo mode, where no Outlook account is connected', async () => {
      const draft = (await generate(emailId).expect(201)).body as DraftDto;

      const res = await http()
        .post(`/api/v1/drafts/${draft.id}/save-to-outlook`)
        .expect(409);

      expectErrorCode(res, 'OUTLOOK_RECONNECT_REQUIRED');
      const [after]: { status: string }[] = await dataSource.query(
        `SELECT status FROM reply_drafts WHERE id = $1`,
        [draft.id],
      );
      expect(after.status).toBe('DRAFT');
    });
  });

  describe('PATCH /drafts/:id', () => {
    async function createDraft(): Promise<DraftDto> {
      return (await generate(emailId).expect(201)).body as DraftDto;
    }

    it('saves the edit, keeps the generated text and sets updatedAt', async () => {
      const draft = await createDraft();

      const res = await http()
        .patch(`/api/v1/drafts/${draft.id}`)
        .send({ editedBody: '  My own wording  ' })
        .expect(200);

      const body = res.body as DraftDto;
      expect(body.editedBody).toBe('My own wording');
      expect(body.generatedBody).toBe(draft.generatedBody);
      expect(body.updatedAt).not.toBeNull();
      expect(body.status).toBe('DRAFT');
    });

    it('lets you edit again and replaces the earlier edit', async () => {
      const draft = await createDraft();
      await http()
        .patch(`/api/v1/drafts/${draft.id}`)
        .send({ editedBody: 'First edit' })
        .expect(200);

      const res = await http()
        .patch(`/api/v1/drafts/${draft.id}`)
        .send({ editedBody: 'Second edit' })
        .expect(200);

      expect((res.body as DraftDto).editedBody).toBe('Second edit');
    });

    it.each([
      ['an empty edit', { editedBody: '' }],
      ['a blank edit', { editedBody: '   ' }],
      ['a missing edit', {}],
      ['an edit over 3000 characters', { editedBody: 'a'.repeat(3001) }],
      ['an unknown field', { editedBody: 'ok', status: 'SAVED_TO_OUTLOOK' }],
    ])('returns 400 for %s', async (_name, payload) => {
      const draft = await createDraft();

      const res = await http()
        .patch(`/api/v1/drafts/${draft.id}`)
        .send(payload)
        .expect(400);

      expectErrorCode(res, 'VALIDATION_ERROR');
    });

    it('returns 404 for a draft that does not exist', async () => {
      await http()
        .patch(`/api/v1/drafts/${NO_SUCH_ID}`)
        .send({ editedBody: 'Hi' })
        .expect(404);
    });

    it("returns 404 for another user's draft and leaves it unchanged", async () => {
      const others = await insertEmail(dataSource, otherUserId, {
        key: 'draft-other-patch',
      });
      const [row]: { id: string }[] = await dataSource.query(
        `INSERT INTO reply_drafts
           (user_id, email_id, tone, generated_body, model_name,
            prompt_version, duration_ms)
         VALUES ($1, $2, 'FRIENDLY', 'Other draft', 'fake', 'v', 1)
         RETURNING id`,
        [otherUserId, others],
      );

      await http()
        .patch(`/api/v1/drafts/${row.id}`)
        .send({ editedBody: 'Hijack' })
        .expect(404);

      const [after]: { edited_body: string | null }[] = await dataSource.query(
        `SELECT edited_body FROM reply_drafts WHERE id = $1`,
        [row.id],
      );
      expect(after.edited_body).toBeNull();
    });
  });
});
