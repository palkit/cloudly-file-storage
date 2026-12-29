import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { env } from "../src/config/env.js";
import { ApiError } from "../src/utils/api-error.js";
import { r2Storage } from "../src/modules/uploads/r2-storage.service.js";
import UploadSession from "../src/modules/uploads/upload-session.model.js";
import File from "../src/modules/files/file.model.js";
import User from "../src/modules/users/user.model.js";
import ShareLink from "../src/modules/sharing/share-link.model.js";
import DownloadEvent from "../src/modules/sharing/download-event.model.js";
import { startUpload, getUploadedParts, createPartUrls, completeUpload, abortUpload, cleanupExpiredUploads, reconcileQuotaCounters } from "../src/modules/uploads/upload.service.js";
import { issuePrivateDownload, reportPrivateDownloadComplete, deleteFile, reconcileDeletingFiles } from "../src/modules/files/file.service.js";
import { createShareLink, getPublicShare, createSharedDownload, reportSharedDownloadComplete, revokeShareLink } from "../src/modules/sharing/sharing.service.js";

if (!env.mongoUri) {
  console.info("Cloudly mocked-R2 integration verification skipped: MONGODB_URI is not configured.");
  process.exit(0);
}

const originals = Object.fromEntries(Object.keys(r2Storage).map((key) => [key, r2Storage[key]]));
const mockedParts = new Map();
const mockedObjects = new Map();
const uploadKeys = new Map();
r2Storage.assertConfigured = () => {};
r2Storage.initiateMultipart = async ({ objectKey }) => {
  const id = `mock-${randomUUID()}`;
  mockedParts.set(id, []);
  uploadKeys.set(id, objectKey);
  return id;
};
r2Storage.presignPart = async () => "https://r2-mock.invalid/presigned-part";
r2Storage.listParts = async ({ uploadId }) => [...(mockedParts.get(uploadId) ?? [])];
r2Storage.completeMultipart = async ({ objectKey, uploadId }) => {
  const size = (mockedParts.get(uploadId) ?? []).reduce((total, part) => total + part.size, 0);
  mockedObjects.set(objectKey, { size, mimeType: "application/octet-stream" });
  mockedParts.delete(uploadId);
  return {};
};
r2Storage.abortMultipart = async ({ uploadId }) => { mockedParts.delete(uploadId); };
r2Storage.headObject = async (objectKey) => {
  const object = mockedObjects.get(objectKey);
  if (!object) throw new ApiError(404, "STORAGE_OBJECT_NOT_FOUND", "The stored file could not be found.");
  return { ...object, etag: "mock-etag" };
};
r2Storage.presignDownload = async () => "https://r2-mock.invalid/presigned-download";
r2Storage.deleteObject = async (objectKey) => { mockedObjects.delete(objectKey); };

