import { useEffect, useState } from "react";
import { AlertCircle, Building2, CheckCircle2, ExternalLink, History, RefreshCw, ShieldX, X } from "lucide-react";
import CompanyHistory from "./CompanyHistory";
import {
  approveEmployer,
  formatAdminApiError,
  formatAdminDate,
  getEmployers,
  isSafeHttpUrl,
  rejectEmployer,
  type AdminEmployer,
  type VerificationStatus,
} from "./api";

type Props = { token: string };
type Filter = "ALL" | VerificationStatus;

const FILTERS: Filter[] = ["ALL", "PENDING", "APPROVED", "REJECTED", "DEACTIVATED"];

function badgeClass(status: VerificationStatus) {
  if (status === "APPROVED") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "REJECTED") return "bg-red-50 text-red-700 border-red-200";
  if (status === "DEACTIVATED") return "bg-violet-50 text-violet-700 border-violet-200";
  return "bg-amber-50 text-amber-800 border-amber-200";
}

// No ordinary approve/reject action may reactivate a deactivated employer.
function canChangeVerification(status: VerificationStatus) {
  return status !== "DEACTIVATED";
}


function Website({ url }: { url: string | null }) {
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

export default function AdminEmployers({ token }: Props) {
  const [filter, setFilter] = useState<Filter>("PENDING");
  const [items, setItems] = useState<AdminEmployer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ employer: AdminEmployer; action: "approve" | "reject" } | null>(null);
  const [reason, setReason] = useState("");
  const [historyUserId, setHistoryUserId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    getEmployers(token, filter === "ALL" ? undefined : filter)
      .then((res) => {
        if (!active) return;
        setItems(Array.isArray(res.employers) ? res.employers : []);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(formatAdminApiError(err, "Unable to load employers."));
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
    setHistoryUserId(null);
    setLoading(true);
    setError(null);
    setReloadKey((k) => k + 1);
  }

  function openConfirm(employer: AdminEmployer, action: "approve" | "reject") {
    if (!canChangeVerification(employer.verificationStatus)) return;
    setNotice(null);
    setReason("");
    setConfirm({ employer, action });
  }

  async function submitAction() {
    if (!confirm || busyUserId !== null) return;
    const { employer, action } = confirm;
    if (!canChangeVerification(employer.verificationStatus)) {
      setConfirm(null);
      return;
    }
    setBusyUserId(employer.userId);
    setNotice(null);
    try {
      const res = action === "approve"
        ? await approveEmployer(token, employer.userId, reason.trim() || undefined)
        : await rejectEmployer(token, employer.userId, reason.trim() || undefined);
      setNotice({ type: "success", text: res.message || (action === "approve" ? "Employer approved." : "Employer rejected.") });
      setConfirm(null);
      setReason("");
      refresh();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to update employer verification.";
      // ApiError shape from request() includes status/message; show conflict clearly.
      const status = (err as { status?: number }).status;
      if (status === 409) {
        setNotice({ type: "error", text: `${message} Refreshing list.` });
        setConfirm(null);
        refresh();
      } else {
        setNotice({ type: "error", text: message });
      }
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Employer Verification</h2>
        <p className="mt-1 text-sm text-slate-600">Review employer accounts and approve or reject verification requests.</p>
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
            onClick={() => { if (filter !== f) { setHistoryUserId(null); setFilter(f); setLoading(true); setError(null); } }}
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
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading employers...</div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 shrink-0 text-red-600" size={18} />
            <div>
              <h3 className="font-semibold text-red-800">Unable to load employers</h3>
              <p className="mt-1 text-sm text-red-700">{error}</p>
              <button type="button" onClick={refresh} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
                <RefreshCw size={15} /> Try again
              </button>
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <Building2 className="mx-auto text-slate-400" size={28} />
          <h3 className="mt-3 font-semibold text-slate-900">No employers found</h3>
          <p className="mt-1 text-sm text-slate-600">No employer accounts match the selected filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((emp) => (
            <article key={emp.userId} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold text-slate-900">{emp.companyName || "Unnamed company"}</h3>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${badgeClass(emp.verificationStatus)}`}>
                      {emp.verificationStatus}
                    </span>
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${emp.user.isActive ? "border-slate-200 bg-slate-50 text-slate-700" : "border-red-200 bg-red-50 text-red-700"}`}>
                      {emp.user.isActive ? "Account active" : "Account inactive"}
                    </span>
                  </div>
                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-slate-500">Employer name</dt><dd className="font-medium text-slate-900">{emp.user.name || "—"}</dd></div>
                    <div><dt className="text-slate-500">Email</dt><dd className="break-all font-medium text-slate-900">{emp.user.email || "—"}</dd></div>
                    <div><dt className="text-slate-500">Company website</dt><dd className="font-medium text-slate-900"><Website url={emp.companyWebsite} /></dd></div>
                    <div><dt className="text-slate-500">Registration number</dt><dd className="font-medium text-slate-900">{emp.registrationNumber || <span className="text-slate-400">Not provided</span>}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-slate-500">Company address</dt><dd className="font-medium text-slate-900">{emp.companyAddress || <span className="text-slate-400">Not provided</span>}</dd></div>
                    <div><dt className="text-slate-500">Requested/created</dt><dd className="text-slate-700">{formatAdminDate(emp.createdAt)}</dd></div>
                    <div><dt className="text-slate-500">Last updated</dt><dd className="text-slate-700">{formatAdminDate(emp.updatedAt)}</dd></div>
                  </dl>
                </div>
                <div className="flex flex-wrap gap-2 lg:max-w-xs lg:flex-col">
                  {emp.verificationStatus === "DEACTIVATED" ? (
                    <p className="self-start text-xs text-slate-500 lg:self-end lg:text-right">
                      Reactivation requires a dedicated workflow; ordinary verification actions are unavailable.
                    </p>
                  ) : null}
                  <button
                    type="button"
                    disabled={busyUserId !== null || !canChangeVerification(emp.verificationStatus) || emp.verificationStatus === "APPROVED"}
                    onClick={() => openConfirm(emp, "approve")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2 size={16} /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyUserId !== null || !canChangeVerification(emp.verificationStatus) || emp.verificationStatus === "REJECTED"}
                    onClick={() => openConfirm(emp, "reject")}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldX size={16} /> Reject
                  </button>
                  <button type="button" aria-expanded={historyUserId === emp.userId}
                    aria-controls={historyUserId === emp.userId ? `history-${emp.userId}` : undefined}
                    onClick={() => setHistoryUserId(current => current === emp.userId ? null : emp.userId)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    <History size={16} /> {historyUserId === emp.userId ? "Hide History" : "View History"}
                  </button>
                </div>
              </div>
              {historyUserId === emp.userId && (
                <CompanyHistory token={token} userId={emp.userId} companyName={emp.companyName} />
              )}
            </article>
          ))}
        </div>
      )}

      {confirm ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Confirm employer verification">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {confirm.action === "approve" ? "Approve employer?" : "Reject employer?"}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  {confirm.employer.companyName} ({confirm.employer.user.email})
                </p>
              </div>
              <button type="button" onClick={() => !busyUserId && setConfirm(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <label className="mt-4 block">
              <span className="text-sm font-medium text-slate-700">Moderation reason (optional)</span>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={1000}
                rows={4}
                className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                placeholder="Add a reason for the moderation log (optional)"
                disabled={busyUserId !== null}
              />
            </label>
            <p className="mt-2 text-xs text-slate-500">This action is recorded in the moderation log. The employer account ID (userId {confirm.employer.userId}) is used as the target.</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={busyUserId !== null} onClick={() => setConfirm(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                disabled={busyUserId !== null}
                onClick={() => void submitAction()}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${confirm.action === "approve" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"}`}
              >
                {busyUserId !== null ? "Saving..." : confirm.action === "approve" ? "Confirm approval" : "Confirm rejection"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
