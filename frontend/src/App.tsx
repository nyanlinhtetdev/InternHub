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

function App() {
  const { routes, session, loading } = useAccountRoutes();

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
            className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600"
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
      <Routes>
        <Route path="/" element={isUser ? <HomeDashboard session={session} /> : session ? restricted : <Landing session={session} />} />
        <Route path="/internships" element={isUser ? <Discovery session={session} /> : restricted} />
        <Route path="/internships/:id" element={isUser ? <Details session={session} /> : restricted} />
        <Route path="/internships/:id/apply" element={isUser ? <ApplyPage session={session} /> : restricted} />
        <Route path="/applications" element={isUser ? <MyApplicationsPage session={session} /> : restricted} />
        <Route path="/applications/:id" element={isUser ? <ApplicationDetailPage session={session} /> : restricted} />
        <Route path="/saved" element={isUser ? <Saved session={session} /> : restricted} />

        {routes}

        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;

