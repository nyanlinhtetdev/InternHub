import { useState } from "react";
import { Route, Link, Outlet, Navigate, useLocation } from "react-router-dom";
import AccountForm from "./AccountForm";
import Profile from "./Profile";
import type { Session } from "./api";
import "./account.css";
function Layout() {
  const { state } = useLocation();
  return (
    <div className="ih-account">
      {typeof state?.notice === "string" && (
        <p role="status" className="p-3 text-center text-blue-800 bg-blue-50">
          {state.notice}
        </p>
      )}
      <Outlet />
    </div>
  );
}
export function useAccountRoutes() {
  const [session, set] = useState<Session | null>(null);
  const logout = () => set(null);
  const login = <Navigate replace to="/login" />;
  const employer = session?.user.role === "EMPLOYER";
  const profile = (edit: boolean) =>
    !session ? (
      login
    ) : employer ? (
      <Navigate replace to="/employer-status" />
    ) : (
      <Profile
        key={String(edit)}
        edit={edit}
        token={session.token}
        signOut={logout}
      />
    );
  const routes = (
    <Route element={<Layout />}>
      <Route
        path="/login"
        element={<AccountForm key="login" mode="login" onLogin={set} />}
      />
      <Route
        path="/register"
        element={<AccountForm key="register" mode="register" />}
      />
      <Route path="/profile" element={profile(false)} />
      <Route path="/edit-profile" element={profile(true)} />
      <Route
        path="/change-password"
        element={
          session ? (
            <AccountForm
              key="change"
              mode="change"
              session={session}
              signOut={logout}
            />
          ) : (
            login
          )
        }
      />
      <Route
        path="/employer-status"
        element={
          !session ? (
            login
          ) : !employer ? (
            <Navigate replace to="/profile" />
          ) : (
            <main className="grid min-h-dvh place-items-center p-4">
              <section className="card max-w-md w-full space-y-5">
                <p className="text-blue-600 font-semibold">
                  InternHub · Employer
                </p>
                <h1 className="text-2xl font-bold">
                  {session.user.employerProfile?.companyName ||
                    session.user.name}
                </h1>
                <p className="break-all">{session.user.email}</p>
                <p className="rounded-xl bg-slate-100 p-4">
                  Verification at sign-in:{" "}
                  <strong>
                    {session.user.employerProfile?.verificationStatus ||
                      "Unavailable"}
                  </strong>
                </p>
                <Link className="link block" to="/change-password">
                  Change password
                </Link>
                <Link
                  className="primary"
                  to="/login"
                  state={{ kind: "Employer" }}
                  onClick={logout}
                >
                  Sign out
                </Link>
              </section>
            </main>
          )
        }
      />
      {["/forgot-password", "/reset-password"].map((path) => (
        <Route
          key={path}
          path={path}
          element={
            <Navigate
              replace
              to="/login"
              state={{ notice: "Password recovery is not available yet." }}
            />
          }
        />
      ))}
    </Route>
  );
  return { routes, session, logout };
}
