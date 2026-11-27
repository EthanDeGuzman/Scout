/**
 * Statistics for comparing two eval runs on the same emails.
 *
 * Runs use temperature 0 and a fixed seed, so repeating one gives almost the
 * same answers, though Ollama can still flip the odd email between runs.
 * Most of the uncertainty is in which emails happen to be in the dataset, so
 * both tests below work on the paired per-email results.
 */

/** log of n! for small n, built once. */
const logFactorials: number[] = [0];
function logFactorial(n: number): number {
  for (let i = logFactorials.length; i <= n; i++) {
    logFactorials[i] = logFactorials[i - 1] + Math.log(i);
  }
  return logFactorials[n];
}

/**
 * Exact McNemar test, two-sided. `onlyA` is the number of emails run A got
 * right and run B got wrong; `onlyB` is the reverse. Emails both got right or
 * both got wrong say nothing about which run is better, so they are ignored.
 */
export function mcnemarExact(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  if (n === 0) return 1;
  const k = Math.min(onlyA, onlyB);
  let tail = 0;
  for (let i = 0; i <= k; i++) {
    tail += Math.exp(
      logFactorial(n) - logFactorial(i) - logFactorial(n - i) - n * Math.LN2,
    );
  }
  return Math.min(1, 2 * tail);
}

/** Small seeded random number generator (mulberry32), so intervals repeat. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Paired bootstrap 95% interval for accuracy(B) - accuracy(A). Each resample
 * draws emails with replacement and keeps both runs' answers for each email.
 */
export function bootstrapAccuracyDiff(
  correctA: boolean[],
  correctB: boolean[],
  iterations = 10000,
  seed = 42,
): { low: number; high: number } {
  const n = correctA.length;
  if (n === 0 || n !== correctB.length) return { low: 0, high: 0 };
  const random = seededRandom(seed);
  const diffs: number[] = [];
  for (let it = 0; it < iterations; it++) {
    let sum = 0;
    for (let j = 0; j < n; j++) {
      const i = Math.floor(random() * n);
      sum += Number(correctB[i]) - Number(correctA[i]);
    }
    diffs.push(sum / n);
  }
  diffs.sort((x, y) => x - y);
  return {
    low: diffs[Math.floor(0.025 * iterations)],
    high: diffs[Math.ceil(0.975 * iterations) - 1],
  };
}
