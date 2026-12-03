// src/components/ManagerPerformance.jsx
// Claims Manager dashboard → "Team performance": the weekly / monthly review of the team (catalogue 180, 202, 168, 169).
// Same layout and rules as the Claims Handler's Performance tab.
//
// Rule (agreed): SLA met %, TAT and IRDAI timelines come from CLOSED claims only – while a claim is open its
// clock is still running. Open claims give only the count, the ageing and the outstanding reserve.
// The period switch in the header picks the claims closed in the period.
//
//   Cards   – Team open · Closed · Team SLA met (closed claims, with average TAT) · Outstanding reserve
//   Panels  – SLA met by handler · Ageing of team open claims · IRDAI timelines met · Team stage-wise TAT
// Daily lists (overdue, due today, approvals) are on Team today.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { teamPerformance } from "../data/managerDashboard";
import { PERF_PERIODS } from "../data/handlerDashboard";
import { ViewSwitch, PieView, BarView, ColumnView, TableView } from "./DashCharts";

const VIEW_KEY = "smartclaims-mgr-perf-views";
const DEFAULT_VIEWS = { sla: "bar", ageing: "bar", tat: "bar" };
const readViews = () => {
  try {
    return { ...DEFAULT_VIEWS, ...JSON.parse(localStorage.getItem(VIEW_KEY) || "{}") };
  } catch {
    return DEFAULT_VIEWS;
  }
};
const SLA_TARGET = 90;
const AGE_COLOR = { ok: "#0F766E", warn: "#D97706", bad: "#B91C1C" };
const PANEL = "flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white";
const crore = (n) => (n >= 10000000 ? `₹${(n / 10000000).toFixed(2)} Cr` : `₹${(n / 100000).toFixed(2)} L`);

function Panel({ id, title, sub, right, children, className = "" }) {
  return (
    <section aria-labelledby={id} className={`${PANEL} ${className}`}>
      <header className="flex min-h-[40px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-200 px-4 py-2">
        <span>
          <h2 id={id} className="text-[14px] font-semibold text-[#0B1F3A]">
            {title}
          </h2>
          {sub && <span className="block text-[12px] text-slate-600">{sub}</span>}
        </span>
        {right}
      </header>
      {children}
    </section>
  );
}

