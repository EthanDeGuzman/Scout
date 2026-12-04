import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "@/api";

export function useSyncStatus() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["sync-status"],
    queryFn: api.syncStatus,
    // While the server is syncing, ask again every 2 seconds. Otherwise stop asking.
    refetchInterval: (q) => (q.state.data?.status === "RUNNING" ? 2000 : false),
  });

  const running = query.data?.status === "RUNNING";
  useEffect(() => {
    if (!running) return undefined;
    // The cleanup runs when `running` flips back to false: the sync just finished,
    // so new emails may exist. Refresh the lists that show them.
    return () => {
      void queryClient.invalidateQueries({ queryKey: ["emails"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    };
  }, [running, queryClient]);

  return query;
}
