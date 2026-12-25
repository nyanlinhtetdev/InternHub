import { useContext, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import {
  BriefcaseBusiness, Building2, LayoutDashboard,
  LogOut, Menu, Settings, X, CircleCheck, ChartNoAxesColumnIncreasing, Moon, Sun,
} from "lucide-react";
import { request } from "../account/api";
import BrandMark from "../components/BrandMark";
import { ThemeContext } from "../theme";

const sections = [
  { path: "dashboard", label: "Overview", icon: LayoutDashboard },
  { path: "analytics", label: "Analytics", icon: ChartNoAxesColumnIncreasing },
  { path: "internships", label: "Internships", icon: BriefcaseBusiness },
  { path: "company", label: "Company Profile", icon: Building2 },
  { path: "settings", label: "Settings", icon: Settings },
];

function Navigation({ signOut, current, company }: { signOut: () => void; current: string; company?: { companyName: string; verificationStatus: string } | null }) {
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
      <div className="flex items-center justify-between px-5 py-4 md:hidden">
        <Link to="/employer/dashboard" onClick={() => setOpen(false)}
          className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <BrandMark />
          InternHub
        </Link>
        <button ref={toggle} type="button" aria-label="Menu" aria-expanded={open}
          aria-controls="employer-menu" onClick={() => setOpen(!open)}
          className="rounded-lg p-3 text-slate-700 hover:bg-slate-100 md:hidden">
          {open ? <X /> : <Menu />}
        </button>
      </div>
      <div className="hidden mx-4 border-b border-slate-200 px-3 pt-8 pb-6 text-center md:block"><div className="mx-auto flex size-16 items-center justify-center rounded-xl bg-indigo-950 text-2xl font-bold text-white">{company?.companyName?.trim().charAt(0).toUpperCase() || <Building2 aria-hidden />}</div><p className="mt-3 break-words font-bold text-slate-900">{company?.companyName || "Company account"}</p>{company?.verificationStatus === "APPROVED" && <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700"><CircleCheck size={13} aria-hidden />Verified</span>}</div>
      <nav id="employer-menu" aria-label="Employer"
        className={(open ? "grid" : "hidden") + " gap-1 px-3 pt-5 pb-5 md:grid"}>
        {sections.map(({ path, label, icon: Icon }) => (
          <Link key={path} to={"/employer/" + path} onClick={() => setOpen(false)}
            aria-current={current === path ? "page" : undefined}
            className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 aria-[current=page]:bg-indigo-100 aria-[current=page]:text-indigo-700">
            <Icon size={19} aria-hidden />{label}
          </Link>
        ))}
        <div className="my-3 border-t border-slate-200" />
        <button type="button" onClick={signOut}
          className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700">
          <LogOut size={19} aria-hidden />Sign Out
        </button>
      </nav>
    </header>
  );
}

export default function EmployerLayout({ signOut, company, token }: { signOut: () => void; company?: { companyName: string; verificationStatus: string } | null; token: string }) {
  const { dark, toggle: toggleTheme } = useContext(ThemeContext);
  const [profile, setProfile] = useState(company);
  useEffect(() => {
    let active = true;
    const refresh = () => { void request<{ profile: { companyName: string; verificationStatus: string } }>("/employer/profile", "GET", undefined, token).then(result => { if (active) setProfile(result.profile); }).catch(() => {}); };
    refresh();
    window.addEventListener("focus", refresh);
    return () => { active = false; window.removeEventListener("focus", refresh); };
  }, [token]);
  const { pathname } = useLocation();
  const path = pathname.slice("/employer/".length).replace(/\/$/, "");
  const current = sections.find(section => section.path === path)
    ?? sections.find(section => path.startsWith(section.path + "/"));

  return (
    <div className="employer-portal min-h-dvh bg-slate-50 [&_a:hover]:no-underline md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <Navigation key={pathname} current={current?.path ?? ""} signOut={signOut} company={profile} />
      <div className="min-w-0">
      <header aria-label="Employer header" className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3 sm:px-10">
        <span className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900"><BrandMark />InternHub</span>
        <button type="button" className="nav-theme-toggle" onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Switch to light mode" : "Switch to dark mode"}>
          {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
        </button>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-7xl px-5 py-8 sm:p-10">
        {path !== "dashboard" && <h1 className="mt-2 mb-7 text-3xl font-bold tracking-tight">{current?.label}</h1>}
        <Outlet />
      </main>
      </div>
    </div>
  );
}
