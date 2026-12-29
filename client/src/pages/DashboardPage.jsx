import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, Files, HardDrive, Share2 } from "lucide-react";
import { Link } from "react-router-dom";
import { getAnalytics, getApiError, getDashboard } from "../features/files/fileService.js";

const formatBytes = (bytes = 0) => bytes >= 1024 ** 3 ? `${(bytes / (1024 ** 3)).toFixed(bytes >= 10 * 1024 ** 3 ? 0 : 1)} GB` : bytes >= 1024 ** 2 ? `${(bytes / (1024 ** 2)).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`;
const formatDate = (value) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function load() {
    setLoading(true);
    try { const [summary, activity] = await Promise.all([getDashboard(), getAnalytics(14)]); setDashboard(summary); setAnalytics(activity); setError(""); }
    catch (err) { setError(getApiError(err)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); const listener = () => void load(); window.addEventListener("cloudly:files-changed", listener); return () => window.removeEventListener("cloudly:files-changed", listener); }, []);
  if (loading && !dashboard) return <div className="grid min-h-80 place-items-center text-sm text-slate-500">Loading your Cloudly workspace…</div>;
  if (error && !dashboard) return <div className="rounded-2xl border border-rose-200 bg-white p-6 text-sm text-rose-700">{error} <button onClick={() => void load()} className="ml-2 font-bold underline">Try again</button></div>;
  if (!dashboard) return null;

  const usedPercent = dashboard.storageLimit ? Math.min((dashboard.storageUsed / dashboard.storageLimit) * 100, 100) : 0;
  const maxGrants = Math.max(1, ...(analytics?.daily ?? []).flatMap((item) => [item.grants, item.completions]));
  const recentFiles = (dashboard.recentFiles ?? []).slice(0, 5);
  const mostDownloaded = (analytics?.topFiles ?? []).slice(0, 5);

  return <div className="mx-auto max-w-6xl pb-24">
    <section className="dashboard-hero relative overflow-hidden rounded-2xl px-4 py-4 text-white sm:rounded-3xl sm:px-8 sm:py-9">
      <div className="relative flex min-w-0 items-start justify-between gap-3 sm:items-end sm:gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-100 sm:text-xs">Your workspace</p>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight min-[420px]:text-2xl sm:mt-2 sm:text-4xl">Good to see you, {dashboard.user.name.split(" ")[0]}.</h1>
          <p className="mt-1 text-xs text-indigo-100 sm:mt-2 sm:text-sm">Your files, ready when you are.</p>
        </div>
        <Link to="/files" className="mt-1 inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[11px] font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50 sm:mt-0 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"><Files size={15} /><span className="hidden min-[500px]:inline">Browse files</span><span className="min-[500px]:hidden sm:inline">Browse</span></Link>
      </div>
      <div className="relative mt-3 grid grid-cols-2 gap-2 border-t border-white/15 pt-3 sm:mt-6 sm:flex sm:items-center sm:gap-x-5 sm:gap-y-2 sm:pt-4">
        <div className="rounded-xl bg-white/5 px-2.5 py-2 sm:bg-transparent sm:p-0"><div className="text-[9px] font-semibold uppercase tracking-wide text-indigo-200 sm:hidden">In your drive</div><span className="text-[11px] font-medium text-indigo-100 sm:text-xs">{dashboard.totalFiles} files in your drive</span></div>
        <div className="rounded-xl bg-white/5 px-2.5 py-2 sm:bg-transparent sm:p-0"><div className="text-[9px] font-semibold uppercase tracking-wide text-indigo-200 sm:hidden">Available space</div><span className="text-[11px] font-medium text-indigo-100 sm:text-xs">{formatBytes(dashboard.storageAvailable)} available</span></div>
      </div>
    </section>

    <section aria-label="Storage and download summary" className="mt-5 grid grid-cols-2 gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
      <StatCard title="Your files" value={dashboard.totalFiles} detail="Ready in your drive" icon={Files} tone="indigo" />
      <StatCard title="Storage used" value={formatBytes(dashboard.storageUsed)} detail={`${formatBytes(dashboard.storageAvailable)} available`} icon={HardDrive} tone="violet" />
      <StatCard title="Download grants" value={dashboard.downloadGrants} detail="Links issued" icon={ArrowDownToLine} tone="blue" />
      <StatCard title="Completed downloads" value={dashboard.clientReportedDownloads} detail="Reported by clients" icon={Share2} tone="emerald" />
    </section>

    <section className="mt-5 grid gap-4 xl:grid-cols-[1.3fr_0.7fr]">
      <div className="order-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 xl:order-1">
        <div className="flex items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Download activity</h2><p className="mt-1 text-xs text-slate-500">Grants and client reported completions · 14 days</p></div><ArrowUpRight size={17} className="shrink-0 text-slate-400" /></div>
        <div className="mt-6 flex h-32 items-end gap-1.5 sm:mt-7 sm:h-36 sm:gap-2">{(analytics?.daily ?? []).map((item) => <div key={item.date} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"><div className="relative flex h-full w-full items-end"><div className="flex h-full w-full items-end justify-center gap-0.5"><div className="w-1/2 rounded-t-sm bg-indigo-400 transition group-hover:bg-indigo-600" style={{ height: `${Math.max(3, item.grants / maxGrants * 100)}%` }} title={`${item.grants} grants`} /><div className="w-1/2 rounded-t-sm bg-emerald-400 transition group-hover:bg-emerald-600" style={{ height: `${Math.max(3, item.completions / maxGrants * 100)}%` }} title={`${item.completions} reported complete`} /></div></div><span className="hidden whitespace-nowrap text-[9px] text-slate-400 sm:inline">{formatDate(item.date)}</span></div>)}</div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500"><span className="size-2 rounded-sm bg-indigo-500" /> Grants <span className="ml-3 size-2 rounded-sm bg-emerald-400" /> Client reports</div>
      </div>
      <div className="order-1 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 xl:order-2">
        <div className="flex items-center justify-between"><div><h2 className="font-bold text-slate-900">Storage</h2><p className="mt-1 text-xs text-slate-500">Your included cloud space</p></div><HardDrive size={17} className="text-slate-400" /></div>
        <div className="mt-5 flex flex-row items-center gap-4 sm:mt-6 sm:gap-5"><div className="relative grid size-20 shrink-0 place-items-center rounded-full sm:size-24" style={{ background: `conic-gradient(#6366f1 ${usedPercent}%, var(--storage-track) 0)` }}><div className="grid size-[3.75rem] place-items-center rounded-full bg-white sm:size-[4.5rem]"><div className="text-center"><div className="text-lg font-bold text-slate-900 sm:text-xl">{Math.round(usedPercent)}%</div><div className="text-[10px] text-slate-400">used</div></div></div></div><div className="min-w-0 flex-1"><div className="text-xs font-bold text-slate-900 sm:text-sm">{formatBytes(dashboard.storageUsed)} <span className="font-medium text-slate-500">of {formatBytes(dashboard.storageLimit)} used</span></div><div className="mt-2 text-[11px] font-semibold text-emerald-700 sm:text-xs">{formatBytes(dashboard.storageAvailable)} available</div>{dashboard.storageReserved > 0 && <div className="mt-1 text-[10px] text-slate-400 sm:text-[11px]">{formatBytes(dashboard.storageReserved)} reserved</div>}<div role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(usedPercent)} aria-valuemin="0" aria-valuemax="100" className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500 transition-[width] duration-500" style={{ width: `${usedPercent}%` }} /></div></div></div>
      </div>
    </section>

    <section aria-label="File activity" className="mt-5 grid gap-4 xl:grid-cols-2">
      <ActivityList title="Recent uploads" subtitle="Latest files added to your drive" count={recentFiles.length} empty="Your drive is empty. Use Upload files to add your first file.">
        {recentFiles.length ? <div className="max-h-[22rem] overflow-y-auto overscroll-contain divide-y divide-slate-100">{recentFiles.map((file) => <div key={file.id} className="flex min-w-0 items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Files size={16} /></span><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold text-slate-800 sm:text-sm">{file.originalName}</div><div className="mt-1 truncate text-[10px] text-slate-400 sm:text-xs">{file.mimeType} · {formatBytes(file.size)}</div></div><span className="shrink-0 text-[10px] text-slate-500 sm:text-xs">{new Date(file.uploadDate).toLocaleDateString()}</span></div>)}</div> : null}
      </ActivityList>
      <ActivityList title="Most downloaded" subtitle="Top files by download grants" count={mostDownloaded.length} empty="No downloads yet. Share a file or download one from your drive.">
        {mostDownloaded.length ? <div className="max-h-[22rem] overflow-y-auto overscroll-contain divide-y divide-slate-100">{mostDownloaded.map((file, index) => <div key={file.fileId} className="flex min-w-0 items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{index + 1}</span><div className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800 sm:text-sm">{file.fileName}</div><span className="shrink-0 rounded-full bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-500 sm:text-xs">{file.grants} {file.grants === 1 ? "grant" : "grants"}</span></div>)}</div> : null}
      </ActivityList>
    </section>
  </div>;
}

