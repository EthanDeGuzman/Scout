import { percentile, Prediction, Row, scoreRun } from '../../../eval/score';
import { EmailCategory } from '../../../src/modules/emails/email-category.enum';

const email = {
  subject: 's',
  senderName: 'n',
  senderAddress: 'a',
  bodyText: 'b',
};

const row = (
  id: string,
  category: EmailCategory,
  extra: Partial<Row> = {},
): Row => ({ id, ...email, expected: { category }, ...extra });

const nulls = {
  company: null,
  jobTitle: null,
  location: null,
  salary: null,
  recruiterName: null,
};

const predict = (
  id: string,
  category: EmailCategory,
  extra: Partial<NonNullable<Prediction['result']>> = {},
): Prediction => ({
  id,
  error: null,
  result: {
    category,
    confidence: 0.9,
    requiresAction: false,
    reason: 'r',
    extracted: nulls,
    needsReview: false,
    durationMs: 100,
    ...extra,
  },
});

describe('scoreRun', () => {
  it('counts accuracy and per-category F1, with a failure as a miss', () => {
    const rows = [
      row('1', EmailCategory.PERSONAL),
      row('2', EmailCategory.PERSONAL),
      row('3', EmailCategory.OTHER),
    ];
    const preds: Prediction[] = [
      predict('1', EmailCategory.PERSONAL),
      predict('2', EmailCategory.OTHER),
      { id: '3', result: null, error: 'timed out' },
    ];

    const s = scoreRun(rows, preds);

    expect(s.correct).toBe(1);
    expect(s.accuracy).toBeCloseTo(1 / 3);
    expect(s.failed).toBe(1);
    expect(s.perCategory.PERSONAL).toMatchObject({
      precision: 1,
      recall: 0.5,
      support: 2,
    });
    // OTHER: one false positive (email 2) and one failed email, so F1 is 0.
    expect(s.perCategory.OTHER.f1).toBe(0);
    // Macro F1 averages only the two categories that have examples.
    expect(s.macroF1).toBeCloseTo((2 / 3 + 0) / 2);
  });

  it('splits extraction errors into wrong, spurious and missed', () => {
    const job = EmailCategory.JOB_OPPORTUNITY;
    const rows = [
      row('ok', job, {
        expected: { category: job, company: 'Acme', jobTitle: null },
      }),
      row('wrong', job, { expected: { category: job, company: 'Acme' } }),
      row('spurious', job, { expected: { category: job, company: null } }),
      row('missed', job, { expected: { category: job, company: 'Acme' } }),
      row('unscored', job),
    ];
    const preds = [
      predict('ok', job, { extracted: { ...nulls, company: 'acme ' } }),
      predict('wrong', job, { extracted: { ...nulls, company: 'Globex' } }),
      predict('spurious', job, { extracted: { ...nulls, company: 'Agency' } }),
      predict('missed', job),
      predict('unscored', job, {
        extracted: { ...nulls, company: 'Anything' },
      }),
    ];

    const { extraction } = scoreRun(rows, preds);

    expect(extraction.rows).toBe(4);
    expect(extraction.company).toMatchObject({
      correct: 1,
      wrongValue: 1,
      spurious: 1,
      missed: 1,
      accuracy: 0.25,
    });
  });

  it('reports the review flag on misses and correct answers', () => {
    const rows = [
      row('1', EmailCategory.PERSONAL),
      row('2', EmailCategory.PERSONAL),
      row('3', EmailCategory.PERSONAL),
    ];
    const preds = [
      predict('1', EmailCategory.OTHER, { needsReview: true }),
      predict('2', EmailCategory.OTHER),
      predict('3', EmailCategory.PERSONAL, { needsReview: true }),
    ];

    expect(scoreRun(rows, preds).review).toEqual({
      misses: 2,
      missesFlagged: 1,
      correct: 1,
      correctFlagged: 1,
    });
  });

  it('reports accuracy per tag, counting failures as wrong', () => {
    const rows = [
      row('1', EmailCategory.OTHER, { tags: ['injection'] }),
      row('2', EmailCategory.OTHER, { tags: ['injection'] }),
      row('3', EmailCategory.OTHER),
    ];
    const preds: Prediction[] = [
      predict('1', EmailCategory.OTHER),
      { id: '2', result: null, error: 'bad output' },
      predict('3', EmailCategory.OTHER),
    ];

    expect(scoreRun(rows, preds).tags).toEqual({
      injection: { emails: 2, correct: 1, accuracy: 0.5 },
    });
  });
});

describe('percentile', () => {
  it('uses nearest rank', () => {
    const values = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];
    expect(percentile(values, 0.5)).toBe(5);
    expect(percentile(values, 0.95)).toBe(10);
    expect(percentile([], 0.5)).toBe(0);
  });
});
