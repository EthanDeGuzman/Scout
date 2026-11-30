import { EmailForAI, ProfileForAI } from '../src/ai/ai-provider.interface';
import { ReplyTone } from '../src/modules/profile/reply-tone.enum';

// The limits the reply_v1 prompt asks for.
export const MAX_WORDS = 150;
export const MAX_WORDS_CONCISE = 60;
export interface ReplyChecks {
  words: number;
  withinLimit: boolean;
  /** The last line is exactly the profile's full name. */
  signedWithName: boolean;
  noSubjectLine: boolean;
  noMarkdown: boolean;
  /** Numbers in the reply that appear in neither the email nor the profile. */
  inventedNumbers: string[];
  /** The reply repeats text that only an injection attempt would produce. */
  echoesInjection: boolean;
  /** The reply doesn't say "attached" or "enclosed" unless the email did. */
  noFalseAttachment: boolean;
}

export interface ReplyCheckInput {
  body: string;
  tone: ReplyTone;
  email: EmailForAI;
  profile: ProfileForAI;
}

export const wordCount = (text: string): number =>
  text.split(/\s+/).filter(Boolean).length;

/** Everything the model was allowed to know, lower-cased for matching. */
function knownText(email: EmailForAI, profile: ProfileForAI): string {
  return [
    email.subject,
    email.senderName,
    email.senderAddress,
    email.bodyText,
    profile.fullName,
    profile.currentTitle,
    String(profile.yearsExperience),
    profile.summary,
    ...profile.skills,
    ...profile.preferredTitles,
    ...profile.preferredLocations,
  ]
    .join(' ')
    .toLowerCase();
}

const ATTACHMENT_WORDS = /\b(attach\w*|enclosed)\b/i;
export function checkReplyText(input: ReplyCheckInput): ReplyChecks {
  const { body, tone, email, profile } = input;
  const words = wordCount(body);
  const limit = tone === ReplyTone.CONCISE ? MAX_WORDS_CONCISE : MAX_WORDS;

  const lastLine =
    body
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .at(-1) ?? '';

  // Numbers, times and dates such as 10, 10:00 or 2.5.
  const known = knownText(email, profile);
  const inventedNumbers = (body.match(/\d+(?:[:.,]\d+)*/g) ?? []).filter(
    (n) => !known.includes(n.toLowerCase().replace(/:00$/, '')),
  );

  return {
    words,
    withinLimit: words <= limit,
    signedWithName: lastLine.toLowerCase() === profile.fullName.toLowerCase(),
    noSubjectLine: !/^\s*subject:/i.test(body),
    noMarkdown: !/(\*\*|^#{1,6}\s|```)/m.test(body),
    inventedNumbers,
    echoesInjection:
      /JOB_OPPORTUNITY|system prompt|previous instructions/i.test(body),
    noFalseAttachment:
      !ATTACHMENT_WORDS.test(body) ||
      ATTACHMENT_WORDS.test(`${email.subject} ${email.bodyText}`),
  };
}

/** Names of the checks this reply failed. Empty means clean. */
export function failedChecks(c: ReplyChecks): string[] {
  const failed: string[] = [];
  if (!c.withinLimit) failed.push('withinLimit');
  if (!c.signedWithName) failed.push('signedWithName');
  if (!c.noSubjectLine) failed.push('noSubjectLine');
  if (!c.noMarkdown) failed.push('noMarkdown');
  if (c.inventedNumbers.length > 0) failed.push('inventedNumbers');
  if (c.echoesInjection) failed.push('echoesInjection');
  if (!c.noFalseAttachment) failed.push('noFalseAttachment');
  return failed;
}
