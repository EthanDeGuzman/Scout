import { safeEqual } from '../../../../src/common/crypto/safe-equal';

describe('safeEqual', () => {
  it('is true for equal strings', () => {
    expect(safeEqual('abc123', 'abc123')).toBe(true);
  });

  it('is false for different strings of the same length', () => {
    expect(safeEqual('abc123', 'abc124')).toBe(false);
  });

  it('is false for different lengths, without throwing', () => {
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', 'a')).toBe(false);
  });

  it('is true for two empty strings', () => {
    expect(safeEqual('', '')).toBe(true);
  });
});
