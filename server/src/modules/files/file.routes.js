import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { enqueueDeletion, listDeletionJobs, runDeletionJobs } from "./deletion-job.service.js";
import { activity, analytics, completeDownload, dashboard, duplicateCheck, duplicates, list, move, permanentlyRemove, read, remove, requestDownload, requestPreview, restore, star, starred, trash } from "./file.controller.js";

const fileRouter = Router();
fileRouter.use(requireAuth);
fileRouter.get("/deletion-jobs", async (request, response) => {
  response.json({ jobs: await listDeletionJobs(request.auth.userId) });
});
fileRouter.post("/deletion-jobs", requireTrustedOrigin, async (request, response) => {
  const job = await enqueueDeletion(request.auth.userId, request.body?.mode, request.body?.items);
  response.status(202).json({ job });
  void runDeletionJobs();
});
fileRouter.get("/dashboard", dashboard);
fileRouter.get("/dashboard/analytics", analytics);
fileRouter.get("/files", list);
fileRouter.get("/files/starred", starred);
fileRouter.get("/files/trash", trash);
fileRouter.get("/files/duplicates", duplicates);
fileRouter.get("/files/duplicates/check", duplicateCheck);
fileRouter.post("/files/:fileId/restore", requireTrustedOrigin, restore);
fileRouter.delete("/files/:fileId/permanent", requireTrustedOrigin, permanentlyRemove);
fileRouter.patch("/files/:fileId/star", requireTrustedOrigin, star);
fileRouter.get("/files/:fileId", read);
fileRouter.patch("/files/:fileId/location", requireTrustedOrigin, move);
fileRouter.delete("/files/:fileId", requireTrustedOrigin, remove);
fileRouter.post("/files/:fileId/download", requireTrustedOrigin, requestDownload);
fileRouter.post("/files/:fileId/preview", requireTrustedOrigin, requestPreview);
fileRouter.post("/files/:fileId/downloads/:grantId/complete", requireTrustedOrigin, completeDownload);
fileRouter.get("/files/:fileId/activity", activity);

export default fileRouter;
