import { StatusDot } from "@/components/shared/StatusDot";
import { JOB_STATUS_VALUES, JOB_STATUSES } from "@/domain/jobStatus";
import type { DashboardSummary } from "@/api/types";

// How many applications are at each status, as a bar and a list.
export function Pipeline({ summary }: { summary: DashboardSummary }) {
  const rows = JOB_STATUS_VALUES.map((status) => ({
    status,
    count:
      summary.applicationsByStatus.find((s) => s.status === status)?.count ?? 0,
  })).filter((r) => r.count > 0);
  const total = rows.reduce((sum, r) => sum + r.count, 0);

  if (total === 0) {
    return (
      <p className="py-4 text-sm text-muted-foreground">No applications yet.</p>
    );
  }

  return (
    <div className="space-y-4">
      <div
        role="img"
        aria-label={rows
          .map((r) => `${JOB_STATUSES[r.status].label} ${r.count}`)
          .join(", ")}
        className="flex h-2 gap-px overflow-hidden rounded-full"
      >
        {rows.map((r) => (
          <span
            key={r.status}
            className={JOB_STATUSES[r.status].dot}
            style={{ width: `${(r.count / total) * 100}%` }}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.status} className="flex items-center gap-2">
            <StatusDot color={JOB_STATUSES[r.status].dot} />
            <span className="flex-1">{JOB_STATUSES[r.status].label}</span>
            <span className="font-semibold tabular-nums">{r.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
