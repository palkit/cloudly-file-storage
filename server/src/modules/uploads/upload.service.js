import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import File from "../files/file.model.js";
import Folder from "../folders/folder.model.js";
import User from "../users/user.model.js";
import { r2Storage } from "./r2-storage.service.js";
import UploadSession from "./upload-session.model.js";

function expectedPartCount(fileSize, chunkSize) {
  return Math.ceil(fileSize / chunkSize);
}

function publicUploadSession(upload) {
  return {
    id: String(upload._id),
    fileId: String(upload.fileId),
    fileName: upload.fileName,
    fileSize: upload.fileSize,
    folderId: upload.folderId ? String(upload.folderId) : null,
    chunkSize: upload.chunkSize,
    status: upload.status,
    uploadedParts: upload.uploadedParts.map(({ partNumber, etag, size, updatedAt }) => ({ partNumber, etag, size, updatedAt })),
    expiresAt: upload.expiresAt,
    createdAt: upload.createdAt,
    updatedAt: upload.updatedAt,
  };
}

export function publicFile(file) {
  return {
    id: String(file._id),
    originalName: file.originalName,
    mimeType: file.mimeType,
    size: file.size,
    status: file.status,
    isStarred: Boolean(file.isStarred),
    folderId: file.folderId ? String(file.folderId) : null,
    uploadDate: file.uploadDate,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
  };
}

async function runTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

async function createReservedUpload(userId, input, idempotencyKey) {
  const objectKey = `uploads/${userId}/${randomUUID()}`;
  const expiresAt = new Date(Date.now() + env.uploadSessionTtlHours * 60 * 60 * 1000);

  return runTransaction(async (transaction) => {
    if (input.folderId) {
      const folder = await Folder.findOne({ _id: input.folderId, ownerId: userId }).session(transaction);
      if (!folder) throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
    }
    if (idempotencyKey) {
      const existing = await UploadSession.findOne({ userId, idempotencyKey }).select("+idempotencyKey").session(transaction);
      if (existing) return { upload: existing, isNew: false };
    }
    const user = await User.findOneAndUpdate(
      {
        _id: userId,
        $expr: {
          $lte: [
            { $add: ["$storageUsed", "$storageReserved", input.size] },
            "$storageLimit",
          ],
        },
      },
      { $inc: { storageReserved: input.size } },
      { returnDocument: "after", session: transaction },
    );

    if (!user) {
      const exists = await User.exists({ _id: userId }).session(transaction);
      if (!exists) throw new ApiError(401, "AUTH_UNAUTHORIZED", "Your session is no longer valid.");
      throw new ApiError(413, "STORAGE_QUOTA_EXCEEDED", "This file exceeds the storage available in your account.");
    }

    const file = new File({
      userId,
      originalName: input.fileName,
      objectKey,
      mimeType: input.mimeType,
      folderId: input.folderId ?? null,
      size: input.size,
      status: "uploading",
    });
    await file.save({ session: transaction });

    const upload = new UploadSession({
      userId,
      fileId: file._id,
      objectKey,
      fileName: input.fileName,
      folderId: input.folderId ?? null,
      fileSize: input.size,
      chunkSize: env.uploadChunkSizeBytes,
      status: "initiating",
      idempotencyKey: idempotencyKey ?? null,
      reservationState: "reserved",
      expiresAt,
    });
    await upload.save({ session: transaction });

    return { upload, isNew: true };
  });
}

async function releaseReservation(upload, status, failureCode = null) {
  return runTransaction(async (transaction) => {
    const current = await UploadSession.findOne({ _id: upload._id, userId: upload.userId }).session(transaction);
    if (!current || current.reservationState !== "reserved") return current;

    const user = await User.findOneAndUpdate(
      { _id: upload.userId, storageReserved: { $gte: current.fileSize } },
      { $inc: { storageReserved: -current.fileSize } },
      { returnDocument: "after", session: transaction },
    );
    if (!user) throw new ApiError(500, "QUOTA_RECONCILIATION_REQUIRED", "Upload quota needs reconciliation.");

    await File.updateOne(
      { _id: current.fileId, userId: upload.userId, status: { $in: ["uploading", "processing"] } },
      { $set: { status: "failed" } },
      { session: transaction },
    );
    current.status = status;
    current.reservationState = "released";
    current.failureCode = failureCode;
    await current.save({ session: transaction });
    return current;
  });
}

