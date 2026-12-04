import { Link } from "react-router";
import { formatInterview } from "@/lib/format";
import type { DashboardSummary } from "@/api/types";

export function UpcomingInterviews({ summary }: { summary: DashboardSummary }) {
  if (summary.upcomingInterviews.length === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">
        No interviews scheduled. Add one from a job's page.
      </p>
    );
  }
  return (
    <ul className="divide-y">
      {summary.upcomingInterviews.map((item) => (
        <li key={item.eventId}>
          <Link
            to={`/jobs/${item.jobId}`}
            className="flex items-start justify-between gap-4 py-3 hover:bg-muted/50"
          >
            <div className="min-w-0">
              <p className="truncate">
                <span className="font-medium">{item.companyName}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {item.jobTitle}
                </span>
              </p>
              <p className="truncate text-sm text-muted-foreground">
                {item.description}
              </p>
            </div>
            <time
              dateTime={item.eventDate}
              className="shrink-0 text-xs text-muted-foreground tabular-nums"
            >
              {formatInterview(item.eventDate)}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
