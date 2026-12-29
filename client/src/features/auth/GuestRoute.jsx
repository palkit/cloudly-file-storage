import { Navigate, Outlet } from "react-router-dom";
import { useSelector } from "react-redux";
import { SessionLoading } from "./ProtectedRoute.jsx";

export default function GuestRoute() {
  const status = useSelector((state) => state.auth.status);

  if (status === "loading") return <SessionLoading />;
  if (status === "authenticated") return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
