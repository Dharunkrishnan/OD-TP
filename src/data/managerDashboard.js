// src/data/managerDashboard.js
// Every figure on the Claims Manager dashboard (Priya Raghavan · OD0150), worked out from the live team data,
// so the dashboard, Team Work Queue, Approvals and Escalations always agree.
//
// Same rules as the Claims Handler dashboard:
//   - Team today shows only the work the manager acts on today.
//   - SLA met %, TAT and IRDAI timelines come from CLOSED claims only. Open claims give the count,
//     the ageing and the outstanding reserve – their clock is still running.
//   - Karthik's figures are his real queue (same numbers as his own dashboard); the other five
//     handlers are demo figures from odTeamMock.js.
//
// Catalogue: 34 team view · 36 allocation / reallocation · 115/116 approvals · 160 dashboard · 163 bulk actions
//            166 TAT and breach · 168/169 IRDAI timelines · 180 role dashboard · 202 handler performance

import { liveClaims, liveTeam, liveApprovals, liveEscalations, dueInfo, startOfToday, RESPONSE_RULES } from "./odManagerData";
import { TEAM, WATCHLIST, MANAGER_AUTHORITY, APPROVAL_SLA_HOURS, HANDLER_CAPACITY } from "./odTeamMock";
import { listHandlerRequests, REQUEST_KIND } from "./handlerRequests";
import { performanceSummary, PERF_AGE_BANDS, IRDAI_RULES, TAT_PIPE, IRDAI_STAGES } from "./handlerDashboard";

export { HANDLER_CAPACITY };
export const firstName = (name = "") => name.split(" ")[0];
export const approvalSlug = (no) => no.replaceAll("/", "-");
const lakh = (n) => (n >= 100000 ? `₹${(n / 100000).toFixed(2)} L` : "₹" + Number(n || 0).toLocaleString("en-IN"));

/* ================================================================== */
/* Team today                                                          */
/* ================================================================== */
// urgency: overdue → breaches within 24 h → due today; claims of a handler on leave first inside each group
const urgency = (c) => (c.sla.status === "breach" ? 0 : c.sla.status === "risk" ? 1 : c.dueToday ? 2 : 3);

export function teamToday() {
  const claims = liveClaims();
  const team = liveTeam(claims);
  const byId = Object.fromEntries(team.map((h) => [h.userId, h]));
  const approvals = liveApprovals();
  const requests = listHandlerRequests();
  const onLeave = team.filter((h) => h.status === "leave");
  const leaveIds = new Set(onLeave.map((h) => h.userId));

  const overdue = claims.filter((c) => c.sla.status === "breach").length;
  const dueToday = claims.filter((c) => c.sla.status === "risk").length;
  // claims held by a handler on leave that cannot wait for their return
  const toReallocate = claims.filter((c) => leaveIds.has(c.effHandler) && (c.sla.status !== "ok" || c.dueToday));
  // only claims within her ₹5 L authority are hers to decide; the rest she can only refer to the Zonal Head
  const mine = approvals.filter((a) => a.amount <= MANAGER_AUTHORITY);
  const referUp = approvals.length - mine.length;
  const overSla = mine.filter((a) => a.waitingHours > APPROVAL_SLA_HOURS);

  const act = claims
    .filter((c) => urgency(c) < 3)
    .sort((a, b) => urgency(a) - urgency(b) || leaveIds.has(b.effHandler) - leaveIds.has(a.effHandler) || b.ageDays - a.ageDays)
    .map((c) => ({ ...c, handler: byId[c.effHandler], onLeave: leaveIds.has(c.effHandler), action: c.nextAction || `Chase ${c.pendingWith.toLowerCase()}` }));

  const workload = team.map((h) => ({
    key: h.userId,
    label: firstName(h.name),
    count: h.open,
    red: h.breached,
    color: h.status === "leave" ? "#94A3B8" : h.open > HANDLER_CAPACITY ? "#D97706" : "#0F766E",
    leave: h.status === "leave",
    over: h.status !== "leave" && h.open > HANDLER_CAPACITY,
  }));

  return {
    open: claims.length,
    overdue,
    overdueTop: team.filter((h) => h.breached).sort((a, b) => b.breached - a.breached).slice(0, 2),
    dueToday,
    approvals: mine.length + requests.length,
    approvalsOverSla: overSla.length,
    approvalsReferUp: referUp,
    toReallocate: toReallocate.length,
    onLeave,
    act,
    workload,
    alerts: alertsFor({ claims, byId, approvals: overSla, requests }),
  };
}

