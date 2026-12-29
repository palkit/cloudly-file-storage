import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { createRateLimiter } from "../../middleware/rate-limit.js";
import { create, createFolder, download, list, listFolder, listMine, publicContents, publicDownloadManifest, publicInfo, publicPreview, reportComplete, revoke } from "./sharing.controller.js";

const sharingRouter = Router();
const publicShareLimit = createRateLimiter({ scope: "public-share", windowMs: 60_000, max: 60 });
const publicDownloadLimit = createRateLimiter({ scope: "public-download", windowMs: 15 * 60_000, max: 15 });

sharingRouter.post("/files/:fileId/shares", requireAuth, requireTrustedOrigin, create);
sharingRouter.get("/files/:fileId/shares", requireAuth, list);
sharingRouter.post("/folders/:folderId/shares", requireAuth, requireTrustedOrigin, createFolder);
sharingRouter.get("/folders/:folderId/shares", requireAuth, listFolder);
sharingRouter.get("/shares", requireAuth, listMine);
sharingRouter.delete("/shares/:shareId", requireAuth, requireTrustedOrigin, revoke);
sharingRouter.get("/shared/:token", publicShareLimit, publicInfo);
sharingRouter.post("/shared/:token/contents", requireTrustedOrigin, publicShareLimit, publicContents);
sharingRouter.post("/shared/:token/download-manifest", requireTrustedOrigin, publicShareLimit, publicDownloadManifest);
sharingRouter.post("/shared/:token/preview", requireTrustedOrigin, publicShareLimit, publicPreview);
sharingRouter.post("/shared/:token/download", requireTrustedOrigin, publicDownloadLimit, download);
sharingRouter.post("/shared/:token/download-complete", requireTrustedOrigin, publicShareLimit, reportComplete);

export default sharingRouter;
