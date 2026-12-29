import { Zip, ZipPassThrough } from "fflate";

function safeArchivePath(value) {
  return String(value ?? "file")
    .replace(/\\/g, "/")
    .split("/")
    .map((part) => part.replace(/[\u0000-\u001f\u007f]/g, "").replace(/^\.+$/, "_").trim())
    .filter(Boolean)
    .join("/") || "file";
}

function uniquePath(path, seen) {
  if (!seen.has(path)) { seen.add(path); return path; }
  const slash = path.lastIndexOf("/");
  const directory = slash >= 0 ? path.slice(0, slash + 1) : "";
  const filename = slash >= 0 ? path.slice(slash + 1) : path;
  const extensionIndex = filename.lastIndexOf(".");
  const stem = extensionIndex > 0 ? filename.slice(0, extensionIndex) : filename;
  const extension = extensionIndex > 0 ? filename.slice(extensionIndex) : "";
  let counter = 2;
  let candidate;
  do { candidate = `${directory}${stem} (${counter++})${extension}`; } while (seen.has(candidate));
  seen.add(candidate);
  return candidate;
}

export async function buildZipArchive(files, { requestDownload, reportDownload, fetchImpl = fetch, onProgress = () => {} }) {
  const output = [];
  let resolveArchive;
  let rejectArchive;
  const archiveReady = new Promise((resolve, reject) => { resolveArchive = resolve; rejectArchive = reject; });
  archiveReady.catch(() => {});
  const archive = new Zip((error, chunk, final) => {
    if (error) { rejectArchive(error); return; }
    if (chunk?.length) output.push(chunk);
    if (final) resolveArchive(new Blob(output, { type: "application/zip" }));
  });
  const seen = new Set();

  try {
    for (const [index, file] of files.entries()) {
      onProgress({ completedFiles: index, totalFiles: files.length, fileName: file.originalName });
      const grant = await requestDownload(file.id);
      const response = await fetchImpl(grant.downloadUrl, { credentials: "omit" });
      if (!response.ok || !response.body) throw new Error(`Could not fetch ${file.originalName} from storage.`);
      const entry = new ZipPassThrough(uniquePath(safeArchivePath(file.path ?? file.originalName), seen));
      archive.add(entry);
      let receivedBytes = 0;
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        receivedBytes += value.byteLength;
        entry.push(value, false);
      }
      if (receivedBytes !== grant.size || receivedBytes !== file.size) {
        throw new Error(`Downloaded size did not match for ${file.originalName}.`);
      }
      entry.push(new Uint8Array(0), true);
      await reportDownload(file.id, grant.grantId);
    }
    onProgress({ completedFiles: files.length, totalFiles: files.length, fileName: "Preparing ZIP…" });
    archive.end();
    return await archiveReady;
  } catch (error) {
    archive.terminate();
    throw error;
  }
}

export function saveArchive(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
