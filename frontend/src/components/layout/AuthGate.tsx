import type { ReactNode } from "react";
import { ApiError } from "@/api/client";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/account";
import { SignInPage } from "@/pages/SignInPage";

// Nothing below renders until we know who is signed in, so no page fires a request
// that would only come back 401. A 401 on `me` (now or later) shows the sign-in page.
export function AuthGate({ children }: { children: ReactNode }) {
  const me = useMe();

  if (me.isPending) {
    return (
      <div
        className="grid h-screen place-items-center"
        aria-busy="true"
        aria-label="Loading Scout"
      >
        <Skeleton className="h-24 w-64" />
      </div>
    );
  }
  if (me.error instanceof ApiError && me.error.status === 401) {
    return <SignInPage />;
  }
  return children;
}
