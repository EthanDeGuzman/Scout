import { JOB_STATUSES } from "@/lib/jobStatus";
import type { JobStatus } from "@/types";

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const { label, dot } = JOB_STATUSES[status];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  );
}
