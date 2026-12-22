import { useEffect, useRef, useState } from "react";
import { ApiError } from "../account/api";
import AdminDialog from "./AdminDialog";
import { AlertCircle, Building2, CheckCircle2, ExternalLink, History, RefreshCw, RotateCcw, ShieldX, UserX, X } from "lucide-react";
import CompanyHistory from "./CompanyHistory";
import {
  approveEmployer,
  deactivateEmployer,
  formatAdminApiError,
  formatAdminDate,
  getEmployers,
  isSafeHttpUrl,
  reactivateEmployer,
  rejectEmployer,
  type AdminEmployer,
  type VerificationStatus,
} from "./api";

type Props = { token: string };
type Filter = "ALL" | VerificationStatus;
type Action = "approve" | "reject" | "deactivate" | "reactivate";

const FILTERS: Filter[] = ["ALL", "PENDING", "APPROVED", "REJECTED", "DEACTIVATED"];

function badgeClass(status: VerificationStatus) {
  if (status === "APPROVED") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (status === "REJECTED") return "bg-red-50 text-red-700 border-red-200";
  if (status === "DEACTIVATED") return "bg-violet-50 text-violet-700 border-violet-200";
  return "bg-amber-50 text-amber-800 border-amber-200";
}

function canApprove(status: VerificationStatus) {
  return status === "PENDING" || status === "REJECTED";
}
function canReject(status: VerificationStatus) {
  return status === "PENDING";
}
function canDeactivate(status: VerificationStatus) {
  return status === "APPROVED";
}
function canReactivate(status: VerificationStatus) {
  return status === "DEACTIVATED";
}

function requiresReason(action: Action) {
  return action === "deactivate" || action === "reactivate";
}

function actionLabel(action: Action) {
  if (action === "approve") return "Approve employer";
  if (action === "reject") return "Reject employer";
  if (action === "deactivate") return "Deactivate employer";
  return "Reactivate employer";
}

function actionConfirmLabel(action: Action) {
  if (action === "approve") return "Confirm approval";
  if (action === "reject") return "Confirm rejection";
  if (action === "deactivate") return "Confirm deactivation";
  return "Confirm reactivation";
}

function actionButtonClass(action: Action) {
  if (action === "approve") return "bg-emerald-600 hover:bg-emerald-700";
  if (action === "reject") return "bg-red-600 hover:bg-red-700";
  if (action === "deactivate") return "bg-violet-600 hover:bg-violet-700";
  return "bg-blue-600 hover:bg-blue-700";
}

function actionConsequences(action: Action) {
  if (action === "deactivate") {
    return "Deactivation will hide eligible public listings, block new applications and restricted recruitment actions, and keep the employer signed in but restricted. Existing listings, applications, and audit history are preserved.";
  }
  if (action === "reactivate") {
    return "Reactivation restores employer verification to APPROVED. Only otherwise eligible listings become available again. Closed, expired, rejected, removed, pending, and draft listings are not automatically published or reopened.";
  }
  if (action === "reject") {
    return "This records a moderation decision for the employer verification request.";
  }
  return "This records a moderation decision and may allow the employer to use approved-employer actions.";
}

