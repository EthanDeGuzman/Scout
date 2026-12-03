import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { api, ApiError } from "@/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInterview, formatListTime } from "@/format";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { useEmails } from "@/hooks/useEmails";
import { JOB_STATUSES } from "@/lib/jobStatus";
import { cn } from "@/lib/utils";
import type { DashboardSummary, JobStatus } from "@/types";
import { useSyncAction } from "@/hooks/useSyncAction";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Stat({
  label,
  value,
  hint,
  warn = false,
}: {
  label: string;
  value: number;
  hint: string;
  warn?: boolean;
}) {
  // Only colour a tile when there is something to do.
  const alert = warn && value > 0;
  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-4",
        alert &&
          "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30",
      )}
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-3xl font-semibold tabular-nums",
          alert && "text-amber-700 dark:text-amber-400",
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function Panel({
  title,
  linkTo,
  linkLabel,
  children,
}: {
  title: string;
  linkTo: string;
  linkLabel: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-card p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <Link
          to={linkTo}
          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          {linkLabel}
        </Link>
      </div>
      {children}
    </section>
  );
}

function Interviews({ summary }: { summary: DashboardSummary }) {
  if (summary.upcomingInterviews.length === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">
        No interviews scheduled. Add one from a job's page.
      </p>
    );
  }
  return (
    <ul className="divide-y">
      {summary.upcomingInterviews.map((item) => (
        <li key={item.eventId}>
          <Link
            to={`/jobs/${item.jobId}`}
            className="flex items-start justify-between gap-4 py-3 hover:bg-muted/50"
          >
            <div className="min-w-0">
              <p className="truncate">
                <span className="font-medium">{item.companyName}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {item.jobTitle}
                </span>
              </p>
              <p className="truncate text-sm text-muted-foreground">
                {item.description}
              </p>
            </div>
            <time
              dateTime={item.eventDate}
              className="shrink-0 text-xs text-muted-foreground tabular-nums"
            >
              {formatInterview(item.eventDate)}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Pipeline({ summary }: { summary: DashboardSummary }) {
  const rows = (Object.keys(JOB_STATUSES) as JobStatus[])
    .map((status) => ({
      status,
      count:
        summary.applicationsByStatus.find((s) => s.status === status)?.count ??
        0,
    }))
    .filter((r) => r.count > 0);
  const total = rows.reduce((sum, r) => sum + r.count, 0);

  if (total === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">No applications yet.</p>
    );
  }

  return (
    <div className="space-y-4">
      <div
        role="img"
        aria-label={rows
          .map((r) => `${JOB_STATUSES[r.status].label} ${r.count}`)
          .join(", ")}
        className="flex h-2 gap-px overflow-hidden rounded-full"
      >
        {rows.map((r) => (
          <span
            key={r.status}
            className={JOB_STATUSES[r.status].dot}
            style={{ width: `${(r.count / total) * 100}%` }}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.status} className="flex items-center gap-2">
            <span
              className={`size-2 rounded-full ${JOB_STATUSES[r.status].dot}`}
              aria-hidden
            />
            <span className="flex-1">{JOB_STATUSES[r.status].label}</span>
            <span className="font-semibold tabular-nums">{r.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Attention() {
  const emails = useEmails({ page: 1, requiresAction: true });

  if (emails.isPending) {
    return <Skeleton className="h-24 w-full" />;
  }
  if (emails.isError) {
    return (
      <p className="py-2 text-sm text-muted-foreground">
        Can't load emails that need a reply.
      </p>
    );
  }
  const rows = emails.data.data.slice(0, 5);
  if (rows.length === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">
        You're all caught up. Nothing is waiting for a reply.
      </p>
    );
  }
  return (
    <ul className="divide-y">
      {rows.map((email) => (
        <li key={email.id}>
          <Link
            to={`/inbox/${email.id}`}
            className="flex items-center gap-3 py-3 hover:bg-muted/50"
          >
            <p className="min-w-0 flex-1 truncate">
              <span className="font-medium">
                {email.senderName ?? email.senderAddress}
              </span>
              <span className="text-muted-foreground"> · {email.subject}</span>
            </p>
            <span className="shrink-0 rounded-full border border-amber-400 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300">
              Reply needed
            </span>
            <span className="w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
              {formatListTime(email.receivedAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DashboardPage() {
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const summary = useDashboardSummary();
  const sync = useSyncAction();

  // Read the clock once. Calling new Date() during render is flagged as impure.
  const [now] = useState(() => new Date());

  const firstName = me.data?.displayName?.split(" ")[0];
  const interviewsThisWeek =
    summary.data?.upcomingInterviews.filter(
      (i) => new Date(i.eventDate).getTime() - now.getTime() < WEEK_MS,
    ).length ?? 0;

  return (
    <div className="space-y-5 px-10 py-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            {now.toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </p>
          <h1 className="text-[26px] font-semibold tracking-tight">
            {greeting(now.getHours())}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          {summary.data && (
            <p className="text-sm text-muted-foreground">
              {plural(interviewsThisWeek, "interview")} this week and{" "}
              {plural(summary.data.awaitingReply, "email")} waiting for a reply.
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          {sync.blockedReason && (
            <span className="text-xs text-muted-foreground">
              {sync.blockedReason}
            </span>
          )}
          <Button
            disabled={Boolean(sync.blockedReason) || sync.syncing}
            onClick={sync.start}
          >
            {sync.syncing ? "Syncing…" : "Sync now"}
          </Button>
        </div>
      </header>

      {summary.isPending && (
        <div
          aria-busy="true"
          aria-label="Loading dashboard"
          className="space-y-5"
        >
          <div className="grid grid-cols-4 gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
          <Skeleton className="h-48 w-full" />
        </div>
      )}

      {summary.isError && (
        <div className="space-y-3 text-sm" role="alert">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlert className="size-4" /> Can't load the dashboard
          </p>
          <p className="text-muted-foreground">
            {summary.error instanceof ApiError
              ? summary.error.message
              : "Something went wrong"}
          </p>
          <Button variant="outline" size="sm" onClick={() => summary.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {summary.isSuccess && (
        <>
          <div className="grid grid-cols-4 gap-3">
            <Stat
              label="Emails synced"
              value={summary.data.totalEmails}
              hint="in your inbox"
            />
            <Stat
              label="Job-related"
              value={summary.data.jobRelatedEmails}
              hint={
                summary.data.totalEmails > 0
                  ? `${Math.round((summary.data.jobRelatedEmails / summary.data.totalEmails) * 100)}% of inbox`
                  : "nothing synced yet"
              }
            />
            <Stat
              label="Awaiting your reply"
              value={summary.data.awaitingReply}
              hint="emails that need a response"
              warn
            />
            <Stat
              label="Needs review"
              value={summary.data.needsReview}
              hint="low AI confidence"
              warn
            />
          </div>

          <div className="grid grid-cols-[3fr_2fr] gap-5">
            <Panel
              title="Upcoming interviews"
              linkTo="/jobs"
              linkLabel="All jobs"
            >
              <Interviews summary={summary.data} />
            </Panel>
            <Panel title="Pipeline" linkTo="/jobs" linkLabel="View board">
              <Pipeline summary={summary.data} />
            </Panel>
          </div>

          <Panel
            title="Needs your attention"
            linkTo="/inbox"
            linkLabel="Open inbox"
          >
            <Attention />
          </Panel>
        </>
      )}
    </div>
  );
}
