// src/pages/od/ODWorkQueue.jsx
// P05 · My Work Queue (persona: OD Claims Handler – Karthik Subramanian · OD0123)
// Full list of open claims assigned to me – one value per column, full width.
// Today's diary and Alerts open from buttons in the card header as a side drawer.
// Row ⋯ quick actions (no need to open the claim): document reminder, diary follow-up, note, call log.
// They write to the claim's timeline; decisions (reserve, status, surveyor) stay in Claim 360.
// Main buckets = the 5 claim lifecycle stages (Intake · Survey / Investigation · Assessment ·
// Decision · Settlement). Inside each bucket: filters (Show = All open / Due today / SLA breached /
// At risk / Docs pending / NBNR, Stage, Status, Loss type) and the claims table.
// Catalogue refs: Workqueue 159–164, SLA / TAT 165–170, Followup 158, Search 178–181
//
// URL filter: /od/worklist?bucket=all|intake|survey|assessment|decision|settlement
//             &tab=due|breach|risk|docs|nbnr   (dashboard links)

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Clock,
  CheckCircle2,
  ShieldAlert,
  TrendingUp,
  Info,
  Circle,
  CheckCircle,
  Plus,
  X,
  FilterX,
  Inbox,
  CalendarClock,
  Bell,
  Columns3,
  ChevronDown,
  Layers,
  CircleDot,
  Undo2,
  Car,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Check,
  StickyNote,
  Eye,
  FilePen,
  ListFilter,
  ArrowUp,
  ArrowDown,
  ChevronsUpDown,
} from "lucide-react";
import ODShell from "../../components/layout/ODShell";
import { WORK_QUEUE, WORK_STATUSES, DIARY, ALERTS } from "../../data/odHandlerMock";
import { openQueue, closedList } from "../../data/claimLists";
import { readDrill, matchOpen, matchClosed, drillLabel } from "../../data/handlerDashboard";
import ClosedClaimsTable from "../../components/ClosedClaimsTable";
import { claimSlug } from "../../data/odClaimDetail";
import { QuickActionsMenu, QuickActionDialog } from "../../components/QueueQuickActions";
import { logWorkFor, pendingDocsFor, isoToday, NOTE_VISIBILITY } from "../../data/claimWork";

const SLA_RANK = { breach: 0, risk: 1, ok: 2 };

// Main buckets: the claim lifecycle (same names as the Claim 360 stepper)
const LIFECYCLE = [
  { key: "intake", label: "Intake", stages: ["NBNR", "Registered"] },
  { key: "survey", label: "Survey / Investigation", stages: ["Survey pending"] },
  { key: "assessment", label: "Assessment", stages: ["Assessment", "Documents pending"] },
  { key: "decision", label: "Decision", stages: ["Approval"] },
  { key: "settlement", label: "Settlement", stages: ["Repair / DO", "Payment"] },
];
const BUCKET_OF_STAGE = Object.fromEntries(LIFECYCLE.flatMap((b) => b.stages.map((st) => [st, b.key])));
// A claim with the investigator (SIU) sits in Survey / Investigation whatever its stage
const bucketOf = (r) => (r.pendingWith === "SIU / investigator" ? "survey" : BUCKET_OF_STAGE[r.stage] || "intake");
// The open queue is read when the page opens: claims closed in Claim 360 leave it, reopened claims come back
const loadQueue = () => openQueue().map((r) => ({ ...r, bucket: bucketOf(r) }));
// "All" bucket = every open claim, shown first
const inBucket = (r, b) => b === "all" || r.bucket === b;
const BUCKETS = [{ key: "all", label: "All" }, ...LIFECYCLE];

const TABS = [
  { key: "all", label: "All open", test: () => true },
  { key: "due", label: "Due today", test: (r) => dueInfo(r).label === "Today" }, // same rule as the Due column
  { key: "breach", label: "SLA breached", test: (r) => r.sla.status === "breach" },
  { key: "risk", label: "At risk", test: (r) => r.sla.status === "risk" },
  { key: "docs", label: "Docs pending", test: (r) => r.stage === "Documents pending" },
  { key: "nbnr", label: "NBNR", test: (r) => r.stage === "NBNR" },
];


// Stage dot colours (by type of work)
const STAGE_DOT = {
  NBNR: "bg-violet-500",
  Registered: "bg-slate-400",
  "Survey pending": "bg-sky-500",
  Assessment: "bg-indigo-500",
  "Documents pending": "bg-amber-500",
  Approval: "bg-orange-500",
  "Repair / DO": "bg-teal-500",
  Payment: "bg-emerald-500",
};
// Row priority stripe (left edge) by SLA status
const SLA_STRIPE = { breach: "shadow-[inset_3px_0_0_#dc2626]", risk: "shadow-[inset_3px_0_0_#f59e0b]", ok: "shadow-[inset_3px_0_0_#10b981]" };

const SORTS = [
  { key: "priority", label: "Priority" },
  { key: "due", label: "Due date" },
  { key: "oldest", label: "Oldest first" },
  { key: "newest", label: "Newest first" },
  { key: "reserve", label: "Highest reserve" },
];

const uniq = (key) => [...new Set(WORK_QUEUE.map((r) => r[key]))].sort();
const STAGES = [
  "NBNR",
  "Registered",
  "Survey pending",
  "Assessment",
  "Documents pending",
  "Approval",
  "Repair / DO",
  "Payment",
].filter((s) => WORK_QUEUE.some((r) => r.stage === s));
// Work status – fixed order so the filter reads like the claim's progress
const STATUSES = WORK_STATUSES.filter((x) => WORK_QUEUE.some((r) => r.status === x));
const LOSSES = uniq("lossType");

