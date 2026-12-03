// src/pages/od/ODApprovals.jsx
// OD Claims Manager – Approvals (route /od/approvals, ?claim=OD-CHN-26-004498 opens one claim).
//
// Claims come here when the handler's recommended amount is above the handler's authority (₹1 L).
// The manager can decide up to their own authority (₹5 L); above that the claim is referred
// to the Zonal Claims Head.
//
// Decisions:
//   Approve                – at the recommended amount → claim moves to Settlement
//   Approve with change    – lower amount, reason + remarks mandatory
//   Query                  – back to the handler as a task; approval SLA paused
//   Repudiate              – reason + remarks mandatory; handler issues the repudiation letter
//   Refer to Zonal Head    – only when above my authority (Approve / Repudiate are then not allowed)
//
// "From handlers" tab: repudiation, reopen and reserve-increase requests sent from Claim 360
// (src/data/handlerRequests.js) – Approve / Reject; the claim shows the outcome.
//
// Demo: decisions are kept for this browser session only (sessionStorage).
// Replace with POST /od/approvals/:claimNo/decision.

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  FilePen,
  Inbox,
  ArrowUpRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Eye,
  ChevronDown,
  Info,
  ListFilter,
  MessageSquareReply,
  PenLine,
  Search,
  ShieldX,
  X,
  XCircle,
} from "lucide-react";
import ODShell from "../../components/layout/ODShell";
import { auditLog, useAuth, getRole } from "../../auth";
import { claimSlug, claimFromSlug } from "../../data/odClaimDetail";
import {
  APPROVAL_LIST,
  MANAGER_AUTHORITY,
  APPROVAL_SLA_HOURS,
  ZONAL_HEAD,
  CAT_LABEL,
  CHANGE_REASONS,
  QUERY_TYPES,
  REPUDIATION_REASONS,
  REFER_RECOMMENDATIONS,
} from "../../data/odApprovalsMock";
import { KEYS, readStore, saveStore } from "../../data/odManagerData";
import { listHandlerRequests, decideHandlerRequest, REQUEST_KIND } from "../../data/handlerRequests";
import HandlerRequestDetail from "../../components/HandlerRequestDetail";


/* ---------------- helpers ---------------- */
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
const lakh = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(2)} L` : inr(n));
const waitLabel = (h) => (h >= 24 ? `${Math.floor(h / 24)} d${h % 24 ? ` ${h % 24} h` : ""}` : `${h} h`);
const fmtDate = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const fmtTime = (iso) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const firstName = (n) => n.split(" ")[0];

const readDecisions = () => readStore(KEYS.decisions);
const saveDecisions = (d) => saveStore(KEYS.decisions, d);

const OUTCOME = {
  approved: { label: "Approved", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200", text: "text-emerald-700", Icon: CheckCircle2 },
  changed: { label: "Approved with change", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200", text: "text-emerald-700", Icon: CheckCircle2 },
  query: { label: "Query sent", tone: "bg-amber-50 text-amber-900 ring-amber-200", text: "text-amber-700", Icon: MessageSquareReply },
  repudiated: { label: "Repudiated", tone: "bg-red-50 text-red-800 ring-red-200", text: "text-red-700", Icon: XCircle },
  referred: { label: "Referred to Zonal Head", tone: "bg-indigo-50 text-indigo-800 ring-indigo-200", text: "text-indigo-700", Icon: ArrowUpRight },
};

function nextStep(outcome, c) {
  switch (outcome) {
    case "approved":
    case "changed":
      return `Moves to Settlement – ${firstName(c.handler)} issues the delivery order / payment.`;
    case "query":
      return `Back with ${firstName(c.handler)} as a task. Approval SLA is paused until they reply.`;
    case "repudiated":
      return `${firstName(c.handler)} issues the repudiation letter with this reason to the insured.`;
    case "referred":
      return `Sent to ${ZONAL_HEAD.name}, ${ZONAL_HEAD.role}.`;
    default:
      return "";
  }
}

const FILTERS = [
  { key: "all", label: "All", test: () => true },
  { key: "sla", label: "Over SLA", test: (c) => c.overSla },
  { key: "above", label: "Above my limit", test: (c) => c.aboveLimit },
  { key: "ctl", label: "Total loss", test: (c) => c.basis === "ctl" },
];

const LISTS = [
  { key: "waiting", label: "Waiting" },
  { key: "requests", label: "From handlers" },
  { key: "decided", label: "Decided" },
];

/* ---------------- small UI pieces ---------------- */
function Chip({ tone = "bg-slate-100 text-slate-700 ring-slate-200", children, title }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-px text-[11px] font-semibold ring-1 ring-inset ${tone}`}>
      {children}
    </span>
  );
}

function WaitChip({ c }) {
  const near = !c.overSla && c.waitingHours > APPROVAL_SLA_HOURS - 12;
  const tone = c.overSla ? "bg-red-50 text-red-700 ring-red-200" : near ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-slate-50 text-slate-600 ring-slate-200";
  return (
    <Chip tone={tone} title={`Approval SLA ${APPROVAL_SLA_HOURS / 24} days`}>
      {c.overSla ? <AlertTriangle className="h-3 w-3" aria-hidden="true" /> : <Clock className="h-3 w-3" aria-hidden="true" />}
      {waitLabel(c.waitingHours)}
      {c.overSla ? " · over SLA" : " waiting"}
    </Chip>
  );
}

