export function createPartLimiter(initialLimit = 3) {
  let limit = Math.max(1, Math.floor(initialLimit));
  let active = 0;
  const queue = [];

  function pump() {
    while (active < limit && queue.length > 0) {
      const job = queue.shift();
      active += 1;
      Promise.resolve().then(job.work).then(job.resolve, job.reject).finally(() => {
        active -= 1;
        pump();
      });
    }
  }

  return {
    run(work) {
      return new Promise((resolve, reject) => {
        queue.push({ work, resolve, reject });
        pump();
      });
    },
    setLimit(value) {
      limit = Math.max(1, Math.floor(value));
      pump();
    },
    get active() { return active; },
    get queued() { return queue.length; },
  };
}
