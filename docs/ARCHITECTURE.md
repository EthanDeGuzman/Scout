# Scout Architecture

Scout is a personal email assistant. It syncs an Outlook inbox, classifies emails with a local LLM, tracks job applications, and drafts replies.

> Status: the MVP is built. The backend covers foundation, emails, classification and its evaluation, the job tracker, the dashboard, the career profile, reply drafting, Outlook login and sync, and saving drafts to Outlook. The frontend has the Inbox, Jobs, Dashboard and Settings screens, with tests and CI. What is left is polish and documentation: see the README.

## 1. Overview

A modular monolith: one NestJS app, one PostgreSQL database, organised into feature modules.

```text
        React (Vite dev server :5173)
                     |
                     |  /api/* proxied
                     v
        NestJS API (:3001)  -------------->  Ollama (:11434)
        Swagger UI at /api/docs               local LLM
          |        |
          |        +------------------------>  Microsoft Graph
          |                                     (Outlook.com)
          v
     PostgreSQL (Docker :5432)
```

Everything runs on one machine. Sync and classification run inside the API process, so there is no queue or worker.

## 2. Stack

| Layer | Choice |
|---|---|
| API | NestJS 11, TypeScript |
| Database | PostgreSQL 17, hand-written SQL through TypeORM's `DataSource.query` (no entities, no query builder) |
| Validation | `class-validator` DTOs with a global `ValidationPipe` |
| API docs | `@nestjs/swagger` at `/api/docs` |
| Auth | Microsoft OAuth (auth code + PKCE) via `@azure/msal-node`; session cookie stored in PostgreSQL |
| AI | Ollama running `gemma4:12b` (chosen by evaluation), called with plain `fetch` |
| Frontend | React, Vite, React Router, Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form with Zod |
| Tests | Jest, `@nestjs/testing`, Supertest |

## 3. Module layout

Each feature lives in `backend/src/modules/<feature>/`:

| File | Responsibility |
|---|---|
| `*.module.ts` | Wires controller, providers, imports, exports |
| `*.controller.ts` | Routes. Takes request DTOs, calls the service, returns response DTOs |
| `*.service.ts` | Business logic. Knows nothing about HTTP |
| `*.repository.ts` | SQL only. Every query reached from a request filters by `userId`. Follow-up writes made after an ownership-checked claim or lock use the row id |
| `dto/` | Validated request DTOs and documented response DTOs |

Built: `health`, `emails`, `classification`, `jobs`, `dashboard`, `profile`, `drafts`, `auth`, `sync`.

Shared request helpers live in `backend/src/common/dto/`: `PaginationQueryDto`, `IdParamDto` (UUID route param) and the `trim`, `trimToNull` and `toBoolean` transforms. Move code there once two modules need it.

External systems sit behind interfaces so tests can replace them with fakes. Ollama is behind `AIProvider`. Microsoft Graph is behind `MailSource` (reading) and `MailWriter` (saving drafts), and `GraphClient` is the one place that calls Graph. Tests fake MSAL and the mail source and run everything else for real.

## 4. Request lifecycle

Example: `PUT /api/v1/emails/:id/category`

1. **Middleware:** `express-session` loads the session from PostgreSQL.
2. **Guard:** the global `AuthGuard` puts the user ID on the request. `@Public()` routes skip it.
3. **Pipe:** `ValidationPipe` builds and validates the DTOs for the `:id` param (a UUID) and the body (a category from the enum).
4. **Controller:** calls the service.
5. **Service:** calls the repository. It throws 404 if the email is missing or belongs to another user, and 409 if the AI is classifying it.
6. **Repository:** runs parameterised SQL. The insert runs when the email belongs to the user and is not `PROCESSING`.
7. **Controller:** returns a response DTO.
8. **Exception filter:** any thrown error becomes the standard JSON error shape.

## 5. Data access

All SQL is hand-written and parameterised (`$1`, `$2`). TypeORM is used only for the connection, `query()`, transactions and migrations. It is configured with `entities: []` and `synchronize: false`.

