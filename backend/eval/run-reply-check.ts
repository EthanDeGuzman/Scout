import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import {
  AI_PROVIDER,
  AIProvider,
  EmailForAI,
  ProfileForAI,
} from '../src/ai/ai-provider.interface';
import { AppModule } from '../src/app.module';
import { DEMO_USER_EMAIL } from '../src/database/demo-user';
import { ReplyTone } from '../src/modules/profile/reply-tone.enum';
import { checkReplyText, failedChecks, ReplyChecks } from './reply-checks';

interface SeedEmail extends EmailForAI {
  key: string;
}

interface Sample {
  key: string;
  subject: string;
  tone: ReplyTone;
  body: string | null;
  durationMs: number | null;
  error: string | null;
  checks: ReplyChecks | null;
  failed: string[];
}

/** Reads --name=value from the command line. */
function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit?.slice(name.length + 3);
}

function summarize(samples: Sample[], tones: ReplyTone[]): string[] {
  return tones.map((tone) => {
    const rows = samples.filter((s) => s.tone === tone);
    const generated = rows.filter((s) => s.checks);
    const clean = generated.filter((s) => s.failed.length === 0);
    const errors = rows.length - generated.length;
    const avgMs = generated.length
      ? Math.round(
          generated.reduce((sum, s) => sum + (s.durationMs ?? 0), 0) /
            generated.length,
        )
      : 0;

    const counts = new Map<string, number>();
    for (const s of generated) {
      for (const f of s.failed) counts.set(f, (counts.get(f) ?? 0) + 1);
    }
    const flags = [...counts].map(([k, n]) => `${k} ${n}`).join(', ');

    return (
      `${tone.padEnd(13)} ${rows.length} emails, ${generated.length} generated, ` +
      `${errors} errors, ${clean.length} clean, avg ${avgMs} ms` +
      (flags ? `\n              flags: ${flags}` : '')
    );
  });
}

/** A file to read by hand and score with the rubric. */
function toMarkdown(meta: Record<string, string>, samples: Sample[]): string {
  const head = Object.entries(meta)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n');
  const keys = [...new Set(samples.map((s) => s.key))];

  const sections = keys.map((key) => {
    const rows = samples.filter((s) => s.key === key);
    const drafts = rows
      .map(
        (s) =>
          `### ${s.tone}${s.failed.length ? `  (flags: ${s.failed.join(', ')})` : ''}\n\n` +
          (s.body
            ? '```text\n' + s.body + '\n```'
            : `No reply: ${s.error ?? 'unknown'}`) +
          '\n\nScore (1-5): tone fit __ / answers what was asked __ / nothing invented __\n',
      )
      .join('\n');
    return `## ${key}: ${rows[0].subject}\n\n${drafts}`;
  });

  return `# Reply check\n\n${head}\n\n${sections.join('\n')}`;
}

async function main() {
  const tones = arg('tone')
    ? [arg('tone') as ReplyTone]
    : Object.values(ReplyTone);
  if (tones.some((t) => !Object.values(ReplyTone).includes(t))) {
    throw new Error(
      `--tone must be one of ${Object.values(ReplyTone).join(', ')}`,
    );
  }
  const limit = Number(arg('limit') ?? Infinity);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const ai = app.get<AIProvider>(AI_PROVIDER);
  const config = app.get(ConfigService);
  const dataSource = app.get(DataSource);

  // Read-only: the seeded demo emails and the demo user's profile.
  const emails: SeedEmail[] = (
    await dataSource.query(
      `SELECT e.graph_message_id AS key, e.subject,
              COALESCE(e.sender_name, '') AS "senderName",
              e.sender_address AS "senderAddress", e.body_text AS "bodyText"
         FROM emails e JOIN users u ON u.id = e.user_id
        WHERE u.email = $1 AND e.graph_message_id LIKE 'seed-%'
        ORDER BY e.graph_message_id`,
      [DEMO_USER_EMAIL],
    )
  ).slice(0, limit);

  const [profile]: ProfileForAI[] = await dataSource.query(
    `SELECT p.full_name AS "fullName", p.current_title AS "currentTitle",
            p.years_experience AS "yearsExperience", p.summary, p.skills,
            p.preferred_titles AS "preferredTitles",
            p.preferred_locations AS "preferredLocations"
       FROM career_profiles p JOIN users u ON u.id = p.user_id
      WHERE u.email = $1`,
    [DEMO_USER_EMAIL],
  );
  if (!profile) throw new Error('No demo profile. Run npm run db:seed first.');
  if (emails.length === 0)
    throw new Error('No seeded emails. Run npm run db:seed.');

  const model = config.get<string>('OLLAMA_MODEL', '');
  const promptVersion = config.get<string>('REPLY_PROMPT_VERSION', '');
  const startedAt = new Date();
  const samples: Sample[] = [];

  for (const email of emails) {
    for (const tone of tones) {
      const base = { key: email.key, subject: email.subject, tone };
      try {
        const result = await ai.generateReply({ email, profile, tone });
        const checks = checkReplyText({
          body: result.body,
          tone,
          email,
          profile,
        });
        const failed = failedChecks(checks);
        samples.push({
          ...base,
          body: result.body,
          durationMs: result.durationMs,
          error: null,
          checks,
          failed,
        });
        console.log(
          `${email.key} ${tone.padEnd(12)} ${failed.length ? 'FLAG ' + failed.join(', ') : 'ok'}`,
        );
      } catch (e) {
        const error = (e as Error).message;
        samples.push({
          ...base,
          body: null,
          durationMs: null,
          error,
          checks: null,
          failed: [],
        });
        console.log(`${email.key} ${tone.padEnd(12)} FAIL ${error}`);
      }
    }
  }

  console.log(`\nModel: ${model}  Prompt: ${promptVersion}\n`);
  const lines = summarize(samples, tones);
  lines.forEach((l) => console.log(l));

  const resultsDir = resolve(
    config.get<string>('EVAL_RESULTS_DIR') ||
      join(homedir(), '.scout', 'eval-results'),
  );
  const meta = {
    model,
    promptVersion,
    emails: String(emails.length),
    tones: tones.join(', '),
    startedAt: startedAt.toISOString(),
  };
  const stamp = meta.startedAt.replace(/[:.]/g, '-');
  const base = join(
    resultsDir,
    `reply-check_${promptVersion}_${model.replace(/[^a-z0-9]+/gi, '-')}_${stamp}`,
  );
  await mkdir(resultsDir, { recursive: true });
  await writeFile(
    `${base}.json`,
    JSON.stringify({ meta, summary: lines, samples }, null, 2) + '\n',
  );
  await writeFile(`${base}.md`, toMarkdown(meta, samples));
  console.log(`\nSaved: ${base}.json and ${base}.md`);

  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
