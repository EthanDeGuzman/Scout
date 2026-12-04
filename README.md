# Scout

A personal AI email assistant for job hunting. Scout connects to an Outlook inbox, uses a **local LLM** to sort incoming email and pull out job details, tracks applications in one place, and drafts replies for you to review.

Everything runs on your own machine: no paid services, and your email never goes to a third-party AI API.

> **Status:** early development. The backend has its foundation, the emails API, AI classification and its evaluation, the job tracker, the dashboard, the career profile and reply drafting. Outlook login and sync work against a personal Outlook.com account. Saving drafts to Outlook works too. The frontend has the Inbox, Jobs, Dashboard and Settings screens.

## Features

- **Outlook sync:** pulls recent Inbox messages through Microsoft Graph. Sync fetches only what changed, then checks the last 30 days against Outlook so read flags and deletions stay correct.
- **AI classification:** labels each email (job opportunity, interview, rejection, and so on) and extracts company, role, location and salary, with a confidence score and a "needs review" flag.
- **Job tracker:** turns emails into applications with a status and a timeline of interviews and notes.
- **Reply drafting:** generates a draft in a chosen tone using your career profile. Drafting is available on any classified email, and never automatic: a draft is written only when you pick a tone. Drafts are only saved to Outlook (as drafts in your Drafts folder) when you ask; Scout never sends email.
- **Dashboard:** applications by status, upcoming interviews and recent activity.
- **Demo mode:** a seeded demo user with fake emails, so the app works without a Microsoft account.

## Tech stack

| Area | Technology |
|---|---|
| Backend | NestJS 11, TypeScript |
| Database | PostgreSQL 17 (Docker), hand-written SQL via TypeORM `query()`, raw-SQL migrations |
| AI | Ollama running `gemma4:12b` locally, chosen by evaluation |
| Auth | Microsoft OAuth (auth code + PKCE) with MSAL; sessions stored in PostgreSQL |
| Frontend | React, Vite, React Router, Tailwind CSS, shadcn/ui, TanStack Query |
| API docs | Swagger UI |
| Testing | Jest, Supertest |

## Architecture

```text
React (Vite :5173) --/api--> NestJS API (:3001) --> PostgreSQL (:5432)
                                  |
                                  +--> Ollama (:11434)         local LLM
                                  +--> Microsoft Graph         Outlook
```

A modular monolith: feature modules (`emails`, `classification`, `drafts`, `jobs`, ...) each split into controller, service and repository. Notable decisions:

- **No ORM entities.** Every query is explicit, parameterised SQL.
- **AI behind an interface**, so tests run against a fake provider without Ollama.
- **Versioned prompts and an evaluation suite.** Separate tuning, comparison and locked test sets, with paired significance tests, chose the model and prompt. Results: [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md).
- **Untrusted email content:** prompt-injection defences, validated model output, and no tools given to the model.

Full details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Getting started

### Prerequisites