```typescript
const rows: EmailRow[] = await this.dataSource.query(
  `SELECT id, subject FROM emails WHERE user_id = $1 AND id = $2`,
  [userId, id],
);
```

Transactions use `dataSource.transaction(async (manager) => ...)`. A repository method that needs a transaction opens it itself and runs every query through the `manager`, so callers never pass one around. Where a write depends on a value just read, lock the row first (`SELECT ... FOR UPDATE`), as `JobsRepository.update` does for status changes. Unique-index violations are mapped with `isUniqueViolation(err, indexName)` from `database/pg-errors.ts`.

## 6. Database

Conventions:

- `snake_case` names, `uuid` primary keys (`gen_random_uuid()`), `timestamptz` timestamps.
- Fixed value lists are `text` with a `CHECK` constraint, not PostgreSQL enums.
- Foreign keys everywhere; `ON DELETE CASCADE` from `users` so deleting a user removes all their data.
- Repositories map `snake_case` rows to `camelCase` objects.
- `date` columns (`job_applications.applied_at`) are formatted in SQL with `to_char` and returned as `YYYY-MM-DD` text. node-pg would otherwise return a JS `Date` that shifts with the timezone.
- Optional text fields that arrive blank are stored as `NULL`, never `''`. On `PATCH`, an omitted field is unchanged and a blank or `null` optional field is cleared.

Schema changes are migrations written as raw SQL (`npm run migration:run`). Every migration has a working `down`, and an applied migration is never edited; fixes go in a new one.

### Tables

| Table | Purpose |
|---|---|
| `users` | One row per user. Email, display name |
| `microsoft_accounts` | MSAL account id, the AES-256-GCM encrypted token cache and a `status` (`CONNECTED`, `NEEDS_RECONNECT`). One per user. Disconnecting deletes the row |
| `session` | Login sessions for `connect-pg-simple` |
| `emails` | Synced messages. Unique on `(user_id, graph_message_id)`. Tracks `processing_status` (`PENDING`, `PROCESSING`, `CLASSIFIED`, `FAILED`) and attempts |
| `email_classifications` | One row per classification, AI or manual. Stores category, confidence, `needs_review`, extracted job details (`jsonb`), model name, prompt version, duration. Latest row wins |
| `reply_drafts` | Generated and edited replies, tone, status, Outlook draft id, model and prompt version |
| `job_applications` | Company, title, status, recruiter details, optional source email (`ON DELETE SET NULL`) |
| `application_events` | Status changes, interviews and notes per application |
| `career_profiles` | Name, title, years of experience, summary, skills, preferred titles and locations, preferred tone. One per user (`user_id` is unique) |
| `sync_state` | Per user and folder: delta link, last synced time, status (`SUCCESS`, `FAILED`, `RUNNING`), last error message and error code |

### Data model

```mermaid
erDiagram
    users ||--o| microsoft_accounts : "connects"
    users ||--o| career_profiles : "has"
    users ||--o{ sync_state : "syncs"
    users ||--o{ emails : "owns"
    users ||--o{ reply_drafts : "owns"
    users ||--o{ job_applications : "tracks"
    emails ||--o{ email_classifications : "classified as"
    emails ||--o{ reply_drafts : "answered by"
    emails |o--o{ job_applications : "source of"
    job_applications ||--o{ application_events : "has"

    emails {
        uuid id PK
        text graph_message_id "unique per user"
        text processing_status "PENDING, PROCESSING, CLASSIFIED, FAILED"
        timestamptz received_at
    }
    email_classifications {
        uuid id PK
        text category
        numeric confidence
        boolean needs_review
        jsonb extracted
        text prompt_version
    }
    reply_drafts {
        uuid id PK
        text tone
        text generated_body
        text edited_body
        text status
        text outlook_draft_id
    }
    job_applications {
        uuid id PK
        text company_name
        text job_title
        text status
        uuid source_email_id FK "ON DELETE SET NULL"
    }
    application_events {
        uuid id PK
        text event_type "STATUS_CHANGE, INTERVIEW, NOTE"
        timestamptz event_date
    }
```

