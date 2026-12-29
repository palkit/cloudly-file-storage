import test from "node:test";
import assert from "node:assert/strict";
import { buildFolderPath, fileMatchesType, isArchive, previewKind } from "../src/features/files/filePresentation.js";

test("preview kinds follow supported MIME types", () => {
  assert.equal(previewKind("image/png"), "image");
  assert.equal(previewKind("application/pdf"), "pdf");
  assert.equal(previewKind("application/octet-stream"), "unsupported");
});

test("file filters and archive labels use file metadata", () => {
  assert.equal(fileMatchesType({ mimeType: "image/png" }, "image"), true);
  assert.equal(fileMatchesType({ mimeType: "image/png" }, "document"), false);
  assert.equal(isArchive("application/octet-stream", "photos.zip"), true);
});

test("folder paths include ancestors and stop at repeated IDs", () => {
  const root = { id: "a", name: "Root", parentId: "b" };
  const child = { id: "b", name: "Child", parentId: "a" };
  assert.equal(buildFolderPath(child, new Map([["a", root], ["b", child]])), "Root / Child");
});
