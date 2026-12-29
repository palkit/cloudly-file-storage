import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import { Archive, ArrowDownToLine, ArrowLeft, ArrowUpDown, ChevronRight, File, FileAudio, FileImage, FileText, FileVideo, Folder, FolderInput, FolderPlus, Grid2X2, List, LoaderCircle, Search, Share2, Star, Trash2, UploadCloud, X } from "lucide-react";
import toast from "react-hot-toast";
import ShareDialog from "../features/sharing/ShareDialog.jsx";
import FileThumbnail from "../features/files/FileThumbnail.jsx";
import FilePreviewDialog from "../features/files/FilePreviewDialog.jsx";
import FolderDialog from "../features/files/FolderDialog.jsx";
import SelectField from "../components/SelectField.jsx";
import DropdownField from "../components/DropdownField.jsx";
import ActionMenu from "../components/ActionMenu.jsx";
import { useConfirmDialog } from "../components/ConfirmDialog.jsx";
import { createFolder, getApiError, getDuplicateCandidates, getFiles, getFolder, getFolderDownloadManifest, getFolders, moveFile, moveFolder, queueDeletion, renameFolder, reportFileDownload, requestFileDownload, searchDrive, setFileStarred } from "../features/files/fileService.js";
import { r2Client } from "../features/uploads/uploadService.js";
import { enqueueFiles } from "../features/uploads/uploadManager.js";
import { buildFolderPath, fileMatchesType } from "../features/files/filePresentation.js";
import { buildZipArchive, saveArchive } from "../features/files/archiveDownload.js";

const bytes = (value) => value >= 1024 ** 3 ? `${(value / 1024 ** 3).toFixed(1)} GB` : value >= 1024 ** 2 ? `${(value / 1024 ** 2).toFixed(1)} MB` : `${(value / 1024).toFixed(0)} KB`;
function iconFor(mime = "") { if (mime.startsWith("image/")) return FileImage; if (mime.startsWith("video/")) return FileVideo; if (mime.startsWith("audio/")) return FileAudio; if (mime.includes("pdf") || mime.startsWith("text/")) return FileText; return File; }

