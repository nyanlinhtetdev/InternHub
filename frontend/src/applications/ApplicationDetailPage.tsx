import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  Download,
  FileText,
  MapPin,
} from "lucide-react";
import { request, type Session } from "../account/api";
import { DiscoveryHeader } from "../pages/Discovery";
import { formatDeadline } from "../deadline";
import StatusBadge from "./StatusBadge";
import {
  downloadMyApplicationCv,
  formatApplicationDate,
  formatWorkType,
  safeHttpUrl,
  type ApplicationDetail,
} from "./api";

const panel = "rounded-2xl border border-slate-200 bg-white";
const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";

export default function ApplicationDetailPage({ session }: { session: Session }) {
  const { id } = useParams();
  const location = useLocation();
  const notice =
    typeof (location.state as { notice?: unknown } | null)?.notice === "string"
      ? (location.state as { notice: string }).notice
      : "";
  const numericId = id && /^[1-9]\d*$/.test(id) ? Number(id) : 0;

  const [application, setApplication] = useState<ApplicationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  useEffect(() => {
    let live = true;
    if (!numericId) {
      queueMicrotask(() => {
        if (!live) return;
        setError("Application not found."); // or setLoadError("Internship not found.") in ApplyPage
        setLoading(false);
      });
      return () => {
        live = false;
      };
    }

    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await request<{ application: ApplicationDetail }>(
          `/applications/${numericId}`,
          "GET",
          undefined,
          session.token
        );
        if (live) setApplication(result.application);
      } catch (err) {
        if (live) {
          setApplication(null);
          setError(err instanceof Error ? err.message : "Unable to load this application.");
        }
      } finally {
        if (live) setLoading(false);
      }
    }

    void load();
    return () => {
      live = false;
    };
  }, [numericId, session.token, retryCount]);

  async function handleDownloadCv() {
    if (!application || downloading) return;
    setDownloading(true);
    setDownloadError("");
    try {
      await downloadMyApplicationCv(
        session.token,
        application.id,
        application.cvOriginalName || "CV.pdf"
      );
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Unable to download CV.");
    } finally {
      setDownloading(false);
    }
  }

  const internship = application?.internship;
  const externalResume = safeHttpUrl(application?.applicantResumeUrl);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <DiscoveryHeader session={session} />
      <main className="mx-auto max-w-4xl px-4 py-6 md:px-6 md:py-8">
        <Link
          to="/applications"
          className="mb-5 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"
        >
          <ChevronLeft size={18} aria-hidden="true" />
          Back to my applications
        </Link>

        {notice && (
          <p
            role="status"
            className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800"
          >
            {notice}
          </p>
        )}

        {loading && (
          <p role="status" className={panel + " p-6 text-sm text-slate-600"}>
            Loading application...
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

        {!loading && !error && application && (
          <div className="space-y-5">
            <section className={panel + " p-5 md:p-6"}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    {internship?.title || `Internship #${application.internshipId}`}
                  </h1>
                  {internship?.companyName && (
                    <p className="mt-1 text-sm font-medium text-slate-600">
                      {internship.companyName}
                    </p>
                  )}
                </div>
                <StatusBadge status={application.status} />
              </div>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-500">
                {internship?.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={15} aria-hidden="true" />
                    {internship.location}
                  </span>
                )}
                {internship?.workType && <span>{formatWorkType(internship.workType)}</span>}
                {internship?.deadline && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays size={15} aria-hidden="true" />
                    Deadline: {formatDeadline(internship.deadline)}
                  </span>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
                <span>Submitted: {formatApplicationDate(application.createdAt)}</span>
                {application.decidedAt && (
                  <span>Decision recorded: {formatApplicationDate(application.decidedAt)}</span>
                )}
              </div>

              <p className="mt-4 rounded-xl bg-slate-50 p-3.5 text-sm text-slate-600">
                Application statuses are updated solely by the employer during review.
              </p>

              {internship && (
                <Link
                  to={`/internships/${internship.id}`}
                  className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"
                >
                  View internship details <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
            </section>

            <section className={panel + " space-y-4 p-5 md:p-6"}>
              <h2 className="text-lg font-bold">Submitted CV snapshot</h2>
              <p className="text-sm text-slate-600">
                This is the PDF snapshot submitted with your application. Later updates to your
                profile CV do not affect it.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleDownloadCv()}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Download size={16} aria-hidden="true" />
                  {downloading ? "Downloading..." : "Download submitted CV"}
                </button>
                {externalResume && (
                  <a
                    href={externalResume}
                    target="_blank"
                    rel="noreferrer"
                    className={secondaryButton}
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
            </section>

            {application.coverNote && (
              <section className={panel + " p-5 md:p-6"}>
                <h2 className="text-lg font-bold">Cover note</h2>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                  {application.coverNote}
                </p>
              </section>
            )}

            <section className={panel + " p-5 md:p-6"}>
              <h2 className="text-lg font-bold">Submitted profile snapshot</h2>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Full name</dt>
                  <dd className="font-medium text-slate-900">{application.applicantName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Email</dt>
                  <dd className="break-all font-medium text-slate-900">
                    {application.applicantEmail}
                  </dd>
                </div>
                {application.applicantPhone && (
                  <div>
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="font-medium text-slate-900">{application.applicantPhone}</dd>
                  </div>
                )}
                {application.applicantUniversity && (
                  <div>
                    <dt className="text-slate-500">University</dt>
                    <dd className="font-medium text-slate-900">
                      {application.applicantUniversity}
                    </dd>
                  </div>
                )}
                {application.applicantMajor && (
                  <div>
                    <dt className="text-slate-500">Field of study</dt>
                    <dd className="font-medium text-slate-900">{application.applicantMajor}</dd>
                  </div>
                )}
                {application.applicantBio && (
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">About me</dt>
                    <dd className="mt-1 whitespace-pre-line text-slate-700">
                      {application.applicantBio}
                    </dd>
                  </div>
                )}
                {application.applicantSkills.length > 0 && (
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Skills</dt>
                    <dd className="mt-1 flex flex-wrap gap-2">
                      {application.applicantSkills.map((skill, index) => (
                        <span
                          key={`${skill}-${index}`}
                          className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                        >
                          {skill}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
