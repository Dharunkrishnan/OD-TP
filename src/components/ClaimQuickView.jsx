// src/components/ClaimQuickView.jsx
// Quick view – the claim's key facts in a side panel, without leaving My Work Queue.
// Opened from the row's "···" menu → Quick view (same feature the Claims Manager has on the Team Work Queue).
//
// What the handler needs to decide the next step at a glance:
//   header      – claim no, insured, vehicle, stage, status, TAT / SLA, reserve
//   next action – what is due and from whom (pending with)
//   policy      – policy no, period, IDV, NCB, add-ons
//   loss        – date, place, cause, police report, garage, surveyor
//   documents   – pending ones first (with reminder shortcut)
//   recent activity – last 4 events (this session's notes / calls / reminders on top)
//   buttons     – Open claim (work) · View (read only) · quick actions: reminder, note, diary, call
// Read-only: nothing changes on the claim from this panel except through the existing quick-action dialogs.

import { useEffect, useRef } from "react";
import { X, FilePen, Eye, BellRing, StickyNote, CalendarPlus, PhoneCall, CheckCircle2, Clock3, AlertTriangle, ArrowRight } from "lucide-react";
import { getClaimDetail } from "../data/odClaimDetail";
import { readWorkAll, pendingDocsFor } from "../data/claimWork";

const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (iso) => {
  if (!iso) return "–";
  const d = new Date(String(iso).length > 10 ? iso : `${iso}T00:00:00`);
  return `${String(d.getDate()).padStart(2, "0")} ${MON[d.getMonth()]} ${d.getFullYear()}`;
};
const SLA = {
  breach: { text: "text-red-700", bg: "bg-red-50 ring-red-200", state: "Breached" },
  risk: { text: "text-amber-700", bg: "bg-amber-50 ring-amber-200", state: "At risk" },
  ok: { text: "text-emerald-700", bg: "bg-emerald-50 ring-emerald-200", state: "On track" },
};
const STATUS_TONE = {
  "Not started": "bg-slate-100 text-slate-700 ring-slate-300",
  "In progress": "bg-sky-50 text-sky-800 ring-sky-200",
  Returned: "bg-rose-50 text-rose-800 ring-rose-200",
  Resubmitted: "bg-violet-50 text-violet-800 ring-violet-200",
};

