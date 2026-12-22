import { request } from "../account/api";

export type DashboardStats = {
  users: { total: number; byRole: { USER: number; EMPLOYER: number; ADMIN: number } };
  employers: { total: number; byVerificationStatus: { PENDING: number; APPROVED: number; REJECTED: number; DEACTIVATED: number } };
  internships: {
    total: number;
    active?: number;
    byStatus: { PENDING: number; APPROVED: number; CLOSED: number; REMOVED: number; REJECTED: number; DRAFT: number };
  };
  bookmarks: { total: number };
  reports?: { total: number; byStatus: { OPEN: number; UNDER_REVIEW: number; RESOLVED: number; DISMISSED: number } };
};

export async function getDashboardStats(token: string) {
  return request<{ success: boolean; message: string; stats: DashboardStats }>(
    "/admin/stats",
    "GET",
    undefined,
    token
  );
}


export function formatAdminDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

export function isDeadlineExpired(deadline?: string | null, now = Date.now()): boolean {
  if (!deadline) return false;
  const d = new Date(deadline);
  if (Number.isNaN(d.getTime())) return false;
  // Backend rule: expired when deadline <= now.
  return d.getTime() <= now;
}

export function formatAdminApiError(err: unknown, fallback: string): string {
  const status = (err as { status?: unknown })?.status;
  const raw = err instanceof Error ? err.message : "";
  const msg = typeof raw === "string" ? raw.trim() : "";

  const looksInternal =
    /prisma|sql|database|stack|exception|at\s+\w+\s+\(|\bECONN|\bP\d{4}\b/i.test(msg);

  if (typeof status === "number") {
    if (status === 401) return "Your session has expired. Please sign in again.";
    if (status === 403) return "You do not have permission to perform this action.";
    if (status === 404) return msg && !looksInternal ? msg : fallback;
    if (status === 409) return msg && !looksInternal ? msg : "This action conflicts with the latest data. Please refresh and try again.";
    if (status === 400) return msg && !looksInternal ? msg : fallback;
    if (status >= 500) return fallback;
    return msg && !looksInternal ? msg : fallback;
  }

  // Network/non-API errors: keep generic.
  if (err instanceof TypeError) return "Unable to connect. Please check your connection and try again.";
  return fallback;
}
export function isSafeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function isPhone(value: string) {
  return /^\+?[0-9()[\]\-\s]{7,20}$/.test(value.trim());
}

// Never render arbitrary contact text as a URL.
export function contactHref(value: string): { href: string; label: string; external?: boolean } | null {
  const trimmed = value.trim();
  if (isSafeHttpUrl(trimmed)) return { href: trimmed, label: trimmed, external: true };
  if (isEmail(trimmed)) return { href: `mailto:${trimmed}`, label: trimmed };
  if (isPhone(trimmed)) return { href: `tel:${trimmed.replace(/[^\d+]/g, "")}`, label: trimmed };
  return null;
}

export type VerificationStatus = "PENDING" | "APPROVED" | "REJECTED" | "DEACTIVATED";

export type AdminEmployer = {
  id: number;
  userId: number;
  companyName: string;
  companyAddress: string | null;
  companyWebsite: string | null;
  registrationNumber: string | null;
  verificationStatus: VerificationStatus;
  createdAt: string;
  updatedAt: string;
  user: {
    id: number;
    name: string;
    email: string;
    role: "EMPLOYER";
    isActive: boolean;
    createdAt?: string;
  };
};

export async function getEmployers(token: string, status?: VerificationStatus) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return request<{ success: boolean; message: string; employers: AdminEmployer[] }>(
    `/admin/employers${qs}`,
    "GET",
    undefined,
    token
  );
}

export type CompanyHistoryField = "companyName" | "companyAddress" | "companyWebsite" |
  "contactName" | "registrationNumber" | "verificationStatus";

type CompanyChange = { field: CompanyHistoryField } & (
  | { redacted: true }
  | { redacted?: false; from: string; to: string }
);

