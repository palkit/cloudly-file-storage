import app from "./app.js";
import { connectToDatabase, disconnectFromDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { startCleanupScheduler } from "./modules/uploads/cleanup.scheduler.js";
import { startDeletionWorker } from "./modules/files/deletion-job.service.js";
import { migrateLegacyDefaultStorageLimits } from "./modules/users/storage-quota-migration.service.js";

const server = app.listen(env.port, () => {
  console.info(`Cloudly API listening on port ${env.port}`);
});

let stopCleanup = () => {};
let stopDeletionWorker = () => {};
if (env.mongoUri) {
  connectToDatabase(env.mongoUri)
    .then(() => {
      console.info("MongoDB connected");
      void migrateLegacyDefaultStorageLimits()
        .then((updatedUsers) => {
          if (updatedUsers) console.info("Default storage quota migration applied", { updatedUsers });
        })
        .catch((error) => console.warn("Default storage quota migration deferred", error.name ?? "Error"));
      stopCleanup = startCleanupScheduler();
      stopDeletionWorker = startDeletionWorker();
    })
    .catch((error) => console.error("MongoDB connection failed", error.name));
} else {
  console.warn("MONGODB_URI is not set; readiness will remain unavailable");
}

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.info(`Received ${signal}; shutting down`);
  stopCleanup();
  stopDeletionWorker();

  server.close(async () => {
    await disconnectFromDatabase();
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
