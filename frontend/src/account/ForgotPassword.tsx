import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  KeyRound,
  MailCheck,
  LoaderCircle,
} from "lucide-react";

type Props = {
  sendResetLink?: (email: string) => Promise<void>;
};

export default function ForgotPassword({
  sendResetLink,
}: Props) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (loading) return;

    setError("");

    const normalizedEmail = email.trim().toLowerCase();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!normalizedEmail) {
      setError("Please enter your email address.");
      return;
    }

    if (!emailRegex.test(normalizedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (!sendResetLink) {
      setError(
        "Password recovery is not available yet. Please try again later."
      );
      return;
    }

    try {
      setLoading(true);

      await sendResetLink(normalizedEmail);

      setSent(true);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to send the reset link. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh grid place-items-center px-4 py-9">
      <section className="card w-full max-w-md text-center">

        <div className="mx-auto mb-5 grid size-14 place-items-center bg-blue-600 text-white rounded-2xl">
          {sent ? (
            <MailCheck size={30} />
          ) : (
            <KeyRound size={30} />
          )}
        </div>

        <p className="text-sm font-semibold text-blue-600 mb-2">
          InternHub
        </p>

        <h1 className="text-3xl font-bold tracking-tight">
          {sent ? "Check your email" : "Forgot password?"}
        </h1>

        <p className="mt-3 mb-6 text-slate-500 leading-6">
          {sent
            ? "If an account exists with this email, you will receive a password reset link."
            : "Enter your registered email address to receive a password reset link."}
        </p>

        {!sent ? (
          <form
            onSubmit={handleSubmit}
            className="space-y-5 text-left"
            noValidate
          >
            <label className="block text-sm font-semibold text-slate-700">
              Email address

              <input
                type="email"
                name="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError("");
                }}
                className="field"
                placeholder="you@example.com"
                autoComplete="email"
                disabled={loading}
                required
              />
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="primary w-full disabled:opacity-60"
            >
              {loading ? (
                <>
                  <LoaderCircle
                    size={19}
                    className="animate-spin"
                  />
                  Sending...
                </>
              ) : (
                "Send reset link"
              )}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <div
              role="status"
              className="rounded-xl bg-blue-50 p-4 text-sm text-blue-700"
            >
              Please check your inbox and spam folder.
            </div>

            <button
              type="button"
              className="link text-sm"
              onClick={() => {
                setSent(false);
                setError("");
              }}
            >
              Try another email
            </button>
          </div>
        )}

        <Link
          to="/login"
          className="link mt-7 inline-flex items-center gap-2 text-sm"
        >
          <ArrowLeft size={17} />
          Back to sign in
        </Link>

      </section>
    </main>
  );
}
