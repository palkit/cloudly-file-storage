import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, FileText, RotateCcw, Star, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { deleteFile, getApiError, getDuplicateGroups, getStarredFiles, getTrashedFiles, permanentlyDeleteFile, restoreFile, setFileStarred } from "../features/files/fileService.js";

const bytes = (value) => value === 0 ? "0 B" : value >= 1024 ** 3 ? `${(value / 1024 ** 3).toFixed(1)} GB` : value >= 1024 ** 2 ? `${(value / 1024 ** 2).toFixed(1)} MB` : value >= 1024 ? `${Math.round(value / 1024)} KB` : `${value} B`;
const config = {
  starred: { title: "Starred", description: "Your favorite files, collected in one place.", icon: Star, empty: "No starred files yet." },
  trash: { title: "Trash", description: "Files here stay in your storage until you permanently delete them.", icon: Trash2, empty: "Trash is empty." },
  duplicates: { title: "Possible duplicates", description: "Cloudly groups files with the same name, size, and type. Compare before moving any copy to Trash; contents are not checksum-compared.", icon: Copy, empty: "No possible duplicates found." },
};

export default function FileCollectionsPage({ view }) {
  const navigate = useNavigate();
  const settings = config[view];
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (view === "starred") setItems(await getStarredFiles());
      else if (view === "trash") setItems(await getTrashedFiles());
      else {
        const groups = await getDuplicateGroups();
        setItems(Array.isArray(groups) ? groups.map((group, index) => ({
          ...group,
          id: group.id ?? `${group.name ?? "duplicate"}-${group.size ?? 0}-${group.mimeType ?? "unknown"}-${index}`,
          files: Array.isArray(group.files) ? group.files : [],
        })) : []);
      }
      setError("");
    } catch (err) { setError(getApiError(err, `${settings.title} could not be loaded.`)); }
    finally { setLoading(false); }
  }, [settings.title, view]);

  useEffect(() => { void load(); }, [load]);

  async function unstar(file) {
    try { await setFileStarred(file.id, false); setItems((current) => current.filter((item) => item.id !== file.id)); toast.success("Removed from Starred."); }
    catch (err) { toast.error(getApiError(err, "File could not be unstarred.")); }
  }
  async function moveToTrash(file) {
    if (!window.confirm(`Move “${file.originalName}” to Trash? You can restore it later.`)) return;
    try { await deleteFile(file.id); toast.success("Moved to Trash."); await load(); window.dispatchEvent(new CustomEvent("cloudly:files-changed")); }
    catch (err) { toast.error(getApiError(err, "File could not be moved to Trash.")); }
  }
  async function restore(file) {
    try { await restoreFile(file.id); toast.success("File restored to My Drive."); await load(); window.dispatchEvent(new CustomEvent("cloudly:files-changed")); }
    catch (err) { toast.error(getApiError(err, "File could not be restored.")); }
  }
  async function permanentlyRemove(file) {
    if (!window.confirm(`Permanently delete “${file.originalName}”? This removes its R2 object and frees storage. This cannot be undone.`)) return;
    try { await permanentlyDeleteFile(file.id); toast.success("File permanently deleted."); await load(); window.dispatchEvent(new CustomEvent("cloudly:files-changed")); }
    catch (err) { toast.error(getApiError(err, "File could not be permanently deleted.")); }
  }

  const fileRow = (file, actions, fallbackKey) => <article key={file.id ?? fallbackKey ?? `${file.originalName}-${file.size}-${file.uploadDate}`} className="shared-links-card flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"><div className="flex min-w-0 items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><FileText size={18} /></span><div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{file.originalName}</p><p className="mt-1 text-xs text-slate-500">{bytes(file.size)} · {file.mimeType} · {file.uploadDate ? new Date(file.uploadDate).toLocaleDateString() : "Date unavailable"}</p></div></div><div className="flex shrink-0 gap-2">{actions}</div></article>;
  const buttonClass = "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50";

  return <div className="mx-auto max-w-5xl pb-24"><header><p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">My library</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{settings.title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{settings.description}</p></header>
    {error && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error} <button onClick={() => void load()} className="font-bold underline">Retry</button></div>}
    {loading ? <div className="mt-5 h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" /> : view === "duplicates" ? <section className="mt-5 space-y-4" aria-label="Possible duplicate groups">{items.length ? items.map((group) => <div key={group.id} className="shared-links-card space-y-2 p-4"><div className="mb-3 min-w-0"><h2 className="truncate text-sm font-bold text-slate-900">{group.name}</h2><p className="mt-1 text-xs text-slate-500">{group.files.length} possible copies · {bytes(group.size)} · {group.mimeType}</p></div>{group.files.map((file, index) => fileRow(file, <><span className="self-center text-[10px] text-slate-400">{index === 0 ? "Oldest copy" : "Possible extra copy"}</span>{index > 0 && <button className={buttonClass} onClick={() => void moveToTrash(file)}><Trash2 size={13} /> Move to Trash</button>}</>, `${group.id}-${index}`))}</div>) : <div className="shared-links-card mt-5 px-6 py-14 text-center text-sm text-slate-500">{settings.empty}</div>}</section>
      : <section className="mt-5 space-y-3" aria-label={settings.title}>{items.length ? items.map((file, index) => fileRow(file, view === "starred" ? <><button className={buttonClass} onClick={() => navigate("/files")}><FileText size={13} /> My Drive</button><button className={buttonClass} onClick={() => void unstar(file)}><Star size={13} /> Unstar</button></> : <><button className={buttonClass} onClick={() => void restore(file)}><RotateCcw size={13} /> Restore</button><button className={buttonClass} onClick={() => void permanentlyRemove(file)}><Trash2 size={13} /> Delete forever</button></>, `${view}-${index}`)) : <div className="shared-links-card px-6 py-14 text-center text-sm text-slate-500">{settings.empty}</div>}</section>}
  </div>;
}
