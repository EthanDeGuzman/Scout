// Elements that can run code, load other pages or change where links go.
const REMOVE =
  "script, iframe, frame, frameset, object, embed, applet, base, meta, link, form, noscript";

// Our defaults. The sender's own <style> comes after and wins where it sets something.
const BASE_CSS =
  "body{margin:0;padding:16px;background:#fff;color:#1a1a1a;font:14px/1.5 system-ui,sans-serif;overflow-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}a{color:#1a56c4}";

export interface EmailDocument {
  srcdoc: string;
  hasRemoteImages: boolean;
}

// Turns the email's HTML into a page for a sandboxed <iframe>. Three layers keep it safe:
// 1. DOMParser reads the HTML without running it, and we remove risky elements and attributes.
// 2. A Content-Security-Policy blocks scripts, remote styles and (until you allow them) remote images.
// 3. The iframe's sandbox attribute blocks scripts again (see EmailBody).
export function buildEmailDocument(
  html: string,
  allowImages: boolean,
): EmailDocument {
  const doc = new DOMParser().parseFromString(html, "text/html");

  doc.querySelectorAll(REMOVE).forEach((el) => el.remove());
  for (const el of doc.querySelectorAll("*")) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
      } else if (
        ["href", "src", "action", "xlink:href"].includes(name) &&
        value.startsWith("javascript:")
      ) {
        el.removeAttribute(attr.name);
      }
    }
    if (el.tagName === "A") el.setAttribute("rel", "noopener noreferrer");
  }

  const hasRemoteImages =
    doc.querySelector('img[src^="http" i], [background^="http" i]') !== null ||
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
