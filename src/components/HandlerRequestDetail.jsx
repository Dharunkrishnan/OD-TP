// src/components/HandlerRequestDetail.jsx
// Claims Manager – one request from a Claims Handler (Approvals → "From handlers"):
// repudiation (131), reopen (134), reserve increase above ₹1 L (19) or theft settlement (98 / 111 – the checker
// confirms the maker's working point by point; above ₹5 L she refers it to the Zonal Claims Head).
// Approve or Reject; rejecting needs remarks.
// Same layout as an approval: header · figures strip · two columns · decision bar.

import { useState } from "react";
import { ArrowLeft, Eye, CheckCircle2, XCircle, MessageSquareText } from "lucide-react";
import { REQUEST_KIND } from "../data/handlerRequests";

const inr = (n) => (n == null ? "–" : "₹" + Number(n).toLocaleString("en-IN"));
const fmt = (iso) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "–");

const WHAT_HAPPENS = {
  REPUDIATION: ["Claim is repudiated and closed; reserve released. The handler issues the repudiation letter quoting the policy clause.", "Claim goes back to the handler to continue processing."],
  REOPEN: ["Claim is reopened in the handler's queue and the reserve is re-created.", "Claim stays closed as it was."],
  RESERVE: ["New reserve applies from today and is recorded in the reserve history.", "Reserve stays at the current amount."],
  THEFT: ["The handler collects the transfer documents, sets the payees (financier first) and pays.", "Back with the handler with your remarks – they correct it and resubmit."],
};
const THEFT_REFER = ["Above your ₹5 L authority – it goes to R. Venkatesh (Zonal Claims Head) with your recommendation.", "Back with the handler with your remarks – they correct it and resubmit."];

// what the checker confirms before approving a theft settlement
function theftChecks(t) {
  return [
    { key: "fir", label: `FIR ${t.facts.firNo} lodged ${t.facts.firAfter ? `${t.facts.firAfter} day after` : "the same day as"} the theft`, sub: t.facts.station },
    { key: "inv", label: "Final investigation report – genuine theft", sub: t.final?.text || "–" },
    { key: "ntr", label: "Police non-traceable report accepted by the court", sub: t.ntr ? `${t.ntr.court} · ${fmt(t.ntr.accepted)}` : "–" },
    { key: "amt", label: `IDV ${inr(t.idv)} less deductibles ${inr(t.deductible)} = ${inr(t.amount)}`, sub: t.voluntary ? `Compulsory + voluntary ${inr(t.voluntary)} · no depreciation on a theft` : "Compulsory deductible · no depreciation on a theft" },
    ...(t.financier ? [{ key: "fin", label: `${t.financier.name} paid first – ${inr(t.financier.outstanding)} outstanding`, sub: "From the financier's letter" }] : []),
  ];
}

