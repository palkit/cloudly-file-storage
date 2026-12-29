import test from "node:test";
import assert from "node:assert/strict";
import reducer, { uploadAdded, uploadPatched, uploadsRestored } from "../src/features/uploads/uploadSlice.js";
import { createPartLimiter } from "../src/features/uploads/partLimiter.js";

test("upload state tracks progress, controls, and restored backend sessions", () => {
  let state = reducer(undefined, uploadAdded({ id: "local-1", name: "notes.txt", size: 100, status: "uploading", progress: 0 }));
  state = reducer(state, uploadPatched({ id: "local-1", patch: { progress: 60, uploadedBytes: 60, activeParts: [2] } }));
  assert.equal(state.items[0].progress, 60);
  assert.deepEqual(state.items[0].activeParts, [2]);
  state = reducer(state, uploadsRestored([{ id: "restore-session-1", sessionId: "session-1", name: "archive.zip", size: 500, status: "needs-file" }]));
  assert.equal(state.items.length, 2);
  state = reducer(state, uploadsRestored([{ id: "restore-session-1", sessionId: "session-1", name: "archive.zip", size: 500, status: "needs-file" }]));
  assert.equal(state.items.length, 2);
});

test("part limiter keeps simultaneous R2 transfers under the configured cap", async () => {
  const limiter = createPartLimiter(2);
  let active = 0;
  let peak = 0;
  const work = Array.from({ length: 7 }, () => limiter.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
  }));
  await Promise.all(work);
  assert.equal(peak, 2);
  assert.equal(limiter.active, 0);
  assert.equal(limiter.queued, 0);
});
