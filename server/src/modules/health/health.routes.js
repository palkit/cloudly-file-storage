import { Router } from "express";
import { env } from "../../config/env.js";
import { getHealth, getReadiness } from "./health.controller.js";

const healthRouter = Router();

healthRouter.get("/health", getHealth);
healthRouter.get("/health/ready", getReadiness);
healthRouter.get("/config", (_request, response) => {
  response.status(200).json({
    upload: {
      maxFileSizeBytes: env.maxFileSizeBytes,
      chunkSizeBytes: env.uploadChunkSizeBytes,
      concurrency: env.uploadConcurrency,
      presignedUrlTtlSeconds: env.presignedUrlTtlSeconds,
      userStorageLimitBytes: env.userStorageLimitBytes,
    },
  });
});

export default healthRouter;
