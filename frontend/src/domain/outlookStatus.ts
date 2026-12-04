export const OUTLOOK_STATUS_VALUES = [
  "CONNECTED",
  "NEEDS_RECONNECT",
  "NOT_CONNECTED",
] as const;
export type OutlookStatus = (typeof OUTLOOK_STATUS_VALUES)[number];

// Class names are written out in full so Tailwind can find them at build time.
export const OUTLOOK_STATUSES: Record<
  OutlookStatus,
  { label: string; dot: string }
> = {
  CONNECTED: { label: "Connected", dot: "bg-emerald-500" },
  NEEDS_RECONNECT: { label: "Needs reconnecting", dot: "bg-amber-500" },
  NOT_CONNECTED: { label: "Not connected", dot: "bg-slate-400" },
};