Every table except `session` belongs to a user through `user_id`, and deleting the user cascades to all of them. The diagram shows only the columns that explain the relationships. The `session` table belongs to `connect-pg-simple` and has no foreign keys.

Indexes:

- `emails (user_id, received_at DESC)`, `emails (user_id, processing_status)`
- `email_classifications (email_id, created_at DESC)`
- `job_applications (user_id, status)`, `job_applications (user_id, created_at DESC)`, `job_applications (source_email_id)`
- `job_applications (user_id, source_email_id) WHERE source_email_id IS NOT NULL`, unique: one application per source email. Creating a second one from the same email returns 409.
- `application_events (job_application_id, event_date DESC)`, `application_events (event_type, event_date)`
- `reply_drafts (email_id, created_at DESC)` for listing drafts, `reply_drafts (user_id)`

Retention: data stays until the user deletes it. `DELETE /api/v1/me` cascades through everything, including the token cache. Sync only reads the last `SYNC_LOOKBACK_DAYS` days of the Inbox.

## 7. AI design

### Provider interface

```typescript
export const AI_PROVIDER = Symbol('AI_PROVIDER');

export interface AIProvider {
  classifyEmail(input: EmailForAI): Promise<ClassificationResult>;
  generateReply(input: ReplyInput): Promise<ReplyResult>;
}
```

`AiModule` binds `AI_PROVIDER` to `OllamaProvider`. Tests override it with `FakeAIProvider`, so nothing needs Ollama running.

### Calling Ollama

`POST {OLLAMA_BASE_URL}/api/chat` with `stream: false`, `think: false` (thinking mode is slower and adds nothing here), a JSON Schema in `format` so replies have a fixed shape, `temperature: 0` and a fixed `seed` for repeatability, and `AbortSignal.timeout(OLLAMA_TIMEOUT_MS)`. The email body is cut to 8,000 characters. If Ollama is unreachable the API returns `503 AI_UNAVAILABLE`. A timeout is different: Ollama is up but too slow for that email, so it counts as a failed attempt (see section 8). So does a 5xx response. A 4xx response (for example a model that is not pulled) is a setup problem and returns `503 AI_UNAVAILABLE`.

Replies use the same call with three changes: no `format` schema (a reply is plain text), `temperature: 0.7` with no seed so each regeneration differs, and the same timeout.

### Prompts

Prompts are versioned files in `backend/src/ai/prompts/` (`classify_v1.md` to `classify_v5.md`, `reply_v1.md` and `reply_v2.md`), copied into `dist` by `nest-cli.json`. `CLASSIFY_PROMPT_VERSION` and `REPLY_PROMPT_VERSION` pick the prompts at startup (defaults `classify_v5` and `reply_v2`), and env validation only accepts names of the form `classify_vN` and `reply_vN`. The same string is stored with every result, so each stored classification traces back to the file that produced it. A prompt with recorded results is never edited; the next change goes in a new version.

### Validation of model output

1. `JSON.parse` the reply.
2. Validate against `ClassificationResultDto`, which requires every field including `extracted`. One attempt only: a reply that fails validation throws `AiAttemptFailedException`. There is no retry, because `temperature: 0` means greedy decoding, so the same input gives the same output.
3. Null any extracted value that does not appear in the email text.
4. Clear all extracted fields unless the category is `JOB_OPPORTUNITY`, `INTERVIEW` or `APPLICATION_UPDATE`.
5. Set `needs_review` when confidence is below `CLASSIFICATION_REVIEW_THRESHOLD`.

### Validation of replies

A reply must be non-empty, at most 3,000 characters, and free of placeholders such as `[Your Name]`, `{{name}}` or `<Your Name>` (`ai/reply-validation.ts`). A failing reply gets one retry. After that the provider throws `AiAttemptFailedException`, and the drafts service returns `502 UPSTREAM_ERROR` with a fixed message and stores nothing. A timeout or an Ollama 5xx also returns 502, without a retry; only an unreachable Ollama (or a 4xx) returns 503. The log holds a problem code, never the reply text. `PATCH /drafts/:id` only checks that an edit is non-empty and within the length limit.

