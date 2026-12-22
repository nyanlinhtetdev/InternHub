import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  KeyRound,
  Eye,
  EyeOff,
  LoaderCircle,
  CircleCheck,
} from "lucide-react";

type Props = {
  resetPassword?: (
    token: string,
    password: string
  ) => Promise<void>;
};

export default function ResetPassword({
  resetPassword,
}: Props) {
  const [params] = useSearchParams();

  const token = params.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  async function handleSubmit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (loading) return;

    setError("");

    if (!password.trim() || !confirm.trim()) {
      setError("Please fill in all password fields.");
      return;
    }

    if (
      Array.from(password).length < 8 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[\p{P}\p{S}]/u.test(password)
    ) {
      setError(
        "Use at least 8 characters with uppercase, lowercase, a number and a special character."
      );
      return;
    }

    if (new TextEncoder().encode(password).length > 72) {
      setError("Password must not exceed 72 bytes.");
      return;
    }

    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    if (!token.trim()) {
      setError("Reset link is missing. Request a new link.");
      return;
    }

    if (!resetPassword) {
      setError("Password reset is not available yet.");
      return;
    }

    try {
      setLoading(true);

      await resetPassword(token, password);

      setPassword("");
      setConfirm("");
      setSuccess(true);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to reset your password. Please request a new link."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh grid place-items-center px-4 py-9">
      <section className="card w-full max-w-md text-center">

        <div className="mx-auto mb-5 grid size-14 place-items-center bg-blue-600 text-white rounded-2xl">
          {success ? (
            <CircleCheck size={30} />
          ) : (
            <KeyRound size={30} />
          )}
        </div>

        <p className="text-sm font-semibold text-blue-600 mb-2">
          InternHub
        </p>

        <h1 className="text-3xl font-bold tracking-tight">
          {success ? "Password updated" : "Reset password"}
        </h1>

        <p className="mt-3 mb-6 text-slate-500 leading-6">
          {success
            ? "Your password has been successfully updated."
            : "Create a new password for your InternHub account."}
        </p>

        {!success && (
          <form
            onSubmit={handleSubmit}
            className="space-y-5 text-left"
            noValidate
          >
            <div>
              <label
                htmlFor="newPassword"
                className="text-sm font-semibold text-slate-700"
              >
                New password
              </label>

              <div className="relative">
                <input
                  id="newPassword"
                  type={showPassword ? "text" : "password"}
                  className="field pr-14"
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError("");
                  }}
                  disabled={loading}
                  required
                />

                <button
                  type="button"
                  aria-label={
                    showPassword ? "Hide password" : "Show password"
                  }
                  className="absolute inset-y-0 right-0 px-4 text-slate-500"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="text-sm font-semibold text-slate-700"
              >
                Confirm password
              </label>

              <div className="relative">
                <input
                  id="confirmPassword"
                  type={showConfirm ? "text" : "password"}
                  className="field pr-14"
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => {
                    setConfirm(e.target.value);
                    setError("");
                  }}
                  disabled={loading}
                  required
                />

                <button
                  type="button"
                  aria-label={
                    showConfirm
                      ? "Hide confirmed password"
                      : "Show confirmed password"
                  }
                  className="absolute inset-y-0 right-0 px-4 text-slate-500"
                  onClick={() => setShowConfirm(!showConfirm)}
                >
                  {showConfirm ? (
                    <EyeOff size={19} />
                  ) : (
                    <Eye size={19} />
                  )}
                </button>
              </div>

              {confirm && (
                <p
                  className={
                    password === confirm
                      ? "mt-2 text-xs text-green-600"
                      : "mt-2 text-xs text-red-600"
                  }
                >
                  {password === confirm
                    ? "Passwords match"
                    : "Passwords do not match"}
                </p>
              )}
            </div>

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
                  Updating...
                </>
              ) : (
                "Reset password"
              )}
            </button>

            <Link
              to="/forgot-password"
              className="link block text-center text-sm"
            >
              Request a new reset link
            </Link>
          </form>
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
