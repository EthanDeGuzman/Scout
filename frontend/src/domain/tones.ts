export const TONE_VALUES = [
  "PROFESSIONAL",
  "FRIENDLY",
  "ENTHUSIASTIC",
  "CONCISE",
] as const;
export type ReplyTone = (typeof TONE_VALUES)[number];

export const TONES: Record<ReplyTone, { label: string }> = {
  PROFESSIONAL: { label: "Professional" },
  FRIENDLY: { label: "Friendly" },
  ENTHUSIASTIC: { label: "Enthusiastic" },
  CONCISE: { label: "Concise" },
};