### Prompt injection

Email content is untrusted.

- Instructions go only in the system message. Email content goes only in the user message inside `<email>` tags, and the system prompt says to treat it as data. Any `</email` inside the email text is escaped, so an email cannot close the tag early.
- Replies follow the same rule. The email goes in `<email>` tags and the career profile goes in separate `<profile>` tags.
- The reply prompt tells the model to draft and never decide. It must not accept, decline or confirm anything for the user, promise a date, or claim an attachment. The user edits every draft.
- The model has no tools and cannot call the API, read tokens or send anything.
- Output must pass validation. Free text is never executed or used to build SQL.
- Outlook drafts are created only on a user click. Nothing is ever sent.
- Every evaluation dataset includes injection attempts, tagged so their accuracy is reported on its own.

### Evaluation

`backend/eval/` holds three labelled datasets of fake emails (tuning, comparison and a locked test set) and the tooling around them:

- `run-eval.ts` (`npm run eval`) sends the dataset named in `EVAL_DATASET` through the real provider. It prints the scores and writes every answer, with the model's reason, to a JSON file outside the repo (`EVAL_RESULTS_DIR`, default `~/.scout/eval-results`).
- `score.ts` turns saved answers into scores, so a run can be rescored without calling the model.
- `compare.ts` (`npm run eval:compare`) pairs two saved runs email by email and tests whether the difference is chance.
- `run-reply-check.ts` (`npm run eval:replies`) generates drafts for the seeded demo emails at every tone and runs the checks in `reply-checks.ts`: word limit, sign-off, no subject line or markdown, no invented numbers, no false attachment, no echoed injection text. Replies have no single right answer, so the result is a pass count, not an accuracy score. The script writes a JSON file and a Markdown file with every draft to read by hand.

The eval calls real Ollama, so it runs locally, not in CI. Datasets, metrics and results are in `docs/AI_EVALUATION.md`. The decisions are in `docs/decisions/0006-model-choice.md` and `docs/decisions/0007-reply-prompt.md`.

## 8. Sync and background work

Everything runs inside the Nest process.

