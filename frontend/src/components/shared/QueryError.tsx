import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// What every page shows when a request fails: a title, the server's message and a retry button.
export function QueryError({
  title,
  error,
  fallback = "Something went wrong",
  onRetry,
  className,
  children,
}: {
  title?: string;
  error: unknown;
  fallback?: string; // shown when the error has no message of its own
  onRetry?: () => void;
  className?: string;
  children?: ReactNode; // extra actions next to "Try again"
}) {
  return (
    <div className={cn("space-y-3 text-sm", className)} role="alert">
      {title && (
        <p className="flex items-center gap-2 font-medium">
          <TriangleAlert className="size-4" /> {title}
        </p>
      )}
      <p className="text-muted-foreground">{errorMessage(error, fallback)}</p>
      {(onRetry || children) && (
        <div className="flex gap-2">
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
