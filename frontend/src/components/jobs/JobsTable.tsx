import { useState } from "react";
import { Link } from "react-router";
import { JobStatusBadge } from "@/components/jobs/JobStatusBadge";
import { formatDate } from "@/lib/format";
import { JobStatusOptions } from "@/components/jobs/JobStatusOptions";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import type { JobListItem, JobStatus } from "@/api/types";

export function JobsTable({ jobs }: { jobs: JobListItem[] }) {
  const [status, setStatus] = useState<JobStatus | "">("");
  const rows = jobs.filter((job) => !status || job.status === status);

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Status</span>
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value as JobStatus | "")}
        >
          <NativeSelectOption value="">All statuses</NativeSelectOption>
          <JobStatusOptions />
        </NativeSelect>
      </label>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Company</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="px-3 py-2 font-medium">Location</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 text-right font-medium">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((job) => (
              <tr key={job.id} className="hover:bg-accent/50">
                <td className="px-3 py-2 font-semibold">
                  <Link
                    to={`/jobs/${job.id}`}
                    className="outline-none hover:underline focus-visible:underline"
                  >
                    {job.companyName}
                  </Link>
                </td>
                <td className="px-3 py-2">{job.jobTitle}</td>
                <td className="px-3 py-2">{job.location ?? "—"}</td>
                <td className="px-3 py-2">
                  <JobStatusBadge status={job.status} />
                </td>
                <td className="px-3 py-2 text-right text-muted-foreground">
                  {formatDate(job.updatedAt ?? job.createdAt)}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-3 py-6 text-center text-muted-foreground"
                >
                  No applications with this status.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
