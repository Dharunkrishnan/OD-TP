// src/components/ManagerTeamToday.jsx
// Claims Manager dashboard → "Team today": only the work the manager acts on today (Team performance is the other tab).
// Same layout and rules as the Claims Handler's My Day.
//   Cards (each opens the list behind it)
//     Overdue                 – team claims past stage TAT: chase the handler (166, 34)
//     Due today               – breach within 24 h: push before end of day (166)
//     Waiting for my approval – claims and handler requests within my authority (115, 116)
//     Needs reallocation      – urgent claims held by a handler on leave (36, 163)
//   Act now               – most urgent team claims with handler, next action and TAT (34, 160)
//   Team workload         – open claims per handler against capacity, breached part in red (160, 163, 180)
//   Alerts and approvals  – one of each: approval over SLA, handler request, escalation, above my authority,
//                           fraud flag, IRDAI timeline due (20, 66, 115, 168, 169)
// Left out on purpose: status split, ageing, SLA % (closed claims → Team performance), reserve totals.

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Clock, ClipboardCheck, Shuffle, Eye, ChevronRight, CheckCircle2 } from "lucide-react";
import { teamToday, firstName, HANDLER_CAPACITY } from "../data/managerDashboard";
import { claimSlug } from "../data/odClaimDetail";
import { DATA_EVENT } from "../data/claimWork";
import { ViewSwitch, PieView, BarView, ColumnView, TableView } from "./DashCharts";

const PANEL = "flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white";
const ACT_LIMIT = 8;
const VIEW_KEY = "smartclaims-mgr-workload-view";
const readView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) || "column";
  } catch {
    return "column";
  }
};

