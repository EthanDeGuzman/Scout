const MARKER_ID = 'scout-reply';

/** Opening tag of our block. Matches even if Outlook adds attributes. */
const OPEN_PATTERN = new RegExp(`<div\\b[^>]*\\bid="${MARKER_ID}"[^>]*>`, 'i');
const DIV_TAG = /<(\/?)div\b[^>]*>/gi;

/**
 * Where our block starts and ends. Outlook's editor wraps each line the user
 * types in its own <div>, so the first </div> is not the end of the block:
 * count nested <div>s until the one we opened is closed.
 */
function findBlock(html: string): { start: number; end: number } | null {
  const open = OPEN_PATTERN.exec(html);
  if (!open) return null;

  const tags = new RegExp(DIV_TAG);
  tags.lastIndex = open.index + open[0].length;
  let depth = 1;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[1] === '/' ? -1 : 1;
    if (depth === 0) return { start: open.index, end: tags.lastIndex };
  }
  return null; // never closed: the markup was damaged
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Plain text to our HTML block. Escaping first means email text can never inject markup. */
export function replyBlock(text: string): string {
  const html = escapeHtml(text).replace(/\r?\n/g, '<br>');
  return `<div id="${MARKER_ID}">${html}</div>`;
}

export function hasReplyBlock(html: string): boolean {
  return findBlock(html) !== null;
}

/**
 * Puts the reply at the top of the draft, above the quoted original.
 * Any earlier Scout block is removed first, so saving twice never stacks two.
 */
export function withReply(draftHtml: string, text: string): string {
  const block = replyBlock(text);
  const found = findBlock(draftHtml);
  const rest = found
    ? draftHtml.slice(0, found.start) + draftHtml.slice(found.end)
    : draftHtml;
  const body = /<body\b[^>]*>/i.exec(rest);
  if (!body) return block + rest;
  const at = body.index + body[0].length;
  return rest.slice(0, at) + block + rest.slice(at);
}
