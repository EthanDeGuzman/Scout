import { cleanBodyText } from '../../../../src/integrations/microsoft-graph/clean-body';

/** The kind of padding marketing emails put in the preview line. */
const PADDING = '\u200C \u200B\u00AD\u034F\uFEFF \u2060\u3164\u200C '.repeat(
  40,
);

describe('cleanBodyText', () => {
  describe('invisible padding', () => {
    it('removes zero-width and filler characters', () => {
      expect(cleanBodyText('He\u200Bll\u200Co\u00AD wor\uFEFFld')).toBe(
        'Hello world',
      );
    });

    it.each([
      ['soft hyphen', '\u00AD'],
      ['combining grapheme joiner', '\u034F'],
      ['hangul fillers', '\u115F\u1160\u3164\uFFA0'],
      ['khmer inviting vowels', '\u17B4\u17B5'],
      ['mongolian selectors', '\u180B\u180C\u180D\u180E'],
      ['zero-width space and non-joiner', '\u200B\u200C'],
      ['word joiner and invisible operators', '\u2060\u2061\u2062\u2063\u2064'],
      ['byte order mark', '\uFEFF'],
    ])('removes %s', (_name, characters) => {
      expect(cleanBodyText(`a${characters}b`)).toBe('ab');
    });

    it('turns a padded preview line into the text it hides', () => {
      expect(
        cleanBodyText(`Rates are changing on Jan 5${PADDING}\n\nHello`),
      ).toBe('Rates are changing on Jan 5\n\nHello');
    });

    it('leaves nothing from a body of only padding', () => {
      expect(cleanBodyText(PADDING)).toBe('');
    });
  });

  describe('what it keeps', () => {
    it('keeps emoji joined with a zero-width joiner', () => {
      const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';

      expect(cleanBodyText(`Hi ${family}`)).toBe(`Hi ${family}`);
    });

    it('keeps emoji variation selectors', () => {
      expect(cleanBodyText('I ❤\uFE0F you')).toBe('I ❤\uFE0F you');
    });

    it('keeps left-to-right and right-to-left marks', () => {
      expect(cleanBodyText('a\u200Eb\u200Fc')).toBe('a\u200Eb\u200Fc');
    });

    it('keeps accents, other scripts and ordinary punctuation', () => {
      const text =
        'Café, naïve: 日本語 — «quotes» & <https://example.com/a?b=1>';

      expect(cleanBodyText(text)).toBe(text);
    });

    it('keeps a long URL in full, because the stored text is for you to read', () => {
      const url = `https://c.example/${'a'.repeat(300)}`;

      expect(cleanBodyText(`See <${url}> now`)).toBe(`See <${url}> now`);
    });

    it('keeps single line breaks and one blank line between paragraphs', () => {
      expect(cleanBodyText('one\ntwo\n\nthree')).toBe('one\ntwo\n\nthree');
    });
  });

  describe('whitespace', () => {
    it('turns Windows and old Mac line endings into \\n', () => {
      expect(cleanBodyText('a\r\nb\rc')).toBe('a\nb\nc');
    });

    it('collapses runs of spaces, tabs and non-breaking spaces to one space', () => {
      expect(cleanBodyText('a   b\t\tc\u00A0\u00A0d')).toBe('a b c d');
    });

    it('removes spaces at the start and end of lines', () => {
      expect(cleanBodyText('a  \n  b \n c')).toBe('a\nb\nc');
    });

    it('allows at most one blank line in a row', () => {
      expect(cleanBodyText('a\n\n\n\n\nb')).toBe('a\n\nb');
      expect(cleanBodyText('a\n \n \n \nb')).toBe('a\n\nb');
    });

    it('trims the whole text', () => {
      expect(cleanBodyText('\n\n  hello  \n\n')).toBe('hello');
    });

    it('returns an empty string for an empty or blank body', () => {
      expect(cleanBodyText('')).toBe('');
      expect(cleanBodyText(' \n\t  \n')).toBe('');
    });
  });

  it('is idempotent: cleaning twice changes nothing more', () => {
    const once = cleanBodyText(`Hello${PADDING}\r\n\r\n\r\n\r\nWorld  x`);

    expect(cleanBodyText(once)).toBe(once);
  });

  it('shrinks a padded marketing body a lot', () => {
    const body = `Rates change${PADDING}\r\n\r\n[Google Play] <https://c.example/x>\r\n\r\n\r\n\r\nPlease use this email.`;

    expect(cleanBodyText(body).length).toBeLessThan(body.length / 5);
  });
});
