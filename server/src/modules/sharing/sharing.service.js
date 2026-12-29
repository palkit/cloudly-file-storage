import bcrypt from "bcrypt";
import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import DownloadEvent from "./download-event.model.js";
import ShareLink from "./share-link.model.js";
import File from "../files/file.model.js";
import { isPreviewableMimeType, publicFile } from "../files/file.service.js";
import Folder from "../folders/folder.model.js";
import { folderAncestors, getFolderDownloadManifest, publicFolder } from "../folders/folder.service.js";
import { isWithinFolderScope } from "../folders/folder.policy.js";
import { r2Storage } from "../uploads/r2-storage.service.js";
import { validateShareToken } from "./sharing.validation.js";

const PASSWORD_HASH_ROUNDS = 12;

function digestToken(token) { return createHash("sha256").update(token).digest("hex"); }

function publicShare(link) {
  return {
    id: String(link._id),
    resourceType: link.resourceType ?? "file",
    fileId: link.fileId ? String(link.fileId) : null,
    folderId: link.folderId ? String(link.folderId) : null,
    isActive: link.isActive,
    passwordProtected: Boolean(link.passwordHash),
    expiresAt: link.expiresAt,
    downloadCount: link.downloadCount,
    maxDownloads: link.maxDownloads,
    createdAt: link.createdAt,
  };
}

function shareUnavailable() { return new ApiError(404, "SHARE_UNAVAILABLE", "This share link is unavailable."); }

export function isShareAccessible(link, now = new Date()) {
  return Boolean(link && link.isActive && (!link.expiresAt || link.expiresAt > now) && (link.maxDownloads === null || link.maxDownloads === undefined || link.downloadCount < link.maxDownloads));
}

async function findUsableShare(token) {
  const normalizedToken = validateShareToken(token);
  const link = await ShareLink.findOne({ tokenHash: digestToken(normalizedToken) }).select("+passwordHash");
  if (!isShareAccessible(link)) throw shareUnavailable();
  if ((link.resourceType ?? "file") === "folder") {
    const folder = await Folder.findOne({ _id: link.folderId, ownerId: link.ownerId });
    if (!folder) throw shareUnavailable();
    return { link, folder };
  }
  const file = await File.findOne({ _id: link.fileId, userId: link.ownerId, status: "ready" });
  if (!file) throw shareUnavailable();
  return { link, file };
}

async function assertPassword(link, password) {
  if (!link.passwordHash) return;
  const matches = typeof password === "string" && await bcrypt.compare(password, link.passwordHash);
  if (!matches) throw new ApiError(403, "SHARE_ACCESS_DENIED", "This link is unavailable or the password is incorrect.");
}

async function getSharedFile(link, fileId) {
  if ((link.resourceType ?? "file") === "file") {
    if (fileId && String(fileId) !== String(link.fileId)) throw shareUnavailable();
    const file = await File.findOne({ _id: link.fileId, userId: link.ownerId, status: "ready" });
    if (!file) throw shareUnavailable();
    return file;
  }
  if (!fileId || !mongoose.isValidObjectId(fileId)) throw shareUnavailable();
  const file = await File.findOne({ _id: fileId, userId: link.ownerId, status: "ready" });
  if (!file || !file.folderId) throw shareUnavailable();
  try {
    const ancestors = await folderAncestors(link.ownerId, file.folderId);
    if (!isWithinFolderScope(file.folderId, link.folderId, ancestors)) throw shareUnavailable();
  } catch { throw shareUnavailable(); }
  return file;
}

export async function createShareLink(ownerId, fileId, input) {
  const file = await File.findOne({ _id: fileId, userId: ownerId, status: "ready" });
  if (!file) throw new ApiError(404, "FILE_NOT_FOUND", "File was not found.");
  const token = randomBytes(32).toString("base64url");
  const passwordHash = input.password ? await bcrypt.hash(input.password, PASSWORD_HASH_ROUNDS) : null;
  const link = await ShareLink.create({ resourceType: "file", fileId, ownerId, tokenHash: digestToken(token), passwordHash, expiresAt: input.expiresAt, maxDownloads: input.maxDownloads });
  return { ...publicShare(link), token };
}

export async function createFolderShareLink(ownerId, folderId, input) {
  const folder = await Folder.findOne({ _id: folderId, ownerId });
  if (!folder) throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
  const token = randomBytes(32).toString("base64url");
  const passwordHash = input.password ? await bcrypt.hash(input.password, PASSWORD_HASH_ROUNDS) : null;
  const link = await ShareLink.create({ resourceType: "folder", folderId, ownerId, tokenHash: digestToken(token), passwordHash, expiresAt: input.expiresAt, maxDownloads: input.maxDownloads });
  return { ...publicShare(link), token };
}

