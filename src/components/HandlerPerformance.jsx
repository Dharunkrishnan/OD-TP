// src/components/HandlerPerformance.jsx
// Claims Handler dashboard → "Performance": a weekly look at how my claims are going (catalogue 180, 166, 168).
//
// Rule (agreed): SLA met %, TAT and IRDAI timelines are worked out from CLOSED claims only – while a claim is
// open its clock is still running, so it has no result yet. Open claims give only the count, the ageing and
// the outstanding reserve. The period switch picks the claims closed in the period.
//
//   Cards   – Open claims · Closed · SLA met (closed claims, with average TAT) · Outstanding reserve
//   Panels  – Ageing of open claims · IRDAI timelines met · Stage-wise TAT (average days vs target)
// Daily lists (overdue, due today…) are on My Day; team comparisons are the Claims Manager's view.

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { performanceSummary, PERF_PERIODS, queueLink } from "../data/handlerDashboard";
import { ViewSwitch, PieView, BarView, ColumnView, TableView } from "./DashCharts";

// chart choice per panel, remembered between visits
const VIEW_KEY = "smartclaims-perf-views";
const readViews = () => {
  try {
    return { ageing: "bar", outcome: "donut", tat: "bar", ...JSON.parse(localStorage.getItem(VIEW_KEY) || "{}") };
  } catch {
    return { ageing: "bar", outcome: "donut", tat: "bar" };
  }
};
const AGE_COLOR = { ok: "#0F766E", warn: "#D97706", bad: "#B91C1C" };
const OUTCOME_COLOR = { Paid: "#0F766E", Withdrawn: "#64748B", Repudiated: "#B91C1C", "Closed without payment": "#B45309", "NBNR closed": "#0B1F3A" };

