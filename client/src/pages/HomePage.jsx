import { ArrowUpRight, Cloud, FileText, HardDrive, Link2, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import ThemeToggle from "../components/ThemeToggle.jsx";

const statusText = {
  checking: "Checking API",
  online: "API online",
  offline: "API unavailable",
};

export default function HomePage({ apiStatus }) {
  const isOnline = apiStatus === "online";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-6 py-8 sm:px-10">
      <header className="flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-slate-900">
          <span className="grid size-9 place-items-center rounded-xl bg-indigo-600 text-white">
            <Cloud size={20} strokeWidth={2.3} />
          </span>
          <span className="text-lg">cloudly</span>
        </Link>
        <nav className="flex items-center gap-3 sm:gap-5" aria-label="Account navigation">
          <span className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium sm:inline-flex ${isOnline ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-600"}`}>
            <span className={`size-1.5 rounded-full ${isOnline ? "bg-emerald-500" : "bg-slate-400"}`} />
            {statusText[apiStatus]}
          </span>
          <ThemeToggle compact />
          <Link to="/login" className="text-sm font-semibold text-slate-600 transition hover:text-slate-900">Sign in</Link>
          <Link to="/register" className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700">Create account</Link>
        </nav>
      </header>

      <section className="grid flex-1 items-center gap-12 py-16 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
            <ShieldCheck size={15} /> Private by design
          </div>
          <h1 className="max-w-2xl text-5xl font-semibold leading-[1.08] tracking-[-0.045em] text-slate-950 sm:text-6xl">
            Your files, ready to go wherever you do.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
            A calm, secure place to store files, pick up interrupted uploads, and share them on your terms.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/register" className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700">
              Create your account <ArrowUpRight size={16} />
            </Link>
            <span className="inline-flex items-center gap-2 text-sm text-slate-500">
              <Link2 size={16} className="shrink-0 text-indigo-600" />
              Recipients can open shared links without signing in.
            </span>
          </div>
        </div>

        <div id="foundation" className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_20px_70px_-45px_rgba(15,23,42,0.35)] sm:p-8">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Storage overview</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">A safer home for your work</h2>
            </div>
            <span className="grid size-11 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><HardDrive size={21} /></span>
          </div>
          <div className="mt-8 rounded-2xl bg-slate-50 p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">Your storage</span>
              <span className="text-slate-500">Available after sign in</span>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200" />
              <p className="mt-3 text-xs text-slate-500">Sign in to see your usage, upload files, and manage share links.</p>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 p-4">
              <FileText className="text-indigo-600" size={19} />
              <p className="mt-3 text-sm font-semibold text-slate-800">File details</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Names, folders, and sharing settings in one place.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4">
              <Cloud className="text-indigo-600" size={19} />
              <p className="mt-3 text-sm font-semibold text-slate-800">File bytes in R2</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Browser uploads directly with temporary URLs.</p>
            </div>
          </div>
        </div>
      </section>

      <footer className="flex flex-col gap-2 border-t border-slate-200 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <span>Cloudly · cloud storage and file sharing</span>
      </footer>
    </main>
  );
}
