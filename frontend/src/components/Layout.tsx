import { useQuery } from "@tanstack/react-query";
import {
  Briefcase,
  Inbox,
  LayoutDashboard,
  Search,
  Settings,
  TriangleAlert,
} from "lucide-react";
import { NavLink, Outlet } from "react-router";
import { api, ApiError } from "@/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { timeAgo } from "@/format";
import { cn } from "@/lib/utils";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { SignInPage } from "@/pages/SignInPage";
import { useEffect, useState } from "react";
import { CommandPalette } from "@/components/CommandPalette";

// Shown in the sidebar button. Computed once at load, not during render.
const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";

const NAV = [
  { to: "/", label: "Dashboard", end: true, icon: LayoutDashboard },
  { to: "/inbox", label: "Inbox", end: false, icon: Inbox },
  { to: "/jobs", label: "Jobs", end: false, icon: Briefcase },
  { to: "/settings", label: "Settings", end: false, icon: Settings },
];

export function Layout() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const sync = useSyncStatus();

  const connected = me.data?.outlookStatus === "CONNECTED";
  const outlookText = connected
    ? "Outlook connected"
    : me.data?.outlookStatus === "NEEDS_RECONNECT"
      ? "Outlook needs reconnecting"
      : "Outlook not connected";

  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault(); // the browser's own Ctrl+K would focus its search bar
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Not signed in (microsoft mode): show the sign-in screen instead of the app.
  if (me.error instanceof ApiError && me.error.status === 401) {
    return <SignInPage />;
  }

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
      <div className="grid h-screen grid-cols-[224px_1fr] grid-rows-1 text-sm">
        <aside className="flex flex-col gap-1 bg-sidebar p-3 text-sidebar-foreground">
          <div className="flex items-center gap-2.5 px-2 pb-4 pt-1 font-semibold text-white">
            <span className="grid size-6 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              S
            </span>
            Scout
          </div>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="mb-2 flex items-center gap-2 rounded-md border border-white/15 px-2.5 py-1.5 text-left text-white/70 hover:bg-white/5 hover:text-white"
          >
            <Search className="size-4" aria-hidden />
            <span className="flex-1">Search or run</span>
            <kbd className="rounded bg-white/10 px-1.5 text-[11px]">
              {MOD} K
            </kbd>
          </button>
          <nav aria-label="Main" className="flex flex-col gap-1">
            {NAV.map(({ to, label, end, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2.5 rounded-md px-2.5 py-2 font-medium",
                    isActive
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "hover:bg-white/5 hover:text-white",
                  )
                }
              >
                <Icon className="size-4" />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto space-y-1 border-t border-white/10 px-2 pt-3 text-xs">
            {me.isPending ? (
              <Skeleton className="h-4 w-32 bg-white/10" />
            ) : (
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    connected ? "bg-emerald-400" : "bg-white/30",
                  )}
                />
                {outlookText}
              </div>
            )}
            <div className="text-white/50 tabular-nums">
              {sync.data?.lastSyncedAt
                ? `Last sync ${timeAgo(sync.data.lastSyncedAt)}`
                : "Not synced yet"}
            </div>
          </div>
        </aside>
        <main
          id="main"
          tabIndex={-1}
          className="flex min-w-0 flex-col overflow-hidden outline-none"
        >
          {me.data?.authMode === "demo" && (
            <div className="px-10 pt-4">
              <Alert className="border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <TriangleAlert />
                <AlertTitle>Demo mode</AlertTitle>
                <AlertDescription>
                  Showing seeded sample data. Sync and Save to Outlook are
                  turned off.
                </AlertDescription>
              </Alert>
            </div>
          )}
          {me.isError && (
            <div className="px-10 pt-4">
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertTitle>Can't load Scout</AlertTitle>
                <AlertDescription>
                  {me.error instanceof ApiError
                    ? me.error.message
                    : "Something went wrong"}
                </AlertDescription>
              </Alert>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </>
  );
}
