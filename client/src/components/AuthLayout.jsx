import { Cloud, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import ThemeToggle from "./ThemeToggle.jsx";

export default function AuthLayout({ eyebrow, title, description, children }) {
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top_left,_#eef2ff_0,_#f7f8fc_34rem)] px-5 py-7 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-slate-900">
          <span className="grid size-9 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200"><Cloud size={20} /></span>
          <span className="text-lg">cloudly</span>
        </Link>
        <div className="flex items-center gap-3"><ThemeToggle compact /><Link to="/" className="text-sm font-medium text-slate-500 transition hover:text-slate-800">Back to home</Link></div>
      </div>

      <section className="mx-auto grid w-full max-w-6xl items-center gap-12 py-12 lg:min-h-[calc(100vh-88px)] lg:grid-cols-[0.9fr_1.1fr] lg:py-16">
        <div className="hidden max-w-md lg:block">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
            <ShieldCheck size={15} /> Private by design
          </div>
          <h1 className="text-5xl font-semibold leading-[1.08] tracking-[-0.045em] text-slate-950">A safe place for the files that matter.</h1>
          <p className="mt-5 text-lg leading-8 text-slate-600">Sign in to continue to your Cloudly workspace. Your files stay yours, and sharing stays in your control.</p>
        </div>

        <div className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_20px_70px_-45px_rgba(15,23,42,0.35)] sm:p-9">
          <p className="text-xs font-semibold uppercase tracking-[0.13em] text-indigo-600">{eyebrow}</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>
          <div className="mt-7">{children}</div>
        </div>
      </section>
    </main>
  );
}
