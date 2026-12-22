import { Outlet, useLocation } from "react-router-dom";
import "./account.css";

export default function AccountLayout() {
  const { state } = useLocation();

  return (
    <div className="ih-account">
      {typeof state?.notice === "string" && (
        <p
          role="status"
          className="p-3 text-center text-cyan-800 bg-cyan-50"
        >
          {state.notice}
        </p>
      )}

      <Outlet />
    </div>
  );
}
