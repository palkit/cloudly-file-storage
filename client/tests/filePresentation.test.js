import test from "node:test";
import assert from "node:assert/strict";
import { buildFolderPath, fileMatchesType, isArchive, previewKind } from "../src/features/files/filePresentation.js";

test("thumbnail and preview selection only advertises supported browser formats", () => {
  assert.equal(previewKind("image/jpeg"), "image");
  assert.equal(previewKind("application/pdf"), "pdf");
  assert.equal(previewKind("video/mp4"), "video");
  assert.equal(previewKind("audio/mpeg"), "audio");
  assert.equal(previewKind("text/plain"), "text");
  assert.equal(previewKind("application/zip"), "unsupported");
  assert.equal(isArchive("application/octet-stream", "backup.zip"), true);
});

test("folder destination labels and file filters include nested drive items", () => {
  const folders = new Map([
    ["one", { id: "one", name: "Photos", parentId: null }],
    ["two", { id: "two", name: "2025", parentId: "one" }],
  ]);
  assert.equal(buildFolderPath(folders.get("two"), folders), "Photos / 2025");
  assert.equal(fileMatchesType({ mimeType: "application/pdf" }, "document"), true);
  assert.equal(fileMatchesType({ mimeType: "image/jpeg" }, "image"), true);
  assert.equal(fileMatchesType({ mimeType: "application/zip" }, "image"), false);
});
