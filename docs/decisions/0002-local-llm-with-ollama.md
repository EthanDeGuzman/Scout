# 0002: Local LLM with Ollama

**Status:** accepted, 2026-11-27. The model itself was chosen later: see [0006](0006-model-choice.md).

## Context

Scout reads a real personal mailbox. Classifying emails and drafting replies needs a language model. A hosted API would be simpler to call, but it would send the content of every email to a third party, and it would cost money. The project's rules are that it must be free to run and that email content stays on my machine.

## Decision

Run the model locally with Ollama on the Mac (Apple Silicon, Metal GPU), and call its HTTP API with the built-in `fetch`. There is no SDK.

- The app talks to the model through an `AIProvider` interface. Tests use a fake provider, so they need neither Ollama nor a model.
- Model output is untrusted. It is requested as JSON against a schema, validated, and never executed. Extracted values that do not appear in the email are dropped.
- The model gets no tools and no access to anything except the text it is given.
- If Ollama is down, Scout still works for browsing. `GET /health` reports `ai: down` but does not return an error status.

## Alternatives

- **A hosted API (OpenAI, Anthropic, Google):** better models and no local setup, but the email content leaves the machine and it costs money per call.
- **A local model through a library inside the Node process:** fewer moving parts, but the model runtime would live in the API process and be harder to swap or monitor.
- **A rule-based classifier:** free and fast, but it can't pull company and role out of free text, and it can't draft a reply.

## Consequences

- Privacy by construction: no email content goes to a third-party AI service.
- Quality is limited to what a 7 to 14B model can do on 24 GB of memory. The evaluation in [AI_EVALUATION.md](../AI_EVALUATION.md) measures that, so the limits are known.
- Classification takes about 2 seconds per email, so it runs in the background and the UI polls for results.
- Anyone running the project needs Ollama installed and a model pulled.
- Prompt injection stays a risk, because email text goes into the prompt. The design limits what an injected instruction can do: it can change a label, but it cannot call tools, send mail or read other data.