async function getOwnedUpload(userId, sessionId) {
  const upload = await UploadSession.findOne({ _id: sessionId, userId });
  if (!upload) throw new ApiError(404, "UPLOAD_NOT_FOUND", "Upload session was not found.");
  return upload;
}

async function updatePartSnapshot(upload, parts) {
  await UploadSession.updateOne(
    { _id: upload._id, userId: upload.userId, status: "active" },
    { $set: { uploadedParts: parts } },
  );
}

function assertCompletePartSet(upload, parts) {
  const expectedCount = expectedPartCount(upload.fileSize, upload.chunkSize);
  if (parts.length !== expectedCount) {
    throw new ApiError(409, "UPLOAD_INCOMPLETE", "All file parts must finish uploading before completion.");
  }

  const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  for (let index = 0; index < expectedCount; index += 1) {
    const part = sorted[index];
    const expectedSize = Math.min(upload.chunkSize, upload.fileSize - index * upload.chunkSize);
    if (part.partNumber !== index + 1 || !part.etag || part.size !== expectedSize) {
      throw new ApiError(409, "UPLOAD_PARTS_INVALID", "Uploaded parts do not match the expected file layout.");
    }
  }
  return sorted;
}

async function finalizeCompletedUpload(upload, objectMetadata) {
  if (objectMetadata.size !== upload.fileSize) {
    throw new ApiError(409, "UPLOAD_SIZE_MISMATCH", "Stored file size does not match the upload session.");
  }

  return runTransaction(async (transaction) => {
    const current = await UploadSession.findOne({ _id: upload._id, userId: upload.userId }).session(transaction);
    if (current?.status === "completed" && current.reservationState === "converted") {
      const existingFile = await File.findOne({ _id: current.fileId, userId: upload.userId }).session(transaction);
      if (!existingFile) throw new ApiError(500, "UPLOAD_RECONCILIATION_REQUIRED", "Completed upload metadata needs reconciliation.");
      return publicFile(existingFile);
    }
    if (!current || current.status !== "completing" || current.reservationState !== "reserved") {
      throw new ApiError(409, "UPLOAD_STATE_CONFLICT", "Upload session is not ready to finalize.");
    }

    const file = await File.findOneAndUpdate(
      { _id: current.fileId, userId: upload.userId, status: "uploading" },
      {
        $set: {
          status: "ready",
          size: objectMetadata.size,
          mimeType: objectMetadata.mimeType || "application/octet-stream",
          uploadDate: new Date(),
        },
      },
      { returnDocument: "after", session: transaction },
    );
    if (!file) throw new ApiError(409, "UPLOAD_STATE_CONFLICT", "File metadata is not ready to finalize.");

    const user = await User.findOneAndUpdate(
      { _id: upload.userId, storageReserved: { $gte: current.fileSize } },
      { $inc: { storageReserved: -current.fileSize, storageUsed: objectMetadata.size } },
      { returnDocument: "after", session: transaction },
    );
    if (!user) throw new ApiError(500, "QUOTA_RECONCILIATION_REQUIRED", "Upload quota needs reconciliation.");

    current.status = "completed";
    current.reservationState = "converted";
    current.completedAt = new Date();
    current.uploadedParts = upload.uploadedParts;
    await current.save({ session: transaction });
    return publicFile(file);
  });
}

