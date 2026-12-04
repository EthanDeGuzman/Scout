import { Search } from "lucide-react";
import { NavLink } from "react-router";
import { NAV } from "@/components/layout/nav";
import { StatusDot } from "@/components/shared/StatusDot";
import { Skeleton } from "@/components/ui/skeleton";
import { OUTLOOK_STATUSES } from "@/domain/outlookStatus";
import { useMe } from "@/hooks/account";
import { useHealth } from "@/hooks/health";
import { useSyncStatus } from "@/hooks/sync";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

// Shown in the sidebar button. Computed once at load, not during render.
const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";

const AI_TEXT = {
  up: "Ollama ready",
  down: "Ollama not running",
  model_missing: "Ollama model missing",
} as const;

export function Sidebar({ onOpenPalette }: { onOpenPalette: () => void }) {
  const me = useMe();
  const sync = useSyncStatus();
  const health = useHealth();

  const outlookStatus = me.data?.outlookStatus ?? "NOT_CONNECTED";
  const connected = outlookStatus === "CONNECTED";
  const outlookText = `Outlook ${OUTLOOK_STATUSES[outlookStatus].label.toLowerCase()}`;

  return (
    <aside className="flex min-w-0 flex-col gap-1 overflow-hidden bg-sidebar p-2 text-sidebar-foreground lg:p-3">
      <div className="flex items-center gap-2.5 px-1 pb-4 pt-1 font-semibold text-white lg:px-2">
        <span className="grid size-6 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
          S
        </span>
        <span className="hidden lg:inline">Scout</span>
      </div>
      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Search or run"
        className="mb-2 flex items-center justify-center gap-2 rounded-md border border-white/15 px-2.5 py-1.5 text-left text-white/70 outline-none hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 lg:justify-start"
      >
        <Search className="size-4" aria-hidden />
        <span className="hidden flex-1 lg:inline">Search or run</span>
        <kbd className="hidden rounded bg-white/10 px-1.5 text-[11px] lg:inline">
          {MOD} K
        </kbd>
      </button>
      <nav aria-label="Main" className="flex flex-col gap-1">
        {NAV.map(({ to, label, end, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            title={label}
            className={({ isActive }) =>
              cn(
                "flex items-center justify-center gap-2.5 rounded-md px-2.5 py-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-white/60 lg:justify-start",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "hover:bg-white/5 hover:text-white",
              )
            }
          >
            <Icon className="size-4" aria-hidden />
            <span className="hidden lg:inline">{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto hidden space-y-1 border-t border-white/10 px-2 pt-3 text-xs lg:block">
        {me.isPending ? (
          <Skeleton className="h-4 w-32 bg-white/10" />
        ) : (
          <div className="flex items-center gap-2">
            <StatusDot
              size="sm"
              color={connected ? "bg-emerald-400" : "bg-white/30"}
            />
            {outlookText}
          </div>
        )}
        {health.data && (
          <div className="flex items-center gap-2">
            <StatusDot
              size="sm"
              color={
                health.data.ai === "up" ? "bg-emerald-400" : "bg-amber-400"
              }
            />
            {AI_TEXT[health.data.ai]}
          </div>
        )}
        <div className="text-white/50 tabular-nums">
          {sync.data?.lastSyncedAt
            ? `Last sync ${timeAgo(sync.data.lastSyncedAt)}`
            : "Not synced yet"}
        </div>
      </div>
    </aside>
  );
}
