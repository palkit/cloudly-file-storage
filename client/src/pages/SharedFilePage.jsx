import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { AlertCircle, Archive, ArrowDownToLine, Cloud, File, Folder, LockKeyhole, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import FileThumbnail from "../features/files/FileThumbnail.jsx";
import FilePreviewDialog from "../features/files/FilePreviewDialog.jsx";
import { fetchSharedInfo, getApiError, getSharedFolderContents, getSharedFolderDownloadManifest, reportSharedDownload, requestSharedDownload, requestSharedPreview } from "../features/files/fileService.js";
import { r2Client } from "../features/uploads/uploadService.js";
import { buildZipArchive, saveArchive } from "../features/files/archiveDownload.js";
import ThemeToggle from "../components/ThemeToggle.jsx";

const readableSize = (size) => size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;

export default function SharedFilePage() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [contents, setContents] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [busyFolder, setBusyFolder] = useState(false);
  const [busyArchive, setBusyArchive] = useState(false);
  useEffect(() => { fetchSharedInfo(token).then(setInfo).catch((err) => setError(getApiError(err, "This share link is unavailable or has expired."))).finally(() => setLoading(false)); }, [token]);
  useEffect(() => {
    if (info?.resourceType !== "folder" || info.passwordRequired) return;
    getSharedFolderContents(token, null, "").then(setContents).catch((err) => setError(getApiError(err, "This folder is unavailable.")));
  }, [info, token]);

  async function loadFolder(folderId) {
    setBusyFolder(true); setError("");
    try { setContents(await getSharedFolderContents(token, folderId, password)); }
    catch (err) { setError(getApiError(err, "This folder is unavailable or the password is incorrect.")); }
    finally { setBusyFolder(false); }
  }

  async function download(file) {
    setDownloading(true); setError("");
    try {
      const grant = await requestSharedDownload(token, password || undefined, info?.resourceType === "folder" ? file.id : undefined);
      const response = await r2Client.get(grant.downloadUrl, { responseType: "blob" });
      if (response.data.size !== grant.size) throw new Error("The downloaded file size did not match the original.");
      const url = URL.createObjectURL(response.data); const anchor = document.createElement("a"); anchor.href = url; anchor.download = grant.fileName; document.body.append(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      await reportSharedDownload(token, grant.grantId);
      toast.success("Download complete.");
    } catch (err) { setError(getApiError(err, "The download could not be completed.")); }
    finally { setDownloading(false); }
  }

  async function downloadFolderArchive() {
    if (!contents?.folder?.id) return;
    setBusyArchive(true); setError("");
    try {
      const manifest = await getSharedFolderDownloadManifest(token, contents.folder.id, password || undefined);
      if (!manifest.files.length) throw new Error("This folder does not contain any files to download.");
      const archive = await buildZipArchive(manifest.files, {
        requestDownload: (fileId) => requestSharedDownload(token, password || undefined, fileId),
        reportDownload: (_fileId, grantId) => reportSharedDownload(token, grantId),
      });
      const safeName = manifest.folderName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "cloudly-folder";
      saveArchive(archive, `${safeName}.zip`);
      toast.success("Folder ZIP is ready.");
    } catch (err) { setError(getApiError(err, "Folder ZIP could not be prepared.")); }
    finally { setBusyArchive(false); }
  }

  const resolvePreview = useCallback((file) => requestSharedPreview(token, password || undefined, info?.resourceType === "folder" ? file.id : undefined), [token, password, info?.resourceType]);
  function openPreview(file) { setPreviewFile({ ...file, originalName: file.originalName ?? file.name }); }

  if (loading) return <main className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,_#eef2ff_0,_#f7f8fc_36rem)] text-sm text-slate-500">Checking share link…</main>;
  if (!info) return <main className="grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,_#eef2ff_0,_#f7f8fc_36rem)] px-4"><section className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg shadow-slate-900/5"><div className="mx-auto grid size-12 place-items-center rounded-2xl bg-rose-50 text-rose-600"><AlertCircle size={20} /></div><h1 className="mt-4 text-xl font-bold text-slate-950">Link unavailable</h1><p className="mt-2 text-sm leading-6 text-slate-500">{error || "This share link is unavailable or has expired."}</p></section></main>;

  const isFolder = info.resourceType === "folder";
  const title = isFolder ? info.folder.name : info.file.name;
  const sharedFile = !isFolder ? { ...info.file, originalName: info.file.originalName ?? info.file.name } : null;
  return <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#eef2ff_0,_#f7f8fc_36rem)] px-4 py-6 sm:px-8 sm:py-8"><div className="mx-auto max-w-5xl"><header className="mb-6 grid grid-cols-[1fr_auto_1fr] items-center"><span /><a href="/" className="flex items-center justify-center gap-2.5 font-semibold tracking-tight text-slate-900"><span className="grid size-9 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200"><Cloud size={20} /></span><span className="text-lg">cloudly</span></a><span className="justify-self-end"><ThemeToggle compact /></span></header>
    <section className={`shared-resource-card ${isFolder ? "p-5 sm:p-8" : "shared-file-card"}`}>
      {!isFolder && <div className="shared-resource-media p-3 sm:p-7">{info.passwordRequired ? <div className="text-center"><span className="mx-auto grid size-20 place-items-center rounded-3xl border border-white/60 bg-white/55 text-indigo-600 shadow-lg"><LockKeyhole size={30} /></span><p className="mt-4 text-xs font-semibold text-slate-500">Protected preview</p></div> : <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/70 shadow-2xl"><FileThumbnail file={sharedFile} resolvePreview={resolvePreview} onOpen={() => openPreview(sharedFile)} /></div>}</div>}
      <div className={`shared-resource-details ${isFolder ? "" : "flex flex-col justify-center"}`}>
        <div className={`flex ${isFolder ? "flex-col" : "flex-col items-start"} ${isFolder ? "" : "text-left"}`}><div className="grid size-11 place-items-center rounded-2xl bg-indigo-50 text-indigo-600">{isFolder ? <Folder size={21} /> : info.passwordRequired ? <LockKeyhole size={20} /> : <ShieldCheck size={20} />}</div><p className="mt-5 text-[11px] font-bold uppercase tracking-[0.14em] text-indigo-600">Cloudly secure share</p><h1 className="mt-2 w-full break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{title}</h1>{!isFolder && <p className="mt-2 text-sm text-slate-500">{readableSize(info.file.size)} <span className="mx-1 text-slate-300">·</span> {info.file.mimeType}</p>}<div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700"><ShieldCheck size={14} /> Shared securely with Cloudly</div></div>
        {info.passwordRequired && isFolder && !contents && <form onSubmit={(event) => { event.preventDefault(); void loadFolder(null); }} className="mt-7 flex max-w-md flex-col gap-2 sm:flex-row"><input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-indigo-400" placeholder="Enter link password" /><button disabled={busyFolder} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{busyFolder ? "Opening…" : "Open folder"}</button></form>}
        {info.passwordRequired && !isFolder && <label className="mt-7 block max-w-sm text-left text-xs font-semibold text-slate-600">Link password<input type="password" value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} autoComplete="current-password" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-normal outline-none focus:border-indigo-400" placeholder="Enter link password" /></label>}
        {!isFolder && <div className="mt-6 flex flex-wrap gap-2"><button onClick={() => openPreview(sharedFile)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50">Preview</button><button disabled={downloading} onClick={() => void download(sharedFile)} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"><ArrowDownToLine size={15} />{downloading ? "Preparing…" : "Download file"}</button></div>}
      </div>
      {isFolder && contents && <div className="mt-8 border-t border-slate-100 pt-5"><div className="flex flex-wrap items-center justify-between gap-3"><nav aria-label="Shared folder breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-slate-400">{contents.breadcrumbs.map((crumb, index) => <span key={crumb.id} className="inline-flex items-center gap-2"><button onClick={() => void loadFolder(crumb.id)} className={`font-semibold hover:text-indigo-700 ${index === contents.breadcrumbs.length - 1 ? "text-slate-700" : ""}`}>{crumb.name}</button>{index < contents.breadcrumbs.length - 1 && <span>/</span>}</span>)}</nav><button disabled={busyArchive || busyFolder} onClick={() => void downloadFolderArchive()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"><Archive size={15} />{busyArchive ? "Preparing ZIP…" : "Download folder ZIP"}</button></div>
        {busyFolder ? <div className="py-12 text-center text-sm text-slate-500">Loading shared folder…</div> : !contents.folders.length && !contents.files.length ? <div className="py-12 text-center"><Folder className="mx-auto text-slate-300" size={25} /><p className="mt-3 text-sm text-slate-500">This folder is empty.</p></div> : <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{contents.folders.map((folder) => <button key={folder.id} onClick={() => void loadFolder(folder.id)} className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left transition hover:border-indigo-200 hover:bg-indigo-50/50"><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600 transition group-hover:scale-105"><Folder size={20} /></span><span className="min-w-0 truncate text-sm font-bold text-slate-800">{folder.name}</span></button>)}{contents.files.map((file) => <article key={file.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-indigo-200 hover:shadow-md"><FileThumbnail file={file} resolvePreview={resolvePreview} onOpen={() => openPreview(file)} /><div className="p-3.5"><button onClick={() => openPreview(file)} className="block w-full truncate text-left text-xs font-bold text-slate-800">{file.originalName}</button><p className="mt-1 text-[10px] text-slate-400">{readableSize(file.size)} · {file.mimeType}</p><div className="mt-3 flex gap-2"><button onClick={() => openPreview(file)} className="flex-1 rounded-lg border border-slate-200 py-2 text-[11px] font-bold text-slate-600 transition hover:bg-slate-50">Preview</button><button disabled={downloading} onClick={() => void download(file)} aria-label={`Download ${file.originalName}`} className="rounded-lg bg-indigo-600 px-2.5 text-white"><ArrowDownToLine size={14} /></button></div></div></article>)}</div>}</div>}
      {error && <p className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-xs text-rose-700">{error}</p>}
    </section><p className="mt-5 text-center text-xs text-slate-400">Cloudly private file sharing</p></div>
    {previewFile && <FilePreviewDialog file={previewFile} files={(contents?.files ?? [info.file]).map((file) => ({ ...file, originalName: file.originalName ?? file.name }))} resolvePreview={resolvePreview} onNavigate={openPreview} onClose={() => setPreviewFile(null)} onDownload={() => void download(previewFile)} />}
  </main>;
}