export async function startUpload(userId, input, idempotencyKey = null) {
  r2Storage.assertConfigured();
  let upload;
  let isNew;
  try {
    ({ upload, isNew } = await createReservedUpload(userId, input, idempotencyKey));
  } catch (error) {
    if (error.code !== 11000 || !idempotencyKey) throw error;
    upload = await UploadSession.findOne({ userId, idempotencyKey }).select("+idempotencyKey");
    if (!upload) throw error;
    isNew = false;
  }
  if (!isNew) {
    const existingFile = await File.findOne({ _id: upload.fileId, userId }).select("mimeType folderId");
    if (upload.fileName !== input.fileName || upload.fileSize !== input.size || existingFile?.mimeType !== input.mimeType || String(existingFile?.folderId ?? "") !== String(input.folderId ?? "")) {
      throw new ApiError(409, "IDEMPOTENCY_KEY_REUSED", "This upload request identifier was already used with different file details.");
    }
  }
  if (!isNew && (upload.status === "active" || upload.status === "completed")) return publicUploadSession(upload);
  if (!isNew && upload.status === "initiating") {
    throw new ApiError(409, "UPLOAD_STARTING", "This upload session is still starting. Retry shortly.");
  }
  if (!isNew) throw new ApiError(409, "UPLOAD_STATE_CONFLICT", "This upload start request is no longer active. Start a new upload.");
  let r2UploadId;
  try {
    r2UploadId = await r2Storage.initiateMultipart({ objectKey: upload.objectKey, mimeType: input.mimeType });
    const active = await UploadSession.findOneAndUpdate(
      { _id: upload._id, userId, status: "initiating", reservationState: "reserved" },
      { $set: { r2UploadId, status: "active" } },
      { returnDocument: "after" },
    );
    if (!active) throw new ApiError(409, "UPLOAD_STATE_CONFLICT", "Upload session could not be activated.");
    return publicUploadSession(active);
  } catch (error) {
    if (r2UploadId) await r2Storage.abortMultipart({ objectKey: upload.objectKey, uploadId: r2UploadId }).catch(() => {});
    await releaseReservation(upload, "failed", "INITIATION_FAILED").catch(() => {});
    throw error;
  }
}

export async function listUploadSessions(userId) {
  const uploads = await UploadSession.find({
    userId,
    status: { $in: ["initiating", "active", "completing"] },
  }).sort({ updatedAt: -1 });
  return uploads.map(publicUploadSession);
}

export async function getUploadSession(userId, sessionId) {
  return publicUploadSession(await getOwnedUpload(userId, sessionId));
}

export async function getUploadedParts(userId, sessionId) {
  let upload = await getOwnedUpload(userId, sessionId);
  if (upload.status === "completing") {
    try {
      await completeUpload(userId, sessionId);
      const completed = await getOwnedUpload(userId, sessionId);
      return completed.uploadedParts;
    } catch (error) {
      if (!["STORAGE_OBJECT_NOT_FOUND", "UPLOAD_INCOMPLETE", "UPLOAD_PARTS_INVALID"].includes(error.code)) throw error;
      upload = await getOwnedUpload(userId, sessionId);
      if (upload.status !== "completing" || !upload.r2UploadId) throw error;
      const parts = await r2Storage.listParts({ objectKey: upload.objectKey, uploadId: upload.r2UploadId });
      const expectedCount = expectedPartCount(upload.fileSize, upload.chunkSize);
      const completeSet = parts.length === expectedCount && parts.every((part, index) => {
        const expectedSize = Math.min(upload.chunkSize, upload.fileSize - index * upload.chunkSize);
        return part.partNumber === index + 1 && part.etag && part.size === expectedSize;
      });
      await UploadSession.updateOne(
        { _id: upload._id, userId, status: "completing" },
        { $set: { uploadedParts: parts, ...(completeSet ? {} : { status: "active" }) } },
      );
      return parts;
    }
  }
  if (upload.status !== "active" || !upload.r2UploadId) {
    if (upload.status === "completed") return upload.uploadedParts;
    throw new ApiError(409, "UPLOAD_NOT_ACTIVE", "Upload session is not active.");
  }
  const parts = await r2Storage.listParts({ objectKey: upload.objectKey, uploadId: upload.r2UploadId });
  await updatePartSnapshot(upload, parts);
  return parts;
}