let user;
let otherUser;
try {
  await mongoose.connect(env.mongoUri);
  await Promise.all([User.init(), File.init(), UploadSession.init(), ShareLink.init(), DownloadEvent.init()]);
  const nonce = randomUUID();
  user = await User.create({ name: "Cloudly Verification", email: `cloudly-verify-${nonce}@example.invalid`, passwordHash: await bcrypt.hash(randomUUID(), 4), storageLimit: 10_000_000 });
  otherUser = await User.create({ name: "Cloudly Other User", email: `cloudly-other-${nonce}@example.invalid`, passwordHash: await bcrypt.hash(randomUUID(), 4), storageLimit: 10_000_000 });
  const userId = String(user._id);

  const upload = await startUpload(userId, { fileName: "mock-file.bin", size: 1024, mimeType: "application/octet-stream" });
  assert.equal((await User.findById(user._id)).storageReserved, 1024, "initiation reserves quota");
  const stored = await UploadSession.findById(upload.id);
  mockedParts.set(stored.r2UploadId, [{ partNumber: 1, etag: '"mock-part-etag"', size: 1024, updatedAt: new Date() }]);
  assert.equal((await getUploadedParts(userId, upload.id))[0].size, 1024, "resume reconciles R2 ListParts");
  assert.equal((await createPartUrls(userId, upload.id, [1])).urls.length, 1, "part URL generation uses the owned session");
  await assert.rejects(createPartUrls(userId, upload.id, [2]), { code: "PART_NUMBERS_INVALID" });
  const readyFile = await completeUpload(userId, upload.id);
  await completeUpload(userId, upload.id);
  let quota = await User.findById(user._id);
  assert.equal(quota.storageUsed, 1024, "duplicate completion converts reservation once");
  assert.equal(quota.storageReserved, 0);
  await assert.rejects(issuePrivateDownload(String(otherUser._id), readyFile.id, "mock-foreign-download"), { code: "FILE_NOT_FOUND" }, "private download enforces owner scope");
  await assert.rejects(getUploadedParts(String(otherUser._id), upload.id), { code: "UPLOAD_NOT_FOUND" }, "upload session lookup enforces owner scope");
  await assert.rejects(deleteFile(String(otherUser._id), readyFile.id), { code: "FILE_NOT_FOUND" }, "file delete enforces owner scope");
  await User.updateOne({ _id: user._id }, { $set: { storageUsed: 12, storageReserved: 34 } });
  assert.equal(await reconcileQuotaCounters(), 1, "scheduled quota reconciliation repairs inconsistent counters");
  quota = await User.findById(user._id);
  assert.equal(quota.storageUsed, 1024);
  assert.equal(quota.storageReserved, 0);

  await User.updateOne({ _id: user._id }, { $set: { storageLimit: 3000 } });
  const concurrent = await Promise.allSettled([
    startUpload(userId, { fileName: "race-a.bin", size: 1500, mimeType: "application/octet-stream" }),
    startUpload(userId, { fileName: "race-b.bin", size: 1500, mimeType: "application/octet-stream" }),
  ]);
  const accepted = concurrent.filter((item) => item.status === "fulfilled");
  assert.equal(accepted.length, 1, "concurrent reservations cannot exceed quota");
  await abortUpload(userId, accepted[0].value.id);
  await abortUpload(userId, accepted[0].value.id);
  assert.equal((await User.findById(user._id)).storageReserved, 0, "abort releases quota once");

  const idempotencyKey = randomUUID();
  const firstIdempotentStart = await startUpload(userId, { fileName: "same-request.bin", size: 384, mimeType: "application/octet-stream" }, idempotencyKey);
  const repeatedIdempotentStart = await startUpload(userId, { fileName: "same-request.bin", size: 384, mimeType: "application/octet-stream" }, idempotencyKey);
  assert.equal(repeatedIdempotentStart.id, firstIdempotentStart.id, "repeated upload-start request returns the existing session");
  await assert.rejects(startUpload(userId, { fileName: "different.bin", size: 384, mimeType: "application/octet-stream" }, idempotencyKey), { code: "IDEMPOTENCY_KEY_REUSED" });
  assert.equal(await UploadSession.countDocuments({ userId, fileName: "same-request.bin" }), 1, "idempotent start does not create a duplicate file/session");
  await abortUpload(userId, firstIdempotentStart.id);

  const beforeInitiationFailure = await User.findById(user._id).then((item) => item.storageReserved);
  r2Storage.initiateMultipart = async () => { throw new ApiError(502, "STORAGE_OPERATION_FAILED", "mock storage failure"); };
  await assert.rejects(startUpload(userId, { fileName: "fail.bin", size: 256, mimeType: "application/octet-stream" }));
  r2Storage.initiateMultipart = originals.initiateMultipart;
  assert.equal((await User.findById(user._id)).storageReserved, beforeInitiationFailure, "initiation failure releases quota");

  const expiring = await startUpload(userId, { fileName: "expire.bin", size: 256, mimeType: "application/octet-stream" });
  await UploadSession.updateOne({ _id: expiring.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal(await cleanupExpiredUploads(), 1, "expired upload is aborted and released");
  assert.equal((await UploadSession.findById(expiring.id)).status, "expired");
  assert.equal((await User.findById(user._id)).storageReserved, 0);

  const privateGrant = await issuePrivateDownload(userId, readyFile.id, "mock-private-grant");
  await reportPrivateDownloadComplete(userId, readyFile.id, privateGrant.grantId, "mock-private-complete");
  await reportPrivateDownloadComplete(userId, readyFile.id, privateGrant.grantId, "mock-private-complete-again");
  assert.equal(await DownloadEvent.countDocuments({ grantId: privateGrant.grantId, type: "client_reported_complete" }), 1, "private completion reporting is idempotent");

  const protectedShare = await createShareLink(userId, readyFile.id, { password: "mock-password-123", expiresAt: null, maxDownloads: 1 });
  assert.equal((await getPublicShare(protectedShare.token)).passwordRequired, true);
  await assert.rejects(createSharedDownload(protectedShare.token, "wrong-password", "mock-wrong-password"), { code: "SHARE_ACCESS_DENIED" });
  const sharedGrant = await createSharedDownload(protectedShare.token, "mock-password-123", "mock-share-grant");
  await reportSharedDownloadComplete(protectedShare.token, sharedGrant.grantId, "mock-share-complete");
  await assert.rejects(getPublicShare(protectedShare.token), { code: "SHARE_UNAVAILABLE" }, "one-time link blocks subsequent grants");
  const revoked = await createShareLink(userId, readyFile.id, { password: null, expiresAt: null, maxDownloads: null });
  await revokeShareLink(userId, revoked.id);
  await assert.rejects(getPublicShare(revoked.token), { code: "SHARE_UNAVAILABLE" }, "revoked link is unavailable");
  const expired = await createShareLink(userId, readyFile.id, { password: null, expiresAt: new Date(Date.now() - 1000), maxDownloads: null });
  await assert.rejects(getPublicShare(expired.token), { code: "SHARE_UNAVAILABLE" }, "expired link is unavailable");

  const failedShare = await createShareLink(userId, readyFile.id, { password: null, expiresAt: null, maxDownloads: null });
  r2Storage.presignDownload = async () => { throw new ApiError(502, "STORAGE_OPERATION_FAILED", "mock signer failure"); };
  await assert.rejects(createSharedDownload(failedShare.token, undefined, "mock-storage-failure"));
  await assert.rejects(issuePrivateDownload(userId, readyFile.id, "mock-private-storage-failure"));
  r2Storage.presignDownload = originals.presignDownload;
  assert.equal((await ShareLink.findById(failedShare.id)).downloadCount, 0, "failed presign does not consume a download grant");
  assert.equal(await DownloadEvent.countDocuments({ ownerId: user._id, type: "grant_failed" }), 2, "failed storage grants are recorded separately");

  const deleteObject = r2Storage.deleteObject;
  let failDeleteOnce = true;
  r2Storage.deleteObject = async (objectKey) => {
    if (failDeleteOnce) { failDeleteOnce = false; throw new ApiError(502, "STORAGE_OPERATION_FAILED", "mock deletion failure"); }
    return deleteObject(objectKey);
  };
  await assert.rejects(deleteFile(userId, readyFile.id));
  assert.equal((await File.findById(readyFile.id)).status, "deleting", "failed deletion retains retry state");
  assert.equal(await reconcileDeletingFiles(), 1, "deletion reconciliation retries the object operation");
  await deleteFile(userId, readyFile.id);
  assert.equal((await User.findById(user._id)).storageUsed, 0, "successful deletion reduces used quota once");
  assert.equal((await File.findById(readyFile.id)).status, "deleted");

  console.info("Cloudly mocked-R2 verification passed: quota races, upload lifecycle, reconciliation, deletion, grants, sharing, expiry, revocation, and storage failures.");
} finally {
  if (user) {
    const userId = user._id;
    const files = await File.find({ userId }).select("objectKey").lean().catch(() => []);
    for (const file of files) mockedObjects.delete(file.objectKey);
    await Promise.all([
      UploadSession.deleteMany({ userId }), File.deleteMany({ userId }), ShareLink.deleteMany({ ownerId: userId }),
      DownloadEvent.deleteMany({ ownerId: userId }), User.deleteOne({ _id: userId }),
    ]).catch(() => {});
  }
  if (otherUser) await User.deleteOne({ _id: otherUser._id }).catch(() => {});
  for (const [key, method] of Object.entries(originals)) r2Storage[key] = method;
  await mongoose.disconnect();
}
