import PasswordStrength from "./PasswordStrength";
import { request, ApiError, type Session } from "./api";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  UserRound,
  Eye,
  EyeOff,
  KeyRound,
  GraduationCap,
} from "lucide-react";

const screens = {
  login: [
    "Your future starts with an opportunity.",
    "Discover internships, build your skills, and take your next step with InternHub.",
    "Sign in",
    "/profile",
  ],
  register: [
    "Create account",
    "Find an internship or hire interns in Myanmar",
    "Create account",
    "/profile",
  ],
  change: [
    "Change password",
    "Choose a different password for your account.",
    "Update password",
    "/profile",
  ],
};
const passwordRequirements = [
  { label: "At least 8 characters", test: (value: string) => Array.from(value).length >= 8 },
  { label: "Uppercase letter (A–Z)", test: (value: string) => /[A-Z]/.test(value) },
  { label: "Lowercase letter (a–z)", test: (value: string) => /[a-z]/.test(value) },
  { label: "Number (0–9)", test: (value: string) => /[0-9]/.test(value) },
  { label: "Special character", test: (value: string) => /[\p{P}\p{S}]/u.test(value) },
];

function Password({ label, id }: { label: string; id: string }) {
  const [show, toggle] = useState(false);
  const [value, setValue] = useState("");
  return (
    <div>
      <label htmlFor={id}>{label}</label>

      <div className="relative">
        <input
          id={id}
          name={id}
          className="field pr-14"
          type={show ? "text" : "password"}
          autoComplete={
            id === "current"
              ? "current-password"
              : "new-password"
          }
          required
          minLength={1}
          aria-describedby={id === "new" ? "password-requirements" : undefined}
          placeholder={
            id === "current"
              ? "Enter your password"
              : "At least 8 characters"
          }
          onChange={
            id === "new"
              ? (e) => setValue(e.target.value)
              : undefined
          }
        />

        <button
          type="button"
          aria-label={(show ? "Hide " : "Show ") + label}
          className="absolute inset-y-0 right-0 px-4 text-slate-500"
          onClick={() => toggle(!show)}
        >
          {show ? (
            <EyeOff size={19} />
          ) : (
            <Eye size={19} />
          )}
        </button>
      </div>

      {id === "new" && (
        <div id="password-requirements"><PasswordStrength password={value} /></div>
      )}
    </div>
  );
}

