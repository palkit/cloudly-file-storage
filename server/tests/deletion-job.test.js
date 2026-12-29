import test from "node:test";
import assert from "node:assert/strict";

process.env.JWT_SECRET ??= "local-test-placeholder-01234567890123456789";
const { enqueueDeletion } = await import("../src/modules/files/deletion-job.service.js");
const { default: DeletionJob } = await import("../src/modules/files/deletion-job.model.js");

test("deletion jobs reject invalid selections", async () => {
  await assert.rejects(enqueueDeletion("507f1f77bcf86cd799439011", "trash", []), { code: "DELETE_JOB_INVALID" });
  await assert.rejects(enqueueDeletion("507f1f77bcf86cd799439011", "permanent", [
    { kind: "folder", id: "507f1f77bcf86cd799439012" },
  ]), { code: "DELETE_JOB_INVALID" });
  await assert.rejects(enqueueDeletion("507f1f77bcf86cd799439011", "trash", [
    { kind: "file", id: "invalid" },
  ]), { code: "DELETE_JOB_INVALID" });
});

test("a queued job stores each selected item once", async (context) => {
  const create = context.mock.method(DeletionJob, "create", async (data) => ({
    ...data, _id: "507f1f77bcf86cd799439013", state: "queued", createdAt: new Date(),
  }));
  const item = { kind: "file", id: "507f1f77bcf86cd799439012" };
  const result = await enqueueDeletion("507f1f77bcf86cd799439011", "trash", [item, item]);
  assert.equal(create.mock.calls.length, 1);
  assert.equal(result.total, 1);
  assert.equal(result.state, "queued");
});
