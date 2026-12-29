import mongoose from "mongoose";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import DownloadEvent from "../sharing/download-event.model.js";
import ShareLink from "../sharing/share-link.model.js";
import User from "../users/user.model.js";
import Folder from "../folders/folder.model.js";
import { r2Storage } from "../uploads/r2-storage.service.js";
import File from "./file.model.js";
import { publicFile } from "../uploads/upload.service.js";

export { publicFile };

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function fileTypeMatch(type) {
  if (type === "image" || type === "video" || type === "audio") {
    return { mimeType: new RegExp(`^${type}/`, "i") };
  }
  if (type === "document") {
    return { $or: [
      { mimeType: /^application\/(pdf|msword|vnd\.|rtf)/i },
      { mimeType: /^text\//i },
    ] };
  }
  if (type === "other") {
    return { $nor: [
      { mimeType: /^(image|video|audio|text)\//i },
      { mimeType: /^application\/(pdf|msword|vnd\.|rtf)/i },
    ] };
  }
  return {};
}

async function requireUser(userId) {
  const user = await User.findById(userId).select("name email storageUsed storageReserved storageLimit");
  if (!user) throw new ApiError(401, "AUTH_UNAUTHORIZED", "Your session is no longer valid.");
  return user;
}

export async function getDashboardSummary(userId) {
  const [user, totalFiles, recentFiles, events] = await Promise.all([
    requireUser(userId),
    File.countDocuments({ userId, status: "ready" }),
    File.find({ userId, status: "ready" }).sort({ uploadDate: -1 }).limit(6),
    DownloadEvent.aggregate([
      { $match: { ownerId: new mongoose.Types.ObjectId(userId), type: { $in: ["grant_requested", "client_reported_complete"] } } },
      { $group: { _id: "$type", count: { $sum: 1 } } },
    ]),
  ]);
  const eventCounts = Object.fromEntries(events.map((item) => [item._id, item.count]));
  return {
    user: { id: String(user._id), name: user.name, email: user.email },
    totalFiles,
    storageUsed: user.storageUsed,
    storageReserved: user.storageReserved,
    storageLimit: user.storageLimit,
    storageAvailable: Math.max(user.storageLimit - user.storageUsed - user.storageReserved, 0),
    downloadGrants: eventCounts.grant_requested ?? 0,
    clientReportedDownloads: eventCounts.client_reported_complete ?? 0,
    recentFiles: recentFiles.map(publicFile),
  };
}

export async function listFiles(userId, filters) {
  const query = { userId, status: "ready" };
  if (filters.folderId !== undefined) query.folderId = filters.folderId ?? null;
  if (filters.search) query.originalName = new RegExp(escapeRegex(filters.search), "i");
  if (filters.type !== "all") Object.assign(query, fileTypeMatch(filters.type));

  const sortField = { name: "originalName", date: "uploadDate", size: "size" }[filters.sortBy];
  const sortDirection = filters.sortOrder === "asc" ? 1 : -1;
  const [items, total] = await Promise.all([
    File.find(query)
      .sort({ [sortField]: sortDirection, _id: sortDirection })
      .skip((filters.page - 1) * filters.pageSize)
      .limit(filters.pageSize),
    File.countDocuments(query),
  ]);

  return {
    files: items.map(publicFile),
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.ceil(total / filters.pageSize),
    },
  };
}

export async function listStarredFiles(userId, { page = 1, pageSize = 60 } = {}) {
  const query = { userId, status: "ready", isStarred: true };
  const [items, total] = await Promise.all([
    File.find(query).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize),
    File.countDocuments(query),
  ]);
  return { files: items.map(publicFile), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}

export async function setFileStarred(userId, fileId, isStarred) {
  const file = await File.findOneAndUpdate({ _id: fileId, userId, status: "ready" }, { $set: { isStarred } }, { returnDocument: "after" });
  if (!file) throw new ApiError(404, "FILE_NOT_FOUND", "File was not found.");
  return publicFile(file);
}

export async function listTrashedFiles(userId, requestedPage = 1) {
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const pageSize = 500;
  const filter = { userId, status: "trashed" };
  const [files, total] = await Promise.all([
    File.find(filter).sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize),
    File.countDocuments(filter),
  ]);
  return { files: files.map(publicFile), pagination: { page, totalPages: Math.ceil(total / pageSize), total } };
}