export default function AccountForm({
  mode,
  onLogin,
  session,
  onPasswordChanged,
}: {
  mode: keyof typeof screens;
  onLogin?: (data: Session) => void;
  session?: Session;
  onPasswordChanged?: () => void;
}) {
  const location = useLocation();
  const registrationPath = location.pathname.replace(/\/+$/, "");
  const employerLogin = registrationPath === "/employer/login";

  const kind =
    mode === "register"
      ? registrationPath === "/register/organization"
        ? "Employer"
        : "User"
      : location.state?.kind === "Employer"
        ? "Employer"
        : "User";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const [title, caption, action] = screens[mode];
  const login = mode === "login",
    signup = mode === "register",
    change = mode === "change";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (key: string) => String(data.get(key) ?? "");
    if (signup && !read("name").trim())
      return setError("Enter your full name.");
    if (!login) {
      if (
        !read("new").trim() ||
        new TextEncoder().encode(read("new")).length > 72
      )
        return setError("Use a non-blank password of up to 72 bytes.");
      if (!passwordRequirements.every(({ test }) => test(read("new"))))
        return setError("Password must meet all five requirements.");
      if (read("new") !== read("repeat"))
        return setError("Passwords do not match.");
      if (change && read("current") === read("new"))
        return setError("Choose a different password.");
    }
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const email = read("email").trim().toLowerCase();
      const role = kind.toUpperCase();
      if (signup) {
        const registration = await request<{ emailVerificationRequired?: boolean }>("/auth/register", "POST", {
          name: read("name").trim(),
          email,
          password: read("new"),
          role,
          ...(role === "EMPLOYER"
            ? {
                companyName: read("company").trim(),
                companyWebsite: read("website").trim(),
                companyAddress: read("address").trim(),
                registrationNumber: read("registration").trim() || null,
              }
            : {}),
        });
        if (registration.emailVerificationRequired) {
          go("/verify-email", {
            replace: true,
            state: { email },
          });
          return;
        }

        go(kind === "Employer" ? "/employer/login" : "/login", {
          replace: true,
          state: {
            kind,
            notice:
              kind === "Employer"
                ? "Account created. Sign in to check your company's verification status."
                : "Account created. Please sign in.",
          },
        });
      } else if (login) {
        const response = await request<Session>("/auth/login", "POST", {
          email,
          password: read("current"),
        });
        if (!response.token || !["USER", "EMPLOYER", "ADMIN"].includes(response.user?.role))
          throw new Error("We could not complete sign-in. Please try again.");
        onLogin?.({ token: response.token, user: response.user });
        // The login route redirects once the shared session is set.
      } else if (session) {
        await request(
          "/profile/password",
          "PATCH",
          {
            currentPassword: read("current"),
            newPassword: read("new"),
            confirmPassword: read("repeat"),
          },
          session.token,
        );
        onPasswordChanged?.();
      }
    } catch (err) {
      if (login && err instanceof ApiError && err.code === "EMAIL_NOT_VERIFIED") {
        go("/verify-email", {
          replace: true,
          state: { email: read("email").trim().toLowerCase() },
        });
        return;
      }

      if (change && err instanceof ApiError && err.status === 401) {
        go("/login", { replace: true });
        return;
      }
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const Icon = change
    ? KeyRound
    : signup && kind === "Employer" ? Building2
      : GraduationCap;
  return (
    <main className={login ? "login-page" : "min-h-dvh grid place-items-center px-4 py-9"}>
      {login && <header className="login-header"><Link to="/" className="login-brand"><span className="grid size-14 place-items-center rounded-2xl bg-cyan-700 text-white"><GraduationCap size={31} aria-hidden="true" /></span> InternHub</Link><nav aria-label="Main navigation"><Link to="/register" className="login-join">Join now</Link></nav></header>}
      <div className={login ? "login-layout" : "contents"}>
      <section className={login ? "login-content" : "card w-full max-w-md text-center"}>
        {!login && <div className="mx-auto mb-5 grid size-14 place-items-center bg-cyan-700 text-white rounded-2xl">
          <Icon size={31} />
        </div>}
        {!login && <p className="text-sm font-semibold text-cyan-700 mb-1">InternHub</p>}
        {login && <p className="login-eyebrow">{employerLogin ? "INTERNHUB FOR EMPLOYERS" : "YOUR NEXT CHAPTER STARTS HERE"}</p>}
        <h1 className={login ? "login-title" : "text-3xl font-bold tracking-tight"}>{employerLogin ? "Find the talent to grow your team." : title}</h1>
        <p className={login ? "login-caption" : "mt-2 mb-6 text-slate-500"}>
          {employerLogin ? "Connect with motivated interns, manage applications, and build your future team." : (change || login) ? caption
            : kind === "Employer"
              ? "Find talented interns for your team"
              : "Find your next internship in Myanmar"}
        </p>
        <form
          onSubmit={submit}
          className="space-y-5 text-left text-sm font-semibold text-slate-700"
        >
          {signup && (
            <fieldset>
              <legend className="sr-only">Account type</legend>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                {["User", "Employer"].map((role) => {
                  const Badge = role === "User" ? UserRound : Building2;
                  return (
                    <label key={role} className="cursor-pointer">
                      <input
                        className="peer sr-only"
                        type="radio"
                        name="role"
                        checked={kind === role}
                        value={role}
                        onChange={() => {
                          go(
                            role === "Employer"
                              ? "/register/organization"
                              : "/register/job-seeker"
                          );
                          setError("");
                        }}
                      />
                      <span className="flex items-center justify-center gap-2 rounded-lg py-3 text-slate-600 peer-checked:bg-white peer-checked:text-cyan-700 peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-700">
                        <Badge size={17} />
                        {role}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          {signup && (
            <>
              {" "}
              {kind === "Employer" && (
                <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
                  <legend className="text-cyan-700">
                    Company details
                  </legend>
                  <p className="font-normal">
                    You can post internships once your company is verified.
                  </p>
                  <label className="block">
                    Company name
                    <input
                      className="field bg-white"
                      name="company"
                      required
                      pattern=".*\S.*"
                    />
                  </label>
                  <label className="block">
                    Website or social profile
                    <input
                      name="website"
                      className="field bg-white"
                      type="url"
                      placeholder="https://"
                      required
                    />
                  </label>
                  <label className="block">
                    Company address
                    <input className="field bg-white" name="address" required />
                  </label>
                  <label className="block">
                    Company registration number (optional)
                    <input
                      className="field bg-white"
                      name="registration"
                    />
                  </label>
                </fieldset>
              )}
            </>
          )}
          {signup && (
            <label className="block">
              {kind === "Employer" ? "Contact name" : "Full name"}
              <input
                className="field"
                name="name"
                autoComplete="name"
                required
                placeholder="Your full name"
              />
            </label>
          )}
          {!change && (
            <label className="block">
              {signup && kind === "Employer" ? "Work email" : "Email address"}
              <input
                className="field"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
              />
            </label>
          )}
          {(login || change) && (
            <Password
              label={login ? "Password" : "Current password"}
              id="current"
            />
          )}
          {login && (
            <div className="text-right">
              <Link
                to="/forgot-password"
                className="link text-sm"
              >
                Forgot password?
              </Link>
            </div>
          )}

          {(signup || change) && (
            <>
              <Password label={signup ? "Password" : "New password"} id="new" />
              <Password label="Confirm password" id="repeat" />
            </>
          )}


          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          <button disabled={busy} className="primary w-full text-base disabled:opacity-75 disabled:cursor-not-allowed transition">
            {busy ? (
              <>
                <span
                  aria-hidden="true"
                  className="size-5 rounded-full border-2 border-white/40 border-t-white animate-spin"
                />
                <span role="status">
                  {login
                    ? "Signing in..."
                    : signup
                      ? "Creating account..."
                      : "Updating password..."}
                </span>
              </>
            ) : (
              action
            )}
          </button>
        </form>
        <p className="mt-7 text-sm text-slate-500">
          {login
            ? "Don't have an account? "
            : signup
              ? "Already have an account? "
              : ""}
          <Link
            className="link"
            state={{ kind }}
            to={login ? (employerLogin ? "/register/organization" : "/register") : change ? (session?.user.role === "EMPLOYER" ? "/employer/settings" : "/profile") : (kind === "Employer" ? "/employer/login" : "/login")}
          >
            {login
              ? "Create account"
              : change
                ? "Back to account"
                : "Back to sign in"}
          </Link>
        </p>
        {login && !employerLogin && <Link to="/employer/login" className="mt-5 flex min-h-12 w-full items-center justify-center rounded-xl border border-cyan-700 px-4 py-3 text-sm font-semibold text-cyan-800 transition hover:bg-cyan-50">Employer sign in</Link>}

      </section>
      {login && <div className="login-art"><img src={employerLogin ? "/employer-signin.svg" : "/student-internship.svg"} alt={employerLogin ? "Illustration of a team reviewing internship applications" : "Student exploring internship opportunities at a laptop"} /><p>{employerLogin ? "CONNECT. COLLABORATE. GROW." : "LEARN. GROW. GET STARTED."}</p></div>}
      </div>
    </main>
  );
}

