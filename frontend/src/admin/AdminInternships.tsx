import { useEffect, useState } from "react";
import AdminDialog from "./AdminDialog";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  Clock3,
  ExternalLink,
  RefreshCw,
  ShieldX,
  X,
} from "lucide-react";
import {
  closeInternship,
  formatAdminApiError,
  formatAdminDate,
  getInternships,
  isDeadlineExpired,
  isSafeHttpUrl,
  rejectInternship,
  type AdminInternship,
  type InternshipStatus,
} from "./api";

type Props = { token: string };
type Filter = "ALL" | InternshipStatus;
type Action = "reject" | "close";

// DRAFT is recognized by the backend but has no approved admin access policy.
// Do not offer a filter that would request private draft contents.
const FILTERS: Filter[] = ["ALL", "PENDING", "APPROVED", "REJECTED", "CLOSED", "REMOVED"];

function statusClass(status: InternshipStatus) {
  if (status === "APPROVED") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "PENDING") return "bg-amber-50 text-amber-800 border-amber-200";
  if (status === "DRAFT") return "bg-violet-50 text-violet-700 border-violet-200";
  if (status === "REJECTED") return "bg-red-50 text-red-700 border-red-200";
  if (status === "CLOSED") return "bg-slate-100 text-slate-700 border-slate-300";
  return "bg-slate-50 text-slate-600 border-slate-200";
}

function versionLabel(version: number | undefined) {
  return typeof version === "number" && Number.isFinite(version) ? `v${version}` : "—";
}

// employerId is an ownership link; null means no employer link (curated or legacy),
// not proof of a particular provenance.
function ownershipLabel(employerId: number | null | undefined) {
  if (typeof employerId === "number") return `Employer #${employerId}`;
  if (employerId === null) return "Not linked to an employer";
  return "—";
}


function SourceLink({ url }: { url: string | null | undefined }) {
  if (!url) return <span className="text-slate-400">Not provided</span>;
  if (!isSafeHttpUrl(url)) return <span className="break-all text-slate-700">{url}</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 break-all text-blue-700 underline underline-offset-2"
    >
      {url}
      <ExternalLink size={14} className="shrink-0" />
    </a>
  );
}

