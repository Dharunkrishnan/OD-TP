// src/components/QueueKit.jsx
// The table pieces of the Claims Handler's My Work Queue, shared with the Claims Manager's queues
// (Approvals, Team Work Queue) so all three look and behave the same:
//   QueueTable  – one value per column, claim no fixed on the left, Actions fixed on the right,
//                 sideways scroll for the rest, SLA colour stripe, sortable number / date headings
//   SlaTime     – TAT / SLA cell: time left (minus = breached) in the SLA colour, state underneath
//   DueChip     – Overdue / Today / Tomorrow / date
//   StatusChip  – Not started · In progress · Returned · Resubmitted (and decision outcomes)
//   StageDot    – coloured dot + stage
//   RowMenu     – the "···" quick actions on a row
//   ColumnsMenu – show / hide columns (remembered in this browser)
//   Pager       – 9 rows a page, numbered pages

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Columns3, Inbox, MoreHorizontal, Undo2 } from "lucide-react";
import { NEXT_DIR } from "./SortControls";

export const PAGE_ROWS = 9;
export const SLA_STRIPE = { breach: "shadow-[inset_3px_0_0_#dc2626]", risk: "shadow-[inset_3px_0_0_#f59e0b]", ok: "shadow-[inset_3px_0_0_#10b981]" };
const STICK_L = "after:pointer-events-none after:absolute after:inset-y-0 after:-right-2 after:w-2 after:bg-gradient-to-r after:from-slate-900/[0.06] after:to-transparent";
const STICK_R = "before:pointer-events-none before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-gradient-to-l before:from-slate-900/[0.06] before:to-transparent";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDay = (d) => {
  const x = d instanceof Date ? d : new Date(String(d).length > 10 ? d : `${d}T00:00:00`);
  return `${String(x.getDate()).padStart(2, "0")} ${MON[x.getMonth()]} ${x.getFullYear()}`;
};

/* ---------------- SLA ---------------- */
const UNIT_MIN = { d: 1440, h: 60, m: 1 };
/** minutes left on the SLA (minus = breached) – for sorting */
export function slaMinutes(sla) {
  const m = /(\d+)\s*([dhm])/.exec(sla.label || "");
  const v = m ? Number(m[1]) * UNIT_MIN[m[2]] : 0;
  return sla.status === "breach" ? -v : v;
}
const SLA_TIME = {
  breach: { text: "text-red-700", state: "Breached" },
  risk: { text: "text-amber-700", state: "At risk" },
  ok: { text: "text-emerald-700", state: "On track" },
};
export function SlaTime({ sla }) {
  const m = /(\d+)\s*([dhm])/.exec(sla.label || "");
  const value = m ? `${sla.status === "breach" ? "−" : ""}${m[1]}${m[2]}` : sla.label;
  const t = SLA_TIME[sla.status];
  return (
    <span className="block leading-tight" title={sla.label}>
      <span className={`block text-[13px] font-bold tabular-nums ${t.text}`}>{value}</span>
      <span className="block text-[11px] text-slate-600">{t.state}</span>
    </span>
  );
}

/* ---------------- Due ---------------- */
const DAY = 86400000;
const today0 = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
/** Overdue / Today / Tomorrow / date, worked out from the SLA (same rule as My Work Queue) */
export function dueInfo({ sla, dueToday }) {
  const t0 = today0();
  if (sla.status === "breach") return { label: "Overdue", tone: "red", at: t0.getTime() - DAY };
  if (dueToday) return { label: "Today", tone: "amber", at: t0.getTime() };
  const mins = Math.max(0, slaMinutes(sla));
  const deadline = new Date(Date.now() + mins * 60000);
  const offset = Math.round((new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate()) - t0) / DAY);
  if (offset <= 0) return { label: "Today", tone: "amber", at: t0.getTime() };
  const at = new Date(t0.getTime() + offset * DAY);
  if (offset === 1) return { label: "Tomorrow", tone: "slate", at: at.getTime() };
  return { label: `${String(at.getDate()).padStart(2, "0")} ${MON[at.getMonth()]}`, tone: "plain", at: at.getTime() };
}
const DUE_TONE = {
  red: "bg-red-50 text-red-800 ring-red-200",
  amber: "bg-amber-50 text-amber-900 ring-amber-200",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
};
export function DueChip({ due }) {
  if (due.tone === "plain") return <span className="text-slate-700">{due.label}</span>;
  return <span className={`inline-block rounded px-1.5 text-[12px] font-semibold leading-[18px] ring-1 ring-inset ${DUE_TONE[due.tone]}`}>{due.label}</span>;
}

