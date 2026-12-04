import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

// A search box backed by the URL's `?q=`. The box keeps its own value so typing stays
// instant; the URL follows once typing pauses, and a new search drops `?page=`.
// Returns the box's value, its setter, and the search the URL holds now.
export function useUrlSearch() {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  const [search, setSearch] = useState(urlQuery);

  // When the URL's search changes from outside (Back, the sidebar link, Clear filters),
  // show it in the box. A change we wrote ourselves already matches the box, so it is skipped.
  const [seenQuery, setSeenQuery] = useState(urlQuery);
  if (urlQuery !== seenQuery) {
    setSeenQuery(urlQuery);
    if (urlQuery !== search.trim()) setSearch(urlQuery);
  }

  // Write the search to the URL once typing has paused (`q` has caught up with the box).
  // Checking that keeps a stale `q` from putting back a search that was just cleared.
  const q = useDebouncedValue(search.trim());
  useEffect(() => {
    if (q !== search.trim() || q === urlQuery) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (q) next.set("q", q);
        else next.delete("q");
        next.delete("page");
        return next;
      },
      { replace: true },
    );
  }, [q, search, urlQuery, setParams]);

  return [search, setSearch, urlQuery] as const;
}
