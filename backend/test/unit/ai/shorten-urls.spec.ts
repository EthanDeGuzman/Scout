import { shortenUrls } from '../../../src/ai/shorten-urls';

const long = (host = 'click.example.com') =>
  `https://${host}/ls/click?upn=${'a1B2'.repeat(100)}`;

describe('shortenUrls', () => {
  it('cuts a long tracking link down to its site', () => {
    expect(shortenUrls(`See <${long()}> now`)).toBe(
      'See <https://click.example.com/…> now',
    );
  });

  it('keeps the domain, because it often matters', () => {
    expect(shortenUrls(long('jobs.bank.example'))).toBe(
      'https://jobs.bank.example/…',
    );
  });

  it('keeps short links whole', () => {
    const text = 'Apply at https://acme.example/careers/backend-123 today';

    expect(shortenUrls(text)).toBe(text);
  });

  it('keeps a link of exactly 80 characters and cuts one of 81', () => {
    const base = 'https://a.example/';
    const at80 = base + 'x'.repeat(80 - base.length);

    expect(shortenUrls(at80)).toBe(at80);
    expect(shortenUrls(at80 + 'x')).toBe('https://a.example/…');
  });

  it('handles several links, long and short, in one text', () => {
    const text = `a ${long('one.example')} b https://two.example/x c ${long('three.example')}`;

    expect(shortenUrls(text)).toBe(
      'a https://one.example/… b https://two.example/x c https://three.example/…',
    );
  });

  it('stops a link at brackets, quotes and whitespace', () => {
    const url = long();

    expect(shortenUrls(`(${url}) "${url}" [${url}]`)).toBe(
      '(https://click.example.com/…) "https://click.example.com/…" [https://click.example.com/…]',
    );
  });

  it('leaves a long link with no path alone', () => {
    const url = `https://${'a'.repeat(100)}.example`;

    expect(shortenUrls(url)).toBe(url);
  });

  it('leaves text without links unchanged', () => {
    expect(shortenUrls('Hello,\n\nplain text. mailto:a@b.c')).toBe(
      'Hello,\n\nplain text. mailto:a@b.c',
    );
  });

  it('shrinks a link-heavy marketing body a lot', () => {
    const body = `Sale!\n${`[x] <${long()}>\n`.repeat(20)}`;

    expect(shortenUrls(body).length).toBeLessThan(body.length / 5);
  });
});
