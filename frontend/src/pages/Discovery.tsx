import { formatDeadline } from "../deadline";
import { useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowRight, Bookmark, BriefcaseBusiness, CalendarDays, ChevronDown, ChevronLeft,
  ChevronRight, FileText, GraduationCap, Home, LogOut, MapPin, Search, UserRound, Moon, Sun,
} from "lucide-react";
import { logoutUser, request, type Session } from "../account/api";
import ApplyButton from "../applications/ApplyButton";
import { loadMyApplicationMap, safeHttpUrl, type ApplicationStatus } from "../applications/api";
import "./discovery-responsive.css";
import { ThemeContext } from "../theme";

type Item = {
  id: number; title: string; companyName?: string; location?: string; workType?: string;
  noExperienceRequired?: boolean; description?: string; requirements?: string;
  sourceUrl?: string | null; applicationLinkOrContact?: string | null; deadline?: string; status: string; available: boolean;
};
type Props = { session: Session | null };
type Results = { items: Item[]; total: number; page: number; pageSize: number };
type StudentProfile = { university?: string; major?: string; profileImage?: string };

const panel = "rounded-2xl border border-slate-200 bg-white";
const button = "inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-cyan-300 hover:text-cyan-700 disabled:opacity-50";
const field = "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100";
const workType = (value?: string) => value === "REMOTE" ? "Remote" : value === "ONSITE" ? "Onsite" : "";
const safeURL = (value?: string) => value && /^https?:\/\//i.test(value) ? value : undefined;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(n => n[0]?.toUpperCase()).join("") || "IH";

function SearchBox({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = String(new FormData(e.currentTarget).get("title") || "").trim();
    const query = new URLSearchParams();
    if (title) query.set("title", title);
    navigate("/internships" + (title ? "?" + query : ""));
  }
  return (
    <form onSubmit={submit} role="search" className={compact ? "ih-compact-search flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-slate-50 px-3" : "mt-5 flex flex-col gap-2 rounded-2xl bg-white p-2 sm:flex-row"}>
      <div className="flex min-w-0 flex-1 items-center gap-2 px-2 text-slate-500">
        <Search size={19} className="shrink-0" />
        <input name="title" aria-label="Search by internship title" type="search" list={compact ? "nav-internship-roles" : "home-internship-roles"} placeholder="Search internship titles" className="w-full min-w-0 py-2.5 text-base sm:text-sm text-slate-900 outline-none" />
      </div>
      <datalist id={compact ? "nav-internship-roles" : "home-internship-roles"}>{["Software Developer", "Web Developer", "Data Analyst", "Graphic Designer", "Marketing", "Finance", "Human Resources", "Business Development"].map(role => <option key={role} value={role} />)}</datalist>
      <button type="submit" className={compact ? "min-h-11 shrink-0 rounded-lg px-2 py-2 text-sm font-semibold text-cyan-700 hover:bg-cyan-50" : button}>Search</button>
    </form>
  );
}

