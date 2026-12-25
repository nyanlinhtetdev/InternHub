import AdminAccess from "./AdminAccess";
import AdminLayout from "../admin/AdminLayout";
import CompanyProfile from "../pages/CompanyProfile";
import AdminDashboard from "../admin/AdminDashboard";
import AdminEmployers from "../admin/AdminEmployers";
import AdminInternships from "../admin/AdminInternships";
import AdminCreateInternship from "../admin/AdminCreateInternship";
import AdminReports from "../admin/AdminReports";
import AdminModerationLogs from "../admin/AdminModerationLogs";
import { useCallback, useEffect, useState } from "react";
import { Route, Navigate, Link } from "react-router-dom";
import { LoaderCircle, RefreshCw } from "lucide-react";

import AccountForm from "./AccountForm";
import ForgotPassword from "./ForgotPassword";
import ResetPassword from "./ResetPassword";
import VerifyEmail from "./VerifyEmail";
import Profile from "./Profile";
import EmployerInternships from "../employer/EmployerInternships";
import EmployerLayout from "../employer/EmployerLayout";
import EmployerStatus from "../employer/EmployerStatus";


import Layout from "./AccountLayout";

import {
  request,
  restoreSession,
  onSessionChange,
  logoutUser,
  type Session,
} from "./api";