const PANEL = "flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white";
const lakh = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(2)} L` : "₹" + Number(n || 0).toLocaleString("en-IN"));
const AGE_LINK = { "0-7": "0-7", "8-15": "8-15", "16-30": "16-30" };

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
      <span className="block truncate text-[12px] text-slate-600" title={typeof sub === "string" ? sub : undefined}>
        {sub}
      </span>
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

export default function HandlerPerformance() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState("30");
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
  const s = performanceSummary(period);
  const periodLabel = PERF_PERIODS.find((p) => p.key === period).label;
  const ageItems = s.ageing.map((b) => ({ key: b.key, label: b.label, count: b.count, color: AGE_COLOR[b.tone] }));
  const pickAge = (i) => navigate(queueLink({}, AGE_LINK[i.key] ? { age: AGE_LINK[i.key] } : {}));
  const outcomeItems = s.closedByType.map((x) => ({ key: x.type, label: x.type, count: x.count, color: OUTCOME_COLOR[x.type] }));
  const pickOutcome = (i) => navigate(queueLink({}, { closure: i.key }, true));
  const over30 = s.ageing.find((b) => b.key === "30+").count;
  const scale = Math.max(8, ...s.stageTat.map((t) => Math.max(t.target, t.avg || 0))) * 1.15;
  const asOn = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h1 className="text-[18px] font-bold leading-tight text-[#0B1F3A]">Performance</h1>
          <p className="text-[12.5px] text-slate-600">My claims · as on {asOn}</p>
        </div>
        <div role="radiogroup" aria-label="Closed in" className="inline-flex overflow-hidden rounded-lg border border-slate-300">
          {PERF_PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={period === p.key}
              onClick={() => setPeriod(p.key)}
              className={`h-8 px-3.5 text-[12.5px] font-semibold ${period === p.key ? "bg-[#0B1F3A] text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* ---------------- Key figures ---------------- */}
      <section aria-label="Key figures" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Figure label="Open claims" value={s.open} sub="In progress – SLA and TAT counted at closure" onClick={() => navigate("/od/worklist")} />
        <Figure
          label={`Closed · ${periodLabel.toLowerCase()}`}
          value={s.closed}
          sub={(() => {
            // one line: paid vs closed without payment – the full split is in "Closed by outcome"
            const paid = s.closedByType.find((x) => x.type === "Paid")?.count || 0;
            return s.closed ? `${paid} paid · ${s.closed - paid} without payment` : "No claims closed in this period";
          })()}
          onClick={s.closed ? () => navigate(queueLink({}, {}, true)) : undefined}
        />
        <Figure
          label="SLA met · closed claims"
          value={s.slaPct == null ? "–" : `${s.slaPct}%`}
          valueCls={s.slaPct == null ? "text-slate-500" : s.slaPct >= 80 ? "text-teal-700" : "text-amber-700"}
          sub={s.timed ? `${s.slaMet} of ${s.timed} · avg TAT ${s.avgTat} d` : "No closed claims with a TAT in this period"}
        />
        <Figure label="Outstanding reserve" value={lakh(s.outstanding)} sub={`On my ${s.open} open claims`} />
      </section>

      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
        {/* ---------------- Ageing of open claims ---------------- */}
        <Panel id="ageing" title="Ageing of open claims" sub="Days since registration" right={<ViewSwitch label="Ageing" views={["bar", "column", "donut", "table"]} value={views.ageing} onChange={(v) => setView("ageing", v)} />}>
          {views.ageing === "bar" && <BarView items={ageItems} onPick={pickAge} />}
          {views.ageing === "column" && <ColumnView items={ageItems} onPick={pickAge} height={110} />}
          {views.ageing === "donut" && <PieView items={ageItems} donut onPick={pickAge} />}
          {views.ageing === "table" && <TableView items={ageItems} onPick={pickAge} />}
          <p className="px-4 pb-3 text-[12px] text-slate-600">{over30 ? `${over30} claims are over 30 days old – review each one or escalate.` : "No claim is over 30 days old."}</p>
        </Panel>

        {/* ---------------- Closed by outcome ---------------- */}
        <Panel id="outcome" title="Closed by outcome" sub={`Claims closed · ${periodLabel.toLowerCase()}`} right={<ViewSwitch label="Closed by outcome" views={["donut", "pie", "bar", "table"]} value={views.outcome} onChange={(v) => setView("outcome", v)} />}>
          {outcomeItems.length === 0 ? (
            <p className="px-4 py-6 text-[12.5px] text-slate-600">No claims closed in this period.</p>
          ) : (
            <>
              {views.outcome === "donut" && <PieView items={outcomeItems} donut onPick={pickOutcome} unit="closed" />}
              {views.outcome === "pie" && <PieView items={outcomeItems} onPick={pickOutcome} unit="closed" />}
              {views.outcome === "bar" && <BarView items={outcomeItems} onPick={pickOutcome} />}
              {views.outcome === "table" && <TableView items={outcomeItems} onPick={pickOutcome} />}
            </>
          )}
        </Panel>

        {/* ---------------- IRDAI timelines met ---------------- */}
        <Panel id="irdai" title="IRDAI timelines met" right={<span className="text-[12px] text-slate-600">Claims closed · {periodLabel.toLowerCase()}</span>}>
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

        {/* ---------------- Stage-wise TAT ---------------- */}
        <Panel
          id="stagetat"
          title="Stage-wise TAT"
          sub={`Average days per stage on the ${s.timed} claims closed · ${periodLabel.toLowerCase()}`}
          right={<ViewSwitch label="Stage-wise TAT" views={["bar", "table"]} value={views.tat} onChange={(v) => setView("tat", v)} />}
        >
          {views.tat === "bar" && (
            <>
            <span className="flex flex-wrap gap-4 px-4 pt-2 text-[12px] text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-3 rounded-sm bg-teal-700" aria-hidden="true" />
                Within target
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-3 rounded-sm bg-orange-700" aria-hidden="true" />
                Over target
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-0.5 bg-slate-900" aria-hidden="true" />
                Target
              </span>
            </span>
          <div className="flex flex-col px-4 py-2">
            {s.stageTat.map((t) => {
              const over = t.avg != null && t.avg > t.target;
              return (
                <div key={t.stage} className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)_88px] items-center gap-3 py-1">
                  <span className="text-[13px] text-slate-700">{t.label}</span>
                  <span className="relative h-3.5 rounded bg-slate-100">
                    {t.avg != null && <span className={`absolute inset-y-0 left-0 rounded ${over ? "bg-orange-700" : "bg-teal-700"}`} style={{ width: `${(t.avg / scale) * 100}%` }} />}
                    <span className="absolute -inset-y-[3px] w-0.5 bg-slate-900" style={{ left: `${(t.target / scale) * 100}%` }} aria-hidden="true" />
                  </span>
                  <span className="text-right text-[12.5px]">
                    <span className={`font-bold tabular-nums ${over ? "text-orange-700" : "text-slate-900"}`}>{t.avg == null ? "–" : `${t.avg} d`}</span>
                    <span className="text-slate-600"> / {t.target} d</span>
                  </span>
                </div>
              );
            })}
          </div>
            </>
          )}
          {views.tat === "table" && (
            <div className="px-4 py-2">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <th scope="col" className="py-1.5 font-semibold">Stage</th>
                    <th scope="col" className="py-1.5 text-right font-semibold">Average</th>
                    <th scope="col" className="py-1.5 text-right font-semibold">Target</th>
                    <th scope="col" className="py-1.5 text-right font-semibold">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {s.stageTat.map((t) => {
                    const d = t.avg == null ? null : Math.round((t.avg - t.target) * 10) / 10;
                    return (
                      <tr key={t.stage} className="border-t border-slate-100">
                        <td className="py-1.5 text-slate-800">{t.label}</td>
                        <td className="py-1.5 text-right font-semibold tabular-nums text-slate-900">{t.avg == null ? "–" : `${t.avg} d`}</td>
                        <td className="py-1.5 text-right tabular-nums text-slate-700">{t.target} d</td>
                        <td className={`py-1.5 text-right font-semibold tabular-nums ${d > 0 ? "text-orange-700" : "text-teal-700"}`}>{d == null ? "–" : `${d > 0 ? "+" : ""}${d} d`}</td>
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