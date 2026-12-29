import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Folder from "../src/modules/folders/folder.model.js";
import File from "../src/modules/files/file.model.js";
import { createFolder, getFolderDownloadManifest, moveFolder } from "../src/modules/folders/folder.service.js";
import { assertFolderMoveAllowed, assertFolderOwner, isWithinFolderScope } from "../src/modules/folders/folder.policy.js";
import { parseParentId, validateFolderName } from "../src/modules/folders/folder.validation.js";
import { moveFileToFolder, isPreviewableMimeType } from "../src/modules/files/file.service.js";
import { getSharedFolderDownloadManifest, isShareAccessible } from "../src/modules/sharing/sharing.service.js";
import ShareLink from "../src/modules/sharing/share-link.model.js";

test("folder names and parents reject path-shaped or invalid input", () => {
  assert.equal(validateFolderName("  Summer photos  "), "Summer photos");
  assert.equal(parseParentId("root"), null);
  assert.throws(() => validateFolderName("../private"), { code: "FOLDER_NAME_INVALID" });
  assert.throws(() => parseParentId("not-an-id"), { code: "FOLDER_ID_INVALID" });
});

test("folder ownership hides folders belonging to another user", () => {
  const ownerId = new mongoose.Types.ObjectId();
  const otherId = new mongoose.Types.ObjectId();
  const folder = { ownerId };
  assert.equal(assertFolderOwner(folder, ownerId), folder);
  assert.throws(() => assertFolderOwner(folder, otherId), { code: "FOLDER_NOT_FOUND" });
  assert.throws(() => assertFolderOwner(null, ownerId), { code: "FOLDER_NOT_FOUND" });
});

test("nested folder creation validates the owned parent and preserves hierarchy", async (t) => {
  const ownerId = new mongoose.Types.ObjectId();
  const parentId = new mongoose.Types.ObjectId();
  const childId = new mongoose.Types.ObjectId();
  t.mock.method(Folder, "findOne", async () => ({ _id: parentId, ownerId }));
  t.mock.method(Folder, "create", async (input) => ({ ...input, _id: childId, createdAt: new Date(), updatedAt: new Date() }));
  const child = await createFolder(ownerId, { name: "Trips", parentId });
  assert.equal(child.id, String(childId));
  assert.equal(child.parentId, String(parentId));
  assert.equal(child.name, "Trips");
});

test("folder moves reject cycles and shared scope excludes unrelated folders", () => {
  const root = new mongoose.Types.ObjectId();
  const nested = new mongoose.Types.ObjectId();
  const unrelated = new mongoose.Types.ObjectId();
  assert.throws(() => assertFolderMoveAllowed(root, [nested, root]), { code: "FOLDER_CYCLE" });
  assert.doesNotThrow(() => assertFolderMoveAllowed(root, [unrelated]));
  assert.equal(isWithinFolderScope(nested, root, [nested, root]), true);
  assert.equal(isWithinFolderScope(unrelated, root, [unrelated]), false);
});

test("folder move validates ownership and updates the destination without creating a cycle", async (t) => {
  const ownerId = new mongoose.Types.ObjectId();
  const folderId = new mongoose.Types.ObjectId();
  const parentId = new mongoose.Types.ObjectId();
  const folder = {
    _id: folderId,
    ownerId,
    name: "Photos",
    parentId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    async save() {},
  };
  const parent = { _id: parentId, ownerId, parentId: null };
  t.mock.method(Folder, "findOne", async ({ _id }) => String(_id) === String(folderId) ? folder : String(_id) === String(parentId) ? parent : null);

  const moved = await moveFolder(ownerId, folderId, parentId);
  assert.equal(moved.id, String(folderId));
  assert.equal(moved.parentId, String(parentId));
});

test("folder download manifest includes nested files with safe relative paths", async (t) => {
  const ownerId = new mongoose.Types.ObjectId();
  const rootId = new mongoose.Types.ObjectId();
  const childId = new mongoose.Types.ObjectId();
  const root = { _id: rootId, ownerId, parentId: null, name: "Trip" };
  const child = { _id: childId, ownerId, parentId: rootId, name: "Day one" };
  const file = { _id: new mongoose.Types.ObjectId(), folderId: childId, originalName: "photo.jpg", mimeType: "image/jpeg", size: 42, uploadDate: new Date() };
  t.mock.method(Folder, "findOne", async () => root);
  t.mock.method(Folder, "aggregate", async () => [{ _id: rootId, name: root.name, descendants: [child] }]);
  t.mock.method(File, "find", () => ({ select() { return this; }, sort: async () => [file] }));

  const manifest = await getFolderDownloadManifest(ownerId, rootId);
  assert.equal(manifest.folderName, "Trip");
  assert.equal(manifest.files.length, 1);
  assert.equal(manifest.files[0].path, "Day one/photo.jpg");
});

test("file moves require an owned destination and write the chosen folder reference", async (t) => {
  const ownerId = new mongoose.Types.ObjectId();
  const folderId = new mongoose.Types.ObjectId();
  const fileId = new mongoose.Types.ObjectId();
  t.mock.method(Folder, "findOne", async () => ({ _id: folderId, ownerId }));
  t.mock.method(File, "findOneAndUpdate", async (_filter, update) => ({ _id: fileId, userId: ownerId, folderId: update.$set.folderId, originalName: "photo.png", mimeType: "image/png", size: 20, status: "ready", uploadDate: new Date() }));
  const moved = await moveFileToFolder(ownerId, fileId, folderId);
  assert.equal(moved.folderId, String(folderId));
});

test("share checks enforce expiry, revocation, and download limits", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  assert.equal(isShareAccessible({ isActive: true, expiresAt: null, maxDownloads: null, downloadCount: 0 }, now), true);
  assert.equal(isShareAccessible({ isActive: false, expiresAt: null, maxDownloads: null, downloadCount: 0 }, now), false);
  assert.equal(isShareAccessible({ isActive: true, expiresAt: new Date("2025-12-31T23:59:59Z"), maxDownloads: null, downloadCount: 0 }, now), false);
  assert.equal(isShareAccessible({ isActive: true, expiresAt: null, maxDownloads: 1, downloadCount: 1 }, now), false);
});

test("shared folder ZIP manifests reject a folder outside the shared subtree", async (t) => {
  const ownerId = new mongoose.Types.ObjectId();
  const rootId = new mongoose.Types.ObjectId();
  const outsideId = new mongoose.Types.ObjectId();
  const root = { _id: rootId, ownerId, parentId: null, name: "Shared root" };
  const outside = { _id: outsideId, ownerId, parentId: null, name: "Private folder" };
  const link = { ownerId, resourceType: "folder", folderId: rootId, isActive: true, expiresAt: null, maxDownloads: null, downloadCount: 0, passwordHash: null };
  t.mock.method(ShareLink, "findOne", () => ({ select: async () => link }));
  t.mock.method(Folder, "findOne", async ({ _id }) => String(_id) === String(rootId) ? root : String(_id) === String(outsideId) ? outside : null);

  await assert.rejects(() => getSharedFolderDownloadManifest("a-valid-share-token-value-12345678901234567890", outsideId), { code: "SHARE_UNAVAILABLE" });
});

test("preview type policy allows browser formats and rejects active or unsupported formats", () => {
  assert.equal(isPreviewableMimeType("image/jpeg"), true);
  assert.equal(isPreviewableMimeType("application/pdf"), true);
  assert.equal(isPreviewableMimeType("text/plain"), true);
  assert.equal(isPreviewableMimeType("text/html"), false);
  assert.equal(isPreviewableMimeType("application/zip"), false);
});
