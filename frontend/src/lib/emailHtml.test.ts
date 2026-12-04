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

  it("removes javascript: links hidden with entities", () => {
    const { srcdoc } = build(
      '<a href="java&#9;script:alert(1)">a</a><a href="&#106;avascript:alert(1)">b</a>',
    );
    expect(srcdoc).not.toMatch(/script:/i);
  });

  it("removes data: links", () => {
    const { srcdoc } = build(
      '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>',
    );
    expect(srcdoc).not.toMatch(/data:text/i);
  });

  it("keeps mailto links and the sender's <style>", () => {
    const { srcdoc } = build(
      '<html><head><style>.promo{color:red}</style></head><body><a href="mailto:a@x.example">mail</a><p class="promo">hi</p></body></html>',
    );
    expect(srcdoc).toContain("mailto:a@x.example");
    expect(srcdoc).toContain(".promo{color:red}");
  });

  it("keeps inline data: images", () => {
    const { srcdoc } = build('<img src="data:image/png;base64,iVBORw0KGgo=">');
    expect(srcdoc).toContain("data:image/png");
  });

  it("counts srcset as a remote image", () => {
    expect(
      build('<img srcset="https://x.example/a.png 2x">').hasRemoteImages,
    ).toBe(true);
  });

  it("keeps the layout attributes email tables rely on", () => {
    const { srcdoc } = build(
      '<table width="600" align="center" bgcolor="#ffffff" cellpadding="0" border="0"><tr><td valign="top" colspan="2" dir="ltr"><font color="red" face="Arial">Hi</font><img src="https://x.example/a.png" width="100" height="50"></td></tr></table>',
    );
    for (const attr of [
      'width="600"',
      'align="center"',
      'bgcolor="#ffffff"',
      'cellpadding="0"',
      'border="0"',
      'valign="top"',
      'colspan="2"',
      'dir="ltr"',
      'color="red"',
      'face="Arial"',
      'height="50"',
    ]) {
      expect(srcdoc).toContain(attr);
    }
  });

  it("still removes other schemes and keeps https and relative links", () => {
    const { srcdoc } = build(
      '<a href="tel:+353123">t</a><a href="vbscript:x">v</a><a href=" javascript:alert(1)">j</a><a href="https://x.example">h</a><a href="#top">anchor</a>',
    );
    expect(srcdoc).not.toMatch(/tel:|vbscript:|javascript:/i);
    expect(srcdoc).toContain('href="https://x.example"');
    expect(srcdoc).toContain('href="#top"');
  });

  it("counts an SVG image as a remote image", () => {
    expect(
      build('<svg><image href="https://x.example/a.png"></image></svg>')
        .hasRemoteImages,
    ).toBe(true);
  });

  it("makes SVG and image-map links safe to open in a new tab", () => {
    const { srcdoc } = build(
      '<svg><a href="https://e.example"><text>x</text></a></svg><map><area href="https://e.example"></map>',
    );
    expect(srcdoc.match(/rel="noopener noreferrer"/g)).toHaveLength(2);
  });
});
