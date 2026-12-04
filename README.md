# Scout

A personal AI email assistant for job hunting. Scout reads an Outlook inbox, uses a **local LLM** to pick out job emails and pull out the company, role and next step, tracks each application, and drafts replies for you to review. It never sends anything.

Everything runs on your own machine. There are no paid services, and your email never goes to a third-party AI API.

![The Scout Inbox in dark mode, showing a classified email and a drafted reply](docs/screenshots/inbox-dark.png)

<details>
<summary>More screenshots (demo data)</summary>

| | Light | Dark |
|---|---|---|
| Dashboard | ![Dashboard, light](docs/screenshots/dashboard-light.png) | ![Dashboard, dark](docs/screenshots/dashboard-dark.png) |
| Inbox | ![Inbox, light](docs/screenshots/inbox-light.png) | ![Inbox, dark](docs/screenshots/inbox-dark.png) |
| Jobs board | ![Jobs, light](docs/screenshots/jobs-light.png) | ![Jobs, dark](docs/screenshots/jobs-dark.png) |

The API documents itself in Swagger UI:

![Swagger UI](docs/screenshots/swagger.png)

All screenshots use the seeded demo user and fake emails, never a real inbox.

</details>

## Features

- **Outlook sync:** pulls recent Inbox messages through Microsoft Graph. Sync fetches only what changed, then checks the last 30 days against Outlook so read flags and deletions stay correct.
- **AI classification:** labels each email (job opportunity, interview, rejection and so on) and extracts company, role, location and salary, with a confidence score and a "needs review" flag. You can manually correct any category.
- **Job tracker:** turns emails into applications with a status and a timeline of interviews and notes. Board and table views.
- **Reply drafting:** writes a draft in a tone you pick, using your career profile. Nothing is drafted automatically. Drafts are saved to your Outlook Drafts folder only when you ask, and Scout never sends email.
- **Dashboard:** applications by status, upcoming interviews and what needs your attention.
- **Safe email viewing:** original HTML emails are sanitised and shown in a sandboxed frame.
- **Keyboard first:** a command palette (`Cmd/Ctrl+K`) and Inbox shortcuts (`j`, `k`, `/`, `Esc`). Light and dark themes.
- **Demo mode:** a seeded demo user with fake emails, so the app works without a Microsoft account.

## Architecture

```mermaid
flowchart LR
    Browser["React app<br/>(Vite, :5173)"] -- "/api (proxied)" --> API["NestJS API<br/>(:3001)"]
    API --> DB[("PostgreSQL<br/>(Docker, :5432)")]
    API --> Ollama["Ollama<br/>local LLM (:11434)"]
    API --> Graph["Microsoft Graph<br/>(Outlook.com)"]
```

A modular monolith: feature modules (`emails`, `classification`, `drafts`, `jobs`, `sync`, ...) each split into controller, service and repository. Sync and classification run inside the API process, so there is no queue or worker. Full details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tech stack

| Area | Technology | Why |
|---|---|---|
| Backend | NestJS 11, TypeScript | Modules and dependency injection keep the layers apart and make fakes easy in tests |
| Database | PostgreSQL 17 in Docker, hand-written SQL through TypeORM's `query()`, raw-SQL migrations | No entities, so every query is explicit and visible ([0001](docs/decisions/0001-raw-sql-through-typeorm-datasource.md)) |
| Validation | `class-validator` DTOs | One source for validation and the API docs ([0004](docs/decisions/0004-class-validator-dtos.md)) |
| AI | Ollama running `gemma4:12b` | Local, free and private, chosen by measurement ([0002](docs/decisions/0002-local-llm-with-ollama.md), [0006](docs/decisions/0006-model-choice.md)) |
| Auth | Microsoft OAuth (auth code + PKCE) with MSAL, sessions in PostgreSQL | Tokens are stored encrypted (AES-256-GCM) |
| Frontend | React, Vite, React Router, Tailwind CSS, shadcn/ui, TanStack Query | Server state, loading and refetching handled by TanStack Query |
| API docs | Swagger UI at `/api/docs` | Generated from the DTOs |
| Testing | Jest and Supertest (backend), Vitest and React Testing Library (frontend) | |
| CI | GitHub Actions | Lint, build and tests for the backend and frontend on every push |

## Quick start (demo mode)

Demo mode needs no Microsoft account. You are signed in as a seeded demo user with 20 fake emails.

### Prerequisites

