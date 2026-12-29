import { useEffect, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, Files, HardDrive, Share2 } from "lucide-react";
import { Link } from "react-router-dom";
import { getAnalytics, getApiError, getDashboard, getFiles } from "../features/files/fileService.js";

const formatBytes = (bytes = 0) => bytes >= 1024 ** 3 ? `${(bytes / (1024 ** 3)).toFixed(bytes >= 10 * 1024 ** 3 ? 0 : 1)} GB` : bytes >= 1024 ** 2 ? `${(bytes / (1024 ** 2)).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`;

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recentList, setRecentList] = useState(null);
  const [recentPage, setRecentPage] = useState(1);
  const [recentPagination, setRecentPagination] = useState(null);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentError, setRecentError] = useState("");
  const recentRequest = useRef({ version: 0, busy: false });
  const [topFiles, setTopFiles] = useState([]);
  const [topPage, setTopPage] = useState(1);
  const [topHasMore, setTopHasMore] = useState(false);
  const [topLoading, setTopLoading] = useState(false);
  const [topError, setTopError] = useState("");
  const topRequest = useRef({ version: 0, busy: false });

  async function loadMoreTop() {
    const request = topRequest.current;
    if (request.busy || !topHasMore) return;
    const version = request.version;
    request.busy = true;
    setTopLoading(true);
    try {
      const result = await getAnalytics(14, topPage + 1);
      if (version !== request.version) return;
      setTopFiles((current) => [...current, ...(result.topFiles ?? []).filter((file) => !current.some((item) => item.fileId === file.fileId))]);
      setTopPage((page) => page + 1);
      setTopHasMore(Boolean(result.topFilesHasMore));
      setTopError("");
    } catch (err) {
      if (version === request.version) setTopError(getApiError(err, "Downloads could not be loaded."));
    } finally {
      if (version === request.version) { request.busy = false; setTopLoading(false); }
    }
  }

  async function loadRecent(page = 1) {
    const request = recentRequest.current;
    if (page !== 1 && request.busy) return;
    const version = page === 1 ? ++request.version : request.version;
    request.busy = true;
    setRecentLoading(true);
    try {
      const result = await getFiles({ page, pageSize: 20, sortBy: "date", sortOrder: "desc" });
      if (version !== request.version) return;
      setRecentList((current) => page === 1 ? result.files : [...(current ?? []), ...result.files.filter((file) => !(current ?? []).some((item) => item.id === file.id))]);
      setRecentPage(page);
      setRecentPagination(result.pagination);
      setRecentError("");
    } catch (err) {
      if (version === request.version) setRecentError(getApiError(err, "Recent uploads could not be loaded."));
    } finally {
      if (version === request.version) { request.busy = false; setRecentLoading(false); }
    }
  }
  async function load() {
    setLoading(true);
    void loadRecent();
    const version = ++topRequest.current.version;
    topRequest.current.busy = false;
    setTopLoading(false);
    try {
      const [summary, activity] = await Promise.all([getDashboard(), getAnalytics(14)]);
      setDashboard(summary); setAnalytics(activity); setError("");
      if (version === topRequest.current.version) {
        setTopFiles(activity.topFiles ?? []); setTopPage(1);
        setTopHasMore(Boolean(activity.topFilesHasMore)); setTopError("");
      }
    }
    catch (err) { setError(getApiError(err)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); const listener = () => void load(); window.addEventListener("cloudly:files-changed", listener); return () => window.removeEventListener("cloudly:files-changed", listener); }, []);
  if (loading && !dashboard) return <div className="grid min-h-80 place-items-center text-sm text-slate-500">Loading your Cloudly workspace…</div>;
  if (error && !dashboard) return <div className="rounded-2xl border border-rose-200 bg-white p-6 text-sm text-rose-700">{error} <button onClick={() => void load()} className="ml-2 font-bold underline">Try again</button></div>;
  if (!dashboard) return null;

  const usedPercent = dashboard.storageLimit ? Math.min((dashboard.storageUsed / dashboard.storageLimit) * 100, 100) : 0;
  const activityDays = buildActivityDays(analytics?.daily ?? []);
  const activityTotals = activityDays.reduce((total, day) => ({
    grants: total.grants + day.grants,
    completions: total.completions + day.completions,
  }), { grants: 0, completions: 0 });
  const recentFiles = recentList ?? dashboard.recentFiles ?? [];
  const mostDownloaded = topFiles;

  return <div className="overview-page mx-auto max-w-6xl pb-24">
    <section className="overview-desktop-hero hidden md:grid">
      <div className="min-w-0">
        <div className="overview-eyebrow"><span className="overview-eyebrow-dot" /> Your workspace</div>
        <h1 className="overview-title">Good to see you, {dashboard.user.name.split(" ")[0]}.</h1>
        <p className="overview-subtitle">Your files, storage and sharing activity at a glance.</p>
        <Link to="/files" className="overview-browse"><Files size={16} /> Browse files <ArrowRight size={15} /></Link>
      </div>
      <div className="overview-hero-storage">
        <div className="flex items-center justify-between gap-3"><span className="overview-hero-storage-icon"><HardDrive size={19} /></span><span className="overview-storage-tag">Storage</span></div>
        <div className="overview-storage-value">{formatBytes(dashboard.storageAvailable)}</div>
        <div className="overview-storage-caption">Available of {formatBytes(dashboard.storageLimit)}</div>
        <div className="overview-storage-track" role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(usedPercent)} aria-valuemin="0" aria-valuemax="100"><div style={{ width: `${usedPercent}%` }} /></div>
      </div>
    </section>
    <section className="dashboard-hero relative overflow-hidden rounded-2xl px-4 py-4 text-white md:hidden">
      <div className="relative flex min-w-0 items-start justify-between gap-3 sm:items-end sm:gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-100 sm:text-xs">Your workspace</p>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight min-[420px]:text-2xl sm:mt-2 sm:text-4xl">Good to see you, {dashboard.user.name.split(" ")[0]}.</h1>
          <p className="mt-1 text-xs text-indigo-100 sm:mt-2 sm:text-sm">Your files, ready when you are.</p>
        </div>
        <Link to="/files" className="mt-1 inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2 text-[11px] font-bold text-indigo-700 shadow-sm transition hover:bg-indigo-50 sm:mt-0 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"><Files size={15} /><span className="hidden min-[500px]:inline">Browse files</span><span className="min-[500px]:hidden">Browse</span></Link>
      </div>
      <div className="overview-mobile-summary relative mt-3 grid grid-cols-2 gap-2 border-t border-white/15 pt-3 sm:mt-6 sm:flex sm:items-center sm:gap-x-5 sm:gap-y-2 sm:pt-4">
        <div className="rounded-xl bg-white/5 px-2.5 py-2 sm:bg-transparent sm:p-0"><div className="text-[9px] font-semibold uppercase tracking-wide text-indigo-200 sm:hidden">In your drive</div><span className="text-[11px] font-medium text-indigo-100 sm:text-xs">{dashboard.totalFiles} files in your drive</span></div>
        <div className="rounded-xl bg-white/5 px-2.5 py-2 sm:bg-transparent sm:p-0"><div className="text-[9px] font-semibold uppercase tracking-wide text-indigo-200 sm:hidden">Available space</div><span className="text-[11px] font-medium text-indigo-100 sm:text-xs">{formatBytes(dashboard.storageAvailable)} available</span></div>
      </div>
    </section>

    <section aria-label="Storage and download summary" className="overview-stats mt-5 grid grid-cols-2 gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
      <StatCard title="Your files" value={dashboard.totalFiles} detail="Ready in your drive" icon={Files} tone="indigo" />
      <StatCard title="Storage used" value={formatBytes(dashboard.storageUsed)} detail={`${formatBytes(dashboard.storageAvailable)} available`} icon={HardDrive} tone="violet" />
      <StatCard title="Download grants" value={dashboard.downloadGrants} detail="Links issued" icon={ArrowDownToLine} tone="blue" />
      <StatCard title="Completed downloads" value={dashboard.clientReportedDownloads} detail="Reported by clients" icon={Share2} tone="emerald" />
    </section>

    <section className="overview-panels mt-5 grid gap-4 xl:grid-cols-[1.3fr_0.7fr]">
      <div className="overview-activity-panel order-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 xl:order-1">
        <div className="flex items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Download activity</h2><p className="mt-1 text-xs text-slate-500">Grants and client reported completions · 14 days</p></div><ArrowUpRight size={17} className="shrink-0 text-slate-400" /></div>
        {activityTotals.grants || activityTotals.completions ? (
          <DownloadActivityChart days={activityDays} totals={activityTotals} />
        ) : (
          <div className="overview-empty-chart hidden md:flex"><span><Activity size={20} /></span><strong>No download activity yet</strong><p>Activity will appear here when your files are downloaded.</p></div>
        )}
      </div>
      <div className="order-1 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 xl:order-2">
        <div className="flex items-center justify-between"><div><h2 className="font-bold text-slate-900">Storage</h2><p className="mt-1 text-xs text-slate-500">Your included cloud space</p></div><HardDrive size={17} className="text-slate-400" /></div>
        <div className="mt-5 flex flex-row items-center gap-4 sm:mt-6 sm:gap-5"><div className="relative grid size-20 shrink-0 place-items-center rounded-full sm:size-24" style={{ background: `conic-gradient(#6366f1 ${usedPercent}%, var(--storage-track) 0)` }}><div className="grid size-[3.75rem] place-items-center rounded-full bg-white sm:size-[4.5rem]"><div className="text-center"><div className="text-lg font-bold text-slate-900 sm:text-xl">{Math.round(usedPercent)}%</div><div className="text-[10px] text-slate-400">used</div></div></div></div><div className="min-w-0 flex-1"><div className="text-xs font-bold text-slate-900 sm:text-sm">{formatBytes(dashboard.storageUsed)} <span className="font-medium text-slate-500">of {formatBytes(dashboard.storageLimit)} used</span></div><div className="mt-2 text-[11px] font-semibold text-emerald-700 sm:text-xs">{formatBytes(dashboard.storageAvailable)} available</div>{dashboard.storageReserved > 0 && <div className="mt-1 text-[10px] text-slate-400 sm:text-[11px]">{formatBytes(dashboard.storageReserved)} reserved</div>}<div role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(usedPercent)} aria-valuemin="0" aria-valuemax="100" className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500 transition-[width] duration-500" style={{ width: `${usedPercent}%` }} /></div></div></div>
      </div>
    </section>

    <section aria-label="File activity" className="overview-lists mt-5 grid gap-4 xl:grid-cols-2">
      <ActivityList title="Recent uploads" subtitle="Latest files added to your drive" count={recentPagination?.total ?? recentFiles.length} empty="Your drive is empty. Use Upload files to add your first file.">
        {recentFiles.length || recentError ? <div className="max-h-[22rem] overflow-y-auto overscroll-contain divide-y divide-slate-100" role="region" aria-label="Recent uploads list" tabIndex={0} onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          if (!recentError && recentPagination && recentPage < recentPagination.totalPages && scrollHeight - scrollTop - clientHeight < 80) void loadRecent(recentPage + 1);
        }}>
          {recentFiles.map((file) => <div key={file.id} className="flex min-w-0 items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Files size={16} /></span><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold text-slate-800 sm:text-sm">{file.originalName}</div><div className="mt-1 truncate text-[10px] text-slate-400 sm:text-xs">{file.mimeType} · {formatBytes(file.size)}</div></div><span className="shrink-0 text-[10px] text-slate-500 sm:text-xs">{new Date(file.uploadDate).toLocaleDateString()}</span></div>)}
          {(recentError || (recentPagination && recentPage < recentPagination.totalPages)) && <div className="px-4 py-3 text-center text-xs text-slate-500">
            <button disabled={recentLoading} onClick={() => void loadRecent(recentList ? recentPage + 1 : 1)} className="font-semibold text-indigo-600 disabled:opacity-50">{recentLoading ? "Loading…" : recentError ? "Retry loading uploads" : "Load more"}</button>
          </div>}
        </div> : null}
      </ActivityList>
      <ActivityList title="Most downloaded" subtitle="Top files by download grants" count={mostDownloaded.length} empty="No downloads yet. Share a file or download one from your drive.">
        {mostDownloaded.length ? <div className="max-h-[22rem] overflow-y-auto overscroll-contain divide-y divide-slate-100" role="region" aria-label="Most downloaded list" tabIndex={0} onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          if (!topError && topHasMore && scrollHeight - scrollTop - clientHeight < 80) void loadMoreTop();
        }}>
          {mostDownloaded.map((file, index) => <div key={file.fileId} className="flex min-w-0 items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{index + 1}</span><div className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800 sm:text-sm">{file.fileName}</div><span className="shrink-0 rounded-full bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-500 sm:text-xs">{file.grants} {file.grants === 1 ? "grant" : "grants"}</span></div>)}
          {(topError || topHasMore) && <div className="px-4 py-3 text-center text-xs text-slate-500"><button disabled={topLoading} onClick={() => void loadMoreTop()} className="font-semibold text-indigo-600 disabled:opacity-50">{topLoading ? "Loading…" : topError ? "Retry loading downloads" : "Load more"}</button></div>}
        </div> : null}
      </ActivityList>
    </section>
  </div>;
}

