import type { ReactNode } from "react";
import { Link } from "react-router";

// A titled card with a link to the full page in its corner.
export function Panel({
  title,
  linkTo,
  linkLabel,
  children,
}: {
  title: string;
  linkTo: string;
  linkLabel: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-card p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <Link
          to={linkTo}
          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          {linkLabel}
        </Link>
      </div>
      {children}
    </section>
  );
}
