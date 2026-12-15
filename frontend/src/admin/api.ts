import { request } from "../account/api";

export type DashboardStats = {
  users: { total: number; byRole: { USER: number; EMPLOYER: number; ADMIN: number } };
  employers: { total: number; byVerificationStatus: { PENDING: number; APPROVED: number; REJECTED: number } };
  internships: {
    total: number;
    active?: number;
    byStatus: { PENDING: number; APPROVED: number; CLOSED: number; REMOVED: number; REJECTED: number };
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

export type VerificationStatus = "PENDING" | "APPROVED" | "REJECTED";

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

export async function approveEmployer(token: string, userId: number, reason?: string) {
  return request<{ success: boolean; message: string; employer: AdminEmployer; changed?: boolean }>(
    `/admin/employers/${userId}/approve`,
    "PATCH",
    reason ? { reason } : {},
    token
  );
}

export async function rejectEmployer(token: string, userId: number, reason?: string) {
  return request<{ success: boolean; message: string; employer: AdminEmployer; changed?: boolean }>(
    `/admin/employers/${userId}/reject`,
    "PATCH",
    reason ? { reason } : {},
    token
  );
}

export type InternshipStatus = "PENDING" | "APPROVED" | "REJECTED" | "CLOSED" | "REMOVED";
export type WorkType = "REMOTE" | "ONSITE";

export type AdminInternship = {
  id: number;
  title: string;
  companyName: string;
  location: string;
  workType: WorkType;
  noExperienceRequired: boolean;
  description: string;
  requirements: string;
  sourceUrl: string | null;
  deadline: string;
  status: InternshipStatus;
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
