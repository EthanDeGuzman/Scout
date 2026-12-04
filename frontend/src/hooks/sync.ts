import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { api, ApiError, errorMessage } from "@/api/client";
import { queryKeys } from "@/api/queryKeys";
import { useMe } from "@/hooks/account";
import type { SyncStatus } from "@/api/types";

// Shown when Microsoft no longer accepts the stored login.
export const RECONNECT_OUTLOOK_MESSAGE =
  "Outlook needs reconnecting. Reconnect it in Settings.";

export function useSyncStatus() {
  return useQuery({
    queryKey: queryKeys.syncStatus,
    queryFn: api.syncStatus,
    // While the server is syncing, ask again every 2 seconds. Otherwise stop asking.
    refetchInterval: (q) => (q.state.data?.status === "RUNNING" ? 2000 : false),
  });
}

// Call once, high in the tree. When a sync ends, new emails may exist, so refresh
// what shows them. A sync that failed because Microsoft rejected the login also
// means the Outlook status in `me` is out of date.
export function useSyncCompletion() {
  const queryClient = useQueryClient();
  const { data } = useSyncStatus();
  const previous = useRef<SyncStatus["status"] | undefined>(undefined);

  useEffect(() => {
    const status = data?.status;
    if (previous.current === "RUNNING" && status && status !== "RUNNING") {
      void queryClient.invalidateQueries({ queryKey: queryKeys.emails.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
      if (
        status === "FAILED" &&
        data?.lastErrorCode === "OUTLOOK_RECONNECT_REQUIRED"
      ) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      }
    }
    previous.current = status;
  }, [data, queryClient]);
}

export function useSyncNow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.startSync,
    // The reply already says RUNNING, so polling starts without another request.
    onSuccess: (status) =>
      queryClient.setQueryData(queryKeys.syncStatus, status),
    onError: (err) => {
      if (
        err instanceof ApiError &&
        err.code === "OUTLOOK_RECONNECT_REQUIRED"
      ) {
        // The global handler refreshes `me`; here we only explain what to do.
        toast.error(RECONNECT_OUTLOOK_MESSAGE);
      } else if (
        err instanceof ApiError &&
        (err.code === "CONFLICT" || err.code === "RATE_LIMIT_EXCEEDED")
      ) {
        toast.info(err.message); // already running, or asked too soon
      } else {
        toast.error(errorMessage(err, "Couldn't start the sync"));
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
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
    meta: { errorMessage: "Couldn't disconnect" },
  });
}

export function useSyncAction() {
  const me = useMe();
  const status = useSyncStatus();
  const syncNow = useSyncNow();

  let blockedReason: string | null = null;
  if (me.data?.authMode === "demo") {
    blockedReason = "Not available in demo mode";
  } else if (me.data && me.data.outlookStatus !== "CONNECTED") {
    blockedReason = "Connect Outlook first";
  }

  return {
    blockedReason,
    syncing: syncNow.isPending || status.data?.status === "RUNNING",
    start: () => syncNow.mutate(),
  };
}
