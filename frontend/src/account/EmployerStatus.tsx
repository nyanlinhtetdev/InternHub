import { Link, useNavigate } from "react-router-dom";
import {
  Building2,
  Mail,
  Clock3,
  CircleCheck,
  CircleX,
  CircleHelp,
  KeyRound,
  LogOut,
  ChevronRight,
} from "lucide-react";

import { useEffect, useState } from "react";
import { request, type Session } from "./api";
import CompanyEditor, { type Company } from "./CompanyEditor";

type Props = {
  token: string;
  user: Session["user"];
  signOut: () => void;
};

const verification = {
  PENDING: {
    title: "Under review",
    description:
      "You can post internships once your company is verified.",
    icon: Clock3,
    background: "bg-amber-50 border-amber-200",
    color: "text-amber-700",
    iconBackground: "bg-amber-100",
  },

  APPROVED: {
    title: "Verified",
    description:
      "Your company has been verified. You can now post internships and connect with applicants.",
    icon: CircleCheck,
    background: "bg-emerald-50 border-emerald-200",
    color: "text-emerald-700",
    iconBackground: "bg-emerald-100",
  },

  REJECTED: {
    title: "Company not verified",
    description:
      "Review your company details, save corrections and resubmit for verification.",
    icon: CircleX,
    background: "bg-red-50 border-red-200",
    color: "text-red-700",
    iconBackground: "bg-red-100",
  },

  DEACTIVATED: {
    title: "Recruitment paused",
    description: "An administrator deactivated your company. Contact InternHub to restore recruitment access.",
    icon: CircleX,
    background: "bg-red-50 border-red-200",
    color: "text-red-700",
    iconBackground: "bg-red-100",
  },
  UNKNOWN: {
    title: "Verification unavailable",
    description:
      "We could not retrieve your verification status. Please sign in again.",
    icon: CircleHelp,
    background: "bg-slate-50 border-slate-200",
    color: "text-slate-700",
    iconBackground: "bg-slate-100",
  },
};

export default function EmployerStatus({
  token,
  user,
  signOut,
}: Props) {
  const navigate = useNavigate();

  const [company, setCompany] = useState<Company | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let version = 0;
    async function refresh() {
      const current = ++version;
      try {
        const data = await request<{ profile: Company }>("/employer/profile", "GET", undefined, token);
        if (current === version) {
          setCompany(data.profile);
          setFailed(false);
        }
      } catch {
        if (current === version) setFailed(true);
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      version++;
      window.removeEventListener("focus", refresh);
    };
  }, [token, retry]);

  const status = failed ? undefined : company?.verificationStatus;

  const current =
    status === "PENDING" ||
    status === "APPROVED" ||
    status === "DEACTIVATED" ||
    status === "REJECTED"
      ? verification[status]
      : verification.UNKNOWN;

  const StatusIcon = current.icon;

  function handleLogout() {
    signOut();

    navigate("/login", {
      replace: true,
      state: {
        kind: "Employer",
      },
    });
  }

  return (
    <main className="min-h-dvh grid place-items-center px-4 py-10">

      <section className="card w-full max-w-lg">

        <div className="text-center">

          <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-100">
            <Building2 size={32} />
          </div>

          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
            Employer account
          </p>

          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 wrap-break-word">
            {company?.companyName || user.employerProfile?.companyName || user.name}
          </h1>

          <div className="mt-2 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Mail size={16} className="shrink-0" />
            <span className="break-all">
              {user.email}
            </span>
          </div>

        </div>

        <div
          className={
            "mt-7 rounded-2xl border p-5 " +
            current.background
          }
        >
          <div className="flex items-center gap-3">

            <div
              className={
                "grid size-10 shrink-0 place-items-center rounded-full " +
                current.iconBackground
              }
            >
              <StatusIcon
                size={21}
                className={current.color}
              />
            </div>

            <h2
              className={
                "font-semibold " + current.color
              }
            >
              {!company && !failed ? "Checking verification…" : current.title}
            </h2>

          </div>

          <p className="mt-3 text-sm leading-6 text-slate-600">
            {company || failed ? current.description : ""}
          </p>

        </div>

        {failed && <button className="mt-3 text-blue-700" onClick={() => setRetry(n => n + 1)}>Retry</button>}
        {company && <CompanyEditor company={company} token={token} onSaved={value => {
          setCompany(value);
          setFailed(false);
          setRetry(n => n + 1);
        }} />}

        <div className="mt-7">

          <h2 className="mb-3 text-sm font-semibold text-slate-700">
            Account settings
          </h2>

          <Link
            to="/change-password"
            className="flex items-center justify-between rounded-xl border border-slate-200 p-4 transition hover:border-blue-200 hover:bg-blue-50"
          >
            <div className="flex items-center gap-3">

              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-100 text-blue-600">
                <KeyRound size={19} />
              </div>

              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Change password
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Update your account password
                </p>
              </div>

            </div>

            <ChevronRight
              size={19}
              className="shrink-0 text-slate-400"
            />
          </Link>

        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50"
        >
          <LogOut size={18} />
          Sign out
        </button>

        <p className="mt-6 text-center text-xs font-medium text-slate-400">
          InternHub
        </p>

      </section>
    </main>
  );
}