// one alert of each kind – the pages behind them hold the rest (same rule as the handler's My Day)
function alertsFor({ claims, byId, approvals, requests }) {
  const today = startOfToday();
  const list = [];
  // Claim 360 has full details for claims in the demo data; any other claim opens in the Team Work Queue
  const where = (no) => {
    const c = claims.find((x) => x.claimNo === no);
    return c && !c.real ? { to: `/od/team-queue?handler=${c.effHandler}` } : { claimNo: no };
  };
  const a = approvals[0];
  if (a)
    list.push({ key: "appr", mark: "₹", tone: "bg-red-100 text-red-700", title: `Approval over SLA – ${lakh(a.amount)}`, text: `${a.claimNo.slice(-6)} · ${firstName(a.handler)} · waiting ${Math.floor(a.waitingHours / 24)} d`, cta: "Decide", to: `/od/approvals?claim=${approvalSlug(a.claimNo)}&mode=decide` });
  const r = requests[0];
  if (r)
    list.push({ key: "req", mark: "?", tone: "bg-teal-100 text-teal-800", title: `${REQUEST_KIND[r.kind].label} request`, text: `${r.claimNo.slice(-6)} · ${firstName(r.handler)} · ${r.reason}`, cta: "Review", to: `/od/approvals?tab=requests&req=${r.id}` });
  const esc = liveEscalations()
    .filter((e) => e.status !== "CLOSED")
    .map((e) => ({ ...e, left: dueInfo(e, today).left }))
    .sort((x, y) => x.left - y.left)[0];
  if (esc)
    list.push({ key: "esc", mark: "E", tone: "bg-rose-100 text-rose-800", title: `${RESPONSE_RULES[esc.source].label} ${esc.left < 0 ? `overdue ${-esc.left} d` : `due in ${esc.left} d`}`, text: `${esc.claimNo.slice(-6)} · ${firstName(esc.handler)}`, cta: "Respond", to: `/od/escalations?esc=${esc.id}` });
  const big = WATCHLIST.find((w) => w.kind === "value" && w.reserve > MANAGER_AUTHORITY);
  if (big)
    list.push({ key: "big", mark: "↑", tone: "bg-amber-100 text-amber-800", title: `Above my authority – ${lakh(big.reserve)}`, text: `${big.claimNo.slice(-6)} · ${firstName(big.handler)} · refer to Zonal Claims Head`, cta: "Open", ...where(big.claimNo) });
  const fraud = WATCHLIST.find((w) => w.kind === "fraud");
  if (fraud) list.push({ key: "fraud", mark: "!", tone: "bg-red-100 text-red-700", title: "Fraud red flag", text: `${fraud.claimNo.slice(-6)} · ${fraud.reason}`, cta: "Open", ...where(fraud.claimNo) });
  const used = new Set(list.map((x) => x.text.slice(0, 6)));
  const irdai = claims.find((c) => c.sla.status === "risk" && !used.has(c.claimNo.slice(-6)) && (IRDAI_STAGES.report.includes(c.stage) || IRDAI_STAGES.decision.includes(c.stage)));
  if (irdai) {
    const report = IRDAI_STAGES.report.includes(irdai.stage);
    list.push({ key: "irdai", mark: "I", tone: "bg-amber-100 text-amber-800", title: `IRDAI – ${report ? "survey report" : "claim decision"} due`, text: `${irdai.claimNo.slice(-6)} · ${firstName(byId[irdai.effHandler]?.name)} · ${irdai.sla.label}`, cta: "Open", ...where(irdai.claimNo) });
  }
  return list;
}

