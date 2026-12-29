import { randomUUID } from "node:crypto";
import { ApiError } from "../../utils/api-error.js";
import { deleteFolder } from "../folders/folder.service.js";
import { deleteFile, permanentlyDeleteFile } from "./file.service.js";
import DeletionJob from "./deletion-job.model.js";

const leaseMs = 2 * 60 * 1000;
const maxAttempts = 5;
let working = false;

function publicJob(job) {
  const done = job.items.filter((item) => item.state === "done").length;
  const failed = job.items.filter((item) => item.state === "failed").length;
  const errors = [...new Set(job.items.filter((item) => item.state === "failed").map((item) => item.error).filter(Boolean))].slice(0, 3);
  return { id: String(job._id), mode: job.mode, state: job.state, total: job.items.length, done, failed, errors, createdAt: job.createdAt };
}

export async function enqueueDeletion(userId, mode, input) {
  if (!["trash", "permanent"].includes(mode) || !Array.isArray(input) || !input.length || input.length > 5000) {
    throw new ApiError(400, "DELETE_JOB_INVALID", "Choose between 1 and 5000 items to delete.");
  }
  const seen = new Set();
  const items = [];
  for (const entry of input) {
    if (!entry || !["file", "folder"].includes(entry.kind) || !/^[a-f\d]{24}$/i.test(entry.id ?? "") || (mode === "permanent" && entry.kind !== "file")) {
      throw new ApiError(400, "DELETE_JOB_INVALID", "A selected item is invalid.");
    }
    const key = `${entry.kind}:${entry.id.toLowerCase()}`;
    if (!seen.has(key)) { seen.add(key); items.push({ kind: entry.kind, id: entry.id }); }
  }
  const job = await DeletionJob.create({ userId, mode, items });
  return publicJob(job);
}

export async function listDeletionJobs(userId) {
  const jobs = await DeletionJob.find({
    userId,
    $or: [{ state: { $in: ["queued", "running"] } }, { finishedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }],
  }).sort({ createdAt: -1 }).limit(30).lean();
  return jobs.map(publicJob);
}

async function processNextJob() {
  const token = randomUUID();
  const now = new Date();
  const job = await DeletionJob.findOneAndUpdate({
    state: { $in: ["queued", "running"] },
    availableAt: { $lte: now },
    $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }],
  }, { $set: { state: "running", leaseToken: token, leaseUntil: new Date(Date.now() + leaseMs) } },
  { sort: { createdAt: 1 }, returnDocument: "after" }).lean();
  if (!job) return false;

  const lock = { _id: job._id, leaseToken: token };
  let retry = false;
  let processed = 0;
  for (let index = 0; index < job.items.length && processed < 50; index += 1) {
    const item = job.items[index];
    if (item.state !== "pending") continue;
    const attempt = item.attempts + 1;
    const renewed = await DeletionJob.updateOne(lock, { $set: {
      [`items.${index}.attempts`]: attempt, leaseUntil: new Date(Date.now() + leaseMs),
    } });
    if (!renewed.matchedCount) return true;
    let state = "done";
    let errorMessage = "";
    try {
      if (item.kind === "folder") await deleteFolder(job.userId, item.id);
      else if (job.mode === "permanent") await permanentlyDeleteFile(job.userId, item.id);
      else await deleteFile(job.userId, item.id);
    } catch (error) {
      if ((!error.status || error.status >= 500 || error.status === 429) && attempt < maxAttempts) {
        retry = true;
        break;
      }
      state = "failed";
      errorMessage = error.status && error.status < 500 ? error.message : "Deletion could not be completed.";
    }
    const saved = await DeletionJob.updateOne(lock, { $set: {
      [`items.${index}.state`]: state, [`items.${index}.error`]: errorMessage,
    } });
    if (!saved.matchedCount) return true;
    item.state = state;
    processed += 1;
  }
  const pending = job.items.find((item) => item.state === "pending");
  const state = pending ? "queued" : job.items.some((item) => item.state === "failed") ? "partial" : "completed";
  await DeletionJob.updateOne(lock, {
    $set: {
      state,
      availableAt: new Date(Date.now() + (retry ? Math.min(60_000, 2000 * 2 ** pending.attempts) : 0)),
      ...(!pending ? { finishedAt: new Date() } : {}),
    },
    $unset: { leaseUntil: "", leaseToken: "" },
  });
  return true;
}

export async function runDeletionJobs() {
  if (working) return;
  working = true;
  try {
    while (await processNextJob()) { /* Drain ready jobs. */ }
  } catch (error) {
    console.warn("Deletion queue deferred", error.code ?? error.name ?? "Error");
  } finally {
    working = false;
  }
}

export function startDeletionWorker() {
  void runDeletionJobs();
  const timer = setInterval(() => void runDeletionJobs(), 5000);
  timer.unref();
  return () => clearInterval(timer);
}
