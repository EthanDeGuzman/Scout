import { TriangleAlert } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { errorMessage } from "@/api/client";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";
import { NAV } from "@/components/layout/nav";
import { Sidebar } from "@/components/layout/Sidebar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/account";
import { useSyncCompletion } from "@/hooks/sync";

// The signed-in app: sidebar on the left, the current page on the right.
export function AppShell() {
  const me = useMe();
  useSyncCompletion();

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
        <Sidebar onOpenPalette={() => setPaletteOpen(true)} />
        <main
          id="main"
          tabIndex={-1}
          className="flex min-w-0 flex-col overflow-hidden outline-none"
        >
          {me.data?.authMode === "demo" && (
            <div className="px-10 pt-4">
              <Alert variant="warning">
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
                  {errorMessage(me.error, "Something went wrong")}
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
