import { Link } from "react-router-dom";

import {
  ShieldCheck,
  Mail,
  KeyRound,
  LogOut,
  ChevronRight,
} from "lucide-react";

import type { Session } from "./api";

type Props = {
  user: Session["user"];
  signOut: () => Promise<void>;
};

export default function AdminAccess({
  user,
  signOut,
}: Props) {
  return (
    <main className="min-h-dvh grid place-items-center px-4 py-10">

      <section className="card w-full max-w-lg">

        <div className="text-center">

          <div className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-100">

            <ShieldCheck size={34} />

          </div>

          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
            Administrator account
          </p>

          <h1 className="mt-3 text-2xl font-bold text-slate-900 wrap-break-word">
            {user.name}
          </h1>

          <div className="mt-2 flex items-center justify-center gap-2 text-sm text-slate-500">

            <Mail size={16} className="shrink-0" />

            <span className="break-all">
              {user.email}
            </span>

          </div>

        </div>

        <div className="mt-7 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">

          <div className="flex items-center gap-3">

            <ShieldCheck
              size={24}
              className="shrink-0 text-emerald-600"
            />

            <h2 className="font-semibold text-emerald-800">
              Administrator access confirmed
            </h2>

          </div>

          <p className="mt-3 text-sm leading-6 text-slate-600">
            You are signed in to InternHub as an administrator.
          </p>

        </div>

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
          onClick={() => void signOut()}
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
