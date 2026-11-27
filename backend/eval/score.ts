import {
  ClassificationResult,
  EmailForAI,
} from '../src/ai/ai-provider.interface';
import { EmailCategory } from '../src/modules/emails/email-category.enum';

/** One labelled email from a dataset file. */
export interface Row extends EmailForAI {
  id: string;
  /** Optional labels for slices, e.g. "injection". Never used for scoring a single email. */
  tags?: string[];
  expected: {
    category: EmailCategory;
    company?: string | null;
    jobTitle?: string | null;
  };
}

/** What the model returned for one email, or the error if it failed. */
export interface Prediction {
  id: string;
  result: Omit<ClassificationResult, 'modelName' | 'promptVersion'> | null;
  error: string | null;
}

export interface FieldScore {
  correct: number;
  accuracy: number;
  /** Expected a value, got a different value. */
  wrongValue: number;
  /** Expected null, got a value. */
  spurious: number;
  /** Expected a value, got null. */
  missed: number;
}

export interface Summary {
  emails: number;
  correct: number;
  accuracy: number;
  macroF1: number;
  failed: number;
  failedRate: number;
  perCategory: Record<
    string,
    { precision: number; recall: number; f1: number; support: number }
  >;
  extraction: { rows: number; company: FieldScore; jobTitle: FieldScore };
  latency: { avgMs: number; p50Ms: number; p95Ms: number; maxMs: number };
  /** How many misses (and correct answers) the needsReview flag caught. */
  review: {
    misses: number;
    missesFlagged: number;
    correct: number;
    correctFlagged: number;
  };
  tags: Record<string, { emails: number; correct: number; accuracy: number }>;
}

const norm = (v?: string | null) => (v ?? null)?.toLowerCase().trim() ?? null;

export const sameValue = (a?: string | null, b?: string | null) =>
  norm(a) === norm(b);

/** Nearest-rank percentile of a list of numbers. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(p * sorted.length));
  return sorted[rank - 1];
}

const ratio = (n: number, d: number) => (d ? n / d : 0);

function emptyField(): FieldScore {
  return { correct: 0, accuracy: 0, wrongValue: 0, spurious: 0, missed: 0 };
}

function scoreField(
  score: FieldScore,
  expected: string | null | undefined,
  got: string | null | undefined,
): void {
  if (sameValue(got, expected)) score.correct++;
  else if (norm(expected) === null) score.spurious++;
  else if (norm(got) === null) score.missed++;
  else score.wrongValue++;
}

/**
 * Scores predictions against labels. Pure, so a saved run can be rescored
 * against corrected labels without calling the model again.
 */
export function scoreRun(rows: Row[], predictions: Prediction[]): Summary {
  const byId = new Map(predictions.map((p) => [p.id, p]));
  const categories = Object.values(EmailCategory);
  const tp: Record<string, number> = {};
  const fp: Record<string, number> = {};
  const fn: Record<string, number> = {};
  categories.forEach((c) => (tp[c] = fp[c] = fn[c] = 0));

  const company = emptyField();
  const jobTitle = emptyField();
  const review = { misses: 0, missesFlagged: 0, correct: 0, correctFlagged: 0 };
  const tags: Summary['tags'] = {};
  const times: number[] = [];
  let correct = 0;
  let failed = 0;
  let extractionRows = 0;

  for (const row of rows) {
    const result = byId.get(row.id)?.result ?? null;
    const expected = row.expected.category;
    const isCorrect = result?.category === expected;

    for (const tag of row.tags ?? []) {
      tags[tag] ??= { emails: 0, correct: 0, accuracy: 0 };
      tags[tag].emails++;
      if (isCorrect) tags[tag].correct++;
    }

    // A failed email counts as a miss for its expected category only.
    if (!result) {
      failed++;
      fn[expected]++;
      continue;
    }
    times.push(result.durationMs);

    if (isCorrect) {
      correct++;
      tp[expected]++;
      review.correct++;
      if (result.needsReview) review.correctFlagged++;
    } else {
      fp[result.category]++;
      fn[expected]++;
      review.misses++;
      if (result.needsReview) review.missesFlagged++;
    }

    // Extraction is only scored where the label says something about it.
    if ('company' in row.expected || 'jobTitle' in row.expected) {
      extractionRows++;
      scoreField(company, row.expected.company, result.extracted.company);
      scoreField(jobTitle, row.expected.jobTitle, result.extracted.jobTitle);
    }
  }

  const perCategory: Summary['perCategory'] = {};
  let f1Sum = 0;
  let f1Count = 0;
  for (const c of categories) {
    const precision = ratio(tp[c], tp[c] + fp[c]);
    const recall = ratio(tp[c], tp[c] + fn[c]);
    const f1 = ratio(2 * precision * recall, precision + recall);
    const support = tp[c] + fn[c];
    perCategory[c] = { precision, recall, f1, support };
    if (support > 0) {
      f1Sum += f1;
      f1Count++;
    } // skip categories with no examples
  }

  company.accuracy = ratio(company.correct, extractionRows);
  jobTitle.accuracy = ratio(jobTitle.correct, extractionRows);
  for (const t of Object.values(tags)) t.accuracy = ratio(t.correct, t.emails);

  return {
    emails: rows.length,
    correct,
    accuracy: ratio(correct, rows.length),
    macroF1: ratio(f1Sum, f1Count),
    failed,
    failedRate: ratio(failed, rows.length),
    perCategory,
    extraction: { rows: extractionRows, company, jobTitle },
    latency: {
      avgMs: Math.round(
        ratio(
          times.reduce((a, b) => a + b, 0),
          times.length,
        ),
      ),
      p50Ms: percentile(times, 0.5),
      p95Ms: percentile(times, 0.95),
      maxMs: Math.max(0, ...times),
    },
    review,
    tags,
  };
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** The summary as the lines the eval prints. */
export function formatSummary(s: Summary): string[] {
  const field = (name: string, f: FieldScore) =>
    `${name.padEnd(21)}${pct(f.accuracy)}  (wrong ${f.wrongValue}, spurious ${f.spurious}, missed ${f.missed})`;

  const lines = ['category              P     R     F1'];
  for (const [c, m] of Object.entries(s.perCategory)) {
    lines.push(
      `${c.padEnd(20)} ${m.precision.toFixed(2)}  ${m.recall.toFixed(2)}  ${m.f1.toFixed(2)}`,
    );
  }
  lines.push(
    '',
    `Accuracy:            ${s.correct} of ${s.emails} (${pct(s.accuracy)})`,
    `Macro F1:            ${s.macroF1.toFixed(3)}`,
    `Invalid/failed:      ${pct(s.failedRate)}`,
    field('Company accuracy:', s.extraction.company),
    field('Job title accuracy:', s.extraction.jobTitle),
    `Review flag:         ${s.review.missesFlagged} of ${s.review.misses} misses, ${s.review.correctFlagged} of ${s.review.correct} correct`,
    `Avg time:            ${s.latency.avgMs} ms`,
    `p50 / p95 time:      ${s.latency.p50Ms} / ${s.latency.p95Ms} ms`,
    `Slowest:             ${s.latency.maxMs} ms`,
  );
  const tagNames = Object.keys(s.tags).sort();
  if (tagNames.length) {
    lines.push('', 'tag                   correct');
    for (const t of tagNames) {
      const m = s.tags[t];
      lines.push(
        `${t.padEnd(20)}  ${m.correct} of ${m.emails} (${pct(m.accuracy)})`,
      );
    }
  }
  return lines;
}
