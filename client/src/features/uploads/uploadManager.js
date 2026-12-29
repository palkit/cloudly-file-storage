import { uploadAdded, uploadPatched } from "./uploadSlice.js";
import { cancelUpload, completeUpload, getParts, initiateUpload, presignParts, r2Client } from "./uploadService.js";
import { getApiError } from "../files/fileService.js";
import { createPartLimiter } from "./partLimiter.js";

const jobs = new Map();
const partLimiter = createPartLimiter(3);

function sizeOfPart(job, partNumber) {
  const start = (partNumber - 1) * job.chunkSize;
  return Math.min(job.chunkSize, job.file.size - start);
}

function patch(job, values) { job.dispatch(uploadPatched({ id: job.id, patch: values })); }
function progress(job) {
  const completed = [...job.parts.values()].reduce((sum, part) => sum + part.size, 0);
  const active = Object.entries(job.progressByPart).reduce((sum, [key, loaded]) => sum + Math.min(loaded, sizeOfPart(job, Number(key))), 0);
  patch(job, { uploadedBytes: Math.min(job.file.size, completed + active), progress: Math.min(100, Math.round(((completed + active) / job.file.size) * 100)) });
}

async function uploadOne(job, partNumber) {
  return partLimiter.run(async () => {
  if (job.paused || job.cancelled) throw new DOMException("Upload paused", "AbortError");
  const start = (partNumber - 1) * job.chunkSize;
  const blob = job.file.slice(start, Math.min(start + job.chunkSize, job.file.size));
  const [{ uploadUrl }] = await presignParts(job.sessionId, [partNumber]);
  if (job.paused || job.cancelled) throw new DOMException("Upload paused", "AbortError");
  const controller = new AbortController();
  job.controllers.set(partNumber, controller);
  patch(job, { activeParts: [...job.controllers.keys()] });
  const { headers } = await r2Client.put(uploadUrl, blob, {
    signal: controller.signal,
    headers: { "Content-Type": job.file.type || "application/octet-stream" },
    onUploadProgress: ({ loaded }) => { job.progressByPart[partNumber] = loaded; progress(job); },
  });
  const etag = headers.etag ?? headers.ETag;
  if (!etag) throw new Error("R2 did not return an ETag. Check the bucket CORS ExposeHeaders setting.");
  const part = { partNumber, size: blob.size, etag };
  job.parts.set(partNumber, part);
  delete job.progressByPart[partNumber];
  progress(job);
  });
}

async function runParts(job, partNumbers) {
  const concurrency = Math.max(1, Math.min(job.concurrency, partNumbers.length));
  let next = 0;
  let failed = null;
  async function worker() {
    while (next < partNumbers.length && !job.paused && !job.cancelled && !failed) {
      const partNumber = partNumbers[next++];
      let lastError;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (job.paused || job.cancelled) return;
        try { await uploadOne(job, partNumber); lastError = null; break; }
        catch (error) {
          lastError = error;
          if (job.paused || job.cancelled || error?.code === "ERR_CANCELED") return;
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500 * (2 ** attempt)));
        } finally {
          job.controllers.delete(partNumber);
          delete job.progressByPart[partNumber];
          patch(job, { activeParts: [...job.controllers.keys()] });
        }
      }
      if (lastError) { failed = lastError; patch(job, { error: getApiError(lastError, "A file part could not be uploaded."), status: "failed" }); }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  if (job.cancelled || job.paused || failed) return;
  if (job.parts.size === Math.ceil(job.file.size / job.chunkSize)) {
    patch(job, { status: "completing", activeParts: [] });
    const file = await completeUpload(job.sessionId);
    patch(job, { status: "completed", progress: 100, uploadedBytes: job.file.size, fileId: file.id, activeParts: [], error: null });
    jobs.delete(job.id);
    window.dispatchEvent(new CustomEvent("cloudly:files-changed"));
  }
}

async function reconcileAndRun(job) {
  if (job.runPromise) await job.runPromise;
  if (job.cancelled) return;
  job.paused = false;
  const running = (async () => {
    patch(job, { status: "reconciling", error: null });
    try {
      const remote = await getParts(job.sessionId);
      if (job.paused || job.cancelled) return;
      const count = Math.ceil(job.file.size / job.chunkSize);
      job.parts = new Map(remote.filter((part) => {
        if (!Number.isInteger(part.partNumber) || part.partNumber < 1 || part.partNumber > count) return false;
        return part.size === sizeOfPart(job, part.partNumber) && Boolean(part.etag);
      }).map((part) => [part.partNumber, part]));
      const missing = Array.from({ length: count }, (_, index) => index + 1).filter((partNumber) => !job.parts.has(partNumber));
      progress(job);
      if (!missing.length) {
        patch(job, { status: "completing" });
        const file = await completeUpload(job.sessionId);
        patch(job, { status: "completed", progress: 100, uploadedBytes: job.file.size, fileId: file.id });
        jobs.delete(job.id);
        window.dispatchEvent(new CustomEvent("cloudly:files-changed"));
        return;
      }
      if (job.paused || job.cancelled) return;
      patch(job, { status: "uploading" });
      await runParts(job, missing);
    } catch (error) {
      if (!job.paused && !job.cancelled) patch(job, { status: "failed", error: getApiError(error, "Upload could not continue.") });
    }
  })();
  job.runPromise = running;
  try { await running; } finally { if (job.runPromise === running) job.runPromise = null; }
}