function ActivityList({ title, subtitle, count, empty, children }) {
  return <section className="overview-list-card overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5"><div className="min-w-0"><h2 className="font-bold text-slate-900">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div><span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold text-indigo-700">{count} {count === 1 ? "item" : "items"}</span></div>
    {children ?? <div className="border-t border-slate-100 px-5 py-8 text-center text-xs text-slate-500">{empty}</div>}
  </section>;
}

function StatCard({ title, value, detail, icon: Icon, tone }) {
  const colors = { indigo: "bg-indigo-50 text-indigo-600", violet: "bg-violet-50 text-violet-600", blue: "bg-sky-50 text-sky-600", emerald: "bg-emerald-50 text-emerald-600" };
  return <div className="overview-stat min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-100 hover:shadow-md sm:p-5"><div className="flex min-w-0 items-start justify-between gap-2"><span className="min-w-0 text-[10px] font-semibold leading-4 text-slate-500 sm:text-xs">{title}</span><span className={`grid size-8 shrink-0 place-items-center rounded-xl sm:size-9 ${colors[tone]}`}><Icon size={16} /></span></div><div className="mt-3 truncate text-xl font-bold tracking-tight text-slate-950 sm:mt-4 sm:text-2xl">{value}</div><div className="mt-1 truncate text-[10px] text-slate-400 sm:text-xs">{detail}</div></div>;
}

