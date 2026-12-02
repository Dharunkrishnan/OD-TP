// src/components/HandlerMyDay.jsx
// Claims Handler dashboard → "My Day": only the work the handler acts on today (Performance is the other tab).
//   Cards (each opens My Work Queue already filtered)
//     Overdue              – stage TAT passed (catalogue 166, alert on breach)
//     Due today            – breaches within 24 h (166, alert before breach)
//     Returned to me       – sent back by the manager, approver, Finance or QC with a query (181, 116)
//     Inspections pending  – the handler is the surveyor: claims waiting for inspection (38, 37)
//   Act now              – most urgent claims with next action, status and TAT (160, 164)
//   Today's diary        – call-backs, inspection visits, follow-ups; tick done (161, 158)
//   Alerts and approvals – fraud flag (66), IRDAI timeline due (168), approval within my authority (114),
//                          reserve variance (94), manager decisions on my requests (181)
// Documents pending and NBNR are left out on purpose: they have their own pages in the side menu.
// Every figure comes from the live open queue, so a claim closed in Claim 360 drops out at once.

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Clock, Undo2, ClipboardCheck, Eye, Pencil, ChevronRight, CheckCircle2 } from "lucide-react";
import { openQueue } from "../data/claimLists";
import { queueLink, INSPECTION_STAGES, IRDAI_STAGES } from "../data/handlerDashboard";
import { DIARY, ALERTS } from "../data/odHandlerMock";
import { HANDLER_AUTHORITY } from "../data/odTeamMock";
import { claimSlug, getClaimDetail } from "../data/odClaimDetail";
import { managerDecisions } from "../data/handlerRequests";
import { isoToday, reserveVariance, DATA_EVENT } from "../data/claimWork";

const DIARY_KEY = "smartclaims-diary"; // shared with My Work Queue
const PANEL = "flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white";
const ACT_LIMIT = 8;
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

