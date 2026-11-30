export enum JobEventType {
  STATUS_CHANGE = 'STATUS_CHANGE',
  INTERVIEW = 'INTERVIEW',
  NOTE = 'NOTE',
}

// What a client may add by hand. STATUS_CHANGE is written only by PATCH.
export const MANUAL_EVENT_TYPES = [
  JobEventType.INTERVIEW,
  JobEventType.NOTE,
] as const;

export type ManualEventType = (typeof MANUAL_EVENT_TYPES)[number];
