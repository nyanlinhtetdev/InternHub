import { ApiError, request, uploadCV, downloadCV } from "./api";
import { useEffect, useState } from "react";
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
  university: "University or course (optional)",
  major: "Field of study (optional)",
  bio: "About me",
  skills: "Skills (comma separated)",

  photo: "Profile image URL",
  resume: "CV link (URL)",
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
  const visibleKeys = (Object.keys(labels) as (keyof typeof labels)[]).filter(key => !section || (section === "cv" ? key === "resume" : key === section));
  const [uploaded,setUploaded] = useState(false);
  const [cvFile,setCvFile] = useState<File|null>(null);
  useEffect(()=>{let live=true;request<{uploaded:boolean}>("/profile/cv/status","GET",undefined,token).then(r=>{if(live)setUploaded(r.uploaded)}).catch(()=>{});return()=>{live=false}},[token]);
  const [s, set] = useState<Fields | null>(null);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  function report(e: unknown) {
    if (e instanceof ApiError && e.status === 401) {
      signOut();
      go("/login", {
        replace: true,
        state: { notice: "Please sign in again." },
      });
      return;
    }
    fail(e instanceof Error ? e.message : "Unable to load account.");
  }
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
          photo: f?.profileImage || "",
          resume: f?.resumeUrl || "",
        });
      })
      .catch((err) => {
        if (active) report(err);
      });
    return () => {
      active = false;
    };
  }, [token]);
  if (!s)
    return (
      <main className="card mx-auto max-w-lg my-10" role="status">
        {error || "Loading profile…"}
        {error && (
          <button onClick={signOut} className="link block">
            Sign out
          </button>
        )}
      </main>
    );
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
      <main className="mx-auto max-w-5xl px-5 py-9 break-words">
        <p className="text-blue-600 font-semibold text-xs tracking-widest">
          USER ACCOUNT
        </p>
        <h1 className="text-3xl font-bold mt-2 mb-6">
          {edit ? section === "cv" ? "Add CV" : visibleKeys.length === 1 ? "Edit " + labels[visibleKeys[0]] : "Edit profile" : "My profile"}
        </h1>
        {edit ? (
          <form
            className="card grid sm:grid-cols-2 gap-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const updated = { ...s };
              for (const key of visibleKeys)
                updated[key] = String(data.get(key)).trim();
              wait(true);
              fail("");
              try {
                if(cvFile) await uploadCV(cvFile,token);
                const patch: Record<string, string | string[]> = {};
                for (const key of visibleKeys) {
                  if (key === "skills") patch.skills = updated.skills.split(",").map(value => value.trim()).filter(Boolean);
                  else if (key === "photo") patch.profileImage = updated.photo;
                  else if (key === "resume") patch.resumeUrl = updated.resume;
                  else patch[key] = updated[key];
                }
                await request("/profile", "PUT", patch, token);
                go("/profile", { state: { notice: "Profile saved." } });
              } catch (err) {
                report(err);
              } finally {
                wait(false);
              }
            }}
          >
            {visibleKeys.map((key) => (
              <label
                key={key}
                className={
                  "font-semibold text-sm " +
                  (["bio", "skills"].includes(key) ? "sm:col-span-2" : "")
                }
              >
                {labels[key]}
                {key === "bio" ? (
                  <textarea
                    className="field"
                    rows={4}
                    name={key}
                    defaultValue={s[key]}
                  />
                ) : (
                  <input
                    className="field"
                    name={key}
                    defaultValue={s[key]}
                    required={key === "name"}
                    pattern={
                      key === "name"
                        ? ".*\\S.*"
                        : key === "photo" || key === "resume"
                          ? "https?://.+"
                          : undefined
                    }
                    type={key === "photo" || key === "resume" ? "url" : "text"}
                  />
                )}
              </label>
            ))}
            {visibleKeys.includes("resume") && <label className="sm:col-span-2 font-semibold text-sm">Upload CV from your computer (PDF, maximum 5 MB)<input type="file" accept=".pdf,application/pdf" className="field" onChange={e=>{const file=e.target.files?.[0];if(file && (!file.name.toLowerCase().endsWith(".pdf")||file.size>5*1024*1024)){fail("Choose a PDF up to 5 MB");e.target.value="";setCvFile(null);return;}fail("");setCvFile(file||null);}}/>{uploaded && <span className="text-slate-500">A CV is already uploaded. Choose a file to replace it.</span>}</label>}
            {error && (
              <p role="alert" className="text-red-700">
                {error}
              </p>
            )}
            <div className="sm:col-span-2 flex justify-end gap-6 items-center">
              <Link to="/profile">Cancel</Link>
              <button disabled={busy} className="primary">
                Save changes
              </button>
            </div>
          </form>
        ) : (
          <div className="grid md:grid-cols-[320px_1fr] gap-6 items-start">
            <aside className="card text-center min-w-0">
              <div className="mx-auto mb-4 size-24 grid place-items-center rounded-full bg-blue-100 text-blue-700 font-bold text-3xl overflow-hidden">
                {/^https?:\/\//i.test(s.photo) ? (
                  <img
                    className="size-24 object-cover"
                    referrerPolicy="no-referrer"
                    src={s.photo}
                    alt={s.name}
                  />
                ) : (
                  s.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join("")
                    .toUpperCase()
                )}
              </div>
              <h2 className="text-2xl font-bold">{s.name}</h2>
              <p className="text-slate-500 mt-1">{s.major || "User"}</p>
              <div className="text-left text-sm my-6 space-y-3 border-t border-slate-100 pt-5">
                {[
                  s.email,
                  s.phone || "Add phone number",
                  s.university || "User",
                ].map((v, i) => {
                  const Icon = [Mail, Phone, GraduationCap][i];
                  return (
                    <div className="flex gap-3" key={i}>
                      <Icon size={18} className="shrink-0 text-blue-600" />
                      <span className="min-w-0">{i===1 ? <Link className="link" to="/edit-profile?section=phone">{s.phone || "Add phone number"}</Link> : v}</span>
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
            <section className="card min-w-0 space-y-7">
              <h2 className="font-bold text-xl">About me</h2>
              <p className="whitespace-pre-line leading-7 text-slate-600">
                {s.bio || <Link className="link" to="/edit-profile?section=bio">Add about me</Link>}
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
              {uploaded && <button className="link block" onClick={()=>downloadCV(token).catch(report)}>Download uploaded CV</button>}
              {s.resume && <Link className="link block" to="/edit-profile?section=cv">Edit or replace CV</Link>}
              {/^https?:\/\//i.test(s.resume) ? (
                <a
                  className="link flex gap-2"
                  rel="noreferrer"
                  target="_blank"
                  href={s.resume}
                >
                  <FileText />
                  Open CV
                </a>
              ) : (
                <Link className="link" to="/edit-profile?section=cv">
                  {uploaded ? "Replace CV" : "Add CV"}
                </Link>
              )}
            </section>
          </div>
        )}
        {!edit && error && <p role="alert" className="text-red-700 mt-4">{error}</p>}
        <p className="text-center text-xs mt-7 text-slate-500">InternHub</p>
      </main>
    </>
  );
}



