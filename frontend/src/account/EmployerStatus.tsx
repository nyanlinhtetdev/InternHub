import { Link } from "react-router-dom";
import {
  Building2,
  Clock3,
  CircleCheck,
  CircleX,
  CircleHelp,
  KeyRound,
  ChevronRight,
  MapPin, Pencil,
} from "lucide-react";

import { useEffect, useRef, useState } from "react";
import { request, type Session } from "./api";
import EmployerDashboard, { EmployerAnalytics, type Dashboard } from "./EmployerDashboard";
import CompanyEditor, { type Company } from "./CompanyEditor";

type Props = {
  token: string;
  user: Session["user"];
  page: "dashboard" | "analytics" | "company" | "company/edit" | "settings";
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

  const dashboard = page === "dashboard" || page === "analytics";
  const [data, setData] = useState<Company | Dashboard | null>(null);
  const [dashboardCompany, setDashboardCompany] = useState<Company | null>(null);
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

  useEffect(() => {
    if (!dashboard) return;
    let active = true;
    void request<{ profile: Company }>("/employer/profile", "GET", undefined, token).then(result => { if (active) setDashboardCompany(result.profile); }).catch(() => {});
    return () => { active = false; };
  }, [dashboard, token]);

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
        <Link className="mt-7 flex items-center gap-3 border-t border-slate-200 pt-5 font-semibold text-cyan-700" to="/change-password">
          <KeyRound size={19} />Change password<ChevronRight className="ml-auto" size={18} />
        </Link>
      </section>
    );
  }

  if (page === "analytics" && "counts" in data) return <EmployerAnalytics data={data} />;

  const status = data.verificationStatus;
  const known = status === "PENDING" || status === "APPROVED" ||
    status === "DEACTIVATED" || status === "REJECTED";
  const current = known && !failed ? verification[status] : verification.UNKNOWN;
  const StatusIcon = current.icon;
  const canSubmit = "counts" in data && data.canSubmit && status === "APPROVED";

  return (
    <>
      {dashboard && <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-3xl font-bold tracking-tight">Welcome, {data.companyName}</h2><p className="mt-2 text-slate-600">Manage your company profile and internships.</p></div>{"counts" in data && data.canCreateDraft && <Link className="primary" to="/employer/internships/create">{canSubmit ? "Post an internship" : "Create draft"}</Link>}</div>}
      <div className={dashboard ? "grid gap-6 xl:grid-cols-[minmax(0,1fr)_290px]" : ""}>
      <div>
      {dashboard ? <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div aria-hidden className="h-28 bg-gradient-to-br from-sky-200 via-blue-200 to-indigo-400 sm:h-36" />
        <div className="relative flex items-start gap-4 px-5 pb-6 sm:px-6">
          <div className="relative -mt-7 flex size-20 shrink-0 items-center justify-center rounded-xl border-4 border-white bg-indigo-950 text-3xl font-bold text-white shadow-sm">{data.companyName.trim().charAt(0).toUpperCase()}</div>
          <div className="min-w-0 flex-1 pt-4">
            <div className="flex flex-wrap items-center gap-2"><h2 className="break-words text-xl font-bold">{data.companyName}</h2><span className={"inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold " + current.color}><StatusIcon size={14} aria-hidden />{current.title}</span></div>
            {dashboardCompany?.companyAddress && <p className="mt-2 flex items-start gap-1 text-sm text-slate-600"><MapPin size={15} className="mt-0.5 shrink-0" aria-hidden />{dashboardCompany.companyAddress}</p>}
            <p className="mt-2 text-sm leading-6 text-slate-600">{current.description}</p>
            {(!known || failed) && retryButton}
          </div>
          <Link className="mt-4 inline-flex shrink-0 items-center gap-2 rounded-lg border border-indigo-400 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50" to="/employer/company/edit"><Pencil size={15} aria-hidden />Edit profile</Link>
        </div>
      </section> : <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex items-center gap-4"><div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700"><Building2 aria-hidden /></div><div><h2 className="text-xl font-bold">{data.companyName}</h2><h3 className={"mt-1 flex items-center gap-1.5 text-sm font-semibold " + current.color}><StatusIcon size={16} aria-hidden />{current.title}</h3></div></div>
        <p className="mt-4 text-sm leading-6 text-slate-600">{current.description}</p>
        {(!known || failed) && retryButton}
        {!("counts" in data) && <><div className="mt-5 border-t border-slate-100 pt-5 text-sm wrap-anywhere"><p className="text-slate-500">Work email</p><p className="mt-1 font-medium">{user.email}</p></div><CompanyEditor company={data} token={token} onSaved={value => { revision.current++; setFailed(false); setData(value); }} /></>}
      </section>}
      {"counts" in data && <EmployerDashboard data={data} />}
      </div>
      {dashboard && <aside className="space-y-5"><section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-lg font-bold">Company profile</h2><p className="mt-3 text-sm leading-6 text-slate-600">Keep your company information up to date so internship seekers can learn about your business.</p><Link className="mt-5 inline-flex rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800" to="/employer/company/edit">Edit company profile</Link></section><section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-lg font-bold">Quick actions</h2><div className="mt-4 divide-y divide-slate-100"><Link className="flex items-center justify-between py-4 font-semibold text-indigo-700" to="/employer/internships">Manage internships <ChevronRight size={18} /></Link><Link className="flex items-center justify-between py-4 font-semibold text-indigo-700" to="/employer/company">View company profile <ChevronRight size={18} /></Link><Link className="flex items-center justify-between py-4 font-semibold text-indigo-700" to="/employer/settings">Account settings <ChevronRight size={18} /></Link></div></section></aside>}
      </div>
    </>
  );
}
