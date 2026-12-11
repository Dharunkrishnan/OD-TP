// src/pages/od/ODEscalations.jsx
// OD Claims Manager – Escalations (route /od/escalations, ?esc=ESC-26-0412 opens one)
// Persona: Priya Raghavan · OD0150 · Claims Manager, Chennai
//
// Only what a manager acts on: every escalation on a team claim, the response due date,
// and three actions – Acknowledge · Assign follow-up to the handler · Respond & close.
// Layout = My Work Queue: Open / Closed · source chips · overdue / due soon · Filters · Sort · Columns ·
// table (escalation no fixed, Actions fixed) · 9 a page; the eye / edit icon opens one escalation full width.
//
// Sources and response timelines (RESPONSE_RULES – confirm with Compliance before go-live):
//   IGMS / Bima Bharosa  – IRDAI grievance portal: acknowledge immediately, resolve with a final letter in 14 days
//   Customer complaint   – call centre / email / branch: every complaint is a grievance → same 14 days
//   Ombudsman award      – comply with the award within 30 days of receipt
//   Legal notice         – internal: reply through the Legal team within 15 days
//   SLA escalation       – internal: claim breached by more than 3 days → manager action within 2 days
// Reference: IRDAI Master Circular on Protection of Policyholders' Interests, 2024.
//
// Demo: escalations are sample data; actions are kept for this browser session (sessionStorage).
// Replace with: GET /od/manager/escalations · POST /od/escalations/:id/{acknowledge|follow-up|close}

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CircleDot,
  Copy,
  FilePen,
  ListFilter,
  UserRound,
  BadgeCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  ListTodo,
  Mail,
  Search,
  X,
  XCircle,
} from "lucide-react";
import ODShell from "../../components/layout/ODShell";
import { SortMenu, sortRows } from "../../components/SortControls";
import FilterPill from "../../components/FilterPill";
import { QueueTable, StatusChip, RowMenu, ColumnsMenu, useHiddenColumns, Pager, PAGE_ROWS } from "../../components/QueueKit";
import { auditLog, useAuth, getRole } from "../../auth";
import { claimSlug } from "../../data/odClaimDetail";
import { TEAM } from "../../data/odTeamMock";
import { RESPONSE_RULES, CLOSE_OUTCOMES, ESC_STATUS as STATUS, ESCALATIONS as SAMPLE, DAY, startOfToday, dueInfo, KEYS, readStore, saveStore } from "../../data/odManagerData";

/* ================================================================== */
/* Helpers                                                             */
/* ================================================================== */
const fmtDate = (t) => new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const fmtShort = (t) => new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
const first = (n) => n.split(" ")[0];

const readUpdates = () => readStore(KEYS.escalations);
const saveUpdates = (u) => saveStore(KEYS.escalations, u);


