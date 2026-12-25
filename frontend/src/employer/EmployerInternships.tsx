import { formatDeadline } from "../deadline";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, MapPin, Plus, Search } from "lucide-react";
import { ApiError, request } from "../account/api";
import { badges, base, secondary, type Listing, type Result } from "./internship";
import InternshipEditor from "./InternshipEditor";
import EmployerApplicantsPage from "../applications/EmployerApplicantsPage";

type Page = { items: Listing[]; page: number; pageSize: number; total: number };
type Company = { profile: { verificationStatus: string } };
type Data = Page | Result | Company;

const prompts: Record<string, string> = {
  withdraw: "Withdraw this listing from the review queue? You must submit it again after editing.",
  close: "Close this internship? New applications will stop. Existing applications and bookmarks will be kept. This cannot be undone.",
  delete: "Permanently delete this draft? This cannot be undone.",
};
const labels = {
  withdraw: "Withdraw & Edit", revise: "Revise & Edit", close: "Close", delete: "Delete",
};

function Actions({ row, token, reload }: {
  row: Listing; token: string; reload: () => void;
}) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const path = base + "/" + row.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);

  async function change(action: string) {
    if (busy || conflict || (prompts[action] && !window.confirm(prompts[action]))) return;
    setBusy(true);
    setError("");
    try {
      const deleting = action === "delete";
      const result = await request<Result>(deleting ? path : path + "/" + action,
        deleting ? "DELETE" : "PATCH", { version: row.version }, token);
      if (action === "withdraw" || action === "revise") {
        if (result.internship.status !== "DRAFT") throw new Error("The listing is no longer editable.");
        navigate(path + "/edit" + search);
      } else if (deleting) {
        navigate(base + search, { replace: true, state: { notice: "Draft deleted." } });
      } else reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        if (action === "withdraw" || action === "revise") {
          navigate(path + search, { replace: true, state: { notice: "The listing changed. Check its current status before editing." } });
          return;
        }
        setConflict(true);
      }
      setError(err instanceof Error ? err.message : "Unable to change this listing.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {row.actions.includes("edit") && <Link className={secondary} to={path + "/edit" + search}>Edit</Link>}
        {Object.entries(labels).map(([action, label]) => row.actions.includes(action) &&
          <button key={action} className={secondary + (action === "delete" ? " text-red-700" : "")}
            disabled={busy || conflict} onClick={() => change(action)}>{label}</button>)}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}{" "}
        <button className="link" onClick={reload}>Reload listing</button></p>}
    </>
  );
}

function Summary({ row }: { row: Listing }) {
  const [label, color] = badges[row.displayStatus];
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold wrap-anywhere">{row.title}</h2>
        <span className={"rounded-full px-3 py-1 text-xs font-semibold " + color}>{label}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-600">
        {row.location && <span className="flex items-center gap-1 wrap-anywhere"><MapPin size={16} aria-hidden />{row.location}</span>}
        {row.workType && <span>{row.workType === "REMOTE" ? "Remote" : "Onsite"}</span>}
        {row.deadline && <span className="flex items-center gap-1"><CalendarDays size={16} aria-hidden />
          Deadline: {formatDeadline(row.deadline)}</span>}
      </div>
    </div>
  );
}

