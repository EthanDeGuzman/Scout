export const CATEGORY_VALUES = [
  "JOB_OPPORTUNITY",
  "INTERVIEW",
  "APPLICATION_UPDATE",
  "PROFESSIONAL",
  "PERSONAL",
  "NEWSLETTER",
  "OTHER",
] as const;
export type EmailCategory = (typeof CATEGORY_VALUES)[number];

// Class names are written out in full so Tailwind can find them at build time.
export const CATEGORIES: Record<EmailCategory, { label: string; dot: string }> =
  {
    JOB_OPPORTUNITY: { label: "Job opportunity", dot: "bg-emerald-500" },
    INTERVIEW: { label: "Interview", dot: "bg-orange-500" },
    APPLICATION_UPDATE: { label: "Application update", dot: "bg-blue-500" },
    PROFESSIONAL: { label: "Professional", dot: "bg-violet-500" },
    PERSONAL: { label: "Personal", dot: "bg-pink-500" },
    NEWSLETTER: { label: "Newsletter", dot: "bg-slate-400" },
    OTHER: { label: "Other", dot: "bg-slate-400" },
  };
