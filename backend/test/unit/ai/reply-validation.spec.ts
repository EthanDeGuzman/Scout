import {
  MAX_REPLY_CHARS,
  validateReply,
} from '../../../src/ai/reply-validation';

describe('validateReply', () => {
  it('accepts a normal reply and returns it trimmed', () => {
    const result = validateReply('  Hi Sam,\n\nThanks!\n\nBest,\nAlex  \n');

    expect(result).toEqual({
      ok: true,
      body: 'Hi Sam,\n\nThanks!\n\nBest,\nAlex',
    });
  });

  it.each(['', '   ', '\n\n'])('rejects an empty reply %j', (raw) => {
    expect(validateReply(raw)).toEqual({ ok: false, problem: 'EMPTY' });
  });

  it('accepts a reply of exactly the maximum length', () => {
    const result = validateReply('a'.repeat(MAX_REPLY_CHARS));

    expect(result.ok).toBe(true);
  });

  it('rejects a reply one character over the maximum', () => {
    const result = validateReply('a'.repeat(MAX_REPLY_CHARS + 1));

    expect(result).toEqual({ ok: false, problem: 'TOO_LONG' });
  });

  it('measures the length after trimming', () => {
    const result = validateReply(`  ${'a'.repeat(MAX_REPLY_CHARS)}  `);

    expect(result.ok).toBe(true);
  });

  it.each([
    'Best regards,\n[Your Name]',
    'I am excited about [Company].',
    'Dear {{recruiter}},\n\nThanks.',
    'Hi <Your Name>,\n\nThanks.',
    'Hi <insert recruiter name>,\n\nThanks.',
    'Hi [Recruiter Name],\n\nThanks.',
    'Dear [Hiring Manager],\n\nThanks.',
  ])('rejects an unfilled placeholder in %j', (raw) => {
    expect(validateReply(raw)).toEqual({ ok: false, problem: 'PLACEHOLDER' });
  });

  it.each([
    'I can talk at 3 < 4pm or 5 > 4pm.',
    'See you at the office (Dublin).',
    'Thanks, I will send my CV by Friday.',
    'Thanks for the "[External] Interview" invitation.',
    'I will write to <recruiter@acme.io> today.',
    'You can reach me at <name@example.com>.',
  ])('does not flag ordinary text in %j', (raw) => {
    expect(validateReply(raw).ok).toBe(true);
  });
});
