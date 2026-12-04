// src/pages/od/ODTeamQueue.jsx
// OD Claims Manager – Team Work Queue with Reallocate built in (route /od/team-queue)
// Persona: Priya Raghavan · OD0150 · Claims Manager, Chennai
//
// Only what a manager needs here:
//   - every open claim of the team, worst SLA first
//   - same layout as the handler's My Work Queue: handler switch + search · lifecycle chips · SLA notices ·
//     Filters button (Show · Status · Pending with · Loss type) · Sort menu · 9 rows a page · no counts on tabs
//   - who has it (handler column, on-leave marker, moved-from note)
//   - Reallocate: one claim, ticked claims, or all / due-today claims of a handler on leave
//     → one handler, or spread across the team (lowest load first); reason mandatory
//   - quick read-only preview of a claim
// Deep links: ?handler=OD0145  ?show=breach|risk|due
//
// Demo data: the team's claims come from src/data/odManagerData.js (shared with the dashboard).
// Reallocations are kept for this browser session only (sessionStorage).
// Replace with: GET /od/manager/team-queue · POST /od/manager/reallocate { claimNos, toUserId, reason, remarks }

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  BellRing,
  Copy,
  PanelRight,
  Car,
  CheckCircle2,
  CircleDot,
  FilterX,
  ShieldAlert,
  TrendingUp,
  Check,
  Clock,
  Eye,
  ListFilter,
  Plane,
  Search,
  Shuffle,
  Undo2,
  User,
  X,
  XCircle,
} from "lucide-react";
import { SortMenu, sortRows } from "../../components/SortControls";
import FilterPill from "../../components/FilterPill";
import { QueueTable, SlaTime, DueChip, dueInfo, slaMinutes, StatusChip, StageDot, RowMenu, ColumnsMenu, useHiddenColumns, Pager, PAGE_ROWS, fmtDay } from "../../components/QueueKit";
import { WORK_STATUSES } from "../../data/odHandlerMock";
import ODShell from "../../components/layout/ODShell";
import { auditLog, useAuth, getRole } from "../../auth";
import { claimSlug } from "../../data/odClaimDetail";
import { TEAM, HANDLER_CAPACITY } from "../../data/odTeamMock";
import { TEAM_CLAIMS, STAGE_ORDER, KEYS, readStore, saveStore } from "../../data/odManagerData";