export async function findDuplicateCandidates(userId, { fileName, size, mimeType }) {
  const files = await File.find({
    userId, status: "ready", size, mimeType,
    originalName: new RegExp(`^${escapeRegex(fileName)}$`, "i"),
  }).sort({ uploadDate: -1 }).limit(10).select("_id originalName mimeType size folderId uploadDate");
  return files.map(publicFile);
}

export async function listDuplicateGroups(userId) {
  const groups = await File.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), status: "ready" } },
    { $group: { _id: { name: { $toLower: "$originalName" }, size: "$size", mimeType: "$mimeType" }, files: { $push: { id: { $toString: "$_id" }, originalName: "$originalName", mimeType: "$mimeType", size: "$size", folderId: { $toString: "$folderId" }, uploadDate: "$uploadDate" } }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $sort: { count: -1, "_id.name": 1 } },
    { $limit: 100 },
  ]);
  return { groups: groups.map((group) => ({ name: group.files[0]?.originalName ?? group._id.name, size: group._id.size, mimeType: group._id.mimeType, files: group.files.sort((a, b) => new Date(a.uploadDate) - new Date(b.uploadDate)) })) };
}

export async function moveFileToFolder(userId, fileId, folderId) {
  if (folderId) {
    const folder = await Folder.findOne({ _id: folderId, ownerId: userId });
    if (!folder) throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
  }
  const file = await File.findOneAndUpdate(
    { _id: fileId, userId, status: "ready" },
    { $set: { folderId: folderId ?? null } },
    { returnDocument: "after" },
  );
  if (!file) throw new ApiError(404, "FILE_NOT_FOUND", "File was not found.");
  return publicFile(file);
}

const previewableMime = /^(image\/(jpeg|png|gif|webp|avif|bmp)|application\/pdf|video\/[a-z0-9.+-]+|audio\/[a-z0-9.+-]+|text\/(plain|csv))$/i;

export function isPreviewableMimeType(mimeType) {
  return previewableMime.test(mimeType ?? "");
}

export async function issuePrivatePreview(userId, fileId) {
  const file = await getFile(userId, fileId);
  if (!isPreviewableMimeType(file.mimeType)) {
    throw new ApiError(415, "PREVIEW_UNSUPPORTED", "This file type is not supported in the browser preview.");
  }
  const object = await r2Storage.headObject(file.objectKey);
  if (object.size !== file.size) throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is temporarily unavailable.");
  const previewUrl = await r2Storage.presignPreview({ objectKey: file.objectKey, filename: file.originalName, mimeType: file.mimeType });
  return { previewUrl, expiresInSeconds: env.presignedUrlTtlSeconds, file: publicFile(file) };
}

export async function getFile(userId, fileId) {
  const file = await File.findOne({ _id: fileId, userId, status: "ready" });
  if (!file) throw new ApiError(404, "FILE_NOT_FOUND", "File was not found.");
  return file;
}

