import mongoose from "mongoose";
import { ApiError } from "../../utils/api-error.js";
import File from "../files/file.model.js";
import ShareLink from "../sharing/share-link.model.js";
import { assertFolderMoveAllowed, assertFolderOwner } from "./folder.policy.js";
import Folder from "./folder.model.js";
import { validateFolderName } from "./folder.validation.js";

function escaped(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

export function publicFolder(folder, imageCount = 0) {
  return {
    id: String(folder._id),
    name: folder.name,
    parentId: folder.parentId ? String(folder.parentId) : null,
    imageCount,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  };
}

export async function ownedFolder(ownerId, folderId) {
  const folder = await Folder.findOne({ _id: folderId, ownerId });
  return assertFolderOwner(folder, ownerId);
}

async function verifyParent(ownerId, parentId) {
  if (!parentId) return null;
  return ownedFolder(ownerId, parentId);
}

export async function createFolder(ownerId, input) {
  const name = validateFolderName(input.name);
  const parentId = input.parentId ?? null;
  await verifyParent(ownerId, parentId);
  try {
    const folder = await Folder.create({ ownerId, parentId, name, nameKey: name.toLocaleLowerCase("en-US") });
    return publicFolder(folder);
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, "FOLDER_NAME_EXISTS", "A folder with that name already exists here.");
    throw error;
  }
}

export async function listFolders(ownerId, { parentId, search = "", all = false } = {}) {
  if (parentId) await verifyParent(ownerId, parentId);
  const query = { ownerId };
  if (!all) query.parentId = parentId ?? null;
  if (search) query.name = new RegExp(escaped(search), "i");
  const folders = await Folder.find(query).sort({ nameKey: 1, _id: 1 }).limit(all ? 500 : 200);
  if (!folders.length) return { folders: [] };
  const counts = await File.aggregate([
    { $match: { userId: ownerId, status: "ready", mimeType: /^image\//i, folderId: { $in: folders.map((folder) => folder._id) } } },
    { $group: { _id: "$folderId", count: { $sum: 1 } } },
  ]);
  const imageCounts = new Map(counts.map((entry) => [String(entry._id), entry.count]));
  return { folders: folders.map((folder) => publicFolder(folder, imageCounts.get(String(folder._id)) ?? 0)) };
}

export async function getFolder(ownerId, folderId) {
  const folder = await ownedFolder(ownerId, folderId);
  const breadcrumbs = [];
  let current = folder;
  const visited = new Set();
  while (current) {
    const id = String(current._id);
    if (visited.has(id)) throw new ApiError(500, "FOLDER_HIERARCHY_INVALID", "Folder hierarchy needs repair.");
    visited.add(id);
    breadcrumbs.unshift({ id, name: current.name });
    current = current.parentId ? await Folder.findOne({ _id: current.parentId, ownerId }) : null;
  }
  return { ...publicFolder(folder), breadcrumbs };
}

export async function getFolderDownloadManifest(ownerId, folderId) {
  const folder = await ownedFolder(ownerId, folderId);
  const ownerObjectId = new mongoose.Types.ObjectId(ownerId);
  const folderObjectId = new mongoose.Types.ObjectId(folderId);
  const [tree] = await Folder.aggregate([
    { $match: { _id: folderObjectId, ownerId: ownerObjectId } },
    {
      $graphLookup: {
        from: Folder.collection.name,
        startWith: "$_id",
        connectFromField: "_id",
        connectToField: "parentId",
        as: "descendants",
        restrictSearchWithMatch: { ownerId: ownerObjectId },
      },
    },
    { $project: { name: 1, descendants: 1 } },
  ]);
  const folders = [
    { _id: folder._id, parentId: folder.parentId, name: folder.name },
    ...(tree?.descendants ?? []),
  ];
  const folderById = new Map(folders.map((item) => [String(item._id), item]));
  const folderIds = folders.map((item) => item._id);
  const files = await File.find({ userId: ownerId, status: "ready", folderId: { $in: folderIds } })
    .select("_id folderId originalName mimeType size uploadDate")
    .sort({ folderId: 1, originalName: 1 });

  function relativeFolderPath(id) {
    const parts = [];
    let current = folderById.get(String(id));
    const visited = new Set();
    while (current && String(current._id) !== String(folder._id)) {
      const key = String(current._id);
      if (visited.has(key)) throw new ApiError(500, "FOLDER_HIERARCHY_INVALID", "Folder hierarchy needs repair.");
      visited.add(key);
      parts.unshift(current.name);
      current = current.parentId ? folderById.get(String(current.parentId)) : null;
    }
    if (!current) throw new ApiError(500, "FOLDER_HIERARCHY_INVALID", "Folder hierarchy needs repair.");
    return parts.join("/");
  }

  return {
    folderName: folder.name,
    files: files.map((file) => {
      const relativePath = relativeFolderPath(file.folderId);
      return {
        id: String(file._id),
        originalName: file.originalName,
        mimeType: file.mimeType,
        size: file.size,
        uploadDate: file.uploadDate,
        path: [relativePath, file.originalName].filter(Boolean).join("/"),
      };
    }),
  };
}

export async function renameFolder(ownerId, folderId, input) {
  const folder = await ownedFolder(ownerId, folderId);
  const name = validateFolderName(input.name);
  folder.name = name;
  folder.nameKey = name.toLocaleLowerCase("en-US");
  try {
    await folder.save();
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, "FOLDER_NAME_EXISTS", "A folder with that name already exists here.");
    throw error;
  }
  return publicFolder(folder);
}

export async function moveFolder(ownerId, folderId, parentId) {
  const folder = await ownedFolder(ownerId, folderId);
  let parent = await verifyParent(ownerId, parentId);
  const chain = [];
  const visited = new Set();
  while (parent) {
    const id = String(parent._id);
    if (visited.has(id)) throw new ApiError(500, "FOLDER_HIERARCHY_INVALID", "Folder hierarchy needs repair.");
    visited.add(id);
    chain.push(id);
    parent = parent.parentId ? await Folder.findOne({ _id: parent.parentId, ownerId }) : null;
  }
  assertFolderMoveAllowed(folderId, chain);
  folder.parentId = parentId ?? null;
  try {
    await folder.save();
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, "FOLDER_NAME_EXISTS", "A folder with that name already exists here.");
    throw error;
  }
  return publicFolder(folder);
}

