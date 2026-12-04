import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";
import { plural } from "@/lib/format";
import type { EmailCategory, EmailFilters, EmailListItem } from "@/api/types";

const POLL_MS = 5000;

// An email waiting for (or in the middle of) classification will change by itself.
function isPending(email: Pick<EmailListItem, "processingStatus">): boolean {
  return (
    email.processingStatus === "PENDING" ||
    email.processingStatus === "PROCESSING"
  );
}

export function useEmails(filters: EmailFilters) {
  return useQuery({
    queryKey: queryKeys.emails.list(filters),
    queryFn: () => api.emails(filters),
    placeholderData: keepPreviousData, // keep the old rows on screen while the next page loads
    // The server classifies in the background, so look again while any row is unfinished.
    refetchInterval: (q) =>
      q.state.data?.data.some(isPending) ? POLL_MS : false,
  });
}

export function useEmail(id: string) {
  return useQuery({
    queryKey: queryKeys.emails.detail(id),
    queryFn: () => api.email(id),
    refetchInterval: (q) =>
      q.state.data && isPending(q.state.data) ? POLL_MS : false,
  });
}

// The original HTML is fetched from Outlook when you open an email.
// If it fails or there is none, the page shows the stored text instead.
export function useEmailHtml(id: string) {
  return useQuery({
    queryKey: queryKeys.emailHtml(id),
    queryFn: () => api.emailHtml(id),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

export function useSetCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, category }: { id: string; category: EmailCategory }) =>
      api.setCategory(id, category),
    onSuccess: (email) => {
      queryClient.setQueryData(queryKeys.emails.detail(email.id), email); // the pane updates at once
      void queryClient.invalidateQueries({ queryKey: queryKeys.emails.lists }); // the list refetches its badge
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    },
    meta: { errorMessage: "Couldn't change the category" },
  });
}

export function useClassifyPending() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.classifyPending,
    // The server classifies in the background, one email at a time.
    onSuccess: ({ pending }) => {
      toast.success(
        pending === 0
          ? "No emails are waiting to be classified"
          : `Classifying ${plural(pending, "email")} in the background`,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.emails.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    },
    meta: { errorMessage: "Couldn't start classifying" },
  });
}
