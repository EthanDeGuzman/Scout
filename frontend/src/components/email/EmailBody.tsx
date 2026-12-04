import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { HighlightedText } from "@/components/shared/HighlightedText";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { useEmailHtml } from "@/hooks/emails";
import { buildEmailDocument } from "@/lib/emailHtml";
import { parseEmailBlocks } from "@/lib/emailText";

type Mode = "original" | "text";

const MODES: { id: Mode; label: string }[] = [
  { id: "original", label: "Original" },
  { id: "text", label: "Plain text" },
];

export function EmailBody({
  emailId,
  text,
  terms,
}: {
  emailId: string;
  text: string;
  terms: (string | null)[];
}) {
  const htmlQuery = useEmailHtml(emailId);
  const html = htmlQuery.data?.html ?? null;
  const [mode, setMode] = useState<Mode>("original");
  const [allowImages, setAllowImages] = useState(true);
  const [height, setHeight] = useState(240);
  // Watches the iframe's content height. Replaced whenever the iframe reloads.
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => () => observer.current?.disconnect(), []);

  const blocks = useMemo(() => parseEmailBlocks(text), [text]);
  const original = useMemo(
    () => (html ? buildEmailDocument(html, allowImages) : null),
    [html, allowImages],
  );

  if (htmlQuery.isPending) {
    return <Skeleton className="h-48 w-full" aria-label="Loading message" />;
  }

  const showOriginal = original !== null && mode === "original";

  return (
    <section aria-label="Message" className="space-y-2">
      {original && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label="Message view"
            options={MODES}
            value={mode}
            onChange={setMode}
          />
          {showOriginal && original.hasRemoteImages && (
            <Button
              size="xs"
              variant="outline"
              onClick={() => setAllowImages((v) => !v)}
            >
              {allowImages ? "Hide images" : "Show images"}
            </Button>
          )}
        </div>
      )}

      {showOriginal ? (
        // White on purpose: emails are designed for a light page.
        <div className="overflow-hidden rounded-lg border bg-white">
          <iframe
            title="Original email"
            srcDoc={original.srcdoc}
            // No allow-scripts: nothing inside can run code. allow-same-origin
            // only lets this page read the height. Links open in a new tab.
            sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            style={{ height }}
            className="block w-full"
            onLoad={(e) => {
              const doc = e.currentTarget.contentDocument;
              if (!doc) return;
              const fit = () => setHeight(doc.documentElement.scrollHeight);
              fit();
              // Images that load later change the height.
              observer.current?.disconnect();
              observer.current = new ResizeObserver(fit);
              observer.current.observe(doc.documentElement);
            }}
          />
        </div>
      ) : (
        <div className="rounded-lg border bg-card p-6 shadow-xs">
          <div className="max-w-[65ch] text-[15px] leading-6">
            {blocks.map((block, b) => (
              <p
                key={b}
                className="mb-3 whitespace-pre-line break-words last:mb-0"
              >
                {block.map((s, i) =>
                  s.type === "text" ? (
                    <HighlightedText key={i} text={s.text} terms={terms} />
                  ) : (
                    <a
                      key={i}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={s.url}
                      className="break-all text-primary underline underline-offset-2 hover:no-underline"
                    >
                      {s.label}
                    </a>
                  ),
                )}
              </p>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