export type CompanyHistoryPage = {
  success: true;
  items: { id: number; actorId: number; createdAt: string; changes: CompanyChange[] }[];
  page: number;
  pageSize: number;
  total: number;
};

export function getCompanyHistory(token: string, userId: number, page: number) {
  return request<CompanyHistoryPage>(
    `/admin/employers/${userId}/history?page=${page}&pageSize=10`, "GET", undefined, token
  );
}

export type EmployerVerificationActionResponse = {
  success: boolean;
  message: string;
  employer: AdminEmployer;
  changed: boolean;
};

export async function approveEmployer(token: string, userId: number, reason?: string) {
  return request<EmployerVerificationActionResponse>(
    `/admin/employers/${userId}/approve`,
    "PATCH",
    reason ? { reason } : {},
    token
  );
}

export async function rejectEmployer(token: string, userId: number, reason?: string) {
  return request<EmployerVerificationActionResponse>(
    `/admin/employers/${userId}/reject`,
    "PATCH",
    reason ? { reason } : {},
    token
  );
}

export async function deactivateEmployer(token: string, userId: number, reason: string) {
  return request<EmployerVerificationActionResponse>(
    `/admin/employers/${userId}/deactivate`,
    "PATCH",
    { reason },
    token
  );
}

export async function reactivateEmployer(token: string, userId: number, reason: string) {
  return request<EmployerVerificationActionResponse>(
    `/admin/employers/${userId}/reactivate`,
    "PATCH",
    { reason },
    token
  );
}

export type InternshipStatus = "PENDING" | "APPROVED" | "REJECTED" | "CLOSED" | "REMOVED" | "DRAFT";
export type WorkType = "REMOTE" | "ONSITE";

export type AdminInternship = {
  id: number;
  title: string;
  companyName: string;
  // DRAFT rows may omit these; non-draft rows are complete in the database.
  location: string | null;
  workType: WorkType | null;
  noExperienceRequired: boolean;
  description: string | null;
  requirements: string | null;
  sourceUrl: string | null;
  deadline: string | null;
  status: InternshipStatus;
  version: number;
  employerId: number | null;
  createdAt: string;
  updatedAt: string;
};

export async function getInternships(token: string, status?: InternshipStatus) {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return request<{ success: boolean; message: string; internships: AdminInternship[] }>(
    `/admin/internships${qs}`,
    "GET",
    undefined,
    token
  );
}

export async function rejectInternship(token: string, id: number, reason?: string) {
  return request<{ success: boolean; message: string; internship: AdminInternship }>(
    `/admin/internships/${id}/reject`,
    "PATCH",
    reason ? { reason } : {},
    token
  );
}

export async function closeInternship(token: string, id: number, reason?: string) {
  return request<{ success: boolean; message: string; internship: AdminInternship }>(
    `/admin/internships/${id}/close`,
    "PATCH",
    reason ? { reason } : {},
    token
  );
}

// Prepared for future Person 4 integration only. Do not enable in the UI yet.
export async function approveInternship(token: string, id: number, reason?: string) {
  return request<{ success: boolean; message: string; internship: AdminInternship }>(
    `/admin/internships/${id}/approve`,
    "PATCH",
    reason ? { reason } : {},
    token
  );
}

export type CuratedInternshipInput = {
  title: string;
  companyName: string;
  location: string;
  workType: WorkType;
  noExperienceRequired: boolean;
  description: string;
  requirements: string;
  sourceUrl: string;
  applicationLinkOrContact: string;
  deadline: string; // ISO string
};

export type CreateCuratedInternshipResponse = {
  success: boolean;
  message: string;
  code?: "VALIDATION_ERROR" | "DUPLICATE" | "SCHEMA_BLOCKED" | "PUBLICATION_BLOCKED";
  internship?: AdminInternship;
};

// Prepared for when shared schema/ownership contract is confirmed.
// Do not call while backend returns SCHEMA_BLOCKED for curated persistence.
export async function createCuratedInternship(token: string, payload: CuratedInternshipInput) {
  return request<CreateCuratedInternshipResponse>(
    "/admin/internships",
    "POST",
    payload,
    token
  );
}

