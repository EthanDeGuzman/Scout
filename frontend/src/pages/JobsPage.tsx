import { Plus } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { QueryError } from "@/components/shared/QueryError";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { Skeleton } from "@/components/ui/skeleton";
import { JobsBoard } from "@/components/jobs/JobsBoard";
import { JobsTable } from "@/components/jobs/JobsTable";
import { NewApplicationDialog } from "@/components/jobs/NewApplicationDialog";
import { useJobs } from "@/hooks/jobs";
import { plural } from "@/lib/format";

const VIEWS = [
  { id: "board", label: "Board" },
  { id: "table", label: "Table" },
] as const;

export function JobsPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "table" ? "table" : "board";
  const jobs = useJobs();
  const [creating, setCreating] = useState(false);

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
              {plural(jobs.data.total, "application")}
            </p>
          )}
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus /> New application
        </Button>
      </header>

      <SegmentedControl
        label="View"
        options={VIEWS}
        value={view}
        onChange={setView}
      />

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
        <QueryError
          title="Can't load applications"
          error={jobs.error}
          onRetry={() => jobs.refetch()}
        />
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
        <JobsBoard jobs={jobs.data.data} />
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
