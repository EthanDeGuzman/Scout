import type {
  ApiErrorBody,
  CreateJobBody,
  CreateJobEventBody,
  DashboardSummary,
  Draft,
  Health,
  EmailCategory,
  ErrorCode,
  EmailDetail,
  EmailHtml,
  EmailFilters,
  EmailListItem,
  Job,
  JobListItem,
  JobDetail,
  JobEvent,
  Me,
  Page,
  Profile,
  PutProfileBody,
  ReplyTone,
  SyncStatus,
  UpdateJobBody,
} from "@/api/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    details: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// The message to show for a failed request: the server's own text, or `fallback` for anything else.
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      credentials: "include",
      ...init,
      headers: init.body
        ? { "Content-Type": "application/json", ...init.headers }
        : init.headers,
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the Scout API", null);
  }

  if (!res.ok) {
    const body = (await res
      .json()
      .catch(() => null)) as Partial<ApiErrorBody> | null;
    // The dev proxy answers 502/503/504 with a plain, non-JSON body when the backend is down.
    const unreachable = !body?.error && [502, 503, 504].includes(res.status);
    throw new ApiError(
      res.status,
      body?.error?.code ?? (unreachable ? "UNREACHABLE" : "UNKNOWN"),
      body?.error?.message ??
        (unreachable
          ? "Can't reach the Scout API. Is the backend running?"
          : res.statusText || "Request failed"),
      body?.error?.details ?? null,
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function toQuery(filters: EmailFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

// Sign-in is a browser redirect to Microsoft, so this is a link to follow, not a fetch.
export const MICROSOFT_LOGIN_URL = "/api/v1/auth/microsoft/login";

// The largest page size the API accepts.
export const JOBS_PAGE_SIZE = 100;

export const api = {
  // Account
  me: () => request<Me>("/auth/me"),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  deleteAccount: () => request<void>("/me", { method: "DELETE" }),
  health: () => request<Health>("/health"),

  // Outlook and sync
  disconnectOutlook: () =>
    request<void>("/auth/microsoft/disconnect", { method: "POST" }),
  syncStatus: () => request<SyncStatus>("/sync/status"),
  startSync: () => request<SyncStatus>("/sync", { method: "POST" }),

  // Emails
  emails: (filters: EmailFilters) =>
    request<Page<EmailListItem>>(`/emails?${toQuery(filters)}`),
  email: (id: string) => request<EmailDetail>(`/emails/${id}`),
  emailHtml: (id: string) => request<EmailHtml>(`/emails/${id}/html`),
  setCategory: (id: string, category: EmailCategory) =>
    request<EmailDetail>(`/emails/${id}/category`, {
      method: "PUT",
      body: JSON.stringify({ category }),
    }),
  classifyPending: () =>
    request<{ pending: number }>("/emails/classify-pending", {
      method: "POST",
    }),

  // Reply drafts
  drafts: (emailId: string) => request<Draft[]>(`/emails/${emailId}/drafts`),
  generateDraft: (emailId: string, tone: ReplyTone) =>
    request<Draft>(`/emails/${emailId}/drafts`, {
      method: "POST",
      body: JSON.stringify({ tone }),
    }),
  updateDraft: (id: string, editedBody: string) =>
    request<Draft>(`/drafts/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ editedBody }),
    }),
  saveDraftToOutlook: (id: string) =>
    request<Draft>(`/drafts/${id}/save-to-outlook`, { method: "POST" }),

  // Jobs
  jobs: (page: number) =>
    request<Page<JobListItem>>(`/jobs?pageSize=${JOBS_PAGE_SIZE}&page=${page}`),
  job: (id: string) => request<JobDetail>(`/jobs/${id}`),
  createJob: (body: CreateJobBody) =>
    request<Job>("/jobs", { method: "POST", body: JSON.stringify(body) }),
  updateJob: (id: string, body: UpdateJobBody) =>
    request<JobDetail>(`/jobs/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteJob: (id: string) => request<void>(`/jobs/${id}`, { method: "DELETE" }),
  createJobEvent: (id: string, body: CreateJobEventBody) =>
    request<JobEvent>(`/jobs/${id}/events`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Dashboard and profile
  dashboardSummary: () => request<DashboardSummary>("/dashboard/summary"),
  profile: () => request<Profile>("/profile"),
  saveProfile: (body: PutProfileBody) =>
    request<Profile>("/profile", { method: "PUT", body: JSON.stringify(body) }),
};
