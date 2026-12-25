import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Search,
  X,
} from "lucide-react";
import { ApiError, request } from "../account/api";
import { badges, secondary } from "../employer/internship";
import { formatDeadline } from "../deadline";
import CvPreview from "../components/CvPreview";
import StatusBadge from "./StatusBadge";
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_META,
  downloadEmployerApplicantCv,
  formatApplicationDate,
  safeHttpUrl,
  updateApplicantStatus,
  type ApplicationDetail,
  type EmployerApplicantDetailResponse,
  type EmployerApplicantsPageResponse,
} from "./api";

type Props = {
  token: string;
  internshipId: string;
};

export default function EmployerApplicantsPage({ token, internshipId }: Props) {
  const [params, setParams] = useSearchParams();
  const searchParam = params.get("search") ?? "";
  const statusParam = params.get("status") ?? "";
  const pageParam = params.get("page") ?? "1";

  const query = new URLSearchParams();
  if (searchParam) query.set("search", searchParam);
  if (statusParam) query.set("status", statusParam);
  if (pageParam && pageParam !== "1") query.set("page", pageParam);
  const queryString = query.toString();

  const updateParams = useRef(setParams);
  useEffect(() => { updateParams.current = setParams; }, [setParams]);
  const [listData, setListData] = useState<EmployerApplicantsPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const id = Number(params.get("application"));
  const selectedId = Number.isSafeInteger(id) && id > 0 ? id : null;
  function selectApplicant(id: number | null) {
    const next = new URLSearchParams(params);
    if (id) next.set("application", String(id));
    else next.delete("application");
    setParams(next, { replace: true });
  }
  const [preview, setPreview] = useState(false);
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailRetry, setDetailRetry] = useState(0);

  const [pendingDecision, setPendingDecision] = useState<"SELECTED" | "REJECTED" | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [decisionError, setDecisionError] = useState("");
  const [decisionNotice, setDecisionNotice] = useState("");

  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  // A company may lose approval after the list or detail has loaded.
  const accessRevoked = useCallback((err: unknown) => {
    if (!(err instanceof ApiError) || err.status !== 403) return false;
    setListData(null);
    updateParams.current(previous => {
      const next = new URLSearchParams(previous);
      next.delete("application");
      return next;
    }, { replace: true });
    setPreview(false);
    setDetail(null);
    setPendingDecision(null);
    setErrorStatus(403);
    setError("Applicant access is restricted. Check your company verification status.");
    return true;
  }, []);

  useEffect(() => {
    let live = true;
    async function loadList() {
      setLoading(true);
      setError("");
      setErrorStatus(null);
      try {
        const result = await request<EmployerApplicantsPageResponse>(
          `/employer/internships/${internshipId}/applicants` +
          (queryString ? "?" + queryString : ""),
          "GET",
          undefined,
          token
        );
        if (!live) return;
        if (result.page > 1 && !result.items.length) {
          const next = new URLSearchParams(queryString);
          next.set("page", String(Math.max(1, Math.ceil(result.total / result.pageSize))));
          updateParams.current(next, { replace: true });
          return;
        }
        setListData(result);
      } catch (err) {
        if (!live || accessRevoked(err)) return;
        setListData(null);
        setErrorStatus(err instanceof ApiError ? err.status : null);
        setError(err instanceof ApiError && err.status === 404 ? "Internship not found." : "Unable to load applicants.");
      } finally {
        if (live) setLoading(false);
      }
    }
    void loadList();
    return () => {
      live = false;
    };
  }, [internshipId, queryString, token, retryCount, accessRevoked]);

  useEffect(() => {
    let live = true;
    if (!selectedId) {
      queueMicrotask(() => {
        if (!live) return;
        setDetail(null);
        setDetailError("");
      });
      return () => {
        live = false;
      };
    }

    async function loadDetail() {
      setDetailLoading(true);
      setDetailError("");
      setPendingDecision(null);
      setDecisionError("");
      setDownloadError("");
      try {
        const result = await request<EmployerApplicantDetailResponse>(
          `/employer/internships/${internshipId}/applicants/${selectedId}`,
          "GET",
          undefined,
          token
        );
        if (live) setDetail(result.application);
      } catch (err) {
        if (!live || accessRevoked(err)) return;
        setDetail(null);
        setDetailError(err instanceof Error ? err.message : "Unable to load applicant details.");
      } finally {
        if (live) setDetailLoading(false);
      }
    }
    void loadDetail();
    return () => {
      live = false;
    };
  }, [internshipId, selectedId, token, detailRetry, accessRevoked]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    const nextSearch = String(formData.get("search") || "").trim();
    const nextStatus = String(formData.get("status") || "").trim();
    if (nextSearch) next.set("search", nextSearch);
    if (nextStatus) next.set("status", nextStatus);
    setDecisionNotice("");
    setParams(next);
  }

  function changePage(nextPage: number) {
    const next = new URLSearchParams(params);
    if (nextPage <= 1) next.delete("page");
    else next.set("page", String(nextPage));
    next.delete("application");
    setParams(next);
  }

  async function handleConfirmDecision() {
    if (!detail || !pendingDecision || deciding) return;
    setDeciding(true);
    setDecisionError("");
    setDecisionNotice("");

    try {
      const result = await updateApplicantStatus(
        token,
        Number(internshipId),
        detail.id,
        pendingDecision
      );
      setDetail(result.application);
      setListData((prev) =>
        prev
          ? {
            ...prev,
            items: prev.items.map((item) =>
              item.id === result.application.id
                ? {
                  ...item,
                  status: result.application.status,
                  decidedAt: result.application.decidedAt,
                }
                : item
            ),
          }
          : prev
      );
      setDecisionNotice(
        `Application marked as ${APPLICATION_STATUS_META[result.application.status].label}.`
      );
      setPendingDecision(null);
      if (statusParam) setRetryCount(n => n + 1);
    } catch (err) {
      if (accessRevoked(err)) return;
      setDecisionError(
        err instanceof Error ? err.message : "Unable to update application status."
      );
    } finally {
      setDeciding(false);
    }
  }

  async function handleDownloadCv() {
    if (!detail || downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      await downloadEmployerApplicantCv(
        token,
        Number(internshipId),
        detail.id,
        detail.cvOriginalName || "CV.pdf"
      );
    } catch (err) {
      if (accessRevoked(err)) return;
      setDownloadError(err instanceof Error ? err.message : "Unable to download CV.");
    } finally {
      setDownloading(false);
    }
  }

  const internship = listData?.internship;
  const badgeKey = (internship?.displayStatus ?? internship?.status) as
    | keyof typeof badges
    | undefined;
  const internshipBadge = badgeKey ? badges[badgeKey] : null;
  const totalPages = listData ? Math.ceil(listData.total / listData.pageSize) : 0;
  const externalResume = safeHttpUrl(detail?.applicantResumeUrl);

  return (
    <div className="space-y-6">
      {loading && <p role="status">Loading applicants...</p>}

      {!loading && error && (
        <section className="card space-y-3">
          <p role="alert" className="text-red-700">
            {error}
          </p>
          {errorStatus !== 403 && errorStatus !== 404 && (
            <button
              type="button"
              className={secondary}
              onClick={() => setRetryCount((n) => n + 1)}
            >
              Retry
            </button>
          )}
        </section>
      )}

      {!loading && !error && listData && (
        <>
          <section className="card">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-bold wrap-anywhere">{listData.internship.title}</h2>
              {internshipBadge && (
                <span className={"rounded-full px-3 py-1 text-xs font-semibold " + internshipBadge[1]}>
                  {internshipBadge[0]}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
              {listData.internship.deadline && (
                <span className="inline-flex items-center gap-1">
                  <CalendarDays size={15} aria-hidden="true" />
                  Deadline: {formatDeadline(listData.internship.deadline)}
                </span>
              )}
              <span>
                {(statusParam || searchParam) && listData.applicantCount !== undefined && `${listData.total} of `}
                {listData.applicantCount ?? listData.total} {(listData.applicantCount ?? listData.total) === 1 ? "applicant" : "applicants"}
              </span>
            </div>
          </section>

          <form
            key={searchParam + ":" + statusParam}
            onSubmit={handleSearch}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="min-w-0 flex-1 basis-52 text-sm font-semibold">
              Search by applicant name
              <input
                name="search"
                type="search"
                defaultValue={searchParam}
                placeholder="Search applicants"
                className="field bg-white"
              />
            </label>
            <label className="text-sm font-semibold">
              Status
              <select name="status" defaultValue={statusParam} className="field bg-white">
                <option value="">All statuses</option>
                {APPLICATION_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {APPLICATION_STATUS_META[value].label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="primary">
              <Search size={17} aria-hidden="true" />
              Search
            </button>
            {(searchParam || statusParam) && (
              <button
                type="button"
                className="link py-3"
                onClick={() => {
                  setParams({});
                }}
              >
                Clear filters
              </button>
            )}
          </form>

          <div
            className={
              selectedId ? "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" : ""
            }
          >
            <div className="space-y-3">
              {listData.items.length === 0 ? (
                <section className="card text-center">
                  <h3 className="font-bold">
                    {searchParam || statusParam ? "No matching applicants" : "No applicants yet"}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600">
                    {searchParam || statusParam
                      ? "Try adjusting your search or status filter."
                      : "Applications submitted to this internship will appear here."}
                  </p>
                </section>
              ) : (
                <ul className="space-y-3">
                  {listData.items.map((item) => {
                    const active = selectedId === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          disabled={deciding}
                          onClick={() => {
                            selectApplicant(item.id);
                            setDecisionNotice("");
                          }}
                          className={
                            "w-full rounded-2xl border p-4 text-left transition " +
                            (active
                              ? "border-cyan-500 bg-cyan-50/50"
                              : "border-slate-200 bg-white hover:border-cyan-300 hover:bg-cyan-50/30")
                          }
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 wrap-anywhere">
                                {item.applicantName}
                              </p>
                              <p className="mt-0.5 text-sm text-slate-600 break-all">
                                {item.applicantEmail}
                              </p>
                              {item.applicantUniversity && (
                                <p className="mt-1 text-xs text-slate-500">
                                  {item.applicantUniversity}
                                </p>
                              )}
                            </div>
                            <StatusBadge status={item.status} />
                          </div>
                          {item.applicantSkills && item.applicantSkills.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {item.applicantSkills.slice(0, 4).map((skill, index) => (
                                <span
                                  key={`${skill}-${index}`}
                                  className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                                >
                                  {skill}
                                </span>
                              ))}
                            </div>
                          )}
                          <p className="mt-2 text-xs text-slate-500">
                            Applied {formatApplicationDate(item.createdAt)}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {totalPages > 1 && (
                <nav
                  aria-label="Applicant pages"
                  className="mt-4 flex items-center justify-center gap-4 text-sm"
                >
                  <button
                    type="button"
                    disabled={listData.page <= 1}
                    onClick={() => changePage(listData.page - 1)}
                    className={secondary}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                    Previous
                  </button>
                  <span>
                    Page {listData.page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={listData.page >= totalPages}
                    onClick={() => changePage(listData.page + 1)}
                    className={secondary}
                  >
                    Next
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </div>

            {selectedId && (
              <aside className="card space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-lg font-bold">Applicant details</h3>
                  <button
                    type="button"
                    disabled={deciding}
                    aria-label="Close applicant details"
                    onClick={() => selectApplicant(null)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                {detailLoading && <p role="status">Loading applicant details...</p>}

                {!detailLoading && detailError && (
                  <div className="space-y-2">
                    <p role="alert" className="text-sm text-red-700">
                      {detailError}
                    </p>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => setDetailRetry((n) => n + 1)}
                    >
                      Retry
                    </button>
                  </div>
                )}

                {!detailLoading && !detailError && detail && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-lg font-bold text-slate-900">{detail.applicantName}</p>
                        <p className="break-all text-sm text-slate-600">{detail.applicantEmail}</p>
                      </div>
                      <StatusBadge status={detail.status} />
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>Applied: {formatApplicationDate(detail.createdAt)}</span>
                      {detail.decidedAt && (
                        <span>Decision: {formatApplicationDate(detail.decidedAt)}</span>
                      )}
                    </div>

                    {decisionNotice && (
                      <p
                        role="status"
                        className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
                      >
                        {decisionNotice}
                      </p>
                    )}

                    {preview && <CvPreview title="Submitted CV" key={detail.id} token={token} name={detail.applicantName}
                      onAccessError={accessRevoked}
                      path={`/employer/internships/${internshipId}/applicants/${detail.id}/cv`}
                      close={() => setPreview(false)} />}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={secondary + " inline-flex items-center gap-2"}
                        onClick={() => setPreview(true)}>
                        <FileText size={16} aria-hidden="true" />View CV
                      </button>
                      <button
                        type="button"
                        disabled={downloading}
                        onClick={() => void handleDownloadCv()}
                        className="inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
                      >
                        <Download size={16} aria-hidden="true" />
                        {downloading ? "Downloading..." : "Download CV"}
                      </button>
                      {externalResume && (
                        <a
                          href={externalResume}
                          target="_blank"
                          rel="noreferrer"
                          className={secondary + " inline-flex items-center gap-2"}
                        >
                          <FileText size={16} aria-hidden="true" />
                          External CV link
                        </a>
                      )}
                    </div>
                    {downloadError && (
                      <p role="alert" className="text-sm text-red-700">
                        {downloadError}
                      </p>
                    )}

                    <dl className="grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
                      {detail.applicantPhone && (
                        <div>
                          <dt className="text-slate-500">Phone</dt>
                          <dd className="font-medium text-slate-900">{detail.applicantPhone}</dd>
                        </div>
                      )}
                      {detail.applicantUniversity && (
                        <div>
                          <dt className="text-slate-500">University</dt>
                          <dd className="font-medium text-slate-900">
                            {detail.applicantUniversity}
                          </dd>
                        </div>
                      )}
                      {detail.applicantMajor && (
                        <div>
                          <dt className="text-slate-500">Field of study</dt>
                          <dd className="font-medium text-slate-900">{detail.applicantMajor}</dd>
                        </div>
                      )}
                      {detail.applicantBio && (
                        <div className="sm:col-span-2">
                          <dt className="text-slate-500">About</dt>
                          <dd className="mt-1 whitespace-pre-line text-slate-700">
                            {detail.applicantBio}
                          </dd>
                        </div>
                      )}
                      {detail.applicantSkills.length > 0 && (
                        <div className="sm:col-span-2">
                          <dt className="text-slate-500">Skills</dt>
                          <dd className="mt-1 flex flex-wrap gap-2">
                            {detail.applicantSkills.map((skill, index) => (
                              <span
                                key={`${skill}-${index}`}
                                className="rounded-lg bg-cyan-50 px-2.5 py-1 text-xs font-medium text-cyan-700"
                              >
                                {skill}
                              </span>
                            ))}
                          </dd>
                        </div>
                      )}
                    </dl>

                    {detail.coverNote && (
                      <div className="border-t border-slate-100 pt-4">
                        <h4 className="text-sm font-semibold text-slate-900">Cover note</h4>
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                          {detail.coverNote}
                        </p>
                      </div>
                    )}

                    {detail.status === "SUBMITTED" && (
                      <div className="space-y-3 border-t border-slate-100 pt-4">
                        <h4 className="text-sm font-semibold text-slate-900">
                          Hiring decision
                        </h4>
                        {pendingDecision ? (
                          <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                            <p className="text-sm text-slate-700">
                              Mark this application as{" "}
                              <strong>
                                {APPLICATION_STATUS_META[pendingDecision].label}
                              </strong>
                              ? This decision is final and cannot be changed later.
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={deciding}
                                onClick={() => void handleConfirmDecision()}
                                className={
                                  "rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 " +
                                  (pendingDecision === "SELECTED"
                                    ? "bg-emerald-600 hover:bg-emerald-700"
                                    : "bg-red-600 hover:bg-red-700")
                                }
                              >
                                {deciding
                                  ? "Saving..."
                                  : `Confirm ${APPLICATION_STATUS_META[pendingDecision].label}`}
                              </button>
                              <button
                                type="button"
                                disabled={deciding}
                                onClick={() => {
                                  setPendingDecision(null);
                                  setDecisionError("");
                                }}
                                className={secondary}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionError("");
                                setPendingDecision("SELECTED");
                              }}
                              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                            >
                              Select applicant
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecisionError("");
                                setPendingDecision("REJECTED");
                              }}
                              className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
                            >
                              Reject applicant
                            </button>
                          </div>
                        )}
                        {decisionError && (
                          <div role="alert" className="space-y-2 text-sm text-red-700">
                            <p>{decisionError}</p>
                            <button
                              type="button"
                              className="link"
                              onClick={() => {
                                setPendingDecision(null);
                                setDecisionError("");
                                setDetailRetry((n) => n + 1);
                                setRetryCount((n) => n + 1);
                              }}
                            >
                              Reload applicant
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </aside>
            )}
          </div>
        </>
      )}
    </div>
  );
}
