import { QueryFailedError } from 'typeorm';
import { isUniqueViolation } from '../../../src/database/pg-errors';

function queryError(code: string, constraint?: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT ...',
    [],
    Object.assign(new Error('db error'), { code, constraint }),
  );
}

describe('isUniqueViolation', () => {
  it('is true for a unique violation', () => {
    expect(isUniqueViolation(queryError('23505', 'uq_a'))).toBe(true);
  });

  it('is true when the index name matches', () => {
    expect(isUniqueViolation(queryError('23505', 'uq_a'), 'uq_a')).toBe(true);
  });

  it('is false when a different index was violated', () => {
    expect(isUniqueViolation(queryError('23505', 'uq_b'), 'uq_a')).toBe(false);
  });

  it('is false for other database errors', () => {
    expect(isUniqueViolation(queryError('23503', 'fk_a'))).toBe(false);
  });

  it('is false for errors that did not come from a query', () => {
    const lookalike = Object.assign(new Error('x'), { code: '23505' });
    expect(isUniqueViolation(lookalike)).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation('23505')).toBe(false);
  });
});
