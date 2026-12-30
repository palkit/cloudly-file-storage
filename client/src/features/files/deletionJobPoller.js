export function createDeletionJobPoller({
  loadJobs,
  onJobs,
  initiallyActive = false,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  intervalMs = 5000,
}) {
  let stopped = false;
  let active = initiallyActive;
  let inFlight = false;
  let refreshRequested = false;
  let failures = 0;
  let timer;

  function clearScheduled() {
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
  }

  function schedule(delay) {
    clearScheduled();
    timer = setTimer(() => {
      timer = undefined;
      void refresh();
    }, delay);
  }

  async function refresh() {
    if (stopped) return;
    clearScheduled();
    if (inFlight) {
      refreshRequested = true;
      return;
    }
    inFlight = true;
    try {
      const jobs = await loadJobs();
      if (stopped) return;
      failures = 0;
      active = jobs.some((job) => job.state === "queued" || job.state === "running");
      onJobs(jobs);
    } catch {
      if (!stopped) failures += 1;
    } finally {
      inFlight = false;
      if (!stopped) {
        if (refreshRequested) {
          refreshRequested = false;
          schedule(0);
        } else if (active || (failures > 0 && failures <= 3)) {
          schedule(Math.min(60000, intervalMs * 2 ** Math.max(0, failures - 1)));
        }
      }
    }
  }

  return {
    refresh,
    notifyQueued() {
      active = true;
      failures = 0;
      return refresh();
    },
    stop() {
      stopped = true;
      clearScheduled();
    },
  };
}
