import { useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  BriefcaseBusiness, Building2, CirclePlus, GraduationCap, LayoutDashboard,
  LogOut, Menu, Settings, X,
} from "lucide-react";

const sections = [
  { path: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { path: "internships", label: "My Internships", icon: BriefcaseBusiness },
  { path: "internships/create", label: "Post Internship", icon: CirclePlus },
  { path: "company", label: "Company Profile", icon: Building2 },
  { path: "settings", label: "Settings", icon: Settings },
];

function Navigation({ signOut, current }: { signOut: () => void; current: string }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header className="sticky top-0 z-20 max-h-dvh overflow-y-auto self-start border-b border-slate-200 bg-white md:h-dvh md:border-r md:border-b-0"
      onKeyDown={event => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}>
      <div className="flex items-center justify-between px-5 py-4 md:py-7">
        <Link to="/employer/dashboard" onClick={() => setOpen(false)}
          className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <span className="rounded-xl bg-blue-600 p-2 text-white"><GraduationCap aria-hidden /></span>
          InternHub
        </Link>
        <button ref={toggle} type="button" aria-label="Menu" aria-expanded={open}
          aria-controls="employer-menu" onClick={() => setOpen(!open)}
          className="rounded-lg p-3 text-slate-700 hover:bg-slate-100 md:hidden">
          {open ? <X /> : <Menu />}
        </button>
      </div>
      <nav id="employer-menu" aria-label="Employer"
        className={(open ? "grid" : "hidden") + " gap-1 px-3 pb-5 md:grid"}>
        {sections.map(({ path, label, icon: Icon }) => (
          <Link key={path} to={"/employer/" + path} onClick={() => setOpen(false)}
            aria-current={current === path ? "page" : undefined}
            className="flex items-center gap-3 rounded-xl px-4 py-3 font-semibold text-slate-600 hover:bg-slate-50 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-700">
            <Icon size={19} aria-hidden />{label}
          </Link>
        ))}
        <div className="my-3 border-t border-slate-200" />
        <button type="button" onClick={signOut}
          className="flex items-center gap-3 rounded-xl px-4 py-3 font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700">
          <LogOut size={19} aria-hidden />Sign Out
        </button>
      </nav>
    </header>
  );
}

export default function EmployerLayout({ signOut }: { signOut: () => void }) {
  const { pathname } = useLocation();
  const path = pathname.slice("/employer/".length).replace(/\/$/, "");
  const current = sections.find(section => section.path === path)
    ?? sections.find(section => path.startsWith(section.path + "/"));

  return (
    <div className="min-h-dvh [&_a:hover]:no-underline md:grid md:grid-cols-[16rem_minmax(0,1fr)]">
      <Navigation key={pathname} current={current?.path ?? ""} signOut={signOut} />
      <main className="mx-auto w-full min-w-0 max-w-5xl px-5 py-8 sm:p-10">
        <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Employer portal</p>
        <h1 className="mt-2 mb-7 text-3xl font-bold tracking-tight">{current?.label}</h1>
        <Outlet />
      </main>
    </div>
  );
}
