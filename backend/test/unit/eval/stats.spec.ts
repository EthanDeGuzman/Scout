import {
  bootstrapAccuracyDiff,
  mcnemarExact,
  seededRandom,
} from '../../../eval/stats';

describe('mcnemarExact', () => {
  it('is 1 when the runs never disagree', () => {
    expect(mcnemarExact(0, 0)).toBe(1);
  });

  it('is 1 for an even split', () => {
    expect(mcnemarExact(3, 3)).toBe(1);
  });

  it('matches the exact binomial values', () => {
    // 0 vs 5: 2 * 0.5^5
    expect(mcnemarExact(0, 5)).toBeCloseTo(0.0625, 6);
    // 1 vs 10: 2 * (1 + 11) / 2^11
    expect(mcnemarExact(1, 10)).toBeCloseTo(24 / 2048, 6);
    // symmetric in its arguments
    expect(mcnemarExact(10, 1)).toBeCloseTo(mcnemarExact(1, 10), 12);
  });
});

describe('seededRandom', () => {
  it('repeats for the same seed and stays in [0, 1)', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('bootstrapAccuracyDiff', () => {
  it('is exactly zero for identical runs', () => {
    const runs = [true, false, true, true];
    expect(bootstrapAccuracyDiff(runs, runs)).toEqual({ low: 0, high: 0 });
  });

  it('contains the observed difference and repeats with the same seed', () => {
    const a = Array.from({ length: 100 }, (_, i) => i < 80);
    const b = Array.from({ length: 100 }, (_, i) => i < 90);
    const ci = bootstrapAccuracyDiff(a, b);

    expect(ci.low).toBeLessThanOrEqual(0.1);
    expect(ci.high).toBeGreaterThanOrEqual(0.1);
    expect(ci.low).toBeGreaterThan(0);
    expect(bootstrapAccuracyDiff(a, b)).toEqual(ci);
  });
});
