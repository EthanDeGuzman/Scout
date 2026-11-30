# 0007: Reply prompt

**Status:** accepted, 2026-11-30. Evidence: [AI_EVALUATION.md](../AI_EVALUATION.md).

## Context

Scout drafts replies with a local model. You read and edit every draft, and Scout never sends email. The first prompt, `reply_v1`, passed every automatic check on 80 drafts (20 seeded emails at 4 tones). Reading the drafts showed the model deciding for the user: it accepted and declined the same invitation, confirmed availability, promised deadlines and claimed attachments.

## Decision

Use **`reply_v2`** with `gemma4:12b`, the same model as classification. The prompt tells the model to draft and never decide. It must not accept, decline, confirm or promise anything for the user, claim an attachment, or state feelings and facts about the user that are not in the profile. When the sender asks something only the user can answer, the draft acknowledges it and says the user will confirm.

On the same 80 emails, `reply_v2` made no decision, claimed no attachment and promised no date. Its drafts average 37 words, against 49 for `reply_v1`.

## Alternatives

- **`reply_v1`:** it commits the user to things they did not choose.
- **A judge model for scoring:** replies have no single right answer, and a judge adds its own bias.
- **Blocking replies to newsletters with a 409:** a misclassified email would need a manual override. The frontend can hide the button instead.
- **A `reply_v3` for two dropped sign-offs:** another full run costs more than the gap is worth, since you edit every draft.

## Consequences

- Drafts are often holding replies ("I will check my schedule and get back to you"). You add the real answer.
- The model still replies to spam when asked. Whether to offer a reply button for newsletters belongs to the frontend.
- The automatic checks do not detect decisions. After a prompt change, read the drafts as well as the pass count.
- Revisit this if the model changes or the drafts prove too bland in real use. Switching back means `REPLY_PROMPT_VERSION=reply_v1`.