export default function AdminInternships({ token }: Props) {
  const [filter, setFilter] = useState<Filter>("PENDING");
  const [items, setItems] = useState<AdminInternship[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ internship: AdminInternship; action: Action } | null>(null);
  const [reason, setReason] = useState("");

  useEffect(() => {
    let active = true;
    getInternships(token, filter === "ALL" ? undefined : filter)
      .then((res) => {
        if (!active) return;
        const listings = Array.isArray(res.internships) ? res.internships : [];
        // Private drafts must never be rendered with admin moderation details.
        setItems(listings.filter((internship) => internship.status !== "DRAFT"));
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(formatAdminApiError(err, "Unable to load internships."));
        setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, filter, reloadKey]);

  function refresh() {
    setLoading(true);
    setError(null);
    setReloadKey((k) => k + 1);
  }

  function openConfirm(internship: AdminInternship, action: Action) {
    if (internship.status === "DRAFT") return;
    setNotice(null);
    setReason("");
    setConfirm({ internship, action });
  }

  async function submitAction() {
    if (!confirm || busyKey !== null) return;
    const { internship, action } = confirm;
    if (internship.status === "DRAFT") {
      setConfirm(null);
      return;
    }
    const key = `${internship.id}:${action}`;
    setBusyKey(key);
    setNotice(null);
    try {
      const res = action === "reject"
        ? await rejectInternship(token, internship.id, reason.trim() || undefined)
        : await closeInternship(token, internship.id, reason.trim() || undefined);
      setNotice({ type: "success", text: res.message || (action === "reject" ? "Internship rejected." : "Internship closed.") });
      setConfirm(null);
      setReason("");
      refresh();
    } catch (err: unknown) {
      const status = (err as { status?: number }).status;
      const message = formatAdminApiError(err, "Unable to update internship.");
      if (status === 409) {
        setNotice({ type: "error", text: `Conflict or invalid transition: ${message} Refreshing list.` });
        setConfirm(null);
        refresh();
      } else {
        setNotice({ type: "error", text: message });
      }
    } finally {
      setBusyKey(null);
    }
  }

  const visibleInternships = items.filter((internship) => internship.status !== "DRAFT");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Internship Moderation</h2>
          <p className="mt-1 text-sm text-slate-600">Review submitted internships. Reject pending listings or close approved listings.</p>
        </div>
        <Link
          to="/admin/internships/new"
          className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          New Internship
        </Link>
      </div>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <div className="flex items-start gap-2">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <p>
            Approval is temporarily unavailable. Publication remains blocked until Person 4 ownership/verification/provenance contract is integrated. Expired and closed listings are preserved; records are never physically deleted here.
          </p>
        </div>
      </div>

      {notice && !confirm ? (
        <div className={`rounded-2xl border p-4 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>
          {notice.text}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => { setFilter(f); setLoading(true); setError(null); setNotice(null); }}
            className={`rounded-xl px-3 py-2 text-sm font-medium border ${filter === f ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"}`}
          >
            {f === "ALL" ? "All" : f}
          </button>
        ))}
        <button type="button" onClick={refresh} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading internships...</div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 shrink-0 text-red-600" size={18} />
            <div>
              <h3 className="font-semibold text-red-800">Unable to load internships</h3>
              <p className="mt-1 text-sm text-red-700">{error}</p>
              <button type="button" onClick={refresh} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                <RefreshCw size={15} /> Try again
              </button>
            </div>
          </div>
        </div>
      ) : visibleInternships.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <BriefcaseBusiness className="mx-auto text-slate-400" size={28} />
          <h3 className="mt-3 font-semibold text-slate-900">No internships found</h3>
          <p className="mt-1 text-sm text-slate-600">No listings match the selected filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleInternships.map((internship) => {
            const expired = isDeadlineExpired(internship.deadline);
            return (
              <article key={internship.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-slate-900">{internship.title || "Untitled internship"}</h3>
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(internship.status)}`}>
                        {internship.status}
                      </span>
                      {expired ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                          <Clock3 size={12} /> Expired
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {internship.companyName || "Company not provided"} · {internship.location || "Location not provided"} · {internship.workType || "Work type not provided"}
                    </p>
                    <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-slate-500">Experience requirement</dt>
                        <dd className="font-medium text-slate-900">{internship.noExperienceRequired ? "No experience required" : "Experience required"}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Deadline</dt>
                        <dd className={`font-medium ${expired ? "text-red-700" : "text-slate-900"}`}>
                          <CalendarClock size={13} className="mr-1 inline" />
                          {formatAdminDate(internship.deadline)}{expired ? " (expired)" : ""}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-slate-500">Original source URL</dt>
                        <dd className="font-medium text-slate-900"><SourceLink url={internship.sourceUrl} /></dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-slate-500">Description</dt>
                        <dd className="whitespace-pre-wrap text-slate-800">{internship.description?.trim() || <span className="text-slate-400">Not provided</span>}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-slate-500">Requirements</dt>
                        <dd className="whitespace-pre-wrap text-slate-800">{internship.requirements?.trim() || <span className="text-slate-400">Not provided</span>}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Version</dt>
                        <dd className="font-medium text-slate-900">{versionLabel(internship.version)}</dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Ownership</dt>
                        <dd className="font-medium text-slate-900">{ownershipLabel(internship.employerId)}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2">
                    <button
                      type="button"
                      disabled={busyKey !== null || internship.status !== "PENDING"}
                      onClick={() => openConfirm(internship, "reject")}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <ShieldX size={16} /> Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null || internship.status !== "APPROVED"}
                      onClick={() => openConfirm(internship, "close")}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircle2 size={16} /> Close
                    </button>
                    <button
                      type="button"
                      disabled
                      title="Approval is blocked until Person 4 ownership/verification/provenance integration"
                      className="inline-flex cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-700 opacity-60"
                    >
                      <CheckCircle2 size={16} /> Approve unavailable
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {confirm ? (
        <AdminDialog label="Confirm internship moderation" busy={busyKey !== null} onDismiss={() => setConfirm(null)}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {confirm.action === "reject" ? "Reject internship?" : "Close internship?"}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  {confirm.internship.title} · {confirm.internship.companyName}
                </p>
              </div>
              <button type="button" onClick={() => !busyKey && setConfirm(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            {notice?.type === "error" && <p role="alert" className="mt-3 text-sm text-red-700">{notice.text}</p>}
            <label className="mt-4 block">
              <span className="text-sm font-medium text-slate-700">Moderation reason (optional)</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={1000}
                rows={4}
                className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                placeholder="Add a reason for the moderation log (optional)"
                disabled={busyKey !== null}
              />
            </label>
            <p className="mt-2 text-xs text-slate-500">This action is recorded in the moderation log. Internship ID {confirm.internship.id} is used as the target.</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={busyKey !== null} onClick={() => setConfirm(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void submitAction()}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${confirm.action === "reject" ? "bg-red-600 hover:bg-red-700" : "bg-slate-700 hover:bg-slate-800"}`}
              >
                {busyKey !== null ? "Saving..." : confirm.action === "reject" ? "Confirm rejection" : "Confirm closing"}
              </button>
            </div>
          </div>
        </AdminDialog>
      ) : null}
    </div>
  );
}
