import { Plus, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { JobsBoard } from "@/components/JobsBoard";
import { JobsTable } from "@/components/JobsTable";
import { NewApplicationDialog } from "@/components/NewApplicationDialog";
import { ApiError } from "@/api";
import { useDashboardSummary } from "@/hooks/useDashboardSummary";
import { useJobs } from "@/hooks/useJobs";

const VIEWS = [
  { id: "board", label: "Board" },
  { id: "table", label: "Table" },
] as const;

export function JobsPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "table" ? "table" : "board";
  const jobs = useJobs();
  const summary = useDashboardSummary();
  const [creating, setCreating] = useState(false);

  // Earliest upcoming interview per job. If the summary fails, the cards just have no interview chip.
  const nextInterviews = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of summary.data?.upcomingInterviews ?? []) {
      const current = map.get(item.jobId);
      if (!current || item.eventDate < current)
        map.set(item.jobId, item.eventDate);
    }
    return map;
  }, [summary.data]);

  function setView(next: "board" | "table") {
    setParams((prev) => {
      const copy = new URLSearchParams(prev);
      if (next === "table") copy.set("view", "table");
      else copy.delete("view");
      return copy;
    });
  }

  return (
    <div className="space-y-5 px-10 py-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight">Jobs</h1>
          {jobs.data && (
            <p className="text-sm text-muted-foreground">
              {jobs.data.total} application{jobs.data.total === 1 ? "" : "s"}
            </p>
          )}
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus /> New application
        </Button>
      </header>

      <div
        className="inline-flex gap-1 rounded-lg bg-muted p-1"
        role="group"
        aria-label="View"
      >
        {VIEWS.map((v) => (
          <Button
            key={v.id}
            size="sm"
            variant={view === v.id ? "outline" : "ghost"}
            aria-pressed={view === v.id}
            onClick={() => setView(v.id)}
          >
            {v.label}
          </Button>
        ))}
      </div>

      {jobs.isPending && (
        <div
          className="grid grid-cols-5 gap-3"
          aria-busy="true"
          aria-label="Loading applications"
        >
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      )}

      {jobs.isError && (
        <div className="space-y-3 text-sm" role="alert">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlert className="size-4" /> Can't load applications
          </p>
          <p className="text-muted-foreground">
            {jobs.error instanceof ApiError
              ? jobs.error.message
              : "Something went wrong"}
          </p>
          <Button variant="outline" size="sm" onClick={() => jobs.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {jobs.isSuccess && jobs.data.data.length === 0 && (
        <div className="space-y-1 rounded-lg border bg-card p-8 text-center text-sm">
          <p className="font-medium">No applications yet</p>
          <p className="text-muted-foreground">
            Add one from an email in your inbox, or create it by hand.
          </p>
        </div>
      )}

      {jobs.isSuccess && jobs.data.data.length > 0 && view === "board" && (
        <JobsBoard jobs={jobs.data.data} nextInterviews={nextInterviews} />
      )}
      {jobs.isSuccess && jobs.data.data.length > 0 && view === "table" && (
        <JobsTable jobs={jobs.data.data} />
      )}

      <NewApplicationDialog
        open={creating}
        onClose={() => setCreating(false)}
      />
    </div>
  );
}