export function DiscoveryHeader({ session }: Props) {
  const navigate = useNavigate();
  const { dark, toggle } = useContext(ThemeContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    if (!session) return;
    setBusy(true); setError("");
    try { await logoutUser(session.token); navigate("/login", { replace: true }); }
    catch { setError("Unable to sign out. Please try again."); }
    finally { setBusy(false); }
  }
  const tab = ({ isActive }: { isActive: boolean }) =>
    "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition " +
    (isActive ? "bg-cyan-50 text-cyan-700" : "text-slate-600 hover:bg-slate-100");
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav aria-label="Main navigation" className={"mx-auto max-w-7xl px-4 py-3 md:px-6 " + (session?.user.role === "USER" ? "ih-discovery-nav" : "flex flex-wrap items-center gap-3")}>
        <Link to="/" className="ih-nav-brand flex shrink-0 items-center gap-2 text-xl font-bold tracking-tight text-slate-900">
          <span className="grid size-9 place-items-center rounded-xl bg-cyan-700 text-white"><GraduationCap size={23} /></span>InternHub
        </Link>
        {session?.user.role === "USER" ? <>
          <div className="ih-nav-search min-w-0"><SearchBox compact /></div>
          <div className="ih-nav-tabs flex min-w-0 items-center gap-1">
            <NavLink end to="/" className={tab}><Home size={18} /><span>Home</span></NavLink>
            <button type="button" className="nav-theme-toggle" onClick={toggle} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Switch to light mode" : "Switch to dark mode"}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
            <NavLink to="/internships" className={tab}><BriefcaseBusiness size={18} /><span>Internships</span></NavLink>
          </div>
          <details className="ih-nav-account relative">
            <summary className="flex cursor-pointer list-none items-center gap-1 rounded-xl p-1.5 hover:bg-slate-100 [&::-webkit-details-marker]:hidden" aria-label="Account menu">
              <span className="grid size-9 place-items-center rounded-full bg-cyan-100 text-sm font-bold text-cyan-800">{initials(session.user.name)}</span>
              <ChevronDown size={16} className="text-slate-500" />
            </summary>
            <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
              <p className="truncate px-3 py-2 text-sm font-bold">{session.user.name}</p>
              <Link to="/profile" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-50"><UserRound size={17} />My account</Link>
              <Link to="/applications" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-50"><FileText size={17} />My applications</Link>
              <Link to="/saved" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-50"><Bookmark size={17} />Saved internships</Link>
              <button disabled={busy} onClick={() => void signOut()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"><LogOut size={17} />{busy ? "Signing out..." : "Sign out"}</button>
              {error && <p role="alert" className="px-3 py-2 text-xs text-red-700">{error}</p>}
            </div>
          </details>
        </> : <div className="ml-auto flex items-center gap-3">
          {session ? <Link to={session.user.role === "ADMIN" ? "/admin" : "/employer/dashboard"} className={secondary}>My account</Link> : <><Link to="/login" className="font-semibold text-slate-700">Login</Link><Link to="/register" className={button}>Sign up</Link></>}
        </div>}
      </nav>
    </header>
  );
}
function Shell({ session, children }: Props & { children: ReactNode }) {
  return <div className="min-h-screen bg-slate-50 text-slate-900"><DiscoveryHeader key={session?.user.id ?? "guest"} session={session} /><main className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8">{children}</main></div>;
}
function Badge({ item }: { item: Item }) {
  return <span className={"inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold " + (item.available ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-slate-700")}><CalendarDays size={13} />{item.available ? "Deadline: " + formatDeadline(item.deadline) : item.status === "APPROVED" ? "Expired" : item.status === "CLOSED" ? "Closed" : "Unavailable"}</span>;
}
function CompanyMark({ item }: { item: Item }) {
  return <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-100 font-bold text-cyan-800">{initials(item.companyName || item.title)}</span>;
}
function Meta({ item }: { item: Item }) {
  return <p className="flex flex-wrap items-center gap-1.5 text-sm text-slate-500">{item.location && <><MapPin size={15} />{item.location}</>}{item.workType && <><span aria-hidden="true">·</span>{workType(item.workType)}</>}</p>;
}
function Tags({ item }: { item: Item }) {
  return <div className="flex flex-wrap items-center gap-2"><Badge item={item} />{item.noExperienceRequired && <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">No experience required</span>}</div>;
}
function Card({ item, action }: { item: Item; action?: ReactNode }) {
  return <article className={panel + " flex min-w-0 flex-col gap-3 p-4 [overflow-wrap:anywhere]"}>
    <div className="flex items-start gap-3"><CompanyMark item={item} /><div className="min-w-0 flex-1"><h3 className="font-bold leading-snug text-slate-900">{item.companyName ? <Link className="hover:text-cyan-700" to={"/internships/" + item.id}>{item.title}</Link> : item.title}</h3><p className="mt-1 text-sm text-slate-600">{item.companyName}</p></div>{action}</div>
    <Meta item={item} /><Tags item={item} />
    {item.description && <p className="line-clamp-2 text-sm leading-6 text-slate-600">{item.description}</p>}
    {item.companyName && <Link className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-cyan-700 hover:underline" to={"/internships/" + item.id}>View details <ArrowRight size={15} /></Link>}
  </article>;
}
function useSaved(session: Session | null) {
  const [items, setItems] = useState<Item[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false), [loaded, setLoaded] = useState(false);
  const token = session?.user.role === "USER" ? session.token : undefined;
  useEffect(() => {
    let live = true;
    if (token) request<{ items: Item[] }>("/bookmarks", "GET", undefined, token).then(r => { if (live) { setItems(r.items); setLoaded(true); } }).catch(e => { if (live) { setError(e.message); setLoaded(true); } });
    return () => { live = false; };
  }, [token]);
  async function toggle(item: Item) {
    if (!token || busy) return;
    setBusy(true); setError("");
    try {
      const exists = items.some(i => i.id === item.id);
      await request("/bookmarks/" + item.id, exists ? "DELETE" : "PUT", undefined, token);
      setItems(old => exists ? old.filter(i => i.id !== item.id) : [item, ...old]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function action(item: Item, compact = false) {
    if (!token) return null;
    const exists = items.some(i => i.id === item.id);
    if (!exists && !item.available) return null;
    const label = exists ? "Remove saved internship" : "Save internship";
    return <button type="button" title={label} aria-label={label} aria-pressed={exists} disabled={busy || !loaded} onClick={() => void toggle(item)} className={"inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-semibold hover:border-cyan-300 disabled:opacity-50 " + (compact ? "size-11" : "px-4 py-2.5") + (exists ? " bg-cyan-50 text-cyan-700" : " text-slate-600")}><Bookmark size={18} fill={exists ? "currentColor" : "none"} />{!compact && (exists ? "Saved" : "Save")}</button>;
  }
  return { items, error, loaded, action };
}
function useListings(token: string | undefined, query: string) {
  const [state, setState] = useState<{ key: string; result: Results | null; error: string }>({ key: "", result: null, error: "" });
  const key = token + ":" + query;
  useEffect(() => {
    let live = true;
    if (token) request<Results>("/internships?" + query, "GET", undefined, token).then(result => { if (live) setState({ key, result, error: "" }); }).catch(e => { if (live) setState({ key, result: null, error: e.message }); });
    return () => { live = false; };
  }, [key, query, token]);
  return state.key === key ? state : { result: null, error: "" };
}
function ProfileSummary({ session }: { session: Session }) {
  const [profile, setProfile] = useState<StudentProfile | null>(null), [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    let live = true;
    request<{ profile: { studentProfile?: StudentProfile | null } }>("/profile", "GET", undefined, session.token).then(r => { if (live) setProfile(r.profile.studentProfile || null); }).catch(() => {});
    return () => { live = false; };
  }, [session.token]);
  const image = safeURL(profile?.profileImage);
  return <section className={panel + " ih-profile-summary overflow-hidden"}>
    <div className="ih-profile-cover bg-gradient-to-br from-cyan-800 to-sky-500" />
    <div className="ih-profile-body">
      <div className="ih-profile-avatar flex items-center justify-center overflow-hidden rounded-full border-4 border-white bg-cyan-100 text-xl font-bold text-cyan-800">
        {image && !imageFailed ? <img src={image} alt="" onError={() => setImageFailed(true)} className="size-full object-cover" /> : initials(session.user.name)}
      </div>
      <div className="ih-profile-info min-w-0 [overflow-wrap:anywhere]"><h2 className="text-lg font-bold">{session.user.name}</h2>
      {profile?.university && <p className="mt-1 text-sm leading-5 text-slate-600">{profile.university}</p>}
      {profile?.major && <p className="mt-1 text-sm text-slate-500">{profile.major}</p>}</div>
      <Link to="/edit-profile" className={secondary + " ih-profile-edit min-h-11"}>Edit profile</Link>
    </div>
  </section>;
}
export function HomeDashboard({ session }: { session: Session }) {
  const recent = useListings(session.token, "");
  const recommended = useListings(session.token, "noExperienceRequired=true");
  const saved = useSaved(session);
  const recs = recommended.result?.items.slice(0, 4) || [];
  const recentItems = recent.result?.items || [];
  const recentUnique = recentItems.filter(i => !recs.some(r => r.id === i.id)).slice(0, 4);
  const deadlines = recentItems.filter(i => i.deadline).sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime()).slice(0, 3);
  return <Shell session={session}>
    <div className="ih-home-grid">
        <section className="ih-home-hero relative min-w-0 overflow-hidden rounded-2xl border border-teal-100 bg-teal-50 p-6 sm:p-8">
          <div className="relative z-10 max-w-xl">
            <p className="inline-flex rounded-full bg-teal-100 px-3 py-1 text-xs font-bold tracking-wide text-teal-800">YOUR INTERNHUB</p>
            <p className="mt-5 text-sm font-medium text-teal-800 [overflow-wrap:anywhere]">Welcome back, {session.user.name.split(" ")[0]}</p>
            <h1 className="mt-2 text-2xl font-bold leading-tight tracking-tight text-slate-900 sm:text-3xl">Ready for your next step?</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">Keep track of your applications and discover new opportunities.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/internships" className={button}>Explore internships <ArrowRight size={16} /></Link>
              <Link to="/applications" className={secondary}>View my applications</Link>
            </div>
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-12 hidden size-56 rounded-full bg-teal-100/80 sm:block"><div className="absolute bottom-5 left-8 grid size-20 place-items-center rounded-2xl bg-white/80 text-teal-600 shadow-sm"><FileText size={36} /></div><span className="absolute right-9 top-12 size-11 rounded-full bg-amber-100" /></div>
        </section>
      <aside className="ih-home-profile min-w-0 space-y-3"><ProfileSummary session={session} />
        <Link to="/saved" className={panel + " flex items-center gap-3 p-4 text-sm font-semibold hover:border-cyan-300"}><Bookmark size={20} className="text-cyan-700" />Saved internships {saved.loaded && <span className="ml-auto text-slate-500">{saved.items.length}</span>}</Link>
      </aside>
      <div className="ih-home-feed min-w-0 space-y-6">
        {saved.error && <p role="alert" className="text-sm text-red-700">{saved.error}</p>}
        <section><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-bold">Recommended internships</h2><p className="mt-1 text-sm text-slate-500">Opportunities that require no prior experience.</p></div><Link to="/internships?noExperienceRequired=true" className="text-sm font-semibold text-cyan-700">View all</Link></div>
          {recommended.error ? <p role="alert" className={panel + " p-5 text-sm text-red-700"}>{recommended.error}</p> : !recommended.result ? <p role="status" className={panel + " p-5 text-sm text-slate-500"}>Loading recommendations…</p> : !recs.length ? <p className={panel + " p-5 text-sm text-slate-600"}>No beginner-friendly internships are available right now. <Link to="/internships" className="font-semibold text-cyan-700">Browse all internships</Link>.</p> : <div className="ih-home-cards grid gap-3">{recs.map(i => <Card key={i.id} item={i} action={saved.action(i, true)} />)}</div>}
        </section>
        <section><div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-xl font-bold">Recently posted</h2><Link to="/internships" className="text-sm font-semibold text-cyan-700">View all</Link></div>
          {recent.error ? <p role="alert" className={panel + " p-5 text-sm text-red-700"}>{recent.error}</p> : !recent.result ? <p role="status" className={panel + " p-5 text-sm text-slate-500"}>Loading internships…</p> : recentItems.length === 0 ? <p className={panel + " p-5 text-sm text-slate-600"}>No internships are available yet.</p> : <div className="ih-home-cards grid gap-3">{(recentUnique.length ? recentUnique : recentItems.slice(0, 3)).map(i => <Card key={i.id} item={i} action={saved.action(i, true)} />)}</div>}
        </section>
      </div>
      <aside className="ih-home-insights min-w-0 space-y-4 [overflow-wrap:anywhere]">
        <section className={panel + " p-5"}><div className="flex items-center gap-2"><CalendarDays size={19} className="text-cyan-700" /><h2 className="font-bold">Upcoming deadlines</h2></div><p className="mt-1 text-xs text-slate-500">From recent internships</p>
          {!recent.result ? <p className="mt-4 text-sm text-slate-500">{recent.error ? "Unable to load deadlines." : "Loading…"}</p> : !deadlines.length ? <p className="mt-4 text-sm text-slate-500">No upcoming deadlines.</p> : <ul className="mt-3 divide-y divide-slate-100">{deadlines.map(i => <li key={i.id} className="py-3"><Link className="block text-sm font-semibold hover:text-cyan-700" to={"/internships/" + i.id}>{i.title}</Link><p className="mt-1 text-xs text-slate-500">{i.companyName}</p><p className="mt-1 text-xs font-semibold text-amber-800">{formatDeadline(i.deadline)}</p></li>)}</ul>}
        </section>
        <section className={panel + " p-5"}><h2 className="font-bold">Explore internships</h2><div className="mt-3 space-y-2">
          {[["Remote opportunities", "workType=REMOTE"], ["Onsite opportunities", "workType=ONSITE"]].map(([label, q]) => <Link key={q} to={"/internships?" + q} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-3 text-sm font-medium text-slate-700 hover:bg-cyan-50 hover:text-cyan-700">{label}<ChevronRight size={16} className="shrink-0" /></Link>)}
        </div></section>
      </aside>
    </div>
  </Shell>;
}
function useApplied(session: Session | null) {
  const [map, setMap] = useState<Map<number, { id: number; status: ApplicationStatus }>>(() => new Map());
  const token = session?.user.role === "USER" ? session.token : undefined;
  useEffect(() => {
    let live = true;
    if (token) {
      loadMyApplicationMap(token)
        .then(next => { if (live) setMap(next); })
        .catch(() => {});
    }
    return () => { live = false; };
  }, [token]);
  return map;
}
function DetailContent({ item, session, action, existingApplication }: { item: Item; session: Session | null; action: ReactNode; existingApplication?: { id: number; status: ApplicationStatus } | null }) {
  const [report, setReport] = useState(false), [notice, setNotice] = useState(""), [sending, setSending] = useState(false);
  const source = safeHttpUrl(item.sourceUrl);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSending(true); setNotice("");
    try { await request("/reports", "POST", { internshipId: item.id, reason: String(new FormData(e.currentTarget).get("reason")) }, session?.token); setNotice("Report submitted."); setReport(false); }
    catch (e) { setNotice((e as Error).message); } finally { setSending(false); }
  }
  return <article className={panel + " min-w-0 p-5 md:p-7"}>
    <div className="flex items-start justify-between gap-3"><div className="flex gap-3"><CompanyMark item={item} /><div><h2 className="break-words text-xl font-bold leading-tight sm:text-2xl">{item.title}</h2><p className="mt-1 text-sm text-slate-600">{item.companyName}</p></div></div>{action}</div>
    <div className="mt-4 space-y-3"><Meta item={item} /><Tags item={item} /></div>
    <div className="mt-5 flex flex-wrap gap-2">
      <ApplyButton item={item} existingApplication={existingApplication} />
      {session && <button className={secondary} onClick={() => setReport(!report)}>Report listing</button>}
    </div>
    {report && <form onSubmit={submit} className="mt-4 space-y-3"><label className="block text-sm font-semibold">Reason<textarea name="reason" required maxLength={1000} className={field} /></label><button disabled={sending} className={button}>Submit report</button></form>}
    {notice && <p role="status" className="mt-3 text-sm text-slate-700">{notice}</p>}
    <div className="mt-6 space-y-6 border-t border-slate-100 pt-6">
      <section><h3 className="text-lg font-bold">Description</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">{item.description || "No description provided."}</p></section>
      <section><h3 className="text-lg font-bold">Requirements</h3>{item.noExperienceRequired && <p className="mt-2 text-sm font-semibold text-emerald-700">No experience required</p>}<p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">{item.requirements || "No additional requirements provided."}</p></section>
      {source && <a className="inline-flex items-center gap-1 text-sm font-semibold text-cyan-700 hover:underline" href={source} target="_blank" rel="noreferrer">Original listing source <ArrowRight size={15} /></a>}
    </div>
  </article>;
}
function QuickFilters({ params, onClear }: { params: URLSearchParams; onClear: () => void }) {
  const [workFilter, setWorkFilter] = useState(params.get("workType") || "");
  const [noExperience, setNoExperience] = useState(params.get("noExperienceRequired") === "true");
  return (
    <>
      {workFilter && <input type="hidden" name="workType" value={workFilter} />}
      {noExperience && <input type="hidden" name="noExperienceRequired" value="true" />}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        <span className="mr-2 text-sm font-semibold text-slate-600">Quick filters</span>
        {[["REMOTE", "Remote"], ["ONSITE", "On-site"]].map(([value, label]) => <button key={value} type="button" aria-pressed={workFilter === value} onClick={() => setWorkFilter(workFilter === value ? "" : value)} className={"rounded-full border px-4 py-2 text-sm font-semibold transition " + (workFilter === value ? "border-cyan-300 bg-cyan-50 text-cyan-700" : "border-slate-200 text-slate-600 hover:border-cyan-300")}>{label}</button>)}
        <button type="button" aria-pressed={noExperience} onClick={() => setNoExperience(!noExperience)} className={"rounded-full border px-4 py-2 text-sm font-semibold transition " + (noExperience ? "border-cyan-300 bg-cyan-50 text-cyan-700" : "border-slate-200 text-slate-600 hover:border-cyan-300")}>No experience required</button>
        {(params.toString() || workFilter || noExperience) && <button type="button" onClick={onClear} className="ml-auto text-sm font-semibold text-cyan-700 hover:underline">Clear filters</button>}
      </div>
    </>
  );
}

export function Discovery({ session }: Props) {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const { result, error } = useListings(session?.token, query);
  const saved = useSaved(session);
  const applied = useApplied(session);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [resetVersion, setResetVersion] = useState(0);
  const selected = result?.items.find(i => i.id === selectedId) || result?.items[0];
  function filter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = new URLSearchParams();
    for (const [key, value] of new FormData(e.currentTarget)) if (String(value).trim()) next.set(key, String(value).trim());
    setSelectedId(null); setParams(next);
  }
  function page(n: number) { const next = new URLSearchParams(params); next.set("page", String(n)); setSelectedId(null); setParams(next); }
  return <Shell session={session}>
    <div className="mb-5"><h1 className="text-3xl font-bold tracking-tight">Find internships</h1><p className="mt-1 text-sm text-slate-600">Search active internship opportunities in Myanmar.</p></div>
    <section className={panel + " mb-5 p-5 sm:p-6"}>
      <p className="text-xs font-bold tracking-[0.16em] text-cyan-700">FIND YOUR NEXT OPPORTUNITY</p>
      <h2 className="mt-2 text-xl font-bold text-slate-900">Search internships</h2>
      <form key={query + ":" + resetVersion} onSubmit={filter} className="mt-5">
        <div className="grid items-end gap-3 md:grid-cols-[1.25fr_1fr_auto]">
          <label className="text-xs font-bold uppercase tracking-wide text-slate-600">Role or keyword<input name="title" list="internship-roles" placeholder="e.g. Design, marketing, developer" defaultValue={params.get("title") || ""} className={field} /></label>
          <label className="text-xs font-bold uppercase tracking-wide text-slate-600">Preferred location<input name="location" list="internship-locations" placeholder="City or remote" defaultValue={params.get("location") || ""} className={field} /></label>
          <button className={button}><Search size={17} />Search internships</button>
        </div>
        <datalist id="internship-roles">{["Software Developer", "Web Developer", "Data Analyst", "Graphic Designer", "Marketing", "Finance", "Human Resources", "Business Development"].map(role => <option key={role} value={role} />)}</datalist>
        <datalist id="internship-locations">{["Yangon", "Mandalay", "Naypyidaw", "Remote"].map(location => <option key={location} value={location} />)}</datalist>
        <QuickFilters params={params} onClear={() => {
          setSelectedId(null);
          setResetVersion(n => n + 1);
          setParams({});
        }} />
      </form>
    </section>
    {(error || saved.error) && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error || saved.error}</p>}
    {!result && !error && <p role="status" className={panel + " p-6 text-slate-600"}>Loading internships…</p>}
    {result && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)]">
      <section className={panel + " min-w-0 overflow-hidden"}>
        <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold">{result.total} {result.total === 1 ? "internship" : "internships"} found</h2><p className="mt-1 text-xs text-slate-500">Newest first</p></div>
        {result.total === 0 && <p className="p-6 text-sm text-slate-600">No matching internships. Try changing your filters.</p>}
        <div className="divide-y divide-slate-100">{result.items.map(item => <article key={item.id} className={"internship-result relative border-l-4 p-4 transition " + (selected?.id === item.id ? "border-cyan-700 bg-cyan-50/60" : "border-transparent hover:bg-slate-50")}>
          <div className="flex items-start gap-3">
            <CompanyMark item={item} /><div className="min-w-0 flex-1"><button aria-controls="internship-preview" aria-pressed={selected?.id === item.id} className="hidden text-left font-bold leading-snug hover:text-cyan-700 after:absolute after:inset-0 after:content-[''] lg:block" onClick={() => setSelectedId(item.id)}>{item.title}</button><Link to={"/internships/" + item.id} className="font-bold leading-snug hover:text-cyan-700 after:absolute after:inset-0 after:content-[''] lg:hidden">{item.title}</Link><p className="mt-1 text-sm text-slate-600">{item.companyName}</p><div className="mt-2"><Meta item={item} /></div></div><div className="relative z-10">{saved.action(item, true)}</div>
          </div><div className="mt-3"><Tags item={item} /></div>
          <Link to={"/internships/" + item.id} className="relative z-10 mt-2 inline-flex gap-1 text-xs font-semibold text-cyan-700 lg:hidden">View details <ArrowRight size={14} /></Link>
        </article>)}</div>
        {result.total > 0 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-4"><button className={secondary} disabled={result.page <= 1} onClick={() => page(result.page - 1)}><ChevronLeft size={16} />Previous</button><span className="text-xs text-slate-600">Page {result.page} of {Math.ceil(result.total / result.pageSize)}</span><button className={secondary} disabled={result.page * result.pageSize >= result.total} onClick={() => page(result.page + 1)}>Next <ChevronRight size={16} /></button></div>}
      </section>
      <div id="internship-preview" className="hidden min-w-0 lg:block">{selected ? <><DetailContent key={selected.id} item={selected} session={session} action={saved.action(selected, true)} existingApplication={applied.get(selected.id)} /><Link to={"/internships/" + selected.id} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-cyan-700">Open full details <ArrowRight size={16} /></Link></> : <div className={panel + " p-10 text-center text-sm text-slate-500"}><BriefcaseBusiness className="mx-auto mb-3 text-slate-400" size={32} />Select an internship to see its details.</div>}</div>
    </div>}
  </Shell>;
}
export function Saved({ session }: Props) {
  const saved = useSaved(session);
  return <Shell session={session}><div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-bold">Saved internships</h1><Link to="/internships" className={secondary}>Browse internships <ArrowRight size={16} /></Link></div>
    {saved.error && <p role="alert" className="mb-4 text-red-700">{saved.error}</p>}
    {!saved.loaded ? <p role="status">Loading saved internships…</p> : !saved.items.length && !saved.error ? <p className={panel + " p-6 text-slate-600"}>No saved internships yet.</p> : <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{saved.items.map(i => <Card key={i.id} item={i} action={saved.action(i, true)} />)}</div>}
  </Shell>;
}
export function Details({ session }: Props) {
  const { id } = useParams();
  const [item, setItem] = useState<Item | null>(null), [error, setError] = useState("");
  const saved = useSaved(session);
  const applied = useApplied(session);
  useEffect(() => {
    let live = true;
    request<{ item: Item }>("/internships/" + id, "GET", undefined, session?.token).then(r => { if (live) setItem(r.item); }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [id, session?.token]);
  return <Shell session={session}><div className="mx-auto max-w-4xl"><Link to="/internships" className="mb-5 inline-flex items-center gap-1 text-sm font-semibold text-cyan-700"><ChevronLeft size={18} />All internships</Link>
    {(error || saved.error) && <p role="alert" className="mb-4 text-sm text-red-700">{error || saved.error}</p>}{!error && (!item || String(item.id) !== id ? <p role="status">Loading internship…</p> : <DetailContent key={item.id} item={item} session={session} action={saved.action(item)} existingApplication={applied.get(item.id)} />)}
  </div></Shell>;
}
export function Landing({ session }: Props) {
  return <Shell session={session}><section className="mx-auto max-w-3xl py-24 text-center"><h1 className="text-4xl font-extrabold md:text-6xl">Discover your first <span className="text-cyan-700">internship</span> with InternHub</h1><p className="mx-auto mt-6 max-w-xl text-lg text-slate-600">Find internship opportunities in Myanmar and take the first step toward your career.</p><div className="mt-8 flex flex-wrap justify-center gap-4">{session ? <Link to="/employer/dashboard" className={button}>Employer dashboard</Link> : <><Link to="/login" className={button}>Log in to find internships</Link><Link to="/register" className={secondary}>Create account</Link></>}</div></section></Shell>;
}
