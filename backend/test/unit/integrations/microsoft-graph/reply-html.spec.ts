import {
  hasReplyBlock,
  replyBlock,
  withReply,
} from '../../../../src/integrations/microsoft-graph/reply-html';

const quoted =
  '<html><head></head><body><div id="divRplyFwdMsg"><b>From:</b> Sarah</div><div>Original text</div></body></html>';

describe('replyBlock', () => {
  it('escapes HTML so email text can never inject markup', () => {
    const html = replyBlock('<script>alert("x")</script> & more');

    expect(html).not.toContain('<script>');
    expect(html).toContain(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more',
    );
  });

  it('turns every kind of newline into <br> without escaping the tag', () => {
    expect(replyBlock('Hi\nthere\r\nbye')).toBe(
      '<div id="scout-reply">Hi<br>there<br>bye</div>',
    );
  });
});

describe('hasReplyBlock', () => {
  it('finds our block, even when Outlook adds attributes', () => {
    expect(hasReplyBlock(replyBlock('Hi'))).toBe(true);
    expect(
      hasReplyBlock(
        '<div style="color:red" id="scout-reply" dir="ltr">Hi</div>',
      ),
    ).toBe(true);
  });

  it('is false for a draft without our block', () => {
    expect(hasReplyBlock(quoted)).toBe(false);
  });
});

describe('a block edited in Outlook (one <div> per line)', () => {
  const edited =
    '<html><body><div id="scout-reply"><div>line1</div><div>line2</div></div><div id="divRplyFwdMsg">Original</div></body></html>';

  it('is still found', () => {
    expect(hasReplyBlock(edited)).toBe(true);
  });

  it('is replaced as a whole, leaving none of the old lines', () => {
    const html = withReply(edited, 'New');

    expect(html).toBe(
      '<html><body><div id="scout-reply">New</div><div id="divRplyFwdMsg">Original</div></body></html>',
    );
  });

  it('is treated as missing when its closing tag is gone', () => {
    expect(hasReplyBlock('<div id="scout-reply"><div>line1</div>')).toBe(false);
  });
});

describe('withReply', () => {
  it('puts the reply at the top of the body, above the quoted original', () => {
    const html = withReply(quoted, 'Thanks!');

    expect(html).toContain(
      '<body><div id="scout-reply">Thanks!</div><div id="divRplyFwdMsg">',
    );
    expect(html).toContain('Original text');
  });

  it('replaces the earlier block instead of stacking a second one', () => {
    const once = withReply(quoted, 'First');
    const twice = withReply(once, 'Second');

    expect(twice.match(/id="scout-reply"/g)).toHaveLength(1);
    expect(twice).toContain('Second');
    expect(twice).not.toContain('First');
    expect(twice).toContain('Original text');
  });

  it('works on a fragment with no <body> tag', () => {
    expect(withReply('<div>Quote</div>', 'Hi')).toBe(
      '<div id="scout-reply">Hi</div><div>Quote</div>',
    );
  });

  it('works on an empty draft', () => {
    expect(withReply('', 'Hi')).toBe('<div id="scout-reply">Hi</div>');
  });

  it('keeps "$" sequences in the reply as they are', () => {
    expect(withReply(quoted, 'Salary $& $1 $$')).toContain(
      'Salary $&amp; $1 $$',
    );
  });
});