export async function listShareLinks(ownerId, fileId) {
  const file = await File.findOne({ _id: fileId, userId: ownerId });
  if (!file) throw new ApiError(404, "FILE_NOT_FOUND", "File was not found.");
  const links = await ShareLink.find({ ownerId, fileId }).sort({ createdAt: -1 });
  return links.map(publicShare);
}

export async function listFolderShareLinks(ownerId, folderId) {
  const folder = await Folder.findOne({ _id: folderId, ownerId });
  if (!folder) throw new ApiError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
  const links = await ShareLink.find({ ownerId, folderId, resourceType: "folder" }).sort({ createdAt: -1 });
  return links.map(publicShare);
}

export async function listOwnedShareLinks(ownerId, { page = 1, pageSize = 20 } = {}) {
  const query = { ownerId };
  const [links, total] = await Promise.all([
    ShareLink.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize),
    ShareLink.countDocuments(query),
  ]);
  const fileIds = links.filter((link) => (link.resourceType ?? "file") === "file" && link.fileId).map((link) => link.fileId);
  const folderIds = links.filter((link) => link.resourceType === "folder" && link.folderId).map((link) => link.folderId);
  const [files, folders] = await Promise.all([
    fileIds.length ? File.find({ _id: { $in: fileIds }, userId: ownerId, status: "ready" }).select("_id originalName") : [],
    folderIds.length ? Folder.find({ _id: { $in: folderIds }, ownerId }).select("_id name") : [],
  ]);
  const fileNames = new Map(files.map((file) => [String(file._id), file.originalName]));
  const folderNames = new Map(folders.map((folder) => [String(folder._id), folder.name]));
  const shares = links.map((link) => {
    const share = publicShare(link);
    const resourceName = share.resourceType === "folder"
      ? folderNames.get(share.folderId)
      : fileNames.get(share.fileId);
    return { ...share, resourceName: resourceName ?? (share.resourceType === "folder" ? "Folder no longer available" : "File no longer available"), resourceAvailable: Boolean(resourceName) };
  });
  return {
    shares,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function revokeShareLink(ownerId, shareId) {
  const link = await ShareLink.findOneAndUpdate({ _id: shareId, ownerId, isActive: true }, { $set: { isActive: false, disabledAt: new Date() } }, { returnDocument: "after" });
  if (!link) {
    const exists = await ShareLink.exists({ _id: shareId, ownerId });
    if (exists) return { id: String(shareId), isActive: false };
    throw new ApiError(404, "SHARE_NOT_FOUND", "Share link was not found.");
  }
  return { id: String(link._id), isActive: false };
}

export async function getPublicShare(token) {
  const { link, file, folder } = await findUsableShare(token);
  if (folder) return { resourceType: "folder", folder: { id: String(folder._id), name: folder.name }, passwordRequired: Boolean(link.passwordHash), expiresAt: link.expiresAt };
  return {
    resourceType: "file",
    file: { id: String(file._id), name: file.originalName, size: file.size, mimeType: file.mimeType, uploadDate: file.uploadDate },
    passwordRequired: Boolean(link.passwordHash),
    expiresAt: link.expiresAt,
  };
}

export async function getSharedFolderContents(token, folderId, password) {
  const { link, folder: rootFolder } = await findUsableShare(token);
  if ((link.resourceType ?? "file") !== "folder") throw shareUnavailable();
  await assertPassword(link, password);
  const currentId = folderId || String(rootFolder._id);
  let current;
  let breadcrumbs;
  try {
    const ancestors = await folderAncestors(link.ownerId, currentId);
    const sharedRootIndex = ancestors.findIndex((id) => id === String(rootFolder._id));
    if (sharedRootIndex < 0 || !isWithinFolderScope(currentId, rootFolder._id, ancestors)) throw shareUnavailable();
    breadcrumbs = ancestors.slice(0, sharedRootIndex + 1).reverse();
    current = await Folder.findOne({ _id: currentId, ownerId: link.ownerId });
  } catch { throw shareUnavailable(); }
  if (!current) throw shareUnavailable();
  const [folders, files, breadcrumbFolders] = await Promise.all([
    Folder.find({ ownerId: link.ownerId, parentId: current._id }).sort({ nameKey: 1 }),
    File.find({ userId: link.ownerId, folderId: current._id, status: "ready" }).sort({ originalName: 1 }),
    Folder.find({ _id: { $in: breadcrumbs }, ownerId: link.ownerId }).select("_id name"),
  ]);
  const byId = new Map(breadcrumbFolders.map((item) => [String(item._id), item]));
  return {
    folder: { id: String(current._id), name: current.name },
    breadcrumbs: breadcrumbs.map((id) => ({ id, name: byId.get(id)?.name ?? "Shared folder" })),
    folders: folders.map((item) => publicFolder(item)),
    files: files.map((item) => ({ id: String(item._id), originalName: item.originalName, mimeType: item.mimeType, size: item.size, uploadDate: item.uploadDate })),
  };
}

export async function getSharedFolderDownloadManifest(token, folderId, password) {
  const { link, folder: rootFolder } = await findUsableShare(token);
  if ((link.resourceType ?? "file") !== "folder") throw shareUnavailable();
  await assertPassword(link, password);
  const currentId = folderId || String(rootFolder._id);
  try {
    const ancestors = await folderAncestors(link.ownerId, currentId);
    if (!isWithinFolderScope(currentId, rootFolder._id, ancestors)) throw shareUnavailable();
  } catch { throw shareUnavailable(); }
  return getFolderDownloadManifest(link.ownerId, currentId);
}

export async function createSharedPreview(token, password, fileId) {
  const { link } = await findUsableShare(token);
  await assertPassword(link, password);
  const file = await getSharedFile(link, fileId);
  if (!isPreviewableMimeType(file.mimeType)) throw new ApiError(415, "PREVIEW_UNSUPPORTED", "This file type is not supported in the browser preview.");
  const object = await r2Storage.headObject(file.objectKey);
  if (object.size !== file.size) throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is temporarily unavailable.");
  const previewUrl = await r2Storage.presignPreview({ objectKey: file.objectKey, filename: file.originalName, mimeType: file.mimeType });
  return { previewUrl, expiresInSeconds: env.presignedUrlTtlSeconds, file: { id: String(file._id), originalName: file.originalName, mimeType: file.mimeType, size: file.size } };
}

export async function createSharedDownload(token, password, requestId, fileId) {
  const { link } = await findUsableShare(token);
  await assertPassword(link, password);
  const file = await getSharedFile(link, fileId);
  const filter = { _id: link._id, isActive: true, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] };
  if (link.maxDownloads !== null) filter.$expr = { $lt: ["$downloadCount", "$maxDownloads"] };
  const claimed = await ShareLink.findOneAndUpdate(filter, { $inc: { downloadCount: 1 } }, { returnDocument: "after" });
  if (!claimed) throw shareUnavailable();
  let downloadUrl;
  try {
    const object = await r2Storage.headObject(file.objectKey);
    if (object.size !== file.size) throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is temporarily unavailable.");
    downloadUrl = await r2Storage.presignDownload({ objectKey: file.objectKey, filename: file.originalName, mimeType: file.mimeType });
  } catch (error) {
    await ShareLink.updateOne({ _id: link._id, downloadCount: { $gte: 1 } }, { $inc: { downloadCount: -1 } }).catch(() => {});
    await DownloadEvent.create({ fileId: file._id, shareLinkId: link._id, ownerId: link.ownerId, type: "grant_failed", requestId }).catch(() => {});
    throw error;
  }
  let grant;
  try {
    grant = await DownloadEvent.create({ fileId: file._id, shareLinkId: link._id, ownerId: link.ownerId, type: "grant_requested", requestId });
  } catch (error) {
    await ShareLink.updateOne({ _id: link._id, downloadCount: { $gte: 1 } }, { $inc: { downloadCount: -1 } }).catch(() => {});
    throw error;
  }
  return { downloadUrl, grantId: String(grant._id), fileName: file.originalName, size: file.size };
}

export async function reportSharedDownloadComplete(token, grantId, requestId) {
  const normalizedToken = validateShareToken(token);
  const link = await ShareLink.findOne({ tokenHash: digestToken(normalizedToken) });
  if (!link) throw shareUnavailable();
  if (!mongoose.isValidObjectId(grantId)) throw new ApiError(404, "DOWNLOAD_GRANT_NOT_FOUND", "Download grant was not found.");
  const grant = await DownloadEvent.findOne({ _id: grantId, shareLinkId: link._id, type: "grant_requested" });
  if (!grant) throw new ApiError(404, "DOWNLOAD_GRANT_NOT_FOUND", "Download grant was not found.");
  const existing = await DownloadEvent.findOne({ grantId: grant._id, type: "client_reported_complete" });
  if (existing) return { completed: true, alreadyRecorded: true };
  try {
    await DownloadEvent.create({ fileId: grant.fileId, shareLinkId: link._id, grantId: grant._id, ownerId: link.ownerId, type: "client_reported_complete", requestId });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  return { completed: true, alreadyRecorded: false };
}