export function RequestListItem({ r, on, onClick }) {
  const k = REQUEST_KIND[r.kind];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={on ? "true" : undefined}
      className={`block w-full border-l-[3px] px-3 py-1.5 text-left ${on ? "border-teal-600 bg-teal-50/60" : "border-transparent hover:bg-slate-50"}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="tabular-nums text-[12px] font-semibold text-teal-800">{r.claimNo}</span>
        <span className="text-[12.5px] font-semibold tabular-nums text-slate-900">{r.kind === "RESERVE" ? inr(r.to) : inr(r.reserve)}</span>
      </span>
      <span className="flex items-center justify-between gap-2 text-[12px]">
        <span className="min-w-0 truncate text-slate-600">
          {r.insured} · {r.handler.split(" ")[0]}
        </span>
        <span className="flex-none font-semibold text-slate-700">{k.label}</span>
      </span>
    </button>
  );
}

function Section({ title, right, children }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex h-8 items-center justify-between gap-2 border-b border-slate-100 px-3">
        <h3 className="text-[12.5px] font-semibold text-[#0B1F3A]">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function HandlerRequestDetail({ r, onBack, onDecide, onOpenClaim }) {
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  const k = REQUEST_KIND[r.kind];
  const rejectBad = remarks.trim().length < 10;
  const reserveUp = r.kind === "RESERVE";
  const t = r.theft;
  const checks = t ? theftChecks(t) : [];
  const [ticked, setTicked] = useState({});
  const [triedApprove, setTriedApprove] = useState(false);
  const allTicked = checks.every((x) => ticked[x.key]);
  const refer = t && t.aboveManager;
  const what = refer ? THEFT_REFER : WHAT_HAPPENS[r.kind];

  // one strip of figures, same as the approval figures
  const figs = t
    ? [
        { label: "Settlement", value: inr(t.amount), sub: "IDV − deductibles", tone: "text-[#0B1F3A]" },
        { label: "IDV", value: inr(t.idv), sub: `Policy ${r.policyNo}` },
        { label: "To financier", value: t.financier ? inr(t.split[0].amount) : "–", sub: t.financier ? t.financier.name : "No loan on the vehicle" },
        { label: "To insured", value: inr(t.split[t.split.length - 1].amount), sub: r.insured },
      ]
    : [
    reserveUp
      ? { label: "Requested reserve", value: inr(r.to), sub: `+${inr(r.to - r.reserve)} on current`, tone: "text-[#0B1F3A]" }
      : { label: "Current reserve", value: inr(r.reserve), sub: r.kind === "REPUDIATION" ? "Released if approved" : "Re-created if approved", tone: "text-[#0B1F3A]" },
    reserveUp ? { label: "Current reserve", value: inr(r.reserve), sub: "Before the request" } : { label: r.kind === "REOPEN" ? "Closed as" : "Loss type", value: r.kind === "REOPEN" ? r.closedAs : r.lossType, sub: r.kind === "REOPEN" ? r.lossType : "" },
    { label: "Garage estimate", value: inr(r.estimate), sub: "From the repairer" },
    { label: "Assessed loss", value: r.assessed == null ? "Not assessed" : inr(r.assessed), sub: r.assessed == null ? "Survey not done yet" : "Surveyor's assessment" },
  ];

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col rounded-lg border border-slate-200 bg-slate-50">
      {/* Header */}
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {onBack && (
            <>
              <button type="button" onClick={onBack} className="-ml-1 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900" title="Back to Approvals">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Approvals
              </button>
              <span className="h-4 w-px bg-slate-200" aria-hidden="true" />
            </>
          )}
          <h2 className="tabular-nums text-[14px] font-semibold text-[#0B1F3A]">{r.claimNo}</h2>
          <span className={`inline-flex items-center rounded px-1.5 py-px text-[11px] font-semibold ring-1 ring-inset ${k.tone}`}>{k.label} request</span>
          <button type="button" onClick={onOpenClaim} className="ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-teal-800 hover:bg-teal-50" title="Open the full claim (Claim 360)">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Open claim
          </button>
        </div>
        <p className="truncate text-[12px] text-slate-600">
          {r.insured} · {r.vehicle} · <span className="tabular-nums">{r.regNo}</span> · {r.handler} · sent {fmt(r.raisedOn)}
        </p>
      </div>

      {/* Figures */}
      <dl className="grid grid-cols-2 divide-slate-200 border-b border-slate-200 bg-white sm:grid-cols-4 sm:divide-x">
        {figs.map((f) => (
          <div key={f.label} className="min-w-0 px-4 py-1.5">
            <dt className="truncate text-[11.5px] font-medium text-slate-500">{f.label}</dt>
            <dd className={`truncate text-[15px] font-semibold leading-tight tabular-nums ${f.tone || "text-slate-900"}`}>{f.value}</dd>
            <dd className="truncate text-[11.5px] text-slate-500">{f.sub || " "}</dd>
          </div>
        ))}
      </dl>

      {/* Body */}
      <div className="grid min-h-0 flex-1 gap-2 overflow-y-auto p-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-2">
          <Section title="Handler's reason">
            <div className="px-3 py-2">
              <p className="text-[13px] font-semibold text-slate-900">{r.reason}</p>
              {r.remarks && <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-700">{r.remarks}</p>}
            </div>
          </Section>
          {t && (
            <Section title="Checker confirms" right={<span className="text-[12px] text-slate-500">Maker {r.handler} · required to approve</span>}>
              <div className="space-y-1 px-3 py-2">
                {checks.map((k) => (
                  <label key={k.key} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-[12.5px] text-slate-800">
                    <input type="checkbox" checked={!!ticked[k.key]} onChange={(e) => setTicked({ ...ticked, [k.key]: e.target.checked })} className="mt-0.5 h-4 w-4 accent-emerald-700" />
                    <span>
                      {k.label}
                      <span className="block text-[12px] text-slate-500">{k.sub}</span>
                    </span>
                  </label>
                ))}
                {triedApprove && !allTicked && <span className="block text-[12px] text-red-700">Confirm each point of the maker's working, or reject with remarks.</span>}
                {t.flags.length > 0 && <p className="pt-1 text-[12px] text-amber-800">Flags raised at intimation: {t.flags.map((x) => x.text).join(" · ")}</p>}
              </div>
            </Section>
          )}
          <Section title="Remarks to the handler" right={<span className="text-[12px] text-slate-500">Required to reject</span>}>
            <div className="px-3 py-2">
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                aria-label="Remarks to the handler"
                aria-invalid={tried && rejectBad}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
              />
              {tried && rejectBad && <span className="mt-1 block text-[12px] text-red-700">Tell the handler why (at least 10 characters).</span>}
            </div>
          </Section>
        </div>

        <Section title="What happens next">
          <ul className="py-1">
            <li className="flex items-start gap-2 px-3 py-1">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-none text-emerald-600" aria-hidden="true" />
              <span className="text-[12px] leading-snug text-slate-700">
                <b className="font-semibold">{refer ? "Refer:" : "Approve:"}</b> {what[0]}
              </span>
            </li>
            <li className="flex items-start gap-2 px-3 py-1">
              <XCircle className="mt-0.5 h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
              <span className="text-[12px] leading-snug text-slate-700">
                <b className="font-semibold">Reject:</b> {what[1]}
              </span>
            </li>
            <li className="flex items-start gap-2 px-3 py-1">
              <MessageSquareText className="mt-0.5 h-3.5 w-3.5 flex-none text-slate-500" aria-hidden="true" />
              <span className="text-[12px] leading-snug text-slate-700">{r.handler.split(" ")[0]} sees your decision and remarks on the claim.</span>
            </li>
          </ul>
        </Section>
      </div>

      {/* Decision bar – same as an approval */}
      <div className="flex flex-wrap items-center gap-2 rounded-b-lg border-t border-slate-200 bg-white px-3 py-2">
        <p className="min-w-0 flex-1 truncate text-[12px] text-slate-500">Every decision is saved in the claim&apos;s audit trail.</p>
        <button
          type="button"
          onClick={() => {
            setTried(true);
            if (!rejectBad) onDecide(false, remarks.trim());
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-[12.5px] font-semibold text-red-700 hover:bg-red-50"
        >
          <XCircle className="h-4 w-4" aria-hidden="true" /> Reject
        </button>
        <button
          type="button"
          onClick={() => {
            setTriedApprove(true);
            if (allTicked) onDecide(true, remarks.trim());
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-[12.5px] font-semibold text-white hover:bg-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {refer ? "Refer to Zonal Head" : `Approve ${k.label.toLowerCase()}`}
        </button>
      </div>
    </section>
  );
}