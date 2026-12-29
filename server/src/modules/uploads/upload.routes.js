import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import {
  abort,
  complete,
  initiateUpload,
  listParts,
  listUploads,
  presignParts,
  readUpload,
  validateRouteId,
} from "./upload.controller.js";

const uploadRouter = Router();
uploadRouter.use(requireAuth);
uploadRouter.get("/", listUploads);
uploadRouter.post("/", requireTrustedOrigin, initiateUpload);
uploadRouter.get("/:sessionId", validateRouteId, readUpload);
uploadRouter.get("/:sessionId/parts", validateRouteId, listParts);
uploadRouter.post("/:sessionId/parts/presign", requireTrustedOrigin, validateRouteId, presignParts);
uploadRouter.post("/:sessionId/complete", requireTrustedOrigin, validateRouteId, complete);
uploadRouter.delete("/:sessionId", requireTrustedOrigin, validateRouteId, abort);

export default uploadRouter;
