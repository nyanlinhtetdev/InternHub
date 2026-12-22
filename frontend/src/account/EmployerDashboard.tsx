import { badges } from "./internship";
import { Link } from "react-router-dom";
import { ArrowRight, BriefcaseBusiness, ChevronRight, Plus } from "lucide-react";

const metrics = [
  ["active", "Active"],
  ["pending", "Pending review"],
  ["drafts", "Drafts"],
  ["closed", "Closed"],
  ["expired", "Expired"],
] as const;

export type Dashboard = {
  companyName: string;
  verificationStatus: string;
  canCreateDraft: boolean;
  canSubmit: boolean;
  counts: Record<typeof metrics[number][0], number>;
  applications?: {
    total: number;
    awaiting: number;
    recent: { id: number; applicantName: string; status: string; createdAt: string;
      internship: { id: number; title: string } }[];
  };
  recent: { id: number; title: string; displayStatus: keyof typeof badges; createdAt: string }[];
};

export default function EmployerDashboard({ data }: { data: Dashboard }) {
  return (
    <>
      <dl className="my-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {metrics.map(([key, label]) => (
          <div key={key} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <dt className="text-sm font-medium text-slate-600">{label}</dt>
            <dd className="mt-3 text-3xl font-bold tabular-nums">{data.counts[key]}</dd>
          </div>
        ))}
      </dl>

      {data.applications && (
        <section className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-6">
            <h2 className="text-lg font-bold">Recent applications</h2>
            <div className="flex flex-wrap gap-3 text-sm font-medium text-slate-600">
              <span>{data.applications.total} total</span>
              <span className="text-blue-700">{data.applications.awaiting} awaiting review</span>
            </div>
          </div>
          {data.applications.recent.length === 0 && <p className="px-6 pb-5 text-sm text-slate-600">No applications yet.</p>}
          <ul>
            {data.applications.recent.map(item => (
              <li key={item.id}>
                <Link className="flex items-center gap-4 border-t border-slate-100 px-5 py-4 hover:bg-blue-50 sm:px-6"
                  to={`/employer/internships/${item.internship.id}/applicants?application=${item.id}`}>
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="font-semibold">{item.applicantName}</p>
                    <p className="text-sm text-slate-600">{item.internship.title}</p>
                  </div>
                  <span className="text-sm text-slate-500">{new Date(item.createdAt).toLocaleDateString()}</span>
                  <ChevronRight size={17} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-5 sm:px-6">
          <h2 className="text-lg font-bold">Recent internships</h2>
          <Link to="/employer/internships" className="link flex shrink-0 items-center gap-1 text-sm">
            View all <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        {data.recent.length === 0 ? (
          <div className="grid justify-items-center gap-3 px-5 py-10 text-center">
            <BriefcaseBusiness className="text-blue-600" size={32} aria-hidden />
            <h3 className="text-lg font-semibold">No internships yet</h3>
            <p className="text-sm text-slate-600">Start with a title. Your draft stays private until you submit it for review.</p>
            {data.canCreateDraft && <Link className="primary mt-2" to="/employer/internships/create">
              <Plus size={18} aria-hidden />Create draft
            </Link>}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.recent.map(item => {
              const [label, color] = badges[item.displayStatus];
              return (
                <li key={item.id}>
                  <Link to={"/employer/internships/" + item.id} aria-label={item.title}
                    className="flex cursor-pointer items-center gap-3 px-5 py-4 hover:bg-blue-50/50 hover:text-blue-700 focus-visible:-outline-offset-4 sm:px-6">
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold wrap-anywhere">{item.title}</span>
                      <p className="mt-1 text-xs text-slate-500">Created <time dateTime={item.createdAt}>
                        {new Date(item.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
                      </time></p>
                    </div>
                    <span className={"rounded-full px-3 py-1 text-xs font-semibold " + color}>{label}</span>
                    <ChevronRight size={17} className="hidden text-slate-400 sm:block" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
