export type Segment =
  { type: "text"; text: string } | { type: "link"; label: string; url: string };

// "[Label] <https://...>" or a bare "<https://...>". Only http and https count.
const LINK = /(?:\[([^\]\n]{1,100})\][ \t]*)?<(https?:\/\/[^\s<>]+)>/g;

// Image alt text that became a link, like "Microsoft logo". It says nothing.
const DECORATIVE = /\b(logo|banner|icon)\s*$/i;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function pushLink(segments: Segment[], label: string, url: string) {
  // The same link twice in a row (with only spaces between) is shown once.
  const last = segments.at(-1);
  const gapOnly = last?.type === "text" && last.text.trim() === "";
  const previous = gapOnly ? segments.at(-2) : last;
  if (previous?.type === "link" && previous.url === url) return;
  segments.push({ type: "link", label, url });
}

// Splits one block of text into runs of text and links.
export function parseEmailText(body: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of body.matchAll(LINK)) {
    const start = match.index ?? 0;
    if (start > last) {
      segments.push({ type: "text", text: body.slice(last, start) });
    }
    const url = match[2];
    const label = match[1] ?? hostOf(url);
    if (!DECORATIVE.test(label)) pushLink(segments, label, url);
    last = start + match[0].length;
  }
  if (last < body.length) {
    segments.push({ type: "text", text: body.slice(last) });
  }
  return segments;
}

// Paragraphs are separated by a blank line. Blocks with nothing left are dropped.
export function parseEmailBlocks(body: string): Segment[][] {
  return body
    .split(/\n{2,}/)
    .map(parseEmailText)
    .filter((block) =>
      block.some((s) => s.type === "link" || s.text.trim() !== ""),
    );
}