/* ================================================================== */
/* Helpers                                                             */
/* ================================================================== */
const PAGE_SIZE = PAGE_ROWS; // 9, same as My Work Queue
const SLA_RANK = { breach: 0, risk: 1, ok: 2 };
const HANDLER = Object.fromEntries(TEAM.map((h) => [h.userId, h]));
const first = (n) => n.split(" ")[0];
const lakh = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(2)} L` : "₹" + Number(n).toLocaleString("en-IN"));
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");

const SHOW = [
  { key: "all", label: "All open" },
  { key: "breach", label: "Breached" },
  { key: "risk", label: "At risk" },
  { key: "due", label: "Due today" },
];
// Same Sort menu as the handler's My Work Queue; SLA, Age and Reserve headings also sort
const SORTS = [
  { key: "priority", label: "Priority" },
  { key: "due", label: "Due date" },
  { key: "oldest", label: "Oldest first" },
  { key: "newest", label: "Newest first" },
  { key: "reserve", label: "Highest reserve" },
];
const REASONS = ["Handler on leave", "Workload balancing", "Needs specialist (total loss / theft / SIU)", "Conflict of interest", "Customer escalation", "Other"];

const STAGE_DOT = {
  NBNR: "bg-slate-400",
  Registered: "bg-slate-400",
  "Survey pending": "bg-sky-500",
  Assessment: "bg-indigo-500",
  "Documents pending": "bg-amber-500",
  Approval: "bg-orange-500",
  "Repair / DO": "bg-teal-500",
  Payment: "bg-emerald-500",
};

// columns – same as My Work Queue (one value per column) plus Handler
const TQ_COLS = [
  { key: "claim", label: "Claim no", w: 170, fixed: true },
  { key: "vehicle", label: "Vehicle no", w: 108 },
  { key: "insured", label: "Insured", w: 130 },
  { key: "handler", label: "Handler", w: 104 },
  { key: "stage", label: "Stage", w: 160 },
  { key: "status", label: "Status", w: 112 },
  { key: "sla", label: "TAT / SLA", title: "Turnaround time (TAT) left against the SLA – minus means breached", w: 88, num: true, breach: true },
  { key: "due", label: "Due", w: 92 },
  { key: "regd", label: "Regd. date", title: "Registration date", w: 104, num: true },
  { key: "age", label: "Age", w: 64, num: true, right: true },
  { key: "reserve", label: "Reserve", w: 100, num: true, right: true },
  { key: "pending", label: "Pending with", w: 130 },
  { key: "next", label: "Next action", w: 220 },
];

// work status – same four values and colours as the handler's queue.
// Karthik's claims carry their real status; for the demo handlers it is worked out from stage and age.
// registration date from the claim age (demo data has no stored date for the other handlers)
const TODAY = new Date();
const regDateOf = (c) => (c.regDate ? c.regDate : new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate() - c.ageDays));
const STATUS_KEYS = ["Not started", "In progress", "Returned", "Resubmitted"];
function statusOf(c) {
  if (c.status && STATUS_KEYS.includes(c.status)) return c.status;
  const n = Number(c.claimNo.slice(-4));
  if ((c.stage === "Registered" || c.stage === "NBNR") && c.ageDays <= 3) return "Not started";
  if (n % 17 === 0) return "Returned";
  if (c.stage === "Approval" && n % 2) return "Resubmitted";
  return "In progress";
}

// compact flag icon next to the claim no (full text on hover / screen reader)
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

// short chip names so the lifecycle fits on one row (full name on hover)
const CHIP_LABEL = { "Survey pending": "Survey", "Documents pending": "Docs pending" };

const readMoves = () => readStore(KEYS.moves);
const saveMoves = (m) => saveStore(KEYS.moves, m);

function SlaChip({ sla }) {
  const map = {
    breach: ["bg-red-50 text-red-700 ring-red-200", AlertTriangle],
    risk: ["bg-amber-50 text-amber-800 ring-amber-200", Clock],
    ok: ["bg-emerald-50 text-emerald-700 ring-emerald-200", Check],
  };
  const [tone, Icon] = map[sla.status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-px text-[12px] font-semibold ring-1 ring-inset ${tone}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {sla.label}
    </span>
  );
}

function spreadPlan(claims, loads, exclude) {
  const live = { ...loads };
  const targets = TEAM.filter((h) => h.status !== "leave" && !exclude.includes(h.userId));
  return claims.map((c) => {
    const to = targets.reduce((best, h) => (live[h.userId] < live[best.userId] ? h : best), targets[0]);
    live[to.userId] += 1;
    return { claimNo: c.claimNo, to: to.userId };
  });
}

function ReallocateDialog({ claims, loads, onCancel, onConfirm, defaultReason }) {
  const fromIds = [...new Set(claims.map((c) => c.effHandler))];
  const many = claims.length > 1;
  const [mode, setMode] = useState(many && fromIds.every((id) => HANDLER[id].status === "leave") ? "spread" : "one");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState(defaultReason || "");
  const [remarks, setRemarks] = useState("");
  const [overOk, setOverOk] = useState(false);
  const [tried, setTried] = useState(false);
  const firstRef = useRef(null);

  useEffect(() => {
    firstRef.current?.focus();
    const esc = (e) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onCancel]);

  const fromCounts = fromIds.map((id) => `${first(HANDLER[id].name)} (${claims.filter((c) => c.effHandler === id).length})`).join(", ");
  const reserve = claims.reduce((t, c) => t + c.reserve, 0);
  const breached = claims.filter((c) => c.sla.status === "breach").length;
  const plan = mode === "spread" ? spreadPlan(claims, loads, fromIds) : to ? claims.map((c) => ({ claimNo: c.claimNo, to })) : [];
  const incoming = plan.reduce((m, p) => ({ ...m, [p.to]: (m[p.to] || 0) + 1 }), {});
  const overList = Object.entries(incoming).filter(([id, n]) => loads[id] + n > HANDLER_CAPACITY);

  const errors = {};
  if (mode === "one" && !to) errors.to = "Choose a handler.";
  if (!reason) errors.reason = "Select a reason.";
  if (reason === "Other" && remarks.trim().length < 10) errors.remarks = "Write at least 10 characters.";
  if (overList.length && !overOk) errors.over = "Tick to confirm, or choose another handler.";
  const valid = Object.keys(errors).length === 0;
  const err = (k) => (tried ? errors[k] : null);

  function submit(e) {
    e.preventDefault();
    setTried(true);
    if (valid) onConfirm({ plan, reason, remarks: remarks.trim() });
  }

  const inputCls = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="realloc-title" className="flex max-h-[calc(100vh-32px)] w-full max-w-[520px] flex-col overflow-hidden rounded-xl bg-white shadow-[0_24px_60px_rgba(11,31,58,0.3)]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <h2 id="realloc-title" className="text-[15px] font-semibold text-[#0B1F3A]">
              Reallocate {claims.length} claim{many ? "s" : ""}
            </h2>
            <p className="truncate text-[12px] text-slate-500">
              From {fromCounts} · reserve {lakh(reserve)}
              {breached ? ` · ${breached} breached` : ""}
            </p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-md text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 space-y-3 overflow-y-auto px-4 py-3">
          {many && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-[12.5px]" role="radiogroup" aria-label="How to reallocate">
              {[
                ["one", "Assign to one handler"],
                ["spread", "Spread across the team"],
              ].map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={mode === k}
                  onClick={() => setMode(k)}
                  className={`h-8 rounded-md font-semibold ${mode === k ? "bg-white text-[#0B1F3A] shadow-sm" : "text-slate-600 hover:text-slate-800"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          )}

          {mode === "one" ? (
            <div>
              <p className="mb-1 text-[12px] font-medium text-slate-700">
                New handler <span className="text-red-600">*</span>
              </p>
              <ul className="space-y-1" role="radiogroup" aria-label="New handler">
                {TEAM.filter((h) => !(fromIds.length === 1 && h.userId === fromIds[0])).map((h, i) => {
                  const leave = h.status === "leave";
                  const after = loads[h.userId] + claims.length;
                  const over = after > HANDLER_CAPACITY;
                  const on = to === h.userId;
                  return (
                    <li key={h.userId}>
                      <button
                        ref={i === 0 ? firstRef : undefined}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={leave}
                        onClick={() => setTo(h.userId)}
                        className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left ${
                          leave ? "cursor-not-allowed border-slate-100 bg-slate-50 opacity-60" : on ? "border-teal-600 bg-teal-50/70 ring-1 ring-teal-600" : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <span className={`grid h-4 w-4 flex-none place-items-center rounded-full border-[1.5px] ${on ? "border-teal-600" : "border-slate-400"}`} aria-hidden="true">
                          {on && <span className="h-2 w-2 rounded-full bg-teal-600" />}
                        </span>
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="block text-[13px] font-medium text-slate-800">
                            {h.name} <span className="font-mono text-[11px] font-normal text-slate-500">{h.userId}</span>
                          </span>
                          <span className="block text-[12px] text-slate-500">
                            {leave ? h.leaveNote : `${h.breached} breached · ${h.atRisk} at risk · SLA ${h.slaMet}%`}
                          </span>
                        </span>
                        {!leave && (
                          <span className="flex-none text-right text-[12px] leading-tight tabular-nums">
                            <span className="block text-slate-500">
                              {loads[h.userId]} → <b className={over ? "text-red-700" : "text-slate-900"}>{after}</b>
                              <span className="text-slate-500">/{HANDLER_CAPACITY}</span>
                            </span>
                            {over && <span className="text-[11px] font-semibold text-red-700">Over capacity</span>}
                          </span>
                        )}
                        {leave && <Plane className="h-4 w-4 flex-none text-slate-500" aria-label="On leave" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {err("to") && <p className="mt-1 text-[12px] text-red-700">{err("to")}</p>}
            </div>
          ) : (
            <div>
              <p className="mb-1 text-[12px] font-medium text-slate-700">Each claim goes to the handler with the lowest load at that moment (worst SLA first)</p>
              <table className="w-full text-[12.5px] tabular-nums">
                <tbody className="divide-y divide-slate-100">
                  {TEAM.filter((h) => h.status !== "leave" && !fromIds.includes(h.userId)).map((h) => {
                    const n = incoming[h.userId] || 0;
                    const after = loads[h.userId] + n;
                    return (
                      <tr key={h.userId}>
                        <td className="py-1 text-slate-800">{h.name}</td>
                        <td className="py-1 text-right font-semibold text-teal-800">{n ? `+${n}` : "–"}</td>
                        <td className="py-1 pl-3 text-right text-slate-500">
                          {loads[h.userId]} → <b className={after > HANDLER_CAPACITY ? "text-red-700" : "text-slate-900"}>{after}</b>/{HANDLER_CAPACITY}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {overList.length > 0 && (
            <div>
              <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                <input type="checkbox" checked={overOk} onChange={(e) => setOverOk(e.target.checked)} className="mt-0.5 h-4 w-4 accent-teal-700" />
                <span>
                  {overList.map(([id]) => first(HANDLER[id].name)).join(", ")} will go over capacity ({HANDLER_CAPACITY}). Assign anyway.
                </span>
              </label>
              {err("over") && <p className="mt-1 text-[12px] text-red-700">{err("over")}</p>}
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-slate-700">
              Reason <span className="text-red-600">*</span>
            </span>
            <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} aria-invalid={!!err("reason")}>
              <option value="">Select</option>
              {REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            {err("reason") && <span className="mt-1 block text-[12px] text-red-700">{err("reason")}</span>}
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-slate-700">
              Remarks {reason === "Other" && <span className="text-red-600">*</span>}
            </span>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value.slice(0, 300))}
              rows={2}
              className="w-full resize-none rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              aria-invalid={!!err("remarks")}
            />
            {err("remarks") ? (
              <span className="mt-1 block text-[12px] text-red-700">{err("remarks")}</span>
            ) : (
              <span className="mt-1 block text-[12px] text-slate-500">Both handlers are notified. The SLA clock keeps running – reallocation does not reset TAT.</span>
            )}
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
          <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 text-[13px] font-semibold text-white hover:bg-[#13305a]">
            <Shuffle className="h-4 w-4" aria-hidden="true" /> Reallocate
          </button>
        </div>
      </form>
    </div>
  );
}

/* ================================================================== */
/* Claim preview (read-only)                                           */
/* ================================================================== */
function Preview({ c, move, onClose, onReallocate, onOpen }) {
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const rows = [
    ["Handler", HANDLER[c.effHandler].name + (move ? ` (from ${first(HANDLER[move.from].name)})` : "")],
    ["Insured", c.insured],
    ["Vehicle", `${c.vehicle} · ${c.regNo}`],
    ["Loss type", c.lossType],
    ["Stage", c.stage],
    ["Pending with", c.pendingWith],
    ["Age", `${c.ageDays} days since registration`],
    ["Reserve", inr(c.reserve)],
    ["Next action", c.nextAction],
  ];
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/20" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={`Claim ${c.claimNo}`} className="flex h-full w-full max-w-[380px] flex-col bg-white shadow-[-12px_0_32px_rgba(11,31,58,0.15)]">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <p className="font-mono text-[14px] font-semibold text-[#0B1F3A]">{c.claimNo}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              <SlaChip sla={c.sla} />
              {c.dueToday && <span className="rounded bg-slate-100 px-1.5 py-px text-[12px] font-semibold text-slate-700">Due today</span>}
              {c.flags.map((f) => (
                <span key={f} className="rounded bg-amber-50 px-1.5 py-px text-[12px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                  {f}
                </span>
              ))}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-md text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <dl className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[96px_1fr] gap-2 border-b border-slate-50 py-1.5 text-[12.5px]">
              <dt className="text-slate-500">{k}</dt>
              <dd className="text-slate-800">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2 border-t border-slate-100 px-4 py-3">
          <button type="button" onClick={onReallocate} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] text-[13px] font-semibold text-white hover:bg-[#13305a]">
            <Shuffle className="h-4 w-4" aria-hidden="true" /> Reallocate
          </button>
          {c.real && (
            <button type="button" onClick={onOpen} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
              <Eye className="h-4 w-4" aria-hidden="true" /> Open Claim 360
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

/* ================================================================== */
/* Page                                                                */
/* ================================================================== */
export default function ODTeamQueue() {
  const { user } = useAuth();
  if (getRole(user, "OD")?.role !== "CLAIMS_MANAGER") return <NotForRole />;
  return <TeamQueuePage />;
}

function NotForRole() {
  const navigate = useNavigate();
  return (
    <ODShell active="teamqueue" title="Team Work Queue">
      <div className="mx-auto mt-6 max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center">
        <XCircle className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
        <h2 className="mt-2 text-[15px] font-semibold text-[#0B1F3A]">Team Work Queue is for the Claims Manager</h2>
        <p className="mt-1 text-[13px] text-slate-500">Change role from your name at the top right → Select role.</p>
        <button type="button" onClick={() => navigate("/od/dashboard")} className="mt-4 h-9 rounded-lg bg-[#0B1F3A] px-3 text-[13px] font-semibold text-white">
          Go to my dashboard
        </button>
      </div>
    </ODShell>
  );
}

function TeamQueuePage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [moves, setMoves] = useState(readMoves);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const [pending, setPending] = useState("");
  const [status, setStatus] = useState("");
  const [loss, setLoss] = useState("");
  const [sort, setSort] = useState("priority");
  const [colSort, setColSort] = useState({ key: "", dir: "" }); // heading sort; overrides the Sort menu while set
  const [hiddenCols, setHiddenCols] = useHiddenColumns("smartclaims-tq-cols");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(() => new Set());
  const [dialog, setDialog] = useState(null); // { claims, reason }
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);

  const handlerKey = params.get("handler") || "all";
  const show = SHOW.some((x) => x.key === params.get("show")) ? params.get("show") : "all";
  // a filter carried from the dashboard opens the filter row so the manager sees it
  const [filtersOpen, setFiltersOpen] = useState(show !== "all");
  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (!v || v === "all") next.delete(k);
    else next.set(k, v);
    setParams(next, { replace: true });
    setPage(1);
    setSelected(new Set());
  };

  // claims with their current handler (after this session's reallocations) and work status
  const claims = useMemo(() => TEAM_CLAIMS.map((c) => ({ ...c, effHandler: moves[c.claimNo]?.to || c.handlerId, status: statusOf(c) })), [moves]);
  const loads = useMemo(() => Object.fromEntries(TEAM.map((h) => [h.userId, claims.filter((c) => c.effHandler === h.userId).length])), [claims]);

  const showTest = { all: () => true, breach: (c) => c.sla.status === "breach", risk: (c) => c.sla.status === "risk", due: (c) => c.dueToday };
  const byHandler = claims.filter((c) => handlerKey === "all" || c.effHandler === handlerKey);
  const inStage = byHandler.filter((c) => !stage || c.stage === stage);
  const q = query.trim().toLowerCase();
  const filteredList = inStage
    .filter(showTest[show])
    .filter((c) => !pending || c.pendingWith === pending)
    .filter((c) => !status || c.status === status)
    .filter((c) => !loss || c.lossType === loss)
    .filter((c) => !q || [c.claimNo, c.insured, c.regNo, c.vehicle].some((v) => v.toLowerCase().includes(q)));
  const SORT_FN = {
    priority: (x, y) => SLA_RANK[x.sla.status] - SLA_RANK[y.sla.status] || Number(y.dueToday) - Number(x.dueToday) || y.ageDays - x.ageDays,
    due: (x, y) => slaMinutes(x.sla) - slaMinutes(y.sla),
    oldest: (x, y) => y.ageDays - x.ageDays,
    newest: (x, y) => x.ageDays - y.ageDays,
    reserve: (x, y) => y.reserve - x.reserve,
  };
  const list = sortRows(filteredList, colSort, { sla: (c) => slaMinutes(c.sla), regd: (c) => -c.ageDays, age: (c) => c.ageDays, reserve: (c) => c.reserve }, SORT_FN[sort]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const pageRows = list.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);
  const breachHere = inStage.filter((c) => c.sla.status === "breach").length;
  const riskHere = inStage.filter((c) => c.sla.status === "risk").length;
  const activeFilters = [show !== "all", pending, status, loss].filter(Boolean).length;
  const anyFilter = activeFilters > 0 || stage || q;
  const clearFilters = () => {
    setStage("");
    setPending("");
    setStatus("");
    setLoss("");
    setQuery("");
    setParam("show", "");
  };

  const stagesHere = STAGE_ORDER.filter((x) => byHandler.some((c) => c.stage === x));
  const pendingHere = [...new Set(byHandler.map((c) => c.pendingWith))].sort();
  const lossHere = [...new Set(byHandler.map((c) => c.lossType))].sort();

  const onLeave = TEAM.filter((h) => h.status === "leave" && loads[h.userId] > 0 && (handlerKey === "all" || handlerKey === h.userId));
  const selectedClaims = claims.filter((c) => selected.has(c.claimNo));
  const allPageSelected = pageRows.length > 0 && pageRows.every((c) => selected.has(c.claimNo));

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function toggle(no) {
    setSelected((x) => {
      const n = new Set(x);
      if (n.has(no)) n.delete(no);
      else n.add(no);
      return n;
    });
  }
  function togglePage() {
    setSelected((x) => {
      const n = new Set(x);
      pageRows.forEach((c) => (allPageSelected ? n.delete(c.claimNo) : n.add(c.claimNo)));
      return n;
    });
  }

  function confirmMove({ plan, reason, remarks }) {
    const at = new Date().toISOString();
    const prev = moves;
    const next = { ...moves };
    plan.forEach((pl) => {
      const c = claims.find((x) => x.claimNo === pl.claimNo);
      // back to the original handler = no longer a move
      if (pl.to === c.handlerId) delete next[pl.claimNo];
      else next[pl.claimNo] = { to: pl.to, from: c.handlerId, at, reason };
    });
    setMoves(next);
    saveMoves(next);
    window.dispatchEvent(new Event("smartclaims:manager-data"));
    auditLog("CLAIMS_REALLOCATED", { count: plan.length, plan, reason, remarks });
    setDialog(null);
    setPreview(null);
    setSelected(new Set());
    const names = [...new Set(plan.map((pl) => first(HANDLER[pl.to].name)))];
    setToast({ text: `${plan.length} claim${plan.length > 1 ? "s" : ""} moved to ${names.join(", ")}`, undo: prev });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 6000);
  }
  function undo() {
    setMoves(toast.undo);
    saveMoves(toast.undo);
    window.dispatchEvent(new Event("smartclaims:manager-data"));
    auditLog("CLAIMS_REALLOCATION_UNDONE", {});
    setToast(null);
  }
  function remind(c) {
    auditLog("HANDLER_REMINDER", { claimNo: c.claimNo, to: c.effHandler });
    setToast({ text: `Reminder sent to ${first(HANDLER[c.effHandler].name)} · ${c.claimNo}` });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }
  // Claim 360 has full details for the claims in the demo data; the others open a quick read-only preview
  const openClaim = (c) => (c.real ? navigate(`/od/claims/${claimSlug(c.claimNo)}`) : setPreview(c.claimNo));
  const colSet = (v) => {
    setColSort(v);
    setPage(1);
  };

  return (
    <ODShell
      active="teamqueue"
      title="Team Work Queue"
      onNavigateMissing={(l) => {
        setToast({ text: `${l} comes in a later build step.` });
        window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setToast(null), 2600);
      }}
    >
      <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
        {/* Title row: handler switch on the left (no counts – load is on the dashboard), search on the right */}
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1">
          <span className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5" role="tablist" aria-label="Handler">
            {[{ userId: "all", name: "All handlers" }, ...TEAM].map((h) => {
              const on = handlerKey === h.userId;
              const leave = h.status === "leave";
              return (
                <button
                  key={h.userId}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setParam("handler", h.userId)}
                  title={leave ? `${h.name} – ${h.leaveNote}` : h.name}
                  className={`flex h-7 items-center gap-1 rounded-md px-3 text-[12.5px] font-semibold ${on ? "bg-white text-[#0B1F3A] shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                >
                  {h.userId === "all" ? h.name : first(h.name)}
                  {leave && <Plane className="h-3 w-3 text-amber-700" aria-label="on leave" />}
                </button>
              );
            })}
          </span>
          <span className="flex items-center gap-3">
            <span className="hidden text-[12px] text-slate-500 xl:inline">
              Showing <b className="font-semibold text-slate-700">{list.length}</b> of {byHandler.length}
              <span className="mx-1.5 text-slate-300">·</span>
              Reserve <b className="font-semibold text-slate-700">{lakh(list.reduce((t, c) => t + c.reserve, 0))}</b>
            </span>
            <label className="flex h-8 w-[240px] items-center gap-2 rounded-lg border border-slate-300 px-2 focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/20">
              <Search className="h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Claim no, insured or vehicle no"
                aria-label="Search claims"
                className="h-full min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-slate-500"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-slate-500 hover:text-slate-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>
          </span>
        </div>

        {/* On leave – the one thing the manager must act on here */}
        {onLeave.map((h) => {
          const mine = claims.filter((c) => c.effHandler === h.userId);
          const due = mine.filter((c) => c.dueToday || c.sla.status !== "ok");
          return (
            <div key={h.userId} className="flex flex-wrap items-center gap-2 border-b border-amber-100 bg-amber-50/70 px-3 py-1.5 text-[12.5px] text-amber-900">
              <Plane className="h-4 w-4 flex-none" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <b className="font-semibold">{h.name}</b> is on leave ({h.leaveNote.replace("On leave · ", "")}) – {due.length} claims can&apos;t wait.
              </span>
              {due.length > 0 && (
                <button type="button" onClick={() => setDialog({ claims: due, reason: "Handler on leave" })} className="inline-flex h-7 items-center gap-1 rounded-md bg-amber-700 px-2.5 text-[12px] font-semibold text-white hover:bg-amber-800">
                  <Shuffle className="h-3.5 w-3.5" aria-hidden="true" /> Reallocate urgent
                </button>
              )}
              <button type="button" onClick={() => setDialog({ claims: mine, reason: "Handler on leave" })} className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 text-[12px] font-semibold text-amber-900 hover:bg-amber-100">
                Reallocate all
              </button>
            </div>
          );
        })}

        {/* Toolbar: lifecycle chips on the left, SLA notices + Filters + Sort on the right. Ticked claims swap it for the bulk bar. */}
        {selected.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-teal-50/60 px-3 py-2">
            <span className="text-[13px] font-semibold text-[#0B1F3A]">{selected.size} selected</span>
            <span className="text-[12px] text-slate-600">reserve {lakh(selectedClaims.reduce((t, c) => t + c.reserve, 0))}</span>
            {selected.size < list.length && (
              <button type="button" onClick={() => setSelected(new Set(list.map((c) => c.claimNo)))} className="text-[12px] font-semibold text-teal-800 hover:underline">
                Select all {list.length} shown
              </button>
            )}
            <span className="flex-1" />
            <button type="button" onClick={() => setSelected(new Set())} className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50">
              Clear
            </button>
            <button type="button" onClick={() => setDialog({ claims: selectedClaims })} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 text-[12.5px] font-semibold text-white hover:bg-[#13305a]">
              <Shuffle className="h-4 w-4" aria-hidden="true" /> Reallocate {selected.size}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-2.5 py-2">
            <div role="tablist" aria-label="Claim lifecycle" className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[{ key: "", label: "All" }, ...stagesHere.map((x) => ({ key: x, label: CHIP_LABEL[x] || x }))].map((b) => {
                const on = stage === b.key;
                return (
                  <button
                    key={b.key || "all"}
                    role="tab"
                    type="button"
                    aria-selected={on}
                    onClick={() => {
                      setStage(b.key);
                      setPage(1);
                    }}
                    title={b.key || "All stages"}
                    className={`flex h-8 flex-none items-center rounded-lg border bg-white px-2.5 text-[12.5px] font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition ${on ? "border-teal-600 text-teal-900 ring-2 ring-teal-600/15" : "border-slate-200 text-slate-700 hover:border-slate-300"}`}
                  >
                    <span className="whitespace-nowrap">{b.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="ml-auto flex flex-none items-center gap-1.5">
              {anyFilter && (
                <button type="button" onClick={clearFilters} className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold text-teal-700 hover:bg-teal-50">
                  <FilterX className="h-3.5 w-3.5" aria-hidden="true" /> Clear all
                </button>
              )}
              {!breachHere && !riskHere ? (
                <span className="flex h-8 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-[12px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> All on track
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  {breachHere > 0 && (
                    <button
                      type="button"
                      aria-pressed={show === "breach"}
                      onClick={() => setParam("show", show === "breach" ? "" : "breach")}
                      title="Show only SLA breached"
                      aria-label={`${breachHere} breached – show only these`}
                      className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ring-1 ring-inset ${show === "breach" ? "bg-red-700 text-white ring-red-700" : "bg-red-50 text-red-800 ring-red-200 hover:ring-red-400"}`}
                    >
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> {breachHere} <span className="hidden min-[1440px]:inline">breached</span>
                    </button>
                  )}
                  {riskHere > 0 && (
                    <button
                      type="button"
                      aria-pressed={show === "risk"}
                      onClick={() => setParam("show", show === "risk" ? "" : "risk")}
                      title="Show only at risk"
                      aria-label={`${riskHere} at risk – show only these`}
                      className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ring-1 ring-inset ${show === "risk" ? "bg-amber-700 text-white ring-amber-700" : "bg-amber-50 text-amber-900 ring-amber-200 hover:ring-amber-400"}`}
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {riskHere} <span className="hidden min-[1440px]:inline">at risk</span>
                    </button>
                  )}
                </span>
              )}
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                aria-controls="tq-filters"
                aria-label={`Filters${activeFilters ? ` (${activeFilters} applied)` : ""}`}
                className={`flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-semibold ${filtersOpen || activeFilters ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"}`}
              >
                <ListFilter className="h-4 w-4" aria-hidden="true" /> <span className="hidden min-[1440px]:inline">Filters</span>
              </button>
              <SortMenu
                value={sort}
                onChange={(v) => {
                  setSort(v);
                  setColSort({ key: "", dir: "" });
                  setPage(1);
                }}
                options={SORTS}
              />
              <ColumnsMenu columns={TQ_COLS} hidden={hiddenCols} onChange={setHiddenCols} />
            </div>
          </div>
        )}

        {/* Filter row – opens under the toolbar from the Filters button */}
        {filtersOpen && selected.size === 0 && (
          <div id="tq-filters" className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-white px-2.5 py-2">
            <FilterPill label="Show" icon={Eye} value={show === "all" ? "" : show} onChange={(v) => setParam("show", v)} options={SHOW.filter((x) => x.key !== "all")} allLabel="All open" />
            <FilterPill label="Status" icon={CircleDot} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={WORK_STATUSES} allLabel="All" />
            <FilterPill label="Pending with" icon={User} value={pending} onChange={(v) => { setPending(v); setPage(1); }} options={pendingHere} allLabel="Anyone" />
            <FilterPill label="Loss type" icon={Car} value={loss} onChange={(v) => { setLoss(v); setPage(1); }} options={lossHere} allLabel="All" />
          </div>
        )}

        {/* Table – the My Work Queue table (one value per column, claim no and Actions fixed), plus Handler */}
        <QueueTable
          lead={{
            w: 40,
            head: <input type="checkbox" checked={allPageSelected} onChange={togglePage} aria-label="Select all claims on this page" className="h-4 w-4 accent-teal-700" />,
            cell: (c) => <input type="checkbox" checked={selected.has(c.claimNo)} onChange={() => toggle(c.claimNo)} aria-label={`Select ${c.claimNo}`} className="h-4 w-4 accent-teal-700" />,
          }}
          columns={TQ_COLS.filter((c) => c.fixed || !hiddenCols.includes(c.key))}
          rows={pageRows}
          rowKey={(c) => c.claimNo}
          stripe={(c) => c.sla.status}
          breached={(c) => c.sla.status === "breach"}
          colSort={colSort}
          setColSort={colSet}
          cell={(key, c) => {
            const h = HANDLER[c.effHandler];
            const mv = moves[c.claimNo];
            switch (key) {
              case "claim":
                return (
                  <span className="flex items-center gap-1">
                    <span className="font-mono font-semibold text-teal-800">{c.claimNo}</span>
                    {c.flags.map((f) => (
                      <FlagDot key={f} text={f} />
                    ))}
                  </span>
                );
              case "vehicle":
                return c.regNo;
              case "insured":
                return <span title={c.insured}>{c.insured}</span>;
              case "handler":
                return (
                  <span className="flex items-center gap-1" title={mv ? `Moved from ${HANDLER[mv.from].name}` : h.name}>
                    {first(h.name)}
                    {h.status === "leave" && <Plane className="h-3 w-3 flex-none text-amber-700" aria-label="on leave" />}
                    {mv && <span className="rounded bg-indigo-50 px-1 text-[10.5px] font-bold leading-4 text-indigo-700">Moved</span>}
                  </span>
                );
              case "stage":
                return <StageDot color={STAGE_DOT[c.stage]}>{c.stage}</StageDot>;
              case "status":
                return <StatusChip label={c.status} />;
              case "sla":
                return <SlaTime sla={c.sla} />;
              case "due":
                return <DueChip due={dueInfo(c)} />;
              case "regd":
                return fmtDay(regDateOf(c));
              case "age":
                return `${c.ageDays} d`;
              case "reserve":
                return inr(c.reserve);
              case "pending":
                return <span title={c.pendingWith}>{c.pendingWith}</span>;
              case "next":
                return <span title={c.nextAction}>{c.nextAction}</span>;
              default:
                return null;
            }
          }}
          actions={(c) => (
            <>
              <button type="button" onClick={() => openClaim(c)} title="View claim" aria-label={`View ${c.claimNo}`} className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-sky-50 hover:text-sky-700">
                <Eye className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => setDialog({ claims: [c] })} title="Reallocate" aria-label={`Reallocate ${c.claimNo}`} className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-teal-50 hover:text-teal-700">
                <Shuffle className="h-4 w-4" aria-hidden="true" />
              </button>
              <RowMenu
                label={c.claimNo}
                items={[
                  { label: "Quick view", Icon: PanelRight, note: "Key facts without leaving the queue", onClick: () => setPreview(c.claimNo) },
                  { label: `Send reminder to ${first(HANDLER[c.effHandler].name)}`, Icon: BellRing, note: "Notification on the handler's queue", onClick: () => remind(c) },
                  { label: "Copy claim number", Icon: Copy, onClick: () => { try { navigator.clipboard?.writeText(c.claimNo); } catch { /* ignore */ } setToast({ text: `${c.claimNo} copied` }); } },
                ]}
              />
            </>
          )}
        />

        <Pager total={list.length} page={cur} onPage={setPage} />
      </section>

      {preview &&
        (() => {
          const c = claims.find((x) => x.claimNo === preview);
          return <Preview c={c} move={moves[c.claimNo]} onClose={() => setPreview(null)} onReallocate={() => setDialog({ claims: [c] })} onOpen={() => navigate(`/od/claims/${claimSlug(c.claimNo)}`)} />;
        })()}

      {dialog && <ReallocateDialog claims={dialog.claims} loads={loads} defaultReason={dialog.reason} onCancel={() => setDialog(null)} onConfirm={confirmMove} />}

      {toast && (
        <div role="status" className="fixed right-4 top-14 z-50 flex max-w-[calc(100vw-32px)] items-center gap-3 rounded-xl bg-[#0B1F3A] py-2 pl-3 pr-2 text-[12.5px] text-white shadow-[0_12px_32px_rgba(11,31,58,0.35)]">
          <Shuffle className="h-4 w-4 flex-none text-teal-300" aria-hidden="true" />
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={undo} className="inline-flex flex-none items-center gap-1 rounded-md px-2 py-1 font-semibold text-teal-300 hover:bg-white/10">
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Undo
            </button>
          )}
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss" className="grid h-7 w-7 flex-none place-items-center rounded-md text-slate-300 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </ODShell>
  );
}