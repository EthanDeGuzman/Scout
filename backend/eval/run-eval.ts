import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { AI_PROVIDER, AIProvider } from '../src/ai/ai-provider.interface';
import {
  formatSummary,
  Prediction,
  Row,
  sameValue,
  scoreRun,
  Summary,
} from './score';

/** Everything one run produced. Saved outside the repo as JSON. */
export interface RunFile {
  meta: {
    model: string;
    promptVersion: string;
    dataset: string;
    emails: number;
    startedAt: string;
    finishedAt: string;
    /** Short commit hash, with "-dirty" if there were uncommitted changes. */
    gitCommit: string | null;
  };
  summary: Summary;
  predictions: Prediction[];
}

const show = (v: string | null | undefined) => v ?? 'null';

function gitCommit(): string | null {
  try {
    const run = (args: string[]) =>
      execFileSync('git', args, { cwd: __dirname, encoding: 'utf8' }).trim();
    const hash = run(['rev-parse', '--short', 'HEAD']);
    return run(['status', '--porcelain']) ? `${hash}-dirty` : hash;
  } catch {
    return null;
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const ai = app.get<AIProvider>(AI_PROVIDER);
  const config = app.get(ConfigService);

  // Read after the app starts so a value in .env counts. A shell variable wins.
  const datasetName = config.get<string>('EVAL_DATASET', 'dataset.jsonl');
  // An empty value counts as unset, so results never land in the repo by accident.
  const resultsDir = resolve(
    config.get<string>('EVAL_RESULTS_DIR') ||
      join(homedir(), '.scout', 'eval-results'),
  );
  const model = config.get<string>('OLLAMA_MODEL', '');
  const promptVersion = config.get<string>('CLASSIFY_PROMPT_VERSION', '');

  const raw = await readFile(resolve(__dirname, datasetName), 'utf8');
  const rows = raw
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Row);

  const startedAt = new Date();
  const predictions: Prediction[] = [];

  for (const r of rows) {
    try {
      // Model and prompt are the same for every email, so they live in meta.
      const full = await ai.classifyEmail(r);
      const result: NonNullable<Prediction['result']> = {
        category: full.category,
        confidence: full.confidence,
        requiresAction: full.requiresAction,
        reason: full.reason,
        extracted: full.extracted,
        needsReview: full.needsReview,
        durationMs: full.durationMs,
      };
      predictions.push({ id: r.id, result, error: null });

      const { company, jobTitle } = result.extracted;
      if (result.category !== r.expected.category) {
        console.log(
          `MISS ${r.id}: expected ${r.expected.category}, got ${result.category}` +
            ` (confidence ${result.confidence}, review ${result.needsReview ? 'yes' : 'no'},` +
            ` company ${show(company)}, title ${show(jobTitle)})\n` +
            `     reason: ${result.reason}`,
        );
      }
      if ('company' in r.expected || 'jobTitle' in r.expected) {
        if (!sameValue(company, r.expected.company))
          console.log(
            `COMPANY ${r.id}: expected ${show(r.expected.company)}, got ${show(company)}`,
          );
        if (!sameValue(jobTitle, r.expected.jobTitle))
          console.log(
            `TITLE ${r.id}: expected ${show(r.expected.jobTitle)}, got ${show(jobTitle)}`,
          );
      }
    } catch (e) {
      const error = (e as Error).message;
      predictions.push({ id: r.id, result: null, error });
      console.log(`FAIL ${r.id}: ${error}`);
    }
  }

  const summary = scoreRun(rows, predictions);
  console.log(
    `\nModel: ${model}  Prompt: ${promptVersion}  Dataset: ${datasetName}  Emails: ${rows.length}\n`,
  );
  formatSummary(summary).forEach((line) => console.log(line));

  const run: RunFile = {
    meta: {
      model,
      promptVersion,
      dataset: datasetName,
      emails: rows.length,
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      gitCommit: gitCommit(),
    },
    summary,
    predictions,
  };
  const stamp = run.meta.startedAt.replace(/[:.]/g, '-');
  const file = join(
    resultsDir,
    `${basename(datasetName, '.jsonl')}_${promptVersion}_${model.replace(/[^a-z0-9]+/gi, '-')}_${stamp}.json`,
  );
  await mkdir(resultsDir, { recursive: true });
  await writeFile(file, JSON.stringify(run, null, 2) + '\n', 'utf8');
  console.log(`\nSaved: ${file}`);

  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
