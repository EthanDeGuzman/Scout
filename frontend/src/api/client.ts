import type {
  ApiErrorBody,
  CreateJobBody,
  CreateJobEventBody,
  DashboardSummary,
  Draft,
  Health,
  EmailCategory,
  EmailDetail,
  EmailHtml,
  EmailFilters,
  EmailListItem,
  Job,
  JobDetail,
  JobEvent,
  Me,
  Page,
  Profile,
  PutProfileBody,
  ReplyTone,
  SyncStatus,
  UpdateJobBody,
} from "@/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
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

export const api = {
  me: () => request<Me>("/auth/me"),
  startSync: () => request<SyncStatus>("/sync", { method: "POST" }),
  classifyPending: () =>
    request<{ pending: number }>("/emails/classify-pending", {
      method: "POST",
    }),
  disconnectOutlook: () =>
    request<void>("/auth/microsoft/disconnect", { method: "POST" }),
  health: () => request<Health>("/health"),
  syncStatus: () => request<SyncStatus>("/sync/status"),
  emails: (filters: EmailFilters) =>
    request<Page<EmailListItem>>(`/emails?${toQuery(filters)}`),
  email: (id: string) => request<EmailDetail>(`/emails/${id}`),
  setCategory: (id: string, category: EmailCategory) =>
    request<EmailDetail>(`/emails/${id}/category`, {
      method: "PUT",
      body: JSON.stringify({ category }),
    }),
  createJob: (body: CreateJobBody) =>
    request<Job>("/jobs", { method: "POST", body: JSON.stringify(body) }),
  emailHtml: (id: string) => request<EmailHtml>(`/emails/${id}/html`),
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
  jobs: () => request<Page<Job>>("/jobs?pageSize=100"),
  dashboardSummary: () => request<DashboardSummary>("/dashboard/summary"),
  job: (id: string) => request<JobDetail>(`/jobs/${id}`),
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
  profile: () => request<Profile>("/profile"),
  saveProfile: (body: PutProfileBody) =>
    request<Profile>("/profile", { method: "PUT", body: JSON.stringify(body) }),
  logout: () => request<void>("/auth/logout", { method: "POST" }),
  deleteAccount: () => request<void>("/me", { method: "DELETE" }),
};
