import { useRef, useState } from "react";
import { Outlet } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmailList } from "@/components/EmailList";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { EmailFilters } from "@/types";

type Chip = "all" | "action" | "review";

const CHIPS: { id: Chip; label: string }[] = [
  { id: "all", label: "All" },
  { id: "action", label: "Needs reply" },
  { id: "review", label: "Needs review" },
];

export function InboxPage() {
  const [search, setSearch] = useState("");
  const [chip, setChip] = useState<Chip>("all");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim());
  const searchRef = useRef<HTMLInputElement>(null);

  const filters: EmailFilters = {
    page,
    q: q || undefined,
    requiresAction: chip === "action" ? true : undefined,
    needsReview: chip === "review" ? true : undefined,
  };

  function clear() {
    setSearch("");
    setChip("all");
    setPage(1);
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
                setPage(1);
              } else {
                e.currentTarget.blur();
              }
            }}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <div className="flex gap-2">
            {CHIPS.map((c) => (
              <Button
                key={c.id}
                size="sm"
                variant={chip === c.id ? "default" : "outline"}
                aria-pressed={chip === c.id}
                onClick={() => {
                  setChip(c.id);
                  setPage(1);
                }}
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
            onPage={setPage}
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
