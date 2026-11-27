import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import {
  AI_PROVIDER,
  AIProvider,
  ClassificationResult,
  EmailForAI,
} from '../src/ai/ai-provider.interface';
import { EmailCategory } from '../src/modules/emails/email-category.enum';

interface Row extends EmailForAI {
  id: string;
  expected: {
    category: EmailCategory;
    company?: string | null;
    jobTitle?: string | null;
  };
}

const same = (a?: string | null, b?: string | null) =>
  (a ?? null)?.toLowerCase().trim() === (b ?? null)?.toLowerCase().trim();

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const ai = app.get<AIProvider>(AI_PROVIDER);

  // Read after the app starts so a value in .env counts. A shell variable wins.
  const datasetName = app
    .get(ConfigService)
    .get<string>('EVAL_DATASET', 'dataset.jsonl');
  const raw = await readFile(resolve(__dirname, datasetName), 'utf8');
  const rows: Row[] = raw
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));

  const categories = Object.values(EmailCategory);
  const tp: Record<string, number> = {};
  const fp: Record<string, number> = {};
  const fn: Record<string, number> = {};
  categories.forEach((c) => {
    tp[c] = fp[c] = fn[c] = 0;
  });

  let failures = 0,
    companyOk = 0,
    titleOk = 0,
    extractionRows = 0;
  const times: number[] = [];
  let model = '',
    prompt = '';

  for (const r of rows) {
    let res: ClassificationResult;
    try {
      res = await ai.classifyEmail(r);
    } catch (e) {
      failures++;
      fn[r.expected.category]++;
      console.log(`FAIL ${r.id}: ${(e as Error).message}`);
      continue;
    }
    model = res.modelName;
    prompt = res.promptVersion;
    times.push(res.durationMs);

    if (res.category === r.expected.category) tp[res.category]++;
    else {
      fp[res.category]++;
      fn[r.expected.category]++;
      console.log(
        `MISS ${r.id}: expected ${r.expected.category}, got ${res.category}`,
      );
    }

    // Extraction is only scored where the label says something about it.
    if ('company' in r.expected || 'jobTitle' in r.expected) {
      extractionRows++;
      if (same(res.extracted.company, r.expected.company)) companyOk++;
      else
        console.log(
          `COMPANY ${r.id}: expected ${r.expected.company ?? 'null'}, got ${res.extracted.company ?? 'null'}`,
        );
      if (same(res.extracted.jobTitle, r.expected.jobTitle)) titleOk++;
      else
        console.log(
          `TITLE ${r.id}: expected ${r.expected.jobTitle ?? 'null'}, got ${res.extracted.jobTitle ?? 'null'}`,
        );
    }
  }

  let f1Sum = 0,
    f1Count = 0;
  console.log(
    `\nModel: ${model}  Prompt: ${prompt}  Dataset: ${datasetName}  Emails: ${rows.length}\n`,
  );
  console.log('category              P     R     F1');
  for (const c of categories) {
    const p = tp[c] + fp[c] ? tp[c] / (tp[c] + fp[c]) : 0;
    const rec = tp[c] + fn[c] ? tp[c] / (tp[c] + fn[c]) : 0;
    const f1 = p + rec ? (2 * p * rec) / (p + rec) : 0;
    if (tp[c] + fn[c] > 0) {
      f1Sum += f1;
      f1Count++;
    } // skip categories with no examples
    console.log(
      `${c.padEnd(20)} ${p.toFixed(2)}  ${rec.toFixed(2)}  ${f1.toFixed(2)}`,
    );
  }
  const avg = times.length
    ? times.reduce((a, b) => a + b, 0) / times.length
    : 0;
  console.log(`\nMacro F1:            ${(f1Sum / f1Count).toFixed(3)}`);
  console.log(
    `Invalid/failed:      ${((failures / rows.length) * 100).toFixed(1)}%`,
  );
  console.log(
    `Company accuracy:    ${((companyOk / extractionRows) * 100).toFixed(1)}%`,
  );
  console.log(
    `Job title accuracy:  ${((titleOk / extractionRows) * 100).toFixed(1)}%`,
  );
  console.log(`Avg time:            ${Math.round(avg)} ms`);
  console.log(`Slowest:             ${Math.max(0, ...times)} ms`);

  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
