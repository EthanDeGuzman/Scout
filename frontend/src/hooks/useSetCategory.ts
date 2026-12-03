import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";
import type { EmailCategory } from "@/types";

export function useSetCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, category }: { id: string; category: EmailCategory }) =>
      api.setCategory(id, category),
    onSuccess: (email) => {
      queryClient.setQueryData(["email", email.id], email); // the pane updates at once
      void queryClient.invalidateQueries({ queryKey: ["emails"] }); // the list refetches its badge
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't change the category",
      ),
  });
}
