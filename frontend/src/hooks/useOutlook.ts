import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api";

export function useSyncNow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.startSync,
    // The reply already says RUNNING, so polling starts without another request.
    onSuccess: (status) => queryClient.setQueryData(["sync-status"], status),
    onError: (err) => {
      if (
        err instanceof ApiError &&
        (err.status === 409 || err.status === 429)
      ) {
        toast.info(err.message); // already running, or asked too soon
      } else {
        toast.error(
          err instanceof ApiError ? err.message : "Couldn't start the sync",
        );
      }
    },
  });
}

export function useDisconnectOutlook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.disconnectOutlook,
    onSuccess: () => {
      toast.success("Outlook disconnected");
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't disconnect",
      ),
  });
}
