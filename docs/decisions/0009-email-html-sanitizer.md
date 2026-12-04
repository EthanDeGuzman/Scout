# 0009: Email HTML sanitiser

**Status:** accepted, 2026-12-03.

## Context

Scout shows the original HTML of an email, which is untrusted input. The first version cleaned it with a hand-written DOM walker that removed a list of elements, `on*` attributes and links starting with `javascript:`. That check compared the attribute text, so `java&#9;script:` (a tab inside the scheme, which browsers ignore) got through.

## Decision

Clean the HTML with DOMPurify, then keep two more layers around it:

1. **DOMPurify** with `WHOLE_DOCUMENT` (so the sender's `<style>` survives). Links and images may only use the schemes `http`, `https`, `mailto` or `cid`; values that are not URLs (sizes, colours, alignment) pass. DOMPurify still allows `data:` images, but not `data:` links. `form`, `iframe`, `frame`, `frameset`, `object`, `embed`, `base`, `meta`, `link` and `noscript` are forbidden. A hook adds `rel="noopener noreferrer"` to every link.
2. **A Content-Security-Policy** in the document: `default-src 'none'`, inline styles, `data:` fonts, and images from `data:` and `cid:`, plus `https:` only while images are allowed.
3. **The iframe sandbox**: no `allow-scripts`, so nothing inside can run code even if the first two layers failed.

`allow-same-origin` stays on the sandbox for one reason: the page reads the iframe's height to size it. Without scripts in the frame, it gives the email no extra power.

Remote images load by default, and a Hide images button turns them off.

## Alternatives

- **Keep the hand-written sanitiser and fix the bypass:** it would fix this one case. The next one would be found by someone else. A library with a maintained, tested rule set and a security track record is the safer choice.
- **Block remote images by default:** better for privacy, because a tracking pixel tells the sender you opened the email. It also makes most newsletters and recruiter emails look broken, and I judged that worse for a personal tool on my own mailbox. The Hide button is the escape hatch.
- **Drop `allow-same-origin` and use a fixed height or a scrolling frame:** safest, but emails would scroll inside a box.
- **Render without an iframe:** the email's CSS would leak into the app and the app's into the email.

## Consequences

- Remote images tell the sender when and from which IP address the email was opened. Hiding images stops that.
- `tel:` links and any other scheme are removed. Relative and `#anchor` links stay. They are harmless here, because the sandbox, the policy and `target="_blank"` still apply.
- DOMPurify tests the allowed-scheme pattern against almost every attribute value, not just `href` and `src`. The pattern therefore also lets non-URL values through (`width="600"`, `bgcolor`, `align`), which table-based email layouts need. A pattern that only listed the schemes stripped those attributes and broke layouts.
- DOMPurify is a runtime dependency, and its version should follow security releases.
- `hasRemoteImages` also looks at `srcset`, so the Hide button appears for responsive images.