function Figure({ label, value, sub, valueCls = "text-slate-900", onClick }) {
  const body = (
    <>
      <span className="block text-[12px] font-semibold text-slate-700">{label}</span>
      <span className={`block text-[22px] font-bold leading-tight tabular-nums ${valueCls}`}>{value}</span>
      <span className="block truncate text-[12px] text-slate-600">{sub}</span>
    </>
  );
  const cls = "min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${cls} transition hover:border-teal-600/50 hover:shadow-sm`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// bar with a target marker – used for SLA by handler and stage-wise TAT
function TargetBar({ label, value, scale, target, bad, right }) {
  return (
    <div className="grid grid-cols-[minmax(0,200px)_minmax(0,1fr)_96px] items-center gap-3 py-1">
      <span className="truncate text-[13px] text-slate-700">{label}</span>
      <span className="relative h-3.5 rounded bg-slate-100">
        {value != null && <span className={`absolute inset-y-0 left-0 rounded ${bad ? "bg-orange-700" : "bg-teal-700"}`} style={{ width: `${Math.min(100, (value / scale) * 100)}%` }} />}
        <span className="absolute -inset-y-[3px] w-0.5 bg-slate-900" style={{ left: `${(target / scale) * 100}%` }} aria-hidden="true" />
      </span>
      <span className="text-right text-[12.5px]">{right}</span>
    </div>
  );
}

function Legend({ good, bad }) {
  return (
    <span className="flex flex-wrap gap-4 px-4 pt-2 text-[12px] text-slate-600">
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-3 rounded-sm bg-teal-700" aria-hidden="true" />
        {good}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-3 rounded-sm bg-orange-700" aria-hidden="true" />
        {bad}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 bg-slate-900" aria-hidden="true" />
        Target
      </span>
    </span>
  );
}

const TH = "py-1.5 font-semibold";

export default function ManagerPerformance({ period = "30" }) {
  const navigate = useNavigate();
  const [views, setViews] = useState(readViews);
  const setView = (panel, v) => {
    const next = { ...views, [panel]: v };
    setViews(next);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };
  const s = teamPerformance(period);
  const periodName = PERF_PERIODS.find((p) => p.key === period).label;
  const periodLabel = periodName.charAt(0).toLowerCase() + periodName.slice(1);
  const ageItems = s.ageing.map((b) => ({ key: b.key, label: b.label, count: b.count, color: AGE_COLOR[b.tone] }));
  const toQueue = () => navigate("/od/team-queue");
  const below = s.byHandler.filter((h) => h.pct != null && h.pct < SLA_TARGET);
  const over30 = s.ageing.find((b) => b.key === "30+").count;
  const tatScale = Math.max(8, ...s.stageTat.map((t) => Math.max(t.target, t.avg || 0))) * 1.15;
  const asOn = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <h1 className="sr-only">Team performance as on {asOn}</h1>

      {/* ---------------- Key figures ---------------- */}
      <section aria-label="Key figures" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Figure label="Team open claims" value={s.open} sub="In progress – SLA and TAT counted at closure" onClick={toQueue} />
        <Figure label={`Closed · ${periodLabel}`} value={s.closed} sub={s.closed ? `${s.paid} paid · ${s.closed - s.paid} without payment` : "No claims closed in this period"} />
        <Figure
          label="Team SLA met · closed claims"
          value={s.slaPct == null ? "–" : `${s.slaPct}%`}
          valueCls={s.slaPct == null ? "text-slate-500" : s.slaPct >= SLA_TARGET ? "text-teal-700" : "text-amber-700"}
          sub={s.timed ? `${s.slaMet} of ${s.timed} · avg TAT ${s.avgTat} d · target ${SLA_TARGET}%` : "No closed claims with a TAT in this period"}
        />
        <Figure label="Outstanding reserve" value={crore(s.outstanding)} sub={`On ${s.open} team open claims`} />
      </section>

      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
        {/* ---------------- SLA met by handler ---------------- */}
        <Panel id="byhandler" title="SLA met by handler" sub={`Claims closed · ${periodLabel}`} right={<ViewSwitch label="SLA met by handler" views={["bar", "table"]} value={views.sla} onChange={(v) => setView("sla", v)} />}>
          {views.sla === "bar" ? (
            <>
              <Legend good={`${SLA_TARGET}% or more`} bad={`Below ${SLA_TARGET}%`} />
              <div className="flex flex-col px-4 py-2">
                {s.byHandler.map((h) => (
                  <TargetBar
                    key={h.key}
                    label={h.name}
                    value={h.pct}
                    scale={100}
                    target={SLA_TARGET}
                    bad={h.pct != null && h.pct < SLA_TARGET}
                    right={
                      <>
                        <span className={`font-bold tabular-nums ${h.pct != null && h.pct < SLA_TARGET ? "text-orange-700" : "text-slate-900"}`}>{h.pct == null ? "–" : `${h.pct}%`}</span>
                        <span className="text-slate-600"> · {h.met}/{h.timed}</span>
                      </>
                    }
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="px-4 py-2">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-slate-600">
                    <th scope="col" className={TH}>Handler</th>
                    <th scope="col" className={`${TH} text-right`}>Closed</th>
                    <th scope="col" className={`${TH} text-right`}>SLA met</th>
                    <th scope="col" className={`${TH} text-right`}>Avg TAT</th>
                  </tr>
                </thead>
                <tbody>
                  {s.byHandler.map((h) => (
                    <tr key={h.key} className="border-t border-slate-100">
                      <td className="py-1.5 text-slate-800">{h.name}</td>
                      <td className="py-1.5 text-right tabular-nums text-slate-700">{h.timed}</td>
                      <td className={`py-1.5 text-right font-semibold tabular-nums ${h.pct != null && h.pct < SLA_TARGET ? "text-orange-700" : "text-teal-700"}`}>{h.pct == null ? "–" : `${h.pct}%`}</td>
                      <td className="py-1.5 text-right tabular-nums text-slate-700">{h.avgTat == null ? "–" : `${h.avgTat} d`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-auto px-4 pb-3 text-[12px] text-slate-600">{below.length ? `Below target: ${below.map((h) => h.name).join(", ")} – review in one-to-ones.` : "Every handler is at or above target."}</p>
        </Panel>

        {/* ---------------- Ageing of team open claims ---------------- */}
        <Panel id="ageing" title="Ageing of team open claims" sub="Days since registration" right={<ViewSwitch label="Ageing" views={["bar", "column", "donut", "table"]} value={views.ageing} onChange={(v) => setView("ageing", v)} />}>
          {views.ageing === "bar" && <BarView items={ageItems} onPick={toQueue} />}
          {views.ageing === "column" && <ColumnView items={ageItems} onPick={toQueue} height={110} />}
          {views.ageing === "donut" && <PieView items={ageItems} donut onPick={toQueue} />}
          {views.ageing === "table" && <TableView items={ageItems} onPick={toQueue} />}
          <p className="mt-auto px-4 pb-3 text-[12px] text-slate-600">{over30 ? `${over30} claims over 30 days${s.over30By ? ` – ${s.over30By.n} with ${s.over30By.name}` : ""}.` : "No claim is over 30 days old."}</p>
        </Panel>

        {/* ---------------- IRDAI timelines met ---------------- */}
        <Panel id="irdai" title="IRDAI timelines met" right={<span className="text-[12px] text-slate-600">Claims closed · {periodLabel}</span>}>
          <div className="px-4 py-1.5">
            {s.irdai.map((m) => {
              const good = m.pct != null && m.pct >= 95;
              return (
                <div key={m.key} className="grid grid-cols-[minmax(0,1fr)_120px_52px] items-center gap-3 border-b border-slate-100 py-2">
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-slate-900">{m.label}</span>
                    <span className="block text-[12px] text-slate-600">
                      {m.rule}
                      {m.total ? ` · ${m.met} of ${m.total}` : ""}
                    </span>
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <span className={`block h-full ${good ? "bg-teal-700" : "bg-amber-600"}`} style={{ width: `${m.pct ?? 0}%` }} />
                  </span>
                  <span className={`text-right text-[14px] font-bold tabular-nums ${m.pct == null ? "text-slate-500" : good ? "text-teal-700" : "text-amber-700"}`}>{m.pct == null ? "–" : `${m.pct}%`}</span>
                </div>
              );
            })}
            <p className="py-2 text-[12px] text-slate-600">Master Circular on General Insurance Business, 11 June 2024.</p>
          </div>
        </Panel>

        {/* ---------------- Team stage-wise TAT ---------------- */}
        <Panel id="stagetat" title="Team stage-wise TAT" sub={`Average days per stage · claims closed · ${periodLabel}`} right={<ViewSwitch label="Team stage-wise TAT" views={["bar", "table"]} value={views.tat} onChange={(v) => setView("tat", v)} />}>
          {views.tat === "bar" ? (
            <>
              <Legend good="Within target" bad="Over target" />
              <div className="flex flex-col px-4 py-2">
                {s.stageTat.map((t) => {
                  const over = t.avg != null && t.avg > t.target;
                  return (
                    <TargetBar
                      key={t.stage}
                      label={t.label}
                      value={t.avg}
                      scale={tatScale}
                      target={t.target}
                      bad={over}
                      right={
                        <>
                          <span className={`font-bold tabular-nums ${over ? "text-orange-700" : "text-slate-900"}`}>{t.avg == null ? "–" : `${t.avg} d`}</span>
                          <span className="text-slate-600"> / {t.target} d</span>
                        </>
                      }
                    />
                  );
                })}
              </div>
            </>
          ) : (
            <div className="px-4 py-2">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-slate-600">
                    <th scope="col" className={TH}>Stage</th>
                    <th scope="col" className={`${TH} text-right`}>Average</th>
                    <th scope="col" className={`${TH} text-right`}>Target</th>
                    <th scope="col" className={`${TH} text-right`}>Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {s.stageTat.map((t) => {
                    const v = t.avg == null ? null : Math.round((t.avg - t.target) * 10) / 10;
                    return (
                      <tr key={t.stage} className="border-t border-slate-100">
                        <td className="py-1.5 text-slate-800">{t.label}</td>
                        <td className="py-1.5 text-right font-semibold tabular-nums text-slate-900">{t.avg == null ? "–" : `${t.avg} d`}</td>
                        <td className="py-1.5 text-right tabular-nums text-slate-700">{t.target} d</td>
                        <td className={`py-1.5 text-right font-semibold tabular-nums ${v > 0 ? "text-orange-700" : "text-teal-700"}`}>{v == null ? "–" : `${v > 0 ? "+" : ""}${v} d`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}