export async function createPartUrls(userId, sessionId, partNumbers) {
  const upload = await getOwnedUpload(userId, sessionId);
  if (upload.status !== "active" || !upload.r2UploadId) {
    throw new ApiError(409, "UPLOAD_NOT_ACTIVE", "Upload session is not active.");
  }
  if (upload.expiresAt && upload.expiresAt <= new Date()) {
    throw new ApiError(410, "UPLOAD_EXPIRED", "Upload session has expired.");
  }
  const totalParts = expectedPartCount(upload.fileSize, upload.chunkSize);
  if (partNumbers.some((partNumber) => partNumber > totalParts)) {
    throw new ApiError(400, "PART_NUMBERS_INVALID", "One or more part numbers are invalid.");
  }

  const urls = await Promise.all(partNumbers.map(async (partNumber) => ({
    partNumber,
    uploadUrl: await r2Storage.presignPart({
      objectKey: upload.objectKey,
      uploadId: upload.r2UploadId,
      partNumber,
    }),
  })));
  return { urls, expiresInSeconds: env.presignedUrlTtlSeconds };
}

export async function completeUpload(userId, sessionId) {
  let upload = await getOwnedUpload(userId, sessionId);
  if (upload.status === "completed") {
    const existingFile = await File.findOne({ _id: upload.fileId, userId, status: "ready" });
    if (!existingFile) throw new ApiError(500, "UPLOAD_RECONCILIATION_REQUIRED", "Completed upload metadata needs reconciliation.");
    return publicFile(existingFile);
  }
  if (!["active", "completing"].includes(upload.status) || !upload.r2UploadId) {
    throw new ApiError(409, "UPLOAD_NOT_ACTIVE", "Upload session cannot be completed in its current state.");
  }

  if (upload.status === "completing") {
    try {
      const existingObject = await r2Storage.headObject(upload.objectKey);
      return finalizeCompletedUpload(upload, existingObject);
    } catch (error) {
      if (error.code !== "STORAGE_OBJECT_NOT_FOUND") throw error;
    }
  }

  const parts = assertCompletePartSet(upload, await r2Storage.listParts({
    objectKey: upload.objectKey,
    uploadId: upload.r2UploadId,
  }));

  if (upload.status === "active") {
    const claimed = await UploadSession.findOneAndUpdate(
      { _id: upload._id, userId, status: "active", reservationState: "reserved" },
      { $set: { status: "completing", uploadedParts: parts } },
      { returnDocument: "after" },
    );
    if (!claimed) {
      upload = await getOwnedUpload(userId, sessionId);
      if (upload.status === "completed") return completeUpload(userId, sessionId);
      throw new ApiError(409, "UPLOAD_COMPLETION_IN_PROGRESS", "Upload completion is already in progress.");
    }
    upload = claimed;
  } else {
    upload.uploadedParts = parts;
    await upload.save();
  }

  let metadata;
  try {
    await r2Storage.completeMultipart({ objectKey: upload.objectKey, uploadId: upload.r2UploadId, parts });
    metadata = await r2Storage.headObject(upload.objectKey);
  } catch (error) {
    if (error.code !== "UPLOAD_NOT_FOUND") throw error;
    metadata = await r2Storage.headObject(upload.objectKey);
  }
  return finalizeCompletedUpload(upload, metadata);
}

