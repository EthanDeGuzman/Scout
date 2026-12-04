import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";
import { RECONNECT_OUTLOOK_MESSAGE } from "@/hooks/sync";
import type { Draft, ReplyTone } from "@/api/types";

function replaceDraft(queryClient: QueryClient, emailId: string, draft: Draft) {
  queryClient.setQueryData<Draft[]>(queryKeys.drafts(emailId), (old = []) =>
    old.map((d) => (d.id === draft.id ? draft : d)),
  );
}

export function useDrafts(emailId: string) {
  return useQuery({
    queryKey: queryKeys.drafts(emailId),
    queryFn: () => api.drafts(emailId),
  });
}

export function useGenerateDraft(emailId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tone: ReplyTone) => api.generateDraft(emailId, tone),
    onSuccess: (draft) =>
      queryClient.setQueryData<Draft[]>(
        queryKeys.drafts(emailId),
        (old = []) => [draft, ...old],
      ),
    meta: { errorMessage: "Couldn't write a reply" },
  });
}

export function useUpdateDraft(emailId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, editedBody }: { id: string; editedBody: string }) =>
      api.updateDraft(id, editedBody),
    onSuccess: (draft) => replaceDraft(queryClient, emailId, draft),
    meta: { errorMessage: "Couldn't save your edits" },
  });
}

export function useSaveToOutlook(emailId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.saveDraftToOutlook(id),
    onSuccess: (draft) => {
      replaceDraft(queryClient, emailId, draft);
      toast.success("Saved to your Outlook drafts");
    },
    // The global handler refreshes `me`; here we only explain what to do.
    onError: (err) =>
      toast.error(
        err instanceof ApiError && err.code === "OUTLOOK_RECONNECT_REQUIRED"
          ? RECONNECT_OUTLOOK_MESSAGE
          : errorMessage(err, "Couldn't save to Outlook"),
      ),
  });
}
