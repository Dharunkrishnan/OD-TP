// src/components/WorkflowChecks.jsx
// Claim 360 – one slim line with a stage's checks (Verified / Completed / In progress / Pending / Issue).
// The stages themselves are already on the left rail, so this shows only the checks of one stage:
//   Claim details  → the claim's current stage (not shown for theft / total loss – their panel lists the steps)
//   Stage view     → the completed stage opened from the rail, under its "Stage n · …" header
// Done items stay quiet (tick + name); open items are bold with the reason in brackets. Rules: data/claimChecklist.js

import { Check, Clock3, CircleDot, AlertTriangle, Minus } from "lucide-react";

const TONE = {
  Verified: { Icon: Check, cls: "text-teal-700" },
  Completed: { Icon: Check, cls: "text-teal-700" },
  "In progress": { Icon: CircleDot, cls: "text-amber-700" },
  Pending: { Icon: Clock3, cls: "text-slate-500" },
  Issue: { Icon: AlertTriangle, cls: "text-red-700" },
  "Not needed": { Icon: Minus, cls: "text-slate-500" },
};
const DONE = ["Verified", "Completed", "Not needed"];
// "From the police" → "from the police" inside brackets; acronyms and amounts stay as they are
const lc = (t) => (t && /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/**
 * @param label   stage name, e.g. "Assessment"
 * @param checks  { rows: [{ label, status, note }], done, total }
 * @param bare    true inside another card (stage view) – no own border
 */
export default function WorkflowChecks({ label, checks, bare }) {
  const rows = checks?.rows || [];
  if (!rows.length) return null;
  return (
    <section
      aria-label={`${label} checks`}
      className={`flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12.5px] ${bare ? "border-b border-slate-100 px-3 py-2" : "rounded-lg border border-slate-200 bg-white px-3 py-2"}`}
    >
      <span className="font-semibold text-[#0B1F3A]">
        {label} checks{" "}
        <span className="font-normal tabular-nums text-slate-500">
          · {checks.done} of {checks.total} done
        </span>
      </span>
      {rows.map((r) => {
        const { Icon, cls } = TONE[r.status] || TONE.Pending;
        const done = DONE.includes(r.status);
        return (
          <span key={r.label} className="inline-flex items-center gap-1.5" title={`${r.status}${r.note ? ` · ${r.note}` : ""}`}>
            <Icon className={`h-3.5 w-3.5 flex-none ${cls}`} aria-hidden="true" />
            <span className={done ? "text-slate-700" : "font-semibold text-slate-900"}>{r.label}</span>
            {done ? (
              <span className="sr-only"> – {r.status}</span>
            ) : (
              <span className={cls}>
                ({r.status === "In progress" || r.status === "Pending" ? lc(r.note) || r.status.toLowerCase() : r.note ? `${r.status.toLowerCase()} – ${lc(r.note)}` : r.status.toLowerCase()})
              </span>
            )}
          </span>
        );
      })}
    </section>
  );
}