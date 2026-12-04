import { useSearchParams } from "react-router";
import { MICROSOFT_LOGIN_URL } from "@/api/client";
import { buttonVariants } from "@/components/ui/button";

// The backend sends the browser back with ?login=failed or ?login=denied.
const LOGIN_MESSAGES: Record<string, string> = {
  failed: "Sign-in didn't complete. Please try again.",
  denied: "Microsoft sign-in was cancelled. Scout needs it to read your inbox.",
};

export function SignInPage() {
  const [params] = useSearchParams();
  const message = LOGIN_MESSAGES[params.get("login") ?? ""];

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-sm space-y-5 rounded-xl border bg-card p-8 text-center shadow-xs">
        <span className="mx-auto grid size-10 place-items-center rounded-lg bg-primary text-lg font-bold text-primary-foreground">
          S
        </span>
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">
            Sign in to Scout
          </h1>
          <p className="text-sm text-muted-foreground">
            Scout reads your Outlook inbox to find job emails, track
            applications and draft replies.
          </p>
        </div>
        {message && (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        )}
        {/* A full-page link: sign-in is a redirect to Microsoft, not a fetch. */}
        <a
          href={MICROSOFT_LOGIN_URL}
          className={buttonVariants({ className: "w-full" })}
        >
          Sign in with Microsoft
        </a>
      </div>
    </main>
  );
}
