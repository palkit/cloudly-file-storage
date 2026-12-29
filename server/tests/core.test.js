import test from "node:test";
import assert from "node:assert/strict";
import { createR2Storage } from "../src/modules/uploads/r2-storage.service.js";
import { validateUploadInput, validatePartNumbers } from "../src/modules/uploads/upload.validation.js";
import { validateShareCreation, validateShareToken } from "../src/modules/sharing/sharing.validation.js";
import { parseFileListQuery } from "../src/modules/files/file.validation.js";

test("upload metadata and part validation enforce application limits", () => {
  assert.deepEqual(validateUploadInput({ fileName: " report.pdf ", size: 12, mimeType: "application/pdf" }), {
    fileName: "report.pdf", size: 12, mimeType: "application/pdf", folderId: null,
  });
  assert.throws(() => validateUploadInput({ fileName: "../unsafe", size: 0 }), { code: "FILE_SIZE_INVALID" });
  assert.throws(() => validateUploadInput({ fileName: "big.bin", size: Number.MAX_SAFE_INTEGER }), { code: "FILE_TOO_LARGE" });
  assert.throws(() => validatePartNumbers({ partNumbers: [0] }, 10), { code: "PART_NUMBERS_INVALID" });
  assert.deepEqual(validatePartNumbers({ partNumbers: [1, 3] }, 3), [1, 3]);
});

test("share validation constrains passwords, expiry, tokens, and one-time links", () => {
  assert.equal(validateShareCreation({ oneTime: true }).maxDownloads, 1);
  assert.throws(() => validateShareCreation({ password: "short" }), { code: "SHARE_PASSWORD_INVALID" });
  assert.throws(() => validateShareCreation({ maxDownloads: 1001 }), { code: "SHARE_DOWNLOAD_LIMIT_INVALID" });
  assert.throws(() => validateShareToken("not-a-token"), { code: "SHARE_UNAVAILABLE" });
  assert.equal(validateShareToken("A".repeat(32)), "A".repeat(32));
});

test("file list validation clamps query shape", () => {
  assert.deepEqual(parseFileListQuery({ page: "2", type: "image", sortBy: "size", sortOrder: "asc" }), {
    page: 2, pageSize: 20, sortBy: "size", sortOrder: "asc", search: "", type: "image",
  });
  assert.throws(() => parseFileListQuery({ pageSize: 1000 }), { code: "PAGINATION_INVALID" });
});

test("R2 storage adapter builds required S3 operations and hides provider errors", async () => {
  const seen = [];
  const fakeClient = { send: async (command) => {
    seen.push(command);
    if (command.constructor.name === "CreateMultipartUploadCommand") return { UploadId: "mock-upload-id" };
    if (command.constructor.name === "ListPartsCommand") return { Parts: [{ PartNumber: 1, ETag: '"part-etag"', Size: 5 }], IsTruncated: false };
    if (command.constructor.name === "HeadObjectCommand") return { ContentLength: 5, ContentType: "text/plain" };
    return {};
  } };
  const signedCommands = [];
  const storage = createR2Storage({ clientProvider: () => fakeClient, signer: async (_client, command) => { signedCommands.push(command); return "https://presigned.invalid/resource"; }, bucket: () => "private-test-bucket" });
  assert.equal(await storage.initiateMultipart({ objectKey: "uploads/test/uuid", mimeType: "text/plain" }), "mock-upload-id");
  assert.match(await storage.presignPart({ objectKey: "uploads/test/uuid", uploadId: "mock-upload-id", partNumber: 1 }), /^https:/);
  assert.equal((await storage.listParts({ objectKey: "uploads/test/uuid", uploadId: "mock-upload-id" }))[0].size, 5);
  await storage.completeMultipart({ objectKey: "uploads/test/uuid", uploadId: "mock-upload-id", parts: [{ partNumber: 1, etag: '"part-etag"' }] });
  await storage.abortMultipart({ objectKey: "uploads/test/uuid", uploadId: "mock-upload-id" });
  assert.equal((await storage.headObject("uploads/test/uuid")).size, 5);
  await storage.presignDownload({ objectKey: "uploads/test/uuid", filename: "sample.txt", mimeType: "text/plain" });
  await storage.deleteObject("uploads/test/uuid");
  assert.equal(signedCommands.length, 2);
  assert.equal(signedCommands[1].input.ResponseContentDisposition.includes("sample.txt"), true);
  assert.ok(seen.some((command) => command.constructor.name === "CompleteMultipartUploadCommand"));

  const failing = createR2Storage({ clientProvider: () => ({ send: async () => { throw { name: "AccessDenied", message: "private provider detail" }; } }), signer: async () => "unused", bucket: () => "private-test-bucket" });
  await assert.rejects(failing.headObject("key"), (error) => error.code === "STORAGE_UNAVAILABLE" && !error.message.includes("private provider detail"));
});
