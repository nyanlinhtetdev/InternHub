import SkillsInput from "./SkillsInput";
import { Fragment } from "react";
import { Trash2, Download, LoaderCircle } from "lucide-react";
import AccountFile from "./AccountFile";
import { ApiError, request, uploadCV, downloadCV, deleteCV } from "./api";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  GraduationCap,
  LogOut,
  PenLine,
  KeyRound,
  FileText,
  Mail,
  Phone,
} from "lucide-react";
const labels = {
  name: "Full name",
  phone: "Phone number",
  university: "University or institution (optional)",
  major: "Field of study (optional)",
  bio: "About me",
  skills: "Skills",

  resume: "External CV link (optional)",
};
type Fields = Record<keyof typeof labels, string> & { email: string };
type Payload = {
  profile: {
    name: string;
    email: string;
    studentProfile?: {
      phone?: string;
      university?: string;
      major?: string;
      bio?: string;
      skills?: string[];
      profileImage?: string;
      resumeUrl?: string;
    } | null;
  };
};
export default function Profile({
  token,
  signOut,
  edit,
}: {
  token: string;
  signOut: () => void;
  edit: boolean;
}) {
  const go = useNavigate();
  const [params] = useSearchParams();
  const section = params.get("section");
  const visibleKeys = (
    Object.keys(labels) as (keyof typeof labels)[]
  ).filter((key) => {
    if (!section) return true;

    if (section === "education") {
      return key === "university" || key === "major";
    }

    if (section === "cv") {
      return key === "resume";
    }

    return key === section;
  });
  const [uploaded,setUploaded] = useState<boolean | null>(null);
  const [cvError,setCvError] = useState(false);
  const [retryCV,retry] = useState(0);

  const cvStatus = cvError ? (
    <div role="alert" className="text-sm text-slate-700">
      We couldn&apos;t check your CV.{" "}
      <button
        type="button"
        className="link"
        onClick={() => {
          setCvError(false);
          retry(n => n + 1);
        }}
      >
        Try again
      </button>
    </div>
  ) : uploaded === null ? (
    <p role="status" className="text-sm text-slate-500">
      Checking your CV...
    </p>
  ) : null;

  const [cvFile,setCvFile] = useState<File|null>(null);
  useEffect(() => {
    let live = true;

    request<{uploaded:boolean}>(
      "/profile/cv/status",
      "GET",
      undefined,
      token
    )
      .then(result => {
        if (!live) return;

        if (typeof result.uploaded !== "boolean") {
          throw new Error("Invalid CV response");
        }

        setUploaded(result.uploaded);
        setCvError(false);
      })
      .catch(() => {
        if (live) {
          setUploaded(null);
          setCvError(true);
        }
      });

    return () => {
      live = false;
    };
  }, [token, retryCV]);
  const [s, set] = useState<Fields | null>(null);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);

  const [deleting, setDeleting] = useState(false);
  const [cvMessage, setCvMessage] = useState("");
  const [deleteError, setDeleteError] = useState("");

  const deleteDialog = useRef<HTMLDialogElement>(null);

  async function handleDeleteCV() {
    if (deleting) return;

    setDeleting(true);
    setDeleteError("");
    setCvMessage("");
    fail("");

    try {
      await deleteCV(token);

      setUploaded(false);
      setCvFile(null);

      deleteDialog.current?.close();

      setCvMessage("Your CV has been deleted.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        deleteDialog.current?.close();
        report(err);
        return;
      }

      if (err instanceof ApiError && err.status === 404) {
        try {
          const result = await request<{ uploaded: boolean }>(
            "/profile/cv/status",
            "GET",
            undefined,
            token
          );

          if (!result.uploaded) {
            setUploaded(false);
            deleteDialog.current?.close();
            setCvMessage("You have not uploaded a CV yet.");
            return;
          }
        } catch {
          setDeleteError("We could not check your CV. Please try again.");
          return;
        }
      }

      setDeleteError(
        err instanceof Error
          ? err.message
          : "We could not delete your CV. Please try again."
      );
    } finally {
      setDeleting(false);
    }
  }
  const report = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) {
      signOut();
      go("/login", {
        replace: true,
        state: { notice: "Please sign in again." },
      });
      return;
    }
    fail(e instanceof Error ? e.message : "We could not load your profile. Please try again.");
  }, [go, signOut]);
  useEffect(() => {
    let active = true;
    request<Payload>("/profile", "GET", undefined, token)
      .then(({ profile: u }) => {
        if (!active) return;
        const f = u.studentProfile;
        set({
          name: u.name,
          email: u.email,
          phone: f?.phone || "",
          major: f?.major || "",
          university: f?.university || "",
          bio: f?.bio || "",
          skills: f?.skills?.join(", ") || "",

          resume: f?.resumeUrl || "",
        });
      })
      .catch((err) => {
        if (active) report(err);
      });
    return () => {
      active = false;
    };
  }, [token, report]);
  const selectedCV = visibleKeys.includes("resume") ? cvFile : null;
  const imageCV = selectedCV && selectedCV.type !== "application/pdf";

  if (!s) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-50 px-5">
        <section className="w-full max-w-sm text-center">

          {error ? (
            <div className="rounded-2xl border border-slate-100 bg-white p-8 shadow-sm">

              <h1 className="text-xl font-bold text-slate-900">
                Unable to load your profile
              </h1>

              <p
                role="alert"
                className="mt-3 text-sm leading-6 text-slate-600"
              >
                Please check your connection and try again.
              </p>

              <button
                type="button"
                className="primary mt-6 w-full"
                onClick={() => window.location.reload()}
              >
                Try again
              </button>

              <button
                type="button"
                className="link mt-5 text-sm"
                onClick={signOut}
              >
                Sign out
              </button>

            </div>
          ) : (
            <div role="status">

              <LoaderCircle
                size={38}
                aria-hidden="true"
                className="mx-auto animate-spin text-blue-600"
              />

              <h1 className="mt-5 text-2xl font-bold text-slate-900">
                InternHub
              </h1>

              <p className="mt-2 text-sm text-slate-500">
                Loading your profile...
              </p>

            </div>
          )}

        </section>
      </main>
    );
  }
  return (
    <>
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto p-5 flex flex-wrap gap-4 justify-between items-center">
          <Link
            to="/internships"
            className="flex gap-2 items-center font-bold text-xl"
          >
            <GraduationCap className="text-blue-600" />
            InternHub
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm font-medium">
            <Link className="text-blue-700" to="/internships">Find internships</Link>
            <Link to="/saved">Saved internships</Link>
          </nav>
          <button
            className="flex gap-2 items-center text-sm"
            onClick={() => {
              signOut();
              go("/login");
            }}
          >
            <LogOut size={17} />
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-9 wrap-break-word">
        <p className="text-blue-600 font-semibold text-xs tracking-widest">
          MY ACCOUNT
        </p>
        <h1 className="text-3xl font-bold mt-2 mb-6">
          {!edit
  ? "My profile"
  : section === "education"
    ? "Edit education"
    : section === "phone"
      ? "Edit phone number"
      : section === "bio"
        ? "Edit introduction"
        : section === "skills"
          ? "Edit skills"
          : section === "cv"
            ? "Manage CV"
            : "Edit profile"}
        </h1>
        {edit ? (
          <form
            className="card grid grid-cols-1 sm:grid-cols-2 gap-5"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || imageCV || (selectedCV && uploaded === null)) return;
              const data = new FormData(e.currentTarget);
              const updated = { ...s };
              for (const key of visibleKeys)
                updated[key] = String(data.get(key)).trim();
              wait(true);
              fail("");
              try {

                const patch: Record<string, string | string[]> = {};
                for (const key of visibleKeys) {
                  if (key === "skills") patch.skills = updated.skills.split(",").map(value => value.trim()).filter(Boolean);

                  else if (key === "resume") {
                    if (updated.resume !== s.resume) patch.resumeUrl = updated.resume;
                  }
                  else patch[key] = updated[key];
                }
                const hasChanges = visibleKeys.some(key => updated[key] !== s[key]);
                if (hasChanges) {
                  await request("/profile", "PUT", patch, token);
                  set(updated);
                }
                if (selectedCV) {
                  try {
                    await uploadCV(selectedCV, token);
                  } catch (err) {
                    if (hasChanges && !(err instanceof ApiError && err.status === 401)) {
                      fail("Profile changes saved. Your CV could not be uploaded. Please try again.");
                      return;
                    }
                    throw err;
                  }
                }
                if (!selectedCV && !hasChanges) {
                  fail("You have not made any changes yet.");
                  return;
                }
                go("/profile", { state: { notice: selectedCV ? "CV uploaded." : "Profile updated." } });
              } catch (err) {
                report(err);
              } finally {
                wait(false);
              }
            }}
          >
            {visibleKeys.map((key) => {
  const headings: Partial<
    Record<keyof typeof labels, string>
  > = {
    name: "Personal information",
    university: "Education",
    bio: "About me",
    skills: "Skills",
    resume: "CV",
  };

  const placeholders: Record<keyof typeof labels, string> = {
    name: "Enter your full name",
    phone: "Enter your phone number",
    university: "University or institution",
    major: "e.g. Computer Science",
    bio: "Tell us about yourself and your career goals.",
    skills: "Add a skill",

    resume: "https://example.com/cv.pdf",
  };

  const heading = !section ? headings[key] : undefined;

  const fullWidth =
    key === "bio" ||
    key === "skills" ||
    visibleKeys.length === 1;

  return (
    <Fragment key={key}>

      {heading && (
        <div
          className={
            key === "name"
              ? "sm:col-span-2"
              : "sm:col-span-2 mt-2 border-t border-slate-200 pt-6"
          }
        >
          <h2 className="text-lg font-bold text-slate-900">
            {heading}
          </h2>
        </div>
      )}

      <div
        className={
          "min-w-0 " +
          (fullWidth ? "sm:col-span-2" : "")
        }
      >
        {key === "skills" ? (
          <SkillsInput
            defaultValue={s.skills}
            disabled={busy}
          />
        ) : (
          <label className="block text-sm font-semibold text-slate-800">

            {key === "bio" && heading ? (
              <span className="sr-only">
                About me
              </span>
            ) : (
              labels[key]
            )}

            {key === "bio" ? (
              <textarea
                className="field min-h-32 resize-y placeholder:text-slate-400"
                rows={4}
                name={key}
                defaultValue={s[key]}
                placeholder={placeholders[key]}
              />
            ) : (
              <input
                className="field placeholder:text-slate-400"
                name={key}
                defaultValue={s[key]}
                placeholder={placeholders[key]}
                required={key === "name"}
                autoComplete={
                  key === "name"
                    ? "name"
                    : key === "phone"
                      ? "tel"
                      : undefined
                }
                pattern={
                  key === "name"
                    ? ".*\\S.*"
                    : key === "resume"
                      ? "https?://.+"
                      : undefined
                }
                type={
                  key === "resume"
                    ? "url"
                    : key === "phone"
                      ? "tel"
                      : "text"
                }
              />
            )}

          </label>
        )}
      </div>

    </Fragment>
  );
})}
{visibleKeys.includes("resume") && (
              <div className="sm:col-span-2 min-w-0 space-y-2">

                {cvStatus}
                {uploaded && <p className="text-sm text-blue-700">
                  A new upload will replace your current CV.
                </p>}
                <AccountFile kind="cv" file={cvFile} disabled={busy || uploaded === null}
                  onChange={file => { setCvFile(file); fail(""); }} />
                {imageCV && <p role="alert" className="text-sm text-amber-800">
                  Choose a PDF or remove the image selection before saving.
                </p>}
              </div>
            )}
            {error && (
              <p role="alert" className="text-red-700">
                {error}
              </p>
            )}
            <div className="sm:col-span-2 mt-4 flex flex-col-reverse sm:flex-row justify-end gap-4 items-center border-t border-slate-200 pt-6">
              <Link className="w-full sm:w-auto rounded-xl border border-slate-200 px-6 py-3 text-center font-semibold text-slate-700 hover:bg-slate-50" to="/profile">Cancel</Link>
              <button disabled={busy || Boolean(imageCV) || (Boolean(selectedCV) && uploaded === null)} className="primary w-full sm:w-auto disabled:opacity-50">
                {busy ? "Saving changes..." : "Save changes"}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
            <aside className="card text-center min-w-0">
              <div className="mx-auto mb-4 size-24 grid place-items-center rounded-full bg-blue-100 text-blue-700 font-bold text-3xl overflow-hidden">
                {
  s.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] || "")
    .join("")
    .toUpperCase() || "U"
}
</div>
              <h2 className="text-2xl font-bold break-words text-slate-900">{s.name}</h2>
              <p className="text-slate-500 mt-1">{s.major || ""}</p>
              <div className="text-left text-sm my-6 space-y-3 border-t border-slate-100 pt-5">
                {[
                  s.email,
                  s.phone || "Add phone number",
                  s.university || "Add education (optional)",
                ].map((v, i) => {
                  const Icon = [Mail, Phone, GraduationCap][i];
                  return (
                    <div className="flex gap-3" key={i}>
                      <Icon size={18} className="shrink-0 text-blue-600" />
                      <span className="min-w-0 break-words">
  {i === 1 && !s.phone ? (
      <Link
        className="link"
        to="/edit-profile?section=phone"
      >
        {v}
      </Link>
    ) : i === 2 && !s.university ? (
      <Link
        className="link"
        to="/edit-profile?section=education"
      >
        {v}
      </Link>
    ) : v}
</span>
                    </div>
                  );
                })}
              </div>
              <Link className="primary" to="/edit-profile">
                <PenLine size={17} />
                Edit profile
              </Link>
              <Link
                className="mt-5 flex justify-center items-center gap-2 text-sm"
                to="/change-password"
              >
                <KeyRound size={16} />
                Change password
              </Link>
            </aside>
            <section className="card min-w-0 space-y-5">
              <h2 className="font-bold text-xl">About me</h2>
              <p className="whitespace-pre-line leading-7 text-slate-600">
                {s.bio || <Link className="link" to="/edit-profile?section=bio">Add an introduction</Link>}
              </p>
              <h2 className="border-t border-slate-100 pt-6 font-bold text-xl">
                Skills
              </h2>
              <div className="flex flex-wrap gap-2">
                {s.skills
                  ? s.skills
                      .split(",")
                      .map((x) => x.trim())
                      .filter(Boolean)
                      .map((x, i) => (
                        <span
                          className="min-w-0 rounded-xl px-3 py-2 text-sm text-blue-700 bg-blue-50"
                          key={i}
                        >
                          {x}
                        </span>
                      ))
                  : <Link className="link" to="/edit-profile?section=skills">Add skills</Link>}
              </div>
              <h2 className="border-t border-slate-100 pt-6 font-bold text-xl">
                CV
              </h2>
              {cvStatus}
              {uploaded && (
                <div className="flex flex-wrap gap-3">

                  <button
                    type="button"
                    onClick={() => downloadCV(token).catch(report)}
                    className="flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
                  >
                    <Download size={17} />
                    Download CV
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError("");
                      setCvMessage("");
                      deleteDialog.current?.showModal();
                    }}
                    className="flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-100"
                  >
                    <Trash2 size={17} />
                    Delete CV
                  </button>

                </div>
              )}

              {cvMessage && (
                <p
                  role="status"
                  className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700"
                >
                  {cvMessage}
                </p>
              )}

              <dialog
                ref={deleteDialog}
                aria-labelledby="delete-cv-title"
                aria-describedby="delete-cv-description"
                onCancel={(e) => {
                  if (deleting) e.preventDefault();
                }}
                className="fixed inset-0 m-auto w-[90%] max-w-sm rounded-2xl border-0 bg-white p-6 shadow-2xl backdrop:bg-slate-900/50"
              >
                <div className="text-center">

                  <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-red-100 text-red-600">
                    <Trash2 size={26} />
                  </div>

                  <h2
                    id="delete-cv-title"
                    className="text-xl font-bold text-slate-900"
                  >
                    Delete your CV?
                  </h2>

                  <p
                    id="delete-cv-description"
                    className="mt-3 text-sm leading-6 text-slate-500"
                  >
                    Your uploaded CV will be permanently deleted.
                    This action cannot be undone.
                  </p>

                  {deleteError && (
                    <p
                      role="alert"
                      className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700"
                    >
                      {deleteError}
                    </p>
                  )}

                  <div className="mt-6 grid grid-cols-2 gap-3">

                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => deleteDialog.current?.close()}
                      className="rounded-xl border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDeleteCV}
                      className="flex items-center justify-center gap-2 rounded-xl bg-red-600 px-3 py-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {deleting ? (
                        <>
                          <LoaderCircle
                            size={16}
                            className="animate-spin"
                          />
                          Deleting...
                        </>
                      ) : (
                        "Delete CV"
                      )}
                    </button>

                  </div>
                </div>
              </dialog>
              {s.resume && <Link className="link block" to="/edit-profile?section=cv">Edit or replace CV</Link>}
              {/^https?:\/\//i.test(s.resume) ? (
                <a
                  className="link flex gap-2"
                  rel="noreferrer"
                  target="_blank"
                  href={s.resume}
                >
                  <FileText />
                  View external CV
                </a>
              ) : uploaded !== null ? (
    <Link
      className="link"
      to="/edit-profile?section=cv"
    >
      {uploaded ? "Replace CV" : "Upload CV"}
    </Link>
  ) : null}
            </section>
          </div>
        )}
        {!edit && error && <p role="alert" className="text-red-700 mt-4">{error}</p>}
        <p className="text-center text-xs mt-7 text-slate-500">InternHub</p>
      </main>
    </>
  );
}