async function finalizeDeletion(userId, fileId) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const file = await File.findOne({ _id: fileId, userId }).session(session);
      if (!file) throw new ApiError(404, "FILE_NOT_FOUND", "File was not found.");
      if (file.status === "deleted") {
        result = { id: String(file._id), deleted: true };
        return;
      }
      if (file.status !== "deleting") throw new ApiError(409, "FILE_STATE_CONFLICT", "File is not ready to be deleted.");

      const user = await User.findOneAndUpdate(
        { _id: userId, storageUsed: { $gte: file.size } },
        { $inc: { storageUsed: -file.size } },
        { returnDocument: "after", session },
      );
      if (!user) throw new ApiError(500, "QUOTA_RECONCILIATION_REQUIRED", "Storage usage needs reconciliation.");

      file.status = "deleted";
      await file.save({ session });
      await ShareLink.updateMany(
        { fileId, ownerId: userId, isActive: true },
        { $set: { isActive: false, disabledAt: new Date() } },
        { session },
      );
      result = { id: String(file._id), deleted: true };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function deleteFile(userId, fileId) {
  await ShareLink.updateMany({ fileId, ownerId: userId, isActive: true }, { $set: { isActive: false, disabledAt: new Date() } });
  const file = await File.findOneAndUpdate({ _id: fileId, userId, status: "ready" }, { $set: { status: "trashed", isStarred: false } }, { returnDocument: "after" });
  if (!file) {
    const exists = await File.exists({ _id: fileId, userId, status: "trashed" });
    if (exists) return { id: String(fileId), trashed: true };
    throw new ApiError(409, "FILE_STATE_CONFLICT", "File cannot be moved to Trash while its upload is in progress.");
  }
  return { id: String(file._id), trashed: true };
}

export async function restoreFile(userId, fileId) {
  const trashed = await File.findOne({ _id: fileId, userId, status: "trashed" });
  if (!trashed) throw new ApiError(404, "TRASH_ITEM_NOT_FOUND", "Trashed file was not found.");
  const storedObject = await r2Storage.headObject(trashed.objectKey);
  if (storedObject.size !== trashed.size) throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is temporarily unavailable.");
  const file = await File.findOneAndUpdate({ _id: fileId, userId, status: "trashed" }, { $set: { status: "ready" } }, { returnDocument: "after" });
  if (!file) throw new ApiError(404, "TRASH_ITEM_NOT_FOUND", "Trashed file was not found.");
  return publicFile(file);
}

export async function permanentlyDeleteFile(userId, fileId) {
  let file = await File.findOne({ _id: fileId, userId });
  if (!file) throw new ApiError(404, "TRASH_ITEM_NOT_FOUND", "Trashed file was not found.");
  if (file.status === "deleted") return { id: String(file._id), deleted: true };
  if (file.status === "trashed") file = await File.findOneAndUpdate({ _id: fileId, userId, status: "trashed" }, { $set: { status: "deleting" } }, { returnDocument: "after" });
  if (!file || file.status !== "deleting") throw new ApiError(409, "FILE_STATE_CONFLICT", "Only files in Trash can be permanently deleted.");
  await r2Storage.deleteObject(file.objectKey);
  return finalizeDeletion(userId, fileId);
}

export async function issuePrivateDownload(userId, fileId, requestId) {
  const file = await getFile(userId, fileId);
  let downloadUrl;
  try {
    const object = await r2Storage.headObject(file.objectKey);
    if (object.size !== file.size) throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is temporarily unavailable.");
    downloadUrl = await r2Storage.presignDownload({
      objectKey: file.objectKey,
      filename: file.originalName,
      mimeType: file.mimeType,
    });
  } catch (error) {
    await DownloadEvent.create({ fileId: file._id, ownerId: userId, type: "grant_failed", requestId }).catch(() => {});
    throw error;
  }
  const grant = await DownloadEvent.create({
    fileId: file._id,
    ownerId: userId,
    type: "grant_requested",
    requestId,
  });
  return { downloadUrl, grantId: String(grant._id), expiresInSeconds: env.presignedUrlTtlSeconds, file: publicFile(file) };
}