/* ---------------- Status & stage ---------------- */
export const STATUS_TONE = {
  "Not started": "bg-slate-100 text-slate-700 ring-slate-300",
  "In progress": "bg-sky-50 text-sky-800 ring-sky-200",
  Returned: "bg-rose-50 text-rose-800 ring-rose-200",
  Resubmitted: "bg-violet-50 text-violet-800 ring-violet-200",
};
export function StatusChip({ label, tone, title }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 text-[12px] font-semibold leading-[18px] ring-1 ring-inset ${tone || STATUS_TONE[label] || "bg-slate-100 text-slate-700 ring-slate-200"}`}>
      {label === "Returned" && <Undo2 className="h-3 w-3" aria-hidden="true" />}
      {label}
    </span>
  );
}
export function StageDot({ color, children }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 font-medium text-slate-900">
      <span className={`h-2 w-2 flex-none rounded-full ${color || "bg-slate-400"}`} aria-hidden="true" />
      <span className="truncate">{children}</span>
    </span>
  );
}

/* ---------------- Menus ---------------- */
function useOutside(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open, setOpen]);
  return ref;
}

/** "···" quick actions; items = [{ label, Icon, onClick, note }] */
export function RowMenu({ label, items }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && !menuRef.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  // the menu is placed against the window, so the table's sideways scroll never clips it
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const below = window.innerHeight - r.bottom > 200;
          setPos({ right: window.innerWidth - r.right, ...(below ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 }) });
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions – ${label}`}
        title="More actions"
        className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>
      {open &&
        createPortal(
        <div ref={menuRef} role="menu" style={pos || undefined} className="fixed z-50 w-60 rounded-xl border border-slate-200 bg-white p-1 text-left shadow-xl">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className="flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-50"
            >
              <it.Icon className="mt-0.5 h-4 w-4 flex-none text-slate-500" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block whitespace-normal text-[12.5px] font-semibold text-slate-800">{it.label}</span>
                {it.note && <span className="block whitespace-normal text-[11.5px] text-slate-500">{it.note}</span>}
              </span>
            </button>
          ))}
        </div>,
          document.body
        )}
    </div>
  );
}

/** Columns button: tick to show or hide; hidden = array of column keys */
export function ColumnsMenu({ columns, hidden, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useOutside(open, setOpen);
  const optional = columns.filter((c) => !c.fixed);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Columns${hidden.length ? ` (${columns.length - hidden.length} shown)` : ""}`}
        title="Columns"
        className={`flex h-8 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-semibold ${hidden.length ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"}`}
      >
        <Columns3 className="h-4 w-4" aria-hidden="true" />
        {hidden.length ? <span>{columns.length - hidden.length}</span> : null}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Show columns</p>
          {optional.map((c) => (
            <label key={c.key} className="flex cursor-pointer items-center gap-2 px-3 py-1 text-[12.5px] text-slate-700 hover:bg-slate-50">
              <input type="checkbox" className="h-3.5 w-3.5 accent-teal-700" checked={!hidden.includes(c.key)} onChange={() => onChange(hidden.includes(c.key) ? hidden.filter((k) => k !== c.key) : [...hidden, c.key])} />
              {c.title || c.label}
            </label>
          ))}
          {hidden.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full border-t border-slate-100 px-3 pt-1.5 text-left text-[12px] font-medium text-teal-700 hover:underline">
              Show all columns
            </button>
          )}
        </div>
      )}
    </div>
  );
}
/** hidden columns remembered per page */
export function useHiddenColumns(key) {
  const [hidden, setHidden] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
    } catch {
      return [];
    }
  });
  const set = (h) => {
    setHidden(h);
    try {
      localStorage.setItem(key, JSON.stringify(h));
    } catch {
      /* storage unavailable */
    }
  };
  return [hidden, set];
}

/* ---------------- Table ---------------- */
/**
 * columns: [{ key, label, title?, w (px), fixed?, right?, num? (sortable), breach? (red cell when breached) }]
 * cell(key, row) renders a cell · actions(row) renders the Actions cell · stripe(row) = "breach" | "risk" | "ok"
 * colSort / setColSort – heading sort ({ key, dir })
 */