function tatOf(sla) {
  const m = /(\d+)\s*([dhm])/.exec(sla.label || "");
  const value = m ? `${sla.status === "breach" ? "−" : ""}${m[1]}${m[2]}` : sla.label;
  return {
    value,
    state: { breach: "Overdue", risk: "Due today", ok: "On track" }[sla.status],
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

export default function ManagerTeamToday() {
  const navigate = useNavigate();
  const [tick, setTick] = useState(0);
  const [view, setViewState] = useState(readView);
  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* storage unavailable */
    }
  };

  // refresh when a claim is closed, an approval decided or a claim reallocated elsewhere in the app
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    ["focus", DATA_EVENT, "smartclaims:manager-data"].forEach((e) => window.addEventListener(e, bump));
    return () => ["focus", DATA_EVENT, "smartclaims:manager-data"].forEach((e) => window.removeEventListener(e, bump));
  }, []);

  void tick;
  const d = teamToday();
  const leave = d.onLeave[0];
  const overCap = d.workload.filter((w) => w.over);
  const pickHandler = (i) => navigate(`/od/team-queue?handler=${i.key}`);
  // Claim 360 holds full details for claims in the demo data; the others open in the Team Work Queue
  const openClaim = (c) => navigate(c.real ? `/od/claims/${claimSlug(c.claimNo)}` : `/od/team-queue?handler=${c.effHandler}`);
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* page title kept for screen readers only – the header tab already says "Team today" */}
      <h1 className="sr-only">Team today – {today}</h1>

      {/* ---------------- Today's priorities ---------------- */}
      <section aria-label="Today's priorities" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatCard
          label="Overdue"
          value={d.overdue}
          sub={d.overdueTop.length ? d.overdueTop.map((h) => `${firstName(h.name)} ${h.breached}`).join(" · ") : "No claim past TAT"}
          Icon={AlertTriangle}
          iconCls="bg-red-100 text-red-700"
          valueCls="text-red-700"
          onClick={d.overdue ? () => navigate("/od/team-queue?show=breach") : undefined}
        />
        <StatCard label="Due today" value={d.dueToday} sub="Breaches within 24 h" Icon={Clock} iconCls="bg-amber-100 text-amber-700" valueCls="text-amber-700" onClick={d.dueToday ? () => navigate("/od/team-queue?show=risk") : undefined} />
        <StatCard
          label="Waiting for my approval"
          value={d.approvals}
          sub={d.approvalsOverSla ? `${d.approvalsOverSla} over SLA – decide first` : "All within SLA"}
          Icon={ClipboardCheck}
          iconCls="bg-teal-100 text-teal-700"
          onClick={d.approvals ? () => navigate("/od/approvals") : undefined}
        />
        <StatCard
          label="Needs reallocation"
          value={d.toReallocate}
          sub={leave ? `${firstName(leave.name)} on leave – reassign` : "Nobody on leave"}
          Icon={Shuffle}
          iconCls="bg-violet-100 text-violet-700"
          onClick={d.toReallocate && leave ? () => navigate(`/od/team-queue?handler=${leave.userId}`) : undefined}
        />
      </section>

      <div className="grid min-h-0 grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,1.8fr)_minmax(300px,1fr)]">
        {/* ---------------- Act now ---------------- */}
        <Panel id="act-now" title="Act now" right={<span className="text-[12px] text-slate-600">Most urgent first</span>}>
          {d.act.length === 0 ? (
            <p className="flex items-center justify-center gap-2 p-8 text-[13px] text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Nothing urgent – the team is on track.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <th scope="col" className="w-[26%] py-1.5 pl-4 font-semibold">Claim</th>
                    <th scope="col" className="w-[13%] py-2 pr-2 font-semibold">Handler</th>
                    <th scope="col" className="py-2 pr-2 font-semibold">Next action</th>
                    <th scope="col" className="w-[16%] py-2 pr-2 font-semibold">Stage</th>
                    <th scope="col" className="w-[10%] py-2 pr-2 font-semibold">TAT / SLA</th>
                    <th scope="col" className="w-[80px] py-2 pr-4 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {d.act.slice(0, ACT_LIMIT).map((c) => {
                    const t = tatOf(c.sla);
                    return (
                      <tr key={c.claimNo} className="border-t border-slate-100 align-middle">
                        <td className="py-1.5 pl-4 pr-2">
                          <span className="block font-mono text-[12px] font-semibold text-teal-800">{c.claimNo}</span>
                          <span className="block truncate text-[11.5px] text-slate-600">
                            {c.regNo} · {c.insured}
                          </span>
                        </td>
                        <td className="pr-2">
                          <span className="block truncate text-slate-800">{firstName(c.handler?.name)}</span>
                          {c.onLeave && <span className="block text-[11px] font-semibold text-violet-700">On leave</span>}
                        </td>
                        <td className="truncate pr-2 text-slate-800" title={c.action}>
                          {c.action}
                        </td>
                        <td className="truncate pr-2 text-slate-700">{c.stage}</td>
                        <td className={`py-1.5 pr-2 ${t.bg}`} title={c.sla.label}>
                          <span className={`block text-[13px] font-bold leading-4 tabular-nums ${t.fg}`}>{t.value}</span>
                          <span className="block text-[11px] leading-4 text-slate-600">{t.state}</span>
                        </td>
                        <td className="pr-4">
                          <span className="flex items-center justify-end gap-1">
                            <button type="button" onClick={() => openClaim(c)} aria-label={`View ${c.claimNo}`} title="View claim" className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button type="button" onClick={() => navigate(`/od/team-queue?handler=${c.effHandler}`)} aria-label={`Reassign ${c.claimNo}`} title="Reassign in Team Work Queue" className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-teal-50 hover:text-teal-800">
                              <Shuffle className="h-4 w-4" aria-hidden="true" />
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
          <button type="button" onClick={() => navigate("/od/team-queue")} className="mt-auto flex w-full items-center justify-center gap-1 border-t border-slate-200 py-2 text-[12.5px] font-semibold text-teal-700 hover:bg-teal-50/50">
            View all {d.open} in Team Work Queue <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </Panel>

        <div className="flex min-w-0 flex-col gap-3">
          {/* ---------------- Team workload ---------------- */}
          <Panel id="workload" title="Team workload" right={<ViewSwitch label="Team workload" views={["column", "bar", "donut", "table"]} value={view} onChange={setView} />}>
            {view === "column" && <ColumnView items={d.workload} onPick={pickHandler} height={96} />}
            {view === "bar" && <BarView items={d.workload} onPick={pickHandler} />}
            {view === "donut" && <PieView items={d.workload} donut onPick={pickHandler} unit="open" />}
            {view === "table" && <TableView items={d.workload} onPick={pickHandler} />}
            <p className="px-4 pb-2.5 text-[12px] text-slate-600">
              Capacity {HANDLER_CAPACITY}
              {overCap.length ? ` · over: ${overCap.map((w) => `${w.label} ${w.count}`).join(", ")}` : " · nobody over"}
              {view === "column" ? " · red = overdue" : ""}
            </p>
          </Panel>

          {/* ---------------- Alerts and approvals ---------------- */}
          <Panel id="alerts" className="flex-1" title="Alerts and approvals" right={<span className="text-[12px] text-slate-600">Act on these</span>}>
            <ul className="px-4 py-1">
              {d.alerts.map((a) => (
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
                  <button
                    type="button"
                    onClick={() => navigate(a.to || `/od/claims/${claimSlug(a.claimNo)}`)}
                    aria-label={`${a.cta} – ${a.title}`}
                    className="flex-none whitespace-nowrap rounded-md border border-slate-300 px-2 py-0.5 text-[12px] font-semibold text-slate-900 hover:border-teal-600 hover:text-teal-800"
                  >
                    {a.cta}
                  </button>
                </li>
              ))}
              {d.alerts.length === 0 && <li className="py-3 text-[13px] text-slate-600">No alerts – nothing waiting on you.</li>}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}