function Section({ title, right, children, className = "" }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white ${className}`}>
      <div className="flex h-8 items-center justify-between gap-2 border-b border-slate-100 px-3">
        <h3 className="text-[12.5px] font-semibold text-[#0B1F3A]">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

function CheckRow({ state, children, sub }) {
  const map = {
    ok: [CheckCircle2, "text-emerald-600"],
    warn: [AlertTriangle, "text-amber-600"],
    bad: [XCircle, "text-red-600"],
    info: [Info, "text-slate-500"],
  };
  const [Icon, tone] = map[state];
  return (
    <li className="flex items-start gap-2 px-3 py-1">
      <Icon className={`mt-0.5 h-3.5 w-3.5 flex-none ${tone}`} aria-hidden="true" />
      <span className="min-w-0 text-[12px] leading-snug text-slate-700">
        {children}
        {sub && <span className="block text-[12px] text-slate-500">{sub}</span>}
      </span>
    </li>
  );
}

/* ---------------- Assessment ---------------- */
function PartialAssessment({ c }) {
  const a = c.assessment;
  const less = [
    ["Less depreciation", a.dep, c.zeroDep ? "Zero Depreciation cover" : `Metal ${Math.round(c.metalRate * 100)}% (vehicle ${c.vehicleAge}) · plastic 50% · paint 12.5%`],
    ["Less compulsory deductible", c.compulsoryDed, c.cc > 1500 ? "Above 1500 cc" : "Up to 1500 cc"],
    ...(c.voluntaryDed ? [["Less voluntary deductible", c.voluntaryDed, "As per policy"]] : []),
    ...(c.salvage ? [["Less salvage (replaced parts)", c.salvage, "Retained by insured"]] : []),
  ];
  return (
    <table className="w-full text-[12px] tabular-nums">
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
          <th className="py-1 pl-3 font-semibold">Item</th>
          <th className="hidden py-1 font-semibold sm:table-cell">Type</th>
          <th className="py-1 text-right font-semibold">Estimate</th>
          <th className="py-1 pl-2 text-right font-semibold">Assessed</th>
          <th className="py-1 pl-3 pr-3 text-right font-semibold">Dep.</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {a.rows.map((r) => (
          <tr key={r.item}>
            <td className="py-[3px] pl-3 text-slate-800">{r.item}</td>
            <td className="hidden py-[3px] text-slate-500 sm:table-cell">{CAT_LABEL[r.cat]}</td>
            <td className="py-[3px] text-right text-slate-500">{inr(r.estimate)}</td>
            <td className="py-[3px] text-right text-slate-800">{inr(r.assessed)}</td>
            <td className="py-[3px] pl-3 pr-3 text-right text-slate-500">{r.dep ? `${inr(r.dep)}` : "–"}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className="border-t border-slate-200">
        <tr className="font-semibold">
          <td className="py-1 pl-3 text-slate-800">Total</td>
          <td className="hidden sm:table-cell" />
          <td className="py-1 text-right text-slate-500">{inr(a.estimate)}</td>
          <td className="py-1 text-right text-slate-800">{inr(a.assessed)}</td>
          <td className="py-1 pl-3 pr-3 text-right text-slate-500">{a.dep ? inr(a.dep) : "–"}</td>
        </tr>
        {less.map(([label, amt, note]) => (
          <tr key={label} className="text-slate-600">
            <td className="py-[2px] pl-3" colSpan={2}>
              {label} <span className="text-[12px] text-slate-500">· {note}</span>
            </td>
            <td className="hidden sm:table-cell" />
            <td className="py-[2px] text-right">− {inr(amt)}</td>
            <td />
          </tr>
        ))}
        <tr className="border-t border-slate-200 bg-teal-50/60 text-[13px] font-semibold text-[#0B1F3A]">
          <td className="py-1.5 pl-3" colSpan={2}>
            Net payable – recommended
          </td>
          <td className="hidden sm:table-cell" />
          <td className="py-1.5 text-right">{inr(a.net)}</td>
          <td />
        </tr>
      </tfoot>
    </table>
  );
}

function CtlAssessment({ c }) {
  const a = c.assessment;
  const rows = [
    ["Insured Declared Value (IDV)", inr(c.idv), ""],
    ["Repair estimate", inr(c.repairEstimate), `${a.repairPct}% of IDV – above 75%, so total loss`],
    [
      "Settlement basis",
      c.ctlBasis === "insured" ? "Net of salvage" : "Insurer takes salvage",
      c.ctlBasis === "insured" ? "Insured keeps the wreck" : `Wreck sold by insurer · best bid ${inr(c.salvageValue)}`,
    ],
    ...(a.salvage ? [["Less salvage value", `− ${inr(a.salvage)}`, "Best salvage bid"]] : []),
    ["Less compulsory deductible", `− ${inr(c.compulsoryDed)}`, c.cc > 1500 ? "Above 1500 cc" : "Up to 1500 cc"],
  ];
  return (
    <table className="w-full text-[12px] tabular-nums">
      <tbody className="divide-y divide-slate-100">
        {rows.map(([label, value, note]) => (
          <tr key={label}>
            <td className="py-1 pl-3 text-slate-700">
              {label}
              {note && <span className="block text-[12px] text-slate-500">{note}</span>}
            </td>
            <td className="py-1 pr-3 text-right font-medium text-slate-800">{value}</td>
          </tr>
        ))}
        <tr className="border-t border-slate-200 bg-teal-50/60 text-[13px] font-semibold text-[#0B1F3A]">
          <td className="py-1.5 pl-3">Net payable – recommended</td>
          <td className="py-1.5 pr-3 text-right">{inr(a.net)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/* ---------------- Decision dialog ---------------- */
const DIALOG = {
  approved: { title: "Approve claim", button: "Approve", btnTone: "bg-emerald-700 hover:bg-emerald-800" },
  changed: { title: "Approve with change", button: "Approve revised amount", btnTone: "bg-emerald-700 hover:bg-emerald-800" },
  query: { title: "Send a query to the handler", button: "Send query", btnTone: "bg-[#0B1F3A] hover:bg-[#13305a]" },
  repudiated: { title: "Repudiate claim", button: "Repudiate", btnTone: "bg-red-700 hover:bg-red-800" },
  referred: { title: `Refer to ${ZONAL_HEAD.role}`, button: "Refer", btnTone: "bg-indigo-700 hover:bg-indigo-800" },
};

function Field({ label, required, error, children, hint }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {children}
      {error ? <span className="mt-1 block text-[12px] text-red-700">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-slate-500">{hint}</span> : null}
    </label>
  );
}

const inputCls = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20";

function DecisionDialog({ mode, c, onCancel, onConfirm }) {
  const cfg = DIALOG[mode];
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [subjectToDocs, setSubjectToDocs] = useState(false);
  const [tried, setTried] = useState(false);
  const firstRef = useRef(null);

  useEffect(() => {
    firstRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const amt = Number(String(amount).replace(/[^\d]/g, ""));
  const minRemarks = mode === "repudiated" ? 20 : 10;
  const errors = {};
  if (mode === "changed") {
    if (!amt) errors.amount = "Enter the approved amount.";
    else if (amt >= c.amount) errors.amount = `Must be less than the recommended ${inr(c.amount)}. To approve more, send a query for re-inspection.`;
    if (!reason) errors.reason = "Select a reason.";
  }
  if ((mode === "query" || mode === "repudiated" || mode === "referred") && !reason) errors.reason = "Select an option.";
  const needRemarks = mode !== "approved";
  if (needRemarks && remarks.trim().length < minRemarks) errors.remarks = `Write at least ${minRemarks} characters.`;
  if (mode === "approved" && c.docsPending.length && !subjectToDocs) errors.docs = "Tick to approve subject to the pending documents, or send a query instead.";
  const valid = Object.keys(errors).length === 0;

  function submit(e) {
    e.preventDefault();
    setTried(true);
    if (!valid) return;
    onConfirm({
      outcome: mode,
      amount: mode === "changed" ? amt : mode === "approved" ? c.amount : null,
      reason: reason || null,
      remarks: remarks.trim(),
      subjectToDocs: mode === "approved" && c.docsPending.length ? c.docsPending : null,
    });
  }
  const err = (k) => (tried ? errors[k] : null);

  const reasonOptions = { changed: CHANGE_REASONS, query: QUERY_TYPES, repudiated: REPUDIATION_REASONS, referred: REFER_RECOMMENDATIONS }[mode];
  const reasonLabel = { changed: "Reason for change", query: "Query type", repudiated: "Repudiation reason", referred: "My recommendation" }[mode];

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="decision-title"
        className="w-full max-w-[460px] overflow-hidden rounded-xl bg-white shadow-[0_24px_60px_rgba(11,31,58,0.3)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <h2 id="decision-title" className="text-[15px] font-semibold text-[#0B1F3A]">
              {cfg.title}
            </h2>
            <p className="truncate text-[12px] text-slate-500">
              <span className="font-mono">{c.claimNo}</span> · {c.insured} · recommended {inr(c.amount)}
            </p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-md text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-4 py-3">
          {mode === "approved" && (
            <>
              <div className="rounded-lg bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-900">
                Approve <b>{inr(c.amount)}</b> as recommended by {c.handler}.
              </div>
              {c.reserveShort && (
                <p className="flex gap-2 text-[12px] text-slate-700">
                  <Info className="mt-0.5 h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
                  Reserve will be revised from {inr(c.reserve)} to {inr(c.amount)} on approval.
                </p>
              )}
              {c.docsPending.length > 0 && (
                <div>
                  <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
                    <input
                      ref={firstRef}
                      type="checkbox"
                      checked={subjectToDocs}
                      onChange={(e) => setSubjectToDocs(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-emerald-700"
                    />
                    <span>
                      Approve subject to <b>{c.docsPending.join(", ")}</b>. Payment is held until it is received.
                    </span>
                  </label>
                  {err("docs") && <span className="mt-1 block text-[12px] text-red-700">{err("docs")}</span>}
                </div>
              )}
            </>
          )}

          {mode === "repudiated" && (
            <p className="flex gap-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-900">
              <ShieldX className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              The insured receives a repudiation letter with this reason. Only the {ZONAL_HEAD.role} can reopen a repudiated claim.
            </p>
          )}

          {mode === "referred" && (
            <p className="flex gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-[12px] text-indigo-900">
              <ArrowUpRight className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              {inr(c.amount)} is above your authority of {inr(MANAGER_AUTHORITY)}. Goes to {ZONAL_HEAD.name}, {ZONAL_HEAD.office}.
            </p>
          )}

          {mode === "changed" && (
            <Field label="Approved amount" required error={err("amount")} hint={`Recommended ${inr(c.amount)}`}>
              <div className="relative">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-slate-500">₹</span>
                <input
                  ref={firstRef}
                  inputMode="numeric"
                  value={amount ? Number(amt).toLocaleString("en-IN") : ""}
                  onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 8))}
                  className={`${inputCls} pl-6 tabular-nums`}
                  aria-invalid={!!err("amount")}
                />
              </div>
            </Field>
          )}

          {reasonOptions && (
            <Field label={reasonLabel} required error={err("reason")} hint={mode === "query" ? `Goes to ${c.handler} as a task` : null}>
              <select
                ref={mode === "changed" ? undefined : firstRef}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={inputCls}
                aria-invalid={!!err("reason")}
              >
                <option value="">Select</option>
                {reasonOptions.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </Field>
          )}

          <Field
            label={mode === "query" ? "Message to handler" : mode === "referred" ? "Note for the Zonal Head" : "Remarks"}
            required={needRemarks}
            error={err("remarks")}
            hint={needRemarks ? `Minimum ${minRemarks} characters · saved in the claim's audit trail` : "Optional · saved in the claim's audit trail"}
          >
            <textarea
              ref={mode === "approved" && !c.docsPending.length ? firstRef : undefined}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value.slice(0, 500))}
              rows={3}
              className="w-full resize-none rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              aria-invalid={!!err("remarks")}
            />
          </Field>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
          <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" className={`h-9 rounded-lg px-3 text-[13px] font-semibold text-white ${cfg.btnTone}`}>
            {cfg.button}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Page ---------------- */