function ActivityList({ title, subtitle, count, empty, children }) {
  return <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5"><div className="min-w-0"><h2 className="font-bold text-slate-900">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div><span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold text-indigo-700">{count} {count === 1 ? "item" : "items"}</span></div>
    {children ?? <div className="border-t border-slate-100 px-5 py-8 text-center text-xs text-slate-500">{empty}</div>}
  </section>;
}

function StatCard({ title, value, detail, icon: Icon, tone }) {
  const colors = { indigo: "bg-indigo-50 text-indigo-600", violet: "bg-violet-50 text-violet-600", blue: "bg-sky-50 text-sky-600", emerald: "bg-emerald-50 text-emerald-600" };
  return <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-100 hover:shadow-md sm:p-5"><div className="flex min-w-0 items-start justify-between gap-2"><span className="min-w-0 text-[10px] font-semibold leading-4 text-slate-500 sm:text-xs">{title}</span><span className={`grid size-8 shrink-0 place-items-center rounded-xl sm:size-9 ${colors[tone]}`}><Icon size={16} /></span></div><div className="mt-3 truncate text-xl font-bold tracking-tight text-slate-950 sm:mt-4 sm:text-2xl">{value}</div><div className="mt-1 truncate text-[10px] text-slate-400 sm:text-xs">{detail}</div></div>;
}
