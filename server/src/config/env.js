import "dotenv/config";

export const DEFAULT_USER_STORAGE_LIMIT_BYTES = 10 * 1024 * 1024 * 1024;
export const LEGACY_DEFAULT_USER_STORAGE_LIMIT_BYTES = 500 * 1024 * 1024;

function positiveInteger(value, fallback, name) {
  if (value === undefined || value === "") return fallback;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return parsed;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: positiveInteger(process.env.PORT, 5001, "PORT"),
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  allowedOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  mongoUri: process.env.MONGODB_URI ?? "",
  r2Endpoint: process.env.R2_ENDPOINT ?? "",
  r2AccessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
  r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
  r2BucketName: process.env.R2_BUCKET_NAME ?? "",
  r2AccountId: process.env.R2_ACCOUNT_ID ?? "",
  jwtSecret: process.env.JWT_SECRET ?? "",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  authCookieName: "cloudly_access_token",
  authCookieSameSite: process.env.AUTH_COOKIE_SAME_SITE ??
    (process.env.NODE_ENV === "production" ? "none" : "lax"),
  authCookieSecure: process.env.AUTH_COOKIE_SECURE === "true" ||
    process.env.NODE_ENV === "production",
  maxFileSizeBytes: positiveInteger(
    process.env.MAX_FILE_SIZE_BYTES,
    100 * 1024 * 1024,
    "MAX_FILE_SIZE_BYTES",
  ),
  uploadChunkSizeBytes: positiveInteger(
    process.env.UPLOAD_CHUNK_SIZE_BYTES,
    10 * 1024 * 1024,
    "UPLOAD_CHUNK_SIZE_BYTES",
  ),
  userStorageLimitBytes: positiveInteger(
    process.env.USER_STORAGE_LIMIT_BYTES,
    DEFAULT_USER_STORAGE_LIMIT_BYTES,
    "USER_STORAGE_LIMIT_BYTES",
  ),
  uploadConcurrency: positiveInteger(
    process.env.UPLOAD_CONCURRENCY,
    3,
    "UPLOAD_CONCURRENCY",
  ),
  presignedUrlTtlSeconds: positiveInteger(
    process.env.PRESIGNED_URL_TTL_SECONDS,
    15 * 60,
    "PRESIGNED_URL_TTL_SECONDS",
  ),
  uploadSessionTtlHours: positiveInteger(process.env.UPLOAD_SESSION_TTL_HOURS, 24, "UPLOAD_SESSION_TTL_HOURS"),
  cleanupIntervalMs: positiveInteger(process.env.CLEANUP_INTERVAL_MS, 15 * 60 * 1000, "CLEANUP_INTERVAL_MS"),
};

if (env.uploadChunkSizeBytes < 5 * 1024 * 1024) {
  throw new Error("UPLOAD_CHUNK_SIZE_BYTES must be at least 5 MiB for nonfinal R2 multipart parts");
}
if (Math.ceil(env.maxFileSizeBytes / env.uploadChunkSizeBytes) > 10_000) {
  throw new Error("Configured file size and chunk size exceed the R2 multipart part-count limit");
}
if (env.presignedUrlTtlSeconds > 7 * 24 * 60 * 60) {
  throw new Error("PRESIGNED_URL_TTL_SECONDS cannot exceed seven days");
}

if (Buffer.byteLength(env.jwtSecret, "utf8") < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters");
}

if (!["strict", "lax", "none"].includes(env.authCookieSameSite)) {
  throw new Error("AUTH_COOKIE_SAME_SITE must be strict, lax, or none");
}

if (env.authCookieSameSite === "none" && !env.authCookieSecure) {
  throw new Error("AUTH_COOKIE_SECURE must be true when AUTH_COOKIE_SAME_SITE is none");
}