export async function deleteFolder(ownerId, folderId) {
  const folder = await ownedFolder(ownerId, folderId);
  const [hasChildren, hasFiles] = await Promise.all([
    Folder.exists({ ownerId, parentId: folder._id }),
    File.exists({ userId: ownerId, folderId: folder._id, status: { $in: ["ready", "uploading", "processing", "deleting"] } }),
  ]);
  if (hasChildren || hasFiles) throw new ApiError(409, "FOLDER_NOT_EMPTY", "Move or delete the folder contents before deleting this folder.");
  await ShareLink.updateMany(
    { ownerId, folderId: folder._id, isActive: true },
    { $set: { isActive: false, disabledAt: new Date() } },
  );
  // Keep trashed files restorable after their former folder is removed.
  await File.updateMany(
    { userId: ownerId, folderId: folder._id, status: { $in: ["trashed", "failed", "deleted"] } },
    { $set: { folderId: folder.parentId ?? null } },
  );
  await folder.deleteOne();
  return { id: String(folder._id), deleted: true };
}

export async function folderAncestors(ownerId, folderId) {
  const ancestors = [];
  let current = await ownedFolder(ownerId, folderId);
  const visited = new Set();
  while (current) {
    const id = String(current._id);
    if (visited.has(id)) throw new ApiError(500, "FOLDER_HIERARCHY_INVALID", "Folder hierarchy needs repair.");
    visited.add(id);
    ancestors.push(id);
    current = current.parentId ? await Folder.findOne({ _id: current.parentId, ownerId }) : null;
  }
  return ancestors;
}

export async function searchDrive(ownerId, search) {
  const query = new RegExp(escaped(search), "i");
  const [folders, files] = await Promise.all([
    Folder.find({ ownerId, name: query }).sort({ nameKey: 1 }).limit(50),
    File.find({ userId: ownerId, status: "ready", originalName: query }).sort({ uploadDate: -1 }).limit(50),
  ]);
  return {
    folders: folders.map((folder) => publicFolder(folder)),
    files: files.map((file) => ({ id: String(file._id), originalName: file.originalName, mimeType: file.mimeType, size: file.size, folderId: file.folderId ? String(file.folderId) : null, uploadDate: file.uploadDate })),
  };
}

export function parseFolderObjectId(value, label = "Folder") {
  if (!mongoose.isValidObjectId(value)) throw new ApiError(400, "FOLDER_ID_INVALID", `${label} identifier is invalid.`);
  return value;
}
