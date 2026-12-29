import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import toast from "react-hot-toast";
import { getDeletionJobs } from "./fileService.js";

export default function DeletionQueueStatus({ userId }) {
  const [jobs, setJobs] = useState([]);
  const known = useRef(new Set());
  const notified = useRef(new Set());

  useEffect(() => {
    let alive = true;
    let fetching = false;
    const storageKey = `cloudly-deletion-notified-${userId}`;
    const activeKey = `cloudly-deletion-active-${userId}`;
    try { notified.current = new Set(JSON.parse(localStorage.getItem(storageKey) ?? "[]")); } catch { /* Storage may be unavailable. */ }
    try { known.current = new Set(JSON.parse(localStorage.getItem(activeKey) ?? "[]")); } catch { /* Storage may be unavailable. */ }
    function saveKnown() {
      try { localStorage.setItem(activeKey, JSON.stringify([...known.current])); } catch { /* Storage may be unavailable. */ }
    }
    async function refresh() {
      if (fetching) return;
      fetching = true;
      try {
        const result = await getDeletionJobs();
        if (!alive) return;
        const active = result.filter((job) => job.state === "queued" || job.state === "running");
        setJobs(active);
        for (const job of result) {
          if (job.state === "queued" || job.state === "running") {
            known.current.add(job.id);
          } else if (!notified.current.has(job.id)) {
            const recent = Date.now() - new Date(job.createdAt).getTime() < 5 * 60 * 1000;
            if (known.current.has(job.id) || recent) {
              if (job.failed) toast.error(`${job.failed} deletion${job.failed === 1 ? "" : "s"} failed. ${job.errors?.[0] ?? "Check the remaining items."}`);
              else toast.success(job.mode === "permanent" ? "Permanent deletion completed." : "Deletion completed.");
              window.dispatchEvent(new CustomEvent("cloudly:files-changed"));
            }
            notified.current.add(job.id);
            known.current.delete(job.id);
          }
        }
        saveKnown();
        try { localStorage.setItem(storageKey, JSON.stringify([...notified.current].slice(-100))); } catch { /* Storage may be unavailable. */ }
      } catch { /* Poll again when the API is available. */ }
      finally { fetching = false; }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    const onQueued = (event) => {
      if (event.detail?.id) { known.current.add(event.detail.id); saveKnown(); }
      void refresh();
    };
    window.addEventListener("cloudly:deletion-queued", onQueued);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener("cloudly:deletion-queued", onQueued); };
  }, [userId]);

  if (!jobs.length) return null;
  const total = jobs.reduce((sum, job) => sum + job.total, 0);
  const processed = jobs.reduce((sum, job) => sum + job.done + job.failed, 0);
  return <div role="status" className="mb-4 flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2.5 text-xs font-semibold text-indigo-700">
    <LoaderCircle size={16} className="shrink-0 animate-spin" />
    <span>Deleting in background · {processed} of {total} processed</span>
  </div>;
}
