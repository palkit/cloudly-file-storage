import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export default function ActionMenu({ label, items }) {
  const trigger = useRef(null);
  const menu = useRef(null);
  const [position, setPosition] = useState(null);
  const open = position !== null;

  function placeMenu() {
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(160, window.innerWidth - 16);
    const height = Math.min(items.length * 34 + 10, window.innerHeight - 16);
    const top = rect.bottom + height + 6 <= window.innerHeight
      ? rect.bottom + 4
      : Math.max(8, rect.top - height - 4);
    setPosition({ left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)), top, width });
  }

  useLayoutEffect(() => {
    if (open) menu.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function outside(event) {
      if (!trigger.current?.contains(event.target) && !menu.current?.contains(event.target)) setPosition(null);
    }
    function keydown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setPosition(null);
        trigger.current?.focus();
      }
    }
    function closeOnScroll(event) {
      if (!menu.current?.contains(event.target)) setPosition(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keydown);
    window.addEventListener("resize", closeOnScroll);
    window.addEventListener("scroll", closeOnScroll, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keydown);
      window.removeEventListener("resize", closeOnScroll);
      window.removeEventListener("scroll", closeOnScroll, true);
    };
  }, [open]);

  return <span data-item-actions onClick={(event) => event.stopPropagation()}>
    <button ref={trigger} type="button" aria-label={label} aria-expanded={open}
      onClick={() => open ? setPosition(null) : placeMenu()}
      className="grid size-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
      <MoreHorizontal size={17} />
    </button>
    {open && createPortal(<div ref={menu} data-item-actions style={{ position: "fixed", ...position }}
      className="cloudly-popover z-50 rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
      onClick={(event) => event.stopPropagation()}>
      {items.map((item) => <button key={item.label} type="button"
        onClick={() => { setPosition(null); item.onClick(); }}
        className={`block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-50 ${item.danger ? "text-rose-600" : "text-slate-700"}`}>
        {item.label}
      </button>)}
    </div>, document.body)}
  </span>;
}