const lakh = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(2)} L` : "₹" + Number(n).toLocaleString("en-IN"));
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = (iso) => `${iso.slice(8, 10)} ${MON[Number(iso.slice(5, 7)) - 1]}`;

/* Table columns – most-used first.
   min = narrowest the column may get. Columns are shown in this order only while they fit at
   their min width; the rest move out automatically (never squeezed, no sideways scroll) and come
   back when there is room. w = share of the spare width. The user can also hide columns. */
const COLUMNS = [
  { key: "claimNo", label: "Claim no", w: 152, min: 152, fixed: true },
  { key: "regNo", label: "Vehicle no", w: 102, min: 102 },
  { key: "insured", label: "Insured", w: 96, min: 96 },
  { key: "stage", label: "Stage", w: 142, min: 142 },
  { key: "status", label: "Status", w: 102, min: 102 },
  { key: "sla", label: "TAT / SLA", title: "Turnaround time (TAT) left against the SLA – minus means breached", w: 92, min: 92, num: (r) => slaMinutes(r.sla) },
  { key: "due", label: "Due", w: 80, min: 80 },
  { key: "regDate", label: "Regd. date", title: "Registered date", w: 94, min: 94, num: (r) => r.regDate },
  { key: "age", label: "Age", w: 58, min: 58, right: true, num: (r) => r.ageDays },
  { key: "reserve", label: "Reserve", w: 82, min: 82, right: true, num: (r) => r.reserve },
  { key: "nextAction", label: "Next action", w: 166, min: 166 },
  { key: "vehicle", label: "Make / model", w: 112, min: 112 },
  { key: "lossType", label: "Loss type", w: 120, min: 120 },
  { key: "lossDate", label: "Loss date", w: 92, min: 92, num: (r) => r.lossDate },
];
// Column sort on number / date columns: normal (the Sort menu) → low to high → high to low → normal
const NEXT_DIR = { "": "asc", asc: "desc", desc: "" };
const COLS_KEY = "smartclaims-wq-hidden-cols-v3";

/* Follow-up due date for each claim, worked out from the SLA time left (relative to today's real date).
   In production this comes from the diary / task due date on the claim. */
const DAY = 86400000;
const todayLocal = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
function dueInfo(r) {
  const t0 = todayLocal();
  if (r.sla.status === "breach") return { label: "Overdue", tone: "red", at: t0.getTime() - DAY };
  if (r.dueToday) return { label: "Today", tone: "amber", at: t0.getTime() };
  const days = /(\d+) d left/.exec(r.sla.label);
  const hours = /(\d+) h left/.exec(r.sla.label);
  let offset;
  if (days) offset = Number(days[1]);
  else {
    // "x h left": the actual deadline time decides today or tomorrow
    const deadline = new Date(Date.now() + Number(hours?.[1] || 24) * 3600000);
    offset = Math.round((new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate()) - t0) / DAY);
    if (offset <= 0) return { label: "Today", tone: "amber", at: t0.getTime() };
  }
  const at = new Date(t0.getTime() + offset * DAY);
  if (offset === 1) return { label: "Tomorrow", tone: "slate", at: at.getTime() };
  return { label: `${String(at.getDate()).padStart(2, "0")} ${MON[at.getMonth()]}`, tone: "plain", at: at.getTime() };
}
const DUE_TONE = {
  red: "bg-red-50 text-red-800 ring-red-200",
  amber: "bg-amber-50 text-amber-900 ring-amber-200",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
};

/* ------------------------------------------------------------------ */
/* Small blocks                                                        */
/* ------------------------------------------------------------------ */
function Card({ title, note, action, children, className = "" }) {
  return (
    <section className={`flex flex-col rounded-lg border border-slate-200 bg-white ${className}`}>
      <div className="flex min-h-9 flex-none flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-0.5">
        <h2 className="truncate text-[13px] font-semibold text-[#0B1F3A]">{title}</h2>
        {action ?? (note && <span className="text-[12px] text-slate-500">{note}</span>)}
      </div>
      {children}
    </section>
  );
}

// Work status chip; hover tells who returned it / who it was resubmitted to, and who has it now
const STATUS_TONE = {
  "Not started": "bg-slate-100 text-slate-700 ring-slate-300",
  "In progress": "bg-sky-50 text-sky-800 ring-sky-200",
  Returned: "bg-rose-50 text-rose-800 ring-rose-200",
  Resubmitted: "bg-violet-50 text-violet-800 ring-violet-200",
};
function StatusChip({ r }) {
  const who = r.pendingWith === "Me (handler)" ? "me" : r.pendingWith;
  const tip =
    r.status === "Returned"
      ? `Returned by ${r.statusBy}: ${r.statusNote}`
      : r.status === "Resubmitted"
        ? `Resubmitted to ${r.statusBy}: ${r.statusNote}`
        : `${r.status} – pending with ${who}`;
  return (
    <span title={tip} className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 text-[12px] font-semibold leading-[18px] ring-1 ring-inset ${STATUS_TONE[r.status]}`}>
      {r.status === "Returned" && <Undo2 className="h-3 w-3" aria-hidden="true" />}
      {r.status}
    </span>
  );
}


// TAT / SLA cell: time left (minus = breached) in the SLA colour, state underneath
const UNIT_MIN = { d: 1440, h: 60, m: 1 };
function slaMinutes(sla) {
  const m = /(\d+)\s*([dhm])/.exec(sla.label);
  const mins = m ? Number(m[1]) * UNIT_MIN[m[2]] : 0;
  return sla.status === "breach" ? -mins : mins;
}
const SLA_TIME = {
  breach: { text: "text-red-700", state: "Breached" },
  risk: { text: "text-amber-700", state: "At risk" },
  ok: { text: "text-emerald-700", state: "On track" },
};
function SlaTime({ sla }) {
  const m = /(\d+)\s*([dhm])/.exec(sla.label);
  const value = m ? `${sla.status === "breach" ? "−" : ""}${m[1]}${m[2]}` : sla.label;
  const t = SLA_TIME[sla.status];
  return (
    <span className="block leading-tight" title={sla.label}>
      <span className={`block text-[13px] font-bold tabular-nums ${t.text}`}>{value}</span>
      <span className="block text-[11px] text-slate-600">{t.state}</span>
    </span>
  );
}

// Compact flag icon next to the claim no (full text on hover / screen reader)
function FlagDot({ text }) {
  const fraud = text === "Fraud flag";
  const Icon = fraud ? ShieldAlert : TrendingUp;
  return (
    <span title={text} className={`grid h-4 w-4 flex-none place-items-center rounded ${fraud ? "bg-red-600 text-white" : "bg-amber-100 text-amber-800"}`}>
      <Icon className="h-2.5 w-2.5" aria-hidden="true" />
      <span className="sr-only">{text}</span>
    </span>
  );
}

// Pill-style filter: "Label: value ▾". Teal when set, with its own × to clear.
// Opens a styled menu (✓ on the current choice, claim count per option, ↑ ↓ Enter Esc).
// Width of the Actions column (view + edit icons) – always shown, never moved out
const ACTIONS_W = 88;
// 9 claims per page; sticky edge shadows so the fixed columns read as separate
const VISIBLE_ROWS = 9;
const STICK_L = "after:pointer-events-none after:absolute after:inset-y-0 after:-right-2 after:w-2 after:bg-gradient-to-r after:from-slate-900/[0.06] after:to-transparent";
const STICK_R = "before:pointer-events-none before:absolute before:inset-y-0 before:-left-2 before:w-2 before:bg-gradient-to-l before:from-slate-900/[0.06] before:to-transparent";
const DIARY_KEY = "smartclaims-diary"; // view · edit · quick actions

