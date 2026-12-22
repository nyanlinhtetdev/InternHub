import { useEffect, useState } from "react";
import AdminDialog from "./AdminDialog";
import { AlertCircle, Eye, RefreshCw, ScrollText, X } from "lucide-react";
import {
  formatAdminApiError,
  formatAdminDate,
  getModerationLogs,
  moderationActionLabel as actionLabel,
  type AdminModerationLog,
  type ModerationActionType,
  type ModerationTargetType,
} from "./api";

type Props = { token: string };
type ActionFilter = "ALL" | ModerationActionType;
type TargetFilter = "ALL" | ModerationTargetType;

const ACTION_FILTERS: ActionFilter[] = [
  "ALL",
  "APPROVE_EMPLOYER",
  "REJECT_EMPLOYER",
  "DEACTIVATE_EMPLOYER",
  "REACTIVATE_EMPLOYER",
  "APPROVE_INTERNSHIP",
  "REJECT_INTERNSHIP",
  "CLOSE_INTERNSHIP",
  "CREATE_INTERNSHIP",
  "RESOLVE_REPORT",
  "DISMISS_REPORT",
];

const TARGET_FILTERS: TargetFilter[] = ["ALL", "EMPLOYER", "INTERNSHIP", "REPORT"];
const PAGE_SIZE = 10;

function actionClass(action: ModerationActionType) {
  if (action === "DEACTIVATE_EMPLOYER") return "bg-violet-50 text-violet-700 border-violet-200";
  if (action === "REACTIVATE_EMPLOYER") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (action.startsWith("APPROVE") || action === "RESOLVE_REPORT") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (action.startsWith("REJECT") || action === "DISMISS_REPORT") {
    return "bg-red-50 text-red-700 border-red-200";
  }
  if (action.startsWith("CLOSE")) return "bg-slate-100 text-slate-700 border-slate-300";
  if (action.startsWith("CREATE")) return "bg-blue-50 text-blue-700 border-blue-200";
  return "bg-slate-50 text-slate-700 border-slate-200";
}

function targetLabel(target: ModerationTargetType) {
  if (target === "EMPLOYER") return "Employer";
  if (target === "INTERNSHIP") return "Internship";
  return "Report";
}

