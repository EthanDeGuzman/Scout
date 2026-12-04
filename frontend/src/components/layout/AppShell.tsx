import { useQuery } from "@tanstack/react-query";
import {
  Briefcase,
  Inbox,
  LayoutDashboard,
  Search,
  Settings,
  TriangleAlert,
} from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router";
import { api, ApiError } from "@/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { timeAgo } from "@/format";
import { cn } from "@/lib/utils";
import { useHealth } from "@/hooks/useHealth";
import { useSyncStatus } from "@/hooks/useSyncStatus";
import { SignInPage } from "@/pages/SignInPage";
import { Suspense, useEffect, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CommandPalette } from "@/components/CommandPalette";

// Shown in the sidebar button. Computed once at load, not during render.
const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";

const AI_TEXT = {
  up: "Ollama ready",
  down: "Ollama not running",
  model_missing: "Ollama model missing",
} as const;

const NAV = [
  { to: "/", label: "Dashboard", end: true, icon: LayoutDashboard },
  { to: "/inbox", label: "Inbox", end: false, icon: Inbox },
  { to: "/jobs", label: "Jobs", end: false, icon: Briefcase },
  { to: "/settings", label: "Settings", end: false, icon: Settings },
];

export function Layout() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const sync = useSyncStatus();
  const health = useHealth();

  const connected = me.data?.outlookStatus === "CONNECTED";
  const outlookText = connected
    ? "Outlook connected"
    : me.data?.outlookStatus === "NEEDS_RECONNECT"
      ? "Outlook needs reconnecting"
      : "Outlook not connected";

  const [paletteOpen, setPaletteOpen] = useState(false);
  const { pathname } = useLocation();

  // The tab title names the page, so screen readers and the history list do too.
  useEffect(() => {
    const page = NAV.find((n) =>
      n.end ? pathname === n.to : pathname.startsWith(n.to),
    );
    document.title = page ? `${page.label} · Scout` : "Scout";
  }, [pathname]);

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
      <div className="grid h-screen grid-cols-[56px_1fr] lg:grid-cols-[224px_1fr] grid-rows-1 text-sm">
        <aside className="flex min-w-0 flex-col gap-1 overflow-hidden bg-sidebar p-2 text-sidebar-foreground lg:p-3">
          <div className="flex items-center gap-2.5 px-1 pb-4 pt-1 font-semibold text-white lg:px-2">
            <span className="grid size-6 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              S
            </span>
            <span className="hidden lg:inline">Scout</span>
          </div>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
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
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    connected ? "bg-emerald-400" : "bg-white/30",
                  )}
                  aria-hidden
                />
                {outlookText}
              </div>
            )}
            {health.data && (
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    health.data.ai === "up" ? "bg-emerald-400" : "bg-amber-400",
                  )}
                  aria-hidden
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
            <ErrorBoundary key={pathname}>
              <Suspense
                fallback={
                  <Skeleton className="m-10 h-48" aria-label="Loading page" />
                }
              >
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </>
  );
}
