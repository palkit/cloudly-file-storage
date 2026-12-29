import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { Activity, Cloud, Files, LogOut, LayoutDashboard, Share2, ShieldCheck, Star, Trash2, Copy } from "lucide-react";
import toast from "react-hot-toast";
import UploadQueue from "../features/uploads/UploadQueue.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { logoutAccount } from "../features/auth/authService.js";
import { clearAuthentication } from "../features/auth/authSlice.js";
import { getUploadSessions } from "../features/uploads/uploadService.js";
import { uploadsRestored } from "../features/uploads/uploadSlice.js";
import { getStorageSummary } from "../features/files/fileService.js";
import DeletionQueueStatus from "../features/files/DeletionQueueStatus.jsx";

const formatQuota = (bytes = 0) => {
  if (bytes >= 1024 ** 3) return `${(bytes / (1024 ** 3)).toFixed(bytes >= 10 * 1024 ** 3 ? 0 : 1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / (1024 ** 2)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
};

export default function DriveLayout() {
  const user = useSelector((state) => state.auth.user);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [storage, setStorage] = useState(null);
  const loadStorage = useCallback(async () => {
    try { setStorage(await getStorageSummary()); } catch { /* Dashboard and API errors remain visible in their own views. */ }
  }, []);
  useEffect(() => {
    getUploadSessions().then((sessions) => {
      const restored = sessions.map((item) => {
        const uploadedBytes = item.uploadedParts.reduce((sum, part) => sum + part.size, 0);
        return { id: `restore-${item.id}`, sessionId: item.id, name: item.fileName, size: item.fileSize, chunkSize: item.chunkSize, folderId: item.folderId ?? null, destinationName: item.folderId ? "Saved folder" : "My Drive", uploadedBytes, progress: Math.round(uploadedBytes / item.fileSize * 100), status: "needs-file", activeParts: [] };
      });
      dispatch(uploadsRestored(restored));
    }).catch(() => {});
  }, [dispatch]);
  useEffect(() => {
    void loadStorage();
    window.addEventListener("cloudly:files-changed", loadStorage);
    return () => window.removeEventListener("cloudly:files-changed", loadStorage);
  }, [loadStorage]);

  async function signOut() {
    try { await logoutAccount(); dispatch(clearAuthentication()); navigate("/login"); }
    catch { toast.error("Sign out failed. Please try again."); }
  }

  const linkClass = ({ isActive }) => `mobile-drive-nav-link flex min-w-0 items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-semibold transition md:justify-start md:gap-3 md:px-3.5 md:py-2.5 md:text-sm ${isActive ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`;
  const initials = user?.name?.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "C";
  return <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#eef2ff_0,_#f7f8fc_38rem)] md:flex">
    <aside className="drive-sidebar sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-4 py-2.5 backdrop-blur md:fixed md:inset-y-0 md:flex md:w-64 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:px-5 md:py-7">
      <div className="flex items-center justify-between gap-3"><a href="/dashboard" className="flex min-w-0 items-center gap-2.5 font-semibold tracking-tight text-slate-900"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200"><Cloud size={20} /></span><span className="text-lg">cloudly</span></a><div className="flex shrink-0 items-center gap-2"><ThemeToggle compact /><button onClick={signOut} title="Sign out" aria-label="Sign out" className="grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 md:hidden"><LogOut size={16} /></button></div></div>
      <nav aria-label="Main navigation" className="mobile-drive-nav mt-2 grid grid-cols-3 gap-1 border-t border-slate-100 pt-2 md:mt-8 md:flex md:flex-col md:gap-1 md:border-0 md:pt-0">
        <NavLink to="/dashboard" className={linkClass}><LayoutDashboard size={16} className="shrink-0" /><span className="truncate">Overview</span></NavLink>
        <NavLink to="/files" className={linkClass}><Files size={16} className="shrink-0" /><span className="truncate">My Drive</span></NavLink>
        <NavLink to="/starred" className={linkClass}><Star size={16} className="shrink-0" /><span className="truncate">Starred</span></NavLink>
        <NavLink to="/duplicates" className={linkClass}><Copy size={16} className="shrink-0" /><span className="md:hidden">Dupes</span><span className="hidden md:inline">Duplicates</span></NavLink>
        <NavLink to="/trash" className={linkClass}><Trash2 size={16} className="shrink-0" /><span className="truncate">Trash</span></NavLink>
        <NavLink to="/shared-links" className={linkClass}><Share2 size={16} className="shrink-0" /><span className="md:hidden">Shared</span><span className="hidden md:inline">Shared links</span></NavLink>
      </nav>
      {storage && <section aria-label="Storage usage" className="mt-5 hidden rounded-2xl border border-slate-200 bg-white p-3.5 md:block"><div className="flex items-center justify-between gap-2"><span className="text-[11px] font-bold text-slate-700">Storage</span><span className="text-[10px] text-slate-400">{formatQuota(storage.available)} free</span></div><div className="mt-1.5 text-[11px] text-slate-500">{formatQuota(storage.used)} of {formatQuota(storage.limit)} used</div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500 transition-[width] duration-500" style={{ width: `${storage.limit ? Math.min(100, (storage.used + storage.reserved) / storage.limit * 100) : 0}%` }} /></div></section>}
      <div className="dark-surface-card mt-5 hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 p-4 md:block"><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-indigo-700"><ShieldCheck size={14} /> Private by design</div><p className="mt-2 text-xs leading-5 text-slate-600">Your files stay in private object storage. Share links can expire or use a password.</p><div className="mt-4 flex items-center gap-2 border-t border-indigo-100 pt-3 text-[10px] font-semibold text-indigo-700"><Activity size={13} /> Direct browser uploads</div></div>
      <div className="mt-auto hidden border-t border-slate-100 pt-5 md:block"><div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-xs font-bold text-slate-600">{initials}</span><div className="min-w-0"><div className="truncate text-sm font-semibold text-slate-800">{user?.name}</div><div className="truncate text-[11px] text-slate-500">{user?.email}</div></div></div><button onClick={signOut} className="mt-4 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"><LogOut size={16} /> Sign out</button></div>
    </aside>
    <main className="min-w-0 flex-1 px-4 py-6 sm:px-7 md:ml-64 md:px-10 md:py-9 xl:px-14">
      <DeletionQueueStatus key={user?.id ?? user?._id} userId={user?.id ?? user?._id} />
      <Outlet />
      <UploadQueue />
    </main>
  </div>;
}