export default function ODApprovals() {
  const { user } = useAuth();
  // Approvals belong to the Claims Manager role (switch role from the profile menu)
  if (getRole(user, "OD")?.role !== "CLAIMS_MANAGER") return <NotForRole />;
  return <ApprovalsPage />;
}

function NotForRole() {
  const navigate = useNavigate();
  return (
    <ODShell active="approvals" title="Approvals">
      <div className="mx-auto mt-6 max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center">
        <ShieldX className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
        <h2 className="mt-2 text-[15px] font-semibold text-[#0B1F3A]">Approvals is for the Claims Manager</h2>
        <p className="mt-1 text-[13px] text-slate-500">Your current role cannot approve claims. Change role from your name at the top right → Select role.</p>
        <button type="button" onClick={() => navigate("/od/dashboard")} className="mt-4 h-9 rounded-lg bg-[#0B1F3A] px-3 text-[13px] font-semibold text-white">
          Go to my dashboard
        </button>
      </div>
    </ODShell>
  );
}

const PAGE_ROWS = 9;
const SORTS = [
  { key: "oldest", label: "Oldest first" },
  { key: "amount", label: "Highest amount" },
];
const SLA_STRIPE = { over: "shadow-[inset_3px_0_0_#dc2626]", near: "shadow-[inset_3px_0_0_#f59e0b]", ok: "shadow-[inset_3px_0_0_#10b981]" };
const slaState = (c) => (c.overSla ? "over" : c.waitingHours > APPROVAL_SLA_HOURS - 12 ? "near" : "ok");
const fmtShort = (iso) => (iso ? new Date(iso.length > 10 ? iso : iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "–");

// table head / cell classes – same as My Work Queue
const TH = "sticky top-0 border-b border-slate-200 bg-slate-50 px-2 py-2 text-left align-bottom font-semibold leading-tight";
const TD = "border-b border-slate-100 bg-white px-2 py-2 align-middle group-hover:bg-[#eef8f6]";
const Tag = ({ tone = "bg-slate-100 text-slate-700 ring-slate-200", children }) => (
  <span className={`inline-block rounded px-1.5 text-[10.5px] font-semibold uppercase leading-4 tracking-wide ring-1 ring-inset ${tone}`}>{children}</span>
);

function IconBtn({ label, title, onClick, Icon, tone = "sky" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={title}
      className={`grid h-7 w-7 place-items-center rounded-md text-slate-500 transition ${tone === "sky" ? "hover:bg-sky-50 hover:text-sky-700" : "hover:bg-teal-50 hover:text-teal-700"}`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function ApprovalsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [decisions, setDecisions] = useState(readDecisions);
  const [reqs, setReqs] = useState(listHandlerRequests);
  const [show, setShow] = useState("all");
  const [handler, setHandler] = useState("");
  const [loss, setLoss] = useState("");
  const [sort, setSort] = useState("oldest");
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);

  // URL: ?tab=requests|decided · ?claim=… opens one approval · ?req=… opens one handler request
  const tab = params.get("tab") === "requests" ? "requests" : params.get("tab") === "decided" ? "decided" : "waiting";
  const setTab = (t) => {
    setParams(t === "waiting" ? {} : { tab: t }, { replace: true });
    setPage(1);
  };
  const selectedNo = claimFromSlug(params.get("claim") || "");
  const selected = APPROVAL_LIST.find((c) => c.claimNo === selectedNo) || null;
  const selectedReq = reqs.find((r) => r.id === params.get("req")) || null;
  const editMode = params.get("mode") === "decide";
  const openApproval = (c, decide) => setParams({ ...(tab === "decided" ? { tab } : {}), claim: claimSlug(c.claimNo), ...(decide ? { mode: "decide" } : {}) });
  const back = () => setParams(tab === "waiting" ? {} : { tab }, { replace: true });

  const pending = APPROVAL_LIST.filter((c) => !decisions[c.claimNo]);
  const decided = APPROVAL_LIST.filter((c) => decisions[c.claimNo]).sort((x, y) => (decisions[y.claimNo].at > decisions[x.claimNo].at ? 1 : -1));
  const handlers = [...new Set(APPROVAL_LIST.map((c) => c.handler))].sort();
  const losses = [...new Set(APPROVAL_LIST.map((c) => c.lossType))].sort();

  const q = query.trim().toLowerCase();
  const match = (c) => (!q || [c.claimNo, c.insured, c.handler, c.regNo, c.vehicle].some((v) => v.toLowerCase().includes(q))) && (!handler || c.handler === handler) && (!loss || c.lossType === loss);
  const base = (tab === "decided" ? decided : pending).filter(match);
  const showTest = (FILTERS.find((f) => f.key === show) || FILTERS[0]).test;
  const list = useMemo(
    () => (tab === "decided" ? base : base.filter(showTest).sort((x, y) => (sort === "amount" ? y.amount - x.amount : y.waitingHours - x.waitingHours))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, show, sort, q, handler, loss, decisions]
  );
  const reqList = reqs.filter((r) => !q || [r.claimNo, r.insured, r.handler].some((v) => v.toLowerCase().includes(q)));
  const rowsAll = tab === "requests" ? reqList : list;
  const pages = Math.max(1, Math.ceil(rowsAll.length / PAGE_ROWS));
  const cur = Math.min(page, pages);
  const rows = rowsAll.slice((cur - 1) * PAGE_ROWS, cur * PAGE_ROWS);
  const filtersApplied = [handler, loss].filter(Boolean).length;
  const overCount = pending.filter((c) => c.overSla).length;

  function flash(text, sub) {
    setToast({ text, sub });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  function decideReq(r, approve, remarks) {
    decideHandlerRequest(r, approve, remarks);
    auditLog("HANDLER_REQUEST_DECISION", { claimNo: r.claimNo, kind: r.kind, approve, remarks });
    setReqs(listHandlerRequests());
    setParams({ tab: "requests" }, { replace: true });
    flash(`${r.claimNo} · ${REQUEST_KIND[r.kind].label} ${approve ? "approved" : "not approved"}`, `${r.handler.split(" ")[0]} sees the outcome on the claim.`);
  }

  function confirmDecision(d) {
    const c = selected;
    const rec = { ...d, at: new Date().toISOString() };
    const next = { ...decisions, [c.claimNo]: rec };
    setDecisions(next);
    saveDecisions(next);
    auditLog("APPROVAL_DECISION", { claimNo: c.claimNo, ...rec });
    setDialog(null);
    flash(`${c.claimNo} · ${OUTCOME[d.outcome].label}`, nextStep(d.outcome, c));
    back(); // back to the queue, like closing a claim from My Work Queue
  }

  function undoDecision(claimNo) {
    const next = { ...decisions };
    delete next[claimNo];
    setDecisions(next);
    saveDecisions(next);
    auditLog("APPROVAL_DECISION_UNDONE", { claimNo });
  }

  const shell = (children) => (
    <ODShell
      active="approvals"
      title="Approvals"
      onNavigateMissing={(label) => flash(`${label} comes in a later build step.`)}
    >
      {children}
      {dialog && selected && <DecisionDialog mode={dialog} c={selected} onCancel={() => setDialog(null)} onConfirm={confirmDecision} />}
      {toast && (
        <div role="status" className="fixed right-4 top-14 z-50 max-w-[calc(100vw-32px)] rounded-xl bg-[#0B1F3A] px-3 py-2 text-[12.5px] text-white shadow-[0_12px_32px_rgba(11,31,58,0.35)]">
          <p className="flex items-center gap-2 font-semibold">
            <BadgeCheck className="h-4 w-4 flex-none text-teal-300" aria-hidden="true" />
            {toast.text}
          </p>
          {toast.sub && <p className="pl-6 text-[12px] text-slate-300">{toast.sub}</p>}
        </div>
      )}
    </ODShell>
  );

  /* ---------------- one approval / one request – opened from the eye or edit icon ---------------- */
  if (selected)
    return shell(
      <div className="flex flex-col lg:h-[calc(100vh-68px)]">
        <Detail
          key={selected.claimNo}
          c={selected}
          decision={decisions[selected.claimNo]}
          readOnly={!editMode && !decisions[selected.claimNo]}
          onBack={back}
          onEdit={() => openApproval(selected, true)}
          onOpenClaim={() => navigate(`/od/claims/${claimSlug(selected.claimNo)}`)}
          onDecide={setDialog}
          onUndo={() => undoDecision(selected.claimNo)}
        />
      </div>
    );
  if (tab === "requests" && selectedReq)
    return shell(
      <div className="flex flex-col lg:h-[calc(100vh-68px)]">
        <HandlerRequestDetail key={selectedReq.id} r={selectedReq} onBack={back} onDecide={(approve, remarks) => decideReq(selectedReq, approve, remarks)} onOpenClaim={() => navigate(`/od/claims/${claimSlug(selectedReq.claimNo)}`)} />
      </div>
    );

  /* ---------------- the queue ---------------- */
  return shell(
    <section className="flex flex-col rounded-lg border border-slate-200 bg-white">
      {/* Title row: list switch on the left, search on the right */}
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-1">
        <span className="inline-flex rounded-lg bg-slate-100 p-0.5" role="tablist" aria-label="Approval lists">
          {LISTS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex h-7 items-center rounded-md px-3 text-[12.5px] font-semibold ${tab === t.key ? "bg-white text-[#0B1F3A] shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {t.label}
            </button>
          ))}
        </span>
        <label className="flex h-8 w-full max-w-[280px] items-center gap-2 rounded-lg border border-slate-300 px-2 focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/20">
          <Search className="h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder="Claim no, insured or handler"
            aria-label="Search approvals"
            className="h-full min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-slate-500"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-slate-500 hover:text-slate-700">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
      </div>

      {/* Toolbar: compact chips on the left, SLA notice + Filters + Sort on the right – waiting list only */}
      {tab === "waiting" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-2.5 py-2">
          <div role="tablist" aria-label="Show" className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => {
              const on = show === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => { setShow(f.key); setPage(1); }}
                  className={`flex h-8 items-center rounded-lg border bg-white px-3.5 text-[12.5px] font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] ${on ? "border-teal-600 text-teal-900 ring-2 ring-teal-600/15" : "border-slate-200 text-slate-700 hover:border-slate-300"}`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {overCount > 0 ? (
              <span className="flex h-8 items-center gap-1.5 rounded-full bg-red-50 px-3 text-[12px] font-semibold text-red-800 ring-1 ring-inset ring-red-200">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> {overCount} over SLA
              </span>
            ) : (
              <span className="flex h-8 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-[12px] font-semibold text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> All within SLA
              </span>
            )}
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-controls="appr-filters"
              aria-label={`Filters${filtersApplied ? ` (${filtersApplied} applied)` : ""}`}
              className={`flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-semibold ${filtersOpen || filtersApplied ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-800 hover:border-slate-400"}`}
            >
              <ListFilter className="h-4 w-4" aria-hidden="true" /> Filters
            </button>
            <label className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white pl-2.5 pr-1 text-[12.5px] font-semibold text-slate-800">
              <ArrowUpDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span className="sr-only">Sort</span>
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-full bg-transparent pr-1 text-[12.5px] font-semibold outline-none">
                {SORTS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
      {tab === "waiting" && filtersOpen && (
        <div id="appr-filters" className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-white px-2.5 py-2">
          {[
            ["Handler", handler, setHandler, handlers],
            ["Loss type", loss, setLoss, losses],
          ].map(([label, value, set, opts]) => (
            <label key={label} className={`flex h-8 items-center gap-1.5 rounded-full border pl-3 pr-1 text-[12px] font-semibold ${value ? "border-teal-600 bg-teal-50 text-teal-900" : "border-slate-300 bg-white text-slate-700"}`}>
              {label}
              <select value={value} onChange={(e) => { set(e.target.value); setPage(1); }} className="h-full bg-transparent pr-1 text-[12px] outline-none">
                <option value="">All</option>
                {opts.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {filtersApplied > 0 && (
            <button type="button" onClick={() => { setHandler(""); setLoss(""); }} className="h-8 rounded-full px-2.5 text-[12px] font-semibold text-teal-700 hover:bg-teal-50">
              Clear all
            </button>
          )}
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        {tab === "requests" ? (
          <table className="w-full min-w-[860px] table-fixed border-separate border-spacing-0 text-[12px]">
            <thead>
              <tr className="whitespace-nowrap text-[11px] uppercase text-slate-500">
                <th scope="col" className={`${TH} w-[18%] pl-3`}>Claim no</th>
                <th scope="col" className={TH}>Insured · vehicle</th>
                <th scope="col" className={`${TH} w-[13%]`}>Handler</th>
                <th scope="col" className={`${TH} w-[15%]`}>Request</th>
                <th scope="col" className={`${TH} w-[12%] text-right`}>Amount</th>
                <th scope="col" className={`${TH} w-[10%]`}>Sent on</th>
                <th scope="col" className={`${TH} w-[72px] text-center`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="group whitespace-nowrap">
                  <td className={`${TD} pl-3 font-mono font-semibold text-teal-800`}>{r.claimNo}</td>
                  <td className={`${TD} truncate`} title={`${r.insured} · ${r.vehicle}`}>{r.insured} · {r.vehicle}</td>
                  <td className={`${TD} truncate`}>{r.handler}</td>
                  <td className={TD}>
                    <span className={`inline-block rounded-md px-2 text-[12px] font-semibold leading-5 ring-1 ring-inset ${REQUEST_KIND[r.kind].tone}`}>{REQUEST_KIND[r.kind].label}</span>
                  </td>
                  <td className={`${TD} text-right font-semibold tabular-nums`}>{inr(r.kind === "RESERVE" ? r.to : r.reserve)}</td>
                  <td className={TD}>{fmtShort(r.raisedOn)}</td>
                  <td className={TD}>
                    <span className="flex justify-center gap-1">
                      <IconBtn label={`Review request ${r.claimNo}`} title="Review and decide" Icon={FilePen} tone="teal" onClick={() => setParams({ tab: "requests", req: r.id })} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[1040px] table-fixed border-separate border-spacing-0 text-[12px]">
            <thead>
              <tr className="whitespace-nowrap text-[11px] uppercase text-slate-500">
                <th scope="col" className={`${TH} w-[17%] pl-3`}>Claim no</th>
                <th scope="col" className={TH}>Insured &amp; vehicle</th>
                <th scope="col" className={`${TH} w-[11%]`}>Handler</th>
                <th scope="col" className={`${TH} w-[12%]`}>Loss type</th>
                <th scope="col" className={`${TH} w-[11%] text-right`}>Recommended</th>
                <th scope="col" className={`${TH} w-[15%]`}>Status</th>
                <th scope="col" className={`${TH} w-[10%]`}>{tab === "decided" ? "Decided on" : "TAT / SLA"}</th>
                <th scope="col" className={`${TH} w-[80px] text-center`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const d = decisions[c.claimNo];
                const st = slaState(c);
                return (
                  <tr key={c.claimNo} className="group whitespace-nowrap">
                    <td className={`${TD} pl-3 ${d ? "" : SLA_STRIPE[st]}`}>
                      <span className="block font-mono text-[12px] font-semibold text-teal-800">{c.claimNo}</span>
                      <span className="mt-0.5 flex gap-1">
                        {c.basis === "ctl" && <Tag>Total loss</Tag>}
                        {c.docsPending.length > 0 && <Tag tone="bg-amber-50 text-amber-800 ring-amber-200">Docs pending</Tag>}
                        {c.basis !== "ctl" && !c.docsPending.length && <Tag tone="bg-teal-50 text-teal-800 ring-teal-200">Assessed</Tag>}
                      </span>
                    </td>
                    <td className={`${TD} min-w-0`}>
                      <span className="block truncate text-[12.5px] font-medium text-slate-900">{c.insured}</span>
                      <span className="block truncate text-[11.5px] text-slate-600">
                        {c.vehicle} · {c.regNo}
                      </span>
                    </td>
                    <td className={`${TD} truncate`}>{c.handler}</td>
                    <td className={TD}>
                      <span className="block truncate">{c.lossType.split(" – ")[0]}</span>
                      <span className="block truncate text-[11.5px] text-slate-600">{c.lossType.split(" – ")[1] || (c.basis === "ctl" ? "CTL" : "")}</span>
                    </td>
                    <td className={`${TD} text-right text-[12.5px] font-semibold tabular-nums`}>{inr(d?.amount ?? c.amount)}</td>
                    <td className={TD}>
                      {d ? (
                        <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 text-[12px] font-semibold leading-[18px] ring-1 ring-inset ${OUTCOME[d.outcome].tone}`}>{OUTCOME[d.outcome].label}</span>
                      ) : c.aboveLimit ? (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 text-[12px] font-semibold leading-[18px] ring-1 ring-inset bg-indigo-50 text-indigo-800 ring-indigo-200" title={`Above my ${lakh(MANAGER_AUTHORITY)} authority – refer to the ${ZONAL_HEAD.role}`}>
                          Refer up
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 text-[12px] font-semibold leading-[18px] ring-1 ring-inset bg-sky-50 text-sky-800 ring-sky-200">Awaiting decision</span>
                      )}
                    </td>
                    {d ? (
                      <td className={TD}>{fmtShort(d.at)}</td>
                    ) : (
                      <td className={`${TD} ${st === "over" ? "!bg-red-50" : ""}`}>
                        <span className={`block text-[13px] font-bold leading-4 tabular-nums ${st === "over" ? "text-red-700" : st === "near" ? "text-amber-700" : "text-emerald-700"}`}>
                          {st === "over" ? `−${waitLabel(c.waitingHours - APPROVAL_SLA_HOURS)}` : waitLabel(APPROVAL_SLA_HOURS - c.waitingHours)}
                        </span>
                        <span className="block text-[11px] leading-4 text-slate-600">{st === "over" ? "Breached" : st === "near" ? "Due soon" : "On track"}</span>
                      </td>
                    )}
                    <td className={TD}>
                      <span className="flex justify-center gap-1">
                        <IconBtn label={`View ${c.claimNo}`} title="View (read only)" Icon={Eye} onClick={() => openApproval(c)} />
                        {!d && <IconBtn label={`Decide ${c.claimNo}`} title="Open and decide" Icon={FilePen} tone="teal" onClick={() => openApproval(c, true)} />}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <Inbox className="h-8 w-8 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-700">
              {tab === "requests" ? "No requests from handlers right now." : tab === "decided" ? "No decisions yet in this session." : pending.length ? "No claim matches these filters." : "All caught up – nothing waiting for your approval."}
            </p>
          </div>
        )}
      </div>

      {/* Pagination – 9 per page, same as My Work Queue */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-1.5 text-[12px] text-slate-500">
        <span>{rowsAll.length === 0 ? "0 items" : `${(cur - 1) * PAGE_ROWS + 1}–${Math.min(cur * PAGE_ROWS, rowsAll.length)} of ${rowsAll.length}`}</span>
        <nav aria-label="Pages" className="flex items-center gap-1">
          <button type="button" onClick={() => setPage(Math.max(1, cur - 1))} disabled={cur === 1} aria-label="Previous page" className="flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous
          </button>
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === cur ? "page" : undefined} aria-label={`Page ${n}`} className={`h-7 min-w-7 rounded-md px-2 text-[12px] font-medium ${n === cur ? "bg-[#0B1F3A] text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
              {n}
            </button>
          ))}
          <button type="button" onClick={() => setPage(Math.min(pages, cur + 1))} disabled={cur === pages} aria-label="Next page" className="flex h-7 items-center gap-1 rounded-md border border-slate-300 px-2 text-[12px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            Next <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      </div>
    </section>
  );
}

function Detail({ c, decision, readOnly, onBack, onEdit, onOpenClaim, onDecide, onUndo }) {
  const inForce = c.lossDate >= c.policyFrom && c.lossDate <= c.policyTo;
  const docsOk = c.docs.filter((d) => d.ok).length;
  const variance = c.basis === "partial" ? Math.round(((c.assessment.assessed - c.assessment.estimate) / c.assessment.estimate) * 100) : null;
  const headroom = MANAGER_AUTHORITY - c.amount;
  const [infoOpen, setInfoOpen] = useState(false);
  const figs = [
    { label: "Recommended – net payable", value: inr(c.amount), sub: c.basis === "ctl" ? "Total loss settlement" : `Assessed ${inr(c.assessment.assessed)}`, tone: "text-[#0B1F3A]" },
    { label: "Reserve", value: inr(c.reserve), sub: c.reserveShort ? `Short by ${inr(c.amount - c.reserve)}` : "Adequate", subTone: c.reserveShort ? "font-semibold text-amber-700" : "text-emerald-700" },
    { label: "My authority", value: lakh(MANAGER_AUTHORITY), sub: c.aboveLimit ? `Above by ${inr(-headroom)} – refer up` : `${lakh(headroom)} to spare`, subTone: c.aboveLimit ? "font-semibold text-indigo-700" : "text-emerald-700" },
    { label: "IDV", value: inr(c.idv), sub: `NCB ${c.ncb}%${c.addons.length ? ` · ${c.addons.join(", ")}` : ""}` },
  ];
  const info = [
    ["Loss date", fmtDate(c.lossDate)],
    ["Place", c.lossPlace],
    ["Cause", c.cause],
    ["Garage", c.garage],
    ["Policy", <span key="p" className="font-mono">{c.policyNo}</span>],
    ["Sent by", `${c.handler} · ${waitLabel(c.waitingHours)} ago`],
  ];

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-slate-200 bg-slate-50">
      {/* Header – claim, loss type, waiting time */}
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button type="button" onClick={onBack} className="-ml-1 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900" title="Back to Approvals">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Approvals
          </button>
          <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
          <h2 className="font-mono text-[14px] font-semibold text-[#0B1F3A]">{c.claimNo}</h2>
          <Chip>{c.lossType}</Chip>
          {!decision && <WaitChip c={c} />}
          {c.aboveLimit && !decision && <Chip tone="bg-indigo-50 text-indigo-800 ring-indigo-200">Above my limit</Chip>}
          <button type="button" onClick={onOpenClaim} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-teal-800 hover:bg-teal-50" title="Open the full claim (Claim 360)">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Open claim
          </button>
        </div>
        <p className="truncate text-[12px] text-slate-600">
          {c.insured} · {c.vehicle} · <span className="font-mono">{c.regNo}</span> · {c.handler}
        </p>
      </div>

      {/* Decision figures – one strip, like the Claim 360 header */}
      <dl className="grid grid-cols-2 divide-slate-200 border-b border-slate-200 bg-white sm:grid-cols-4 sm:divide-x">
        {figs.map((f) => (
          <div key={f.label} className="min-w-0 px-4 py-1.5">
            <dt className="truncate text-[11.5px] font-medium text-slate-500">{f.label}</dt>
            <dd className={`truncate text-[15px] font-semibold leading-tight tabular-nums ${f.tone || "text-slate-900"}`}>{f.value}</dd>
            <dd className={`truncate text-[11.5px] ${f.subTone || "text-slate-500"}`}>{f.sub}</dd>
          </div>
        ))}
      </dl>

      {/* Claim information – closed by default, opens a brief summary */}
      <div className="border-b border-slate-200 bg-white">
        <button type="button" onClick={() => setInfoOpen((o) => !o)} aria-expanded={infoOpen} className="flex w-full items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-semibold text-[#0B1F3A] hover:bg-slate-50">
          <ChevronDown className={`h-4 w-4 transition-transform ${infoOpen ? "" : "-rotate-90"}`} aria-hidden="true" />
          Claim information
        </button>
        {infoOpen && (
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 px-4 pb-2.5 text-[12px] sm:grid-cols-3">
            {info.map(([k, v]) => (
              <div key={k} className="grid min-w-0 grid-cols-[96px_minmax(0,1fr)] gap-2">
                <dt className="text-slate-500">{k}</dt>
                <dd className="truncate text-slate-800" title={typeof v === "string" ? v : undefined}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {/* Body – what the decision rests on */}
      <div className="grid min-h-0 flex-1 gap-2 overflow-y-auto p-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <Section title={c.basis === "ctl" ? "Total loss settlement" : "Assessment"} right={<span className="truncate text-[12px] text-slate-500">{c.surveyor} · {fmtDate(c.surveyDate)}</span>}>
          {c.basis === "ctl" ? <CtlAssessment c={c} /> : <PartialAssessment c={c} />}
        </Section>

        <div className="min-w-0 space-y-2">
          <Section title="Approval checks">
            <ul className="py-1">
              <CheckRow state={inForce ? "ok" : "bad"} sub={`${fmtDate(c.policyFrom)} – ${fmtDate(c.policyTo)}`}>
                Policy in force on the loss date
              </CheckRow>
              <CheckRow state={c.aboveLimit ? "bad" : "ok"}>{c.aboveLimit ? `Above my authority of ${lakh(MANAGER_AUTHORITY)}` : "Within my authority"}</CheckRow>
              <CheckRow state={c.docsPending.length ? "warn" : "ok"} sub={c.docsPending.length ? `Pending: ${c.docsPending.join(", ")}` : null}>
                Documents {docsOk} of {c.docs.length} received
              </CheckRow>
              <CheckRow state={c.reserveShort ? "warn" : "ok"}>{c.reserveShort ? "Reserve is below the recommended amount" : "Reserve covers the recommended amount"}</CheckRow>
              {variance !== null && (
                <CheckRow state="info">
                  Assessed {variance === 0 ? "equal to" : `${Math.abs(variance)}% ${variance < 0 ? "below" : "above"}`} the garage estimate
                </CheckRow>
              )}
              {c.basis === "ctl" && <CheckRow state="ok">Repair estimate {c.assessment.repairPct}% of IDV – total loss criteria met</CheckRow>}
              {c.covered && <CheckRow state="ok">{c.covered}</CheckRow>}
              {c.flags.map((f) => (
                <CheckRow key={f.text} state={f.tone === "red" ? "bad" : f.tone === "amber" ? "warn" : "info"}>
                  {f.text}
                </CheckRow>
              ))}
            </ul>
          </Section>
          <Section title="Handler's recommendation">
            <p className="px-3 py-2 text-[12.5px] leading-relaxed text-slate-700">{c.handlerNote}</p>
          </Section>
        </div>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-b-lg border-t border-slate-200 bg-white px-3 py-2">
        {decision ? (
          <>
            <Chip tone={OUTCOME[decision.outcome].tone}>
              {(() => {
                const I = OUTCOME[decision.outcome].Icon;
                return <I className="h-3.5 w-3.5" aria-hidden="true" />;
              })()}
              {OUTCOME[decision.outcome].label}
              {decision.amount ? ` · ${inr(decision.amount)}` : ""}
            </Chip>
            <span className="min-w-0 flex-1 truncate text-[12px] text-slate-600" title={[decision.reason, decision.remarks].filter(Boolean).join(" – ")}>
              {fmtTime(decision.at)}
              {decision.reason ? ` · ${decision.reason}` : ""}
              {decision.remarks ? ` · “${decision.remarks}”` : ""}
            </span>
            <button type="button" onClick={onUndo} className="h-8 rounded-lg border border-slate-300 px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50" title="Demo only – undo this decision">
              Undo (demo)
            </button>
          </>
        ) : readOnly ? (
          <>
            <p className="min-w-0 flex-1 truncate text-[12px] text-slate-500">Read only – open in decide mode to approve, query or repudiate.</p>
            <button type="button" onClick={onEdit} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-teal-700 px-3 text-[12.5px] font-semibold text-white hover:bg-teal-800">
              <FilePen className="h-4 w-4" aria-hidden="true" /> Decide
            </button>
          </>
        ) : (
          <>
            <p className="min-w-0 flex-1 truncate text-[12px] text-slate-500">
              {c.aboveLimit ? `Above ${lakh(MANAGER_AUTHORITY)} – approve or repudiate is for the ${ZONAL_HEAD.role}.` : "Every decision is saved in the claim's audit trail."}
            </p>
            <button
              type="button"
              onClick={() => onDecide("query")}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <MessageSquareReply className="h-4 w-4" aria-hidden="true" /> Query
            </button>
            {c.aboveLimit ? (
              <button
                type="button"
                onClick={() => onDecide("referred")}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-700 px-3 text-[12.5px] font-semibold text-white hover:bg-indigo-800"
              >
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Refer to Zonal Head
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onDecide("repudiated")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-[12.5px] font-semibold text-red-700 hover:bg-red-50"
                >
                  <ShieldX className="h-4 w-4" aria-hidden="true" /> Repudiate
                </button>
                <button
                  type="button"
                  onClick={() => onDecide("changed")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-[12.5px] font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  <PenLine className="h-4 w-4" aria-hidden="true" /> Approve with change
                </button>
                <button
                  type="button"
                  onClick={() => onDecide("approved")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-[12.5px] font-semibold text-white hover:bg-emerald-800"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve {inr(c.amount)}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}