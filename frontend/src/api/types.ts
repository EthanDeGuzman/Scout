export type AuthMode = "demo" | "microsoft";
export type OutlookStatus = "CONNECTED" | "NEEDS_RECONNECT" | "NOT_CONNECTED";

export interface Me {
  id: string;
  email: string;
  displayName: string | null;
  authMode: AuthMode;
  outlookStatus: OutlookStatus;
}

export type AiHealth = "up" | "down" | "model_missing";

export interface Health {
  status: "ok";
  database: "up";
  ai: AiHealth;
}

export interface SyncStatus {
  status: "SUCCESS" | "FAILED" | "RUNNING" | "NEVER";
  lastSyncedAt: string | null;
  lastError: string | null;
  lastErrorCode: string | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown };
}

export type EmailCategory =
  | "JOB_OPPORTUNITY"
  | "INTERVIEW"
  | "APPLICATION_UPDATE"
  | "PROFESSIONAL"
  | "PERSONAL"
  | "NEWSLETTER"
  | "OTHER";

export type ProcessingStatus =
  "PENDING" | "PROCESSING" | "CLASSIFIED" | "FAILED";

export interface EmailListItem {
  id: string;
  subject: string;
  senderName: string | null;
  senderAddress: string;
  receivedAt: string;
  isRead: boolean;
  processingStatus: ProcessingStatus;
  category: EmailCategory | null;
  requiresAction: boolean | null;
  needsReview: boolean | null;
  confidence: number | null;
}

export interface EmailHtml {
  html: string | null;
}

export interface Page<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface ExtractedDetails {
  company: string | null;
  jobTitle: string | null;
  location: string | null;
  salary: string | null;
  recruiterName: string | null;
}

export interface EmailDetail extends EmailListItem {
  toAddresses: string | null;
  bodyText: string;
  reason: string | null;
  extracted: ExtractedDetails | null;
  lastError: string | null;
}

export interface EmailFilters {
  page: number;
  category?: EmailCategory;
  requiresAction?: boolean;
  needsReview?: boolean;
  q?: string;
}

export type JobStatus =
  | "DISCOVERED"
  | "INTERESTED"
  | "CONTACTED"
  | "APPLIED"
  | "INTERVIEW"
  | "OFFER"
  | "REJECTED"
  | "WITHDRAWN";

export interface Job {
  id: string;
  sourceEmailId: string | null;
  companyName: string;
  jobTitle: string;
  location: string | null;
  salaryText: string | null;
  recruiterName: string | null;
  recruiterEmail: string | null;
  status: JobStatus;
  notes: string | null;
  appliedAt: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface CreateJobBody {
  companyName: string;
  jobTitle: string;
  location?: string;
  salaryText?: string;
  recruiterName?: string;
  recruiterEmail?: string;
  status?: JobStatus;
  notes?: string;
  appliedAt?: string;
  sourceEmailId?: string;
}

export type ReplyTone =
  "PROFESSIONAL" | "FRIENDLY" | "ENTHUSIASTIC" | "CONCISE";
export type DraftStatus = "DRAFT" | "SAVED_TO_OUTLOOK";

export interface Draft {
  id: string;
  emailId: string;
  tone: ReplyTone;
  generatedBody: string;
  editedBody: string | null;
  status: DraftStatus;
  graphDraftId: string | null;
  modelName: string;
  promptVersion: string;
  durationMs: number;
  createdAt: string;
  updatedAt: string | null;
}

export type JobEventType = "STATUS_CHANGE" | "INTERVIEW" | "NOTE";

export interface UpcomingInterview {
  eventId: string;
  jobId: string;
  companyName: string;
  jobTitle: string;
  description: string;
  eventDate: string;
}

export interface RecentEvent {
  eventId: string;
  jobId: string;
  companyName: string;
  jobTitle: string;
  eventType: JobEventType;
  description: string;
  createdAt: string;
}

export interface DashboardSummary {
  totalEmails: number;
  jobRelatedEmails: number;
  awaitingReply: number;
  needsReview: number;
  applicationsByStatus: { status: JobStatus; count: number }[];
  upcomingInterviews: UpcomingInterview[];
  recentEvents: RecentEvent[];
}

export interface JobEvent {
  id: string;
  eventType: JobEventType;
  description: string;
  eventDate: string;
  createdAt: string;
}

export interface JobDetail extends Job {
  events: JobEvent[];
}

export interface UpdateJobBody {
  status?: JobStatus;
  notes?: string | null;
}

export interface CreateJobEventBody {
  eventType: "INTERVIEW" | "NOTE";
  description: string;
  eventDate?: string;
}

export interface Profile {
  id: string;
  fullName: string;
  currentTitle: string;
  yearsExperience: number;
  summary: string;
  skills: string[];
  preferredTitles: string[];
  preferredLocations: string[];
  preferredTone: ReplyTone;
  updatedAt: string;
}

export type PutProfileBody = Omit<Profile, "id" | "updatedAt">;