async function startJob(job) {
  if (job.startPromise) return job.startPromise;
  const starting = (async () => {
    patch(job, { status: "starting", error: null });
    try {
      let session;
      try {
        session = await initiateUpload(job.file, job.idempotencyKey, job.folderId);
      } catch (error) {
        const errorCode = error?.response?.data?.error?.code;
        if (errorCode !== "UPLOAD_STATE_CONFLICT") throw error;
        job.idempotencyKey = crypto.randomUUID();
        patch(job, { idempotencyKey: job.idempotencyKey });
        session = await initiateUpload(job.file, job.idempotencyKey, job.folderId);
      }
      job.sessionId = session.id;
      job.chunkSize = session.chunkSize;
      patch(job, { sessionId: session.id, chunkSize: session.chunkSize, status: "uploading" });
      await reconcileAndRun(job);
    } catch (error) {
      patch(job, { status: "failed", error: getApiError(error, "Upload could not start.") });
    }
  })();
  job.startPromise = starting;
  try { await starting; } finally { if (job.startPromise === starting) job.startPromise = null; }
}

export async function enqueueFiles(files, dispatch, config, destination = {}) {
  partLimiter.setLimit(Math.max(1, Math.min(3, config.concurrency || 3)));
  for (const file of files) {
    const id = crypto.randomUUID();
    if (Number.isFinite(config.maxFileSizeBytes) && file.size > config.maxFileSizeBytes) {
      dispatch(uploadAdded({ id, name: file.name, size: file.size, uploadedBytes: 0, progress: 0, status: "failed", canRetry: false, error: "This file is larger than your configured upload limit.", activeParts: [] }));
      continue;
    }
    const record = { id, name: file.name, size: file.size, uploadedBytes: 0, progress: 0, status: "starting", activeParts: [], error: null, folderId: destination.folderId ?? null, destinationName: destination.destinationName ?? "My Drive" };
    const idempotencyKey = crypto.randomUUID();
    const job = { ...record, file, idempotencyKey, sessionId: null, chunkSize: config.chunkSizeBytes, concurrency: config.concurrency, dispatch, controllers: new Map(), progressByPart: {}, parts: new Map(), paused: false, cancelled: false };
    dispatch(uploadAdded({ ...record, idempotencyKey }));
    jobs.set(id, job);
    void startJob(job);
  }
}

export async function resumeUpload(id, file, dispatch, config, sessionId, savedChunkSize, folderId = null, destinationName = "Saved folder") {
  partLimiter.setLimit(Math.max(1, Math.min(3, config.concurrency || 3)));
  const session = { id, name: file.name, size: file.size, sessionId, file, folderId, destinationName: folderId ? destinationName : "My Drive", chunkSize: savedChunkSize ?? config.chunkSizeBytes, concurrency: config.concurrency, dispatch, controllers: new Map(), progressByPart: {}, parts: new Map(), paused: false, cancelled: false };
  jobs.set(id, session);
  await reconcileAndRun(session);
}

export function pauseUpload(id) {
  const job = jobs.get(id);
  if (!job) return;
  job.paused = true;
  for (const controller of job.controllers.values()) controller.abort();
  job.controllers.clear();
  patch(job, { status: "paused", activeParts: [] });
}

export function retryUpload(id) {
  const job = jobs.get(id);
  if (job) {
    if (job.sessionId) void reconcileAndRun(job);
    else void startJob(job);
  }
}

export async function cancelQueuedUpload(id, dispatch) {
  const job = jobs.get(id);
  if (!job) return;
  job.cancelled = true;
  for (const controller of job.controllers.values()) controller.abort();
  job.controllers.clear();
  try { await cancelUpload(job.sessionId); } catch (error) { job.cancelled = false; patch(job, { error: getApiError(error, "Could not cancel this upload."), status: "failed" }); return; }
  jobs.delete(id);
  patch(job, { status: "cancelled", activeParts: [] });
  dispatch(uploadPatched({ id, patch: { status: "cancelled", activeParts: [] } }));
}
