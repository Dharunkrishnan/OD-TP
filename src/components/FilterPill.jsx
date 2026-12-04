// src/components/FilterPill.jsx
// Pill-style filter "Label: value ▾" from the Claims Handler's My Work Queue, shared with the Claims Manager pages.
// Teal when set, with its own × to clear. Styled menu (✓ on the current choice, optional count per option, ↑ ↓ Enter Esc).
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";

export default function FilterPill({ label, icon: Icon, value, onChange, options, allLabel, showClear = true, counts, align = "left", shape = "pill" }) {
  const opts = [
    ...(allLabel ? [{ key: "", label: allLabel }] : []),
    ...options.map((o) => ({ key: o.key ?? o, label: o.label ?? o })),
  ];
  const current = opts.find((o) => o.key === value);
  const on = Boolean(value) && Boolean(allLabel);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const wrap = useRef(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function openMenu() {
    setHi(Math.max(0, opts.findIndex((o) => o.key === value)));
    setOpen(true);
  }
  function pick(o) {
    onChange(o.key);
    setOpen(false);
  }
  function onKey(e) {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      openMenu();
    } else if (open && e.key === "ArrowDown") {
      e.preventDefault();
      setHi((i) => Math.min(i + 1, opts.length - 1));
    } else if (open && e.key === "ArrowUp") {
      e.preventDefault();
      setHi((i) => Math.max(i - 1, 0));
    } else if (open && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      pick(opts[hi]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={wrap} className="relative flex-none">
      <div
        className={`flex h-8 items-center ${shape === "box" ? "rounded-lg text-[12.5px]" : "rounded-full text-[12px]"} border transition ${
          on ? "border-teal-600 bg-teal-50 text-teal-900" : open ? "border-slate-400 bg-white text-slate-800" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
        }`}
      >
        <button
          type="button"
          onClick={() => (open ? setOpen(false) : openMenu())}
          onKeyDown={onKey}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={`${label}: ${current ? current.label : allLabel}`}
          className={`flex h-full items-center gap-1.5 ${shape === "box" ? "rounded-lg" : "rounded-full"} pl-3 pr-2.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/15`}
        >
          {Icon && <Icon className={`h-3.5 w-3.5 flex-none ${on ? "text-teal-700" : "text-slate-500"}`} aria-hidden="true" />}
          <span className={`${on ? "text-teal-700" : "text-slate-500"} ${shape === "box" ? "hidden min-[1500px]:inline" : ""}`}>{label}:</span>
          <span className="max-w-[150px] truncate font-semibold">{current ? current.label : allLabel}</span>
          <ChevronDown className={`h-3.5 w-3.5 flex-none transition ${open ? "rotate-180" : ""} ${on ? "text-teal-700" : "text-slate-500"}`} aria-hidden="true" />
        </button>
        {on && showClear && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={`Clear ${label} filter`}
            className="mr-1 grid h-6 w-6 place-items-center rounded-full text-teal-700 hover:bg-teal-100"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className={`absolute top-full z-30 mt-1.5 max-h-[300px] min-w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {opts.map((o, i) => {
            const sel = o.key === value;
            const n = counts ? (o.key === "" ? counts.__all : counts[o.key] || 0) : null;
            return (
              <li
                key={o.key || "__all"}
                role="option"
                aria-selected={sel}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                className={`flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg py-1.5 pl-2 pr-2.5 text-[12.5px] ${
                  hi === i ? "bg-slate-100" : ""
                } ${sel ? "font-semibold text-teal-900" : "text-slate-700"} ${o.key === "" && opts.length > 1 ? "mb-0.5" : ""}`}
              >
                <Check className={`h-3.5 w-3.5 flex-none ${sel ? "text-teal-700" : "text-transparent"}`} aria-hidden="true" />
                <span className="flex-1">{o.label}</span>
                {n !== null && (
                  <span className={`min-w-6 rounded-full px-1.5 text-center text-[11px] font-semibold leading-[18px] ${sel ? "bg-teal-700 text-white" : n ? "bg-slate-100 text-slate-600" : "text-slate-300"}`}>
                    {n}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}