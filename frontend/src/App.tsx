import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { ThemeContext } from "./theme";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import { Discovery, Details, Saved, Landing, HomeDashboard } from "./pages/Discovery";
import ApplyPage from "./applications/ApplyPage";
import MyApplicationsPage from "./applications/MyApplicationsPage";
import ApplicationDetailPage from "./applications/ApplicationDetailPage";
import { useAccountRoutes } from "./account/routes";
import CareerPreparation from "./career/CareerPreparation";
import AssistantDemo from "./assistant/AssistantDemo";
import CompanyProfile from "./pages/CompanyProfile";

function App() {
  const { routes, session, loading } = useAccountRoutes();
  const [dark, setDark] = useState(() => localStorage.getItem("internhub-login-theme") === "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("internhub-login-theme", dark ? "dark" : "light");
  }, [dark]);
  const themeButton = <button type="button" className="global-theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Switch to light mode" : "Switch to dark mode"}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>;

  const isUser = session?.user.role === "USER";
  const destination =
    session?.user.role === "ADMIN"
      ? "/admin"
      : session?.user.role === "EMPLOYER"
        ? "/employer/dashboard"
        : "/login";

  const restricted = <Navigate to={destination} replace />;

  if (loading) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-50">
        <div className="text-center">
          <div
            aria-hidden="true"
            className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-cyan-100 border-t-cyan-700"
          />
          <p
            role="status"
            className="mt-4 text-sm text-slate-600"
          >
            Loading your account...
          </p>
        </div>
      </main>
    );
  }
  return (
    <BrowserRouter>
      <ThemeContext.Provider value={{ dark, toggle: () => setDark(value => !value) }}>
      {session?.user.role !== "EMPLOYER" && themeButton}
      <Routes>
        <Route path="/" element={isUser ? <HomeDashboard session={session} /> : session ? restricted : <Landing session={session} />} />
        <Route path="/internships" element={isUser ? <Discovery session={session} /> : restricted} />
        <Route path="/internships/:id" element={isUser ? <Details session={session} /> : restricted} />
        <Route path="/internships/:id/apply" element={isUser ? <ApplyPage session={session} /> : restricted} />
        <Route path="/applications" element={isUser ? <MyApplicationsPage session={session} /> : restricted} />
        <Route path="/applications/:id" element={isUser ? <ApplicationDetailPage session={session} /> : restricted} />
        <Route path="/saved" element={isUser ? <Saved session={session} /> : restricted} />
        <Route path="/companies/:id" element={isUser ? <CompanyProfile session={session} /> : restricted} />
        <Route path="/career-preparation" element={isUser ? <CareerPreparation key={session.user.email} session={session} /> : restricted} />

        {routes}

        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Routes>
      {(!session || isUser) && (
        <Routes>
          <Route path="/login" element={null} />
          <Route path="/employer/login" element={null} />
          <Route path="/verify-email" element={null} />
          <Route path="*" element={<AssistantDemo key={session?.user.id ?? session?.user.email ?? "guest"} session={session} />} />
        </Routes>
      )}
      </ThemeContext.Provider>
    </BrowserRouter>
  );
}

export default App;

