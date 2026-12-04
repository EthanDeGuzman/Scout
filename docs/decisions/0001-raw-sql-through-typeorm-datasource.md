# 0001: Raw SQL through TypeORM's DataSource

**Status:** accepted, 2026-11-20.

## Context

Scout needs a PostgreSQL connection, migrations and transactions. The usual NestJS choice is TypeORM entities or Prisma. I use TypeORM at work, and one goal of this project is to be able to write and explain SQL by hand: joins, `ON CONFLICT`, row locks and transactions.

## Decision

Use TypeORM only as plumbing: the connection, `DataSource.query()`, `dataSource.transaction()` and the migration runner. It is configured with `entities: []` and `synchronize: false`. There are no entities, no repositories from TypeORM and no query builder.

- Every query is hand-written and parameterised (`$1`, `$2`). Values are never concatenated into SQL.
- Each module has a `*.repository.ts` that holds all of its SQL and maps `snake_case` rows to `camelCase` objects.
- Migrations are raw SQL with a working `down`. An applied migration is never edited.
- A repository method that needs a transaction opens it itself and runs every query through the `manager`. Where a write depends on a value just read, it locks the row first with `SELECT ... FOR UPDATE`.

## Alternatives

- **TypeORM entities:** less code for simple CRUD, but the SQL is hidden. I would learn the ORM's API and not the database.
- **Prisma:** good types and a nice schema file, but it is another tool to learn, and it also hides the SQL.
- **A query builder such as Kysely:** type-safe SQL, but it adds a dependency for something the `pg` driver already does.
- **`pg` directly, without TypeORM:** closest to the metal, but I would have to write the connection handling, the transaction helper and the migration runner myself. TypeORM already supplies all three.

## Consequences

- Every query is visible and can be read, tuned and explained.
- More code to write. Column names and row types are repeated by hand in each repository.
- Nothing checks a query against the schema until it runs, so e2e tests against a real database matter.
- A column rename means finding every query that uses it.
- Types such as `date` need care. node-pg returns a JS `Date` that shifts with the timezone, so date-only columns are formatted in SQL with `to_char`.
