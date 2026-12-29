import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

function readTheme() {
  try { return window.localStorage.getItem("cloudly-theme") === "dark" ? "dark" : "light"; }
  catch { return "light"; }
}

export default function ThemeToggle({ compact = false }) {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem("cloudly-theme", theme); } catch { /* Theme still works for this page session. */ }
  }, [theme]);

  const nextTheme = theme === "dark" ? "light" : "dark";
  const Icon = theme === "dark" ? Sun : Moon;
  return <button type="button" onClick={() => setTheme(nextTheme)} aria-label={`Switch to ${nextTheme} theme`} title={`Switch to ${nextTheme} theme`} className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 active:scale-[0.98] dark-theme-control">
    <Icon size={15} />{!compact && <span>{theme === "dark" ? "Light" : "Dark"}</span>}
  </button>;
}
