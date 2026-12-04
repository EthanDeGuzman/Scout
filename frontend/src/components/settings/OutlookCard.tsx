import { TriangleAlert } from "lucide-react";
import { MICROSOFT_LOGIN_URL } from "@/api/client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { timeAgo } from "@/lib/format";
import { useMe } from "@/hooks/account";
import { useDisconnectOutlook, useSyncStatus } from "@/hooks/sync";
import { SyncButton } from "@/components/shared/SyncButton";
import { StatusDot } from "@/components/shared/StatusDot";
import { OUTLOOK_STATUSES } from "@/domain/outlookStatus";

export function OutlookCard() {
  const me = useMe();
  const sync = useSyncStatus();
  const disconnect = useDisconnectOutlook();

  const user = me.data;
  const demo = user?.authMode === "demo";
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
            <Alert variant="warning">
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
                <StatusDot color={OUTLOOK_STATUSES[user.outlookStatus].dot} />
                {OUTLOOK_STATUSES[user.outlookStatus].label}
              </p>
              <p className="text-muted-foreground">
                {user.email} · {lastSync}
              </p>
            </div>

            <div className="flex shrink-0 gap-2">
              {user.outlookStatus === "CONNECTED" ? (
                <>
                  <SyncButton variant="outline" />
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
