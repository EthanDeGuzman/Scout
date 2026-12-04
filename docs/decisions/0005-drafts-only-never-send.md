# 0005: Drafts only, never send

**Status:** accepted, 2026-11-30. See also [0007](0007-reply-prompt.md) and [0008](0008-outlook-draft-body.md).

## Context

Scout writes replies to real emails from recruiters and employers, and it is powered by a small local model. The evaluation of `reply_v1` showed that a model can accept or decline an invitation on my behalf and claim attachments it cannot send. An email sent in my name cannot be taken back.

## Decision

Scout never sends email. A human reviews and sends every reply.

- A draft is written only when I pick a tone. Nothing is drafted automatically.
- The generated text is kept as it is. My edits go in a separate field and never replace it.
- "Save to Outlook" creates a reply draft in my Outlook Drafts folder. I read it and send it from Outlook myself.
- The app asks Microsoft for `User.Read`, `Mail.Read` and `Mail.ReadWrite`. **`Mail.Send` is never requested.** Even a bug or a compromised session cannot send mail, because the token does not have that permission.
- The reply prompt follows a "draft, don't decide" rule. It does not accept or decline, promise dates, or claim attachments.

## Alternatives

- **Auto-send replies:** convenient, but one wrong reply goes out in my name with no review. Not acceptable for job-hunting email.
- **Send after an in-app confirmation:** safer than auto-send, but it still needs `Mail.Send`, and a single click can send a model's mistake.
- **Copy to clipboard only:** the safest, but it adds a manual step and loses the link between the draft and the original thread.

## Consequences

- The worst case from a bad model output is a bad draft that I can delete.
- `Mail.ReadWrite` still lets the app create, change and delete drafts, and delete messages. The scope is wider than I would like, but I did not find a narrower permission that allows creating drafts.
- Sending takes one extra step in Outlook.
- Saving a draft is never retried automatically, because a retry after a timeout could create two drafts. Edge cases are described in [0008](0008-outlook-draft-body.md).
- Disconnecting in Scout deletes the local token cache but does not revoke the token at Microsoft. Full removal is done on the Microsoft account's app permissions page.
