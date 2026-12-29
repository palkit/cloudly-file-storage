import { Navigate, Outlet } from "react-router-dom";
import { useSelector } from "react-redux";

export default function ProtectedRoute() {
  const status = useSelector((state) => state.auth.status);

  if (status === "loading") {
    return <SessionLoading />;
  }
  if (status !== "authenticated") {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

export function SessionLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f8fc] px-6">
      <div className="flex items-center gap-3 text-sm font-medium text-slate-600" role="status">
        <span className="size-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
        Checking your session…
      </div>
    </main>
  );
}