const readDiary = () => {
  try {
    return JSON.parse(sessionStorage.getItem(DIARY_KEY) || "null") || DIARY;
  } catch {
    return DIARY;
  }
};
const saveDiary = (list) => {
  try {
    sessionStorage.setItem(DIARY_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
};

// urgency: breached → returned → due within 24 h → the rest; older first inside each group
const urgency = (r) => (r.sla.status === "breach" ? 0 : r.status === "Returned" ? 1 : r.sla.status === "risk" || r.dueToday ? 2 : 3);

const STATUS_TONE = {
  "Not started": "bg-slate-100 text-slate-700",
  "In progress": "bg-sky-50 text-sky-800",
  Returned: "bg-rose-50 text-rose-800",
  Resubmitted: "bg-violet-50 text-violet-800",
};
// TAT cell, same reading as My Work Queue: time left (minus = breached), state underneath
function tatOf(sla) {
  const m = /(\d+)\s*([dhm])/.exec(sla.label || "");
  const value = m ? `${sla.status === "breach" ? "−" : ""}${m[1]}${m[2]}` : sla.label;
  return {
    value,
    state: { breach: "Breached", risk: "At risk", ok: "On track" }[sla.status],
    fg: { breach: "text-red-700", risk: "text-amber-700", ok: "text-emerald-700" }[sla.status],
    bg: sla.status === "breach" ? "bg-red-50" : "",
  };
}

function Panel({ id, title, right, children, className = "" }) {
  return (
    <section aria-labelledby={id} className={`${PANEL} ${className}`}>
      <header className="flex min-h-[40px] items-center justify-between gap-2 border-b border-slate-200 px-4 py-2">
        <h2 id={id} className="text-[14px] font-semibold text-[#0B1F3A]">
          {title}
        </h2>
        {right}
      </header>
      {children}
    </section>
  );
}

function StatCard({ label, value, sub, Icon, iconCls, valueCls = "text-slate-900", onClick }) {
  const body = (
    <>
      <span className={`grid h-9 w-9 flex-none place-items-center rounded-full ${iconCls}`}>
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <span className="min-w-0 text-left">
        <span className="block text-[12px] font-semibold text-slate-700">{label}</span>
        <span className={`block text-[22px] font-bold leading-tight tabular-nums ${valueCls}`}>{value}</span>
        <span className="block truncate text-[12px] text-slate-600">{sub}</span>
      </span>
    </>
  );
  const cls = "flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} transition hover:border-teal-600/50 hover:shadow-sm`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export default function HandlerMyDay() {
  const navigate = useNavigate();
  const [tick, setTick] = useState(0);
  const [diary, setDiary] = useState(readDiary);
  const [todayIso] = useState(isoToday);

  useEffect(() => {
    const bump = () => {
      setTick((t) => t + 1);
      setDiary(readDiary());
    };
    window.addEventListener(DATA_EVENT, bump);
    window.addEventListener("focus", bump);
    return () => {
      window.removeEventListener(DATA_EVENT, bump);
      window.removeEventListener("focus", bump);
    };
  }, []);

  void tick;
  const open = openQueue();
  const openNos = new Set(open.map((r) => r.claimNo));
  const overdue = open.filter((r) => r.sla.status === "breach").length;
  const dueToday = open.filter((r) => r.sla.status !== "breach" && (r.sla.status === "risk" || r.dueToday)).length;
  const returned = open.filter((r) => r.status === "Returned").length;
  // the handler's own inspections – theft / SIU and IPS-surveyor claims are not the handler's visit
  const mine = (r) => !/siu|investigator|ips|surveyor/i.test(r.pendingWith || "");
  const toSchedule = open.filter((r) => r.stage === INSPECTION_STAGES[0] && mine(r)).length;
  const booked = open.filter((r) => r.stage === INSPECTION_STAGES[1] && mine(r)).length;
  const needToday = overdue + dueToday;

  const act = [...open].filter((r) => urgency(r) < 3).sort((a, b) => urgency(a) - urgency(b) || b.ageDays - a.ageDays);

  // ---- alerts and approvals (only those that apply today) ----
  const alerts = [];
  open
    .filter((r) => r.flags.includes("Fraud flag"))
    .slice(0, 1)
    .forEach((r) => {
      const a = ALERTS.find((x) => x.title === "Fraud red flag" && x.text.startsWith(r.claimNo));
      alerts.push({ key: `f${r.claimNo}`, mark: "!", tone: "bg-red-100 text-red-700", title: "Fraud red flag", text: a ? a.text.replace(`${r.claimNo} – `, `${r.claimNo.slice(-6)} – `) : `${r.claimNo.slice(-6)} – review before any payment`, cta: "Review", no: r.claimNo, edit: true });
    });
  open
    .filter((r) => r.sla.status === "risk" && !alerts.some((a) => a.no === r.claimNo) && (IRDAI_STAGES.report.includes(r.stage) || IRDAI_STAGES.decision.includes(r.stage)))
    .slice(0, 1)
    .forEach((r) => {
      const report = IRDAI_STAGES.report.includes(r.stage);
      alerts.push({ key: `i${r.claimNo}`, mark: "I", tone: "bg-amber-100 text-amber-800", title: `IRDAI – ${report ? "survey report" : "claim decision"} due`, text: `${r.claimNo.slice(-6)} – ${r.sla.label}`, cta: "Open", no: r.claimNo, edit: true });
    });
  open
    .filter((r) => r.stage === "Assessment" && /me \(handler\)/i.test(r.pendingWith) && r.reserve <= HANDLER_AUTHORITY && r.status !== "Returned" && !r.flags.includes("Fraud flag"))
    .slice(0, 1)
    .forEach((r) => alerts.push({ key: `a${r.claimNo}`, mark: "₹", tone: "bg-teal-100 text-teal-800", title: `Within my authority – ${inr(r.reserve)}`, text: `${r.claimNo.slice(-6)} – assessment done, ready to decide`, cta: "Approve", no: r.claimNo, edit: true }));
  for (const r of open) {
    if (alerts.filter((x) => x.mark === "≠").length >= 1) break;
    if (!["Survey pending", "Assessment"].includes(r.stage) || alerts.some((a) => a.no === r.claimNo)) continue;
    const c = getClaimDetail(r.claimNo);
    const v = c && reserveVariance(c.reserve, c.survey);
    if (v?.alert) alerts.push({ key: `v${r.claimNo}`, mark: "≠", tone: "bg-sky-100 text-sky-800", title: `Reserve variance ${v.over ? "−" : "+"}${v.pct}%`, text: `${r.claimNo.slice(-6)} – ${v.basisLabel} ${inr(v.basis)} vs reserve ${inr(c.reserve)}`, cta: "Revise", no: r.claimNo, edit: true });
  }
  // one alert of each kind (the queue holds the rest); manager decisions on my requests after them
  managerDecisions()
    .filter((d) => openNos.has(d.claimNo))
    .slice(0, 2)
    .forEach((d, i) => alerts.push({ key: `d${i}`, mark: d.approved ? "✓" : "×", tone: d.approved ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800", title: d.title, text: `${d.claimNo.slice(-6)} · ${d.time}`, cta: "Open", no: d.claimNo }));

  const todayList = diary
    .map((d, i) => ({ ...d, i }))
    .filter((d) => !d.date || d.date <= todayIso)
    .sort((a, b) => a.time.localeCompare(b.time));
  const diaryLeft = todayList.filter((d) => !d.done).length;
  const isInspection = (t) => /inspection|surveyor visit|re-inspection/i.test(t);
  function toggleDiary(i) {
    const next = diary.map((x, j) => (j === i ? { ...x, done: !x.done } : x));
    setDiary(next);
    saveDiary(next);
  }
  const openClaim = (no, edit) => navigate(`/od/claims/${claimSlug(no)}${edit ? "?view=work&mode=edit" : ""}`);
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="px-1">
        <h1 className="text-[18px] font-bold leading-tight text-[#0B1F3A]">My Day</h1>
        <p className="text-[12.5px] text-slate-600">
          {today} · {needToday ? `${needToday} claims need action today` : "Nothing due today"}
        </p>
      </div>

      {/* ---------------- Today's priorities ---------------- */}
      <section aria-label="Today's priorities" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatCard label="Overdue" value={overdue} sub="SLA breached – act first" Icon={AlertTriangle} iconCls="bg-red-100 text-red-700" valueCls="text-red-700" onClick={overdue ? () => navigate(queueLink({}, { sla: "breach" })) : undefined} />
        <StatCard label="Due today" value={dueToday} sub="Breaches within 24 h" Icon={Clock} iconCls="bg-amber-100 text-amber-700" valueCls="text-amber-700" onClick={dueToday ? () => navigate(queueLink({}, { due: "due" })) : undefined} />
        <StatCard label="Returned to me" value={returned} sub="Query from reviewer – resubmit" Icon={Undo2} iconCls="bg-rose-100 text-rose-700" onClick={returned ? () => navigate(queueLink({}, { status: "Returned" })) : undefined} />
        <StatCard
          label="Inspections pending"
          value={toSchedule + booked}
          sub={`${booked} booked · ${toSchedule} to schedule`}
          Icon={ClipboardCheck}
          iconCls="bg-teal-100 text-teal-700"
          onClick={toSchedule + booked ? () => navigate(queueLink({}, { insp: "1" })) : undefined}
        />
      </section>

      <div className="grid min-h-0 grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,1.8fr)_minmax(290px,1fr)]">
        {/* ---------------- Act now ---------------- */}
        <Panel id="act-now" title="Act now" right={<span className="text-[12px] text-slate-600">Most urgent first</span>}>
          {act.length === 0 ? (
            <p className="flex items-center justify-center gap-2 p-8 text-[13px] text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Nothing urgent – all claims are on track.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <th scope="col" className="w-[26%] py-1.5 pl-4 font-semibold">Claim</th>
                    <th scope="col" className="py-2 pr-2 font-semibold">Next action</th>
                    <th scope="col" className="w-[17%] py-2 pr-2 font-semibold">Stage</th>
                    <th scope="col" className="w-[13%] py-2 pr-2 font-semibold">Status</th>
                    <th scope="col" className="w-[10%] py-2 pr-2 font-semibold">TAT / SLA</th>
                    <th scope="col" className="w-[88px] py-2 pr-4 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {act.slice(0, ACT_LIMIT).map((r) => {
                    const t = tatOf(r.sla);
                    return (
                      <tr key={r.claimNo} className="border-t border-slate-100 align-middle">
                        <td className="py-1.5 pl-4 pr-2">
                          <span className="block font-mono text-[12px] font-semibold text-teal-800">{r.claimNo}</span>
                          <span className="block truncate text-[11.5px] text-slate-600">
                            {r.regNo} · {r.insured}
                          </span>
                        </td>
                        <td className="truncate pr-2 text-slate-800" title={r.nextAction}>
                          {r.nextAction}
                        </td>
                        <td className="truncate pr-2 text-slate-700">{r.stage}</td>
                        <td className="pr-2">
                          <span className={`inline-block whitespace-nowrap rounded-md px-2 text-[12px] font-semibold leading-5 ${STATUS_TONE[r.status] || STATUS_TONE["In progress"]}`} title={r.status === "Returned" ? `Returned by ${r.statusBy}: ${r.statusNote}` : undefined}>
                            {r.status}
                          </span>
                        </td>
                        <td className={`py-1.5 pr-2 ${t.bg}`} title={r.sla.label}>
                          <span className={`block text-[13px] font-bold leading-4 tabular-nums ${t.fg}`}>{t.value}</span>
                          <span className="block text-[11px] leading-4 text-slate-600">{t.state}</span>
                        </td>
                        <td className="pr-4">
                          <span className="flex items-center justify-end gap-1">
                            <button type="button" onClick={() => openClaim(r.claimNo)} aria-label={`View ${r.claimNo}`} title="View claim" className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button type="button" onClick={() => openClaim(r.claimNo, true)} aria-label={`Work on ${r.claimNo}`} title="Work on claim" className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-teal-50 hover:text-teal-800">
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <button type="button" onClick={() => navigate("/od/worklist")} className="mt-auto flex w-full items-center justify-center gap-1 border-t border-slate-200 py-2 text-[12.5px] font-semibold text-teal-700 hover:bg-teal-50/50">
            View all {open.length} in My Work Queue <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </Panel>

        <div className="flex min-w-0 flex-col gap-3">
          {/* ---------------- Today's diary ---------------- */}
          <Panel id="diary" title="Today's diary" right={<span className="rounded-full bg-teal-100 px-2.5 text-[12px] font-semibold leading-5 text-teal-800">{diaryLeft} left</span>}>
            <ul className="px-4 py-1">
              {todayList.map((d) => (
                <li key={`${d.i}-${d.time}`} className="flex items-start gap-2.5 border-b border-slate-100 py-1.5 last:border-0">
                  <input type="checkbox" checked={!!d.done} onChange={() => toggleDiary(d.i)} aria-label={`Mark ${d.time} ${d.text} ${d.done ? "not done" : "done"}`} className="mt-0.5 h-4 w-4 flex-none accent-teal-700" />
                  <span className="w-10 flex-none text-[12.5px] font-semibold tabular-nums text-slate-900">{d.time}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[12.5px] leading-snug ${d.done ? "text-slate-500 line-through" : "text-slate-900"}`}>{d.text}</span>
                    <button type="button" onClick={() => openClaim(d.claimNo)} className="font-mono text-[11.5px] text-teal-700 hover:underline">
                      {d.claimNo}
                    </button>
                  </span>
                  {isInspection(d.text) && <span className="flex-none rounded-md bg-sky-50 px-1.5 text-[11.5px] font-semibold leading-5 text-sky-800">Inspection</span>}
                </li>
              ))}
              {todayList.length === 0 && <li className="py-3 text-[13px] text-slate-600">No follow-ups today.</li>}
            </ul>
          </Panel>

          {/* ---------------- Alerts and approvals ---------------- */}
          <Panel id="alerts" className="flex-1" title="Alerts and approvals" right={<span className="text-[12px] text-slate-600">Act on these</span>}>
            <ul className="px-4 py-1">
              {alerts.map((a) => (
                <li key={a.key} className="flex items-center gap-2.5 border-b border-slate-100 py-1.5 last:border-0">
                  <span className={`grid h-6 w-6 flex-none place-items-center rounded-full text-[12px] font-bold ${a.tone}`} aria-hidden="true">
                    {a.mark}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-semibold text-slate-900">{a.title}</span>
                    <span className="block truncate text-[11.5px] text-slate-600" title={a.text}>
                      {a.text}
                    </span>
                  </span>
                  <button type="button" onClick={() => openClaim(a.no, a.edit)} aria-label={`${a.cta} – ${a.no}`} className="flex-none whitespace-nowrap rounded-md border border-slate-300 px-2 py-0.5 text-[12px] font-semibold text-slate-900 hover:border-teal-600 hover:text-teal-800">
                    {a.cta}
                  </button>
                </li>
              ))}
              {alerts.length === 0 && <li className="py-3 text-[13px] text-slate-600">No alerts – nothing waiting on you.</li>}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}