function FilterPill({ label, icon: Icon, value, onChange, options, allLabel, showClear = true, counts, align = "left", shape = "pill" }) {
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

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function ODWorkQueue() {
  const [params, setParams] = useSearchParams();
  const [allOpen] = useState(loadQueue);
  const [allClosed] = useState(closedList);
  // Filters carried from a dashboard figure (?stage=…&sla=…&reg=…) – same rule the dashboard counted with
  const drillKey = JSON.stringify(readDrill(params));
  const drill = useMemo(() => JSON.parse(drillKey), [drillKey]);
  const QUEUE = useMemo(() => allOpen.filter((r) => matchOpen(r, drill)), [allOpen, drill]);
  const closed = useMemo(() => allClosed.filter((r) => matchClosed(r, drill)), [allClosed, drill]);
  const removeDrill = (key) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (key) n.delete(key);
        else Object.keys(drill).forEach((k) => n.delete(k));
        return n;
      },
      { replace: true }
    );
  const view = params.get("view") === "closed" ? "closed" : "open";
  const setView = (v) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (v === "closed") n.set("view", "closed");
        else n.delete("view");
        return n;
      },
      { replace: true }
    );
  const navigate = useNavigate();
  // Eye icon / row click → Claim 360 read only; paper-and-pen icon → Claim 360 ready to work on
  const openClaim = (claimNo) => navigate(`/od/claims/${claimSlug(claimNo)}`);
  // row click → open, unless the click was on a control in the row or the user was selecting text
  const editClaim = (claimNo) => navigate(`/od/claims/${claimSlug(claimNo)}?view=work&mode=edit`);
  const initialTab = TABS.some((t) => t.key === params.get("tab")) ? params.get("tab") : "all";
  // Bucket from the URL; a dashboard link with only ?tab= opens the bucket with most of those claims
  // Opens on "All"; ?bucket= picks a lifecycle bucket (dashboard links with ?tab= open All with that filter)
  const initialBucket = BUCKETS.some((x) => x.key === params.get("bucket")) ? params.get("bucket") : "all";

  const [bucket, setBucketState] = useState(initialBucket);
  const [tab, setTabState] = useState(initialTab);
  const [q, setQ] = useState("");
  const [stage, setStage] = useState("");
  const [pending, setPending] = useState("");
  const [loss, setLoss] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false); // filter pills stay hidden until the Filters button is pressed
  const [sort, setSort] = useState("priority");
  const [colSort, setColSort] = useState({ key: "", dir: "" }); // header sort; overrides the Sort menu while set
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState("");

  const [drawer, setDrawer] = useState(() => (params.get("alerts") ? "alerts" : null)); // null | "diary" | "alerts" (bell → ?alerts=1)
  // Bell → "View alerts in My Work Queue": arriving from another page uses ?alerts=1 (read above);
  // when already on this page the header sends an event instead.
  useEffect(() => {
    const open = () => setDrawer("alerts");
    window.addEventListener("smartclaims:open-alerts", open);
    return () => window.removeEventListener("smartclaims:open-alerts", open);
  }, []);
  useEffect(() => {
    if (!params.get("alerts")) return;
    const next = new URLSearchParams(params);
    next.delete("alerts");
    setParams(next, { replace: true }); // tidy the URL
  }, [params, setParams]);
  const [colsOpen, setColsOpen] = useState(false);
  const [hidden, setHidden] = useState(() => {
    try {
      const saved = localStorage.getItem(COLS_KEY);
      if (saved) return JSON.parse(saved);
      return [];
    } catch {
      return [];
    }
  });
  const wanted = COLUMNS.filter((c) => !hidden.includes(c.key));
  // Fit columns to the table width (measured live)
  const tableBox = useRef(null);
  const [boxW, setBoxW] = useState(() => Math.max(320, window.innerWidth - 24));
  useEffect(() => {
    const el = tableBox.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([e]) => setBoxW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // All chosen columns are shown. Claim no (left) and Actions (right) stay fixed; the columns in
  // between scroll sideways when they do not fit. Spare width is shared out so the table fills the card.
  const cols = wanted;
  const noRoom = [];
  const usedMin = cols.reduce((t, c) => t + c.w, 0);
  const spare = Math.max(0, boxW - ACTIONS_W - usedMin);
  const colWidth = (c) => Math.round(c.w + (spare * c.w) / (usedMin || 1));
  const tableW = Math.max(boxW, usedMin + ACTIONS_W);
  function toggleCol(key) {
    setHidden((h) => {
      const next = h.includes(key) ? h.filter((k) => k !== key) : [...h, key];
      try {
        localStorage.setItem(COLS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }
  // Diary is kept for the browser session, so follow-ups added from quick actions stay
  const [diary, setDiary] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(DIARY_KEY) || "null") || DIARY;
    } catch {
      return DIARY;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(DIARY_KEY, JSON.stringify(diary));
    } catch {
      /* ignore */
    }
  }, [diary]);
  // Row quick actions
  const [quick, setQuick] = useState(null); // { kind, row, pendingDocs }
  const [quickTick, setQuickTick] = useState(0); // re-read pending counts after an action
  // Diary: after ticking an item done, a small note box opens to record what was done
  const [noteFor, setNoteFor] = useState(null); // index of the diary item whose note box is open
  const [noteDraft, setNoteDraft] = useState("");
  const nowHM = () => new Date().toTimeString().slice(0, 5);
  function toggleDiary(idx) {
    const item = diary[idx];
    setDiary((list) => list.map((x, j) => (j === idx ? { ...x, done: !x.done } : x)));
    if (!item.done) {
      setNoteFor(idx); // just completed → ask what was done
      setNoteDraft(item.note || "");
    } else if (noteFor === idx) setNoteFor(null);
  }
  function saveDiaryNote(e) {
    e.preventDefault();
    const text = noteDraft.trim();
    if (!text) return;
    setDiary((list) => list.map((x, j) => (j === noteFor ? { ...x, note: text, noteAt: nowHM() } : x)));
    setNoteFor(null);
    setNoteDraft("");
  }
  const [adding, setAdding] = useState(false);
  const [newItem, setNewItem] = useState({ time: "17:00", claimNo: "", text: "" });

  function syncUrl(b, t) {
    const next = new URLSearchParams(params);
    next.set("bucket", b);
    if (t === "all") next.delete("tab");
    else next.set("tab", t);
    setParams(next, { replace: true });
  }
  function setTab(t) {
    setTabState(t);
    setPage(1);
    syncUrl(bucket, t);
  }
  // Main bucket. Keeps the quick-filter tab (e.g. SLA breached) unless that tab has no claims there.
  function setBucket(b) {
    const keep = tab === "all" || QUEUE.some((r) => inBucket(r, b) && TABS.find((t) => t.key === tab).test(r));
    const t = keep ? tab : "all";
    setBucketState(b);
    setTabState(t);
    setStage("");
    setPending("");
    setLoss("");
    setPage(1);
    syncUrl(b, t);
  }

  function notBuilt(what) {
    setToast(`${what} – this page comes in a later build step.`);
    window.clearTimeout(notBuilt.t);
    notBuilt.t = window.setTimeout(() => setToast(""), 2600);
  }

  // Claims in the selected bucket; tab counts are on the whole bucket
  const bucketRows = useMemo(() => QUEUE.filter((r) => inBucket(r, bucket)), [bucket, QUEUE]);
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, bucketRows.filter(t.test).length])), [bucketRows]);
  // Bucket bar: claims, breached and at-risk per lifecycle stage
  const bucketStats = useMemo(
    () =>
      Object.fromEntries(
        BUCKETS.map((b) => {
          const list = QUEUE.filter((r) => inBucket(r, b.key));
          return [b.key, { n: list.length, breach: list.filter((r) => r.sla.status === "breach").length, risk: list.filter((r) => r.sla.status === "risk").length }];
        })
      ),
    [QUEUE]
  );
  // Tabs shown in this bucket: Docs pending / NBNR only where they apply
  const tabsHere = TABS.filter((t) => !["docs", "nbnr"].includes(t.key) || counts[t.key] > 0 || t.key === tab);
  // Filter options: only values that exist in this bucket, so no option is ever empty
  const stagesHere = STAGES.filter((st) => bucketRows.some((r) => r.stage === st));
  const pendingHere = STATUSES.filter((x) => bucketRows.some((r) => r.status === x));
  const lossHere = LOSSES.filter((x) => bucketRows.some((r) => r.lossType === x));

  const filtered = useMemo(() => {
    const t = TABS.find((x) => x.key === tab);
    const term = q.trim().toLowerCase();
    const list = bucketRows.filter(
      (r) =>
        t.test(r) &&
        (!stage || r.stage === stage) &&
        (!pending || r.status === pending) &&
        (!loss || r.lossType === loss) &&
        (!term ||
          r.claimNo.toLowerCase().includes(term) ||
          r.regNo.toLowerCase().replace(/\s/g, "").includes(term.replace(/\s/g, "")) ||
          r.insured.toLowerCase().includes(term) ||
          r.vehicle.toLowerCase().includes(term))
    );
    const by = {
      priority: (a, b) => SLA_RANK[a.sla.status] - SLA_RANK[b.sla.status] || b.ageDays - a.ageDays,
      oldest: (a, b) => b.ageDays - a.ageDays,
      newest: (a, b) => a.ageDays - b.ageDays,
      reserve: (a, b) => b.reserve - a.reserve,
      due: (a, b) => dueInfo(a).at - dueInfo(b).at || SLA_RANK[a.sla.status] - SLA_RANK[b.sla.status],
    }[sort];
    const col = colSort.dir && COLUMNS.find((c) => c.key === colSort.key);
    if (col) {
      const sign = colSort.dir === "asc" ? 1 : -1;
      return [...list].sort((a, b) => {
        const x = col.num(a);
        const y = col.num(b);
        return (x < y ? -1 : x > y ? 1 : 0) * sign || by(a, b);
      });
    }
    return [...list].sort(by);
  }, [bucketRows, tab, q, stage, pending, loss, sort, colSort]);

  // Claim counts shown in each filter menu: what you would get by picking that option
  const optionCounts = useMemo(() => {
    const t = TABS.find((x) => x.key === tab);
    const term = q.trim().toLowerCase();
    const base = bucketRows.filter(
      (r) =>
        t.test(r) &&
        (!term ||
          r.claimNo.toLowerCase().includes(term) ||
          r.regNo.toLowerCase().replace(/\s/g, "").includes(term.replace(/\s/g, "")) ||
          r.insured.toLowerCase().includes(term) ||
          r.vehicle.toLowerCase().includes(term))
    );
    const countBy = (field, keep) => {
      const rows = base.filter(keep);
      const m = { __all: rows.length };
      rows.forEach((r) => (m[r[field]] = (m[r[field]] || 0) + 1));
      return m;
    };
    return {
      stage: countBy("stage", (r) => (!pending || r.status === pending) && (!loss || r.lossType === loss)),
      pending: countBy("status", (r) => (!stage || r.stage === stage) && (!loss || r.lossType === loss)),
      loss: countBy("lossType", (r) => (!stage || r.stage === stage) && (!pending || r.status === pending)),
    };
  }, [bucketRows, tab, q, stage, pending, loss]);

  // 9 claims per page; Claim no and Actions stay fixed while the columns between scroll sideways
  const pages = Math.max(1, Math.ceil(filtered.length / VISIBLE_ROWS));
  const curPage = Math.min(page, pages);
  const rows = filtered.slice((curPage - 1) * VISIBLE_ROWS, curPage * VISIBLE_ROWS);
  const anyFilter = q || tab !== "all" || stage || pending || loss;

  function applySearch(text) {
    setQ(text);
    setPage(1);
  }

  function clearFilters() {
    setQ("");
    if (tab !== "all") setTab("all");
    setStage("");
    setPending("");
    setLoss("");
    setPage(1);
  }

  function addDiary(e) {
    e.preventDefault();
    if (!newItem.claimNo || !newItem.text.trim()) return;
    setDiary((list) =>
      [...list, { ...newItem, text: newItem.text.trim(), done: false }].sort((a, b) => a.time.localeCompare(b.time))
    );
    setNewItem({ time: "17:00", claimNo: "", text: "" });
    setAdding(false);
  }

  function doQuick({ docs, time, date, text, vis, outcome }) {
    const { kind, row } = quick;
    if (kind === "remind") {
      logWorkFor(row.claimNo, "Document reminder sent", `${docs.join(", ")} · SMS + email to insured`, (w) => ({
        ...w,
        docs: Object.fromEntries([
          ...Object.entries(w.docs),
          ...docs.map((n) => {
            const d = quick.pendingDocs.find((x) => x.name === n);
            return [n, { ...w.docs[n], status: d.status, requestedOn: d.requestedOn || isoToday(), reminders: (d.reminders || 0) + 1 }];
          }),
        ]),
      }));
      setToast(`Reminder sent for ${docs.length} document(s) · ${row.claimNo}`);
    } else if (kind === "diary") {
      setDiary((list) => [...list, { date, time, claimNo: row.claimNo, text, done: false }].sort((a, b) => a.time.localeCompare(b.time)));
      logWorkFor(row.claimNo, "Follow-up set", `${text} · ${date} ${time}`);
      setToast(date === todayIso ? `Added to today's diary at ${time}` : `Follow-up set for ${new Date(date + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} at ${time}`);
    } else if (kind === "note") {
      const v = NOTE_VISIBILITY.find((x) => x.key === vis);
      logWorkFor(row.claimNo, "Note added", text, undefined, { visibility: v.label });
      setToast(`Note added to ${row.claimNo}`);
    } else {
      logWorkFor(row.claimNo, "Call logged", `${outcome}${text ? ` – ${text}` : ""}`);
      setToast(`Call logged on ${row.claimNo}`);
    }
    window.clearTimeout(doQuick.t);
    doQuick.t = window.setTimeout(() => setToast(""), 2600);
    setQuick(null);
    setQuickTick((t) => t + 1);
  }

  const [todayIso] = useState(isoToday);
  const diaryLeft = diary.filter((d) => !d.done && (!d.date || d.date <= todayIso)).length;
  const upcoming = diary.filter((d) => d.date && d.date > todayIso).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));

  // What each column shows – one value per cell
  function cell(key, r) {
    switch (key) {
      case "claimNo":
        return (
          <span className="flex min-w-0 items-center gap-1">
            <span className="whitespace-nowrap font-mono text-[12px] font-semibold text-teal-800">{r.claimNo}</span>
            {r.flags.map((f) => (
              <FlagDot key={f} text={f} />
            ))}
          </span>
        );
      case "regNo":
        return <span className="tabular-nums text-slate-700">{r.regNo}</span>;
      case "stage":
        return (
          <span className="flex min-w-0 items-center gap-1.5 font-medium text-slate-800">
            <span className={`h-1.5 w-1.5 flex-none rounded-full ${STAGE_DOT[r.stage] || "bg-slate-400"}`} aria-hidden="true" />
            <span className="truncate">{r.stage}</span>
          </span>
        );
      case "status":
        return <StatusChip r={r} />;
      case "sla":
        return <SlaTime sla={r.sla} />;
      case "due": {
        const d = dueInfo(r);
        return d.tone === "plain" ? (
          <span className="tabular-nums text-slate-700">{d.label}</span>
        ) : (
          <span className={`rounded px-1.5 text-[12px] font-semibold leading-[18px] ring-1 ring-inset ${DUE_TONE[d.tone]}`}>{d.label}</span>
        );
      }
      case "age":
        return <span className="text-slate-700">{r.ageDays} d</span>;
      case "reserve":
        return <span className="text-slate-700">{inr(r.reserve)}</span>;
      case "lossDate":
        return <span className="tabular-nums text-slate-600">{fmtDate(r.lossDate)}</span>;
      case "regDate":
        return <span className="tabular-nums text-slate-700">{fmtDate(r.regDate)} {r.regDate.slice(0, 4)}</span>;
      default:
        return <span className="text-slate-700">{r[key]}</span>;
    }
  }

  // Esc closes the drawer
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e) => e.key === "Escape" && setDrawer(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  return (
    <ODShell
      active="queue"
      title="My Work Queue"
      subtitle={
        view === "closed"
          ? `${closed.length}${closed.length !== allClosed.length ? ` of ${allClosed.length}` : ""} closed claims · most recent first`
          : `${QUEUE.length}${QUEUE.length !== allOpen.length ? ` of ${allOpen.length}` : ""} open claims assigned to me · priority order`
      }
      onNavigateMissing={notBuilt}
    >
      <div className="flex flex-col gap-2">
        {/* ================= Queue (full width) ================= */}
        <Card
          title={
            // Open / Closed – closed claims sit outside the SLA queue (catalogue 130, 131, 134)
            <span className="inline-flex rounded-lg bg-slate-100 p-0.5" role="tablist" aria-label="Open or closed claims">
              {[
                ["open", "Open", QUEUE.length],
                ["closed", "Closed", closed.length],
              ].map(([k, l, n]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={view === k}
                  onClick={() => setView(k)}
                  className={`flex h-7 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold ${view === k ? "bg-white text-[#0B1F3A] shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                >
                  {l}
                  <span className={`rounded px-1.5 text-[11px] ${view === k ? "bg-teal-700 text-white" : "bg-slate-200 text-slate-600"}`}>{n}</span>
                </button>
              ))}
            </span>
          }
          action={
            <span className="flex flex-wrap items-center gap-2">
              {view === "open" && (
              <span className="text-[12px] text-slate-500">
                Showing <b className="font-semibold text-slate-700">{filtered.length}</b> of {bucketRows.length}
                <span className="mx-1.5 text-slate-300">·</span>
                Reserve <b className="font-semibold text-slate-700">{lakh(filtered.reduce((t, r) => t + r.reserve, 0))}</b>
              </span>
              )}
              <button
                type="button"
                onClick={() => setDrawer("diary")}
                aria-expanded={drawer === "diary"}
                className={`flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-semibold ${
                  drawer === "diary" ? "border-teal-700 bg-teal-50 text-teal-900" : "border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                Today's diary
                <span className="rounded bg-teal-700 px-1.5 text-[11px] text-white">{diaryLeft}</span>
              </button>
              <button
                type="button"
                onClick={() => setDrawer("alerts")}
                aria-expanded={drawer === "alerts"}
                className={`flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-semibold ${
                  drawer === "alerts" ? "border-teal-700 bg-teal-50 text-teal-900" : "border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                Alerts
                <span className="rounded bg-red-600 px-1.5 text-[11px] text-white">{ALERTS.length}</span>
              </button>
            </span>
          }
        >
          {/* Filters carried from a dashboard figure – remove one, or all */}
          {Object.keys(drill).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-teal-50/60 px-3 py-1.5" aria-label="Filters from the dashboard">
              <span className="text-[12px] font-semibold text-teal-900">From dashboard</span>
              {Object.entries(drill).map(([k, v]) => (
                <span key={k} className="inline-flex items-center gap-1 rounded-md bg-white px-2 text-[12px] font-medium leading-6 text-slate-700 ring-1 ring-inset ring-teal-200">
                  {drillLabel(k, v)}
                  <button type="button" onClick={() => removeDrill(k)} aria-label={`Remove filter ${drillLabel(k, v)}`} className="-mr-1 grid h-5 w-5 place-items-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-800">
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <button type="button" onClick={() => removeDrill()} className="ml-1 text-[12px] font-semibold text-teal-700 hover:underline">
                Clear all
              </button>
            </div>
          )}
          {view === "closed" ? (
            <ClosedClaimsTable rows={closed} onOpen={(no, edit) => navigate(`/od/claims/${claimSlug(no)}${edit ? "?view=work&mode=edit" : ""}`)} />
          ) : (
          <>
          {/* Main buckets – claim lifecycle */}
          {/* One row: compact lifecycle stepper on the left, SLA notices + Filters / Sort / Columns on the right */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-slate-200 bg-slate-50/70 px-2.5 py-2">
          <div role="tablist" aria-label="Claim lifecycle" className="flex flex-wrap items-center gap-1.5">
            {BUCKETS.map((b, i) => {
              const on = bucket === b.key;
              const st = bucketStats[b.key];
              return (
                <button
                  key={b.key}
                  role="tab"
                  type="button"
                  aria-selected={on}
                  onClick={() => setBucket(b.key)}
                  className={`relative flex h-8 flex-none items-center gap-1.5 rounded-lg border bg-white pl-1.5 pr-1.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition ${
                    on ? "border-teal-600 ring-2 ring-teal-600/15" : "border-slate-200 hover:border-slate-300 hover:shadow-[0_2px_6px_rgba(15,23,42,0.08)]"
                  }`}
                >
                  <span
                    className={`grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-bold ${
                      on ? "bg-teal-700 text-white" : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {b.key === "all" ? <Layers className="h-3 w-3" aria-hidden="true" /> : i}
                  </span>
                  <span className={`whitespace-nowrap text-[12.5px] font-semibold ${on ? "text-teal-900" : "text-slate-700"}`}>{b.label}</span>
                  <span
                    className={`flex-none rounded-full px-1.5 text-[11.5px] font-bold leading-[18px] ${on ? "bg-teal-700 text-white" : "bg-white text-slate-700 ring-1 ring-inset ring-slate-200"}`}
                  >
                    {st.n}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* Text filter chip – set when an alert is clicked (search itself is in the header) */}
            {q && (
              <span className="flex h-8 min-w-0 items-center gap-1 rounded-full border border-teal-600 bg-teal-50 pl-3 pr-1 text-[12px] font-semibold text-teal-900">
                <span className="truncate">“{q}”</span>
                <button type="button" onClick={() => applySearch("")} aria-label="Remove search filter" className="grid h-6 w-6 flex-none place-items-center rounded-full text-teal-700 hover:bg-teal-100">
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            )}
            {anyFilter && (
              <button type="button" onClick={clearFilters} className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold text-teal-700 hover:bg-teal-50">
                <FilterX className="h-3.5 w-3.5" aria-hidden="true" />
                Clear all
              </button>
            )}

            <div className="ml-auto flex items-center gap-2">
              {/* SLA notice for the selected stage card – click to show just those claims */}
              {(() => {
                const st = bucketStats[bucket];
                const name = BUCKETS.find((b) => b.key === bucket)?.label;
                if (!st.breach && !st.risk)
                  return (
                    <span className="flex h-8 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-[12px] font-semibold text-emerald-800" title={`${name}: no claim breached or at risk`}>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> All on track
                    </span>
                  );
                return (
                  <span className="flex items-center gap-1.5" aria-label={`${name}: ${st.breach} breached, ${st.risk} at risk`}>
                    {st.breach > 0 && (
                      <button
                        type="button"
                        aria-pressed={tab === "breach"}
                        onClick={() => { setTab(tab === "breach" ? "all" : "breach"); setPage(1); }}
                        title={`${name} – show only SLA breached`}
                        className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold ring-1 ring-inset ${tab === "breach" ? "bg-red-700 text-white ring-red-700" : "bg-red-50 text-red-800 ring-red-200 hover:ring-red-400"}`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        {st.breach} breached
                      </button>
                    )}
                    {st.risk > 0 && (
                      <button
                        type="button"
                        aria-pressed={tab === "risk"}
                        onClick={() => { setTab(tab === "risk" ? "all" : "risk"); setPage(1); }}
                        title={`${name} – show only at risk`}
                        className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold ring-1 ring-inset ${tab === "risk" ? "bg-amber-700 text-white ring-amber-700" : "bg-amber-50 text-amber-900 ring-amber-200 hover:ring-amber-400"}`}
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {st.risk} at risk
                      </button>
                    )}
                  </span>
                );
              })()}
              {/* Filters button – opens / closes the filter pills; the badge counts filters still applied while closed */}
              {(() => {
                const active = [tab !== "all", stage, pending, loss].filter(Boolean).length;
                return (
                  <button
                    type="button"
                    onClick={() => setFiltersOpen((v) => !v)}
                    aria-expanded={filtersOpen}
                    aria-controls="wq-filters"
                    aria-label={`Filters${active ? ` (${active} applied)` : ""}`}
                    className={`flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-semibold ${
                      filtersOpen || active ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"
                    }`}
                  >
                    <ListFilter className="h-4 w-4" aria-hidden="true" />
                    Filters
                    {active > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-teal-700 px-1 text-[10.5px] font-bold text-white" aria-hidden="true">{active}</span>}
                  </button>
                );
              })()}
              <FilterPill
                label="Sort"
                icon={ArrowUpDown}
                value={sort}
                onChange={(v) => { setSort(v || "priority"); setColSort({ key: "", dir: "" }); }}
                options={SORTS}
                showClear={false}
                align="right"
                shape="box"
              />
            <div className="relative">
              <button
                type="button"
                onClick={() => setColsOpen((v) => !v)}
                aria-expanded={colsOpen}
                aria-label={`Columns${hidden.length ? ` (${COLUMNS.length - hidden.length} shown)` : ""}`}
                title="Columns"
                className={`flex h-8 items-center justify-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-semibold ${
                  hidden.length ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden min-[1500px]:inline">Columns</span>
                {hidden.length ? <span>{`${COLUMNS.length - hidden.length}`}</span> : null}
              </button>
              {colsOpen && (
                <>
                  <button type="button" aria-label="Close columns menu" className="fixed inset-0 z-20 cursor-default" onClick={() => setColsOpen(false)} />
                  <div className="absolute right-0 top-full z-30 mt-1 w-52 rounded-md border border-slate-200 bg-white py-1 shadow-lg">
                    <p className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Show columns</p>
                    {COLUMNS.map((c) => (
                      <label key={c.key} className={`flex items-center gap-2 px-3 py-1 text-[12.5px] ${c.fixed ? "text-slate-500" : "cursor-pointer text-slate-700 hover:bg-slate-50"}`}>
                        <input type="checkbox" checked={!hidden.includes(c.key)} disabled={c.fixed} onChange={() => toggleCol(c.key)} className="h-3.5 w-3.5 accent-teal-700" />
                        <span className="flex-1">{c.title || c.label}</span>
                        {noRoom.includes(c.key) && <span className="text-[11px] text-amber-700">no room</span>}
                      </label>
                    ))}
                    {noRoom.length > 0 && (
                      <p className="border-t border-slate-100 px-3 pb-1 pt-1.5 text-[12px] leading-snug text-slate-500">
                        “No room” columns appear when the screen is wider, or when you untick other columns.
                      </p>
                    )}
                    {hidden.length > 0 && (
                      <button type="button" onClick={() => { setHidden([]); try { localStorage.removeItem(COLS_KEY); } catch { /* ignore */ } }} className="mt-1 w-full border-t border-slate-100 px-3 pt-1.5 text-left text-[12px] font-medium text-teal-700 hover:underline">
                        Show all columns
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
            </div>
          </div>

          </div>
          {/* Filter row – opens under the toolbar from the Filters button */}
          {filtersOpen && (
          <div id="wq-filters" className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-white px-2.5 py-2">
          {/* Show – was the All open / Due today / SLA breached / At risk / Docs pending / NBNR tabs */}
          <FilterPill
            label="Show"
            icon={Eye}
            value={tab === "all" ? "" : tab}
            onChange={(v) => setTab(v || "all")}
            options={tabsHere.filter((t) => t.key !== "all").map((t) => ({ key: t.key, label: t.label }))}
            allLabel="All open"
            counts={{ __all: counts.all, ...counts }}
          />
          <FilterPill label="Stage" icon={Layers} value={stage} onChange={(v) => { setStage(v); setPage(1); }} options={stagesHere} allLabel="All" counts={optionCounts.stage} />
          <FilterPill label="Status" icon={CircleDot} value={pending} onChange={(v) => { setPending(v); setPage(1); }} options={pendingHere} allLabel="All" counts={optionCounts.pending} />
          <FilterPill label="Loss type" icon={Car} value={loss} onChange={(v) => { setLoss(v); setPage(1); }} options={lossHere} allLabel="All" counts={optionCounts.loss} />
          </div>
          )}

          {/* Table – one value per column; claim no stays visible when scrolling sideways */}
          {/* about 9 rows in view; header, Claim no and Actions stay put while the rest scrolls */}
          <div ref={tableBox} tabIndex={0} aria-label="Claims – scroll sideways for more columns" className="relative overflow-x-auto overflow-y-hidden overscroll-x-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600/40" >
            <table className="table-fixed border-separate border-spacing-0 text-left text-[12px]" style={{ width: tableW }}>
              <colgroup>
                {cols.map((c) => (
                  <col key={c.key} style={{ width: colWidth(c) }} />
                ))}
                <col style={{ width: ACTIONS_W }} />
              </colgroup>
              <thead>
                <tr className="whitespace-nowrap bg-slate-50 text-[11px] uppercase tracking-normal text-slate-500">
                  {cols.map((c) => {
                    const dir = colSort.key === c.key ? colSort.dir : "";
                    const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ChevronsUpDown;
                    return (
                      <th
                        key={c.key}
                        scope="col"
                        title={c.title}
                        aria-sort={c.num ? (dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none") : undefined}
                        className={`sticky top-0 border-b border-slate-200 bg-slate-50 py-2 align-bottom font-semibold leading-tight ${c.fixed ? `left-0 z-30 pl-3 pr-1 ${STICK_L}` : "z-20 px-1"} ${c.right ? "text-right" : ""} truncate`}
                      >
                        {c.num ? (
                          <button
                            type="button"
                            onClick={() => {
                              const next = colSort.key === c.key ? NEXT_DIR[colSort.dir] : "asc";
                              setColSort({ key: next ? c.key : "", dir: next });
                              setPage(1);
                            }}
                            title={dir === "asc" ? "Low to high – click for high to low" : dir === "desc" ? "High to low – click for normal order" : "Click to sort low to high"}
                            className={`inline-flex max-w-full items-center gap-1 align-bottom font-semibold uppercase leading-tight hover:text-slate-900 ${dir ? "text-teal-800" : ""} ${c.right ? "flex-row-reverse" : ""}`}
                          >
                            <span className="truncate">{c.label}</span>
                            <Icon className={`h-3.5 w-3.5 flex-none ${dir ? "text-teal-700" : "text-slate-400"}`} aria-hidden="true" />
                          </button>
                        ) : Array.isArray(c.label) ? (
                          c.label.map((l) => <span key={l} className="block">{l}</span>)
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
                {rows.map((r) => (
                  <tr
                    key={r.claimNo}
                    // the claim opens only from the eye (view) or edit icon in Actions – a row click does nothing
                    className="group whitespace-nowrap"
                  >
                    {cols.map((c) => (
                      <td
                        key={c.key}
                        title={["vehicle", "insured", "lossType", "stage", "nextAction"].includes(c.key) ? String(r[c.key]) : undefined}
                        className={`border-b border-slate-100 ${c.key === "sla" && r.sla.status === "breach" ? "bg-red-50" : "bg-white"} py-2 group-hover:bg-[#eef8f6] ${c.fixed ? `sticky left-0 z-10 pl-3 pr-1 ${SLA_STRIPE[r.sla.status]} ${STICK_L}` : "px-1"} ${
                          c.right ? "text-right tabular-nums" : ""
                        } truncate`}
                      >
                        {cell(c.key, r)}
                      </td>
                    ))}
                    {/* Actions: view (eye) · edit (paper and pen) */}
                    <td className={`sticky right-0 z-10 border-b border-slate-100 bg-white px-1 py-1.5 group-hover:bg-[#eef8f6] ${STICK_R}`}>
                      <span className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => openClaim(r.claimNo)}
                          aria-label={`View claim ${r.claimNo}`}
                          title="View claim (read only)"
                          className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-sky-50 hover:text-sky-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => editClaim(r.claimNo)}
                          aria-label={`Edit claim ${r.claimNo}`}
                          title="Edit claim – open and work on it"
                          className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-teal-50 hover:text-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40"
                        >
                          <FilePen className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <QuickActionsMenu
                          key={quickTick}
                          row={r}
                          pendingCount={pendingDocsFor(r.claimNo).length}
                          onPick={(kind) => setQuick({ kind, row: r, pendingDocs: pendingDocsFor(r.claimNo) })}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {rows.length === 0 && (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <Inbox className="h-8 w-8 text-slate-300" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-700">No claims match these filters</p>
                <button type="button" onClick={clearFilters} className="text-[12px] font-medium text-teal-700 hover:underline">
                  Clear filters
                </button>
              </div>
            )}
          </div>

          {/* Pagination – 9 claims per page */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-1.5 text-[12px] text-slate-500">
            <span>
              {filtered.length === 0 ? "0 claims" : `${(curPage - 1) * VISIBLE_ROWS + 1}–${Math.min(curPage * VISIBLE_ROWS, filtered.length)} of ${filtered.length} claims`}
            </span>
            <nav aria-label="Pages" className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage(Math.max(1, curPage - 1))}
                disabled={curPage === 1}
                aria-label="Previous page"
                className="flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
              </button>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  aria-current={n === curPage ? "page" : undefined}
                  aria-label={`Page ${n}`}
                  className={`h-7 min-w-7 rounded-md px-2 text-[12px] font-medium ${n === curPage ? "bg-[#0B1F3A] text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-50"}`}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPage(Math.min(pages, curPage + 1))}
                disabled={curPage === pages}
                aria-label="Next page"
                className="flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          </div>
          </>
          )}
        </Card>

      </div>

      {/* ================= Today's diary / Alerts – compact card, sized to its content ================= */}
      {drawer && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={drawer === "diary" ? "Today's diary" : "Alerts"}>
          <button type="button" aria-label="Close panel" onClick={() => setDrawer(null)} className="absolute inset-0 cursor-default bg-slate-900/10" />
          {/* Same size for Today's diary and Alerts (sized to their content); the list scrolls inside if it grows */}
          <aside className="absolute right-3 top-[92px] flex h-[min(272px,calc(100vh-104px))] w-[400px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl max-sm:top-[128px] max-sm:h-[min(272px,calc(100vh-140px))]">
            <div className="flex h-10 flex-none items-center justify-between gap-3 border-b border-slate-200 pl-2 pr-1.5">
              <div role="tablist" aria-label="Panel" className="flex gap-1">
                {[
                  ["diary", "Today's diary", `${diaryLeft} open`],
                  ["alerts", "Alerts", `${ALERTS.length} new`],
                ].map(([k, label, n]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={drawer === k}
                    onClick={() => setDrawer(k)}
                    className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold ${
                      drawer === k ? "bg-[#0B1F3A] text-white" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {label}
                    <span className={`text-[11px] font-medium ${drawer === k ? "text-white/70" : "text-slate-500"}`}>{n}</span>
                  </button>
                ))}
              </div>
              <span className="flex items-center gap-0.5">
                {/* Small + to add a diary item (diary tab only) */}
                {drawer === "diary" && (
                  <button
                    type="button"
                    onClick={() => setAdding((v) => !v)}
                    aria-expanded={adding}
                    aria-label={adding ? "Cancel adding a follow-up" : "Add a follow-up"}
                    title={adding ? "Cancel" : "Add a follow-up"}
                    className={`grid h-7 w-7 place-items-center rounded-md transition ${adding ? "bg-teal-50 text-teal-700" : "text-slate-500 hover:bg-slate-100 hover:text-teal-700"}`}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button type="button" onClick={() => setDrawer(null)} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-md text-slate-500 hover:bg-slate-100">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </span>
            </div>

            <div className="min-h-0 overflow-y-auto pb-1">
              {drawer === "diary" ? (
                <>
            {adding && (
              <form onSubmit={addDiary} className="mx-3 mt-2 flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-1.5">
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[11px] text-slate-500">Time</span>
                    <input
                      type="time"
                      value={newItem.time}
                      onChange={(e) => setNewItem((n) => ({ ...n, time: e.target.value }))}
                      className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[12px]"
                    />
                  </label>
                  <label className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[11px] text-slate-500">Claim</span>
                    <select
                      value={newItem.claimNo}
                      onChange={(e) => setNewItem((n) => ({ ...n, claimNo: e.target.value }))}
                      className="h-7 rounded border border-slate-300 bg-white py-0 pl-1.5 pr-6 font-mono text-[12px]"
                      required
                    >
                      <option value="">Select claim</option>
                      {QUEUE.map((r) => (
                        <option key={r.claimNo} value={r.claimNo}>
                          {r.claimNo}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-slate-500">Follow-up</span>
                  <input
                    type="text"
                    value={newItem.text}
                    onChange={(e) => setNewItem((n) => ({ ...n, text: e.target.value }))}
                    placeholder="e.g. Call surveyor for report"
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-[12px]"
                    required
                  />
                </label>
                <button type="submit" className="h-7 rounded bg-teal-700 text-[12px] font-semibold text-white hover:bg-teal-800">
                  Add to diary
                </button>
              </form>
            )}
            <ul className="flex flex-col px-1.5 py-1">
              {diary.map((d, idx) => d.date && d.date > todayIso ? null : (
                <li key={d.time + d.claimNo + idx} className="rounded">
                  <button
                    type="button"
                    onClick={() => toggleDiary(idx)}
                    aria-pressed={d.done}
                    title={d.done ? "Mark as not done" : "Mark as done"}
                    className="flex w-full items-start gap-2 rounded px-1.5 py-1 text-left hover:bg-slate-50"
                  >
                    {d.done ? (
                      <CheckCircle className="mt-px h-3.5 w-3.5 flex-none text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Circle className="mt-px h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[12px] leading-tight ${d.done ? "text-slate-500 line-through" : "text-slate-800"}`}>
                        {d.text}
                      </span>
                      <span className="block font-mono text-[11px] text-slate-500">{d.claimNo}</span>
                    </span>
                    <span className="flex-none text-[12px] font-semibold tabular-nums text-slate-600">{d.time}</span>
                  </button>

                  {/* Completion note – what was done */}
                  {d.done && noteFor === idx ? (
                    <form onSubmit={saveDiaryNote} className="mb-1.5 ml-7 mr-1.5 flex flex-col gap-1.5">
                      <label className="sr-only" htmlFor={`diary-note-${idx}`}>
                        What was done
                      </label>
                      <textarea
                        id={`diary-note-${idx}`}
                        autoFocus
                        rows={2}
                        maxLength={200}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) saveDiaryNote(e);
                          if (e.key === "Escape") {
                            e.stopPropagation();
                            setNoteFor(null);
                          }
                        }}
                        placeholder="What was done? e.g. Called insured – DL copy will be emailed today"
                        className="w-full resize-none rounded-md border border-teal-300 bg-white px-2 py-1.5 text-[12px] leading-snug text-slate-800 placeholder:text-slate-500 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">{noteDraft.trim().length}/200 · Ctrl + Enter to save</span>
                        <span className="flex gap-1.5">
                          <button type="button" onClick={() => setNoteFor(null)} className="h-6 rounded px-2 text-[12px] font-medium text-slate-600 hover:bg-slate-100">
                            Later
                          </button>
                          <button
                            type="submit"
                            disabled={!noteDraft.trim()}
                            className="h-6 rounded bg-teal-700 px-2.5 text-[12px] font-semibold text-white hover:bg-teal-800 disabled:opacity-40"
                          >
                            Save note
                          </button>
                        </span>
                      </div>
                    </form>
                  ) : d.done && d.note ? (
                    <div className="mb-1 ml-7 mr-1.5 flex items-start gap-1.5 rounded-md bg-emerald-50/70 px-2 py-1 text-[12px] leading-snug text-slate-700 ring-1 ring-inset ring-emerald-100">
                      <StickyNote className="mt-0.5 h-3 w-3 flex-none text-emerald-700" aria-hidden="true" />
                      <span className="min-w-0 flex-1 whitespace-normal break-words">{d.note}</span>
                      <span className="flex-none text-[11px] tabular-nums text-slate-500">{d.noteAt}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setNoteFor(idx);
                          setNoteDraft(d.note);
                        }}
                        aria-label="Edit note"
                        title="Edit note"
                        className="grid h-4 w-4 flex-none place-items-center rounded text-slate-500 hover:text-teal-700"
                      >
                        <FilePen className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  ) : d.done ? (
                    <button
                      type="button"
                      onClick={() => {
                        setNoteFor(idx);
                        setNoteDraft("");
                      }}
                      className="mb-1 ml-7 flex items-center gap-1 rounded px-1 text-[12px] font-medium text-teal-700 hover:underline"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      Add note – what was done
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {/* Follow-ups dated after today (catalogue 161 – diary dates) */}
            {upcoming.length > 0 && (
              <div className="mx-3 mb-2 border-t border-slate-100 pt-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Upcoming</p>
                <ul>
                  {upcoming.map((d, i) => (
                    <li key={i} className="flex items-start gap-2 py-0.5 text-[12px] text-slate-700">
                      <span className="min-w-0 flex-1">
                        {d.text} <span className="font-mono text-[11px] text-slate-500">{d.claimNo}</span>
                      </span>
                      <span className="flex-none text-[12px] tabular-nums text-slate-500">
                        {new Date(d.date + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} · {d.time}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
                </>
              ) : (
            <ul className="flex flex-col px-1.5 py-1">
              {ALERTS.map((a) => {
                const s = {
                  critical: { Icon: ShieldAlert, cls: "text-red-700 bg-red-50" },
                  warning: { Icon: TrendingUp, cls: "text-amber-800 bg-amber-50" },
                  info: { Icon: Info, cls: "text-sky-800 bg-sky-50" },
                }[a.severity];
                const claim = a.text.split(" ")[0];
                return (
                  <li key={a.title + a.text}>
                    <button
                      type="button"
                      onClick={() => {
                        // Open the All bucket and show only this claim
                        const b = "all";
                        setBucketState(b);
                        setTabState("all");
                        setStage("");
                        syncUrl(b, "all");
                        setQ(claim);
                        setPage(1);
                        setDrawer(null);
                      }}
                      title="Show this claim in the queue"
                      className="flex w-full items-start gap-2 rounded px-1.5 py-1 text-left hover:bg-slate-50"
                    >
                      <span className={`grid h-6 w-6 flex-none place-items-center rounded ${s.cls}`}>
                        <s.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-[12px] font-semibold text-slate-800">{a.title}</span>
                          <span className="flex-none text-[11px] text-slate-500">{a.time}</span>
                        </span>
                        <span className="block text-[12px] leading-snug text-slate-600">{a.text}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
              )}
            </div>
          </aside>
        </div>
      )}

      {quick && <QuickActionDialog kind={quick.kind} row={quick.row} pendingDocs={quick.pendingDocs} onCancel={() => setQuick(null)} onDone={doQuick} />}

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </ODShell>
  );
}