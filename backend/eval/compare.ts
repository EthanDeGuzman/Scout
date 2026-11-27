/**
 * Compares two saved eval runs on the same dataset.
 *
 *   npm run eval:compare -- <runA> <runB>
 *
 * Each argument is a path to a run file, or the start of a file name in the
 * results folder (the newest match wins), for example
 * `big-dataset_classify_v4_gemma4-12b`.
 *
 * Both runs are rescored against the dataset file as it is now, so a label
 * fixed after a run counts without calling the model again.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import type { RunFile } from './run-eval';
import { Row, scoreRun, Summary } from './score';
import { bootstrapAccuracyDiff, mcnemarExact } from './stats';

/** EVAL_RESULTS_DIR from the shell, then from backend/.env, then the default. */
function resultsDir(): string {
  let value = process.env.EVAL_RESULTS_DIR;
  const envFile = resolve(__dirname, '..', '.env');
  if (!value && existsSync(envFile)) {
    value = parseEnv(readFileSync(envFile, 'utf8')).EVAL_RESULTS_DIR;
  }
  return resolve(value || join(homedir(), '.scout', 'eval-results'));
}

function findRun(arg: string, dir: string): string {
  if (existsSync(arg)) return resolve(arg);
  const matches = existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.startsWith(arg) && f.endsWith('.json'))
        .sort() // names end in the start time, so the last one is newest
    : [];
  if (!matches.length)
    throw new Error(`No run file matches "${arg}" in ${dir}`);
  return join(dir, matches[matches.length - 1]);
}

const loadRun = (file: string) =>
  JSON.parse(readFileSync(file, 'utf8')) as RunFile;

function loadRows(dataset: string): Row[] {
  return readFileSync(resolve(__dirname, dataset), 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Row);
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const signed = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}`;
const label = (r: RunFile) =>
  `${r.meta.promptVersion} ${r.meta.model} (${r.meta.startedAt}, ${r.meta.gitCommit ?? 'no commit'})`;

function main() {
  const [argA, argB] = process.argv.slice(2);
  if (!argA || !argB) {
    console.error('Usage: npm run eval:compare -- <runA> <runB>');
    process.exit(1);
  }
  const dir = resultsDir();
  const fileA = findRun(argA, dir);
  const fileB = findRun(argB, dir);
  const a = loadRun(fileA);
  const b = loadRun(fileB);

  if (a.meta.dataset !== b.meta.dataset) {
    throw new Error(
      `Runs use different datasets: ${a.meta.dataset} and ${b.meta.dataset}`,
    );
  }
  const rows = loadRows(a.meta.dataset);
  const ids = rows.map((r) => r.id);
  for (const run of [a, b]) {
    const runIds = new Set(run.predictions.map((p) => p.id));
    if (runIds.size !== ids.length || ids.some((id) => !runIds.has(id))) {
      throw new Error(
        `${label(run)} does not cover the same emails as ${a.meta.dataset}`,
      );
    }
  }

  const sa = scoreRun(rows, a.predictions);
  const sb = scoreRun(rows, b.predictions);

  console.log(`A: ${label(a)}\n   ${fileA}`);
  console.log(`B: ${label(b)}\n   ${fileB}`);
  console.log(
    `Labels: eval/${a.meta.dataset} as it is now (${rows.length} emails)\n`,
  );

  for (const [name, run, s] of [
    ['A', a, sa],
    ['B', b, sb],
  ] as [string, RunFile, Summary][]) {
    if (run.summary.correct !== s.correct) {
      console.log(
        `Note: labels changed since run ${name}. Stored ${run.summary.correct} correct, rescored ${s.correct}.`,
      );
    }
  }

  const rowsOut: [string, string, string][] = [
    ['Accuracy', `${sa.correct}/${sa.emails}`, `${sb.correct}/${sb.emails}`],
    ['Macro F1', sa.macroF1.toFixed(3), sb.macroF1.toFixed(3)],
    [
      'Company',
      pct(sa.extraction.company.accuracy),
      pct(sb.extraction.company.accuracy),
    ],
    [
      'Job title',
      pct(sa.extraction.jobTitle.accuracy),
      pct(sb.extraction.jobTitle.accuracy),
    ],
    ['Failed', String(sa.failed), String(sb.failed)],
    ['p95 ms', String(sa.latency.p95Ms), String(sb.latency.p95Ms)],
  ];
  console.log(`${''.padEnd(12)}${'A'.padStart(10)}${'B'.padStart(10)}`);
  for (const [name, va, vb] of rowsOut) {
    console.log(`${name.padEnd(12)}${va.padStart(10)}${vb.padStart(10)}`);
  }

  // Paired view: which emails each run got right that the other got wrong.
  const right = (run: RunFile) =>
    new Map(
      run.predictions.map((p) => [
        p.id,
        p.result?.category ===
          rows.find((r) => r.id === p.id)?.expected.category,
      ]),
    );
  const ra = right(a);
  const rb = right(b);
  const correctA = ids.map((id) => ra.get(id) === true);
  const correctB = ids.map((id) => rb.get(id) === true);
  const onlyA = ids.filter((_, i) => correctA[i] && !correctB[i]);
  const onlyB = ids.filter((_, i) => correctB[i] && !correctA[i]);
  const bothWrong = ids.filter((_, i) => !correctA[i] && !correctB[i]);

  const p = mcnemarExact(onlyA.length, onlyB.length);
  const ci = bootstrapAccuracyDiff(correctA, correctB);
  const diff = (sb.correct - sa.correct) / rows.length;

  console.log('\nCategory, paired by email');
  console.log(
    `  Both right:        ${rows.length - onlyA.length - onlyB.length - bothWrong.length}`,
  );
  console.log(
    `  Both wrong:        ${bothWrong.length}  ${bothWrong.join(' ')}`,
  );
  console.log(`  Only A right:      ${onlyA.length}  ${onlyA.join(' ')}`);
  console.log(`  Only B right:      ${onlyB.length}  ${onlyB.join(' ')}`);
  console.log(`  McNemar exact p:   ${p.toFixed(3)}`);
  console.log(
    `  B - A accuracy:    ${signed(diff)} points, 95% bootstrap interval [${signed(ci.low)}, ${signed(ci.high)}]`,
  );
  console.log(
    p < 0.05
      ? '  The difference is unlikely to be chance (p < 0.05).'
      : '  The difference could be chance (p >= 0.05). Treat the runs as tied on category.',
  );
}

main();
