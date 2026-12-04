import { useRef } from "react";
import { Outlet, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmailList } from "@/components/email/EmailList";
import { useUrlSearch } from "@/hooks/useUrlSearch";
import type { EmailFilters } from "@/api/types";

type Chip = "all" | "action" | "review";

const CHIPS: { id: Chip; label: string }[] = [
  { id: "all", label: "All" },
  { id: "action", label: "Needs reply" },
  { id: "review", label: "Needs review" },
];

export function InboxPage() {
  // The search, the filter chip and the page live in the URL, so a refresh or a shared link keeps them.
  const [params, setParams] = useSearchParams();
  const [search, setSearch, urlQuery] = useUrlSearch();
  const filterParam = params.get("filter");
  const chip: Chip =
    filterParam === "action" || filterParam === "review" ? filterParam : "all";
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1);
  const searchRef = useRef<HTMLInputElement>(null);

  function update(changes: Record<string, string | null>, replace = false) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace },
    );
  }

  const filters: EmailFilters = {
    page,
    q: urlQuery || undefined,
    requiresAction: chip === "action" ? true : undefined,
    needsReview: chip === "review" ? true : undefined,
  };

  function clear() {
    setSearch("");
    update({ q: null, filter: null, page: null });
  }

  return (
    <div className="grid h-full grid-cols-[20rem_1fr] xl:grid-cols-[24rem_1fr]">
      <section
        aria-label="Emails"
        className="flex min-h-0 flex-col border-r bg-card"
      >
        <div className="space-y-3 border-b p-4">
          <h1 className="text-lg font-semibold">Inbox</h1>
          <Input
            type="search"
            ref={searchRef}
            placeholder="Search subject or sender ( / )"
            aria-label="Search emails"
            aria-keyshortcuts="/"
            value={search}
            onKeyDown={(e) => {
              // Escape clears the search first, then leaves the box.
              if (e.key !== "Escape") return;
              if (search) {
                setSearch("");
              } else {
                e.currentTarget.blur();
              }
            }}
            onChange={(e) => {
              setSearch(e.target.value);
            }}
          />
          <div className="flex gap-2">
            {CHIPS.map((c) => (
              <Button
                key={c.id}
                size="sm"
                variant={chip === c.id ? "default" : "outline"}
                aria-pressed={chip === c.id}
                onClick={() =>
                  update({ filter: c.id === "all" ? null : c.id, page: null })
                }
              >
                {c.label}
              </Button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <EmailList
            filters={filters}
            searchRef={searchRef}
            onPage={(p) => update({ page: p <= 1 ? null : String(p) })}
            onClear={clear}
          />
        </div>
      </section>
      <section aria-label="Email" className="min-h-0 overflow-y-auto">
        <Outlet />
      </section>
    </div>
  );
}
