import { useEffect, useState } from "react";
import {
  formatAdminApiError, formatAdminDate, getCompanyHistory,
  type CompanyHistoryField, type CompanyHistoryPage,
} from "./api";

const labels: Record<CompanyHistoryField, string> = {
  companyName: "Company name",
  companyAddress: "Company address",
  companyWebsite: "Company website",
  contactName: "Contact name",
  registrationNumber: "Registration number",
  verificationStatus: "Verification status",
};

const button = "rounded-xl border border-slate-300 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";

type Props = { token: string; userId: number; companyName: string };

export default function CompanyHistory({ token, userId, companyName }: Props) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<CompanyHistoryPage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getCompanyHistory(token, userId, page)
      .then(result => { if (active) setData(result); })
      .catch(err => {
        if (active) setError(formatAdminApiError(err, "Unable to load company history."));
      });
    return () => { active = false; };
  }, [token, userId, page, retry]);

  function changePage(next: number) {
    setData(null);
    setPage(next);
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <section id={`history-${userId}`} aria-label={`Company history for ${companyName}`}
      className="mt-5 space-y-3 border-t border-slate-200 pt-4 text-sm text-slate-700">
      <h4 className="font-semibold text-slate-900">Company change history</h4>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-red-700">
          {error}
          <button type="button" className={button} onClick={() => { setError(""); setRetry(n => n + 1); }}>Retry</button>
        </div>
      ) : !data ? (
        <p role="status">Loading company history…</p>
      ) : (
        <>
          {!data.items.length && <p>No changes recorded.</p>}
          <ol className="space-y-3">
            {data.items.map(entry => (
              <li key={entry.id} className="space-y-3 rounded-xl bg-slate-50 p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-medium">Changed by account #{entry.actorId}</span>
                  <time dateTime={entry.createdAt}>{formatAdminDate(entry.createdAt)}</time>
                </div>
                {!entry.changes.length && <p>No displayable changes.</p>}
                {entry.changes.map(change => (
                  <div key={change.field}>
                    <p className="font-semibold text-slate-900">{labels[change.field]}</p>
                    {change.redacted ? <p className="text-slate-500">Values withheld</p> : (
                      <dl className="mt-1 grid gap-2 break-words sm:grid-cols-2">
                        <div className="min-w-0"><dt className="text-slate-500">Previous</dt><dd>{change.from}</dd></div>
                        <div className="min-w-0"><dt className="text-slate-500">Updated</dt><dd>{change.to}</dd></div>
                      </dl>
                    )}
                  </div>
                ))}
              </li>
            ))}
          </ol>
          {(pages > 1 || page > 1) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className={button} disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous page</button>
              <span>Page {page} of {pages}</span>
              <button type="button" className={button} disabled={page >= pages} onClick={() => changePage(page + 1)}>Next page</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