export async function abortUpload(userId, sessionId) {
  const upload = await getOwnedUpload(userId, sessionId);
  if (upload.status === "completed" || upload.reservationState === "converted") {
    throw new ApiError(409, "UPLOAD_ALREADY_COMPLETED", "A completed file cannot be cancelled as an upload.");
  }
  if (upload.status === "aborted" || upload.status === "expired" || upload.reservationState === "released") {
    return { id: String(upload._id), status: upload.status };
  }

  if (upload.status !== "aborting") {
    const claiming = await UploadSession.findOneAndUpdate(
      { _id: upload._id, userId, status: { $in: ["initiating", "active"] }, reservationState: "reserved" },
      { $set: { status: "aborting" } },
      { returnDocument: "after" },
    );
    if (!claiming) {
      const latest = await getOwnedUpload(userId, sessionId);
      if (latest.status === "aborted" || latest.reservationState === "released") return { id: String(latest._id), status: latest.status };
      throw new ApiError(409, "UPLOAD_STATE_CONFLICT", "Upload session cannot be cancelled in its current state.");
    }
  }

  if (upload.r2UploadId) {
    try {
      await r2Storage.abortMultipart({ objectKey: upload.objectKey, uploadId: upload.r2UploadId });
    } catch (error) {
      if (error.code !== "UPLOAD_NOT_FOUND") throw error;
    }
  }

  const finished = await runTransaction(async (transaction) => {
    const current = await UploadSession.findOne({ _id: upload._id, userId, status: "aborting" }).session(transaction);
    if (!current) return getOwnedUpload(userId, sessionId);
    if (current.reservationState === "reserved") {
      const user = await User.findOneAndUpdate(
        { _id: userId, storageReserved: { $gte: current.fileSize } },
        { $inc: { storageReserved: -current.fileSize } },
        { returnDocument: "after", session: transaction },
      );
      if (!user) throw new ApiError(500, "QUOTA_RECONCILIATION_REQUIRED", "Upload quota needs reconciliation.");
      await File.updateOne({ _id: current.fileId, userId, status: "uploading" }, { $set: { status: "failed" } }, { session: transaction });
      current.reservationState = "released";
    }
    current.status = "aborted";
    await current.save({ session: transaction });
    return current;
  });
  return { id: String(finished._id), status: finished.status };
}

export async function cleanupExpiredUploads(limit = 100) {
  const expired = await UploadSession.find({
    status: { $in: ["initiating", "active", "aborting"] },
    expiresAt: { $lte: new Date() },
  }).limit(limit);
  let cleaned = 0;
  for (const upload of expired) {
    try {
      await abortUpload(String(upload.userId), String(upload._id));
      await UploadSession.updateOne({ _id: upload._id, status: "aborted" }, { $set: { status: "expired" } });
      cleaned += 1;
    } catch (error) {
      console.warn("Expired upload cleanup deferred", String(upload._id), error.code ?? error.name ?? "Error");
    }
  }
  return cleaned;
}

export async function reconcileAbortingUploads(limit = 100) {
  const uploads = await UploadSession.find({ status: "aborting" }).limit(limit).select("_id userId");
  let reconciled = 0;
  for (const upload of uploads) {
    try {
      await abortUpload(String(upload.userId), String(upload._id));
      reconciled += 1;
    } catch (error) {
      console.warn("Upload abort reconciliation deferred", String(upload._id), error.code ?? error.name ?? "Error");
    }
  }
  return reconciled;
}

export async function reconcileCompletingUploads(limit = 100) {
  const uploads = await UploadSession.find({ status: "completing" }).limit(limit).select("_id userId");
  let reconciled = 0;
  for (const upload of uploads) {
    try {
      await completeUpload(String(upload.userId), String(upload._id));
      reconciled += 1;
    } catch (error) {
      console.warn("Upload completion reconciliation deferred", String(upload._id), error.code ?? error.name ?? "Error");
    }
  }
  return reconciled;
}

export async function reconcileQuotaCounters(limit = 100) {
  const users = await User.find({}).limit(limit).select("_id storageUsed storageReserved");
  let repaired = 0;
  for (const user of users) {
    try {
      const result = await runTransaction(async (transaction) => {
        const current = await User.findById(user._id).session(transaction);
        if (!current) return false;
        const [used] = await File.aggregate([
          { $match: { userId: current._id, status: { $in: ["ready", "trashed", "deleting"] } } },
          { $group: { _id: null, bytes: { $sum: "$size" } } },
        ]).session(transaction);
        const [reserved] = await UploadSession.aggregate([
          { $match: { userId: current._id, reservationState: "reserved" } },
          { $group: { _id: null, bytes: { $sum: "$fileSize" } } },
        ]).session(transaction);
        const storageUsed = used?.bytes ?? 0;
        const storageReserved = reserved?.bytes ?? 0;
        if (current.storageUsed === storageUsed && current.storageReserved === storageReserved) return false;
        current.storageUsed = storageUsed;
        current.storageReserved = storageReserved;
        await current.save({ session: transaction });
        return true;
      });
      if (result) repaired += 1;
    } catch (error) {
      console.warn("Quota reconciliation deferred", String(user._id), error.code ?? error.name ?? "Error");
    }
  }
  return repaired;
}
