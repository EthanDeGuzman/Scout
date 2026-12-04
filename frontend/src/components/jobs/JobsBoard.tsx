import { JobCard } from "@/components/jobs/JobCard";
import { StatusDot } from "@/components/shared/StatusDot";
import { BOARD_COLUMNS } from "@/domain/jobStatus";
import type { JobListItem } from "@/api/types";

const lastChange = (job: JobListItem) => job.updatedAt ?? job.createdAt;

export function JobsBoard({ jobs }: { jobs: JobListItem[] }) {
  return (
    <div className="overflow-x-auto pb-2">
      <div className="grid min-w-[62rem] grid-cols-5 gap-3">
        {BOARD_COLUMNS.map((column) => {
          const cards = jobs
            .filter((job) => column.statuses.includes(job.status))
            .sort((a, b) => lastChange(b).localeCompare(lastChange(a)));
          return (
            <section
              key={column.title}
              aria-label={column.title}
              className="space-y-2 rounded-xl bg-muted/60 p-2"
            >
              <h2 className="flex items-center gap-2 px-1 text-xs font-semibold text-muted-foreground">
                <StatusDot color={column.dot} />
                {column.title}
                <span className="ml-auto">{cards.length}</span>
              </h2>
              {cards.length === 0 ? (
                <p className="px-1 py-2 text-xs text-muted-foreground">None</p>
              ) : (
                <ul className="space-y-2">
                  {cards.map((job) => (
                    <li key={job.id}>
                      <JobCard
                        job={job}
                        showStatus={column.statuses.length > 1}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
