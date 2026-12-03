import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { Draft, ReplyTone } from "@/types";

const message = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.message : fallback;

function replaceDraft(queryClient: QueryClient, emailId: string, draft: Draft) {
  queryClient.setQueryData<Draft[]>(["drafts", emailId], (old = []) =>
    old.map((d) => (d.id === draft.id ? draft : d)),
  );
}

export function useDrafts(emailId: string) {
  return useQuery({
    queryKey: ["drafts", emailId],
    queryFn: () => api.drafts(emailId),
  });
}

export function useGenerateDraft(emailId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tone: ReplyTone) => api.generateDraft(emailId, tone),
    onSuccess: (draft) =>
      queryClient.setQueryData<Draft[]>(["drafts", emailId], (old = []) => [
        draft,
        ...old,
      ]),
    onError: (err) => toast.error(message(err, "Couldn't write a reply")),
  });
}

export function useUpdateDraft(emailId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, editedBody }: { id: string; editedBody: string }) =>
      api.updateDraft(id, editedBody),
    onSuccess: (draft) => replaceDraft(queryClient, emailId, draft),
    onError: (err) => toast.error(message(err, "Couldn't save your edits")),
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
    onError: (err) => toast.error(message(err, "Couldn't save to Outlook")),
  });
}