export async function reportPrivateDownloadComplete(userId, fileId, grantId, requestId) {
  const grant = await DownloadEvent.findOne({
    _id: grantId,
    fileId,
    ownerId: userId,
    type: "grant_requested",
  });
  if (!grant) throw new ApiError(404, "DOWNLOAD_GRANT_NOT_FOUND", "Download grant was not found.");

  const existing = await DownloadEvent.findOne({ grantId: grant._id, type: "client_reported_complete" });
  if (existing) return { completed: true, alreadyRecorded: true };
  try {
    await DownloadEvent.create({
      fileId,
      ownerId: userId,
      grantId: grant._id,
      type: "client_reported_complete",
      requestId,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  return { completed: true, alreadyRecorded: false };
}

export async function getFileActivity(userId, fileId) {
  await getFile(userId, fileId);
  const [counts, recent] = await Promise.all([
    DownloadEvent.aggregate([
      { $match: { ownerId: new mongoose.Types.ObjectId(userId), fileId: new mongoose.Types.ObjectId(fileId) } },
      { $group: { _id: "$type", count: { $sum: 1 } } },
    ]),
    DownloadEvent.find({ ownerId: userId, fileId }).sort({ occurredAt: -1 }).limit(50).select("type occurredAt shareLinkId"),
  ]);
  return {
    grants: counts.find((item) => item._id === "grant_requested")?.count ?? 0,
    clientReportedCompletions: counts.find((item) => item._id === "client_reported_complete")?.count ?? 0,
    recent: recent.map((event) => ({ id: String(event._id), type: event.type, occurredAt: event.occurredAt, shareLinkId: event.shareLinkId ? String(event.shareLinkId) : null })),
  };
}

export async function getAnalytics(userId, days, topPage = 1) {
  const topPageSize = 20;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const ownerId = new mongoose.Types.ObjectId(userId);
  const [grouped, recentFiles] = await Promise.all([
    DownloadEvent.aggregate([
      { $match: { ownerId, occurredAt: { $gte: start }, type: { $in: ["grant_requested", "client_reported_complete"] } } },
      { $facet: {
        daily: [
          { $group: { _id: { date: { $dateToString: { format: "%Y-%m-%d", date: "$occurredAt", timezone: "UTC" } }, type: "$type" }, count: { $sum: 1 } } },
          { $sort: { "_id.date": 1 } },
        ],
        topFiles: [
          { $match: { type: "grant_requested" } },
          { $group: { _id: "$fileId", grants: { $sum: 1 } } },
          { $sort: { grants: -1, _id: 1 } },
          { $lookup: { from: File.collection.name, localField: "_id", foreignField: "_id", as: "file" } },
          { $unwind: "$file" },
          { $match: { "file.userId": ownerId, "file.status": "ready" } },
          { $skip: (topPage - 1) * topPageSize },
          { $limit: topPageSize + 1 },
          { $project: { _id: 0, fileId: { $toString: "$file._id" }, fileName: "$file.originalName", grants: 1 } },
        ],
      } },
    ]),
    File.find({ userId, status: "ready" }).sort({ uploadDate: -1 }).limit(8).select("originalName size mimeType uploadDate"),
  ]);

  const daily = new Map();
  for (const item of grouped[0]?.daily ?? []) {
    const value = daily.get(item._id.date) ?? { date: item._id.date, grants: 0, completions: 0 };
    if (item._id.type === "grant_requested") value.grants = item.count;
    if (item._id.type === "client_reported_complete") value.completions = item.count;
    daily.set(item._id.date, value);
  }
  return {
    days,
    daily: [...daily.values()],
    topFiles: (grouped[0]?.topFiles ?? []).slice(0, topPageSize),
    topFilesHasMore: (grouped[0]?.topFiles?.length ?? 0) > topPageSize,
    recentUploads: recentFiles.map((file) => ({ name: file.originalName, size: file.size, mimeType: file.mimeType, uploadDate: file.uploadDate })),
  };
}

export async function reconcileDeletingFiles(limit = 100) {
  const files = await File.find({ status: "deleting" }).limit(limit).select("_id userId objectKey");
  let reconciled = 0;
  for (const file of files) {
    try {
      await r2Storage.deleteObject(file.objectKey);
      await finalizeDeletion(String(file.userId), String(file._id));
      reconciled += 1;
    } catch (error) {
      console.warn("File deletion reconciliation deferred", String(file._id), error.code ?? error.name ?? "Error");
    }
  }
  return reconciled;
}
