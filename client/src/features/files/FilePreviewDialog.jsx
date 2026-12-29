import { useEffect, useState } from "react";
import { ArrowDownToLine, ChevronLeft, ChevronRight, File, Minus, Plus, X } from "lucide-react";
import { r2Client } from "../uploads/uploadService.js";
import { requestFilePreview } from "./fileService.js";
import { previewKind } from "./filePresentation.js";

export default function FilePreviewDialog({ file, onClose, onDownload, files = [], onNavigate, resolvePreview }) {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(100);
  const [busy, setBusy] = useState(true);
  const mime = file.mimeType ?? "";
  const kind = previewKind(mime);
  const textPreview = kind === "text";
  const unsupported = kind === "unsupported";
  const index = files.findIndex((entry) => entry.id === file.id);
  useEffect(() => {
    let active = true;
    setBusy(true); setError(""); setUrl(""); setText(""); setZoom(100);
    if (unsupported || file.size > 2 * 1024 * 1024 && textPreview) { setBusy(false); return () => { active = false; }; }
    (resolvePreview ? resolvePreview(file) : requestFilePreview(file.id))
      .then(async (result) => {
        if (!active) return;
        setUrl(result.previewUrl);
        if (textPreview) {
          const response = await r2Client.get(result.previewUrl, { responseType: "text" });
          if (active) setText(response.data);
        }
      })
      .catch((err) => { if (active) setError(err?.response?.data?.error?.message ?? err.message ?? "Preview could not be loaded."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [file.id, unsupported, textPreview, file.size, resolvePreview]);
  const canNavigate = index >= 0 && files.length > 1;
  return <div className="cloudly-modal-backdrop fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-2 backdrop-blur-sm sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label={`Preview ${file.originalName}`} className="file-preview-shell cloudly-modal-panel flex max-h-[96dvh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border sm:max-h-[94vh] sm:rounded-3xl">
      <header className="file-preview-toolbar flex flex-col gap-3 border-b px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex min-w-0 items-center gap-3"><span className="file-preview-icon grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><File size={18} /></span><div className="min-w-0"><h2 className="truncate text-sm font-bold text-slate-900 sm:text-base">{file.originalName}</h2><p className="mt-0.5 truncate text-[11px] text-slate-500">{mime || "Unknown type"}<span className="mx-1.5 text-slate-300">·</span>{(file.size / 1024 / 1024).toFixed(2)} MB</p></div></div>
        <div className="flex items-center justify-end gap-1.5">{canNavigate && <><span className="mr-1 hidden text-[11px] font-medium text-slate-400 sm:inline">{index + 1} / {files.length}</span><button aria-label="Previous file" onClick={() => onNavigate(files[index - 1])} disabled={index === 0} className="rounded-xl border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"><ChevronLeft size={16} /></button><button aria-label="Next file" onClick={() => onNavigate(files[index + 1])} disabled={index >= files.length - 1} className="rounded-xl border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 disabled:opacity-30"><ChevronRight size={16} /></button></>}<button onClick={onDownload} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm shadow-indigo-900/10 transition hover:bg-indigo-700"><ArrowDownToLine size={14} /> Download</button><button aria-label="Close preview" onClick={onClose} className="rounded-xl border border-slate-200 p-2.5 text-slate-500 transition hover:bg-slate-50"><X size={17} /></button></div>
      </header>
      <div className="file-preview-stage relative grid flex-1 place-items-center overflow-auto p-3 sm:p-6">
        {busy ? <div className="h-48 w-72 animate-pulse rounded-2xl border border-white/10 bg-white/10" /> : error ? <div className="max-w-md rounded-2xl border border-rose-200/20 bg-rose-950/30 px-5 py-4 text-center text-sm text-rose-200">{error}</div>
          : unsupported ? <div className="max-w-md text-center"><div className="mx-auto grid size-16 place-items-center rounded-2xl border border-white/10 bg-white/10 text-indigo-200 shadow-lg"><File size={25} /></div><h3 className="mt-4 text-sm font-bold text-white">Preview unavailable for this format</h3><p className="mt-1 text-xs leading-5 text-slate-300">Download the file to open it in an app that supports this format. Archive contents are not expanded in Cloudly.</p></div>
            : textPreview && file.size > 2 * 1024 * 1024 ? <p className="max-w-md text-center text-sm text-slate-600">This text file is larger than the 2 MiB in-browser preview limit. Download it to view the full file.</p>
              : kind === "image" ? <div className="flex h-full w-full items-center justify-center overflow-auto"><img src={url} alt={file.originalName} style={{ maxWidth: `${zoom}%`, maxHeight: `${zoom}vh` }} className="max-w-full rounded-lg object-contain shadow-2xl" /></div>
                : kind === "pdf" ? <iframe title={`PDF preview: ${file.originalName}`} src={`${url}#page=1&zoom=${zoom}&toolbar=1&navpanes=1`} className="h-[76vh] w-full rounded-xl border-0 bg-white shadow-2xl" />
                  : kind === "video" ? <video src={url} controls preload="metadata" className="max-h-[78vh] max-w-full rounded-xl shadow-2xl" />
                    : kind === "audio" ? <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-white/10 p-6 shadow-xl"><div className="mb-4 flex items-center gap-3 text-sm font-semibold text-white"><span className="grid size-10 place-items-center rounded-xl bg-indigo-500/20 text-indigo-200"><File size={18} /></span>Audio preview</div><audio src={url} controls preload="metadata" className="w-full" /></div>
                      : <pre className="file-preview-text max-h-[75vh] w-full max-w-4xl overflow-auto whitespace-pre-wrap break-words rounded-2xl p-5 text-xs leading-5">{text}</pre>}
      </div>
      {kind === "image" || kind === "pdf" ? <footer className="file-preview-toolbar flex items-center justify-center gap-2 border-t px-4 py-2"><button aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(40, value - 20))} className="rounded-xl border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50"><Minus size={14} /></button><span className="min-w-12 text-center text-xs font-semibold text-slate-500">{zoom}%</span><button aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(200, value + 20))} className="rounded-xl border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50"><Plus size={14} /></button></footer> : null}
    </section>
  </div>;
}