- Node.js 22 (`.nvmrc` is included; use `nvm use` or `fnm use`)
- Docker Desktop
- [Ollama](https://ollama.com) with a model pulled, for example `ollama pull gemma4:12b` (the model the evaluation chose, see [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md)). Set `OLLAMA_MODEL` in `backend/.env` to the same name.

### Run it

```bash
# 1. Start PostgreSQL (creates the scout and scout_test databases)
cp .env.example .env          # then set POSTGRES_PASSWORD in .env
docker compose up -d

# 2. Configure the backend
cd backend
cp .env.example .env
# set the password in DATABASE_URL (same as POSTGRES_PASSWORD above)
# set SESSION_SECRET and TOKEN_ENCRYPTION_KEY:  openssl rand -base64 32

# 3. Install, apply migrations and start the API
npm install
npm run migration:run
npm run start:dev
```

The API runs on http://localhost:3001 (change `PORT` in `backend/.env` if it is taken). Check it with:

```bash
curl http://localhost:3001/api/v1/health
# {"status":"ok","database":"up","ai":"up"}
```

`ai` is `up`, `down` (Ollama not reachable) or `model_missing` (Ollama runs but the configured model is not pulled). It never changes the HTTP status, because Scout still works without it.

Swagger UI is at http://localhost:3001/api/docs.

### Try the classification

With `AUTH_MODE=demo` you are logged in as the seeded demo user. From `backend/`:

```bash
npm run db:seed
curl -X POST http://localhost:3001/api/v1/emails/classify-pending
# {"pending":4}
```

The request returns 202 straight away, and the 4 unclassified seed emails go to Ollama one at a time in the background. `pending` is how many were waiting. Reload the email list to watch them move to `CLASSIFIED`. `POST /emails/:id/classify` re-runs one email and `PUT /emails/:id/category` corrects a category. Both are in Swagger UI.

### Connect your Outlook

Scout works with personal Outlook.com accounts. Set `AUTH_MODE=microsoft` and the `MS_*` and `FRONTEND_URL` values in `backend/.env`. To get them, register an app in Microsoft Entra:

1. Create an app registration that allows personal Microsoft accounts only.
2. Add a **Web** redirect URI: `http://localhost:3001/api/v1/auth/microsoft/callback`.
3. Add the delegated permissions `User.Read`, `Mail.Read` and `Mail.ReadWrite` (the last one lets Scout create drafts). Never add `Mail.Send`.
4. Create a client secret and put it in `MS_CLIENT_SECRET`. Never commit it.

Then, with the API running:

1. Open `http://localhost:3001/api/v1/auth/microsoft/login` in a browser and sign in.
2. Call `POST /api/v1/sync`. It returns 202 and runs in the background. `GET /api/v1/sync/status` shows progress.
3. New emails are classified when the sync ends.

Set `SYNC_INTERVAL_MINUTES` (5 or more) to sync on a timer. `SYNC_LOOKBACK_DAYS` sets how far back the first sync reaches.

Other routes: `GET /auth/me`, `POST /auth/logout`, `POST /auth/microsoft/disconnect` and `DELETE /me`. In demo mode the login routes return 404 and `DELETE /me` returns 403.

**Disconnect deletes Scout's local token cache. It does not revoke the token at Microsoft.** To remove the app's access completely, also remove it in your Microsoft account's app permissions page.

### Try the job tracker

```bash
curl -X POST http://localhost:3001/api/v1/jobs \
  -H 'Content-Type: application/json' \
  -d '{"companyName":"Northwind","jobTitle":"Software Engineer"}'
# returns the new application with "status":"DISCOVERED" and its "id"

curl -X PATCH http://localhost:3001/api/v1/jobs/<id> \
  -H 'Content-Type: application/json' \
  -d '{"status":"APPLIED"}'
# the status change is saved with a STATUS_CHANGE event in the same transaction

curl http://localhost:3001/api/v1/dashboard/summary
```

Each row of `GET /jobs` includes `nextInterviewAt`: the soonest interview from today on, or `null`. `GET /jobs/:id` does not. `POST /jobs/:id/events` adds an interview or a note. Passing `sourceEmailId` to `POST /jobs` links an application to an email, and a second application from the same email returns 409.

### Try reply drafting

Ollama must be running. `npm run db:seed` creates a sample career profile.

```bash
curl http://localhost:3001/api/v1/emails        # copy an email "id"

curl -X POST http://localhost:3001/api/v1/emails/<id>/drafts \
  -H 'Content-Type: application/json' \
  -d '{"tone":"FRIENDLY"}'

curl -X PATCH http://localhost:3001/api/v1/drafts/<draftId> \
  -H 'Content-Type: application/json' \
  -d '{"editedBody":"My own wording"}'
```

The tones are `PROFESSIONAL`, `FRIENDLY`, `ENTHUSIASTIC` and `CONCISE`. Leave out `tone` to use the one in your profile (`GET` and `PUT /profile`). Each `POST` makes a new draft and keeps the old ones. Your edit goes in its own field and never replaces the generated text. `POST` returns 409 when you have no profile, and 502 when the model keeps returning unusable replies, times out or Ollama answers with a server error. Scout never sends a draft.

### Save a draft to Outlook

Needs a connected Outlook account (`AUTH_MODE=microsoft`).

```bash
curl -X POST http://localhost:3001/api/v1/drafts/<draftId>/save-to-outlook \
  -b cookies.txt
```

The first call creates a reply draft in your Outlook Drafts folder. It puts your text (the edit if you made one, otherwise the generated text) above the quoted original email, and stores the Outlook draft id. Later calls update that draft with the current text. If you deleted it in Outlook (even just to Deleted Items), moved it out of Drafts, or already sent it, the next call creates a new draft. You review and send it from Outlook yourself.

Errors: 409 `OUTLOOK_RECONNECT_REQUIRED` when Outlook is not connected (always the case in demo mode), needs reconnecting, or has not approved `Mail.ReadWrite`; 404 when the draft, or the original email in Outlook, no longer exists; 502 when Outlook fails.

**Upgrading from the read-only version:** sign in again at `/api/v1/auth/microsoft/login` and approve the new permission. Until then, **sync and saving both** return 409 `OUTLOOK_RECONNECT_REQUIRED`, because every token request now asks for `Mail.ReadWrite`.

Editing a draft in Scout after saving does not change Outlook until you save again. If you edit the text in Outlook, the next save from Scout replaces Scout's reply text (the part above the quote) with Scout's current text, even if Outlook split it into several lines.

### API conventions

- All routes are under `/api/v1`.
- Errors always use one shape, whatever went wrong. Stack traces are never returned:

  ```json
  { "error": { "code": "NOT_FOUND", "message": "Email not found", "details": null } }
  ```

  Codes: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMIT_EXCEEDED`, `INTERNAL_ERROR`, `UPSTREAM_ERROR`, `SERVICE_UNAVAILABLE`, `AI_UNAVAILABLE`.

The frontend needs the backend running. Start it, then:

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173
```

The dev server proxies `/api` to `http://localhost:3001`. If you changed `PORT` in `backend/.env`, start it with the new address: `SCOUT_API_URL=http://localhost:4000 npm run dev`.

In `AUTH_MODE=demo` it opens straight into the seeded demo user. In `AUTH_MODE=microsoft` it shows a sign-in screen. Other commands: `npm test`, `npm run lint`, `npm run build`, `npm run format`.

### Useful commands

Run from `backend/`:

| Command | What it does |
|---|---|
| `npm run start:dev` | Start the API in watch mode |
| `npm test` | Unit tests (`test/unit/`) |
| `npm run test:e2e` | End-to-end API tests (needs Postgres running and `.env.test`, see below) |
| `npm run lint` | Lint and auto-fix (`lint:check` only reports) |
| `npm run migration:create -- src/database/migrations/<Name>` | Create a migration |
| `npm run migration:run` / `migration:revert` | Apply / undo migrations |
| `npm run db:seed` | Load the demo user, a sample career profile and 20 fake emails; 4 are left unclassified |
| `npm run eval` | Score the classifier on a labelled dataset (`EVAL_DATASET`, default `dataset.jsonl`). Needs Ollama |
| `npm run eval:compare -- <runA> <runB>` | Compare two saved eval runs with a paired significance test |
| `npm run eval:replies` | Generate drafts for the seeded emails and run automatic checks. Writes every draft to a Markdown file for you to read. Needs Ollama and `db:seed`. Options: `-- --tone=CONCISE --limit=3` |

### Running the tests

Unit tests need nothing else. End-to-end tests use the `scout_test` database, which Docker creates for you:

```bash
cd backend
cp .env.example .env.test
# in .env.test: set NODE_ENV=test and point DATABASE_URL at the scout_test database
npm run test:e2e
```

The app reads `.env.test` instead of `.env` whenever `NODE_ENV=test`, which Jest sets itself, so tests never touch your development data.

Before each e2e run, `test/setup-e2e.ts` applies pending migrations to the test database, so you never migrate it by hand. It refuses to run against any database whose name does not end in `_test`. The e2e files run one at a time because they share that database.

### Environment variables

Two files, both gitignored once copied: the root [`.env.example`](.env.example) (database credentials for Docker) and [`backend/.env.example`](backend/.env.example) (the API). `AUTH_MODE=demo` needs no Microsoft setup; `AUTH_MODE=microsoft` requires an Entra app registration (`MS_CLIENT_ID`, `MS_CLIENT_SECRET`).

## Project structure

```text
scout/
|-- backend/        NestJS API (src/, test/, eval/)
|-- frontend/       React app
|-- docs/           architecture and decision records
|-- docker/         database init scripts
|-- docker-compose.yml
|-- .env.example    database credentials for Docker
```

## Privacy

Scout can connect to a real mailbox, so:

- Real email content is never committed. Seed data and the evaluation sets are fake: synthetic, or written by hand.
- `.env` is gitignored; only `.env.example` is committed.
- Only the Inbox is synced, and only the last 30 days by default. Older emails already stored are left alone.
- Email bodies and tokens are never logged. Tokens are stored encrypted (AES-256-GCM).
- Scout never requests `Mail.Send`.

## Roadmap

- [x] Backend foundation: config, database, migrations, error handling, health check, CI
- [x] Emails in the database (demo mode)
- [x] AI classification and evaluation
- [x] Job tracker and dashboard
- [x] Career profile and reply drafting
- [x] Outlook connection and sync
- [x] Save drafts to Outlook
- [x] Frontend: Inbox, Jobs, Dashboard and Settings
- [x] Frontend polish (shortcuts, command palette, responsive, accessibility) and CI
- [x] Frontend tests (Vitest and React Testing Library)
- [ ] Documentation and screenshots

## License

[MIT](LICENSE)
