import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth.js";
import { requireTrustedOrigin } from "../../middleware/require-trusted-origin.js";
import { create, downloadManifest, list, move, read, remove, rename, search } from "./folder.controller.js";

const folderRouter = Router();
folderRouter.use(requireAuth);
folderRouter.get("/drive/search", search);
folderRouter.get("/folders", list);
folderRouter.post("/folders", requireTrustedOrigin, create);
folderRouter.get("/folders/:folderId/download-manifest", downloadManifest);
folderRouter.get("/folders/:folderId", read);
folderRouter.patch("/folders/:folderId", requireTrustedOrigin, rename);
folderRouter.patch("/folders/:folderId/location", requireTrustedOrigin, move);
folderRouter.delete("/folders/:folderId", requireTrustedOrigin, remove);

export default folderRouter;
