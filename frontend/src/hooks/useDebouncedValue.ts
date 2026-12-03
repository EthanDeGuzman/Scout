import { useEffect, useState } from "react";

// Returns `value` only after it has stopped changing for `ms`, so typing in the search box doesn't send a request per keystroke.
export function useDebouncedValue<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}
