import { useState } from "react";
import { NeedsAttention } from "@/components/dashboard/NeedsAttention";
import { Panel } from "@/components/dashboard/Panel";
import { Pipeline } from "@/components/dashboard/Pipeline";
import { Stat } from "@/components/dashboard/Stat";
import { UpcomingInterviews } from "@/components/dashboard/UpcomingInterviews";
import { QueryError } from "@/components/shared/QueryError";
import { SyncButton } from "@/components/shared/SyncButton";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/account";
import { useDashboardSummary } from "@/hooks/dashboard";
import { plural } from "@/lib/format";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardPage() {
  const me = useMe();
  const summary = useDashboardSummary();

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
        <SyncButton showReason />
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
        <QueryError
          title="Can't load the dashboard"
          error={summary.error}
          onRetry={() => summary.refetch()}
        />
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
              <UpcomingInterviews summary={summary.data} />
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
            <NeedsAttention />
          </Panel>
        </>
      )}
    </div>
  );
}
