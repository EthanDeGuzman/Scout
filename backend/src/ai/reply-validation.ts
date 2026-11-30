export const MAX_REPLY_CHARS = 3000;

// Text that looks like a template slot the model forgot to fill in.
const PLACEHOLDER_PATTERNS: RegExp[] = [
  /\[[^\]\n]{1,80}\]/, // [Your Name], [Company]
  /\{\{[^}\n]{1,80}\}\}/, // {{name}}
  /<\s*(your|insert|company|name|recruiter)\b[^>\n]{0,80}>/i, // <Your Name>
];

export type ReplyProblem = 'EMPTY' | 'TOO_LONG' | 'PLACEHOLDER';

export type ReplyCheck =
  { ok: true; body: string } | { ok: false; problem: ReplyProblem };

/**
 * Checks a model reply: not empty, within the length limit and free of
 * unfilled placeholders. Returns the trimmed body when it passes.
 * The problem is a short code, so it is safe to log (it holds no email text).
 */
export function validateReply(raw: string): ReplyCheck {
  const body = raw.trim();
  if (body.length === 0) return { ok: false, problem: 'EMPTY' };
  if (body.length > MAX_REPLY_CHARS) return { ok: false, problem: 'TOO_LONG' };
  if (PLACEHOLDER_PATTERNS.some((p) => p.test(body))) {
    return { ok: false, problem: 'PLACEHOLDER' };
  }
  return { ok: true, body };
}
