import { useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { MailCheck, CircleCheck } from "lucide-react";
import { request } from "./api";

function VerificationForm({
  token,
  initialEmail,
}: {
  token: string;
  initialEmail: string;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [verified, setVerified] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    const form = e.currentTarget;
    const data = new FormData(form);

    setBusy(true);
    setError("");
    setMessage("");

    try {
      if (token) {
        await request("/auth/verify-email", "POST", {
          token,
          password: String(data.get("password") ?? ""),
        });

        form.reset();
        setVerified(true);
      } else {
        await request("/auth/resend-verification", "POST", {
          email: email.trim().toLowerCase(),
        });

        setMessage(
          "If your account requires verification, a new link will be sent. Please check your inbox and spam folder."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-dvh grid place-items-center px-4 py-9">
      <section className="card w-full max-w-md text-center">
        <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-blue-600 text-white">
          {verified ? <CircleCheck size={30} /> : <MailCheck size={30} />}
        </div>

        <p className="mb-2 text-sm font-semibold text-blue-600">
          InternHub
        </p>

        <h1 className="text-3xl font-bold">
          {verified ? "Email verified!" : "Verify your email"}
        </h1>

        {verified ? (
          <>
            <p className="my-6 text-slate-500">
              Your email has been verified successfully.
              You can now sign in to your account.
            </p>

            <Link to="/login" className="primary w-full">
              Sign in
            </Link>
          </>
        ) : (
          <>
            <p className="my-5 text-sm text-slate-500">
              {token
                ? "Enter your account password to confirm your email address."
                : "Check your inbox for the verification link. If you have not received it, request a new link below."}
            </p>

            <form onSubmit={submit} className="space-y-5 text-left text-sm">
              {token ? (
                <label className="block font-semibold">
                  Account password
                  <input
                    className="field"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    required
                    disabled={busy}
                  />
                </label>
              ) : (
                <label className="block font-semibold">
                  Email address
                  <input
                    className="field"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={busy}
                  />
                </label>
              )}

              {error && (
                <p role="alert" className="text-red-700">
                  {error}
                </p>
              )}

              {message && (
                <p role="status" className="text-green-700">
                  {message}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="primary w-full disabled:opacity-60"
              >
                {busy
                  ? "Please wait..."
                  : token
                    ? "Verify email"
                    : "Resend verification email"}
              </button>
            </form>

            {token && (
              <p className="mt-5 text-sm">
                <Link to="/verify-email" replace className="link">
                  Request a new verification link
                </Link>
              </p>
            )}

            <p className="mt-6 text-sm">
              <Link to="/login" className="link">
                Back to sign in
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const location = useLocation();
  const token = params.get("token") || "";

  const email =
    typeof location.state?.email === "string"
      ? location.state.email
      : "";

  return (
    <VerificationForm
      key={token || "resend"}
      token={token}
      initialEmail={email}
    />
  );
}