import { Link } from "react-router";
import { Avatar } from "@/components/shared/Avatar";
import { formatInterview, timeAgo } from "@/lib/format";
import { JOB_STATUSES } from "@/domain/jobStatus";
import type { JobListItem } from "@/api/types";

export function JobCard({
  job,
  showStatus,
}: {
  job: JobListItem;
  showStatus: boolean;
}) {
  return (
    <Link
      to={`/jobs/${job.id}`}
      className="block space-y-1.5 rounded-lg border bg-card p-3 text-sm shadow-xs outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex items-center gap-2">
        <Avatar name={job.companyName} className="size-6 text-[10px]" />
        <span className="truncate font-semibold">{job.companyName}</span>
      </span>
      <span className="block text-muted-foreground">
        {[job.jobTitle, job.location].filter(Boolean).join(" · ")}
      </span>
      {job.nextInterviewAt && (
        <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-400/20 dark:text-amber-200">
          {formatInterview(job.nextInterviewAt)}
        </span>
      )}
      <span className="block text-xs text-muted-foreground">
        {showStatus && `${JOB_STATUSES[job.status].label} · `}
        Updated {timeAgo(job.updatedAt ?? job.createdAt)}
      </span>
    </Link>
  );
}