function Chip({ tone, children, title }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-px text-[11px] font-semibold ring-1 ring-inset ${tone}`}>
      {children}
    </span>
  );
}

function SourceChip({ source }) {
  const r = RESPONSE_RULES[source];
  return (
    <Chip tone={r.tone}>
      <r.Icon className="h-3 w-3" aria-hidden="true" />
      {r.label}
    </Chip>
  );
}

function DueChip({ e, today }) {
  if (e.status === "CLOSED") return <Chip tone={STATUS.CLOSED.tone}>Closed</Chip>;
  const { left } = dueInfo(e, today);
  const tone = left < 0 ? "bg-red-600 text-white ring-red-600" : left <= 2 ? "bg-amber-50 text-amber-900 ring-amber-300" : "bg-slate-50 text-slate-600 ring-slate-200";
  return (
    <Chip tone={tone} title={RESPONSE_RULES[e.source].basis}>
      {left < 0 ? <AlertTriangle className="h-3 w-3" aria-hidden="true" /> : <CalendarClock className="h-3 w-3" aria-hidden="true" />}
      {left < 0 ? `Overdue ${-left} d` : left === 0 ? "Due today" : `Due in ${left} d`}
    </Chip>
  );
}

function Section({ title, right, children }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex h-8 items-center justify-between gap-2 border-b border-slate-100 px-3">
        <h3 className="text-[12.5px] font-semibold text-[#0B1F3A]">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

/* ================================================================== */
/* Action dialog                                                       */
/* ================================================================== */
function ActionDialog({ mode, e, today, onCancel, onConfirm }) {
  const rule = RESPONSE_RULES[e.source];
  const { due } = dueInfo(e, today);
  const maxDate = new Date(Math.max(due, today)).toISOString().slice(0, 10);
  const [task, setTask] = useState("");
  const [by, setBy] = useState(new Date(Math.min(today + DAY, Math.max(due, today))).toISOString().slice(0, 10));
  const [outcome, setOutcome] = useState("");
  const [response, setResponse] = useState("");
  const [letter, setLetter] = useState(false);
  const [tried, setTried] = useState(false);
  const firstRef = useRef(null);

  useEffect(() => {
    firstRef.current?.focus();
    const esc = (ev) => ev.key === "Escape" && onCancel();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onCancel]);

  const errors = {};
  if (mode === "followup") {
    if (task.trim().length < 10) errors.task = "Write at least 10 characters.";
    if (!by) errors.by = "Choose a date.";
  }
  if (mode === "close") {
    if (!outcome) errors.outcome = "Select an outcome.";
    if (response.trim().length < 20) errors.response = "Write at least 20 characters.";
    if (rule.external && !letter) errors.letter = "Confirm the final reply has been sent.";
  }
  const err = (k) => (tried ? errors[k] : null);
  const valid = Object.keys(errors).length === 0;

  function submit(ev) {
    ev.preventDefault();
    setTried(true);
    if (!valid) return;
    if (mode === "ack") onConfirm({ kind: "ack" });
    if (mode === "followup") onConfirm({ kind: "followup", task: task.trim(), by });
    if (mode === "close") onConfirm({ kind: "close", outcome, response: response.trim() });
  }

  const title = { ack: "Acknowledge escalation", followup: `Assign follow-up to ${first(e.handler)}`, close: "Respond & close" }[mode];
  const button = { ack: "Acknowledge", followup: "Assign follow-up", close: "Close escalation" }[mode];
  const inputCls = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={(ev) => ev.target === ev.currentTarget && onCancel()}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="esc-dialog-title" className="w-full max-w-[460px] overflow-hidden rounded-xl bg-white shadow-[0_24px_60px_rgba(11,31,58,0.3)]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <h2 id="esc-dialog-title" className="text-[15px] font-semibold text-[#0B1F3A]">
              {title}
            </h2>
            <p className="truncate text-[12px] text-slate-500">
              {e.id} · <span className="font-mono">{e.claimNo}</span> · {e.insured}
            </p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-md text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-4 py-3">
          {mode === "ack" && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
              {rule.external
                ? `An acknowledgement with the escalation number goes to ${e.raisedBy.split(" (")[0].split(" via")[0]} by SMS and email. ${rule.basis}.`
                : `Marks that you have seen this SLA escalation. ${rule.basis}.`}
            </p>
          )}

          {mode === "followup" && (
            <>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  What {first(e.handler)} must do <span className="text-red-600">*</span>
                </span>
                <textarea
                  ref={firstRef}
                  value={task}
                  onChange={(ev) => setTask(ev.target.value.slice(0, 300))}
                  rows={3}
                  placeholder="e.g. Get the survey done today and call the customer with an update"
                  className="w-full resize-none rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none placeholder:text-slate-500 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  aria-invalid={!!err("task")}
                />
                {err("task") && <span className="mt-1 block text-[12px] text-red-700">{err("task")}</span>}
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Complete by <span className="text-red-600">*</span>
                </span>
                <input type="date" value={by} min={new Date(today).toISOString().slice(0, 10)} max={maxDate} onChange={(ev) => setBy(ev.target.value)} className={inputCls} aria-invalid={!!err("by")} />
                <span className="mt-1 block text-[12px] text-slate-500">On or before the response due date ({fmtDate(due)}). Goes to {first(e.handler)}'s diary as a task.</span>
              </label>
            </>
          )}

          {mode === "close" && (
            <>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  Outcome <span className="text-red-600">*</span>
                </span>
                <select ref={firstRef} value={outcome} onChange={(ev) => setOutcome(ev.target.value)} className={inputCls} aria-invalid={!!err("outcome")}>
                  <option value="">Select</option>
                  {CLOSE_OUTCOMES[rule.external ? "external" : "internal"].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
                {err("outcome") && <span className="mt-1 block text-[12px] text-red-700">{err("outcome")}</span>}
              </label>
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-slate-700">
                  {rule.external ? "Final response to the complainant" : "Action taken"} <span className="text-red-600">*</span>
                </span>
                <textarea
                  value={response}
                  onChange={(ev) => setResponse(ev.target.value.slice(0, 600))}
                  rows={4}
                  className="w-full resize-none rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                  aria-invalid={!!err("response")}
                />
                {err("response") ? (
                  <span className="mt-1 block text-[12px] text-red-700">{err("response")}</span>
                ) : (
                  <span className="mt-1 block text-[12px] text-slate-500">Minimum 20 characters · saved in the claim's audit trail{rule.external ? " and on the final letter" : ""}</span>
                )}
              </label>
              {rule.external && (
                <div>
                  <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[12.5px] text-slate-700">
                    <input type="checkbox" checked={letter} onChange={(ev) => setLetter(ev.target.checked)} className="mt-0.5 h-4 w-4 accent-teal-700" />
                    <span>
                      Final reply sent to the complainant{e.source === "IGMS" ? " and updated on IGMS / Bima Bharosa" : e.source === "OMBUDSMAN" ? " and compliance reported to the Ombudsman" : ""}
                      {e.source === "LEGAL" ? " through the Legal team" : ""}
                    </span>
                  </label>
                  {err("letter") && <span className="mt-1 block text-[12px] text-red-700">{err("letter")}</span>}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
          <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button ref={mode === "ack" ? firstRef : undefined} type="submit" className={`h-9 rounded-lg px-3 text-[13px] font-semibold text-white ${mode === "close" ? "bg-emerald-700 hover:bg-emerald-800" : "bg-[#0B1F3A] hover:bg-[#13305a]"}`}>
            {button}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ================================================================== */
/* Page                                                                */
/* ================================================================== */
export default function ODEscalations() {
  const { user } = useAuth();
  if (getRole(user, "OD")?.role !== "CLAIMS_MANAGER") return <NotForRole />;
  return <EscalationsPage />;
}

function NotForRole() {
  const navigate = useNavigate();
  return (
    <ODShell active="escalations" title="Escalations">
      <div className="mx-auto mt-6 max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center">
        <XCircle className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
        <h2 className="mt-2 text-[15px] font-semibold text-[#0B1F3A]">Escalations is for the Claims Manager</h2>
        <p className="mt-1 text-[13px] text-slate-500">Change role from your name at the top right → Select role.</p>
        <button type="button" onClick={() => navigate("/od/dashboard")} className="mt-4 h-9 rounded-lg bg-[#0B1F3A] px-3 text-[13px] font-semibold text-white">
          Go to my dashboard
        </button>
      </div>
    </ODShell>
  );
}

// list switch (title row) and chips (toolbar) – same pattern as My Work Queue / Approvals
const isOpen = (e) => e.status !== "CLOSED";
const CHIPS = [
  { key: "all", label: "All", test: () => true },
  { key: "grievance", label: "Grievances", test: (e) => e.source === "IGMS" || e.source === "CUSTOMER" },
  { key: "ombudsman", label: "Ombudsman", test: (e) => e.source === "OMBUDSMAN" },
  { key: "legal", label: "Legal notice", test: (e) => e.source === "LEGAL" },
  { key: "sla", label: "SLA escalation", test: (e) => e.source === "SLA" },
];
const SORTS = [
  { key: "due", label: "Due first" },
  { key: "oldest", label: "Oldest first" },
  { key: "newest", label: "Newest first" },
];
const ESC_COLS = [
  { key: "id", label: "Escalation no", w: 128, fixed: true },
  { key: "claim", label: "Claim no", w: 150 },
  { key: "insured", label: "Insured", w: 132 },
  { key: "handler", label: "Handler", w: 88 },
  { key: "source", label: "Source", w: 170 },
  { key: "status", label: "Status", w: 120 },
  { key: "due", label: "Respond by", title: "Days left to the response deadline – minus means overdue", w: 104, num: true, breach: true },
  { key: "raised", label: "Raised on", w: 104, num: true },
  { key: "next", label: "Next action", w: 230 },
];
// what the manager must do next, from the status
const NEXT = { NEW: "Acknowledge the complainant", ACK: "Assign follow-up to the handler", FOLLOWUP: "Respond and close", CLOSED: "–" };

function EscalationsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [updates, setUpdates] = useState(readUpdates);
  const [chip, setChip] = useState("all");
  const [show, setShow] = useState("all"); // all | overdue | soon
  const [handler, setHandler] = useState("");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("due");
  const [colSort, setColSort] = useState({ key: "", dir: "" });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hiddenCols, setHiddenCols] = useHiddenColumns("smartclaims-esc-cols");
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);
  const [today] = useState(startOfToday);

  // sample + this session's actions
  const all = useMemo(
    () =>
      SAMPLE.map((e) => {
        const u = updates[e.id];
        return u ? { ...e, status: u.status, outcome: u.outcome || e.outcome, history: [...e.history, ...u.history] } : e;
      }),
    [updates]
  );

  // URL: ?tab=closed · ?esc=… opens one escalation full width (from the eye / edit icon or the dashboard)
  const tab = params.get("tab") === "closed" ? "closed" : "open";
  const setTab = (t) => {
    setParams(t === "closed" ? { tab: t } : {}, { replace: true });
    setPage(1);
  };
  const selected = all.find((e) => e.id === params.get("esc")) || null;
  const openEsc = (e, act) => {
    setParams({ ...(tab === "closed" ? { tab } : {}), esc: e.id });
    if (act) setDialog(act);
  };
  const back = () => setParams(tab === "closed" ? { tab } : {}, { replace: true });

  const left = (e) => dueInfo(e, today).left;
  const openList = all.filter(isOpen);
  const closedList = all.filter((e) => !isOpen(e));
  const base = tab === "closed" ? closedList : openList;
  const q = query.trim().toLowerCase();
  const chipTest = CHIPS.find((c) => c.key === chip).test;
  const showTest = { all: () => true, overdue: (e) => left(e) < 0, soon: (e) => left(e) >= 0 && left(e) <= 2 }[show];
  const filtered = base
    .filter(chipTest)
    .filter(tab === "open" ? showTest : () => true)
    .filter((e) => !handler || e.handler === handler)
    .filter((e) => !status || STATUS[e.status].label === status)
    .filter((e) => !q || [e.id, e.claimNo, e.insured, e.handler, e.ref].some((v) => String(v).toLowerCase().includes(q)));
  const SORT_FN = {
    due: (x, y) => left(x) - left(y),
    oldest: (x, y) => y.raisedDaysAgo - x.raisedDaysAgo,
    newest: (x, y) => x.raisedDaysAgo - y.raisedDaysAgo,
  };
  const list = sortRows(filtered, colSort, { due: left, raised: (e) => -e.raisedDaysAgo }, tab === "closed" ? SORT_FN.newest : SORT_FN[sort]);
  const cur = Math.min(page, Math.max(1, Math.ceil(list.length / PAGE_ROWS)));
  const rows = list.slice((cur - 1) * PAGE_ROWS, cur * PAGE_ROWS);
  const overdueN = openList.filter((e) => left(e) < 0).length;
  const soonN = openList.filter((e) => left(e) >= 0 && left(e) <= 2).length;
  const handlers = [...new Set(all.map((e) => e.handler))].sort();
  const filtersApplied = [handler, status].filter(Boolean).length;

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const flash = (t) => {
    setToast(t);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  };

  function act(a) {
    const e = selected;
    const prev = updates[e.id] || { status: e.status, history: [] };
    let st = prev.status;
    let text = "";
    if (a.kind === "ack") {
      st = "ACK";
      text = RESPONSE_RULES[e.source].external ? "Acknowledged to complainant (SMS + email)" : "Acknowledged by manager";
    }
    if (a.kind === "followup") {
      st = "FOLLOWUP";
      text = `Follow-up assigned to ${first(e.handler)} by ${fmtShort(new Date(a.by).getTime())}: ${a.task}`;
    }
    if (a.kind === "close") {
      st = "CLOSED";
      text = `Closed – ${a.outcome}: ${a.response}`;
    }
    const next = { ...updates, [e.id]: { status: st, outcome: a.outcome || prev.outcome, history: [...prev.history, { d: 0, text, now: true }] } };
    setUpdates(next);
    saveUpdates(next);
    auditLog("ESCALATION_" + a.kind.toUpperCase(), { id: e.id, claimNo: e.claimNo, ...a });
    setDialog(null);
    flash(`${e.id} · ${a.kind === "ack" ? "Acknowledged" : a.kind === "followup" ? `Follow-up sent to ${first(e.handler)}` : "Closed"}`);
    if (a.kind === "close") back(); // back to the queue, like closing a claim
  }

  function undo(id) {
    const next = { ...updates };
    delete next[id];
    setUpdates(next);
    saveUpdates(next);
  }

  const shell = (children) => (
    <ODShell active="escalations" title="Escalations" onNavigateMissing={(l) => flash(`${l} comes in a later build step.`)}>
      {children}
      {dialog && selected && <ActionDialog mode={dialog} e={selected} today={today} onCancel={() => setDialog(null)} onConfirm={act} />}
      {toast && (
        <div role="status" className="fixed right-4 top-14 z-50 flex items-center gap-2 rounded-xl bg-[#0B1F3A] px-3 py-2 text-[12.5px] font-semibold text-white shadow-[0_12px_32px_rgba(11,31,58,0.35)]">
          <BadgeCheck className="h-4 w-4 text-teal-300" aria-hidden="true" />
          {toast}
        </div>
      )}
    </ODShell>
  );

  /* ---------------- one escalation, full width ---------------- */
  if (selected)
    return shell(
      <div className="flex flex-col lg:h-[calc(100vh-68px)]">
        <Detail
          key={selected.id}
          e={selected}
          today={today}
          canUndo={!!updates[selected.id]}
          onBack={back}
          onAct={setDialog}
          onUndo={() => undo(selected.id)}
          onOpenClaim={() => navigate(`/od/claims/${claimSlug(selected.claimNo)}`)}
          onTeamQueue={() => navigate(`/od/team-queue?handler=${TEAM.find((h) => h.name === selected.handler)?.userId || ""}`)}
        />
      </div>
    );

  /* ---------------- the queue ---------------- */
  const cell = (key, e) => {
    const l = left(e);
    switch (key) {
      case "id":
        return <span className="font-semibold text-slate-900">{e.id}</span>;
      case "claim":
        return <span className="font-mono font-semibold text-teal-800">{e.claimNo}</span>;
      case "insured":
        return <span title={e.insured}>{e.insured}</span>;
      case "handler":
        return first(e.handler);
      case "source":
        return <SourceChip source={e.source} />;
      case "status":
        return <StatusChip label={STATUS[e.status].label} tone={STATUS[e.status].tone} />;
      case "due":
        return isOpen(e) ? (
          <span className="block leading-tight" title={RESPONSE_RULES[e.source].basis}>
            <span className={`block text-[13px] font-bold tabular-nums ${l < 0 ? "text-red-700" : l <= 2 ? "text-amber-700" : "text-emerald-700"}`}>{l < 0 ? `−${-l}d` : `${l}d`}</span>
            <span className="block text-[11px] text-slate-600">{l < 0 ? "Overdue" : l === 0 ? "Due today" : l <= 2 ? "Due soon" : "On track"}</span>
          </span>
        ) : (
          <span className="text-slate-500">Closed</span>
        );
      case "raised":
        return fmtDate(dueInfo(e, today).raised);
      case "next":
        return <span title={NEXT[e.status]}>{NEXT[e.status]}</span>;
      default:
        return null;
    }
  };

  return shell(
    <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
      {/* Title row: Open / Closed with counts (as Open / Closed on My Work Queue), search on the right */}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1">
        <span className="inline-flex rounded-lg bg-slate-100 p-0.5" role="tablist" aria-label="Escalation lists">
          {[
            ["open", "Open", openList.length],
            ["closed", "Closed", closedList.length],
          ].map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex h-7 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold ${tab === k ? "bg-white text-[#0B1F3A] shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
              {label}
              <span className={`rounded px-1.5 text-[11px] ${tab === k ? "bg-teal-700 text-white" : "bg-slate-200 text-slate-600"}`}>{n}</span>
            </button>
          ))}
        </span>
        <span className="flex flex-wrap items-center gap-3">
          <span className="hidden text-[12px] text-slate-500 xl:inline">Grievances: final letter within {RESPONSE_RULES.IGMS.days} days (IRDAI)</span>
          <label className="flex h-8 w-[260px] items-center gap-2 rounded-lg border border-slate-300 px-2 focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/20">
            <Search className="h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
            <input value={query} onChange={(ev) => { setQuery(ev.target.value); setPage(1); }} placeholder="Escalation no, claim no, insured" aria-label="Search escalations" className="h-full min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-slate-500" />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-slate-500 hover:text-slate-700">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        </span>
      </div>

      {/* Toolbar: source chips on the left; overdue / due soon + Filters + Sort + Columns on the right */}
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-2.5 py-2">
        <div role="tablist" aria-label="Source" className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {CHIPS.map((c) => {
            const on = chip === c.key;
            return (
              <button key={c.key} type="button" role="tab" aria-selected={on} onClick={() => { setChip(c.key); setPage(1); }} className={`flex h-8 flex-none items-center rounded-lg border bg-white px-3 text-[12.5px] font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] ${on ? "border-teal-600 text-teal-900 ring-2 ring-teal-600/15" : "border-slate-200 text-slate-700 hover:border-slate-300"}`}>
                <span className="whitespace-nowrap">{c.label}</span>
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex flex-none items-center gap-1.5">
          {tab === "open" &&
            (overdueN === 0 && soonN === 0 ? (
              <span className="flex h-8 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-[12px] font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> All on time
              </span>
            ) : (
              <>
                {overdueN > 0 && (
                  <button type="button" aria-pressed={show === "overdue"} aria-label={`${overdueN} overdue – show only these`} title="Show only overdue escalations" onClick={() => { setShow(show === "overdue" ? "all" : "overdue"); setPage(1); }} className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ring-1 ring-inset ${show === "overdue" ? "bg-red-700 text-white ring-red-700" : "bg-red-50 text-red-800 ring-red-200 hover:ring-red-400"}`}>
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> {overdueN} <span className="hidden min-[1440px]:inline">overdue</span>
                  </button>
                )}
                {soonN > 0 && (
                  <button type="button" aria-pressed={show === "soon"} aria-label={`${soonN} due soon – show only these`} title="Show only escalations due within 2 days" onClick={() => { setShow(show === "soon" ? "all" : "soon"); setPage(1); }} className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ring-1 ring-inset ${show === "soon" ? "bg-amber-700 text-white ring-amber-700" : "bg-amber-50 text-amber-900 ring-amber-200 hover:ring-amber-400"}`}>
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {soonN} <span className="hidden min-[1440px]:inline">due soon</span>
                  </button>
                )}
              </>
            ))}
          <button type="button" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} aria-controls="esc-filters" aria-label={`Filters${filtersApplied ? ` (${filtersApplied} applied)` : ""}`} className={`flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-semibold ${filtersOpen || filtersApplied ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"}`}>
            <ListFilter className="h-4 w-4" aria-hidden="true" /> <span className="hidden min-[1440px]:inline">Filters</span>
          </button>
          <SortMenu value={sort} onChange={(v) => { setSort(v); setColSort({ key: "", dir: "" }); setPage(1); }} options={SORTS} />
          <ColumnsMenu columns={ESC_COLS} hidden={hiddenCols} onChange={setHiddenCols} />
        </div>
      </div>
      {filtersOpen && (
        <div id="esc-filters" className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-white px-2.5 py-2">
          <FilterPill label="Handler" icon={UserRound} value={handler} onChange={(v) => { setHandler(v); setPage(1); }} options={handlers} allLabel="All" />
          {tab === "open" && <FilterPill label="Status" icon={CircleDot} value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={["New", "Acknowledged", "With handler"]} allLabel="All" />}
        </div>
      )}

      <QueueTable
        columns={ESC_COLS.filter((c) => c.fixed || !hiddenCols.includes(c.key))}
        rows={rows}
        rowKey={(e) => e.id}
        cell={cell}
        stripe={(e) => (!isOpen(e) ? "" : left(e) < 0 ? "breach" : left(e) <= 2 ? "risk" : "ok")}
        breached={(e) => isOpen(e) && left(e) < 0}
        colSort={colSort}
        setColSort={(v) => { setColSort(v); setPage(1); }}
        empty={tab === "closed" ? "No closed escalations yet." : "Nothing here – no open escalations match."}
        actions={(e) => (
          <>
            <button type="button" onClick={() => openEsc(e)} aria-label={`View ${e.id}`} title="View" className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-sky-50 hover:text-sky-700">
              <Eye className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" disabled={!isOpen(e)} onClick={() => openEsc(e, e.status === "NEW" ? "ack" : e.status === "ACK" ? "followup" : "close")} aria-label={`${NEXT[e.status]} – ${e.id}`} title={isOpen(e) ? NEXT[e.status] : "Closed"} className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-teal-50 hover:text-teal-700 disabled:opacity-30 disabled:hover:bg-transparent">
              <FilePen className="h-4 w-4" aria-hidden="true" />
            </button>
            <RowMenu
              label={e.id}
              items={[
                ...(e.real ? [{ label: "Open Claim 360", Icon: Eye, note: "The claim behind this escalation", onClick: () => navigate(`/od/claims/${claimSlug(e.claimNo)}`) }] : []),
                { label: `Open ${first(e.handler)}'s queue`, Icon: ListTodo, note: "To reallocate the claim", onClick: () => navigate(`/od/team-queue?handler=${TEAM.find((h) => h.name === e.handler)?.userId || ""}`) },
                { label: "Copy escalation number", Icon: Copy, onClick: () => { try { navigator.clipboard?.writeText(e.id); } catch { /* ignore */ } flash(`${e.id} copied`); } },
              ]}
            />
          </>
        )}
      />
      <Pager total={list.length} page={cur} onPage={setPage} unit="escalations" />
    </section>
  );
}

function Detail({ e, today, canUndo, onBack, onAct, onUndo, onOpenClaim, onTeamQueue }) {
  const rule = RESPONSE_RULES[e.source];
  const { raised, due, left } = dueInfo(e, today);
  const closed = e.status === "CLOSED";
  const slaTone = { breach: "text-red-700", risk: "text-amber-800", ok: "text-emerald-700" }[e.sla.status];

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-slate-200 bg-slate-50">
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button type="button" onClick={onBack} className="-ml-1 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900" title="Back to Escalations">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Escalations
          </button>
          <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-[#0B1F3A]">{e.id}</h2>
          <SourceChip source={e.source} />
          <Chip tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Chip>
          <DueChip e={e} today={today} />
          <span className="ml-auto flex gap-1">
            <button type="button" onClick={onTeamQueue} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-teal-800 hover:bg-teal-50" title="Open this handler's claims in the Team Work Queue (to reallocate)">
              <ListTodo className="h-3.5 w-3.5" aria-hidden="true" /> Team queue
            </button>
            {e.real && (
              <button type="button" onClick={onOpenClaim} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-teal-800 hover:bg-teal-50">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Open claim
              </button>
            )}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[12px] text-slate-600">
          <span className="font-mono">{e.claimNo}</span> · {e.insured} · {e.vehicle} · <span className="font-mono">{e.regNo}</span> · Handler <b className="font-semibold text-slate-700">{e.handler}</b>
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {/* tiles */}
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
          {[
            ["Raised on", fmtDate(raised), e.channel],
            ["Response due", fmtDate(due), rule.basis, !closed && left < 0 ? "text-red-700" : !closed && left <= 2 ? "text-amber-800" : "text-slate-900"],
            ["Claim stage", e.stage, `Pending with ${e.pendingWith}`],
            ["Claim SLA", e.sla.label, `Reserve ${inr(e.reserve)} · ${e.ageDays} d old`, slaTone],
          ].map(([l, v, s, tone]) => (
            <div key={l} className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5">
              <p className="truncate text-[12px] font-medium text-slate-500">{l}</p>
              <p className={`truncate text-[15px] font-semibold leading-tight ${tone || "text-slate-900"}`}>{v}</p>
              <p className="truncate text-[12px] text-slate-500" title={s}>
                {s}
              </p>
            </div>
          ))}
        </div>

        <div className="grid gap-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <Section title={e.source === "SLA" ? "Why it was escalated" : e.source === "OMBUDSMAN" ? "Award" : "Complaint"} right={<span className="truncate text-[12px] text-slate-500">{e.ref}</span>}>
            <div className="px-3 py-2">
              <p className="text-[12px] text-slate-500">
                {e.source === "SLA" ? <Clock className="mr-1 inline h-3 w-3" aria-hidden="true" /> : e.source === "LEGAL" ? <FileText className="mr-1 inline h-3 w-3" aria-hidden="true" /> : <Mail className="mr-1 inline h-3 w-3" aria-hidden="true" />}
                {e.raisedBy}
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-slate-800">“{e.complaint}”</p>
              {closed && e.outcome && (
                <p className="mt-2 flex items-start gap-1.5 rounded-md bg-emerald-50 px-2 py-1.5 text-[12px] text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
                  Outcome: {e.outcome}
                </p>
              )}
            </div>
          </Section>

          <Section title="Timeline" right={<span className="text-[12px] tabular-nums text-slate-500">{e.history.length} entries</span>}>
            <ol className="relative px-3 py-2">
              {e.history.map((h, i) => {
                const last = i === e.history.length - 1;
                return (
                  <li key={i} className="relative flex gap-2 pb-2 last:pb-0">
                    {!last && <span className="absolute left-[5px] top-3 h-full w-px bg-slate-200" aria-hidden="true" />}
                    <span className={`relative mt-1 h-[11px] w-[11px] flex-none rounded-full ring-2 ring-white ${h.now ? "bg-teal-600" : last ? "bg-slate-500" : "bg-slate-300"}`} aria-hidden="true" />
                    <span className="min-w-0 text-[12px] leading-snug">
                      <span className="block text-[11px] font-semibold text-slate-500">{h.now ? "Today · you" : fmtShort(today - h.d * DAY)}</span>
                      <span className="text-slate-700">{h.text}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </Section>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-b-lg border-t border-slate-200 bg-white px-3 py-2">
        <p className="min-w-0 flex-1 truncate text-[12px] text-slate-500">
          {closed ? "Closed – kept for audit and IRDAI returns." : e.status === "NEW" ? (rule.external ? "Acknowledge first – IRDAI expects an immediate acknowledgement." : "New SLA escalation – act within 2 days.") : `Respond by ${fmtDate(due)}.`}
        </p>
        {canUndo && (
          <button type="button" onClick={onUndo} className="h-8 rounded-lg border border-slate-300 px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50" title="Demo only – undo this session's actions">
            Undo (demo)
          </button>
        )}
        {!closed && (
          <>
            {e.status === "NEW" && (
              <button type="button" onClick={() => onAct("ack")} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B1F3A] px-3 text-[12.5px] font-semibold text-white hover:bg-[#13305a]">
                <Check className="h-4 w-4" aria-hidden="true" /> Acknowledge
              </button>
            )}
            <button
              type="button"
              onClick={() => onAct("followup")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold ${e.status === "NEW" ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" : "bg-[#0B1F3A] text-white hover:bg-[#13305a]"}`}
            >
              <ListTodo className="h-4 w-4" aria-hidden="true" /> Assign follow-up
            </button>
            <button type="button" onClick={() => onAct("close")} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-[12.5px] font-semibold text-emerald-800 hover:bg-emerald-50">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Respond & close
            </button>
          </>
        )}
      </div>
    </section>
  );
}