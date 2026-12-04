# 0004: class-validator DTOs for backend validation

**Status:** accepted, 2026-11-20.

## Context

Every request body, query string and route parameter is untrusted input. The backend needs one way to validate it, return a consistent error, and describe it in the OpenAPI docs. The frontend uses Zod for its forms (React Hook Form), so there were two possible libraries to use in the backend too.

## Decision

Use `class-validator` and `class-transformer` DTO classes on the backend, with a global `ValidationPipe`:

```typescript
new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })
```

- `whitelist` and `forbidNonWhitelisted` mean unknown fields are rejected with a 400, not silently ignored.
- `transform` turns plain values into typed DTO instances.
- `@nestjs/swagger` reads the same classes, so the Swagger UI at `/api/docs` is generated from the DTOs.
- Validation failures use the standard error shape (`VALIDATION_ERROR`), like every other error.
- Shared pieces live in `common/dto/`: pagination, a UUID route param, and the `trim`, `trimToNull` and `toBoolean` transforms.

Zod stays on the frontend only, for form validation.

## Alternatives

- **Zod on the backend:** the same library as the frontend, and it can share schemas. But it is not the Nest convention, and Swagger would need an extra bridge. Two validation styles in one repo is a cost too.
- **Manual checks in the service:** no dependency, but it is repetitive, easy to forget, and not described in the API docs.
- **Sharing types between backend and frontend in a workspace:** attractive, but it needs npm workspaces. It is listed as a future enhancement.

## Consequences

- Validation rules, documentation and TypeScript types for a request live in one class.
- The backend and frontend validate with different libraries, so a rule can drift. A server-side rule is always the real one. The form rule only improves the user's experience.
- DTOs rely on decorators and `reflect-metadata`, which is a Nest-specific style.
- Because unknown fields are rejected, adding a field to a client without updating the DTO fails loudly. That is usually what I want.
