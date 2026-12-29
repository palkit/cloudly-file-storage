import test from "node:test";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { buildZipArchive } from "../src/features/files/archiveDownload.js";

test("ZIP download streams files, preserves folder paths, avoids duplicate names, and reports verified downloads", async () => {
  const reports = [];
  const payloads = new Map([
    ["file-1", new TextEncoder().encode("first photo")],
    ["file-2", new TextEncoder().encode("second photo")],
  ]);
  const files = [
    { id: "file-1", originalName: "photo.jpg", path: "Day one/photo.jpg", size: 11 },
    { id: "file-2", originalName: "photo.jpg", path: "Day one/photo.jpg", size: 12 },
  ];
  const archive = await buildZipArchive(files, {
    requestDownload: async (id) => ({ downloadUrl: `https://storage.invalid/${id}`, grantId: `grant-${id}`, size: payloads.get(id).byteLength }),
    reportDownload: async (_id, grantId) => reports.push(grantId),
    fetchImpl: async (url) => new Response(payloads.get(url.split("/").at(-1)), { status: 200 }),
  });

  const entries = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  assert.equal(strFromU8(entries["Day one/photo.jpg"]), "first photo");
  assert.equal(strFromU8(entries["Day one/photo (2).jpg"]), "second photo");
  assert.deepEqual(reports, ["grant-file-1", "grant-file-2"]);
});

test("ZIP download rejects mismatched file sizes without reporting completion", async () => {
  const reports = [];
  await assert.rejects(() => buildZipArchive([{ id: "file-1", originalName: "bad.bin", size: 10 }], {
    requestDownload: async () => ({ downloadUrl: "https://storage.invalid/file-1", grantId: "grant-1", size: 10 }),
    reportDownload: async (...args) => reports.push(args),
    fetchImpl: async () => new Response(new Uint8Array(4), { status: 200 }),
  }), /Downloaded size did not match/);
  assert.equal(reports.length, 0);
});
