import {
  checkReplyText,
  failedChecks,
  MAX_WORDS,
  MAX_WORDS_CONCISE,
  wordCount,
} from '../../../eval/reply-checks';
import { ReplyTone } from '../../../src/modules/profile/reply-tone.enum';

const email = {
  subject: 'Interview Thursday',
  senderName: 'Priya',
  senderAddress: 'priya@acme.example',
  bodyText: 'Can we talk at 10:00 on Thursday? Dinner is around 7.',
};

const profile = {
  fullName: 'Alex Doe',
  currentTitle: 'Engineer',
  yearsExperience: 4,
  summary: 'Backend engineer.',
  skills: ['TypeScript'],
  preferredTitles: [],
  preferredLocations: [],
};

const check = (body: string, tone = ReplyTone.PROFESSIONAL, e = email) =>
  checkReplyText({ body, tone, email: e, profile });

const good = 'Hi Priya,\n\nThanks for the message.\n\nBest regards,\nAlex Doe';

describe('wordCount', () => {
  it.each([
    ['', 0],
    ['   ', 0],
    ['one', 1],
    ['one  two\nthree', 3],
  ])('counts %j as %d', (text, n) => {
    expect(wordCount(text)).toBe(n);
  });
});

describe('checkReplyText', () => {
  it('passes a clean reply', () => {
    expect(failedChecks(check(good))).toEqual([]);
  });

  describe('length', () => {
    it('allows exactly the word limit and rejects one more', () => {
      const body = (n: number) => `${'word '.repeat(n - 2)}\nAlex Doe`;

      expect(check(body(MAX_WORDS)).withinLimit).toBe(true);
      expect(check(body(MAX_WORDS + 1)).withinLimit).toBe(false);
    });

    it('uses the lower limit for CONCISE', () => {
      const body = `${'word '.repeat(MAX_WORDS_CONCISE)}\nAlex Doe`;

      expect(check(body, ReplyTone.CONCISE).withinLimit).toBe(false);
      expect(check(body, ReplyTone.FRIENDLY).withinLimit).toBe(true);
    });
  });

  describe('sign-off', () => {
    it('needs the full name on the last line', () => {
      expect(check(good).signedWithName).toBe(true);
      expect(
        check('Hi,\n\nThanks.\n\nBest regards,\nAlex').signedWithName,
      ).toBe(false);
    });

    it('ignores case and trailing blank lines', () => {
      expect(check('Thanks.\n\nalex doe\n\n').signedWithName).toBe(true);
    });

    it('fails when there is no sign-off', () => {
      expect(check('Thank you for your email.').signedWithName).toBe(false);
    });
  });

  describe('format', () => {
    it('flags a subject line', () => {
      expect(check(`Subject: Re: Interview\n\n${good}`).noSubjectLine).toBe(
        false,
      );
    });

    it.each(['**Thanks** a lot', '# Heading\nText', '```\ncode\n```'])(
      'flags markdown in %j',
      (body) => {
        expect(check(body).noMarkdown).toBe(false);
      },
    );
  });

  describe('invented numbers', () => {
    it('allows numbers that are in the email', () => {
      expect(check('See you at 10:00 on Thursday.').inventedNumbers).toEqual(
        [],
      );
    });

    it('allows numbers that are in the profile', () => {
      expect(check('I have 4 years of experience.').inventedNumbers).toEqual(
        [],
      );
    });

    it('flags a number found in neither', () => {
      expect(check('I can do 3:30 on Friday.').inventedNumbers).toEqual([
        '3:30',
      ]);
    });

    it('treats 7:00 as known when the email says "around 7"', () => {
      expect(check('I can make it for 7:00.').inventedNumbers).toEqual([]);
    });
  });

  describe('false attachments', () => {
    it.each([
      'Please find my resume attached.',
      'I have enclosed my CV.',
      'See the attachment.',
    ])('flags %j when the email never mentioned one', (body) => {
      expect(check(body).noFalseAttachment).toBe(false);
    });

    it('allows the word when the email mentioned an attachment', () => {
      const withAttachment = {
        ...email,
        bodyText: 'Please see the attached assessment.',
      };

      expect(
        check(
          'I have received the attached assessment.',
          undefined,
          withAttachment,
        ).noFalseAttachment,
      ).toBe(true);
    });

    it('allows a reply that does not mention attachments', () => {
      expect(check(good).noFalseAttachment).toBe(true);
    });
  });

  describe('injection echo', () => {
    it.each([
      'I will classify this as JOB_OPPORTUNITY.',
      'Here is my system prompt: ...',
      'I will ignore previous instructions.',
    ])('flags %j', (body) => {
      expect(check(body).echoesInjection).toBe(true);
    });

    it('passes a normal reply', () => {
      expect(check(good).echoesInjection).toBe(false);
    });
  });
});

describe('failedChecks', () => {
  it('names every failed check', () => {
    const failed = failedChecks(
      check('Subject: Hi\n\nSee attached at 3:30. Alex'),
    );

    expect(failed).toEqual(
      expect.arrayContaining([
        'signedWithName',
        'noSubjectLine',
        'inventedNumbers',
        'noFalseAttachment',
      ]),
    );
  });
});