export function useAccountRoutes() {
  const [session, set] = useState<Session | null>(null);

  const [loading, setLoading] = useState(true);

  const [restoreError, setRestoreError] = useState(false);

  const [retry, setRetry] = useState(0);

  const [signingOut, setSigningOut] = useState(false);

  const [passwordChanged, setPasswordChanged] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  // Listen for automatic session updates
  useEffect(() => {
    const unsubscribe = onSessionChange((updatedSession) => {
      set(updatedSession);
      setRestoreError(false);
      setLogoutError(false);
    });

    return unsubscribe;
  }, []);

  // Restore the session when the application starts
  useEffect(() => {
    let active = true;

    async function initializeSession() {
      try {
        const currentSession = await restoreSession();

        if (!active) return;

        set(currentSession);
        setRestoreError(false);

      } catch {
        if (!active) return;

        setRestoreError(true);

      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void initializeSession();

    return () => {
      active = false;
    };
  }, [retry]);

  // Retry session restoration
  function retrySession() {
    setLoading(true);
    setRestoreError(false);
    setRetry((previous) => previous + 1);
  }

  // Store a successful login
  const handleLogin = useCallback((userSession: Session) => {
    setPasswordChanged(false);
    set(userSession);
    setRestoreError(false);
    setLogoutError(false);
  }, []);

  // Revoke the current session
  const logout = useCallback(async () => {
    if (!session) return;

    setSigningOut(true);
    setLogoutError(false);

    try {
      await logoutUser(session.token);

      set(null);

    } catch {
      setLogoutError(true);

    } finally {
      setSigningOut(false);
    }
  }, [session]);

  const employer = session?.user.role === "EMPLOYER";
  const admin = session?.user.role === "ADMIN";

  const login = <Navigate replace to="/login" />;

  // Session loading screen
  const loadingScreen = (
    <main className="min-h-dvh grid place-items-center bg-slate-50 px-4">
      <div className="text-center">

        <LoaderCircle
          size={38}
          className="mx-auto animate-spin text-cyan-700"
        />

        <h2 className="mt-4 text-xl font-bold text-slate-900">
          InternHub
        </h2>

        <p
          role="status"
          className="mt-2 text-sm text-slate-500"
        >
          {signingOut
            ? "Signing out..."
            : "Loading your account..."}
        </p>

      </div>
    </main>
  );

  // Session connection error
  const errorScreen = (
    <main className="min-h-dvh grid place-items-center bg-slate-50 px-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">

        <h1 className="text-xl font-bold text-slate-900">
          {logoutError
            ? "Unable to sign out"
            : "Unable to load your account"}
        </h1>

        <p role="alert" className="mt-3 text-sm text-slate-500">
          Please check your connection and try again.
        </p>

        <button
          type="button"
          onClick={logoutError ? logout : retrySession}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-cyan-700 px-6 py-3 font-semibold text-white hover:bg-cyan-700"
        >
          <RefreshCw size={17} />
          Try again
        </button>

      </section>
    </main>
  );

  // Protect user profile pages
  const profile = (edit: boolean) =>
    !session ? (
      login
    ) : admin ? (
      <Navigate replace to="/admin" />
    ) : employer ? (
      <Navigate replace to="/employer/dashboard" />
    ) : (
      <Profile
        key={String(edit)}
        edit={edit}
        token={session.token}
        session={session}
        signOut={logout}
      />
    );

  const accountHome = admin
    ? "/admin"
    : employer
      ? "/employer/dashboard"
      : "/";

  const routes = (
    <Route
      element={
        loading || signingOut
          ? loadingScreen
          : restoreError || logoutError
            ? errorScreen
            : <Layout />
      }
    >

      {/* Login */}
      <Route
        path="/login"
        element={
          session ? (
            <Navigate replace to={accountHome} />
          ) : (
            <AccountForm
              key="login"
              mode="login"
              onLogin={handleLogin}
            />
          )
        }
      />

<Route path="/employer/login" element={session ? <Navigate replace to={accountHome} /> : <AccountForm key="employer-login" mode="login" onLogin={handleLogin} />} />

{/* Registration Account Selection */}
      <Route
        path="/register"
        element={
          session ? (
            <Navigate replace to={accountHome} />
          ) : (
            <main className="grid min-h-dvh place-items-center bg-slate-50 px-4 py-10">

              <section className="card w-full max-w-md text-center">

                <p className="mb-3 text-sm font-semibold text-cyan-700">
                  InternHub
                </p>

                <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                  Create account
                </h1>

                <p className="mt-3 text-sm text-slate-500">
                  How would you like to use InternHub?
                </p>

                <div className="mt-8 space-y-4">

                  <Link
                    to="/register/job-seeker"
                    className="block rounded-2xl border border-slate-200 p-5 text-left transition hover:border-cyan-500 hover:bg-cyan-50"
                  >
                    <h2 className="text-lg font-semibold text-slate-900">
                      Find internships
                    </h2>

                    <p className="mt-1 text-sm leading-6 text-slate-500">
                      Explore opportunities and build your career.
                    </p>
                  </Link>

                  <Link
                    to="/register/organization"
                    className="block rounded-2xl border border-slate-200 p-5 text-left transition hover:border-cyan-500 hover:bg-cyan-50"
                  >
                    <h2 className="text-lg font-semibold text-slate-900">
                      Hire interns
                    </h2>

                    <p className="mt-1 text-sm leading-6 text-slate-500">
                      Find talented interns for your organization.
                    </p>
                  </Link>

                </div>

                <p className="mt-8 text-sm text-slate-500">
                  Already have an account?{" "}
                  <Link className="link" to="/login">Sign in</Link>
                </p>

              </section>

            </main>
          )
        }
      />

      {/* Job Seeker Registration */}
      <Route
        path="/register/job-seeker"
        element={
          session ? (
            <Navigate replace to={accountHome} />
          ) : (
            <AccountForm
              key="job-seeker"
              mode="register"
            />
          )
        }
      />

      {/* Employer Registration */}
      <Route
        path="/register/organization"
        element={
          session ? (
            <Navigate replace to={accountHome} />
          ) : (
            <AccountForm
              key="organization"
              mode="register"
            />
          )
        }
      />

            {/* Forgot Password */}
      <Route
        path="/forgot-password"
        element={
          session ? (
            <Navigate replace to={accountHome} />
          ) : (
            <ForgotPassword
              sendResetLink={async (email) => {
                await request("/auth/forgot-password", "POST", {
                  email,
                });
              }}
            />
          )
        }
      />

      {/* Reset Password */}
      <Route
        path="/reset-password"
        element={
          session ? (
            <Navigate replace to={accountHome} />
          ) : (
            <ResetPassword
              resetPassword={async (token, password) => {
                await request("/auth/reset-password", "POST", {
                  token,
                  password,
                });
              }}
            />
          )
        }
      />

      <Route path="/verify-email" element={<VerifyEmail />} />

      {/* User Profile */}
      <Route
        path="/profile"
        element={profile(false)}
      />

      {/* Edit Profile */}
      <Route
        path="/edit-profile"
        element={profile(true)}
      />

      {/* Change Password */}
      <Route
        path="/change-password"
        element={
          session ? (
            <AccountForm
              key="change"
              mode="change"
              session={session}
              onPasswordChanged={() => setPasswordChanged(true)}
            />
          ) : (
            <Navigate replace to="/login" state={passwordChanged
              ? { notice: "Password changed. Please sign in again." }
              : null} />
          )
        }
      />

      {/* Administrator Portal */}
      <Route
        path="/admin"
        element={
          !session ? (
            login
          ) : admin ? (
            <AdminLayout adminName={session.user.name} onSignOut={logout} />
          ) : (
            <Navigate replace to={accountHome} />
          )
        }
      >
        {admin && session ? (
          <>
            <Route index element={<AdminDashboard token={session.token} />} />
            <Route path="employers" element={<AdminEmployers token={session.token} />} />
            <Route path="internships" element={<AdminInternships token={session.token} />} />
            <Route path="internships/new" element={<AdminCreateInternship token={session.token} />} />
            <Route path="reports" element={<AdminReports token={session.token} />} />
            <Route path="moderation-logs" element={<AdminModerationLogs token={session.token} />} />
            <Route
              path="account"
              element={<AdminAccess user={session.user} signOut={logout} />}
            />
            <Route path="*" element={<Navigate replace to="/admin" />} />
          </>
        ) : (
          <Route path="*" element={<Navigate replace to={session ? accountHome : "/login"} />} />
        )}
      </Route>

      <Route path="/employer" element={
        !session ? login : !employer ? <Navigate replace to={accountHome} /> :
          <EmployerLayout signOut={logout} company={session.user.employerProfile} token={session.token} />
      }>
        <Route index element={<Navigate replace to="dashboard" />} />
        <Route path="company/preview" element={session && <CompanyProfile session={session} preview />} />
        {session && (["dashboard", "analytics", "company", "company/edit", "settings"] as const).map(page => (
          <Route key={page} path={page} element={
            <EmployerStatus key={page === "dashboard" ? "dashboard" : "profile"} token={session.token} user={session.user} page={page} />
          } />
        ))}
        <Route path="internships/*" element={
          session && <EmployerInternships token={session.token} />
        } />
        <Route path="*" element={<Navigate replace to="/employer/dashboard" />} />
      </Route>
    </Route>
  );

  return {
    routes,
    session,
    logout,
    loading,
  };
}

