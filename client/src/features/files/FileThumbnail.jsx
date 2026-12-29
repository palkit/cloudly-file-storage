import { useEffect, useState } from "react";
import { Archive, File, FileAudio, FileImage, FileText, FileVideo } from "lucide-react";
import { requestFilePreview } from "./fileService.js";
import { isArchive, previewKind } from "./filePresentation.js";

function iconFor(mime = "") {
  if (mime.startsWith("image/")) return FileImage;
  if (mime.startsWith("video/")) return FileVideo;
  if (mime.startsWith("audio/")) return FileAudio;
  if (isArchive(mime)) return Archive;
  if (mime === "application/pdf" || mime.startsWith("text/")) return FileText;
  return File;
}

export default function FileThumbnail({ file, onOpen, resolvePreview, selecting = false }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState("");
  const mime = file.mimeType ?? "";
  const kind = previewKind(mime);
  const visual = kind === "image" || kind === "pdf" || kind === "video";
  useEffect(() => {
    let active = true;
    if (!visual || !file.id) return () => { active = false; };
    (resolvePreview ? resolvePreview(file) : requestFilePreview(file.id))
      .then((result) => { if (active) setUrl(result.previewUrl); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [file.id, visual, resolvePreview]);
  const Icon = isArchive(mime, file.originalName) ? Archive : iconFor(mime);
  return <button type="button" onClick={onOpen} className="group relative grid aspect-[4/3] w-full place-items-center overflow-hidden bg-slate-100 text-indigo-600" aria-label={`${selecting ? "Select" : "Preview"} ${file.originalName}`}>
    {kind === "image" && url && !failed
      ? <img src={url} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" onError={() => setFailed(true)} />
      : kind === "pdf" && url && !failed
        ? <iframe title={`First page of ${file.originalName}`} src={`${url}#page=1&zoom=65&toolbar=0&navpanes=0`} loading="lazy" tabIndex={-1} className="pointer-events-none h-full w-full scale-100 border-0" />
        : <div className="grid size-12 place-items-center rounded-2xl bg-white shadow-sm"><Icon size={23} /></div>}
    {kind === "video" && url && !failed && <video src={url} preload="metadata" muted className="hidden" onLoadedMetadata={(event) => { const seconds = Math.floor(event.currentTarget.duration); if (Number.isFinite(seconds)) setDuration(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`); }} />}
    {kind === "pdf" && <span className="absolute bottom-2 left-2 rounded-md bg-white/90 px-2 py-1 text-[10px] font-bold text-slate-600">PDF · first page</span>}
    {kind === "video" && <span className="absolute bottom-2 left-2 rounded-md bg-white/90 px-2 py-1 text-[10px] font-bold text-slate-600">Video{duration ? ` · ${duration}` : ""}</span>}
    {isArchive(mime, file.originalName) && <span className="absolute bottom-2 left-2 rounded-md bg-white/90 px-2 py-1 text-[10px] font-bold text-slate-600">Archive</span>}
  </button>;
}
