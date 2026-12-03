import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";

export function useClassifyPending() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.classifyPending,
    // The server classifies in the background, one email at a time.
    onSuccess: ({ pending }) => {
      toast.success(
        pending === 0
          ? "No emails are waiting to be classified"
          : `Classifying ${pending} email${pending === 1 ? "" : "s"} in the background`,
      );
      void queryClient.invalidateQueries({ queryKey: ["emails"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't start classifying",
      ),
  });
}
