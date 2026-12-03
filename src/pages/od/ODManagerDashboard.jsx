// src/pages/od/ODManagerDashboard.jsx
// P02 · OD Claims Manager Dashboard (persona: Priya Raghavan · OD0150 · Chennai)
// Route: /od/dashboard → ODHome picks this page for role CLAIMS_MANAGER.
// Same design and rules as the Claims Handler dashboard. Two views, switched from the header:
//   Team today       – the team work to act on today          → components/ManagerTeamToday.jsx
//   Team performance – closed-claim SLA / TAT, ageing, reserve → components/ManagerPerformance.jsx
// Catalogue: 34, 36, 115, 116, 160, 163, 166, 168, 169, 180, 202. No counts on the tabs.
// Team performance: SLA % and TAT from closed claims only; the period switch sits next to the tabs.

import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ListTodo, BarChart3 } from "lucide-react";
import ODShell from "../../components/layout/ODShell";
import ManagerTeamToday from "../../components/ManagerTeamToday";
import ManagerPerformance from "../../components/ManagerPerformance";
import { PeriodSwitch } from "../../components/HandlerPerformance";

const VIEWS = [
  { key: "today", label: "Team today", Icon: ListTodo },
  { key: "performance", label: "Team performance", Icon: BarChart3 },
];

export default function ODManagerDashboard() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "performance" ? "performance" : "today";
  const setView = (v) => setParams(v === "performance" ? { view: v } : {}, { replace: true });
  const [toast, setToast] = useState("");
  const [period, setPeriod] = useState("30"); // closed claims in the last 30 / 90 days / this FY

  function notBuilt(what) {
    setToast(`${what} – this page comes in a later build step.`);
    window.clearTimeout(notBuilt.t);
    notBuilt.t = window.setTimeout(() => setToast(""), 2600);
  }

  const viewTabs = (
    <div className="flex min-w-0 items-center gap-3">
      <div role="tablist" aria-label="Dashboard view" className="inline-flex flex-none rounded-lg bg-slate-100 p-0.5 ring-1 ring-inset ring-slate-200">
        {VIEWS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={view === t.key}
            onClick={() => setView(t.key)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold transition sm:px-3 ${
              view === t.key ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <t.Icon className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{t.label}</span>
          </button>
        ))}
      </div>
      {view === "performance" && <PeriodSwitch value={period} onChange={setPeriod} />}
    </div>
  );

  return (
    <ODShell active="dashboard" title="Team Dashboard" headerSlot={viewTabs} onNavigateMissing={notBuilt}>
      {view === "today" ? <ManagerTeamToday /> : <ManagerPerformance period={period} />}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </ODShell>
  );
}