# 0008: Outlook draft body

**Status:** accepted, 2026-12-02.

## Context

`POST /me/messages/{id}/createReply` returns a draft whose HTML body already holds the quoted original email. Scout must add its reply text and keep saving safe: never send, never create duplicates, never edit a sent message.

## Decision

Put Scout's reply above the quoted original, as HTML. Escape the text, turn newlines into `<br>`, and wrap it in `<div id="scout-reply">`. On later saves, find that block and replace only it.

Request `Mail.ReadWrite` and never `Mail.Send`. Existing logins only hold `Mail.Read`, so they are forced to reconnect and approve the new permission.

## Alternatives

- **Replace the whole body with plain text:** simplest, but the quoted thread is lost, so the draft looks wrong in Outlook and the recipient loses context.
- **Use the `comment` field of `createReply`:** one call for the first save, but it does not help later saves, which still need to find and replace Scout's text.
- **Detect a missing scope before calling Graph:** a specific error, but more code. Forcing a reconnect reuses the existing `NEEDS_RECONNECT` path.

## Consequences

- If Exchange strips the `id` from the block, the next save replaces the whole body and loses the quote. Check this against a real mailbox.
- Edits made in Outlook to Scout's block are overwritten by the next save from Scout. Text you add outside the block is kept.
- A draft that was sent from Outlook is never edited: the next save creates a new draft.
- `createReply` is not retried, and a half-created draft is deleted if the body update or the database update fails.
- If `createReply` times out after Graph already created the draft, the id is never seen. A retry then makes a second draft. A POST without an idempotency key cannot avoid this.
- Deleting a draft in Outlook only moves it to Deleted Items and the id keeps working there, so Scout also checks that the draft is still in the Drafts folder.
- Requesting `Mail.ReadWrite` in every token request also forces existing logins to reconnect for sync, not only for saving.
