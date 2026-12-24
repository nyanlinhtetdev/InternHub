import { formatDeadline } from "../deadline";
import { useEffect, useState } from "react";
import AdminDialog from "./AdminDialog";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Flag,
  RefreshCw,
  X,
} from "lucide-react";
import {
  formatAdminApiError,
  formatAdminDate,
  getReportById,
  getReports,
  isSafeHttpUrl,
  resolveReport,
  type AdminReport,
  type ReportStatus,
} from "./api";

type Props = { token: string };
type Filter = "ALL" | ReportStatus;

const FILTERS: Filter[] = ["ALL", "OPEN", "UNDER_REVIEW", "RESOLVED", "DISMISSED"];
const PAGE_SIZE = 10;

function statusClass(status: ReportStatus) {
  if (status === "OPEN") return "bg-amber-50 text-amber-800 border-amber-200";
  if (status === "UNDER_REVIEW") return "bg-cyan-50 text-cyan-700 border-cyan-200";
  if (status === "RESOLVED") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  return "bg-slate-100 text-slate-700 border-slate-300";
}


function SourceLink({ url }: { url: string | null | undefined }) {
  if (!url) return <span className="text-slate-400">Not provided</span>;
  if (!isSafeHttpUrl(url)) return <span className="break-all text-slate-700">{url}</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-cyan-700 underline underline-offset-2">
      {url}
      <ExternalLink size={14} className="shrink-0" />
    </a>
  );
}

function canResolve(status: ReportStatus) {
  return status === "OPEN" || status === "UNDER_REVIEW";
}