export type ReportStatus = "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "DISMISSED";

export type ReportUser = {
  id: number;
  name: string | null;
  email?: string;
  role?: string;
};

export type ReportInternship = {
  id: number;
  title: string;
  companyName: string;
  location?: string;
  workType?: WorkType;
  status: string;
  deadline: string | null;
  sourceUrl: string | null;
};

export type AdminReport = {
  id: number;
  internshipId: number;
  reporterId: number;
  reason: string;
  status: ReportStatus;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  resolvedByAdminId: number | null;
  internship: ReportInternship | null;
  reporter: ReportUser | null;
  resolvedByAdmin: ReportUser | null;
};

export type ReportsListResponse = {
  success: boolean;
  message: string;
  items: AdminReport[];
  total: number;
  page: number;
  pageSize: number;
};

export async function getReports(
  token: string,
  params: { status?: ReportStatus; page?: number; pageSize?: number } = {}
) {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<ReportsListResponse>(`/admin/reports${suffix}`, "GET", undefined, token);
}

export async function getReportById(token: string, id: number) {
  return request<{ success: boolean; message: string; report: AdminReport }>(
    `/admin/reports/${id}`,
    "GET",
    undefined,
    token
  );
}

export async function resolveReport(token: string, id: number, resolutionNote: string) {
  return request<{ success: boolean; message: string; report: AdminReport; code?: string }>(
    `/admin/reports/${id}/resolve`,
    "PATCH",
    { resolutionNote },
    token
  );
}

export type ModerationActionType =
  | "APPROVE_EMPLOYER"
  | "REJECT_EMPLOYER"
  | "DEACTIVATE_EMPLOYER"
  | "REACTIVATE_EMPLOYER"
  | "APPROVE_INTERNSHIP"
  | "REJECT_INTERNSHIP"
  | "CLOSE_INTERNSHIP"
  | "CREATE_INTERNSHIP"
  | "RESOLVE_REPORT"
  | "DISMISS_REPORT";

export type ModerationTargetType = "EMPLOYER" | "INTERNSHIP" | "REPORT";

export function moderationActionLabel(action: ModerationActionType) {
  const labels: Record<ModerationActionType, string> = {
    APPROVE_EMPLOYER: "Employer approved",
    REJECT_EMPLOYER: "Employer rejected",
    DEACTIVATE_EMPLOYER: "Employer deactivated",
    REACTIVATE_EMPLOYER: "Employer reactivated",
    APPROVE_INTERNSHIP: "Internship approved",
    REJECT_INTERNSHIP: "Internship rejected",
    CLOSE_INTERNSHIP: "Internship closed",
    CREATE_INTERNSHIP: "Internship created",
    RESOLVE_REPORT: "Report resolved",
    DISMISS_REPORT: "Report dismissed",
  };
  return labels[action] ?? "Unknown action";
}

export type ModerationLogAdmin = {
  id: number;
  name: string | null;
  email?: string;
  role?: string;
};

export type AdminModerationLog = {
  id: number;
  adminId: number;
  actionType: ModerationActionType;
  targetType: ModerationTargetType;
  targetId: number;
  previousStatus: string | null;
  newStatus: string | null;
  reason: string | null;
  createdAt: string;
  admin: ModerationLogAdmin | null;
};

export type ModerationLogsResponse = {
  success: boolean;
  message: string;
  items: AdminModerationLog[];
  total: number;
  page: number;
  pageSize: number;
};

export async function getModerationLogs(
  token: string,
  params: { actionType?: ModerationActionType; targetType?: ModerationTargetType; page?: number; pageSize?: number } = {}
) {
  const qs = new URLSearchParams();
  if (params.actionType) qs.set("actionType", params.actionType);
  if (params.targetType) qs.set("targetType", params.targetType);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return request<ModerationLogsResponse>(`/admin/moderation-logs${suffix}`, "GET", undefined, token);
}