function conflictMessage(code: string | undefined, fallback: string) {
  switch (code) {
    case "DEACTIVATION_REQUIRED":
      return "Approved employers must be deactivated explicitly. Use Deactivate instead of Reject.";
    case "DEACTIVATION_NOT_ALLOWED":
      return "Only an approved employer can be deactivated.";
    case "REACTIVATION_NOT_ALLOWED":
      return "Only a deactivated employer can be reactivated.";
    case "DEACTIVATED_TRANSITION_BLOCKED":
      return "Deactivated employers cannot be changed through ordinary approve/reject actions.";
    case "CONFLICT":
      return "This employer was updated by another action. Refreshing the list.";
    default:
      return fallback;
  }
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
  const [confirm, setConfirm] = useState<{ employer: AdminEmployer; action: Action } | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [historyUserId, setHistoryUserId] = useState<number | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [requestError, setRequestError] = useState("");
  const submitting = useRef(false);
  const listRevision = useRef(0);
  const noticeRef = useRef<HTMLDivElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  useEffect(() => {
    let active = true;
    const revision = listRevision.current;
    const current = () => active && revision === listRevision.current;
    getEmployers(token, filter === "ALL" ? undefined : filter)
      .then((res) => {
        if (!current()) return;
        setItems(Array.isArray(res.employers) ? res.employers : []);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!current()) return;
        setError(formatAdminApiError(err, "Unable to load employers."));
        setItems([]);
      })
      .finally(() => {
        if (current()) setLoading(false);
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

  function openConfirm(employer: AdminEmployer, action: Action) {
    if (busyUserId !== null) return;
    setNotice(null);
    setReasonError(null);
    setRequestError("");
    setReason("");
    setConfirm({ employer, action });
  }

  function closeConfirm() {
    if (busyUserId !== null) return;
    setConfirm(null);
    setReason("");
    setReasonError(null);
  }

  function validateReason(action: Action, value: string): string | null {
    const trimmed = value.trim();
    if (requiresReason(action) && !trimmed) return "A reason is required.";
    if (trimmed.length > 1000) return "Reason must be 1000 characters or less.";
    return null;
  }

  async function submitAction() {
    if (!confirm || submitting.current) return;
    const { employer, action } = confirm;
    const trimmedReason = reason.trim();
    const validation = validateReason(action, reason);
    if (validation) {
      setReasonError(validation);
      return;
    }

    submitting.current = true;
    reasonRef.current?.focus();
    setBusyUserId(employer.userId);
    setRequestError("");
    setNotice(null);
    setReasonError(null);
    try {
      const res =
        action === "approve" ? await approveEmployer(token, employer.userId, trimmedReason || undefined)
          : action === "reject" ? await rejectEmployer(token, employer.userId, trimmedReason || undefined)
            : action === "deactivate" ? await deactivateEmployer(token, employer.userId, trimmedReason)
              : await reactivateEmployer(token, employer.userId, trimmedReason);

      // Use the confirmed row even for a no-op. An open history panel must
      // reload because another administrator may have made the change.
      listRevision.current++; // Ignore a pre-transition GET started during token renewal.
      const matches = filter === "ALL" || filter === res.employer.verificationStatus;
      setItems(rows => rows.flatMap(row => row.userId !== employer.userId ? [row] : matches ? [res.employer] : []));
      if (historyUserId === employer.userId) {
        if (matches) setHistoryRevision(n => n + 1);
        else setHistoryUserId(null);
      }
      if (res.changed === false) {
        setNotice({ type: "success", text: res.message || "No change was needed. The employer is already in the requested state." });
      } else {
        setNotice({ type: "success", text: res.message || "Employer updated successfully." });
      }
      setConfirm(null);
      setReason("");
    } catch (err: unknown) {
      const status = err instanceof ApiError ? err.status : undefined;
      const code = err instanceof ApiError ? err.code : undefined;
      if (status === 409) {
        setNotice({ type: "error", text: conflictMessage(code, "Employer status conflict. Refreshing the list.") });
        setConfirm(null);
        setReason("");
        refresh();
      } else if (status === 400) {
        setReasonError(code === "VALIDATION_ERROR" && err instanceof ApiError && /^Reason is required\.?$/.test(err.message)
          ? "Reason is required." : "Please check the reason and try again.");
      } else {
        setRequestError(status === undefined ? "Unable to update employer verification. Check your connection and try again."
          : status === 404 ? "Employer profile not found. Cancel and refresh the list."
          : formatAdminApiError(err, "Unable to update employer verification. Please try again."));
      }
    } finally {
      submitting.current = false;
      setBusyUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Employer Verification</h2>
        <p className="mt-1 text-sm text-slate-600">Review employer accounts and manage verification, deactivation, and reactivation actions.</p>
      </div>

      {notice ? (
        <div ref={noticeRef} tabIndex={-1} role={notice.type === "success" ? "status" : "alert"}
          className={`rounded-2xl border p-4 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}>
          {notice.text}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            aria-pressed={filter === f}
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
        <div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading employers...</div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6">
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
                  {canApprove(emp.verificationStatus) ? (
                    <button
                      type="button"
                      disabled={busyUserId !== null}
                      onClick={() => openConfirm(emp, "approve")}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircle2 size={16} /> Approve
                    </button>
                  ) : null}
                  {canReject(emp.verificationStatus) ? (
                    <button
                      type="button"
                      disabled={busyUserId !== null}
                      onClick={() => openConfirm(emp, "reject")}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <ShieldX size={16} /> Reject
                    </button>
                  ) : null}
                  {canDeactivate(emp.verificationStatus) ? (
                    <button
                      type="button"
                      disabled={busyUserId !== null}
                      onClick={() => openConfirm(emp, "deactivate")}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <UserX size={16} /> Deactivate
                    </button>
                  ) : null}
                  {canReactivate(emp.verificationStatus) ? (
                    <button
                      type="button"
                      disabled={busyUserId !== null}
                      onClick={() => openConfirm(emp, "reactivate")}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RotateCcw size={16} /> Reactivate
                    </button>
                  ) : null}
                  <button type="button" aria-expanded={historyUserId === emp.userId}
                    aria-controls={historyUserId === emp.userId ? `history-${emp.userId}` : undefined}
                    onClick={() => setHistoryUserId(current => current === emp.userId ? null : emp.userId)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    <History size={16} /> {historyUserId === emp.userId ? "Hide History" : "View History"}
                  </button>
                </div>
              </div>
              {historyUserId === emp.userId && (
                <CompanyHistory key={historyRevision} token={token} userId={emp.userId} companyName={emp.companyName} />
              )}
            </article>
          ))}
        </div>
      )}

      {confirm ? (
        <AdminDialog label={actionLabel(confirm.action)} description="employer-target employer-consequences"
          busy={busyUserId !== null} onDismiss={closeConfirm}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 wrap-anywhere shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{actionLabel(confirm.action)}?</h3>
                <p id="employer-target" className="mt-1 text-sm text-slate-600">
                  {confirm.employer.companyName} ({confirm.employer.user.email})
                </p>
              </div>
              <button type="button" onClick={closeConfirm} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label="Close" disabled={busyUserId !== null}>
                <X size={18} />
              </button>
            </div>

            <p id="employer-consequences" className="mt-4 text-sm text-slate-700">{actionConsequences(confirm.action)}</p>
            {requestError && <p role="alert" className="mt-3 text-sm text-red-700">{requestError}</p>}

            <label className="mt-4 block">
              <span className="text-sm font-medium text-slate-700">
                Moderation reason {requiresReason(confirm.action) ? <span className="text-red-600">(required)</span> : <span className="text-slate-500">(optional)</span>}
              </span>
              <textarea
                ref={reasonRef}
                value={reason}
                onChange={(e) => { setReason(e.target.value); setReasonError(validateReason(confirm.action, e.target.value)); }}
                maxLength={1000}
                rows={4}
                required={requiresReason(confirm.action)}
                className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                placeholder={requiresReason(confirm.action) ? "Enter a reason (required)" : "Add a reason for the moderation log (optional)"}
                readOnly={busyUserId !== null}
                aria-invalid={reasonError ? "true" : "false"}
                aria-describedby="employer-action-reason-help reason-count"
              />
            </label>
            <div className="mt-2 flex items-center justify-between gap-3">
              <p id="employer-action-reason-help" role={reasonError ? "alert" : undefined} className={`text-xs ${reasonError ? "text-red-700" : "text-slate-500"}`}>
                {reasonError || "Changes are recorded in the moderation log."}
              </p>
              <span id="reason-count" className="text-xs text-slate-500">{reason.length}/1000</span>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={busyUserId !== null} onClick={closeConfirm} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                disabled={busyUserId !== null || !!validateReason(confirm.action, reason)}
                onClick={() => void submitAction()}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${actionButtonClass(confirm.action)}`}
              >
                {busyUserId !== null ? <span role="status">Saving...</span> : actionConfirmLabel(confirm.action)}
              </button>
            </div>
          </div>
        </AdminDialog>
      ) : null}
    </div>
  );
}
