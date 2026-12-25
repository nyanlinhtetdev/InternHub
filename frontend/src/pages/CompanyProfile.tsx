import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, ArrowUpRight, BriefcaseBusiness, CalendarDays, ChevronLeft, CircleCheck, MapPin } from "lucide-react";
import { ApiError, request, type Session } from "../account/api";
import { safeHttpUrl } from "../applications/api";
import { DiscoveryHeader } from "./Discovery";
import { formatDeadline } from "../deadline";

export type CompanyProfileData = {
  company: { id: number; companyName: string; companyAddress: string; companyWebsite: string; verificationStatus: string };
  internships: { id: number; title: string; location: string | null; workType: "REMOTE" | "ONSITE" | null; description: string | null; deadline: string }[];
  total: number; page: number; pageSize: number;
  publiclyVisible?: boolean;
};
const panel = "rounded-2xl border border-slate-200 bg-white p-5 sm:p-6";
const secondary = "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed";

export default function CompanyProfile({ session, preview = false }: { session: Session; preview?: boolean }) {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const page = params.get("page") ?? "1";
  const [retry, setRetry] = useState(0);
  const key = `${session.token}:${preview}:${id}:${page}:${retry}`;
  const endpoint = preview ? "/employer/profile/preview" : `/companies/${id}`;
  const [state, setState] = useState<{ key: string; data?: CompanyProfileData; unavailable?: boolean; error?: boolean }>({ key: "" });
  useEffect(() => {
    let active = true;
    request<CompanyProfileData>(`${endpoint}?page=${encodeURIComponent(page)}`, "GET", undefined, session.token)
      .then(data => { if (active) setState({ key, data }); })
      .catch(error => { if (active) setState({ key, unavailable: error instanceof ApiError && error.status === 404, error: true }); });
    return () => { active = false; };
  }, [endpoint, key, page, session.token]);
  const current = state.key === key ? state : null;
  const data = current?.data;
  const website = data ? safeHttpUrl(data.company.companyWebsite) : null;
  const initials = data?.company.companyName.trim().split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join("") || "CO";
  const Content = preview ? "div" : "main";
  const Title = preview ? "h2" : "h1";
  const internshipUrl = (internshipId: number) => `${preview ? "/employer" : ""}/internships/${internshipId}`;
  return <div className={(preview ? "" : "min-h-screen ") + "bg-slate-50 text-slate-900"}>{!preview && <DiscoveryHeader session={session} />}
    <Content className={preview ? "" : "mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8"}>
      <Link to={preview ? "/employer/company" : "/internships"} className="mb-6 inline-flex items-center gap-1 text-sm font-semibold text-cyan-700"><ChevronLeft size={18} aria-hidden="true" />{preview ? "Back to company profile" : "All internships"}</Link>
      {preview && <section className="mb-6 rounded-2xl border border-cyan-200 bg-cyan-50 p-4"><h2 className="font-bold text-cyan-800">Public profile preview</h2><p className="mt-2 text-sm leading-7 text-slate-700">This is the company information and layout job seekers see. Editing and private account details are hidden here.</p>{data && data.company.verificationStatus !== "APPROVED" && <p role="status" className="mt-2 text-sm font-semibold text-cyan-800">Your profile is not public yet. Only approved companies are visible to job seekers.</p>}</section>}
      {current?.error ? <section className={panel}><h1 className="text-2xl font-bold">{current.unavailable ? "Company profile unavailable" : "Unable to load company profile"}</h1><p role="alert" className="mt-3 text-sm text-slate-600">{current.unavailable ? "This company profile is not currently available to view." : "Please try again."}</p>{!current.unavailable && <button type="button" className={secondary + " mt-4"} onClick={() => setRetry(value => value + 1)}>Try again</button>}</section> : !data ? <p role="status" className={panel}>Loading company profile…</p> : <>
        <section className={panel + " mb-6"}>
          <div className="flex flex-wrap items-start gap-5"><span aria-hidden="true" className="grid size-20 shrink-0 place-items-center rounded-2xl bg-cyan-100 text-2xl font-bold text-cyan-800">{initials}</span><div className="min-w-0 flex-1"><p className="text-xs font-bold uppercase tracking-widest text-cyan-700">Company profile</p><Title className="mt-2 break-words text-3xl font-bold tracking-tight">{data.company.companyName}</Title>{data.company.verificationStatus === "APPROVED" ? <span className="company-profile-verified mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700"><CircleCheck size={14} aria-hidden="true" />Verified employer</span> : <span className="mt-3 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Private preview</span>}</div></div>
        </section>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <aside className={panel}><h2 className="text-lg font-bold">Company details</h2><dl className="mt-5 space-y-5"><div><dt className="flex items-center gap-2 text-xs font-semibold text-slate-500"><MapPin size={15} aria-hidden="true" />Location</dt><dd className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">{data.company.companyAddress}</dd></div><div><dt className="text-xs font-semibold text-slate-500">Website or social page</dt><dd className="mt-2">{website ? <a className="inline-flex min-h-11 items-center gap-2 break-all text-sm font-semibold text-cyan-700 hover:underline" href={website} target="_blank" rel="noopener noreferrer">Visit company website<ArrowUpRight size={15} className="shrink-0" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a> : <span className="text-sm text-slate-500">Website unavailable.</span>}</dd></div></dl></aside>
          <section className="min-w-0"><div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Open internships</h2><p className="text-sm text-slate-500">{data.total} {data.total === 1 ? "opportunity" : "opportunities"}</p></div>
            {!data.internships.length ? <div className={panel + " text-center"}><BriefcaseBusiness size={30} className="mx-auto mb-3 text-cyan-700" aria-hidden="true" /><h3 className="font-semibold">{data.total ? "No internships on this page" : "No open internships right now"}</h3><p className="mt-2 text-sm text-slate-600">{data.total ? "Choose another page to see this company’s opportunities." : "Check back later for new opportunities from this company."}</p>{data.page > 1 && <button type="button" className={secondary + " mt-4"} onClick={() => setParams({ page: "1" })}>Go to first page</button>}</div> : <div className="space-y-4">{data.internships.map(item => <article key={item.id} className={panel}><h3 className="break-words text-lg font-bold"><Link to={internshipUrl(item.id)} className="hover:text-cyan-700">{item.title}</Link></h3><div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">{item.location && <span className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden="true" />{item.location}</span>}{item.workType && <span>{item.workType === "REMOTE" ? "Remote" : "On-site"}</span>}</div>{item.description && <p className="mt-3 line-clamp-3 break-words text-sm leading-7 text-slate-600">{item.description}</p>}<p className="mt-4 flex items-center gap-2 text-xs text-slate-500"><CalendarDays size={14} aria-hidden="true" />Deadline {formatDeadline(item.deadline)}</p><Link className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-cyan-700 hover:underline" to={internshipUrl(item.id)}>View internship<ArrowRight size={15} aria-hidden="true" /></Link></article>)}</div>}
            {data.total > data.pageSize && <nav aria-label="Company internship pages" className="mt-5 flex items-center justify-between gap-2"><button type="button" className={secondary} disabled={data.page <= 1} onClick={() => setParams({ page: String(data.page - 1) })}>Previous</button><span className="text-xs text-slate-600">Page {data.page} of {Math.ceil(data.total / data.pageSize)}</span><button type="button" className={secondary} disabled={data.page * data.pageSize >= data.total} onClick={() => setParams({ page: String(data.page + 1) })}>Next</button></nav>}
          </section>
        </div>
      </>}
    </Content>
  </div>;
}
