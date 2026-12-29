import { getR2Client, isR2Configured } from "../src/config/r2-client.js";

if (!isR2Configured()) {
  console.info("R2 client configuration: incomplete; no credentials or endpoint values were printed.");
  process.exit(0);
}

const client = getR2Client();
try {
  const region = await client.config.region();
  if (region !== "auto") throw new Error("R2 client region is not set to auto.");
  console.info("R2 client configuration: ready (S3-compatible client initialized, credentials redacted).");
} finally {
  client.destroy();
}
