import { Link } from "react-router-dom";
import ThemeToggle from "../components/ThemeToggle.jsx";

export default function NotFoundPage() {
  return (
    <main className="relative grid min-h-screen place-items-center bg-[radial-gradient(ellipse_at_top,_#eef2ff_0,_#f7f8fc_36rem)] px-6 text-center">
      <div className="absolute right-4 top-4"><ThemeToggle compact /></div>
      <div>
        <p className="text-sm font-semibold text-indigo-600">404 · Not found</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">This page isn’t here.</h1>
        <Link className="mt-6 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-700" to="/">Back to Cloudly</Link>
      </div>
    </main>
  );
}
