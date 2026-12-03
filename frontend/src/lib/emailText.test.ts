import { describe, expect, it } from "vitest";
import { parseEmailBlocks, parseEmailText } from "@/lib/emailText";

describe("parseEmailText", () => {
  it("turns [Label] <url> into a labelled link", () => {
    expect(parseEmailText("See [the job] <https://x.example/a> now")).toEqual([
      { type: "text", text: "See " },
      { type: "link", label: "the job", url: "https://x.example/a" },
      { type: "text", text: " now" },
    ]);
  });

  it("uses the host name when a link has no label", () => {
    expect(parseEmailText("<https://www.example.com/path>")).toEqual([
      {
        type: "link",
        label: "example.com",
        url: "https://www.example.com/path",
      },
    ]);
  });

  it("drops links that are only an image's alt text", () => {
    const segments = parseEmailText("[Microsoft logo] <https://x.example/l>");
    expect(segments.some((s) => s.type === "link")).toBe(false);
  });

  it("shows the same link once when it repeats", () => {
    const links = parseEmailText(
      "[Apply] <https://x.example/a> [Apply] <https://x.example/a>",
    ).filter((s) => s.type === "link");
    expect(links).toHaveLength(1);
  });

  it("leaves non-http links as text", () => {
    expect(parseEmailText("<mailto:a@b.example>")).toEqual([
      { type: "text", text: "<mailto:a@b.example>" },
    ]);
  });
});

describe("parseEmailBlocks", () => {
  it("splits paragraphs on blank lines and drops empty ones", () => {
    const blocks = parseEmailBlocks(
      "One\n\n\n\nTwo\n\n[Logo] <https://x.example>",
    );
    expect(blocks).toHaveLength(2);
  });

  it("keeps all of a long message", () => {
    const text = Array.from({ length: 200 }, (_, i) => `Line ${i}`).join(
      "\n\n",
    );
    expect(parseEmailBlocks(text)).toHaveLength(200);
  });
});
