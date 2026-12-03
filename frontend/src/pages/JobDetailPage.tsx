import { ArrowLeft, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { JobHistory } from "@/components/JobHistory";
import { JobNotes } from "@/components/JobNotes";
import { ApiError } from "@/api";
import { formatDate } from "@/format";
import { useDeleteJob, useJob, useUpdateJob } from "@/hooks/useJob";
import { JOB_STATUSES } from "@/lib/jobStatus";
import type { JobDetail, JobStatus } from "@/types";

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function JobDetailView({ job }: { job: JobDetail }) {
  const navigate = useNavigate();
  const update = useUpdateJob(job.id);
  const remove = useDeleteJob(job.id);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-5 px-10 py-8">
      <Link
        to="/jobs"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> All jobs
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">
            {job.companyName}
          </h1>
          <p className="text-sm text-muted-foreground">
            {[job.jobTitle, job.location].filter(Boolean).join(" · ")}
          </p>
        </div>
        <select
          aria-label="Status"
          className="h-9 rounded-md border border-input bg-card px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
          value={job.status}
          disabled={update.isPending}
          onChange={(e) =>
            update.mutate({ status: e.target.value as JobStatus })
          }
        >
          {Object.entries(JOB_STATUSES).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-label="Details"
          className="space-y-4 rounded-lg border bg-card p-4 text-sm shadow-xs"
        >
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
            <Detail label="Recruiter">
              {job.recruiterName ?? "Not mentioned"}
              {job.recruiterEmail && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {job.recruiterEmail}
                </span>
              )}
            </Detail>
            <Detail label="Salary">{job.salaryText ?? "Not mentioned"}</Detail>
            <Detail label="Applied">
              {job.appliedAt ? formatDate(job.appliedAt) : "Not yet"}
            </Detail>
            <Detail label="Source email">
              {job.sourceEmailId ? (
                <Link
                  to={`/inbox/${job.sourceEmailId}`}
                  className="text-primary underline"
                >
                  Open source email
                </Link>
              ) : (
                "Added by hand"
              )}
            </Detail>
          </dl>

          <JobNotes job={job} />

          <div className="flex justify-end border-t pt-3">
            <Button variant="destructive" onClick={() => setConfirming(true)}>
              Delete application
            </Button>
          </div>
        </section>

        <JobHistory job={job} />
      </div>

      <ConfirmDialog
        open={confirming}
        title="Delete this application?"
        description={`This removes ${job.companyName} and its history. The email it came from is not touched. This cannot be undone.`}
        confirmLabel="Delete"
        pending={remove.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() =>
          remove.mutate(undefined, { onSuccess: () => navigate("/jobs") })
        }
      />
    </div>
  );
}

export function JobDetailPage() {
  const { id = "" } = useParams();
  const { data: job, isPending, isError, error, refetch } = useJob(id);

  if (isPending) {
    return (
      <div
        className="space-y-4 px-10 py-8"
        aria-busy="true"
        aria-label="Loading application"
      >
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div className="space-y-3 px-10 py-8 text-sm" role="alert">
        <p className="flex items-center gap-2 font-medium">
          <TriangleAlert className="size-4" />{" "}
          {notFound ? "Application not found" : "Can't load this application"}
        </p>
        <p className="text-muted-foreground">
          {error instanceof ApiError ? error.message : "Something went wrong"}
        </p>
        <div className="flex gap-2">
          {!notFound && (
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Try again
            </Button>
          )}
          <Link to="/jobs" className="text-primary underline">
            Back to jobs
          </Link>
        </div>
      </div>
    );
  }

  return <JobDetailView key={job.id} job={job} />;
}
