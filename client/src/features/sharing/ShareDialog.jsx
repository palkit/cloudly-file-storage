import { useEffect, useState } from "react";
import { Copy, Link2, LockKeyhole, ShieldCheck, X } from "lucide-react";
import toast from "react-hot-toast";
import { createFolderShare, createShare, getApiError, getFolderShares, getShares, revokeShare } from "../files/fileService.js";

export default function ShareDialog({ target, onClose }) {
  const [password, setPassword] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [oneTime, setOneTime] = useState(false);
  const [shares, setShares] = useState([]);
  const [newUrl, setNewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const isFolder = target.resourceType === "folder";
  useEffect(() => {
    const load = isFolder ? getFolderShares(target.id) : getShares(target.id);
    load.then(setShares).catch((error) => toast.error(getApiError(error)));
  }, [isFolder, target.id]);
  async function create(event) {
    event.preventDefault(); setBusy(true);
    try {
      const options = { password: password || undefined, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined, oneTime };
      const share = isFolder ? await createFolderShare(target.id, options) : await createShare(target.id, options);
      const url = `${window.location.origin}/s/${share.token}`;
      setNewUrl(url); setShares((current) => [{ ...share, token: undefined }, ...current]);
      toast.success("Share link created. Copy it now; the token is only returned once.");
    } catch (error) { toast.error(getApiError(error)); }
    finally { setBusy(false); }
  }
  async function copy(url) { try { await navigator.clipboard.writeText(url); toast.success("Link copied."); } catch { toast.error("Clipboard access is unavailable. Select and copy the link."); } }
  async function disable(id) { try { await revokeShare(id); setShares((current) => current.map((share) => share.id === id ? { ...share, isActive: false } : share)); } catch (error) { toast.error(getApiError(error)); } }
  return <div className="cloudly-modal-backdrop fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 p-3 sm:p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="share-title" className="share-dialog-shell cloudly-modal-panel my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-xl overflow-y-auto rounded-3xl border p-0 sm:max-h-[90vh]">
      <div className="share-dialog-heading flex items-start justify-between border-b border-slate-100 p-5 sm:p-6"><div className="flex min-w-0 items-start gap-3"><div className="share-heading-icon grid size-11 shrink-0 place-items-center rounded-2xl bg-indigo-100 text-indigo-700"><Link2 size={20} /></div><div className="min-w-0"><div className="mb-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.13em] text-indigo-600"><ShieldCheck size={12} /> Private link settings</div><h2 id="share-title" className="text-xl font-bold tracking-tight text-slate-950">Share {isFolder ? "folder" : "file"}</h2><p className="mt-1 max-w-sm truncate text-sm text-slate-500">{target.name}</p></div></div><button onClick={onClose} aria-label="Close" className="rounded-xl border border-slate-200 bg-white/70 p-2 text-slate-400 transition hover:bg-white hover:text-slate-700"><X size={18} /></button></div>
      <div className="p-5 sm:p-6">
      <p className="mb-4 text-xs leading-5 text-slate-500">Choose how people can access this {isFolder ? "folder" : "file"}. You can revoke the link at any time.</p>
      <form onSubmit={create} className="share-settings-card space-y-4 rounded-2xl border border-slate-100 bg-slate-50 p-4 sm:p-5">
        <label className="block text-xs font-bold text-slate-600">Password protection <span className="font-medium text-slate-400">· optional</span><div className="share-password-control mt-1.5 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3"><LockKeyhole size={15} className="shrink-0 text-slate-400" /><input value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={72} type="password" placeholder="Use at least 8 characters" className="w-full bg-transparent py-2.5 text-sm outline-none" /></div></label>
        <label className="block text-xs font-bold text-slate-600">Link expires (optional)<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal" /></label>
        {!isFolder && <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-600"><input type="checkbox" checked={oneTime} onChange={(event) => setOneTime(event.target.checked)} className="size-4 accent-indigo-600" /> Allow one download grant</label>}
        <button disabled={busy} className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 hover:shadow-md disabled:opacity-60">{busy ? "Creating…" : "Create secure link"}</button>
      </form>
      {newUrl && <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3"><div className="mb-2 flex items-center gap-2 text-xs font-bold text-emerald-800"><ShieldCheck size={15} /> New link · copy it now</div><div className="flex gap-2"><input readOnly value={newUrl} className="min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-2.5 text-xs text-slate-600" /><button type="button" onClick={() => void copy(newUrl)} aria-label="Copy share link" className="rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white"><Copy size={14} /></button></div></div>}
      <div className="mt-6"><div className="flex items-center justify-between gap-3"><h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Existing links</h3>{shares.length > 0 && <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">{shares.length}</span>}</div>{shares.length === 0 ? <p className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-4 text-sm text-slate-500">No links created for this {isFolder ? "folder" : "file"} yet.</p> : <><p className="mt-2 text-[11px] leading-4 text-slate-400">For security, the full link is shown once when created. Create another link if you need a fresh copy.</p><div className="mt-3 grid gap-2">{shares.map((share) => <div key={share.id} className="share-link-row flex items-center justify-between gap-3 py-3"><div className="min-w-0"><div className="text-xs font-semibold text-slate-700">{share.passwordProtected ? "Password protected" : "Anyone with link"}{share.maxDownloads === 1 ? " · one grant" : ""}</div><div className="mt-1 text-[11px] text-slate-400">{share.isActive ? `Created ${new Date(share.createdAt).toLocaleDateString()}` : "Revoked"}{share.expiresAt ? ` · expires ${new Date(share.expiresAt).toLocaleDateString()}` : ""}</div></div>{share.isActive && <button onClick={() => void disable(share.id)} className="shrink-0 rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 transition hover:bg-rose-50">Revoke</button>}</div>)}</div></>}</div>
      </div>
    </div>
  </div>;
}