export default function AdminReports({ token }: Props) {
  const [filter, setFilter] = useState<Filter>("OPEN");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AdminReport[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AdminReport | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [resolveTarget, setResolveTarget] = useState<AdminReport | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [resolveError, setResolveError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getReports(token, { status: filter === "ALL" ? undefined : filter, page, pageSize: PAGE_SIZE })
      .then((res) => {
        if (!active) return;
        const nextItems = Array.isArray(res.items) ? res.items : [];
        setItems(nextItems);
        setTotal(typeof res.total === "number" ? res.total : 0);
        // If page became empty after resolution and not first page, step back.
        if (nextItems.length === 0 && page > 1 && (res.total ?? 0) > 0) {
          setPage((p) => Math.max(1, p - 1));
        }
        setError(null);
        // If resolve dialog is open, rebind to freshest list item or close if obsolete.
        setResolveTarget((prev) => {
          if (!prev) return prev;
          const latest = nextItems.find((r) => r.id === prev.id);
          if (!latest) return prev;
          if (!canResolve(latest.status)) return null;
          return latest;
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(formatAdminApiError(err, "Unable to load reports."));
        setItems([]);
        setTotal(0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, filter, page, reloadKey]);

  useEffect(() => {
    if (detailId === null) return;
    let active = true;
    getReportById(token, detailId)
      .then((res) => {
        if (!active) return;
        setDetail(res.report);
        setDetailError(null);
        setResolveTarget((prev) => {
          if (!prev || prev.id !== res.report.id) return prev;
          if (!canResolve(res.report.status)) return null;
          return res.report;
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setDetailError(formatAdminApiError(err, "Unable to load report details."));
        setDetail(null);
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, detailId, reloadKey]);

  function refresh() {
    setLoading(true);
    setError(null);
    if (detailId !== null) {
      setDetailLoading(true);
      setDetailError(null);
    }
    setReloadKey((k) => k + 1);
  }


  function openDetail(report: AdminReport) {
    setNotice(null);
    setDetailError(null);
    setDetailLoading(true);
    setDetail(report);
    setDetailId(report.id);
  }

  function closeDetail() {
    if (resolvingId !== null) return;
    setDetailId(null);
    setDetail(null);
    setDetailError(null);
  }

  function openResolve(report: AdminReport) {
    const latest = (detail && detail.id === report.id ? detail : items.find((r) => r.id === report.id)) || report;
    if (!canResolve(latest.status)) {
      setNotice({ type: "error", text: `Report #${latest.id} cannot be resolved because it is already ${latest.status.replace("_", " ").toLowerCase()}.` });
      refresh();
      return;
    }
    setNotice(null);
    setResolveError(null);
    setResolutionNote("");
    setResolveTarget(latest);
  }

  async function submitResolve() {
    if (!resolveTarget || resolvingId !== null) return;
    const targetId = resolveTarget.id;
    const latest = (detail && detail.id === targetId ? detail : items.find((r) => r.id === targetId)) || resolveTarget;
    if (!canResolve(latest.status)) {
      setResolveTarget(null);
      setResolveError(null);
      setNotice({ type: "error", text: `Report #${targetId} can no longer be resolved. It is already ${latest.status.replace("_", " ").toLowerCase()}.` });
      refresh();
      return;
    }
    const note = resolutionNote.trim();
    if (!note) {
      setResolveError("Resolution details are required.");
      return;
    }
    if (note.length > 1000) {
      setResolveError("Resolution details must be 1000 characters or less.");
      return;
    }
    if (!window.confirm(`Resolve report #${targetId}? This action records a moderation log entry.`)) return;

    setResolvingId(targetId);
    setResolveError(null);
    setNotice(null);
    try {
      const res = await resolveReport(token, targetId, note);
      // Ignore delayed/stale response if a different report is now targeted.
      if (resolveTarget?.id && resolveTarget.id !== targetId) return;
      setNotice({ type: "success", text: res.message || "Report resolved successfully." });
      setResolveTarget(null);
      setResolutionNote("");
      // Refresh list and any open detail.
      refresh();
    } catch (err: unknown) {
      const status = (err as { status?: number }).status;
      const message = formatAdminApiError(err, "Unable to resolve report.");
      if (status === 409 || status === 404) {
        // Obsolete/stale dialog: close safely and refresh latest state.
        setResolveTarget(null);
        setResolutionNote("");
        setResolveError(null);
        setNotice({ type: "error", text: status === 409 ? `Conflict: ${message}` : message });
        refresh();
      } else {
        // Preserve note for retry on transient/validation errors.
        setResolveError(message);
      }
    } finally {
      setResolvingId((current) => (current === targetId ? null : current));
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Report Management</h2>
        <p className="mt-1 text-sm text-slate-600">Review user-submitted internship reports and record resolutions.</p>
      </div>

      {notice ? (
        <div className={`rounded-2xl border p-4 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>
          {notice.text}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => { setFilter(f); setPage(1); setNotice(null); setLoading(true); setError(null); }}
            className={`rounded-xl px-3 py-2 text-sm font-medium border ${filter === f ? "bg-cyan-700 text-white border-cyan-700" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"}`}
          >
            {f === "ALL" ? "All" : f.replace("_", " ")}
          </button>
        ))}
        <button type="button" onClick={refresh} className="ml-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading reports...</div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 shrink-0 text-red-600" size={18} />
            <div>
              <h3 className="font-semibold text-red-800">Unable to load reports</h3>
              <p className="mt-1 text-sm text-red-700">{error}</p>
              <button type="button" onClick={refresh} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                <RefreshCw size={15} /> Try again
              </button>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <Flag className="mx-auto text-slate-400" size={28} />
          <h3 className="mt-3 font-semibold text-slate-900">No reports found</h3>
          <p className="mt-1 text-sm text-slate-600">No reports match the selected filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((report) => (
            <article key={report.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900">Report #{report.id}</h3>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(report.status)}`}>
                      {report.status.replace("_", " ")}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {(report.internship?.title || "Unknown internship")} · {(report.internship?.companyName || "External listing")}
                  </p>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-slate-500">Reporter</dt>
                      <dd className="font-medium text-slate-900">{report.reporter?.name?.trim() || "Unknown reporter"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Created</dt>
                      <dd className="font-medium text-slate-900">{formatAdminDate(report.createdAt)}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500">Reason</dt>
                      <dd className="whitespace-pre-wrap break-words text-slate-800">{report.reason || <span className="text-slate-400">Not provided</span>}</dd>
                    </div>
                    {report.resolutionNote ? (
                      <div className="sm:col-span-2">
                        <dt className="text-slate-500">Resolution note</dt>
                        <dd className="whitespace-pre-wrap break-words text-slate-800">{report.resolutionNote}</dd>
                      </div>
                    ) : null}
                    {report.resolvedAt ? (
                      <div>
                        <dt className="text-slate-500">Resolved at</dt>
                        <dd className="font-medium text-slate-900">{formatAdminDate(report.resolvedAt)}</dd>
                      </div>
                    ) : null}
                    {report.resolvedByAdmin?.name ? (
                      <div>
                        <dt className="text-slate-500">Resolved by</dt>
                        <dd className="font-medium text-slate-900">{report.resolvedByAdmin.name}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
                <div className="flex shrink-0 flex-col gap-2">
                  <button type="button" onClick={() => openDetail(report)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    <Eye size={16} /> View details
                  </button>
                  {canResolve(report.status) ? (
                    <button type="button" onClick={() => openResolve(report)} disabled={resolvingId !== null} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
                      <CheckCircle2 size={16} /> Resolve
                    </button>
                  ) : (
                    <span className="px-1 py-2 text-center text-xs text-slate-500">No further actions</span>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Total: <span className="font-semibold text-slate-900">{total}</span> · Page <span className="font-semibold text-slate-900">{safePage}</span> of <span className="font-semibold text-slate-900">{totalPages}</span>
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => { setLoading(true); setError(null); setPage((p) => Math.max(1, p - 1)); }} disabled={loading || safePage <= 1} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
            Previous
          </button>
          <button type="button" onClick={() => { setLoading(true); setError(null); setPage((p) => Math.min(totalPages, p + 1)); }} disabled={loading || safePage >= totalPages} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
            Next
          </button>
        </div>
      </div>

      {detailId !== null ? (
        <AdminDialog label="Report details" onDismiss={closeDetail}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Report #{detailId}</h3>
                <p className="mt-1 text-sm text-slate-600">Full report details (read-only).</p>
              </div>
              <button type="button" onClick={closeDetail} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Close details">
                <X size={18} />
              </button>
            </div>

            {detailLoading ? (
              <p className="mt-4 text-sm text-slate-600">Loading report details...</p>
            ) : detailError ? (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <p>{detailError}</p>
                <button type="button" onClick={refresh} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700">
                  <RefreshCw size={14} /> Retry
                </button>
              </div>
            ) : detail ? (
              <div className="mt-4 space-y-4 text-sm">
                <div className="flex flex-wrap gap-2">
                  <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClass(detail.status)}`}>{detail.status.replace("_", " ")}</span>
                </div>
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div><dt className="text-slate-500">Internship</dt><dd className="font-medium text-slate-900">{detail.internship?.title || "Unknown internship"}</dd></div>
                  <div><dt className="text-slate-500">Company</dt><dd className="font-medium text-slate-900">{detail.internship?.companyName || "External listing"}</dd></div>
                  <div><dt className="text-slate-500">Internship status</dt><dd className="font-medium text-slate-900">{detail.internship?.status || "—"}</dd></div>
                  <div><dt className="text-slate-500">{detail.internship?.isAutoDeadline ? "Listing expires" : "Deadline"}</dt><dd className="font-medium text-slate-900">{detail.internship?.deadline ? formatDeadline(detail.internship.deadline) : "Not provided"}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-slate-500">Source URL</dt><dd className="font-medium text-slate-900"><SourceLink url={detail.internship?.sourceUrl} /></dd></div>
                  <div><dt className="text-slate-500">Reporter</dt><dd className="font-medium text-slate-900">{detail.reporter?.name?.trim() || "Unknown reporter"}</dd></div>
                  <div><dt className="text-slate-500">Created</dt><dd className="font-medium text-slate-900">{formatAdminDate(detail.createdAt)}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-slate-500">Reason</dt><dd className="whitespace-pre-wrap break-words text-slate-800">{detail.reason}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-slate-500">Resolution note</dt><dd className="whitespace-pre-wrap break-words text-slate-800">{detail.resolutionNote || <span className="text-slate-400">Not resolved</span>}</dd></div>
                  <div><dt className="text-slate-500">Resolved at</dt><dd className="font-medium text-slate-900">{formatAdminDate(detail.resolvedAt)}</dd></div>
                  <div><dt className="text-slate-500">Resolved by</dt><dd className="font-medium text-slate-900">{detail.resolvedByAdmin?.name?.trim() || "—"}</dd></div>
                </dl>
                {canResolve(detail.status) ? (
                  <div className="pt-2">
                    <button type="button" onClick={() => { setResolveTarget(detail); setResolutionNote(""); setResolveError(null); }} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                      <CheckCircle2 size={16} /> Resolve report
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </AdminDialog>
      ) : null}

      {resolveTarget ? (
        <AdminDialog label="Resolve report" busy={resolvingId !== null} onDismiss={() => { setResolveTarget(null); setResolveError(null); }}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Resolve report #{resolveTarget.id}</h3>
                <p className="mt-1 text-sm text-slate-600">Provide a clear resolution note. This action is recorded in moderation logs.</p>
              </div>
              <button type="button" onClick={() => { if (resolvingId === null) { setResolveTarget(null); setResolveError(null); } }} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Close resolve dialog">
                <X size={18} />
              </button>
            </div>

            <label className="mt-4 block">
              <span className="text-sm font-medium text-slate-700">Resolution note *</span>
              <textarea
                value={resolutionNote}
                onChange={(e) => { setResolutionNote(e.target.value); setResolveError(null); }}
                maxLength={1000}
                rows={5}
                className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                placeholder="Describe what was reviewed and why the report is resolved"
                disabled={resolvingId !== null}
              />
            </label>
            <div className="mt-1 flex items-center justify-between text-xs">
              <span role={resolveError ? "alert" : undefined} className={resolveError ? "text-red-600" : "text-slate-500"}>{resolveError || "Required. Max 1000 characters."}</span>
              <span className="text-slate-400">{resolutionNote.trim().length}/1000</span>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={resolvingId !== null} onClick={() => { setResolveTarget(null); setResolveError(null); }} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Cancel
              </button>
              <button type="button" disabled={resolvingId !== null} onClick={() => void submitResolve()} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {resolvingId !== null ? "Resolving..." : "Confirm resolve"}
              </button>
            </div>
          </div>
        </AdminDialog>
      ) : null}
    </div>
  );
}