export default function FilesPage() {
  const { confirm, confirmation } = useConfirmDialog();
  const dispatch = useDispatch();
  const uploadConfig = useSelector((state) => state.uploads.config);
  const picker = useRef(null);
  const libraryScroll = useRef(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const currentFolderId = searchParams.get("folder") || null;
  const [dragging, setDragging] = useState(false);
  const [listing, setListing] = useState({ folders: [], files: [], total: 0 });
  const [allFolders, setAllFolders] = useState([]);
  const [breadcrumbs, setBreadcrumbs] = useState([{ id: null, name: "My Drive" }]);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [sortBy, setSortBy] = useState("date");
  const [sortOrder, setSortOrder] = useState("desc");
  const [layout, setLayout] = useState("grid");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [previewFile, setPreviewFile] = useState(null);
  const [folderDialog, setFolderDialog] = useState(null);
  const [moveDialog, setMoveDialog] = useState(null);
  const [error, setError] = useState("");
  const [selectedItems, setSelectedItems] = useState({});
  const [selectionMode, setSelectionMode] = useState(false);
  const selectionAnchor = useRef(null);
  const checkboxShift = useRef(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [archiveState, setArchiveState] = useState(null);
  const [destinationId, setDestinationId] = useState(currentFolderId);
  const [destinationName, setDestinationName] = useState("My Drive");

  const folderMap = useMemo(() => new Map(allFolders.map((folder) => [folder.id, folder])), [allFolders]);
  const folderOptions = useMemo(() => [...allFolders].sort((a, b) => buildFolderPath(a, folderMap).localeCompare(buildFolderPath(b, folderMap))), [allFolders, folderMap]);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const foldersPromise = getFolders({ all: true });
      if (search.trim()) {
        const [globalResult, folders] = await Promise.all([searchDrive(search.trim()), foldersPromise]);
        setAllFolders(folders);
        setListing({ folders: globalResult.folders, files: globalResult.files.filter((file) => fileMatchesType(file, type)), total: globalResult.files.length + globalResult.folders.length });
        setBreadcrumbs([{ id: null, name: "My Drive" }]);
      } else {
        const [fileResult, folders, folder] = await Promise.all([
          getFiles({ page, pageSize: 60, search: "", type, sortBy, sortOrder, folderId: currentFolderId ?? "root" }),
          foldersPromise,
          currentFolderId ? getFolder(currentFolderId) : Promise.resolve(null),
        ]);
        setAllFolders(folders);
        const childFolders = await getFolders({ parentId: currentFolderId ?? "root" });
        setListing({ folders: childFolders, files: fileResult.files, total: fileResult.pagination.total + childFolders.length, pagination: fileResult.pagination });
        setBreadcrumbs(folder ? [{ id: null, name: "My Drive" }, ...folder.breadcrumbs] : [{ id: null, name: "My Drive" }]);
      }
      setError("");
    } catch (err) { setError(getApiError(err, "Drive contents could not be loaded.")); }
    finally { setBusy(false); }
  }, [currentFolderId, page, search, sortBy, sortOrder, type]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (libraryScroll.current) libraryScroll.current.scrollTop = 0; }, [currentFolderId, page, search, type, sortBy, sortOrder]);
  useEffect(() => { setSelectedItems({}); setSelectionMode(false); }, [currentFolderId]);
  useEffect(() => { selectionAnchor.current = null; }, [currentFolderId, page, search, type, sortBy, sortOrder]);
  useEffect(() => { const listener = () => void load(); window.addEventListener("cloudly:files-changed", listener); return () => window.removeEventListener("cloudly:files-changed", listener); }, [load]);
  useEffect(() => {
    setDestinationId(currentFolderId);
    setDestinationName(currentFolderId ? folderMap.get(currentFolderId)?.name ?? "Current folder" : "My Drive");
  }, [currentFolderId]);
  useEffect(() => {
    if (currentFolderId && destinationId === currentFolderId && folderMap.has(currentFolderId)) {
      const name = folderMap.get(currentFolderId).name;
      if (destinationName !== name) setDestinationName(name);
    }
  }, [currentFolderId, destinationId, destinationName, folderMap]);

  function navigateTo(folderId) {
    setPage(1);
    setSearch("");
    setSearchParams(folderId ? { folder: folderId } : {});
  }

  async function download(file) {
    try {
      const grant = await requestFileDownload(file.id);
      const response = await r2Client.get(grant.downloadUrl, { responseType: "blob" });
      if (response.data.size !== file.size) throw new Error("The downloaded file size did not match the original.");
      const url = URL.createObjectURL(response.data); const anchor = document.createElement("a"); anchor.href = url; anchor.download = file.originalName; document.body.append(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      await reportFileDownload(file.id, grant.grantId);
      toast.success("Download complete.");
    } catch (err) { toast.error(getApiError(err, "Download failed. Check your connection and try again.")); }
  }

  async function downloadZip(files, archiveName) {
    if (!files.length) { toast.error("There are no files to download."); return false; }
    setArchiveState({ completedFiles: 0, totalFiles: files.length, fileName: "Starting…" });
    try {
      const archive = await buildZipArchive(files, {
        requestDownload: requestFileDownload,
        reportDownload: reportFileDownload,
        onProgress: (progress) => setArchiveState(progress),
      });
      saveArchive(archive, archiveName);
      toast.success(`${files.length} ${files.length === 1 ? "file" : "files"} added to ZIP.`);
      return true;
    } catch (err) { toast.error(getApiError(err, "The ZIP download could not be prepared.")); return false; }
    finally { setArchiveState(null); }
  }


  function selectItem(kind, item, checked, shiftKey = false) {
    const key = `${kind}:${item.id}`;
    const index = visibleItems.findIndex((entry) => `${entry.kind}:${entry.item.id}` === key);
    const anchor = visibleItems.findIndex((entry) => `${entry.kind}:${entry.item.id}` === selectionAnchor.current);
    const range = shiftKey && index >= 0 && anchor >= 0
      ? visibleItems.slice(Math.min(index, anchor), Math.max(index, anchor) + 1)
      : [{ kind, item }];
    if (!shiftKey || anchor < 0) selectionAnchor.current = key;
    setSelectedItems((current) => {
      const next = { ...current };
      for (const entry of range) {
        const entryKey = `${entry.kind}:${entry.item.id}`;
        if (checked) next[entryKey] = entry;
        else delete next[entryKey];
      }
      return next;
    });
  }

  function handleCardSelection(event, kind, item, selected) {
    if (event.target.closest("label, [data-item-actions]")) return;
    if (!selectionMode && !event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (!selectionMode) setSelectionMode(true);
    selectItem(kind, item, event.shiftKey ? true : !selected, event.shiftKey);
  }

  function preventRangeTextSelection(event) {
    if (event.shiftKey && !event.target.closest("label, [data-item-actions]")) event.preventDefault();
  }

  function handleSelectionCheckbox(kind, item, event) {
    const shiftKey = checkboxShift.current;
    checkboxShift.current = false;
    selectItem(kind, item, event.target.checked, shiftKey);
  }

  function toggleVisibleItems() {
    const visible = [...listing.folders.map((item) => ({ kind: "folder", item })), ...listing.files.map((item) => ({ kind: "file", item }))];
    const allSelected = visible.length > 0 && visible.every(({ kind, item }) => selectedItems[`${kind}:${item.id}`]);
    setSelectedItems((current) => {
      const next = { ...current };
      for (const { kind, item } of visible) {
        const key = `${kind}:${item.id}`;
        if (allSelected) delete next[key];
        else next[key] = { kind, item };
      }
      return next;
    });
  }

  async function downloadSelectedItems() {
    const selected = Object.values(selectedItems);
    setArchiveState({ completedFiles: 0, totalFiles: 0, fileName: "Collecting selected items…" });
    try {
      const files = [];
      const included = new Set();
      for (const entry of selected) {
        const items = entry.kind === "file"
          ? [{ ...entry.item, path: entry.item.originalName }]
          : (await getFolderDownloadManifest(entry.item.id)).files.map((file) => ({ ...file, path: `${entry.item.name}/${file.path}` }));
        for (const file of items) {
          if (!included.has(file.id)) { included.add(file.id); files.push(file); }
        }
      }
      const completed = await downloadZip(files, "cloudly-selected-items.zip");
      if (completed) { setSelectedItems({}); setSelectionMode(false); }
    } catch (err) { toast.error(getApiError(err, "Selected items could not be collected.")); }
    finally { setArchiveState(null); }
  }

  function folderIsInside(folderId, ancestorId) {
    const visited = new Set();
    let id = folderId;
    while (id && !visited.has(id)) {
      if (id === ancestorId) return true;
      visited.add(id);
      id = folderMap.get(id)?.parentId;
    }
    return false;
  }

  async function runBulkAction(action, destination = null) {
    const entries = Object.entries(selectedItems);
    if (!entries.length || bulkBusy) return;
    if (action === "delete" && !await confirm({
      title: "Delete selected items?",
      description: "Files move to Trash. Empty folders are deleted permanently. Non-empty folders cannot be deleted.",
      name: `${entries.length} selected ${entries.length === 1 ? "item" : "items"}`,
      action: "Delete selected",
    })) return;
    setBulkBusy(true);
    if (action === "delete") {
      const ordered = [...entries].sort(([, a], [, b]) => {
        if (a.kind !== b.kind) return a.kind === "file" ? -1 : 1;
        if (a.kind === "folder") return buildFolderPath(b.item, folderMap).split("/").length - buildFolderPath(a.item, folderMap).split("/").length;
        return 0;
      });
      try {
        await queueDeletion("trash", ordered.map(([, entry]) => ({ kind: entry.kind, id: entry.item.id })));
        setSelectedItems({});
        setSelectionMode(false);
        toast.success("Deletion queued in background.");
      } catch (err) { toast.error(getApiError(err, "Deletion could not be queued.")); }
      finally { setBulkBusy(false); }
      return;
    }
    const failed = {};
    let firstError;
    let completed = 0;
    for (const [key, entry] of entries) {
      try {
        if (entry.kind === "file") await moveFile(entry.item.id, destination);
        else await moveFolder(entry.item.id, destination);
        completed += 1;
      } catch (err) { failed[key] = entry; firstError ??= err; }
    }
    setSelectedItems(failed);
    if (!Object.keys(failed).length) setSelectionMode(false);
    setMoveDialog(null);
    setBulkBusy(false);
    if (completed) toast.success(`${completed} ${completed === 1 ? "item" : "items"} moved.`);
    if (firstError) toast.error(`${Object.keys(failed).length} could not be completed. ${getApiError(firstError)}`);
    await load();
    window.dispatchEvent(new CustomEvent("cloudly:files-changed"));
  }

  async function removeFile(file) {
    if (!await confirm({ title: "Move file to Trash?", description: "You can restore this file from Trash later.", name: file.originalName, action: "Move to Trash" })) return;
    try { await queueDeletion("trash", [{ kind: "file", id: file.id }]); toast.success("Move to Trash queued."); }
    catch (err) { toast.error(getApiError(err, "File could not be queued.")); }
  }

  async function toggleStar(file) {
    try {
      await setFileStarred(file.id, !file.isStarred);
      toast.success(file.isStarred ? "Removed from Starred." : "Added to Starred.");
      await load();
    } catch (err) { toast.error(getApiError(err, "Star status could not be updated.")); }
  }

  async function removeFolder(folder) {
    if (!await confirm({ title: "Delete empty folder?", description: "Only empty folders can be deleted. This action cannot be undone.", name: folder.name, action: "Delete folder" })) return;
    try { await queueDeletion("trash", [{ kind: "folder", id: folder.id }]); toast.success("Folder deletion queued."); }
    catch (err) { toast.error(getApiError(err, "Folder could not be queued.")); }
  }

  async function saveFolder(name) {
    if (folderDialog.mode === "rename") await renameFolder(folderDialog.folder.id, name);
    else {
      const created = await createFolder(name, folderDialog.parentId);
      if (folderDialog.forUpload) { setDestinationId(created.id); setDestinationName(created.name); }
    }
    await load();
    window.dispatchEvent(new CustomEvent("cloudly:files-changed"));
  }

  async function saveMove(parentId) {
    if (moveDialog.kind === "selection") { await runBulkAction("move", parentId); return; }
    try {
      if (moveDialog.kind === "file") await moveFile(moveDialog.item.id, parentId || null);
      else await moveFolder(moveDialog.item.id, parentId || null);
      setMoveDialog(null);
      await load();
      window.dispatchEvent(new CustomEvent("cloudly:files-changed"));
    } catch (err) { toast.error(getApiError(err, "This item could not be moved.")); }
  }

  async function queueFiles(files) {
    const accepted = [];
    for (const file of Array.from(files ?? [])) {
      try {
        const candidates = await getDuplicateCandidates(file);
        if (candidates.length && !window.confirm(`A possible duplicate named “${file.name}” with the same size and type already exists. Upload another copy anyway?`)) continue;
      } catch {
        // Duplicate checks are advisory. Keep the upload available if the check endpoint is temporarily unavailable.
      }
      accepted.push(file);
    }
    if (accepted.length) void enqueueFiles(accepted, dispatch, uploadConfig, { folderId: destinationId || null, destinationName: destinationName || "My Drive" });
  }

  const displayFolders = [...listing.folders].sort((a, b) => sortOrder === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name));
  const visibleItems = [...displayFolders.map((item) => ({ kind: "folder", item })), ...listing.files.map((item) => ({ kind: "file", item }))];
  const selectedCount = Object.keys(selectedItems).length;
  const allVisibleSelected = visibleItems.length > 0 && visibleItems.every(({ kind, item }) => selectedItems[`${kind}:${item.id}`]);
  const folderCard = (folder) => {
    const selected = Boolean(selectedItems[`folder:${folder.id}`]);
    const selection = <input type="checkbox" aria-label={`Select folder ${folder.name}`} checked={selected} onClick={(event) => { checkboxShift.current = event.shiftKey; }} onChange={(event) => handleSelectionCheckbox("folder", folder, event)} className="size-4 rounded accent-indigo-600" />;
    const actions = <ActionMenu label={`Folder actions for ${folder.name}`} items={[
      { label: "Rename", onClick: () => setFolderDialog({ mode: "rename", folder }) },
      { label: "Move folder", onClick: () => setMoveDialog({ kind: "folder", item: folder }) },
      { label: "Share folder", onClick: () => setShareTarget({ resourceType: "folder", id: folder.id, name: folder.name }) },
      { label: "Delete folder", danger: true, onClick: () => void removeFolder(folder) },
    ]} />;
    if (layout === "list") return <article key={folder.id} onMouseDownCapture={preventRangeTextSelection} onClickCapture={(event) => handleCardSelection(event, "folder", folder, selected)} className={`flex min-w-0 self-start items-center gap-3 rounded-xl border px-3 py-3 transition ${selected ? "border-indigo-300 bg-indigo-50/60" : "border-transparent hover:border-slate-200 hover:bg-slate-50"}`}>{selectionMode && <label className="grid size-7 shrink-0 place-items-center">{selection}</label>}<span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><Folder size={19} /></span><button onClick={() => navigateTo(folder.id)} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-semibold text-slate-800">{folder.name}</span><span className="mt-1 block text-[11px] text-slate-400">{folder.imageCount ? `${folder.imageCount} photos` : "Folder"}</span></button>{!selectionMode && actions}</article>;
    return <article key={folder.id} onMouseDownCapture={preventRangeTextSelection} onClickCapture={(event) => handleCardSelection(event, "folder", folder, selected)} className={`group relative h-fit self-start overflow-hidden rounded-2xl border bg-white transition duration-200 hover:-translate-y-0.5 hover:shadow-lg ${selected ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-200"}`}>
      <button onClick={() => navigateTo(folder.id)} aria-label={`${selectionMode ? "Select folder" : "Open folder"} ${folder.name}`} className="relative block aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-amber-50 via-indigo-50 to-sky-50 text-left"><div className="absolute -right-7 -top-9 size-36 rounded-full border-[18px] border-white/50" /><div className="absolute -bottom-10 -left-4 size-32 rounded-full bg-white/40" /><span className="absolute left-[18%] top-[20%] h-24 w-24 rotate-[-9deg] rounded-2xl border border-white/80 bg-white/45 shadow-sm" /><span className="absolute right-[17%] top-[26%] h-24 w-24 rotate-[8deg] rounded-2xl border border-white/80 bg-white/60 shadow-sm" /><span className="absolute inset-0 grid place-items-center text-indigo-600"><span className="grid size-16 place-items-center rounded-2xl border border-white/80 bg-white/75 shadow-sm backdrop-blur-sm"><Folder size={30} strokeWidth={1.8} /></span></span><span className="absolute bottom-3 left-3 rounded-full border border-white/80 bg-white/85 px-2.5 py-1 text-[10px] font-bold text-slate-600 shadow-sm">{folder.imageCount ? `${folder.imageCount} ${folder.imageCount === 1 ? "photo" : "photos"}` : "Folder collection"}</span></button>
      {selectionMode && <label onClick={(event) => event.stopPropagation()} className="absolute left-2 top-2 z-20 grid size-8 cursor-pointer place-items-center rounded-lg bg-white/95 shadow-sm">{selection}</label>}
      <div className="p-3">
        <button onClick={() => navigateTo(folder.id)} className="block w-full truncate text-left text-xs font-bold text-slate-800">{folder.name}</button>
        <div className="mt-1 truncate text-[10px] text-slate-400">Folder collection</div>
        <div className="mt-2 flex items-center justify-between gap-1"><span className="truncate text-[10px] text-slate-400">{selectionMode ? "Select folder" : "Open collection"}</span>{!selectionMode && actions}</div>
      </div>
    </article>;
  };

  const fileCard = (file) => {
    const Icon = iconFor(file.mimeType);
    const selected = Boolean(selectedItems[`file:${file.id}`]);
    const selection = <input type="checkbox" aria-label={`Select ${file.originalName}`} checked={selected} onClick={(event) => { checkboxShift.current = event.shiftKey; }} onChange={(event) => handleSelectionCheckbox("file", file, event)} className="size-4 rounded accent-indigo-600" />;
    const actions = <div data-item-actions className="flex shrink-0 items-center gap-0.5"><button aria-label={`Download ${file.originalName}`} onClick={(event) => { event.stopPropagation(); void download(file); }} className="rounded-lg p-2 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700"><ArrowDownToLine size={15} /></button><button aria-label={file.isStarred ? `Unstar ${file.originalName}` : `Star ${file.originalName}`} aria-pressed={Boolean(file.isStarred)} onClick={(event) => { event.stopPropagation(); void toggleStar(file); }} className={`rounded-lg p-2 transition hover:bg-amber-50 ${file.isStarred ? "text-amber-500" : "text-slate-400 hover:text-amber-600"}`}><Star size={15} fill={file.isStarred ? "currentColor" : "none"} /></button><button aria-label={`Move ${file.originalName}`} onClick={(event) => { event.stopPropagation(); setMoveDialog({ kind: "file", item: file }); }} className="rounded-lg p-2 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700"><FolderInput size={15} /></button><button aria-label={`Share ${file.originalName}`} onClick={(event) => { event.stopPropagation(); setShareTarget({ resourceType: "file", id: file.id, name: file.originalName }); }} className="rounded-lg p-2 text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700"><Share2 size={15} /></button><button aria-label={`Move ${file.originalName} to Trash`} onClick={(event) => { event.stopPropagation(); void removeFile(file); }} className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"><Trash2 size={15} /></button></div>;
    if (layout === "list") return <article key={file.id} onMouseDownCapture={preventRangeTextSelection} onClickCapture={(event) => handleCardSelection(event, "file", file, selected)} className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-3 transition ${selected ? "border-indigo-100 bg-indigo-50/60" : "border-transparent hover:border-slate-100 hover:bg-slate-50"}`}>{selectionMode && <label className="grid size-7 shrink-0 place-items-center">{selection}</label>}<span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon size={18} /></span><button onClick={() => setPreviewFile(file)} className="min-w-0 flex-1 text-left"><span className="block truncate text-sm font-semibold text-slate-800">{file.originalName}</span><span className="mt-1 block truncate text-[11px] text-slate-400">{file.mimeType} · {bytes(file.size)}</span></button><span className="hidden text-xs text-slate-400 sm:block">{new Date(file.uploadDate).toLocaleDateString()}</span>{!selectionMode && actions}</article>;
    return <article key={file.id} onMouseDownCapture={preventRangeTextSelection} onClickCapture={(event) => handleCardSelection(event, "file", file, selected)} className={`group relative h-fit self-start overflow-hidden rounded-2xl border bg-white transition duration-200 hover:-translate-y-0.5 hover:shadow-lg ${selected ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-200 hover:border-indigo-200"}`}>{selectionMode && <label onClick={(event) => event.stopPropagation()} className="absolute left-2 top-2 z-10 grid size-8 cursor-pointer place-items-center rounded-lg bg-white/95 shadow-sm"><span className="sr-only">Select {file.originalName}</span>{selection}</label>}<FileThumbnail file={file} selecting={selectionMode} onOpen={() => setPreviewFile(file)} /><div className="p-3"><button onClick={() => setPreviewFile(file)} className="block w-full truncate text-left text-xs font-bold text-slate-800">{file.originalName}</button><div className="mt-1 truncate text-[10px] text-slate-400">{file.mimeType} · {bytes(file.size)}</div><div className="mt-2 flex items-center justify-between gap-1"><span className="truncate text-[10px] text-slate-400">{new Date(file.uploadDate).toLocaleDateString()}</span>{!selectionMode && actions}</div></div></article>;
  };

  const driveToolbar = <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 sm:mt-4 sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_6.5rem_9rem] sm:items-center sm:gap-3 sm:pt-4"><div role="search" aria-label="Drive files" className="drive-search-field col-span-3 flex h-12 sm:col-span-1 sm:h-11 min-w-0 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 shadow-sm transition focus-within:border-indigo-400 focus-within:shadow-[0_0_0_3px_rgb(99_102_241_/_0.12)] sm:min-w-0 sm:flex-1 sm:px-3"><span className="grid size-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Search size={16} /></span><input aria-label="Search files and folders" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search files and folders…" className="min-w-0 flex-1 border-0 bg-transparent py-0 text-sm outline-none placeholder:text-slate-400" />{search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(""); setPage(1); }} className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={15} /></button>}</div><SelectField aria-label="Filter file types" wrapperClassName="select-field-compact-wrap w-full min-w-0" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }} className="select-field-compact h-10 sm:h-11 rounded-xl border border-slate-200 bg-white py-2 pl-2 text-xs text-slate-600 sm:py-2.5 sm:pl-3 sm:text-sm"><option value="all">All files</option><option value="image">Photos</option><option value="video">Video</option><option value="audio">Audio</option><option value="document">Documents</option><option value="other">Other</option></SelectField><DropdownField label="Sort by" value={sortBy} options={[{ value: "date", label: "Date" }, { value: "name", label: "Name" }, { value: "size", label: "Size" }]} onChange={setSortBy} className="h-10 sm:h-11" /><button aria-label={`Toggle sort direction, currently ${sortOrder === "asc" ? "ascending" : "descending"}`} title={`Sort ${sortOrder === "asc" ? "ascending" : "descending"}`} onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")} className="inline-flex h-10 sm:h-11 w-full min-w-0 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-1 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50 sm:w-full sm:gap-1.5 sm:px-3.5 sm:text-sm"><ArrowUpDown size={14} /><span className="sm:hidden">{sortOrder === "asc" ? "Asc" : "Desc"}</span><span className="hidden sm:inline">{sortOrder === "asc" ? "Ascending" : "Descending"}</span></button></div>;

  return <div className="drive-files-page mx-auto flex w-full max-w-6xl flex-col">
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-indigo-600">Your library</p>
        <h1 className="mt-1 truncate text-3xl font-bold tracking-tight text-slate-950">My Drive</h1>
        <p className="mt-2 max-w-2xl text-xs text-slate-500 sm:text-sm">Organize files into folders, browse photos, preview supported files, and share collections.</p>
      </div>
    </div>
    <input ref={picker} type="file" multiple className="hidden" onChange={(event) => { queueFiles(event.target.files); event.target.value = ""; }} />
    <section className={`mt-3 rounded-2xl border border-slate-200 px-3.5 py-3.5 transition sm:mt-5 sm:px-5 sm:py-4 ${dragging ? "border-indigo-500 bg-indigo-50" : "border-slate-200 bg-white"}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={(event) => { event.preventDefault(); setDragging(false); queueFiles(event.dataTransfer.files); }}>
      <div className="flex items-center gap-2.5 sm:gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600 sm:size-10"><UploadCloud size={18} /></span><div className="min-w-0 flex-1"><div className="text-xs font-bold text-slate-800 sm:text-sm">Drop files here to upload</div><div className="mt-0.5 text-[10px] leading-4 text-slate-500 sm:mt-1 sm:text-xs">Private R2 storage</div></div></div>
      <div className="mt-3 border-t border-slate-200 pt-3 sm:mt-4 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:pt-4">
        <DropdownField label="Upload destination" caption="Upload to" leadingIcon={Folder} value={destinationId ?? ""} options={[{ value: "", label: "My Drive" }, ...folderOptions.map((folder) => ({ value: folder.id, label: buildFolderPath(folder, folderMap) }))]} onChange={(value) => { setDestinationId(value || null); setDestinationName(value ? folderMap.get(value)?.name ?? "Selected folder" : "My Drive"); }} className="drive-destination-field min-h-12 w-full sm:w-fit sm:min-w-56 sm:max-w-md" />
        <div className="mt-2.5 grid w-full grid-cols-2 gap-2 sm:mt-0 sm:w-auto sm:flex sm:items-center">
          <button onClick={() => setFolderDialog({ mode: "create", parentId: currentFolderId, forUpload: true })} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 text-[10px] font-bold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 sm:h-9 sm:rounded-lg sm:border-0 sm:bg-transparent sm:px-2.5 sm:text-xs sm:text-indigo-700"><FolderPlus size={14} /> New destination</button>
          <button onClick={() => picker.current?.click()} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-2 text-[10px] font-bold text-white shadow-sm transition hover:bg-indigo-700 sm:h-9 sm:rounded-xl sm:px-4 sm:text-xs"><UploadCloud size={14} /> Choose files</button>
        </div>
      </div>
    </section>
    <div className="drive-mobile-toolbar mt-3 rounded-2xl border border-slate-200 bg-white p-3 md:hidden">{driveToolbar}</div>
    {selectionMode && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button disabled={!visibleItems.length || bulkBusy} onClick={toggleVisibleItems} className="rounded-lg px-2.5 py-2 text-xs font-bold text-slate-600 transition hover:bg-white disabled:opacity-40">{allVisibleSelected ? "Clear page selection" : "Select all on this page"}</button>
        <span className="text-xs font-semibold text-slate-500">{selectedCount} selected</span>
      </div>
      {selectedCount > 0 && <div className="flex flex-wrap items-center gap-1.5">
        <button disabled={bulkBusy || Boolean(archiveState)} onClick={() => setMoveDialog({ kind: "selection" })} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 disabled:opacity-50"><FolderInput size={15} /> Move</button>
        <button disabled={bulkBusy || Boolean(archiveState)} onClick={() => void runBulkAction("delete")} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"><Trash2 size={15} /> Delete</button>
        <button disabled={bulkBusy || Boolean(archiveState)} onClick={() => void downloadSelectedItems()} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-slate-700 disabled:opacity-60"><Archive size={15} /> Download ZIP</button>
      </div>}
    </div>}
    {archiveState && <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3"><div className="flex items-center gap-2 text-xs font-semibold text-indigo-800"><LoaderCircle size={15} className="animate-spin" />{archiveState.totalFiles ? `Adding ${archiveState.fileName} · ${archiveState.completedFiles} of ${archiveState.totalFiles} files` : archiveState.fileName}</div>{archiveState.totalFiles > 0 && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-indigo-100"><div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${Math.round(archiveState.completedFiles / archiveState.totalFiles * 100)}%` }} /></div>}</div>}
    <div className="drive-library-panel mt-5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
      {search && <div className="mb-3 px-1 text-xs font-semibold text-slate-500">Search results across your drive · {listing.total} matches</div>}
      {error && <div className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error} <button onClick={() => void load()} className="font-bold underline">Retry</button></div>}
      <div className="drive-library-heading mb-3 flex items-center justify-between gap-2 border-b border-slate-100 px-1 pb-2.5">
        <div className="shrink-0"><h2 className="text-sm font-bold text-slate-800">Files and folders</h2><p className="mt-0.5 text-[11px] text-slate-400">{listing.total} {listing.total === 1 ? "item" : "items"}</p></div>
        <div className="drive-desktop-toolbar hidden md:block">
          {driveToolbar}
          <button type="button" onClick={() => setFolderDialog({ mode: "create", parentId: currentFolderId, forUpload: false })} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50"><FolderPlus size={15} /> New folder</button>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setFolderDialog({ mode: "create", parentId: currentFolderId, forUpload: false })} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 sm:px-3 sm:text-xs md:hidden"><FolderPlus size={15} /> New folder</button>
          <button type="button" aria-label={selectionMode ? "Finish selecting items" : "Select items"} aria-pressed={selectionMode} onClick={() => { selectionAnchor.current = null; if (selectionMode) setSelectedItems({}); setSelectionMode(!selectionMode); }} className={`rounded-lg border px-2.5 py-2 text-[10px] font-bold transition sm:px-3 sm:text-xs ${selectionMode ? "border-indigo-200 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{selectionMode ? "Done" : "Select"}<span className="hidden sm:inline"> items</span></button>
          <div role="group" aria-label="File layout" className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button type="button" aria-label="Grid view" title="Grid view" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")} className={`grid size-8 place-items-center rounded-md transition ${layout === "grid" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:bg-white hover:text-slate-800"}`}><Grid2X2 size={15} /></button>
            <button type="button" aria-label="List view" title="List view" aria-pressed={layout === "list"} onClick={() => setLayout("list")} className={`grid size-8 place-items-center rounded-md transition ${layout === "list" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:bg-white hover:text-slate-800"}`}><List size={15} /></button>
          </div>
        </div>
      </div>
    {currentFolderId && (
    <nav aria-label="Folder location" className="drive-breadcrumb mb-3 px-1">
      {currentFolderId && <button type="button" className="drive-back-button" aria-label="Back to parent folder"
        onClick={() => navigateTo(breadcrumbs.at(-1)?.id === currentFolderId ? breadcrumbs.at(-2)?.id ?? null : null)}>
        <ArrowLeft size={15} /> Back
      </button>}
      <ol className="flex min-w-0 flex-wrap items-center gap-1.5">
        {(currentFolderId && breadcrumbs.at(-1)?.id !== currentFolderId ? [{ id: null, name: "My Drive" }, { id: currentFolderId, name: "Folder" }] : breadcrumbs).map((crumb, index, trail) =>
          <li key={`${crumb.id ?? "root"}-${index}`} className="inline-flex min-w-0 items-center gap-1.5">
            {index > 0 && <ChevronRight size={13} className="shrink-0 text-slate-400" />}
            {index === trail.length - 1
              ? <span aria-current="location" className="break-words font-semibold text-slate-700">{crumb.name}</span>
              : <button type="button" onClick={() => navigateTo(crumb.id)} className="font-semibold text-slate-500 hover:text-indigo-700">{crumb.name}</button>}
          </li>
        )}
      </ol>
    </nav>
    )}
      <div ref={libraryScroll} role="region" aria-label="Files and folders list" tabIndex={0} className={`drive-library-scroll min-h-0 flex-1 pb-4 ${selectionMode ? "drive-selecting" : ""}`}>
      {busy && !listing.files.length && !listing.folders.length ? <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"><div className="h-36 animate-pulse rounded-2xl bg-slate-100" /><div className="h-36 animate-pulse rounded-2xl bg-slate-100" /><div className="h-36 animate-pulse rounded-2xl bg-slate-100" /></div>
        : !listing.files.length && !listing.folders.length ? <div className="px-6 py-16 text-center"><div className="mx-auto grid size-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-500"><Folder size={21} /></div><h2 className="mt-4 text-sm font-bold text-slate-800">{search ? "No matches found" : "This folder is empty"}</h2><p className="mt-1 text-xs text-slate-500">Create a folder or upload files to organize your drive.</p></div>
          : <div className={layout === "grid" ? "grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : "divide-y divide-slate-100"}>{displayFolders.map(folderCard)}{listing.files.map(fileCard)}</div>}
      {listing.pagination?.totalPages > 1 && !search && <div className="mt-4 flex items-center justify-between border-t border-slate-100 px-1 pt-3"><span className="text-xs text-slate-500">Page {page} of {listing.pagination.totalPages}</span><div className="flex gap-2"><button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-40">Previous</button><button disabled={page >= listing.pagination.totalPages} onClick={() => setPage(page + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-40">Next</button></div></div>}
      </div>
    </div>
    <p className="mt-3 hidden text-xs text-slate-400 sm:block">A folder is a photo collection when it contains images. Cloudly never sends file bytes through the API server.</p>
    {shareTarget && <ShareDialog target={shareTarget} onClose={() => setShareTarget(null)} />}
    {confirmation}
    {previewFile && <FilePreviewDialog file={previewFile} files={listing.files} onNavigate={setPreviewFile} onClose={() => setPreviewFile(null)} onDownload={() => void download(previewFile)} />}
    {folderDialog && <FolderDialog title={folderDialog.mode === "rename" ? "Rename folder" : folderDialog.forUpload ? "Create upload folder" : "Create folder"} initialName={folderDialog.folder?.name ?? ""} onClose={() => setFolderDialog(null)} onSave={saveFolder} />}
    {moveDialog && <div className="cloudly-modal-backdrop fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/40 p-3 sm:p-4">
      <div role="dialog" aria-modal="true" aria-label="Move items" className="cloudly-modal-panel my-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <h2 className="text-lg font-bold text-slate-900">Move {moveDialog.kind === "selection" ? "selected items" : moveDialog.kind}</h2>
        <p className="mt-1 break-words text-xs text-slate-500">{moveDialog.kind === "selection" ? `${selectedCount} items selected` : moveDialog.item.originalName ?? moveDialog.item.name}</p>
        <label className="mt-5 block text-xs font-bold text-slate-600">Destination
          <SelectField id="move-destination" defaultValue={moveDialog.kind === "selection" ? "" : moveDialog.item.parentId ?? moveDialog.item.folderId ?? ""} wrapperClassName="mt-1.5 w-full" className="rounded-xl border border-slate-200 bg-white py-3 pl-3 text-sm">
            <option value="">My Drive</option>
            {folderOptions.filter((folder) => {
              const excluded = moveDialog.kind === "selection"
                ? Object.values(selectedItems).filter((entry) => entry.kind === "folder").map((entry) => entry.item.id)
                : moveDialog.kind === "folder" ? [moveDialog.item.id] : [];
              return !excluded.some((id) => folderIsInside(folder.id, id));
            }).map((folder) => <option key={folder.id} value={folder.id}>{buildFolderPath(folder, folderMap)}</option>)}
          </SelectField>
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button disabled={bulkBusy} onClick={() => setMoveDialog(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">Cancel</button>
          <button disabled={bulkBusy} onClick={() => { const value = document.getElementById("move-destination")?.value || null; void saveMove(value); }} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">{bulkBusy ? "Moving…" : "Move"}</button>
        </div>
      </div>
    </div>}
  </div>;
}
