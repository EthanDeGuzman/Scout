import { DotBadge } from "@/components/shared/DotBadge";
import { JOB_STATUSES } from "@/domain/jobStatus";
import type { JobStatus } from "@/api/types";

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return <DotBadge {...JOB_STATUSES[status]} className="bg-muted" />;
}
