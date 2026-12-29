import { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { AlertCircle, Check, ChevronDown, CirclePause, FileUp, RotateCcw, X } from "lucide-react";
import toast from "react-hot-toast";
import { cancelQueuedUpload, enqueueFiles, pauseUpload, resumeUpload, retryUpload } from "./uploadManager.js";
import { cancelUpload } from "./uploadService.js";
import { uploadPatched, uploadRemoved } from "./uploadSlice.js";
import { getApiError } from "../files/fileService.js";

const formatBytes = (bytes = 0) => bytes < 1024 * 1024 ? `${Math.max(bytes / 1024, bytes ? 1 : 0).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

export default function UploadQueue() {
  const dispatch = useDispatch();
  const { items, config } = useSelector((state) => state.uploads);
  const inputRef = useRef(null);
  const [open, setOpen] = useState(true);
  const [dragging, setDragging] = useState(false);
  const active = items.filter((item) => !["completed", "cancelled"].includes(item.status));
  const completed = items.filter((item) => item.status === "completed").length;
  const completedIds = useMemo(() => items.filter((item) => item.status === "completed").map((item) => item.id), [items]);

  useEffect(() => { if (active.length) setOpen(true); }, [active.length]);
  useEffect(() => {
    if (!completedIds.length) return undefined;
    const timer = window.setTimeout(() => completedIds.forEach((id) => dispatch(uploadRemoved(id))), 10_000);
    return () => window.clearTimeout(timer);
  }, [completedIds, dispatch]);

  function selectFiles(files) {
    const list = [...(files ?? [])];
    if (list.length) void enqueueFiles(list, dispatch, config);
    if (inputRef.current) inputRef.current.value = "";
  }
  function reselect(item) {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.onchange = () => {
      const file = picker.files?.[0];
      if (!file) return;
      if (file.name !== item.name || file.size !== item.size) { toast.error("Choose the original file with the same name and size."); return; }
      void resumeUpload(item.id, file, dispatch, config, item.sessionId, item.chunkSize, item.folderId, item.destinationName);
      dispatch(uploadPatched({ id: item.id, patch: { status: "uploading", error: null } }));
    };
    picker.click();
  }
  async function cancelRestored(item) {
    try {
      await cancelUpload(item.sessionId);
      dispatch(uploadPatched({ id: item.id, patch: { status: "cancelled", activeParts: [] } }));
    } catch (error) { dispatch(uploadPatched({ id: item.id, patch: { status: "failed", error: getApiError(error, "Could not cancel this upload.") } })); }
  }

  return <section className="upload-queue-dock z-30" onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); selectFiles(event.dataTransfer.files); }}>
    <input ref={inputRef} type="file" multiple className="hidden" onChange={(event) => selectFiles(event.target.files)} />
    {dragging && <div className="absolute inset-0 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-indigo-500 bg-indigo-50/95 text-sm font-semibold text-indigo-700">Drop files to upload</div>}
    {(active.length > 0 || completed > 0) && <div className="mb-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
      <div className="flex items-center justify-between gap-2 px-4 py-3"><button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center justify-between text-left"><span className="truncate text-sm font-bold text-slate-800">Uploads <span className="ml-1 text-xs font-medium text-slate-400">{active.length ? `${active.length} active` : `${completed} complete`}</span></span><ChevronDown className={`ml-3 shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} size={17} /></button>{completed > 0 && <button onClick={() => completedIds.forEach((id) => dispatch(uploadRemoved(id)))} className="shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold text-slate-400 hover:bg-slate-50 hover:text-slate-700">Clear done</button>}</div>
      {open && <div className="max-h-72 space-y-3 overflow-y-auto border-t border-slate-100 p-3">
        {items.filter((item) => !["cancelled"].includes(item.status)).map((item) => <div key={item.id} className="rounded-xl bg-slate-50 p-3">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-xs font-semibold text-slate-800">{item.name}</div><div className="mt-0.5 text-[11px] text-slate-500">{formatBytes(item.uploadedBytes)} of {formatBytes(item.size)} · {item.status.replaceAll("-", " ")}</div><div className="mt-0.5 truncate text-[10px] text-slate-400">Destination: {item.destinationName ?? (item.folderId ? "Saved folder" : "My Drive")}</div></div><div className="flex shrink-0 items-center gap-1">
            {item.status === "uploading" && <button aria-label="Pause upload" onClick={() => pauseUpload(item.id)} className="rounded p-1.5 text-slate-500 hover:bg-white"><CirclePause size={15} /></button>}
            {item.status === "paused" && <button aria-label="Resume upload" onClick={() => retryUpload(item.id)} className="rounded p-1.5 text-indigo-600 hover:bg-white"><RotateCcw size={15} /></button>}
            {item.status === "failed" && item.canRetry !== false && <button aria-label="Retry upload" onClick={() => retryUpload(item.id)} className="rounded p-1.5 text-indigo-600 hover:bg-white"><RotateCcw size={15} /></button>}
            {item.status === "needs-file" && <button onClick={() => reselect(item)} className="rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-indigo-700">Choose file</button>}
            {item.status === "needs-file" && <button aria-label="Cancel upload" onClick={() => void cancelRestored(item)} className="rounded p-1.5 text-slate-400 hover:bg-white hover:text-rose-600"><X size={15} /></button>}
            {item.status !== "completed" && item.status !== "needs-file" && item.status !== "completing" && item.sessionId && <button aria-label="Cancel upload" onClick={() => void cancelQueuedUpload(item.id, dispatch)} className="rounded p-1.5 text-slate-400 hover:bg-white hover:text-rose-600"><X size={15} /></button>}
            {item.status === "completed" && <Check size={15} className="text-emerald-600" />}
          </div></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full rounded-full transition-all ${item.status === "failed" ? "bg-rose-500" : "bg-indigo-500"}`} style={{ width: `${item.progress ?? 0}%` }} /></div>
          {item.error && <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-rose-700"><AlertCircle size={13} className="mt-0.5 shrink-0" />{item.error}</p>}
          {item.status === "needs-file" && <p className="mt-2 text-[11px] leading-4 text-slate-500">For safety, reselect the original local file after refreshing; Cloudly verifies its name and size before resuming.</p>}
        </div>)}
      </div>}
    </div>}
    <button aria-label="Upload files" title="Upload files" onClick={() => inputRef.current?.click()} className="ml-auto grid size-11 place-items-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-700 sm:flex sm:size-auto sm:items-center sm:gap-2 sm:rounded-xl sm:px-4 sm:py-3 sm:text-sm sm:font-bold"><FileUp size={17} /><span className="hidden sm:inline">Upload files</span></button>
  </section>;
}
