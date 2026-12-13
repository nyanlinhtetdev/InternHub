import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import { Discovery, Details, Saved, Landing } from "./pages/Discovery";
import { useAccountRoutes } from "./account/routes";

function App() {
  const { routes, session } = useAccountRoutes();

  const isUser = session?.user.role === "USER";
  const restricted = <Navigate to={session ? "/employer-status" : "/login"} replace />;
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={isUser ? <Discovery session={session} home /> : <Landing session={session} />} />
        <Route path="/internships" element={isUser ? <Discovery session={session} /> : restricted} />
        <Route path="/internships/:id" element={isUser ? <Details session={session} /> : restricted} />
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