- **Sync** runs on demand (`POST /sync`) or on an interval when `SYNC_INTERVAL_MINUTES` is 5 or more. `POST /sync` returns 202 and runs in the background, with a 10 second cooldown (429). Only one sync runs per user: an in-memory set and a `RUNNING` row in `sync_state` (409 on a second request). On startup, rows left as `RUNNING` reset.
- **Delta.** A sync reads `/me/mailFolders/inbox/messages/delta`. The first request carries `$select` and a `receivedDateTime` filter for `SYNC_LOOKBACK_DAYS`, and every page sends `Prefer: IdType="ImmutableId"`. The saved delta link makes the next sync fetch only changes. Removals run before upserts, and upserts are idempotent, so a replayed page does nothing. A 410 or `syncStateNotFound` clears the link and runs a full sync. A full sync of 5,000 messages logs a warning, because Graph caps filtered delta results there.
- **Reconcile.** On a personal Outlook.com account, delta did not report read-state changes for at least 5 minutes, even for a plain request in Graph Explorer, while delta did report new mail and deletes in Scout's syncs. Microsoft documents "varying delays" for delta and does not prescribe a repair pass, so this is Scout's own addition. Each sync ends with it. It lists the Inbox for the window (`id` and `isRead` only), fixes differing read flags, and treats emails missing from the list as suspects. Graph confirms each suspect (404, or moved out of the Inbox) before Scout deletes it, because a paged list can skip a message that still exists. It checks at most 50 per sync. A reconcile failure is logged and the sync still succeeds. It never changes `processing_status` or touches emails older than the window.
- **Stored text.** Bodies are requested as plain text. `cleanBodyText` removes invisible padding characters and extra whitespace and keeps links whole. Before the model reads an email, `shortenUrls` cuts links over 80 characters to their site.
- **GraphClient.** Retries 429 (`Retry-After`, failing fast above 30 seconds) and 503, 504 and network errors with jittered backoff, three attempts, idempotent requests only. One forced token refresh on 401. 30 second timeout. It calls only `graph.microsoft.com` and logs paths, never query strings or bodies.
- **Reconnect.** If Microsoft refuses a refresh (for example `invalid_grant`) or the stored cache cannot be decrypted, the account becomes `NEEDS_RECONNECT` and API calls return 409 `OUTLOOK_RECONNECT_REQUIRED` until the user signs in again. Signing in with a different Microsoft account on an existing user clears the old delta link.
- **Saving drafts.** `POST /drafts/:id/save-to-outlook` (`DraftsService.saveToOutlook`) goes through `MailWriter`. The first save calls `POST /me/messages/{id}/createReply` (never retried, so a lost response cannot leave two drafts), then PATCHes the draft body. The body is HTML: Scout's text, escaped and wrapped in `<div id="scout-reply">`, goes above the quoted original that `createReply` returned. If the PATCH fails, the new draft is deleted so a retry does not leave a duplicate. Later saves GET the draft and the Drafts folder id, swap only the `scout-reply` block (so the quote stays), and PATCH. The block's end is found by counting nested `<div>`s, because Outlook's editor wraps each typed line in its own. A 404, `isDraft: false` (already sent, which is never edited) or a `parentFolderId` other than Drafts (deleting in Outlook only moves the draft to Deleted Items) makes the service create a new draft and store the new id. If the database update fails after a new draft was created, the new draft is deleted, best effort. If Outlook removed the `scout-reply` block, the whole body is replaced and the quote is lost. An in-memory set, keyed by user and draft and claimed before the draft is read, rejects a second save of the same draft while one runs (409). Graph 403 `ErrorAccessDenied` becomes `OUTLOOK_RECONNECT_REQUIRED` (the user has not approved `Mail.ReadWrite`), and other Graph failures, including other 403s, become a 502 with a fixed message. All ids use `IdType="ImmutableId"`, like the sync.
- New emails are inserted as `PENDING`. When sync finishes it emits `emails.synced`.
- **Classification** processes one email at a time, because Ollama handles one request at a time on a laptop. `POST /emails/classify-pending` returns 202 with `{ pending }` and runs the batch in the background. A listener for `emails.synced` (`@OnEvent`) starts the same batch after each sync. Both call `ClassificationService.runPending`, which owns the guard: one batch per user at a time, held in two in-memory sets. A request that arrives while a batch runs sets a flag, and the running batch makes one more pass. `runPending` never rejects: on an error it logs and stops, and the emails stay `PENDING`.
- Emails are claimed in one SQL step: `UPDATE emails SET processing_status = 'PROCESSING' WHERE id = $1 AND user_id = $2 AND processing_status = 'PENDING' RETURNING ...`. No row back means someone else took it. `POST /emails/:id/classify` can also claim a `CLASSIFIED` or `FAILED` email to re-run it.
- A bad reply, a timeout or an Ollama 5xx counts as one attempt and sends the email back to `PENDING`. After 3 attempts it stays `FAILED` until someone re-runs it. A 5xx also stops the batch: it usually means Ollama itself is in trouble (out of memory, a crashed runner), and carrying on would spend an attempt on every pending email. An unreachable Ollama (or a 4xx) counts nothing: the email is released and the batch stops. `POST /emails/:id/classify` answers 503 in that case, while a background batch only logs it.
- An email deleted while the model works on it is skipped. Saving the result starts with `UPDATE emails ... RETURNING id`, which locks the row, and the insert runs only if a row came back. The email counts as neither classified nor failed.
- An email that already has a classification returns to `CLASSIFIED` after a failed re-run, never `PENDING`. Otherwise the next batch would replace its earlier answer, including a manual correction.
- Editing a draft (`PATCH /drafts/:id`) sets its status back to `DRAFT`, because the Outlook copy is now out of date. The Outlook draft id is kept, so the next save updates the same draft. A save only marks the draft `SAVED_TO_OUTLOOK` if its text still matches what was sent, so an edit made while a save runs keeps it `DRAFT`.
- `PUT /emails/:id/category` returns 409 while the email is `PROCESSING`, so an AI result cannot land after a correction and replace it.
- On startup, emails stuck in `PROCESSING` are reset to `PENDING`.
- `app.enableShutdownHooks()` lets Nest stop intervals and close the database connection on `Ctrl+C`.

