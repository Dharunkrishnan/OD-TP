// src/components/SortControls.jsx
// The sorting used in the Claims Handler's My Work Queue, shared with the Claims Manager pages
// (Approvals, Team Work Queue):
//   SortMenu   – "Sort: Priority ▾" box in the toolbar
//   SortHeader – click a number / date column heading: low to high → high to low → back to the Sort menu
//   sortRows   – applies the column sort when set, otherwise the Sort menu order

import { useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronsUpDown } from "lucide-react";

export const NEXT_DIR = { "": "asc", asc: "desc", desc: "" };

export function SortMenu({ value, onChange, options }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const wrap = useRef(null);
  const listId = useId();
  const current = options.find((o) => o.key === value) || options[0];

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const openMenu = () => {
    setHi(Math.max(0, options.findIndex((o) => o.key === value)));
    setOpen(true);
  };
  const pick = (o) => {
    onChange(o.key);
    setOpen(false);
  };
  function onKey(e) {
    if (!open && ["ArrowDown", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      openMenu();
    } else if (open && e.key === "ArrowDown") {
      e.preventDefault();
      setHi((i) => Math.min(i + 1, options.length - 1));
    } else if (open && e.key === "ArrowUp") {
      e.preventDefault();
      setHi((i) => Math.max(i - 1, 0));
    } else if (open && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      pick(options[hi]);
    } else if (e.key === "Escape") setOpen(false);
  }

  return (
    <div ref={wrap} className="relative flex-none">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKey}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`Sort: ${current.label}`}
        className={`flex h-8 items-center gap-1.5 rounded-lg border bg-white pl-3 pr-2.5 text-[12.5px] text-slate-700 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/15 ${open ? "border-slate-400" : "border-slate-300 hover:border-slate-400"}`}
      >
        <ArrowUpDown className="h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
        <span className="hidden text-slate-500 min-[1500px]:inline">Sort:</span>
        <span className="max-w-[150px] truncate font-semibold">{current.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 flex-none text-slate-500 transition ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <ul id={listId} role="listbox" aria-label="Sort" className="absolute right-0 top-full z-30 mt-1.5 min-w-full rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          {options.map((o, i) => {
            const sel = o.key === current.key;
            return (
              <li
                key={o.key}
                role="option"
                aria-selected={sel}
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                className={`flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg py-1.5 pl-2 pr-2.5 text-[12.5px] ${hi === i ? "bg-slate-100" : ""} ${sel ? "font-semibold text-teal-900" : "text-slate-700"}`}
              >
                <Check className={`h-3.5 w-3.5 flex-none ${sel ? "text-teal-700" : "text-transparent"}`} aria-hidden="true" />
                {o.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** heading button for a sortable column; colSort = { key, dir } */
export function SortHeader({ label, k, colSort, setColSort, right }) {
  const dir = colSort.key === k ? colSort.dir : "";
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <button
      type="button"
      onClick={() => {
        const next = colSort.key === k ? NEXT_DIR[colSort.dir] : "asc";
        setColSort({ key: next ? k : "", dir: next });
      }}
      title={dir === "asc" ? "Low to high – click for high to low" : dir === "desc" ? "High to low – click for normal order" : "Click to sort low to high"}
      className={`inline-flex max-w-full items-center gap-1 align-bottom font-semibold uppercase leading-tight hover:text-slate-900 ${dir ? "text-teal-800" : ""} ${right ? "flex-row-reverse" : ""}`}
    >
      <span className="truncate">{label}</span>
      <Icon className={`h-3.5 w-3.5 flex-none ${dir ? "text-teal-700" : "text-slate-400"}`} aria-hidden="true" />
    </button>
  );
}

export const ariaSort = (colSort, k) => (colSort.key !== k ? "none" : colSort.dir === "asc" ? "ascending" : colSort.dir === "desc" ? "descending" : "none");

/** rows sorted by the column heading when set, otherwise by the Sort menu's compare function */
export function sortRows(rows, colSort, numOf, menuCompare) {
  const list = [...rows];
  const num = colSort.dir && numOf[colSort.key];
  if (num) {
    const sign = colSort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const x = num(a);
      const y = num(b);
      return (x > y ? 1 : x < y ? -1 : 0) * sign;
    });
  }
  return menuCompare ? list.sort(menuCompare) : list;
}