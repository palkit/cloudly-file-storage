import { useCallback, useEffect, useState } from "react";
import { Ban, FileText, Folder, LockKeyhole, RefreshCw, Share2, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import { getApiError, getOwnedShares, revokeShare } from "../features/files/fileService.js";

const pageSize = 20;

function shareStatus(share) {
  if (!share.resourceAvailable) return { label: "Item unavailable", tone: "slate" };
  if (!share.isActive) return { label: "Revoked", tone: "slate" };
  if (share.expiresAt && new Date(share.expiresAt).getTime() <= Date.now()) return { label: "Expired", tone: "amber" };
  if (share.maxDownloads && share.downloadCount >= share.maxDownloads) return { label: "Limit reached", tone: "amber" };
  return { label: "Active", tone: "emerald" };
}

const statusClasses = {
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
  amber: "border-amber-200 bg-amber-50 text-amber-700",
  slate: "border-slate-200 bg-slate-50 text-slate-500",
};

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function SharedLinksPage() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ shares: [], pagination: { page: 1, pageSize, total: 0, totalPages: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revokingId, setRevokingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getOwnedShares({ page, pageSize }));
      setError("");
    } catch (requestError) {
      setError(getApiError(requestError, "Shared links could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { void load(); }, [load]);

  const visibleShares = data.shares.filter((share) => share.resourceAvailable);

  async function handleRevoke(share) {
    if (!window.confirm(`Revoke the link for “${share.resourceName}”? People with the link will lose access.`)) return;
    setRevokingId(share.id);
    try {
      await revokeShare(share.id);
      setData((current) => ({ ...current, shares: current.shares.map((item) => item.id === share.id ? { ...item, isActive: false } : item) }));
      toast.success("Share link revoked.");
    } catch (requestError) {
      toast.error(getApiError(requestError, "The share link could not be revoked."));
    } finally {
      setRevokingId(null);
    }
  }

  return <div className="mx-auto max-w-5xl pb-24">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">Link management</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Shared links</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Review links you created for files and folders, check their access settings, and revoke access when you need to.</p>
      </div>
      <div className="inline-flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-3.5 py-2.5 text-xs font-semibold text-indigo-700"><ShieldCheck size={15} /> Private by design</div>
    </header>

    <div className="mt-6 flex items-start gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-xs leading-5 text-slate-500">
      <LockKeyhole size={16} className="mt-0.5 shrink-0 text-indigo-500" />
      <p>For security, Cloudly stores only a hash of each link token. Existing full URLs cannot be shown again here; this page lets you review and revoke links.</p>
    </div>

    {error && <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><span>{error}</span><button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold"><RefreshCw size={13} /> Try again</button></div>}

    <section aria-label="Your share links" className="mt-5 space-y-3">
      {loading && !data.shares.length && <>{[0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />)}</>}
      {!loading && !error && !visibleShares.length && <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><Share2 size={21} /></span><h2 className="mt-4 text-base font-bold text-slate-800">{data.pagination.totalPages > 1 ? "No available links on this page" : "No shared links yet"}</h2><p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">When you create a link from a file or folder in My Drive, it will appear here for easy management.</p></div>}
      {visibleShares.map((share) => {
        const status = shareStatus(share);
        const ResourceIcon = share.resourceType === "folder" ? Folder : FileText;
        return <article key={share.id} className="shared-links-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${share.resourceType === "folder" ? "bg-amber-50 text-amber-600" : "bg-indigo-50 text-indigo-600"}`}><ResourceIcon size={19} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2"><h2 className="max-w-full truncate text-sm font-bold text-slate-900 sm:text-base">{share.resourceName}</h2><span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusClasses[status.tone]}`}>{status.label}</span></div>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500"><span>{share.resourceType === "folder" ? "Folder link" : "File link"}</span><span>·</span><span>{share.passwordProtected ? "Password protected" : "No password"}</span><span>·</span><span>Created {formatDate(share.createdAt)}</span></div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400"><span>{share.maxDownloads ? `${share.downloadCount} of ${share.maxDownloads} download${share.maxDownloads === 1 ? "" : "s"}` : `${share.downloadCount} downloads`}</span>{share.expiresAt && <><span>·</span><span>{status.label === "Expired" ? "Expired" : "Expires"} {formatDate(share.expiresAt)}</span></>}</div>
            </div>
          </div>
          {share.isActive && <button disabled={revokingId === share.id} onClick={() => void handleRevoke(share)} className="inline-flex shrink-0 items-center justify-center gap-2 self-stretch rounded-xl border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60 sm:self-center"><Ban size={14} />{revokingId === share.id ? "Revoking…" : "Revoke link"}</button>}
        </article>;
      })}
    </section>

    {data.pagination.totalPages > 1 && <nav aria-label="Share link pages" className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4"><span className="text-xs text-slate-500">Page {page} of {data.pagination.totalPages} · {data.pagination.total} links</span><div className="flex gap-2"><button disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 disabled:opacity-40">Previous</button><button disabled={page >= data.pagination.totalPages || loading} onClick={() => setPage((current) => current + 1)} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 disabled:opacity-40">Next</button></div></nav>}
  </div>;
}
