import { downloadAuthorizedFile, request } from "../account/api";

export type ApplicationStatus = "SUBMITTED" | "SELECTED" | "REJECTED";

export const APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  "SUBMITTED",
  "SELECTED",
  "REJECTED",
];

export const APPLICATION_STATUS_META: Record<
  ApplicationStatus,
  { label: string; badgeClass: string }
> = {
  SUBMITTED: {
    label: "Submitted",
    badgeClass: "bg-blue-50 text-blue-800",
  },
  SELECTED: {
    label: "Selected",
    badgeClass: "bg-emerald-50 text-emerald-800",
  },
  REJECTED: {
    label: "Rejected",
    badgeClass: "bg-red-50 text-red-800",
  },
};

export const MAX_COVER_NOTE_LENGTH = 2000;

export type ApplicationInternshipSummary = {
  id: number;
  title: string;
  companyName: string;
  location: string | null;
  workType: "REMOTE" | "ONSITE" | null;
  deadline: string | null;
  status: string;
  displayStatus?: string;
};

export type ApplicationDetail = {
  id: number;
  internshipId: number;
  status: ApplicationStatus;
  coverNote: string | null;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string | null;
  applicantUniversity: string | null;
  applicantMajor: string | null;
  applicantBio: string | null;
  applicantSkills: string[];
  applicantResumeUrl: string | null;
  cvOriginalName: string;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  internship?: ApplicationInternshipSummary;
};

export type EmployerApplicantListItem = {
  id: number;
  status: ApplicationStatus;
  applicantName: string;
  applicantEmail: string;
  applicantUniversity?: string | null;
  applicantSkills?: string[];
  cvOriginalName: string;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationsPageResponse = {
  success: true;
  items: ApplicationDetail[];
  total: number;
  page: number;
  pageSize: number;
};

export type EmployerApplicantsPageResponse = {
  applicantCount?: number;
  success: true;
  internship: ApplicationInternshipSummary;
  items: EmployerApplicantListItem[];
  total: number;
  page: number;
  pageSize: number;
};

export type EmployerApplicantDetailResponse = {
  success: true;
  internship: ApplicationInternshipSummary;
  application: ApplicationDetail;
};

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Yangon",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatApplicationDate(value?: string | null): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return dateTimeFormatter.format(parsed) + " MMT";
}

export function safeHttpUrl(value?: string | null): string | undefined {
  if (!value || !/^https?:\/\/[^\s\\]+$/i.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return value;
  } catch {
    return;
  }
}

export function formatWorkType(value?: string | null): string {
  if (value === "REMOTE") return "Remote";
  if (value === "ONSITE") return "Onsite";
  return "";
}

export async function findMyApplicationForInternship(
  token: string,
  internshipId: number
): Promise<{ id: number; status: ApplicationStatus } | null> {
  let page = 1;
  while (page <= 10) {
    const result = await request<ApplicationsPageResponse>(
      `/applications?page=${page}`,
      "GET",
      undefined,
      token
    );
    const match = result.items.find((item) => item.internshipId === internshipId);
    if (match) {
      return { id: match.id, status: match.status };
    }
    if (page * result.pageSize >= result.total || result.items.length === 0) {
      return null;
    }
    page += 1;
  }
  return null;
}

export async function loadMyApplicationMap(
  token: string
): Promise<Map<number, { id: number; status: ApplicationStatus }>> {
  const map = new Map<number, { id: number; status: ApplicationStatus }>();
  let page = 1;
  while (page <= 10) {
    const result = await request<ApplicationsPageResponse>(
      `/applications?page=${page}`,
      "GET",
      undefined,
      token
    );
    for (const item of result.items) {
      map.set(item.internshipId, { id: item.id, status: item.status });
    }
    if (page * result.pageSize >= result.total || result.items.length === 0) {
      break;
    }
    page += 1;
  }
  return map;
}

export function submitApplication(
  token: string,
  payload: { internshipId: number; coverNote?: string }
) {
  return request<{ success: true; application: ApplicationDetail }>(
    "/applications",
    "POST",
    payload,
    token
  );
}

export function downloadMyApplicationCv(
  token: string,
  applicationId: number,
  filename = "CV.pdf"
) {
  return downloadAuthorizedFile(`/applications/${applicationId}/cv`, filename, token);
}

export function downloadEmployerApplicantCv(
  token: string,
  internshipId: number,
  applicationId: number,
  filename = "CV.pdf"
) {
  return downloadAuthorizedFile(
    `/employer/internships/${internshipId}/applicants/${applicationId}/cv`,
    filename,
    token
  );
}

export function updateApplicantStatus(
  token: string,
  internshipId: number,
  applicationId: number,
  status: "SELECTED" | "REJECTED"
) {
  return request<{ success: true; application: ApplicationDetail }>(
    `/employer/internships/${internshipId}/applicants/${applicationId}/status`,
    "PATCH",
    { status },
    token
  );
}
