import { Link } from "react-router-dom";
import {
  Building2,
  Clock3,
  CircleCheck,
  CircleX,
  CircleHelp,
  KeyRound,
  ChevronRight,
} from "lucide-react";

import { useEffect, useRef, useState } from "react";
import { request, type Session } from "./api";
import EmployerDashboard, { type Dashboard } from "./EmployerDashboard";
import CompanyEditor, { type Company } from "./CompanyEditor";

type Props = {
  token: string;
  user: Session["user"];
  page: "dashboard" | "company" | "company/edit" | "settings";
};

const verification = {
  PENDING: {
    title: "Under review",
    description:
      "You can save private drafts while your company is under review. Approval is required to submit an internship.",
    icon: Clock3,
    color: "text-amber-700",
  },

  APPROVED: {
    title: "Verified",
    description:
      "Your company can submit internships for review.",
    icon: CircleCheck,
    color: "text-emerald-700",
  },

  REJECTED: {
    title: "Company not verified",
    description:
      "You can save drafts. Correct your company details and resubmit for verification before posting.",
    icon: CircleX,
    color: "text-red-700",
  },

  DEACTIVATED: {
    title: "Recruitment paused",
    description: "An administrator deactivated your company. Contact InternHub to restore recruitment access.",
    icon: CircleX,
    color: "text-red-700",
  },
  UNKNOWN: {
    title: "Verification unavailable",
    description:
      "Refresh your company details to check your verification status.",
    icon: CircleHelp,
    color: "text-slate-700",
  },
};

export default function EmployerStatus({
  token,
  user,
  page,
}: Props) {

  const dashboard = page === "dashboard";
  const [data, setData] = useState<Company | Dashboard | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const revision = useRef(0);

  useEffect(() => {
    let disposed = false;
    async function refresh() {
      const current = ++revision.current;
      try {
        const result = dashboard
          ? await request<Dashboard>("/employer/dashboard", "GET", undefined, token)
          : (await request<{ profile: Company }>("/employer/profile", "GET", undefined, token)).profile;
        if (!disposed && current === revision.current) {
          setData(result);
          setFailed(false);
        }
      } catch {
        if (!disposed && current === revision.current) setFailed(true);
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      disposed = true;
      window.removeEventListener("focus", refresh);
    };
  }, [token, retry, dashboard, page]);

  const retryButton = (
    <button className="link mt-2" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>Retry</button>
  );
  if (failed && (!data || page !== "company/edit")) {
    return (
      <section className="card">
        <p role="alert">Unable to load {dashboard ? "dashboard" : "company details"}.</p>
        {retryButton}
      </section>
    );
  }
  if (!data) return <p role="status">{dashboard ? "Loading dashboard..." : "Loading company details..."}</p>;

  if (page === "settings" && "contactName" in data) {
    return (
      <section className="card max-w-2xl">
        <dl className="grid gap-5 wrap-anywhere">
          <div><dt className="text-sm text-slate-500">Contact name</dt>
            <dd className="mt-1 font-semibold">{data.contactName}</dd></div>
          <div><dt className="text-sm text-slate-500">Work email</dt>
            <dd className="mt-1 font-semibold">{user.email}</dd></div>
        </dl>
        <Link className="mt-7 flex items-center gap-3 border-t border-slate-200 pt-5 font-semibold text-blue-700" to="/change-password">
          <KeyRound size={19} />Change password<ChevronRight className="ml-auto" size={18} />
        </Link>
      </section>
    );
  }

  const status = data.verificationStatus;
  const known = status === "PENDING" || status === "APPROVED" ||
    status === "DEACTIVATED" || status === "REJECTED";
  const current = known && !failed ? verification[status] : verification.UNKNOWN;
  const StatusIcon = current.icon;
  const canSubmit = "counts" in data && data.canSubmit && status === "APPROVED";

  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Building2 aria-hidden />
          </div>
          <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
            <h2 className="text-xl font-bold">{data.companyName}</h2>
            <h3 className={"mt-1 flex items-center gap-1.5 text-sm font-semibold " + current.color}>
              <StatusIcon size={16} aria-hidden />{current.title}
            </h3>
          </div>
          {dashboard && <Link className="link inline-flex items-center gap-1 text-sm" to="/employer/company">
            View company profile <ChevronRight size={16} aria-hidden />
          </Link>}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">{current.description}</p>
        {(!known || failed) && retryButton}
        {"counts" in data ? (
          data.recent.length > 0 && data.canCreateDraft &&
            <Link className="primary mt-4 w-fit" to="/employer/internships/create">
              {canSubmit ? "Post an internship" : "Create draft"}
            </Link>
        ) : (
          <>
            <div className="mt-5 border-t border-slate-100 pt-5 text-sm wrap-anywhere">
              <p className="text-slate-500">Work email</p>
              <p className="mt-1 font-medium">{user.email}</p>
            </div>
            <CompanyEditor company={data} token={token} onSaved={value => {
              revision.current++;
              setFailed(false);
              setData(value);
            }} />
          </>
        )}
      </section>
      {"counts" in data && <EmployerDashboard data={data} />}
    </>
  );
}
