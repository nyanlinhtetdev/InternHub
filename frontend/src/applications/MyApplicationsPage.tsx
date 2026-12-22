import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  MapPin,
} from "lucide-react";
import { request, type Session } from "../account/api";
import { DiscoveryHeader } from "../pages/Discovery";
import { formatDeadline } from "../deadline";
import StatusBadge from "./StatusBadge";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_META,
  formatApplicationDate,
  formatWorkType,
  type ApplicationsPageResponse,
} from "./api";

const panel = "rounded-2xl border border-slate-200 bg-white";
const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50";

export default function MyApplicationsPage({ session }: { session: Session }) {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const page = params.get("page") ?? "1";
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (page && page !== "1") query.set("page", page);
  const queryString = query.toString();

  const [data, setData] = useState<ApplicationsPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let live = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await request<ApplicationsPageResponse>(
          "/applications" + (queryString ? "?" + queryString : ""),
          "GET",
          undefined,
          session.token
        );
        if (live) setData(result);
      } catch (err) {
        if (live) {
          setData(null);
          setError(err instanceof Error ? err.message : "Unable to load your applications.");
        }
      } finally {
        if (live) setLoading(false);
      }
    }
    void load();
    return () => {
      live = false;
    };
  }, [queryString, session.token, retryCount]);

  function updateFilter(nextStatus: string) {
    const next = new URLSearchParams();
    if (nextStatus) next.set("status", nextStatus);
    setParams(next);
  }

  function changePage(nextPage: number) {
    const next = new URLSearchParams(params);
    if (nextPage <= 1) next.delete("page");
    else next.set("page", String(nextPage));
    setParams(next);
  }

  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <DiscoveryHeader session={session} />
      <main className="mx-auto max-w-5xl px-4 py-6 md:px-6 md:py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">My applications</h1>
            <p className="mt-1 text-sm text-slate-600">
              Track the status of internships you have applied to on InternHub.
            </p>
          </div>
          <Link to="/internships" className={secondaryButton}>
            Browse internships <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>

        <section className={panel + " mb-5 flex flex-wrap items-center justify-between gap-3 p-4"}>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
            Status
            <select
              value={status}
              onChange={(event) => updateFilter(event.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">All statuses</option>
              {APPLICATION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {APPLICATION_STATUS_META[value].label}
                </option>
              ))}
            </select>
          </label>
          {data && (
            <p className="text-sm text-slate-500">
              {data.total} {data.total === 1 ? "application" : "applications"}
            </p>
          )}
        </section>

        {loading && (
          <p role="status" className={panel + " p-6 text-sm text-slate-600"}>
            Loading applications...
          </p>
        )}

        {!loading && error && (
          <section className={panel + " p-6"}>
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
            <button
              type="button"
              onClick={() => setRetryCount((n) => n + 1)}
              className={secondaryButton + " mt-4"}
            >
              Retry
            </button>
          </section>
        )}

        {!loading && !error && data && data.items.length === 0 && (
          <section className={panel + " p-8 text-center"}>
            <h2 className="text-lg font-bold">
              {status ? "No matching applications" : "No applications yet"}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {status
                ? "Try changing the status filter to view other applications."
                : "Find an internal internship and submit your first application."}
            </p>
            <div className="mt-5 flex justify-center gap-3">
              {status ? (
                <button
                  type="button"
                  onClick={() => updateFilter("")}
                  className={secondaryButton}
                >
                  Clear filter
                </button>
              ) : (
                <Link
                  to="/internships"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Browse internships <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
          </section>
        )}

        {!loading && !error && data && data.items.length > 0 && (
          <>
            <ul className="space-y-3">
              {data.items.map((item) => {
                const internship = item.internship;
                return (
                  <li key={item.id}>
                    <Link
                      to={`/applications/${item.id}`}
                      className={
                        panel +
                        " block p-5 transition hover:border-blue-300 hover:bg-blue-50/40"
                      }
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h2 className="text-lg font-bold text-slate-900">
                            {internship?.title || `Internship #${item.internshipId}`}
                          </h2>
                          {internship?.companyName && (
                            <p className="mt-0.5 text-sm text-slate-600">{internship.companyName}</p>
                          )}
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500">
                        {internship?.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={14} aria-hidden="true" />
                            {internship.location}
                          </span>
                        )}
                        {internship?.workType && <span>{formatWorkType(internship.workType)}</span>}
                        <span>Submitted: {formatApplicationDate(item.createdAt)}</span>
                        {internship?.deadline && (
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays size={14} aria-hidden="true" />
                            Deadline: {formatDeadline(internship.deadline)}
                          </span>
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>

            {totalPages > 1 && (
              <nav
                aria-label="Application pages"
                className="mt-6 flex items-center justify-center gap-4 text-sm"
              >
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => changePage(data.page - 1)}
                  className={secondaryButton}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  Previous
                </button>
                <span className="text-slate-600">
                  Page {data.page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={data.page >= totalPages}
                  onClick={() => changePage(data.page + 1)}
                  className={secondaryButton}
                >
                  Next
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  );
}
