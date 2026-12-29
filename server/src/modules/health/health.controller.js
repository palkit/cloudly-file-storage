import { isDatabaseReady } from "../../config/database.js";

export function getHealth(_request, response) {
  response.status(200).json({
    status: "ok",
    service: "cloudly-api",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
}

export function getReadiness(_request, response) {
  const databaseReady = isDatabaseReady();

  response.status(databaseReady ? 200 : 503).json({
    status: databaseReady ? "ready" : "not_ready",
    dependencies: { database: databaseReady ? "connected" : "disconnected" },
  });
}
