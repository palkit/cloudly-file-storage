import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env.js";
import { ApiError } from "../utils/api-error.js";

let client;

export function assertR2Configured() {
  if (!env.r2AccountId || !env.r2Endpoint || !env.r2AccessKeyId || !env.r2SecretAccessKey || !env.r2BucketName) {
    throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is not configured.");
  }
  let endpoint;
  try { endpoint = new URL(env.r2Endpoint); }
  catch { throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is not configured correctly."); }
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is not configured correctly.");
  }
}

export function isR2Configured() {
  return Boolean(env.r2AccountId && env.r2Endpoint && env.r2AccessKeyId && env.r2SecretAccessKey && env.r2BucketName);
}

export function getR2Client() {
  assertR2Configured();
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: env.r2Endpoint,
      credentials: {
        accessKeyId: env.r2AccessKeyId,
        secretAccessKey: env.r2SecretAccessKey,
      },
    });
  }
  return client;
}

export function resetR2ClientForTests() {
  client?.destroy();
  client = undefined;
}
