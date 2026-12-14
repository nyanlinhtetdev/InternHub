import { Outlet, useLocation } from "react-router-dom";
import "./account.css";

export default function AccountLayout() {
  const { state } = useLocation();

  return (
    <div className="ih-account">
      {typeof state?.notice === "string" && (
        <p
          role="status"
          className="p-3 text-center text-blue-800 bg-blue-50"
        >
          {state.notice}
        </p>
      )}

      <Outlet />
    </div>
  );
}
