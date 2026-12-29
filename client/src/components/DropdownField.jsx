import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export default function DropdownField({ label, value, options, onChange, className = "", leadingIcon: LeadingIcon, caption }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const optionRefs = useRef([]);
  const id = useId();
  const selected = Math.max(0, options.findIndex((option) => option.value === value));

  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function focusOption(index) {
    optionRefs.current[(index + options.length) % options.length]?.focus();
  }

  return <div ref={root} className={`relative min-w-0 ${className}`} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} type="button" aria-label={`${label}: ${options[selected]?.label ?? ""}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(!open)} onKeyDown={(event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); setOpen(true); requestAnimationFrame(() => focusOption(selected));
        } else if (event.key === "Escape") setOpen(false);
      }} className={`flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-left text-xs font-semibold text-slate-700 transition hover:border-indigo-300 focus-visible:outline-indigo-500 ${caption ? "min-h-12 rounded-xl px-2.5 py-1.5" : "h-full min-h-9"}`}>
      {caption ? <><span className="flex shrink-0 items-center gap-2">{LeadingIcon && <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><LeadingIcon size={17} /></span>}<span className="text-xs font-semibold text-slate-500">{caption}</span></span><span className="flex min-w-0 items-center gap-2"><span className="break-words text-sm font-semibold text-slate-800">{options[selected]?.label}</span><ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} /></span></> : <><span className="truncate">{options[selected]?.label}</span><ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} /></>}
    </button>
    {open && <div id={id} role="listbox" aria-label={label} className="cloudly-popover absolute left-0 top-full z-40 mt-1 w-full min-w-28 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg" style={{ maxHeight: "min(15rem, 35dvh)" }}>
      {options.map((option, index) => <button key={option.value} ref={(element) => { optionRefs.current[index] = element; }} type="button" role="option" aria-selected={option.value === value}
        onClick={() => { onChange(option.value); setOpen(false); trigger.current?.focus(); }} onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); setOpen(false); trigger.current?.focus(); }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); focusOption(index + (event.key === "ArrowDown" ? 1 : -1)); }
        }} className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold ${option.value === value ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}>
        <span className={caption ? "min-w-0 break-words" : "truncate"}>{option.label}</span>{option.value === value && <Check size={14} className="shrink-0" />}
      </button>)}
    </div>}
  </div>;
}
