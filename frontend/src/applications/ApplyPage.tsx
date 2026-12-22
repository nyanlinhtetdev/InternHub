import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  MapPin,
  Upload,
} from "lucide-react";
import { ApiError, request, type Session } from "../account/api";
import { DiscoveryHeader } from "../pages/Discovery";
import { formatDeadline } from "../deadline";
import StatusBadge from "./StatusBadge";
import {
  MAX_COVER_NOTE_LENGTH,
  findMyApplicationForInternship,
  formatWorkType,
  safeHttpUrl,
  submitApplication,
  type ApplicationStatus,
} from "./api";

type InternshipItem = {
  id: number;
  title: string;
  companyName?: string;
  location?: string | null;
  workType?: string | null;
  deadline?: string | null;
  sourceUrl?: string | null;
  status: string;
  available: boolean;
};

const panel = "rounded-2xl border border-slate-200 bg-white";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed";
const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50";

export default function ApplyPage({ session }: { session: Session }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const numericId = id && /^[1-9]\d*$/.test(id) ? Number(id) : 0;

  const [item, setItem] = useState<InternshipItem | null>(null);
  const [cvUploaded, setCvUploaded] = useState<boolean | null>(null);
  const [existing, setExisting] = useState<{ id: number; status: ApplicationStatus } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  const [coverNote, setCoverNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [coverNoteError, setCoverNoteError] = useState("");
  const [duplicateConflict, setDuplicateConflict] = useState(false);

  useEffect(() => {
    let live = true;
    if (!numericId) {
      queueMicrotask(() => {
        if (!live) return;
        setLoadError("Application not found."); // or setLoadError("Internship not found.") in ApplyPage
        setLoading(false);
      });
      return () => {
        live = false;
      };
    }

    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        const [listingRes, cvRes, existingMatch] = await Promise.all([
          request<{ item: InternshipItem }>(`/internships/${numericId}`, "GET", undefined, session.token),
          request<{ uploaded: boolean }>("/profile/cv/status", "GET", undefined, session.token),
          findMyApplicationForInternship(session.token, numericId).catch(() => null),
        ]);
        if (!live) return;
        setItem(listingRes.item);
        setCvUploaded(Boolean(cvRes.uploaded));
        setExisting(existingMatch);
      } catch (err) {
        if (!live) return;
        setLoadError(err instanceof Error ? err.message : "Unable to load application details.");
      } finally {
        if (live) setLoading(false);
      }
    }

    void load();
    return () => {
      live = false;
    };
  }, [numericId, session.token, retryCount]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || submitting || !confirmed || cvUploaded !== true) return;

    setSubmitting(true);
    setSubmitError("");
    setCoverNoteError("");

    const trimmedNote = coverNote.trim();
    if (trimmedNote.length > MAX_COVER_NOTE_LENGTH) {
      setCoverNoteError(`Cover note must be ${MAX_COVER_NOTE_LENGTH} characters or fewer.`);
      setSubmitting(false);
      return;
    }

    try {
      const result = await submitApplication(session.token, {
        internshipId: item.id,
        ...(trimmedNote ? { coverNote: trimmedNote } : {}),
      });
      navigate(`/applications/${result.application.id}`, {
        replace: true,
        state: { notice: "Application submitted successfully." },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fields?.coverNote) setCoverNoteError(err.fields.coverNote);
        setSubmitError(err.message);
        if (err.status === 409) {
          const match = await findMyApplicationForInternship(session.token, item.id).catch(() => null);
          if (match) {
            setExisting(match);
          } else if (/already applied/i.test(err.message)) {
            setDuplicateConflict(true);
          }
        }
      } else {
        setSubmitError(err instanceof Error ? err.message : "Unable to submit application.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const externalUrl = safeHttpUrl(item?.sourceUrl);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <DiscoveryHeader session={session} />
      <main className="mx-auto max-w-3xl px-4 py-6 md:px-6 md:py-8">
        <Link
          to={numericId ? `/internships/${numericId}` : "/internships"}
          className="mb-5 inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"
        >
          <ChevronLeft size={18} aria-hidden="true" />
          Back to internship
        </Link>

        {loading && (
          <p role="status" className={panel + " p-6 text-sm text-slate-600"}>
            Loading application form...
          </p>
        )}

        {!loading && loadError && (
          <section className={panel + " p-6"}>
            <p role="alert" className="text-sm text-red-700">
              {loadError}
            </p>
            <button
              type="button"
              className={secondaryButton + " mt-4"}
              onClick={() => setRetryCount((n) => n + 1)}
            >
              Retry
            </button>
          </section>
        )}

        {!loading && !loadError && item && (
          <div className="space-y-5">
            <section className={panel + " p-5 md:p-6"}>
              <p className="text-xs font-bold uppercase tracking-widest text-blue-700">
                Application
              </p>
              <h1 className="mt-2 text-2xl font-bold text-slate-900">{item.title}</h1>
              {item.companyName && (
                <p className="mt-1 text-sm font-medium text-slate-600">{item.companyName}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-slate-500">
                {item.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={15} aria-hidden="true" />
                    {item.location}
                  </span>
                )}
                {item.workType && <span>{formatWorkType(item.workType)}</span>}
                {item.deadline && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays size={15} aria-hidden="true" />
                    Deadline: {formatDeadline(item.deadline)}
                  </span>
                )}
              </div>
            </section>

            {externalUrl ? (
              <section className={panel + " space-y-4 p-6"}>
                <h2 className="text-lg font-bold">External application</h2>
                <p className="text-sm leading-6 text-slate-600">
                  This internship accepts applications directly on its original website.
                  InternHub does not track external application statuses.
                </p>
                <a
                  className={primaryButton}
                  href={externalUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Apply at source <ArrowRight size={16} aria-hidden="true" />
                </a>
              </section>
            ) : existing ? (
              <section className={panel + " space-y-4 p-6"}>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-bold">You have already applied</h2>
                  <StatusBadge status={existing.status} />
                </div>
                <p className="text-sm text-slate-600">
                  You can only submit one application per internship. View your application
                  details and status below.
                </p>
                <Link className={primaryButton} to={`/applications/${existing.id}`}>
                  View application <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </section>
            ) : duplicateConflict ? (
              <section className={panel + " space-y-4 p-6"}>
                <h2 className="text-lg font-bold">Application already submitted</h2>
                <p role="alert" className="text-sm text-slate-600">
                  {submitError || "You have already applied to this internship."}
                </p>
                <Link className={primaryButton} to="/applications">
                  View my applications <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </section>
            ) : !item.available ? (
              <section className={panel + " space-y-3 p-6"}>
                <h2 className="text-lg font-bold">Applications unavailable</h2>
                <p className="text-sm text-slate-600">
                  {item.status === "CLOSED"
                    ? "This internship has been closed and is no longer accepting applications."
                    : "The application deadline has passed or this internship is no longer open."}
                </p>
              </section>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                {cvUploaded === false && (
                  <section
                    role="alert"
                    className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900"
                  >
                    <div className="flex items-start gap-3">
                      <AlertCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="space-y-3">
                        <h2 className="font-bold">Upload your CV before applying</h2>
                        <p className="text-sm leading-6">
                          Upload a PDF to your profile to apply for this internship.
                        </p>
                        <Link
                          to="/edit-profile?section=cv"
                          className="inline-flex items-center gap-2 rounded-xl bg-amber-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800"
                        >
                          <Upload size={16} aria-hidden="true" />
                          Upload CV in profile
                        </Link>
                      </div>
                    </div>
                  </section>
                )}

                <section className={panel + " space-y-4 p-5 md:p-6"}>
                  <div>
                    <label htmlFor="coverNote" className="block text-sm font-semibold text-slate-900">
                      Cover note (optional)
                    </label>
                    <p className="mt-1 text-xs text-slate-500">
                      Share a brief note about why you are interested in this role.
                    </p>
                    <textarea
                      id="coverNote"
                      name="coverNote"
                      rows={5}
                      maxLength={MAX_COVER_NOTE_LENGTH}
                      value={coverNote}
                      onChange={(event) => {
                        setCoverNote(event.target.value);
                        setCoverNoteError("");
                      }}
                      disabled={submitting}
                      placeholder="Optional note to the employer..."
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                      <span className="text-red-700">{coverNoteError}</span>
                      <span>
                        {coverNote.length}/{MAX_COVER_NOTE_LENGTH}
                      </span>
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={submitting || cvUploaded !== true}
                      onChange={(event) => setConfirmed(event.target.checked)}
                      className="mt-0.5 size-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>
                      I confirm that my current profile information and uploaded PDF CV will be
                      submitted as a snapshot for this internship.
                    </span>
                  </label>

                  {submitError && (
                    <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                      {submitError}
                    </p>
                  )}

                  <div className="flex flex-wrap justify-end gap-3 pt-2">
                    <Link to={`/internships/${item.id}`} className={secondaryButton}>
                      Cancel
                    </Link>
                    <button
                      type="submit"
                      disabled={submitting || !confirmed || cvUploaded !== true}
                      className={primaryButton}
                    >
                      {submitting ? "Submitting..." : "Submit application"}
                    </button>
                  </div>
                </section>
              </form>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
