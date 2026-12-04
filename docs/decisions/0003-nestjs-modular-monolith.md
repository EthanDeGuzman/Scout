# 0003: NestJS as a modular monolith

**Status:** accepted, 2026-11-18.

## Context

Scout is a single-user app with a handful of areas: emails, classification, jobs, dashboard, profile, drafts, auth and sync. I use NestJS at work and wanted to learn it more deeply: modules, dependency injection and the request lifecycle. The project is also local-only, so there is no need to scale parts of it separately.

## Decision

Build one NestJS application and one PostgreSQL database, split into feature modules under `backend/src/modules/<feature>/`. Each module has the same layers:

| File | Responsibility |
|---|---|
| `*.controller.ts` | Routes and DTOs. No business logic |
| `*.service.ts` | Business logic. Knows nothing about HTTP |
| `*.repository.ts` | SQL only |

- Sync and classification run inside the API process. There is no queue and no worker.
- Modules do not call each other for events. Sync announces "emails synced" through `@nestjs/event-emitter`, and classification listens.
- External systems sit behind interfaces (`AIProvider`, `MailSource`, `MailWriter`) so tests can replace them.

## Alternatives

- **Microservices:** separate deployables for sync, AI and API. Far more to build and run, with no benefit for one user on one machine.
- **A worker process with a queue (BullMQ and Redis):** more robust for long jobs, but it adds Redis and a second process. In-process background work is enough here, and it is listed as a future enhancement.
- **Plain Express:** less to learn up front, but I would rebuild what Nest gives for free (dependency injection, validation pipes, guards, exception filters), and learning Nest was a goal.

## Consequences

- One thing to start, debug and deploy.
- Tests can build the real app against a real database and fake only the external systems.
- Background work lives in the API process, so a restart loses work that is in flight. Sync and classification are written to be safe to resume: delta sync picks up where it left off, and emails stay `PENDING` until classified.
- The module boundaries are the seams where a service could be split out later, but nothing has been done to prepare for that.
