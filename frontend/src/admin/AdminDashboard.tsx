import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, BarChart3, Briefcase, Flag, RefreshCw, ScrollText, Shield, Users } from "lucide-react";
import { formatAdminApiError, formatAdminDate, getDashboardStats, getModerationLogs, type AdminModerationLog, type DashboardStats, type InternshipStatus, type VerificationStatus } from "./api";

type Props = { token: string };

const EMPLOYER_STATUSES: VerificationStatus[] = ["PENDING", "APPROVED", "REJECTED", "DEACTIVATED"];
const INTERNSHIP_STATUSES: InternshipStatus[] = ["PENDING", "APPROVED", "REJECTED", "CLOSED", "REMOVED", "DRAFT"];

function displayValue(value: number | undefined | null): string | number {
  return typeof value === "number" && Number.isFinite(value) ? value : "—";
}

function statusEntries<T extends string>(statuses: readonly T[], counts: Partial<Record<T, number>> | undefined): Array<[string, number | string]> {
  return statuses.map((status) => [status, displayValue(counts?.[status])]);
}

function StatCard({
  label,
  value,
  icon,
  hint,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-600">{label}</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
          {hint ? <p className="mt-2 text-xs text-slate-500">{hint}</p> : null}
        </div>
        <div className="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-600">{icon}</div>
      </div>
    </div>
  );
}

function Breakdown({
  title,
  entries,
}: {
  title: string;
  entries: Array<[string, number | string]>;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <dl className="mt-4 space-y-3">
        {entries.map(([key, value]) => (
          <div key={key} className="flex items-center justify-between gap-4 text-sm">
            <dt className="text-slate-600">{key.replaceAll("_", " ")}</dt>
            <dd className="font-semibold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; stats: DashboardStats };

type LogsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: AdminModerationLog[] };

function actionLabel(action: string) {
  return action.replaceAll("_", " ");
}

export default function AdminDashboard({ token }: Props) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [logsState, setLogsState] = useState<LogsState>({ status: "loading" });
  const [logsReloadKey, setLogsReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    getDashboardStats(token)
      .then((res) => {
        if (!active) return;
        if (!res || !res.stats) {
          setState({ status: "error", message: "Dashboard statistics were not available." });
          return;
        }
        setState({ status: "ready", stats: res.stats });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setState({
          status: "error",
          message: formatAdminApiError(err, "Unable to load dashboard statistics."),
        });
      });
    return () => {
      active = false;
    };
  }, [token, reloadKey]);

  useEffect(() => {
    let active = true;
    getModerationLogs(token, { page: 1, pageSize: 5 })
      .then((res) => {
        if (!active) return;
        setLogsState({ status: "ready", items: Array.isArray(res.items) ? res.items : [] });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLogsState({ status: "error", message: formatAdminApiError(err, "Unable to load recent moderation activity.") });
      });
    return () => {
      active = false;
    };
  }, [token, logsReloadKey]);

  function retry() {
    setState({ status: "loading" });
    setReloadKey((k) => k + 1);
  }

  function retryLogs() {
    setLogsState({ status: "loading" });
    setLogsReloadKey((k) => k + 1);
  }

  if (state.status === "loading") {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
        Loading dashboard statistics...
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 shrink-0 text-red-600" size={18} />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-red-800">Unable to load dashboard</h2>
            <p className="mt-1 text-sm text-red-700">{state.message}</p>
            <button
              type="button"
              onClick={retry}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              <RefreshCw size={15} />
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const stats = state.stats;
  const pendingEmployers = displayValue(stats.employers?.byVerificationStatus?.PENDING);
  const deactivatedEmployers = displayValue(stats.employers?.byVerificationStatus?.DEACTIVATED);
  const pendingInternships = displayValue(stats.internships?.byStatus?.PENDING);
  const draftInternships = displayValue(stats.internships?.byStatus?.DRAFT);
  const activeInternships = displayValue(stats.internships?.active);
  const reportsTotal = displayValue(stats.reports?.total);
  const openReportsValue =
    typeof stats.reports?.byStatus?.OPEN === "number" && typeof stats.reports?.byStatus?.UNDER_REVIEW === "number"
      ? stats.reports.byStatus.OPEN + stats.reports.byStatus.UNDER_REVIEW
      : "—";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Dashboard</h2>
        <p className="mt-1 text-sm text-slate-600">
          Overview of users, employers, internships, and moderation activity.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total users" value={displayValue(stats.users?.total)} icon={<Users size={18} />} />
        <StatCard
          label="Employers pending verification"
          value={pendingEmployers}
          icon={<Shield size={18} />}
          hint={`${displayValue(stats.employers?.total)} total employers · ${deactivatedEmployers} deactivated`}
        />
        <StatCard
          label="Active internships"
          value={activeInternships}
          icon={<Briefcase size={18} />}
          hint={`${pendingInternships} pending review · ${draftInternships} private drafts`}
        />
        <StatCard
          label="Open reports"
          value={openReportsValue}
          icon={<Flag size={18} />}
          hint={`${reportsTotal} total reports`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <Breakdown title="Users by role" entries={Object.entries(stats.users?.byRole ?? {}).map(([k, v]) => [k, displayValue(v)])} />
        <Breakdown title="Employers by verification" entries={statusEntries(EMPLOYER_STATUSES, stats.employers?.byVerificationStatus)} />
        <Breakdown
          title="Internships by status"
          entries={[
            ["ACTIVE (approved + future deadline)", activeInternships],
            ...statusEntries(INTERNSHIP_STATUSES, stats.internships?.byStatus),
          ]}
        />
        <Breakdown
          title="Reports by status"
          entries={
            stats.reports?.byStatus
              ? Object.entries(stats.reports.byStatus).map(([k, v]) => [k, displayValue(v)])
              : [["OPEN", "—"], ["UNDER_REVIEW", "—"], ["RESOLVED", "—"], ["DISMISSED", "—"]]
          }
        />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Recent moderation activity</h3>
            <p className="mt-1 text-sm text-slate-600">Latest admin actions (read-only).</p>
          </div>
          <Link to="/admin/moderation-logs" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-800">
            <ScrollText size={15} /> View all activity
          </Link>
        </div>

        {logsState.status === "loading" ? (
          <p className="mt-4 text-sm text-slate-600">Loading recent activity...</p>
        ) : logsState.status === "error" ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-700">{logsState.message}</p>
            <button type="button" onClick={retryLogs} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700">
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        ) : logsState.items.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">No moderation activity recorded yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {logsState.items.map((log) => (
              <li key={log.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    {actionLabel(log.actionType)} <span className="text-slate-500">· {log.targetType} #{log.targetId}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {log.admin?.name?.trim() || "Unknown admin"} · {formatAdminDate(log.createdAt)}
                  </p>
                </div>
                <span className="text-xs text-slate-500">{(log.previousStatus || "—") + " → " + (log.newStatus || "—")}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <div className="flex items-start gap-2">
          <BarChart3 size={16} className="mt-0.5 shrink-0" />
          <p>
            Publication safety guard remains active: internship approval/publication and curated internship persistence stay blocked until Person 4 ownership/verification/provenance contract is integrated.
          </p>
        </div>
      </div>
    </div>
  );
}
