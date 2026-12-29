import test from "node:test";
import assert from "node:assert/strict";

process.env.JWT_SECRET = "test-only-secret-with-at-least-32-characters";
process.env.UPLOAD_CHUNK_SIZE_BYTES = String(10 * 1024 * 1024);
process.env.MAX_FILE_SIZE_BYTES = String(100 * 1024 * 1024);

const { env } = await import("../src/config/env.js");
const { validateUploadInput } = await import("../src/modules/uploads/upload.validation.js");

test("legacy 100 MB setting does not cap file uploads", () => {
  const size = 101 * 1024 * 1024;
  assert.equal(validateUploadInput({ fileName: "video.mp4", size }).size, size);
});

test("file size remains within multipart capacity", () => {
  assert.equal(env.maxFileSizeBytes, env.uploadChunkSizeBytes * 10_000);
  assert.throws(() => validateUploadInput({ fileName: "video.mp4", size: env.maxFileSizeBytes + 1 }), { code: "FILE_TOO_LARGE" });
});