function Listings({ data }: { data: Page }) {
  const { search } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const title = params.get("title") ?? "";
  const status = params.get("status") ?? "";
  const pages = Math.ceil(data.total / data.pageSize);
  function pageLink(page: number) {
    const next = new URLSearchParams(search);
    next.set("page", String(page));
    return base + "?" + next;
  }
  return (
    <>
      <form className="mb-6 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const filters = new URLSearchParams();
        for (const key of ["title", "status"]) {
          const value = String(values.get(key)).trim();
          if (value) filters.set(key, value);
        }
        navigate({ pathname: base, search: filters.toString() });
      }}>
        <label className="min-w-0 flex-1 basis-48 text-sm font-semibold">Search by title
          <input name="title" type="search" defaultValue={title} placeholder="Search internships" className="field bg-white" />
        </label>
        <label className="text-sm font-semibold">Status
          <select className="field bg-white" name="status" defaultValue={status}>
            <option value="">All statuses</option>
            {Object.entries(badges).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button className="primary"><Search size={17} aria-hidden />Search</button>
        {(title || status) && <Link className="link py-3" to={base}>Clear filters</Link>}
      </form>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-600">{data.total} {data.total === 1 ? "internship" : "internships"}</p>
        <Link className="link inline-flex items-center gap-1" to={base + "/create" + search}><Plus size={18} />Create draft</Link>
      </div>
      {data.items.length === 0 ? (
        <section className="card text-center">
          <h2 className="font-bold">{title || status ? "No matching internships" : "No internships yet"}</h2>
          <p className="mt-2 text-slate-600">{title || status ? "Try another title or clear the filters." : "Save a private draft to get started."}</p>
        </section>
      ) : (
        <ul className="space-y-3">
          {data.items.map(row => (
            <li key={row.id}>
              <Link to={base + "/" + row.id + search} aria-label={row.title}
                className="block cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-cyan-300 hover:bg-cyan-50/50 hover:text-cyan-700">
                <Summary row={row} />
              </Link>
              {row.applicantCount !== undefined && (
                <Link className="link mt-2 inline-flex gap-2 px-3 text-sm" to={base + "/" + row.id + "/applicants"}
                  aria-label={`Manage applicants for ${row.title}`}>
                  Manage Applicants <span className="rounded-full bg-cyan-50 px-2 tabular-nums">{row.applicantCount}</span>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && <nav aria-label="Internship pages" className="mt-6 flex items-center justify-center gap-4 text-sm">
        {data.page > 1 && <Link className={secondary} to={pageLink(data.page - 1)}>Previous</Link>}
        <span>Page {data.page} of {pages}</span>
        {data.page < pages && <Link className={secondary} to={pageLink(data.page + 1)}>Next</Link>}
      </nav>}
    </>
  );
}

function Content({ token, route, reload }: { token: string; route: string; reload: () => void }) {
  const { search } = useLocation();
  const id = route.split("/")[0];
  const endpoint = !route ? base + search : route === "create" ? "/employer/profile" : base + "/" + id;
  const [data, setData] = useState<Data>();
  const [failure, setFailure] = useState("");
  const [profileStatus, setProfileStatus] = useState<string | null>();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    request<Data>(endpoint, "GET", undefined, token).then(result => {
      if (!active) return;
      if ("items" in result && result.page > 1 && !result.items.length) {
        const params = new URLSearchParams(search);
        params.set("page", String(Math.max(1, Math.ceil(result.total / result.pageSize))));
        navigate(base + "?" + params, { replace: true });
        return;
      }
      setData(result);
    }).catch(error => {
      if (active) setFailure(error.message);
    });
    return () => { active = false; };
  }, [endpoint, token, navigate, search]);

  useEffect(() => {
    if (!/^[1-9]\d*(\/edit)?$/.test(route)) return;
    let revision = 0;
    async function checkAccess() {
      const current = ++revision;
      try {
        const res = await request<Company>("/employer/profile", "GET", undefined, token);
        if (revision === current) setProfileStatus(res.profile.verificationStatus || null);
      } catch {
        if (revision === current) setProfileStatus(null);
      }
    }
    function recheck() {
      setProfileStatus(undefined);
      void checkAccess();
    }
    void checkAccess();
    window.addEventListener("focus", recheck);
    return () => { revision++; window.removeEventListener("focus", recheck); };
  }, [token, route]);

  if (failure && !data) return (
    <section className="card">
      <p role="alert">{failure}</p>
      <button className="link mt-3" onClick={reload}>Retry</button>
      <Link className="link ml-5" to={base}>Reset view</Link>
    </section>
  );
  if (!data) return <p role="status">Loading internship details...</p>;
  if ("items" in data) return <Listings data={data} />;
  if ("profile" in data) return <InternshipEditor token={token} search={search} reload={reload}
    canSubmit={data.profile.verificationStatus === "APPROVED"} />;

  const row = data.internship;
  if (route.endsWith("/edit") && row.status === "DRAFT" && row.actions.includes("edit")) {
    return <InternshipEditor token={token} search={search} initial={row} reload={reload}
      canSubmit={row.actions.includes("submit") && profileStatus === "APPROVED"} />;
  }
  return (
    <article className="card space-y-6">
      <Summary row={row} />
      {row.status !== "DRAFT" && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
        {row.status === "PENDING" ? "Withdraw this internship from review before editing it."
          : row.status === "REJECTED" ? "Start a revision to return this internship to drafts."
          : badges[row.displayStatus][0] + " internships cannot be edited."}
      </p>}
      {row.companyName && <p className="font-medium wrap-anywhere">{row.companyName}</p>}
      {row.description && <section><h3 className="font-semibold">Description</h3>
        <p className="mt-2 whitespace-pre-line wrap-anywhere text-slate-700">{row.description}</p></section>}
      {row.requirements && <section><h3 className="font-semibold">Requirements</h3>
        <p className="mt-2 whitespace-pre-line wrap-anywhere text-slate-700">{row.requirements}</p></section>}
      <Actions row={profileStatus === "APPROVED" ? row : { ...row, actions: row.actions.filter(a => a !== "close") }}
        token={token} reload={reload} />
      {["APPROVED", "EXPIRED", "CLOSED"].includes(row.displayStatus) && (
        <div className="border-t border-slate-100 pt-4">
          {profileStatus === "DEACTIVATED" ? (
            <p className="text-sm text-slate-700">
              Applicant management is unavailable while your company is deactivated.
            </p>
          ) : profileStatus === "APPROVED" ? (
            <Link className="primary w-fit" to={base + "/" + row.id + "/applicants"}>
              Manage Applicants
              {row.applicantCount !== undefined && <span> ({row.applicantCount})</span>}
            </Link>
          ) : profileStatus === undefined ? (
            <p role="status" className="text-sm text-slate-600">Checking account access...</p>
          ) : profileStatus === null ? (
            <p role="alert">Unable to verify recruitment access. <button className="link" onClick={reload}>Retry</button></p>
          ) : (
            <p>Company approval is required to manage applicants.</p>
          )}
        </div>
      )}
    </article>
  );
}

export default function EmployerInternships({ token }: { token: string }) {
  const { "*": path = "" } = useParams();
  const route = path.replace(/\/$/, "");
  const { search, key } = useLocation();
  const [revision, setRevision] = useState(0);
  const applicantsRoute = /^[1-9]\d*\/applicants$/.test(route);
  const supported = !route || route === "create" || /^[1-9]\d*(\/edit)?$/.test(route);
  return (
    <>
      {route && <Link className="link mb-5 inline-flex items-center gap-2" to={applicantsRoute ? base : base + search}>
        <ArrowLeft size={17} aria-hidden />Back to My Internships
      </Link>}
      {applicantsRoute ? (
        <EmployerApplicantsPage key={route} token={token} internshipId={route.split("/")[0]} />
      ) : supported ? (
        <Content key={key + "-" + revision} token={token} route={route} reload={() => setRevision(n => n + 1)} />
      ) : (
        <p role="status" className="card">Internship page not found</p>
      )}
    </>
  );
}
