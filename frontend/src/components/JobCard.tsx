import { Link } from "react-router";
import { formatInterview, initials, timeAgo } from "@/format";
import { JOB_STATUSES } from "@/lib/jobStatus";
import type { Job } from "@/types";

export function JobCard({
  job,
  nextInterview,
  showStatus,
}: {
  job: Job;
  nextInterview?: string;
  showStatus: boolean;
}) {
  return (
    <Link
      to={`/jobs/${job.id}`}
      className="block space-y-1.5 rounded-lg border bg-card p-3 text-sm shadow-xs outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex items-center gap-2">
        <span
          className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[10px] text-muted-foreground"
          aria-hidden
        >
          {initials(job.companyName, "")}
        </span>
        <span className="truncate font-semibold">{job.companyName}</span>
      </span>
      <span className="block text-muted-foreground">
        {[job.jobTitle, job.location].filter(Boolean).join(" · ")}
      </span>
      {nextInterview && (
        <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
          {formatInterview(nextInterview)}
        </span>
      )}
      <span className="block text-xs text-muted-foreground">
        {showStatus && `${JOB_STATUSES[job.status].label} · `}
        Updated {timeAgo(job.updatedAt ?? job.createdAt)}
      </span>
    </Link>
  );
}
