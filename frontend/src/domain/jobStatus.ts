export const JOB_STATUS_VALUES = [
  "DISCOVERED",
  "INTERESTED",
  "CONTACTED",
  "APPLIED",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "WITHDRAWN",
] as const;
export type JobStatus = (typeof JOB_STATUS_VALUES)[number];

// Class names are written out in full so Tailwind can find them at build time.
export const JOB_STATUSES: Record<JobStatus, { label: string; dot: string }> = {
  DISCOVERED: { label: "Discovered", dot: "bg-slate-400" },
  INTERESTED: { label: "Interested", dot: "bg-slate-400" },
  CONTACTED: { label: "Contacted", dot: "bg-sky-500" },
  APPLIED: { label: "Applied", dot: "bg-blue-500" },
  INTERVIEW: { label: "Interview", dot: "bg-orange-500" },
  OFFER: { label: "Offer", dot: "bg-emerald-500" },
  REJECTED: { label: "Rejected", dot: "bg-slate-300" },
  WITHDRAWN: { label: "Withdrawn", dot: "bg-slate-300" },
};

export const BOARD_COLUMNS: {
  title: string;
  dot: string;
  statuses: JobStatus[];
}[] = [
  {
    title: "Interested",
    dot: "bg-slate-400",
    statuses: ["DISCOVERED", "INTERESTED", "CONTACTED"],
  },
  { title: "Applied", dot: "bg-blue-500", statuses: ["APPLIED"] },
  { title: "Interview", dot: "bg-orange-500", statuses: ["INTERVIEW"] },
  { title: "Offer", dot: "bg-emerald-500", statuses: ["OFFER"] },
  {
    title: "Closed",
    dot: "bg-slate-300",
    statuses: ["REJECTED", "WITHDRAWN"],
  },
];
