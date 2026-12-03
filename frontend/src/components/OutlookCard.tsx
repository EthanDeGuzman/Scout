import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { api, MICROSOFT_LOGIN_URL } from "@/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { timeAgo } from "@/format";
import { useDisconnectOutlook, useSyncNow } from "@/hooks/useOutlook";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import type { OutlookStatus } from "@/types";

const STATUS: Record<OutlookStatus, { label: string; dot: string }> = {
  CONNECTED: { label: "Connected", dot: "bg-emerald-500" },
  NEEDS_RECONNECT: { label: "Needs reconnecting", dot: "bg-amber-500" },
  NOT_CONNECTED: { label: "Not connected", dot: "bg-slate-400" },
};

export function OutlookCard() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const sync = useSyncStatus();
  const syncNow = useSyncNow();
  const disconnect = useDisconnectOutlook();

  const user = me.data;
  const demo = user?.authMode === "demo";
  const syncing = syncNow.isPending || sync.data?.status === "RUNNING";
  const lastSync = sync.data?.lastSyncedAt
    ? `last sync ${timeAgo(sync.data.lastSyncedAt)}`
    : "never synced";

  return (
    <section
      aria-labelledby="outlook-heading"
      className="space-y-4 rounded-lg border bg-card p-5"
    >
      <h2 id="outlook-heading" className="font-semibold">
        Outlook connection
      </h2>

      {me.isPending && <Skeleton className="h-12 w-full" />}
      {me.isError && (
        <p className="text-sm text-muted-foreground">
          Can't load your connection status.
        </p>
      )}

      {user && (
        <>
          {user.outlookStatus === "NEEDS_RECONNECT" && (
            <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <TriangleAlert />
              <AlertDescription>
                <strong>Microsoft rejected the stored login.</strong> Connect
                Outlook again to keep syncing. Your existing emails are
                unchanged.
              </AlertDescription>
            </Alert>
          )}

          <div className="flex items-center justify-between gap-4">
            <div className="text-sm">
              <p className="flex items-center gap-2 font-medium">
                <span
                  className={`size-2 rounded-full ${STATUS[user.outlookStatus].dot}`}
                  aria-hidden
                />
                {STATUS[user.outlookStatus].label}
              </p>
              <p className="text-muted-foreground">
                {user.email} · {lastSync}
              </p>
            </div>

            <div className="flex shrink-0 gap-2">
              {user.outlookStatus === "CONNECTED" ? (
                <>
                  <Button
                    variant="outline"
                    disabled={demo || syncing}
                    onClick={() => syncNow.mutate()}
                  >
                    {syncing ? "Syncing…" : "Sync now"}
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={demo || disconnect.isPending}
                    onClick={() => disconnect.mutate()}
                  >
                    Disconnect
                  </Button>
                </>
              ) : demo ? (
                <Button disabled>Connect Outlook</Button>
              ) : (
                <a href={MICROSOFT_LOGIN_URL} className={buttonVariants()}>
                  {user.outlookStatus === "NEEDS_RECONNECT"
                    ? "Reconnect Outlook"
                    : "Connect Outlook"}
                </a>
              )}
            </div>
          </div>

          {demo && (
            <p className="text-sm text-muted-foreground">
              Demo mode shows sample data, so syncing and connecting Outlook are
              turned off.
            </p>
          )}

          {sync.data?.status === "FAILED" &&
            user.outlookStatus !== "NEEDS_RECONNECT" && (
              <p role="alert" className="text-sm text-destructive">
                The last sync failed: {sync.data.lastError ?? "unknown error"}
              </p>
            )}
        </>
      )}
    </section>
  );
}
