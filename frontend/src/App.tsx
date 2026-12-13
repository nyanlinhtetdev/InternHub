import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import Home from "./pages/Home";
import { useAccountRoutes } from "./account/routes";

function App() {
  const accountRoutes = useAccountRoutes();

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />

        {accountRoutes}

        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;