Sync and classification communicate through events, so the two modules do not call each other directly. The work runs in the API process, so a restart loses whatever was in flight, and nothing is retried across restarts (emails stay `PENDING` and the next batch picks them up). If this becomes slow or multi-user, the next step is a durable job queue (BullMQ and Redis) with a separate worker.

## 9. Security

| Area | Approach |
|---|---|
| OAuth | Authorisation code flow with PKCE via MSAL. Random `state` kept in the session, compared in constant time and used once. Authority is `consumers` only |
| Session | `scout.sid` cookie: `httpOnly`, `sameSite: "lax"`, 7 days, signed with `SESSION_SECRET` (at least 32 characters), `secure` in production over an https redirect URI. Session regenerated after login. A TLS-terminating proxy needs `trust proxy`, which Scout does not set |
| Tokens | MSAL cache encrypted with AES-256-GCM (`node:crypto`) using `TOKEN_ENCRYPTION_KEY`. Never logged, returned by the API or sent to the LLM |
| SQL | Parameterised queries only |
| Input | Global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted` |
| Ownership | Every repository query filters by `user_id` |
| Email content | Stored as plain text, escaped by React, never logged |
| AI output | Treated as untrusted: validated, never executed |
| Permissions | `User.Read`, `Mail.Read`, `Mail.ReadWrite` (drafts only) and `offline_access`. Never `Mail.Send`: Scout cannot send mail |
| Secrets | Only in gitignored `.env` files (root for Docker, `backend/` for the API); only `.env.example` templates are committed. GitHub push protection on |
| Swagger | Local only. Would be disabled or protected if deployed |
| Data control | `POST /auth/microsoft/disconnect` deletes the local token cache and does not revoke the token at Microsoft. `DELETE /me` deletes the user and all data (403 in demo mode) |

## 10. Repository layout

```text
scout/
|-- docker-compose.yml        PostgreSQL (scout, scout_test)
|-- .env.example              database credentials for Docker (copy to .env)
|-- docker/init-test-db.sql
|-- docs/
|   |-- ARCHITECTURE.md
|   |-- API_GUIDE.md          curl examples
|   |-- AI_EVALUATION.md      eval results
|   |-- LABELLING_GUIDE.md    rules for labelling eval emails
|   |-- decisions/            short decision records
|   |-- screenshots/          demo-mode screenshots used in the README
|   |-- design/               original design mockups (pre-build, not the current UI)
|-- backend/
|   |-- eval/                 labelled datasets, eval runner, scoring, run comparison and the reply check
|   |-- test/
|   |   |-- unit/             unit tests, mirroring src/ (e.g. test/unit/modules/emails/emails.service.spec.ts)
|   |   |-- helpers/          create-test-app.ts (builds the app) and seed.ts (test users and emails)
|   |   |-- *.e2e-spec.ts     end-to-end API tests (run one at a time: they share one database)
|   |   |-- setup-e2e.ts      Jest globalSetup: migrates the scout_test database before e2e runs
|   |-- src/
|       |-- config/           env validation
|       |-- database/         data source, migrations, seed
|       |-- common/           guards, decorators, filters, shared DTOs, crypto
|       |-- ai/               provider interface, Ollama provider, prompts
|       |-- domain/           enums shared across modules (email category, reply tone)
|       |-- integrations/microsoft-graph/
|       |-- modules/          feature modules
|-- frontend/
    |-- src/                  see below