export function QueueTable({ columns, rows, rowKey, cell, actions, actionsW = 112, stripe, breached, colSort, setColSort, lead, empty }) {
  const minW = columns.reduce((t, c) => t + c.w, 0) + actionsW + (lead ? lead.w : 0);
  return (
    <div tabIndex={0} aria-label="Claims – scroll sideways for more columns" className="relative overflow-x-auto overflow-y-hidden overscroll-x-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600/40">
      <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[12px]" style={{ minWidth: minW }}>
        <colgroup>
          {lead && <col style={{ width: lead.w }} />}
          {columns.map((c) => (
            <col key={c.key} style={{ width: c.w }} />
          ))}
          <col style={{ width: actionsW }} />
        </colgroup>
        <thead>
          <tr className="whitespace-nowrap bg-slate-50 text-[11px] uppercase tracking-normal text-slate-500">
            {lead && <th scope="col" className={`sticky left-0 top-0 z-30 border-b border-slate-200 bg-slate-50 py-2 pl-3 align-bottom`}>{lead.head}</th>}
            {columns.map((c) => {
              const dir = colSort?.key === c.key ? colSort.dir : "";
              const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ChevronsUpDown;
              return (
                <th
                  key={c.key}
                  scope="col"
                  title={c.title}
                  style={c.fixed && lead ? { left: lead.w } : undefined}
                  aria-sort={c.num ? (dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none") : undefined}
                  className={`sticky top-0 truncate border-b border-slate-200 bg-slate-50 py-2 align-bottom font-semibold leading-tight ${c.fixed ? `z-30 ${lead ? "pl-1" : "left-0 pl-3"} pr-1 ${STICK_L}` : "z-20 px-1"} ${c.right ? "text-right" : ""}`}
                >
                  {c.num ? (
                    <button
                      type="button"
                      onClick={() => {
                        const next = colSort.key === c.key ? NEXT_DIR[colSort.dir] : "asc";
                        setColSort({ key: next ? c.key : "", dir: next });
                      }}
                      title={dir === "asc" ? "Low to high – click for high to low" : dir === "desc" ? "High to low – click for normal order" : "Click to sort low to high"}
                      className={`inline-flex max-w-full items-center gap-1 align-bottom font-semibold uppercase leading-tight hover:text-slate-900 ${dir ? "text-teal-800" : ""} ${c.right ? "flex-row-reverse" : ""}`}
                    >
                      <span className="truncate">{c.label}</span>
                      <Icon className={`h-3.5 w-3.5 flex-none ${dir ? "text-teal-700" : "text-slate-400"}`} aria-hidden="true" />
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
            <th scope="col" className={`sticky right-0 top-0 z-30 border-b border-slate-200 bg-slate-50 px-1.5 py-2 text-center align-bottom font-semibold leading-tight ${STICK_R}`}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const sl = stripe(r);
            return (
              <tr key={rowKey(r)} className="group whitespace-nowrap">
                {lead && <td className={`sticky left-0 z-10 border-b border-slate-100 bg-white py-2 pl-3 group-hover:bg-[#eef8f6] ${SLA_STRIPE[sl] || ""}`}>{lead.cell(r)}</td>}
                {columns.map((c) => (
                  <td
                    key={c.key}
                    style={c.fixed && lead ? { left: lead.w } : undefined}
                    className={`truncate border-b border-slate-100 py-2 group-hover:bg-[#eef8f6] ${c.breach && breached(r) ? "bg-red-50" : "bg-white"} ${
                      c.fixed ? `sticky z-10 ${lead ? "pl-1" : `left-0 pl-3 ${SLA_STRIPE[sl] || ""}`} pr-1 ${STICK_L}` : "px-1"
                    } ${c.right ? "text-right tabular-nums" : ""}`}
                  >
                    {cell(c.key, r)}
                  </td>
                ))}
                <td className={`sticky right-0 z-10 border-b border-slate-100 bg-white px-1 py-1.5 group-hover:bg-[#eef8f6] ${STICK_R}`}>
                  <span className="flex items-center justify-center gap-1">{actions(r)}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
          <Inbox className="h-8 w-8 text-slate-300" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-700">{empty || "No claims match these filters"}</p>
        </div>
      )}
    </div>
  );
}

/* ---------------- Pager ---------------- */
function pageList(cur, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = [...new Set([1, cur - 1, cur, cur + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((x, y) => x - y);
  return set.flatMap((n, i) => (i && n - set[i - 1] > 1 ? ["…", n] : [n]));
}
export function Pager({ total, page, onPage, unit = "claims" }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_ROWS));
  const cur = Math.min(page, pages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-1.5 text-[12px] text-slate-500">
      <span>{total ? `${(cur - 1) * PAGE_ROWS + 1}–${Math.min(cur * PAGE_ROWS, total)} of ${total} ${unit}` : `0 ${unit}`}</span>
      <nav aria-label="Pages" className="flex items-center gap-1">
        <button type="button" onClick={() => onPage(Math.max(1, cur - 1))} disabled={cur === 1} aria-label="Previous page" className="flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
        </button>
        {pageList(cur, pages).map((n, i) =>
          n === "…" ? (
            <span key={`gap${i}`} className="px-1 text-slate-400">
              …
            </span>
          ) : (
            <button key={n} type="button" onClick={() => onPage(n)} aria-current={n === cur ? "page" : undefined} aria-label={`Page ${n}`} className={`h-7 min-w-7 rounded-md px-2 text-[12px] font-medium ${n === cur ? "bg-[#0B1F3A] text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
              {n}
            </button>
          )
        )}
        <button type="button" onClick={() => onPage(Math.min(pages, cur + 1))} disabled={cur === pages} aria-label="Next page" className="flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
          Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}