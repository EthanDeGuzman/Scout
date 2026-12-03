import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import { useSyncNow } from "@/hooks/useOutlook";
import { useSyncStatus } from "@/hooks/useSyncStatus";

export function useSyncAction() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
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
