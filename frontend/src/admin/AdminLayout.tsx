import { NavLink, Outlet } from "react-router-dom";
import { BriefcaseBusiness, Building2, Flag, LayoutDashboard, ScrollText, ShieldCheck, LogOut } from "lucide-react";

type Props = {
  adminName: string;
  onSignOut: () => Promise<void>;
};

const linkBase = "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition";
const linkActive = "bg-blue-600 text-white";
const linkIdle = "text-slate-700 hover:bg-slate-100";

export default function AdminLayout({ adminName, onSignOut }: Props) {
  return (
    <div className="min-h-dvh bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">InternHub</p>
            <h1 className="text-lg font-bold text-slate-900">Admin Portal</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-600 sm:block">{adminName}</span>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-slate-200 bg-white p-3">
          <nav className="space-y-1" aria-label="Admin navigation">
            <NavLink
              to="/admin"
              end
              className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}
            >
              <LayoutDashboard size={16} />
              Dashboard
            </NavLink>
            <NavLink
              to="/admin/employers"
              className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}
            >
              <Building2 size={16} />
              Employers
            </NavLink>
            <NavLink
              to="/admin/internships"
              className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}
            >
              <BriefcaseBusiness size={16} />
              Internships
            </NavLink>
            <NavLink
              to="/admin/reports"
              className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}
            >
              <Flag size={16} />
              Reports
            </NavLink>
            <NavLink
              to="/admin/moderation-logs"
              className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}
            >
              <ScrollText size={16} />
              Moderation Logs
            </NavLink>
            <NavLink
              to="/admin/account"
              className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle}`}
            >
              <ShieldCheck size={16} />
              Account
            </NavLink>
          </nav>
          <p className="mt-4 px-3 text-xs text-slate-500">
            Read-only moderation audit history is available in Moderation Logs.
          </p>
        </aside>

        <main className="min-w-0 wrap-anywhere [&_dd]:wrap-anywhere">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
