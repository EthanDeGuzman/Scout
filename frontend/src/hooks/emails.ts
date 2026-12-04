import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import type { EmailFilters } from "@/types";

export function useEmails(filters: EmailFilters) {
  return useQuery({
    queryKey: ["emails", filters],
    queryFn: () => api.emails(filters),
    placeholderData: keepPreviousData, // keep the old rows on screen while the next page loads
  });
}
