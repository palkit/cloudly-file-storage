import test from "node:test";
import assert from "node:assert/strict";
import { createDeletionJobPoller } from "../src/features/files/deletionJobPoller.js";

function fakeTimers() {
  const timers = new Map();
  let id = 0;
  return {
    timers,
    setTimer(callback, delay) { const key = ++id; timers.set(key, { callback, delay }); return key; },
    clearTimer(key) { timers.delete(key); },
    async tick() {
      const [key, timer] = timers.entries().next().value;
      timers.delete(key);
      timer.callback();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

test("an empty queue is fetched once and does not keep polling", async () => {
  const clock = fakeTimers();
  let calls = 0;
  const poller = createDeletionJobPoller({ ...clock, loadJobs: async () => { calls++; return []; }, onJobs() {} });
  await poller.refresh();
  assert.equal(calls, 1);
  assert.equal(clock.timers.size, 0);
  poller.stop();
});

test("polling stops when a queued job finishes and resumes on a new job", async () => {
  const clock = fakeTimers();
  const responses = [[{ state: "queued" }], [{ state: "completed" }], [{ state: "running" }]];
  const poller = createDeletionJobPoller({ ...clock, loadJobs: async () => responses.shift(), onJobs() {} });
  await poller.refresh();
  assert.equal([...clock.timers.values()][0].delay, 5000);
  await clock.tick();
  assert.equal(clock.timers.size, 0);
  await poller.notifyQueued();
  assert.equal(clock.timers.size, 1);
  poller.stop();
  assert.equal(clock.timers.size, 0);
});

test("a queued event during an in-flight request triggers another refresh", async () => {
  const clock = fakeTimers();
  let finish;
  let calls = 0;
  const poller = createDeletionJobPoller({
    ...clock,
    loadJobs: () => ++calls === 1 ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve([{ state: "running" }]),
    onJobs() {},
  });
  const first = poller.refresh();
  await poller.notifyQueued();
  finish([]);
  await first;
  assert.equal([...clock.timers.values()][0].delay, 0);
  await clock.tick();
  assert.equal(calls, 2);
  assert.equal([...clock.timers.values()][0].delay, 5000);
  poller.stop();
});

test("an idle request failure retries a limited number of times", async () => {
  const clock = fakeTimers();
  let calls = 0;
  const poller = createDeletionJobPoller({ ...clock, loadJobs: async () => { calls++; throw new Error("offline"); }, onJobs() {} });
  await poller.refresh();
  for (let i = 0; i < 3; i++) await clock.tick();
  assert.equal(calls, 4);
  assert.equal(clock.timers.size, 0);
  poller.stop();
});
