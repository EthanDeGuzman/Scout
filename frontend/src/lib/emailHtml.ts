import DOMPurify from "dompurify";

// Elements that can run code, load other pages or change where links go.
// DOMPurify already drops most of these. This list also covers the ones it allows by default.
const FORBID_TAGS = [
  "form",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "base",
  "meta",
  "link",
  "noscript",
];

// DOMPurify tests this against nearly every attribute value, not only href and src.
// The first branch allows the schemes we want. The other two let values that are not
// URLs through (width="600", align="center", bgcolor="#fff"), which email layouts need.
// A value with any other scheme (javascript:, data:, tel:) matches none of them and is removed.
// DOMPurify still lets <img> use data: images.
const ALLOWED_URI_REGEXP =
  /^(?:(?:https?|mailto|cid):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i;

// Links open in a new tab, and the page they open must not get a handle on ours.
// Checking href, not the tag, also covers <area> and SVG links (<a xlink:href>).
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.hasAttribute("href") || node.hasAttribute("xlink:href")) {
    node.setAttribute("rel", "noopener noreferrer");
  }
});

// Our defaults. The sender's own <style> comes after and wins where it sets something.
const BASE_CSS =
  "body{margin:0;padding:16px;background:#fff;color:#1a1a1a;font:14px/1.5 system-ui,sans-serif;overflow-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}a{color:#1a56c4}";

export interface EmailDocument {
  srcdoc: string;
  hasRemoteImages: boolean;
}

// Turns the email's HTML into a page for a sandboxed <iframe>. Three layers keep it safe:
// 1. DOMPurify cleans the HTML: no scripts, event handlers, risky elements or unsafe link targets.
// 2. A Content-Security-Policy blocks scripts, remote styles and (until you allow them) remote images.
// 3. The iframe's sandbox attribute blocks scripts again (see EmailBody).
export function buildEmailDocument(
  html: string,
  allowImages: boolean,
): EmailDocument {
  // WHOLE_DOCUMENT keeps the sender's <head>, so their <style> survives.
  const clean = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    ALLOWED_URI_REGEXP,
    FORBID_TAGS,
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");

  const hasRemoteImages =
    doc.querySelector(
      '[src^="http" i], [background^="http" i], image[href^="http" i], image[*|href^="http" i]',
    ) !== null ||
    [...doc.querySelectorAll("[srcset]")].some((el) =>
      /https?:/i.test(el.getAttribute("srcset") ?? ""),
    ) ||
    /url\(\s*["']?https?:/i.test(doc.documentElement.innerHTML);

  const csp = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    "font-src data:",
    `img-src data: cid:${allowImages ? " https:" : ""}`,
  ].join("; ");

  const srcdoc =
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${csp}">` +
    `<meta name="referrer" content="no-referrer"><base target="_blank">` +
    `<style>${BASE_CSS}</style>${doc.head.innerHTML}</head>` +
    `<body>${doc.body.innerHTML}</body></html>`;

  return { srcdoc, hasRemoteImages };
}