function buildActivityDays(records) {
  const byDate = new Map(records.map((item) => [item.date, item]));
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - 13 + index);
    const key = date.toISOString().slice(0, 10);
    const record = byDate.get(key);
    return { date: key, grants: Number(record?.grants) || 0, completions: Number(record?.completions) || 0 };
  });
}

function DownloadActivityChart({ days, totals }) {
  const maximum = Math.max(1, ...days.flatMap((day) => [day.grants, day.completions]));
  const dateLabel = (date) => new Date(date + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  return <figure className="download-chart" aria-label="Daily download activity over 14 days">
    <div className="download-chart-plot">
      {days.map((day, index) => {
        const description = `${dateLabel(day.date)}: ${day.grants} grants, ${day.completions} client reports`;
        return <div className="download-chart-day" key={day.date} role="img" aria-label={description} title={description}>
          <div className="download-chart-bars">
            <span className="download-chart-grant" style={{ height: `${day.grants / maximum * 100}%` }} />
            <span className="download-chart-report" style={{ height: `${day.completions / maximum * 100}%` }} />
          </div>
          {([0, 6, 13].includes(index)) && <span className={`download-chart-date download-chart-date-${index}`} aria-hidden="true">{dateLabel(day.date)}</span>}
        </div>;
      })}
    </div>
    <figcaption className="download-chart-legend">
      <span><i className="download-chart-grant" /> Grants <strong>{totals.grants}</strong></span>
      <span><i className="download-chart-report" /> Client reports <strong>{totals.completions}</strong></span>
    </figcaption>
  </figure>;
}