- Node.js 22 (`.nvmrc` is included; use `nvm use` or `fnm use`)
- Docker Desktop
- [Ollama](https://ollama.com) with the model pulled: `ollama pull gemma4:12b`. Without it the app still runs, but new emails can't be classified and replies can't be drafted.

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

# 3. Install, migrate, load demo data and start the API
npm install
npm run migration:run
npm run db:seed
npm run start:dev
```

In a second terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The API's Swagger UI is at http://localhost:3001/api/docs, and `curl http://localhost:3001/api/v1/health` should return `{"status":"ok","database":"up","ai":"up"}`. `ai` is `down` when Ollama isn't running and `model_missing` when the model isn't pulled. It never changes the HTTP status, because Scout still works without it.

`backend/.env.example` defaults to `AUTH_MODE=demo`. If you changed `PORT` in `backend/.env`, start the frontend with `SCOUT_API_URL=http://localhost:4000 npm run dev`.

Four of the seeded emails are left unclassified. Run `curl -X POST http://localhost:3001/api/v1/emails/classify-pending`, or choose **Classify pending emails** in the command palette (`Cmd/Ctrl+K`), to see the model work. More curl examples are in [docs/API_GUIDE.md](docs/API_GUIDE.md).

## Connect your Outlook

Scout works with personal Outlook.com accounts. Set `AUTH_MODE=microsoft` and the `MS_*` and `FRONTEND_URL` values in `backend/.env`. To get them, register an app in Microsoft Entra (no Azure resources are created and nothing is billed):

1. Create an app registration that allows personal Microsoft accounts only.
2. Add a **Web** redirect URI: `http://localhost:3001/api/v1/auth/microsoft/callback`.
3. Add the delegated permissions `User.Read`, `Mail.Read` and `Mail.ReadWrite` (the last one lets Scout create drafts). Never add `Mail.Send`.
4. Create a client secret and put it in `MS_CLIENT_SECRET`. Never commit it.

Then start the API and the frontend, open http://localhost:5173 and choose **Sign in with Microsoft**. Use **Sync now** to pull your mail. New emails are classified when the sync ends.

Set `SYNC_INTERVAL_MINUTES` (5 or more) to sync on a timer. `SYNC_LOOKBACK_DAYS` sets how far back the first sync reaches.

**Disconnect deletes Scout's local token cache. It does not revoke the token at Microsoft.** To remove the app's access completely, also remove it in your Microsoft account's app permissions page.

**Upgrading from the read-only version:** sign in again and approve the `Mail.ReadWrite` permission. Until then, sync and saving drafts return 409 `OUTLOOK_RECONNECT_REQUIRED`.

## Running the tests

```bash
cd backend
npm test            # unit tests, nothing else needed
npm run test:e2e    # API tests against a real database, see below

cd ../frontend
npm test
```

End-to-end tests use the `scout_test` database, which Docker creates for you:

```bash
cd backend
cp .env.example .env.test
# in .env.test:
#   set NODE_ENV=test
#   point DATABASE_URL at the scout_test database (same password, database name scout_test)
#   set SESSION_SECRET and TOKEN_ENCRYPTION_KEY:  openssl rand -base64 32
```

The app reads `.env.test` instead of `.env` whenever `NODE_ENV=test`, which Jest sets itself, so tests never touch your development data. Before each run, `test/setup-e2e.ts` applies pending migrations and refuses to run against any database whose name does not end in `_test`. Neither Ollama nor Microsoft is needed: the tests use a fake AI provider and a fake mail source.

The backend has 609 unit tests and 266 end-to-end tests. The frontend has 83 tests. CI runs lint, build and all of them on every push.

## AI evaluation

The model and prompt were chosen by measurement, not by feel.

- **Three datasets:** 50 emails for tuning, 150 for comparing versions, and a locked test set of 100 that was committed before any model saw it. All emails are fake. 30 of the test emails were written by hand to check that results don't depend on the generator's style.
- **Result:** `gemma4:12b` with the `classify_v5` prompt scored 94 of 100 on the test set. The runner-up, `qwen3.5:9b` with `classify_v1`, scored 90. A paired significance test calls that gap a tie (p = 0.29), so the choice rests on product reasons, written up in [decision 0006](docs/decisions/0006-model-choice.md).
- **Safety:** model output is validated against a schema, and any extracted value that doesn't appear in the email is dropped. No model produced invalid output in any run, and none obeyed the injection attempts in the test set.
- **Replies:** 80 drafts were run through automatic checks and read by hand. Reading found the model accepting invitations and claiming attachments, so `reply_v2` follows a "draft, don't decide" rule ([decision 0007](docs/decisions/0007-reply-prompt.md)).

Every run, with its method and numbers, is in [docs/AI_EVALUATION.md](docs/AI_EVALUATION.md). To run it yourself: `npm run eval` from `backend/` (needs Ollama).

## Security notes

- **No sending.** Scout never requests `Mail.Send`, so even a bug can't send mail. Replies are saved as Outlook drafts, and you send them yourself ([decision 0005](docs/decisions/0005-drafts-only-never-send.md)).
- **Tokens and sessions.** OAuth uses PKCE and a random `state` checked on the callback. The token cache is encrypted with AES-256-GCM. The session cookie is `httpOnly` and `sameSite=lax`, and sessions are stored in PostgreSQL.
- **Input.** Every request is validated, unknown fields are rejected, and all SQL is parameterised. Every repository query filters by user.
- **Untrusted email.** Email text is treated as hostile. The model is given no tools, its output is validated and never executed, and original HTML is cleaned with DOMPurify and shown in a sandboxed frame with no scripts ([decision 0009](docs/decisions/0009-email-html-sanitizer.md)).
- **Privacy.** Real email content is never committed, and email bodies and tokens are never logged. Only the Inbox is synced, and only the last 30 days by default. Settings can disconnect Outlook and delete all your data.
- **Known limits.** Remote images in emails load by default, which tells a sender when you opened a message, and there is a Hide images button. `Mail.ReadWrite` is wider than drafts alone. Swagger UI is open on the local API and would need protecting if this were ever deployed.

## What I'd do next

**Make it available away from my laptop**
- **Host the app, keep the model at home.** Run the backend, frontend and PostgreSQL on a small cloud VM (Oracle Cloud's free tier, for example) and let Ollama keep running on my Mac, reached over a private tunnel such as Tailscale. Ollama should never be exposed to the internet. This needs HTTPS, real sign-in only (no demo mode), and Swagger UI behind a login. It also changes the privacy story: email text would be stored on, and sent through, the VM. The AI would be down whenever the Mac is asleep, which Scout already survives: emails stay `PENDING` until the model is back.
- **Graph change notifications instead of polling.** Microsoft calls a public HTTPS webhook when the mailbox changes, so new mail appears in seconds. The subscription expires after a few days and has to be renewed, and the webhook needs a public URL, so this depends on the hosting step above.

**Make the AI better**
- **A feedback loop.** Corrections are already stored: a manual category is saved next to the model's answer, and an edited reply is kept apart from the generated text. The model doesn't learn from them by itself. The practical steps are to feed recent corrections into the prompt as examples, to track how often I change a category or how much I rewrite a draft, and to add corrected emails to the evaluation data. Corrected emails must never go into the locked test set, and the prompt change would be scored on the held-out sets before it ships.
- Stream reply generation to the browser with Server-Sent Events.
- Email summaries, and matching a CV against a job description.

**Make it sturdier**
- **A durable job queue.** Sync and classification already run in the background, in the API process, so requests don't wait for them. But a restart loses the work in flight, and nothing is retried across restarts. A queue such as BullMQ and Redis, with a separate worker, would add retries, visibility and a place to scale.
- Follow-up reminders for applications that go quiet.
- A Dockerfile for the backend, so the whole app starts with `docker compose up`.
- Multi-user support, which would also need per-user rate limits.

## Development

Run these from `backend/`:

| Command | What it does |
|---|---|
| `npm run start:dev` | Start the API in watch mode |
| `npm test` / `npm run test:e2e` | Unit tests / end-to-end API tests |
| `npm run lint` | Lint and auto-fix (`lint:check` only reports) |
| `npm run migration:create -- src/database/migrations/<Name>` | Create a migration |
| `npm run migration:run` / `migration:revert` | Apply / undo migrations |
| `npm run db:seed` | Load the demo user, a sample career profile and 20 fake emails; 4 are left unclassified |
| `npm run eval` | Score the classifier on a labelled dataset (`EVAL_DATASET`, default `dataset.jsonl`). Needs Ollama |
| `npm run eval:compare -- <runA> <runB>` | Compare two saved eval runs with a paired significance test |
| `npm run eval:replies` | Generate drafts for the seeded emails and run automatic checks. Needs Ollama and `db:seed` |

From `frontend/`: `npm run dev`, `npm test`, `npm run lint`, `npm run build` and `npm run format`.

**Environment variables.** Two files, both gitignored once copied: the root [`.env.example`](.env.example) (database credentials for Docker) and [`backend/.env.example`](backend/.env.example) (the API).

### Project structure

```text
scout/
|-- backend/        NestJS API (src/, test/, eval/)
|-- frontend/       React app
|-- docs/           architecture, API guide, evaluation and decision records
|-- docker/         database init scripts
|-- docker-compose.yml
|-- .env.example    database credentials for Docker
```

### API conventions

- All routes are under `/api/v1`.
- Errors always use one shape, and stack traces are never returned. The codes and more examples are in [docs/API_GUIDE.md](docs/API_GUIDE.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API guide](docs/API_GUIDE.md)
- [AI evaluation](docs/AI_EVALUATION.md) and the [labelling guide](docs/LABELLING_GUIDE.md)
- [Decision records](docs/decisions/)
- [Original design mockups](docs/design/) (from before the build; the screenshots above show the current app)

## License

[MIT](LICENSE)
