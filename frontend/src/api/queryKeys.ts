import type { EmailFilters } from "@/api/types";

// Every query key in one place. A key starts with its resource name, so invalidating
// `emails.all` refreshes the list and the open email together.
export const queryKeys = {
  me: ["me"],
  health: ["health"],
  syncStatus: ["sync-status"],
  dashboard: ["dashboard"],
  profile: ["profile"],
  emails: {
    all: ["emails"],
    lists: ["emails", "list"], // every list, whatever its filters
    list: (filters: EmailFilters) => ["emails", "list", filters],
    detail: (id: string) => ["emails", "detail", id],
  },
  // Kept outside "emails" so invalidating emails never re-fetches the HTML from Outlook.
  emailHtml: (id: string) => ["email-html", id],
  drafts: (emailId: string) => ["drafts", emailId],
  jobs: {
    all: ["jobs"],
    list: () => ["jobs", "list"],
    detail: (id: string) => ["jobs", "detail", id],
  },
} as const;