function Block({ title, right, children }) {
  return (
    <section className="border-t border-slate-100 px-4 py-2.5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-slate-600">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}
function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-[104px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-500">{k}</dt>
          <dd className="truncate text-slate-800" title={typeof v === "string" ? v : undefined}>
            {v || "–"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * row – the queue row (claimNo, insured, vehicle, regNo, stage, status, sla, reserve, nextAction, pendingWith …)
 * onOpen(claimNo) – open to work · onView(claimNo) – read only · onQuick(kind) – remind | note | diary | call
 */
export default function ClaimQuickView({ row, onClose, onOpen, onView, onQuick }) {
  const panel = useRef(null);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    panel.current?.focus();
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const c = getClaimDetail(row.claimNo);
  const pending = pendingDocsFor(row.claimNo);
  const work = readWorkAll()[row.claimNo];
  const sla = SLA[row.sla.status];
  const m = /(\d+)\s*([dhm])/.exec(row.sla.label || "");
  const tat = m ? `${row.sla.status === "breach" ? "−" : ""}${m[1]}${m[2]}` : row.sla.label;
  const received = c ? c.documents.filter((d) => d.status === "Received").length : 0;
  const totalDocs = c ? c.documents.filter((d) => d.status !== "Not yet due").length : 0;
  // this session's own work first, then the claim's history (newest first)
  const activity = [...(work?.events || []).map((e) => ({ date: e.date, time: e.time, event: e.event, by: e.by, detail: e.detail })), ...(c?.timeline || [])].slice(0, 4);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button type="button" aria-label="Close quick view" onClick={onClose} className="absolute inset-0 cursor-default bg-slate-900/25" tabIndex={-1} />
      <aside ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="qv-title" className="relative flex h-full w-full max-w-[440px] flex-col bg-white shadow-[-12px_0_32px_rgba(11,31,58,0.18)] focus:outline-none">
        {/* Header */}
        <header className="px-4 pb-2.5 pt-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-teal-700">Quick view</p>
              <h2 id="qv-title" className="font-mono text-[15px] font-bold text-[#0B1F3A]">
                {row.claimNo}
              </h2>
              <p className="truncate text-[13px] font-semibold text-slate-900">{row.insured}</p>
              <p className="truncate text-[12px] text-slate-600">
                <span className="font-mono font-semibold text-slate-800">{row.regNo}</span> · {row.vehicle} · {row.lossType}
              </p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900">
              <X className="h-4 w-4" />
            </button>
          </div>
          {/* key figures */}
          <div className="mt-2 grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-slate-200 px-2.5 py-1.5">
              <p className="text-[11px] text-slate-500">Stage</p>
              <p className="text-[12.5px] font-semibold leading-4 text-slate-900">{row.stage}</p>
              {row.status && <span className={`mt-0.5 inline-block rounded px-1.5 text-[11px] font-semibold leading-4 ring-1 ring-inset ${STATUS_TONE[row.status] || STATUS_TONE["In progress"]}`}>{row.status}</span>}
            </div>
            <div className={`rounded-lg px-2.5 py-1.5 ring-1 ring-inset ${sla.bg}`}>
              <p className="text-[11px] text-slate-600">TAT / SLA</p>
              <p className={`text-[15px] font-bold leading-5 tabular-nums ${sla.text}`}>{tat}</p>
              <p className={`text-[11px] font-semibold ${sla.text}`}>{sla.state}</p>
            </div>
            <div className="rounded-lg border border-slate-200 px-2.5 py-1.5">
              <p className="text-[11px] text-slate-500">Reserve</p>
              <p className="text-[15px] font-bold leading-5 tabular-nums text-slate-900">{inr(row.reserve)}</p>
              <p className="text-[11px] text-slate-500">{row.ageDays} d old</p>
            </div>
          </div>
        </header>

        <div tabIndex={0} aria-label="Claim details" className="min-h-0 flex-1 overflow-y-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600/40">
          {/* Next action */}
          <section className="mx-4 mb-2.5 flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/60 px-3 py-2">
            <ArrowRight className="mt-0.5 h-4 w-4 flex-none text-teal-700" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-semibold text-[#0B1F3A]">{row.nextAction}</span>
              <span className="block text-[12px] text-slate-600">
                Pending with {row.pendingWith}
                {row.dueToday ? " · due today" : ""}
              </span>
            </span>
          </section>

          {c && (
            <>
              <Block title="Policy">
                <Facts
                  rows={[
                    ["Policy no", <span key="p" className="font-mono text-[12px]">{c.policy.policyNo}</span>],
                    ["Period", `${fmt(c.policy.periodFrom)} – ${fmt(c.policy.periodTo)}`],
                    ["IDV · NCB", `${inr(c.policy.idv)} · ${c.policy.ncb}`],
                    ["Add-ons", c.policy.addOns?.length ? c.policy.addOns.join(", ") : "None"],
                  ]}
                />
              </Block>
              <Block title="Loss">
                <Facts
                  rows={[
                    ["Date of loss", `${fmt(c.loss.date)}${c.loss.time ? ` · ${c.loss.time}` : ""}`],
                    ["Place", c.loss.place],
                    ["Cause", c.loss.cause],
                    ["Police report", c.loss.policeReport],
                    ["Garage", c.garage?.name],
                    ["Surveyor", c.survey?.surveyor?.name || (typeof c.survey?.surveyor === "string" ? c.survey.surveyor : null) || "Not appointed yet"],
                  ]}
                />
              </Block>
              <Block
                title="Documents"
                right={
                  <span className={`text-[12px] font-semibold ${pending.length ? "text-amber-700" : "text-emerald-700"}`}>
                    {received} of {totalDocs} received
                  </span>
                }
              >
                {pending.length ? (
                  <ul className="space-y-1">
                    {pending.map((d) => (
                      <li key={d.name} className="flex items-center gap-2 text-[12.5px]">
                        <AlertTriangle className={`h-3.5 w-3.5 flex-none ${d.status === "Rejected" ? "text-red-600" : "text-amber-600"}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-slate-800">{d.name}</span>
                        <span className={`text-[11.5px] font-semibold ${d.status === "Rejected" ? "text-red-700" : "text-amber-700"}`}>{d.status}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2 text-[12.5px] text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Nothing pending
                  </p>
                )}
              </Block>
              <Block title="Recent activity">
                <ol className="space-y-1.5">
                  {activity.map((e, i) => (
                    <li key={i} className="flex gap-2 text-[12.5px]">
                      <Clock3 className="mt-0.5 h-3.5 w-3.5 flex-none text-slate-400" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-slate-800">{e.event}</span>
                        <span className="block truncate text-[11.5px] text-slate-500">
                          {fmt(e.date)}
                          {e.time ? ` · ${e.time}` : ""}
                          {e.by ? ` · ${e.by}` : ""}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              </Block>
            </>
          )}
        </div>

        {/* Actions */}
        <footer className="border-t border-slate-200 px-4 py-2.5">
          <div className="mb-2 grid grid-cols-4 gap-1.5">
            {[
              { key: "remind", label: "Reminder", Icon: BellRing, disabled: !pending.length, title: pending.length ? "Send document reminder" : "No documents pending" },
              { key: "note", label: "Note", Icon: StickyNote, title: "Add note" },
              { key: "diary", label: "Diary", Icon: CalendarPlus, title: "Add follow-up to diary" },
              { key: "call", label: "Call", Icon: PhoneCall, title: "Log a call" },
            ].map((a) => (
              <button
                key={a.key}
                type="button"
                disabled={a.disabled}
                title={a.title}
                onClick={() => onQuick(a.key)}
                className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg border border-slate-200 text-[11.5px] font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:text-slate-700"
              >
                <a.Icon className="h-4 w-4" aria-hidden="true" />
                {a.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => onView(row.claimNo)} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-[13px] font-semibold text-slate-800 hover:bg-slate-50">
              <Eye className="h-4 w-4" aria-hidden="true" /> View
            </button>
            <button type="button" onClick={() => onOpen(row.claimNo)} className="inline-flex h-9 flex-[1.4] items-center justify-center gap-1.5 rounded-lg bg-[#0B1F3A] text-[13px] font-semibold text-white hover:bg-[#13305a]">
              <FilePen className="h-4 w-4" aria-hidden="true" /> Open claim
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}