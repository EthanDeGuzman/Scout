import { useMemo, type RefObject } from "react";
import { NavLink, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { QueryError } from "@/components/shared/QueryError";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryBadge } from "@/components/email/CategoryBadge";
import { Avatar } from "@/components/shared/Avatar";
import { formatListTime } from "@/lib/format";
import { useEmails } from "@/hooks/emails";
import { useInboxShortcuts } from "@/hooks/useInboxShortcuts";
import { cn } from "@/lib/utils";
import type { EmailFilters } from "@/api/types";

export function EmailList({
  filters,
  searchRef,
  onPage,
  onClear,
}: {
  filters: EmailFilters;
  searchRef: RefObject<HTMLInputElement | null>;
  onPage: (page: number) => void;
  onClear: () => void;
}) {
  const { search } = useLocation();
  const { data, isPending, isError, error, refetch } = useEmails(filters);
  const ids = useMemo(() => data?.data.map((e) => e.id) ?? [], [data]);
  useInboxShortcuts(ids, searchRef);
  const hasFilters = Boolean(
    filters.q || filters.requiresAction || filters.needsReview,
  );

  if (isPending) {
    return (
      <div className="divide-y" aria-busy="true" aria-label="Loading emails">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-2 px-4 py-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <QueryError
        title="Can't load emails"
        error={error}
        onRetry={() => refetch()}
        className="p-4"
      />
    );
  }

  // The page is past the end (an old link, or the last email on it moved away).
  if (data.data.length === 0 && data.total > 0) {
    return (
      <div className="space-y-3 p-6 text-center text-sm">
        <p className="font-medium">Nothing on this page</p>
        <Button variant="outline" size="sm" onClick={() => onPage(1)}>
          Go to page 1
        </Button>
      </div>
    );
  }

  if (data.data.length === 0) {
    return (
      <div className="space-y-3 p-6 text-center text-sm">
        <p className="font-medium">
          {hasFilters ? "No emails match" : "No emails yet"}
        </p>
        <p className="text-muted-foreground">
          {hasFilters
            ? "Try a different search or clear the filters."
            : "Press Sync to fetch your latest mail."}
        </p>
        {hasFilters && (
          <Button variant="outline" size="sm" onClick={onClear}>
            Clear filters
          </Button>
        )}
      </div>
    );
  }

  const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <>
      <ul className="divide-y">
        {data.data.map((email) => (
          <li key={email.id}>
            <NavLink
              to={{ pathname: `/inbox/${email.id}`, search }}
              data-email-id={email.id}
              className={({ isActive }) =>
                cn(
                  "flex gap-3 px-4 py-3 outline-none hover:bg-accent/50 focus-visible:bg-accent",
                  isActive && "bg-accent",
                )
              }
            >
              <Avatar
                name={email.senderName}
                address={email.senderAddress}
                className="size-8"
              />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn("truncate", !email.isRead && "font-semibold")}
                  >
                    {email.senderName ?? email.senderAddress}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatListTime(email.receivedAt)}
                  </span>
                </span>
                <span
                  className={cn(
                    "block truncate",
                    !email.isRead && "font-semibold",
                  )}
                >
                  {email.subject}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  {email.category ? (
                    <CategoryBadge category={email.category} />
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {email.processingStatus === "FAILED"
                        ? "Classification failed"
                        : "Not classified yet"}
                    </span>
                  )}
                  {email.needsReview && (
                    <span className="rounded-full border border-amber-400 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300">
                      Needs review
                    </span>
                  )}
                </span>
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
        <span>
          Page {data.page} of {lastPage} · {data.total} emails
        </span>
        <span className="flex gap-1">
          <Button
            variant="outline"
            size="xs"
            disabled={data.page <= 1}
            onClick={() => onPage(data.page - 1)}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="xs"
            disabled={data.page >= lastPage}
            onClick={() => onPage(data.page + 1)}
          >
            Next
          </Button>
        </span>
      </div>
    </>
  );
}
