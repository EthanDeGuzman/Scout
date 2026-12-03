import { describe, expect, it } from "vitest";
import { buildEmailDocument } from "@/lib/emailHtml";

const build = (html: string, allowImages = true) =>
  buildEmailDocument(html, allowImages);

describe("buildEmailDocument", () => {
  it("removes scripts, iframes and forms", () => {
    const { srcdoc } = build(
      '<p>Hi</p><script>alert(1)</script><iframe src="https://x.example"></iframe><form action="/x"></form>',
    );
    expect(srcdoc).toContain("Hi");
    expect(srcdoc).not.toMatch(/<script|<iframe|<form/i);
  });

  it("strips on* handlers and javascript: links", () => {
    const { srcdoc } = build(
      '<img src="https://x.example/a.png" onerror="alert(1)"><a href="javascript:alert(1)">x</a>',
    );
    expect(srcdoc).not.toMatch(/onerror|javascript:/i);
  });

  it("makes links safe to open in a new tab", () => {
    const { srcdoc } = build('<a href="https://x.example">go</a>');
    expect(srcdoc).toContain('rel="noopener noreferrer"');
  });

  it("reports remote images", () => {
    expect(build('<img src="https://x.example/a.png">').hasRemoteImages).toBe(
      true,
    );
    expect(build("<p>No images</p>").hasRemoteImages).toBe(false);
  });

  it("only lets https images through when images are allowed", () => {
    const html = '<img src="https://x.example/a.png">';
    expect(build(html, false).srcdoc).not.toMatch(/img-src[^;"]*https:/);
    expect(build(html, true).srcdoc).toMatch(/img-src[^;"]*https:/);
  });

  it("blocks scripts with a content policy", () => {
    expect(build("<p>x</p>").srcdoc).toContain("default-src 'none'");
  });
});
