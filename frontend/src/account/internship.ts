export const badges = {
  APPROVED: ["Approved", "bg-emerald-50 text-emerald-800"],
  DRAFT: ["Draft", "bg-blue-50 text-blue-800"],
  PENDING: ["Pending review", "bg-amber-50 text-amber-800"],
  EXPIRED: ["Expired", "bg-rose-50 text-rose-800"],
  REJECTED: ["Rejected", "bg-red-50 text-red-800"],
  CLOSED: ["Closed", "bg-slate-100 text-slate-700"],
  REMOVED: ["Removed", "bg-slate-100 text-slate-700"],
} as const;

export const base = "/employer/internships";

export type Listing = {
  applicantCount?: number;
  id: number;
  title: string;
  status: keyof typeof badges;
  displayStatus: keyof typeof badges;
  actions: string[];
  version: number;
  location: string | null;
  workType: "REMOTE" | "ONSITE" | null;
  deadline: string | null;
  createdAt: string;
};

export type Detail = Listing & {
  description: string | null;
  requirements: string | null;
  companyName: string;
};

export type Result = { internship: Detail };

export const secondary = "rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

