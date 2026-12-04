function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Wraps every occurrence of any of `terms` in <mark>, ignoring case.
export function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: (string | null)[];
}) {
  const list = terms
    .filter((t): t is string => Boolean(t && t.trim()))
    .sort((a, b) => b.length - a.length); // longest first, so "Northwind Labs" wins over "Northwind"
  if (list.length === 0) return <>{text}</>;

  const pattern = new RegExp(`(${list.map(escapeRegExp).join("|")})`, "gi");
  return (
    <>
      {text.split(pattern).map((part, i) =>
        // split() with a capture group puts the matches at the odd positions
        i % 2 === 1 ? (
          <mark
            key={i}
            className="rounded bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-400/25"
          >
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}
