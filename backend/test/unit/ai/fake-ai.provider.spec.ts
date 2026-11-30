import { FakeAIProvider } from '../../../src/ai/fake-ai.provider';
import { validateReply } from '../../../src/ai/reply-validation';
import { EmailCategory } from '../../../src/modules/emails/email-category.enum';
import { ReplyTone } from '../../../src/modules/profile/reply-tone.enum';

const email = (subject: string, bodyText = '') => ({
  subject,
  senderName: 'Someone',
  senderAddress: 'someone@example.com',
  bodyText,
});

describe('FakeAIProvider', () => {
  const provider = new FakeAIProvider();

  it.each([
    ['Interview invitation', EmailCategory.INTERVIEW],
    ['Weekly digest, unsubscribe anytime', EmailCategory.NEWSLETTER],
    ['A new role for you', EmailCategory.JOB_OPPORTUNITY],
    ['Lunch on Friday?', EmailCategory.OTHER],
  ])('classifies "%s" as %s', async (subject, expected) => {
    const result = await provider.classifyEmail(email(subject));

    expect(result.category).toBe(expected);
  });

  it('marks its results as fake', async () => {
    const result = await provider.classifyEmail(email('Hi'));

    expect(result.modelName).toBe('fake');
    expect(result.promptVersion).toBe('fake_v1');
  });

  describe('generateReply', () => {
    const input = (tone = ReplyTone.FRIENDLY) => ({
      email: email('Interview invitation'),
      profile: {
        fullName: 'Alex Doe',
        currentTitle: 'Engineer',
        yearsExperience: 4,
        summary: 'Backend engineer.',
        skills: ['TypeScript'],
        preferredTitles: [],
        preferredLocations: [],
      },
      tone,
    });

    it('greets the sender, mentions the tone and signs with the profile name', async () => {
      const result = await provider.generateReply(input(ReplyTone.CONCISE));

      expect(result.body).toContain('Hi Someone,');
      expect(result.body).toContain('concise');
      expect(result.body.endsWith('Alex Doe')).toBe(true);
    });

    it('produces a reply that passes validation', async () => {
      const result = await provider.generateReply(input());

      expect(validateReply(result.body).ok).toBe(true);
    });

    it('marks its results as fake', async () => {
      const result = await provider.generateReply(input());

      expect(result.modelName).toBe('fake');
      expect(result.promptVersion).toBe('fake_reply_v1');
    });
  });
});