/* ================================================================== */
/* Team performance – closed claims in the period                      */
/* ================================================================== */
// Demo figures for the five other handlers. closed30 / slaMet / avgTat are in odTeamMock.js;
// longer periods scale the closures and drift SLA towards the year's level.
// Real system: the same calculation as performanceSummary() run over each handler's closed claims.
const PERIOD_SCALE = { 30: { closed: 1, sla: 0, tat: 0 }, 90: { closed: 2.9, sla: 2, tat: -0.4 }, fy: { closed: 7.8, sla: 3, tat: -0.8 } };
const OTHER_STAGE_AVG = [1.1, 2.6, 4.4, 7.9, 2.3, 2.9, 1.9]; // average days per TAT_PIPE stage, other handlers
const OTHER_IRDAI = { alloc: 1, report: 0.95, decision: 0.86 }; // share of closed claims within the IRDAI limit
const OTHER_PAID = 0.76;

export function teamPerformance(period = "30") {
  const claims = liveClaims();
  const k = PERIOD_SCALE[period];
  const mine = performanceSummary(period); // Karthik – his real closed claims
  const handlers = TEAM.map((h) => {
    if (h.userId === "OD0123") {
      const paid = mine.closedByType.find((x) => x.type === "Paid")?.count || 0;
      return { key: h.userId, name: firstName(h.name), closed: mine.closed, paid, timed: mine.timed, met: mine.slaMet, avgTat: mine.avgTat, irdai: mine.irdai, stageTat: mine.stageTat };
    }
    const closed = Math.round(h.closed30 * k.closed);
    const pct = Math.min(100, h.slaMet + k.sla);
    const met = Math.round((closed * pct) / 100);
    return {
      key: h.userId,
      name: firstName(h.name),
      closed,
      paid: Math.round(closed * OTHER_PAID),
      timed: closed,
      met,
      avgTat: Math.round((h.avgTat + k.tat) * 10) / 10,
      irdai: IRDAI_RULES.map((m) => ({ key: m.key, total: closed, met: Math.round(closed * OTHER_IRDAI[m.key]) })),
      stageTat: TAT_PIPE.map((t, i) => ({ stage: t.stage, avg: Math.round((OTHER_STAGE_AVG[i] + k.tat / 7) * 10) / 10, samples: closed })),
    };
  });
  const sum = (f) => handlers.reduce((t, h) => t + f(h), 0);
  const timed = sum((h) => h.timed);
  const met = sum((h) => h.met);
  const closed = sum((h) => h.closed);
  const weighted = (f, w) => {
    const tw = sum((h) => (f(h) == null ? 0 : w(h)));
    return tw ? Math.round((sum((h) => (f(h) == null ? 0 : f(h) * w(h))) / tw) * 10) / 10 : null;
  };
  return {
    open: claims.length,
    outstanding: claims.reduce((t, c) => t + (c.reserve || 0), 0),
    ageing: PERF_AGE_BANDS.map((b) => ({ ...b, count: claims.filter((c) => c.ageDays >= b.min && c.ageDays <= b.max).length })),
    over30By: (() => {
      const old = claims.filter((c) => c.ageDays > 30);
      const top = TEAM.map((h) => ({ name: firstName(h.name), n: old.filter((c) => c.effHandler === h.userId).length })).sort((a, b) => b.n - a.n)[0];
      return top && top.n ? top : null;
    })(),
    closed,
    paid: sum((h) => h.paid),
    timed,
    slaMet: met,
    slaPct: timed ? Math.round((met / timed) * 100) : null,
    avgTat: weighted((h) => h.avgTat, (h) => h.timed),
    byHandler: handlers.map((h) => ({ key: h.key, name: h.name, met: h.met, timed: h.timed, pct: h.timed ? Math.round((h.met / h.timed) * 100) : null, avgTat: h.avgTat })),
    irdai: IRDAI_RULES.map((m) => {
      const total = sum((h) => h.irdai.find((x) => x.key === m.key)?.total || 0);
      const ok = sum((h) => h.irdai.find((x) => x.key === m.key)?.met || 0);
      return { ...m, total, met: ok, pct: total ? Math.round((ok / total) * 100) : null };
    }),
    stageTat: TAT_PIPE.map((t) => ({
      ...t,
      avg: weighted((h) => h.stageTat.find((x) => x.stage === t.stage)?.avg ?? null, (h) => h.stageTat.find((x) => x.stage === t.stage)?.samples || 0),
    })),
  };
}