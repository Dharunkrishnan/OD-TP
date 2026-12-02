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

const PANEL = "min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white";
const lakh = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(2)} L` : "₹" + Number(n || 0).toLocaleString("en-IN"));
const AGE_TONE = { ok: "bg-teal-700", warn: "bg-amber-600", bad: "bg-red-700" };
const AGE_LINK = { "0-7": "0-7", "8-15": "8-15", "16-30": "16-30" };

function Panel({ id, title, sub, right, children, className = "" }) {
  return (
    <section aria-labelledby={id} className={`${PANEL} ${className}`}>
      <header className="flex min-h-[46px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-200 px-4 py-2">
        <span>
          <h2 id={id} className="text-[15px] font-semibold text-[#0B1F3A]">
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
      <span className="block text-[12.5px] font-semibold text-slate-700">{label}</span>
      <span className={`block text-[28px] font-bold leading-tight tabular-nums ${valueCls}`}>{value}</span>
      <span className="block text-[12px] text-slate-600">{sub}</span>
    </>
  );
  const cls = "min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-left";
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
  const s = performanceSummary(period);
  const periodLabel = PERF_PERIODS.find((p) => p.key === period).label;
  const maxAge = Math.max(1, ...s.ageing.map((b) => b.count));
  const over30 = s.ageing.find((b) => b.key === "30+").count;
  const scale = Math.max(8, ...s.stageTat.map((t) => Math.max(t.target, t.avg || 0))) * 1.15;
  const asOn = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h1 className="text-[22px] font-bold leading-tight text-[#0B1F3A]">Performance</h1>
          <p className="text-[13px] text-slate-600">My claims · as on {asOn}</p>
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
      <section aria-label="Key figures" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Figure label="Open claims" value={s.open} sub="Still in progress – SLA and TAT counted at closure" onClick={() => navigate("/od/worklist")} />
        <Figure
          label={`Closed · ${periodLabel.toLowerCase()}`}
          value={s.closed}
          sub={s.closedByType.length ? s.closedByType.map((x) => `${x.count} ${x.type.replace(/^(Paid|Withdrawn|Repudiated|Closed)/, (w) => w.toLowerCase())}`).join(" · ") : "No claims closed in this period"}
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

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {/* ---------------- Ageing of open claims ---------------- */}
        <Panel id="ageing" title="Ageing of open claims" right={<span className="text-[12px] text-slate-600">Days since registration</span>}>
          <div className="flex flex-col gap-2.5 px-4 py-3">
            {s.ageing.map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => navigate(queueLink({}, AGE_LINK[b.key] ? { age: AGE_LINK[b.key] } : {}))}
                aria-label={`${b.label}: ${b.count} claims`}
                className="grid grid-cols-[96px_minmax(0,1fr)_36px] items-center gap-3 rounded-md text-left hover:bg-slate-50"
              >
                <span className="text-[13px] text-slate-700">{b.label}</span>
                <span className="h-[22px] overflow-hidden rounded-md bg-slate-100">
                  <span className={`block h-full rounded-md ${AGE_TONE[b.tone]}`} style={{ width: `${(b.count / maxAge) * 100}%` }} />
                </span>
                <span className="text-right text-[13.5px] font-bold tabular-nums text-slate-900">{b.count}</span>
              </button>
            ))}
            <p className="text-[12px] text-slate-600">{over30 ? `${over30} claims are over 30 days old – review each one or escalate.` : "No claim is over 30 days old."}</p>
          </div>
        </Panel>

        {/* ---------------- IRDAI timelines met ---------------- */}
        <Panel id="irdai" title="IRDAI timelines met" right={<span className="text-[12px] text-slate-600">Claims closed · {periodLabel.toLowerCase()}</span>}>
          <div className="px-4 py-1.5">
            {s.irdai.map((m) => {
              const good = m.pct != null && m.pct >= 95;
              return (
                <div key={m.key} className="grid grid-cols-[minmax(0,1fr)_120px_52px] items-center gap-3 border-b border-slate-100 py-2.5">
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
      </div>

      {/* ---------------- Stage-wise TAT ---------------- */}
      <Panel
        id="stagetat"
        title="Stage-wise TAT"
        sub={`Average days per stage on the ${s.timed} claims closed · ${periodLabel.toLowerCase()}`}
        right={
          <span className="flex flex-wrap gap-4 text-[12px] text-slate-600">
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
        }
      >
        <div className="grid grid-cols-1 gap-x-8 gap-y-1 px-4 py-2.5 lg:grid-cols-2">
          {s.stageTat.map((t) => {
            const over = t.avg != null && t.avg > t.target;
            return (
              <div key={t.stage} className="grid grid-cols-[200px_minmax(0,1fr)_96px] items-center gap-3 py-1.5">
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
      </Panel>
    </div>
  );
}