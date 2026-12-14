import { CheckCircle2, Circle } from "lucide-react";

type Props = {
  password: string;
};

export default function PasswordStrength({
  password,
}: Props) {
  const requirements = [
    {
      label: "At least 8 characters",
      valid: Array.from(password).length >= 8,
    },
    {
      label: "Uppercase and lowercase letters",
      valid:
        /[A-Z]/.test(password) &&
        /[a-z]/.test(password),
    },
    {
      label: "Contains a number",
      valid: /[0-9]/.test(password),
    },
    {
      label: "Contains a special character",
      valid: /[\p{P}\p{S}]/u.test(password),
    },
  ];

  if (!password) return null;

  const validCount = requirements.filter(
    (item) => item.valid
  ).length;

  const tooLong =
    new TextEncoder().encode(password).length > 72;

  const score =
    Array.from(password).length < 8 || !password.trim()
      ? 1
      : Math.max(1, validCount);

  const levels = [
    {
      label: "Weak",
      bar: "bg-red-500",
      text: "text-red-600",
    },
    {
      label: "Fair",
      bar: "bg-orange-400",
      text: "text-orange-600",
    },
    {
      label: "Good",
      bar: "bg-blue-500",
      text: "text-blue-600",
    },
    {
      label: "Strong",
      bar: "bg-emerald-500",
      text: "text-emerald-600",
    },
  ];

  const current = levels[score - 1];

  return (
    <div className="mt-3 space-y-3">

      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">
          Password strength
        </span>

        <span
          aria-live="polite"
          className={
            "text-xs font-semibold " +
            (tooLong ? "text-red-600" : current.text)
          }
        >
          {tooLong ? "Too long" : current.label}
        </span>
      </div>

      <div
        className="grid grid-cols-4 gap-1.5"
        aria-hidden="true"
      >
        {[1, 2, 3, 4].map((level) => (
          <div
            key={level}
            className={
              "h-1.5 rounded-full transition-colors duration-300 " +
              (tooLong
                ? "bg-red-500"
                : level <= score
                  ? current.bar
                  : "bg-slate-200")
            }
          />
        ))}
      </div>

      <div className="space-y-1.5">
        {requirements.map((item) => (
          <div
            key={item.label}
            className={
              "flex items-center gap-2 text-xs font-normal " +
              (item.valid
                ? "text-emerald-700"
                : "text-slate-500")
            }
          >
            {item.valid ? (
              <CheckCircle2
                size={15}
                className="shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Circle
                size={15}
                className="shrink-0"
                aria-hidden="true"
              />
            )}

            <span>
              <span className="sr-only">
                {item.valid ? "Met: " : "Not met: "}
              </span>
              {item.label}
            </span>
          </div>
        ))}
      </div>

      {tooLong && (
        <p className="text-xs text-red-600">
          Password must not exceed 72 bytes.
        </p>
      )}

    </div>
  );
}
