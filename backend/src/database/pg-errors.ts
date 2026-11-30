import { QueryFailedError } from 'typeorm';

const UNIQUE_VIOLATION = '23505';

// True when Postgres rejected a write on a unique index. Pass the index name
// to match one specific rule rather than any unique violation.
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  if (!(err instanceof QueryFailedError)) return false;
  const driverError = err.driverError as { code?: string; constraint?: string };
  return (
    driverError.code === UNIQUE_VIOLATION &&
    (constraint === undefined || driverError.constraint === constraint)
  );
}