export default function AdminModerationLogs({ token }: Props) {
  const [actionType, setActionType] = useState<ActionFilter>("ALL");
  const [targetType, setTargetType] = useState<TargetFilter>("ALL");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AdminModerationLog[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<AdminModerationLog | null>(null);

  useEffect(() => {
    let active = true;
    getModerationLogs(token, {
      actionType: actionType === "ALL" ? undefined : actionType,
      targetType: targetType === "ALL" ? undefined : targetType,
      page,
      pageSize: PAGE_SIZE,
    })
      .then((res) => {
        if (!active) return;
        const nextItems = Array.isArray(res.items) ? res.items : [];
        setItems(nextItems);
        setTotal(typeof res.total === "number" ? res.total : 0);
        if (nextItems.length === 0 && page > 1 && (res.total ?? 0) > 0) {
          setPage((p) => Math.max(1, p - 1));
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(formatAdminApiError(err, "Unable to load moderation logs."));
        setItems([]);
        setTotal(0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, actionType, targetType, page, reloadKey]);

  function refresh() {
    setLoading(true);
    setError(null);
    setReloadKey((k) => k + 1);
  }

  function clearFilters() {
    setActionType("ALL");
    setTargetType("ALL");
    setPage(1);
    setLoading(true);
    setError(null);
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Moderation Logs</h2>
        <p className="mt-1 text-sm text-slate-600">Read-only audit history of admin moderation actions.</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] lg:items-end">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Action type</span>
            <select
              value={actionType}
              onChange={(e) => { setActionType(e.target.value as ActionFilter); setPage(1); setLoading(true); setError(null); }}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              {ACTION_FILTERS.map((v) => (
                <option key={v} value={v}>{v === "ALL" ? "All actions" : actionLabel(v as ModerationActionType)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Target type</span>
            <select
              value={targetType}
              onChange={(e) => { setTargetType(e.target.value as TargetFilter); setPage(1); setLoading(true); setError(null); }}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              {TARGET_FILTERS.map((v) => (
                <option key={v} value={v}>{v === "ALL" ? "All targets" : targetLabel(v as ModerationTargetType)}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={clearFilters} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Clear filters
          </button>
          <button type="button" onClick={refresh} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading moderation logs...</div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 shrink-0 text-red-600" size={18} />
            <div>
              <h3 className="font-semibold text-red-800">Unable to load moderation logs</h3>
              <p className="mt-1 text-sm text-red-700">{error}</p>
              <button type="button" onClick={refresh} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                <RefreshCw size={15} /> Try again
              </button>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <ScrollText className="mx-auto text-slate-400" size={28} />
          <h3 className="mt-3 font-semibold text-slate-900">No moderation logs found</h3>
          <p className="mt-1 text-sm text-slate-600">No audit records match the selected filters.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((log) => (
            <article key={log.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900">Log #{log.id}</h3>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${actionClass(log.actionType)}`}>
                      {actionLabel(log.actionType)}
                    </span>
                    <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {targetLabel(log.targetType)}
                    </span>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-slate-500">Admin</dt>
                      <dd className="font-medium text-slate-900">{log.admin?.name?.trim() || "Unknown admin"}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Created</dt>
                      <dd className="font-medium text-slate-900">{formatAdminDate(log.createdAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Target</dt>
                      <dd className="font-medium text-slate-900">{targetLabel(log.targetType)} #{log.targetId}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Status change</dt>
                      <dd className="font-medium text-slate-900">{(log.previousStatus || "—") + " → " + (log.newStatus || "—")}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-slate-500">Reason</dt>
                      <dd className="whitespace-pre-wrap break-words text-slate-800">{log.reason?.trim() || <span className="text-slate-400">No reason provided</span>}</dd>
                    </div>
                  </dl>
                </div>
                <div className="shrink-0">
                  <button type="button" onClick={() => setSelected(log)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    <Eye size={16} /> View details
                  </button>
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

      {selected ? (
        <AdminDialog label="Moderation log details" onDismiss={() => setSelected(null)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Moderation log #{selected.id}</h3>
                <p className="mt-1 text-sm text-slate-600">Read-only audit record.</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Close details">
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${actionClass(selected.actionType)}`}>{actionLabel(selected.actionType)}</span>
                <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">{targetLabel(selected.targetType)}</span>
              </div>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div><dt className="text-slate-500">Admin</dt><dd className="font-medium text-slate-900">{selected.admin?.name?.trim() || "Unknown admin"}</dd></div>
                <div><dt className="text-slate-500">Admin ID</dt><dd className="font-medium text-slate-900">{selected.adminId}</dd></div>
                <div><dt className="text-slate-500">Target type</dt><dd className="font-medium text-slate-900">{targetLabel(selected.targetType)}</dd></div>
                <div><dt className="text-slate-500">Target ID</dt><dd className="font-medium text-slate-900">{selected.targetId}</dd></div>
                <div><dt className="text-slate-500">Previous status</dt><dd className="font-medium text-slate-900">{selected.previousStatus || "—"}</dd></div>
                <div><dt className="text-slate-500">New status</dt><dd className="font-medium text-slate-900">{selected.newStatus || "—"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-slate-500">Reason</dt><dd className="whitespace-pre-wrap break-words text-slate-800">{selected.reason?.trim() || <span className="text-slate-400">No reason provided</span>}</dd></div>
                <div className="sm:col-span-2"><dt className="text-slate-500">Created timestamp</dt><dd className="font-medium text-slate-900">{formatAdminDate(selected.createdAt)}</dd></div>
              </dl>
              {selected.targetType === "EMPLOYER" ? (
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  Note: for employer actions, the target ID uses the employer account user ID (existing provisional contract).
                </p>
              ) : null}
            </div>
          </div>
        </AdminDialog>
      ) : null}
    </div>
  );
}
