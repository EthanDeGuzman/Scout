# API guide

Worked examples for Scout's API, using `curl`. Every route is also documented in Swagger UI at http://localhost:3001/api/docs once the backend is running. Start with the [README](../README.md) to set the project up.

## Try the classification

With `AUTH_MODE=demo` you are logged in as the seeded demo user. From `backend/`:

```bash
npm run db:seed
curl -X POST http://localhost:3001/api/v1/emails/classify-pending
# {"pending":4}
```

The request returns 202 straight away, and the 4 unclassified seed emails go to Ollama one at a time in the background. `pending` is how many were waiting. Reload the email list to watch them move to `CLASSIFIED`. `POST /emails/:id/classify` re-runs one email and `PUT /emails/:id/category` corrects a category. Both are in Swagger UI.

## Try the job tracker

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

## Try reply drafting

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

## Save a draft to Outlook

Needs a connected Outlook account (`AUTH_MODE=microsoft`).

```bash
curl -X POST http://localhost:3001/api/v1/drafts/<draftId>/save-to-outlook \
  -b cookies.txt
```

The first call creates a reply draft in your Outlook Drafts folder. It puts your text (the edit if you made one, otherwise the generated text) above the quoted original email, and stores the Outlook draft id. Later calls update that draft with the current text. If you deleted it in Outlook (even just to Deleted Items), moved it out of Drafts, or already sent it, the next call creates a new draft. You review and send it from Outlook yourself.

Errors: 409 `OUTLOOK_RECONNECT_REQUIRED` when Outlook is not connected (always the case in demo mode), needs reconnecting, or has not approved `Mail.ReadWrite`; 404 when the draft, or the original email in Outlook, no longer exists; 502 when Outlook fails.

**Upgrading from the read-only version:** sign in again at `/api/v1/auth/microsoft/login` and approve the new permission. Until then, **sync and saving both** return 409 `OUTLOOK_RECONNECT_REQUIRED`, because every token request now asks for `Mail.ReadWrite`.

Editing a draft in Scout after saving does not change Outlook until you save again. If you edit the text in Outlook, the next save from Scout replaces Scout's reply text (the part above the quote) with Scout's current text, even if Outlook split it into several lines.

## API conventions

- All routes are under `/api/v1`.
- Errors always use one shape, whatever went wrong. Stack traces are never returned:

  ```json
  { "error": { "code": "NOT_FOUND", "message": "Email not found", "details": null } }
  ```

  Codes: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMIT_EXCEEDED`, `INTERNAL_ERROR`, `UPSTREAM_ERROR`, `SERVICE_UNAVAILABLE`, `AI_UNAVAILABLE`.
