# 0006: Model and prompt for classification

**Status:** accepted, 2026-11-28. Evidence: [AI_EVALUATION.md](../AI_EVALUATION.md).

## Context

Scout classifies email with a local model through Ollama, so no email leaves the machine. Classification runs in the background after a sync, one email at a time. The candidates were qwen3.5:9b and gemma4:12b with prompts `classify_v1` to `classify_v5`. The final comparison used a locked set of 100 emails, committed before any model ran on it.

## Decision

Use **gemma4:12b with `classify_v5`**. The defaults in `backend/.env.example` and `backend/src/config/env.validation.ts` match.

On the test set, gemma v5 got 94 of 100 and qwen3.5:9b with `classify_v1` got 90. The paired test calls that a tie (p = 0.29), and neither obeyed any of the six injection attempts. A rule set before the run said to pick the simpler or faster finalist in a tie, which favours qwen v1. This decision overrides it on product grounds, not on a measured win:

1. Speed doesn't reach the user. Classification runs in the background, and the gap is about 0.45 s per email.
2. v5 implements the [labelling guide](../LABELLING_GUIDE.md). v1 predates it.
3. qwen v1 still classifies by topic on unseen emails. It turned a friend's good-luck message into an interview with a company attached, and a talk acceptance into an interview. Both would appear in the tracker as interviews that don't exist.
4. gemma v5 leads or ties on all three datasets, though no single gap is significant.

## Alternatives

- **qwen3.5:9b with `classify_v1`:** the closest alternative. It is faster (1.80 s against 2.25 s average, 4.8 s against 11.3 s slowest) and uses a shorter prompt.
- **Other prompt versions:** v2 to v4 on gemma and v3 to v5 on qwen. None beat the two finalists on the 150-email set.

## Consequences

- Needs more memory and time than the 9B model.
- Known weak spots: job-board alerts read as job offers, vague phrases turned into job titles, and the NEWSLETTER/OTHER boundary.
- Revisit if classification becomes something the user waits on, if the machine can't run a 12B model, or if a new locked test set favours qwen. Switching back means setting `OLLAMA_MODEL=qwen3.5:9b` and `CLASSIFY_PROMPT_VERSION=classify_v1`.
