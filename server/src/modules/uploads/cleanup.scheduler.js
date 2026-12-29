import { env } from "../../config/env.js";
import { isR2Configured } from "../../config/r2-client.js";
import { reconcileDeletingFiles } from "../files/file.service.js";
import { cleanupExpiredUploads, reconcileAbortingUploads, reconcileCompletingUploads, reconcileQuotaCounters } from "./upload.service.js";

export function startCleanupScheduler() {
  const r2Configured = isR2Configured();
  if (!r2Configured) console.info("R2 cleanup is paused until storage is configured; quota reconciliation remains active");

  let running = false;
  async function runCleanup() {
    if (running) return;
    running = true;
    try {
      const quotaRepairs = await reconcileQuotaCounters();
      const [expiredUploads, abortingUploads, completedUploads, deletedFiles] = r2Configured ? await Promise.all([
        cleanupExpiredUploads(), reconcileAbortingUploads(), reconcileCompletingUploads(), reconcileDeletingFiles(),
      ]) : [0, 0, 0, 0];
      if (quotaRepairs || expiredUploads || abortingUploads || completedUploads || deletedFiles) {
        console.info("Storage reconciliation finished", { quotaRepairs, expiredUploads, abortingUploads, completedUploads, deletedFiles });
      }
    } catch (error) {
      console.warn("Storage reconciliation deferred", error.code ?? error.name ?? "Error");
    } finally {
      running = false;
    }
  }

  void runCleanup();
  const timer = setInterval(runCleanup, env.cleanupIntervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