```

The frontend source is grouped by layer, then by domain:

```text
frontend/src/
|-- main.tsx  App.tsx  index.css
|-- api/
|   |-- client.ts             request(), ApiError, errorMessage(), the api object
|   |-- types.ts              API types and the ErrorCode union
|   |-- queryKeys.ts          every query key
|   |-- queryClient.ts        QueryClient: retry policy and global error handling
|-- domain/                   value lists (as const) and labels: categories, jobStatus,
|                             outlookStatus, tones
|-- hooks/                    data hooks per resource (account, dashboard, drafts, emails,
|                             health, jobs, profile, sync) and generic hooks
|                             (useDebouncedValue, useUrlSearch, useModalDialog, useInboxShortcuts)
|-- components/
|   |-- ui/                   shadcn primitives
|   |-- layout/               AppShell, AuthGate, Sidebar, CommandPalette, ErrorBoundary
|   |-- shared/               small pieces used across screens: ConfirmDialog, QueryError,
|   |                         FormField, DetailItem, SegmentedControl, SyncButton, Avatar,
|   |                         StatusDot, DotBadge, PagePlaceholder, HighlightedText
|   |-- dashboard/            Stat, Panel, UpcomingInterviews, Pipeline, NeedsAttention
|   |-- email/                EmailList, EmailBody, ClassificationCard, ReplyDraft, ...
|   |-- jobs/                 JobsBoard, JobsTable, JobCard, JobHistory, JobNotes, JobStatusOptions, ...
|   |-- settings/             ProfileCard, OutlookCard, AppearanceCard, DeleteDataCard, SignOutButton
|-- pages/                    one file per route
|-- lib/                      format, emailHtml, emailText, theme, shortcuts, utils
|-- test/                     render helper and test setup
```

Tests live outside `src/`, in `backend/test/`:

- **Unit tests** go in `test/unit/` as `*.spec.ts`, mirroring the `src/` path of the file they test. `src/modules/emails/emails.service.ts` is tested by `test/unit/modules/emails/emails.service.spec.ts`.
- **End-to-end tests** go in `test/` as `*.e2e-spec.ts`.

Nest's generators create a spec next to each new file, so pass `--no-spec` (e.g. `npx nest g service modules/emails --no-spec`) and write the test in `test/unit/` yourself.

## 11. Frontend

A single-page React app in `frontend/`. It calls the API through the Vite proxy, so the browser sees one origin and the session cookie works.

- **Server data:** every request goes through `src/api/client.ts`. Components read data with TanStack Query hooks in `src/hooks/` and change it with mutations.
- **Query keys:** all keys come from the factory in `src/api/queryKeys.ts`, never as literals. A key starts with its resource, so invalidating `emails.all` refreshes the lists and the open email together. The email HTML key sits outside `emails`, so an invalidation never fetches from Outlook again. A mutation that already wrote the new detail with `setQueryData` invalidates only the lists (`jobs.list()`, `emails.lists`), not the detail it just set.
- **Errors:** where a status is ambiguous, the code decides what happens. The only status checks left are 401 (always `UNAUTHENTICATED`) and 404. `ApiError.code` is one of the backend's `ErrorCode` values plus `NETWORK_ERROR`, `UNREACHABLE` and `UNKNOWN`. For example, a 409 `CONFLICT` on sync means one is already running, while a 409 `OUTLOOK_RECONNECT_REQUIRED` means Outlook needs reconnecting. `errorMessage(err, fallback)` gives the text to show.
- **Global error handling** (`src/api/queryClient.ts`): a 401 from any query or mutation except `me` invalidates `me`, which makes `AuthGate` show the sign-in page (skipping `me` itself avoids a loop). `OUTLOOK_RECONNECT_REQUIRED` also invalidates `me`, so the sidebar and Settings show "needs reconnecting". Retries: none for a 4xx, one for network errors and 5xx. A mutation that sets `meta: { errorMessage }` gets an error toast from the global handler. Hooks with special cases handle their own errors.
- **Polling:** `useEmails` and `useEmail` refetch every 5 seconds while any email is `PENDING` or `PROCESSING`, because the server classifies in the background. TanStack Query pauses this while the tab is hidden.
- **Forms:** React Hook Form with a Zod schema. The schema limits match the backend DTOs.
- **Sync:** `POST /sync` returns at once. The status query polls every 2 seconds while the status is `RUNNING`. `useSyncCompletion`, called once in `AppShell`, remembers the previous status. When it goes from `RUNNING` to anything else, it refreshes the emails and the dashboard, and if the sync failed with `OUTLOOK_RECONNECT_REQUIRED` it refreshes `me` too.
- **Sign-in:** `AuthGate` wraps the app and calls `/me`. While that loads it shows a skeleton and renders nothing else, so no page sends a request before we know who is signed in. A 401 (Microsoft mode, no session, or a session that expired later) shows the sign-in screen. Demo mode never returns 401.
- **State in the URL:** filters and views that should survive a refresh live in the query string: `?view=table` on Jobs, and `?q=`, `?filter=action|review` and `?page=` on the Inbox. The search box keeps its own value while you type, and the URL follows after a pause (`replace`, so the Back button isn't flooded). Moving between emails (links, `j`, `k`, `Esc`) keeps the query string.
- **Jobs:** `useJobs` loads every page of `GET /jobs` (100 per page), so the board never silently drops cards. Each row carries `nextInterviewAt`, used for the interview chip.
- **Reply drafting:** available on any classified email, not only those flagged as needing action. It is never automatic: a draft is written only when you pick a tone. Picking a tone while the current draft has unsaved edits asks before discarding them.
- **Dev proxy:** Vite forwards `/api` to `SCOUT_API_URL`, default `http://localhost:3001`.
- **Theme:** light, dark or system, saved in `localStorage` and applied as a `dark` class on `<html>`.
- **Email display:** the database holds only plain text (Graph is asked for text, so there is no HTML to show). `GET /emails/:id/html` fetches the original HTML from Graph when an email is opened and returns `{ html: null }` in demo mode, when Outlook is not connected, for plain-text mail and for messages deleted in Outlook. The HTML is never stored, so classification and its evaluation are unchanged. DOMPurify sanitises it (`src/lib/emailHtml.ts`) and it renders in a sandboxed `<iframe>` (no scripts, a content policy, links open in a new tab; see `docs/decisions/0009-email-html-sanitizer.md`) on a white page, because emails are designed for a light background. A toggle switches to a cleaned plain-text view, which follows the theme and highlights extracted values. Remote images load by default and a button hides them.
- **Conventions:** imports always use the `@/` alias, Prettier formats the code, and oxlint enforces both.
- **Shortcuts:** `Cmd/Ctrl+K` opens the command palette. In the Inbox, `j` and `k` move between emails, `/` focuses search and `Esc` closes the open email. They are ignored while typing or when a dialog is open.
- **Layout:** built for laptops and desktops, checked from 800px to 1280px wide with no horizontal page scrolling. Below 1024px the sidebar shrinks to icons (each link keeps an accessible name and a tooltip). Phones and tablets are not supported.
- **Loading and errors:** the Dashboard, Jobs and Settings pages load on first visit (`React.lazy`). An error boundary around each page shows a reload message instead of a blank screen. Every list and detail view has loading, empty and error states. The tab title names the page.
- **Ollama status:** `GET /health` also reports `ai` (`up`, `down` or `model_missing`) by asking Ollama for its installed models (`/api/tags`, 2 second timeout). Only the database can make it return 503. The sidebar polls it every 30 seconds and shows "Ollama ready" or a warning.
- **Tests:** Vitest with React Testing Library and jsdom (`npm test`). They cover the API client and the query client's global error handling, sync completion, the email text and HTML helpers, the New application and career profile forms, reply drafting (including the discard confirmation), the Add to tracker button, the Inbox page's URL state and the Inbox shortcuts. Tests mock `api` methods, so no server runs. Test files sit next to the code they test, and shared helpers are in `src/test/`.
- **CI:** the frontend job runs the Prettier check, oxlint, the tests and the build on every pull request.
