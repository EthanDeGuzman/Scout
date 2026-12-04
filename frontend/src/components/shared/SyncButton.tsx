import { Button } from "@/components/ui/button";
import { useSyncAction } from "@/hooks/sync";

// "Sync now", disabled while a sync runs or when sync isn't possible (demo mode, no Outlook).
export function SyncButton({
  variant = "default",
  showReason = false,
}: {
  variant?: "default" | "outline";
  showReason?: boolean; // say next to the button why it is disabled
}) {
  const sync = useSyncAction();
  return (
    <div className="flex items-center gap-3">
      {showReason && sync.blockedReason && (
        <span className="text-xs text-muted-foreground">
          {sync.blockedReason}
        </span>
      )}
      <Button
        variant={variant}
        disabled={Boolean(sync.blockedReason) || sync.syncing}
        onClick={sync.start}
      >
        {sync.syncing ? "Syncing…" : "Sync now"}
      </Button>
    </div>
  );
}
