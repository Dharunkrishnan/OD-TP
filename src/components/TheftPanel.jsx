// src/components/TheftPanel.jsx
// Theft of the whole vehicle on Claim 360 – Claims Handler. Replaces the survey / assessment / repair
// steps for a theft claim: there is no garage, estimate or delivery order.
// FIR checks → investigation → police non-traceable report → approval (maker–checker) → transfer documents →
// payees (financier first) → discharge voucher → payment → closed; "Vehicle traced" at any time.
// Catalogue 104–106, 69, 111, 112, 98, 120–126, 130. Rules: data/theftSettlement.js

import { useState } from "react";
import { Check, Siren, Search, FileText, Gavel, FileCheck2, Landmark, FileSignature, Send, Lock, AlertTriangle, MapPinCheck } from "lucide-react";
import { Frame, Label, Err, inputCls } from "./TotalLossPanel";
import { INVESTIGATION_OUTCOMES } from "../data/theftSettlement";

const inr = (n) => (n == null ? "–" : "₹" + Number(n).toLocaleString("en-IN"));
const fmt = (iso) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "–");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const areaCls = "w-full resize-none rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20";

// date check shared by the dialogs: required, not in the future, not before `min`
function dateErr(v, min, minLabel) {
  if (!v) return "Enter the date.";
  if (v > todayIso()) return "Can't be in the future.";
  if (min && v < min) return `Can't be before ${minLabel} (${fmt(min)}).`;
  return null;
}

/* ---------------- Investigation report (preliminary / final) ---------------- */
export function InvestigationDialog({ c, t, kind, onCancel, onDone }) {
  const final = kind === "final";
  const [on, setOn] = useState("");
  const [outcome, setOutcome] = useState("");
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const min = final ? t.prelim?.on : t.facts.firDate;
  const errors = {};
  const de = dateErr(on, min, final ? "the preliminary report" : "the FIR");
  if (de) errors.on = de;
  if (final && !outcome) errors.outcome = "Select the investigator's finding.";
  if (text.trim().length < 10) errors.text = "Write the key findings (at least 10 characters).";
  const err = (k) => (tried || (k === "on" && on) ? errors[k] : null);
  return (
    <Frame
      id="inv-title"
      title={final ? "Record final investigation report" : "Record preliminary report"}
      sub={`${c.claimNo} · ${c.survey?.surveyor?.name || "Investigator"}`}
      onCancel={onCancel}
      submitLabel="Save report"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!Object.keys(errors).length) onDone({ on, outcome: final ? outcome : null, text: text.trim() });
      }}
    >
      {final && t.flags.some((f) => f.key === "early") && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">Theft within 30 days of the policy start – record "Genuine" only after SIU has cleared it.</p>
      )}
      <label className="block">
        <Label req>Report received on</Label>
        <input type="date" value={on} min={min || undefined} max={todayIso()} onChange={(e) => setOn(e.target.value)} className={inputCls} aria-invalid={!!err("on")} />
        <Err msg={err("on")} />
      </label>
      {final && (
        <label className="block">
          <Label req>Finding</Label>
          <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className={inputCls} aria-invalid={!!err("outcome")}>
            <option value="">Select</option>
            {INVESTIGATION_OUTCOMES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <Err msg={err("outcome")} />
        </label>
      )}
      <label className="block">
        <Label req>Key findings</Label>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} className={areaCls} aria-invalid={!!err("text")} placeholder={final ? "e.g. CCTV confirms theft at 02:10, keys verified with the dealer, no loan default" : "e.g. Spot visited, statement recorded, CCTV requested from the society"} />
        <Err msg={err("text")} />
      </label>
    </Frame>
  );
}

/* ---------------- Police non-traceable report ---------------- */
export function NtrDialog({ c, t, onCancel, onDone }) {
  const [on, setOn] = useState("");
  const [court, setCourt] = useState("");
  const [accepted, setAccepted] = useState("");
  const [tried, setTried] = useState(false);
  const errors = {};
  const d1 = dateErr(on, t.facts.firDate, "the FIR");
  if (d1) errors.on = d1;
  if (court.trim().length < 5) errors.court = "Enter the magistrate court.";
  const d2 = dateErr(accepted, on || t.facts.firDate, on ? "the report date" : "the FIR");
  if (d2) errors.accepted = d2;
  const err = (k) => (tried || ((k === "on" || k === "accepted") && (k === "on" ? on : accepted)) ? errors[k] : null);
  return (
    <Frame
      id="ntr-title"
      title="Record non-traceable report"
      sub={`${c.claimNo} · FIR ${t.facts.firNo} · ${t.facts.station}`}
      onCancel={onCancel}
      submitLabel="Save"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!Object.keys(errors).length) onDone({ on, court: court.trim(), accepted });
      }}
    >
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
        The police file an untraced final report and the magistrate accepts it. This usually takes 60–90 days from the FIR. The theft can't be settled without it.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <Label req>Police report dated</Label>
          <input type="date" value={on} min={t.facts.firDate} max={todayIso()} onChange={(e) => setOn(e.target.value)} className={inputCls} aria-invalid={!!err("on")} />
          <Err msg={err("on")} />
        </label>
        <label className="block">
          <Label req>Accepted by court on</Label>
          <input type="date" value={accepted} min={on || t.facts.firDate} max={todayIso()} onChange={(e) => setAccepted(e.target.value)} className={inputCls} aria-invalid={!!err("accepted")} />
          <Err msg={err("accepted")} />
        </label>
      </div>
      <label className="block">
        <Label req>Magistrate court</Label>
        <input value={court} onChange={(e) => setCourt(e.target.value.slice(0, 80))} className={inputCls} placeholder="e.g. XVII Metropolitan Magistrate, Saidapet" aria-invalid={!!err("court")} />
        <Err msg={err("court")} />
      </label>
    </Frame>
  );
}

/* ---------------- Send for approval (maker) ---------------- */
export function SendTheftDialog({ c, t, onCancel, onDone }) {
  const [loan, setLoan] = useState(t.financier?.outstanding != null ? String(t.financier.outstanding) : "");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const n = Number(String(loan).replace(/[^\d]/g, ""));
  const errors = {};
  if (t.financier && !loan) errors.loan = "Enter the loan outstanding from the financier's letter (0 if closed).";
  else if (t.financier && n > t.amount * 3) errors.loan = "Looks too high – check the financier's letter.";
  if (note.trim().length < 10) errors.note = t.request?.status === "RETURNED" ? "Write what you changed (at least 10 characters)." : "Write your recommendation (at least 10 characters).";
  const err = (k) => (tried ? errors[k] : null);
  return (
    <Frame
      id="send-title"
      title={t.request?.status === "RETURNED" ? "Resubmit theft settlement" : "Send theft settlement for approval"}
      sub={`${c.claimNo} · to Priya Raghavan, OD Claims Manager`}
      onCancel={onCancel}
      submitLabel={t.request?.status === "RETURNED" ? "Resubmit" : "Send for approval"}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!Object.keys(errors).length) onDone({ loan: t.financier ? n : null, note: note.trim() });
      }}
    >
      {t.request?.status === "RETURNED" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
          Returned by {t.request.by}: <b>{t.request.remarks}</b>
        </p>
      )}
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
        IDV {inr(t.idv)} − deductibles {inr(t.deductible)}{t.voluntary ? ` (incl. voluntary ${inr(t.voluntary)})` : ""} = <b className="text-slate-900">{inr(t.amount)}</b>. Above your ₹1 L authority, so the Claims Manager checks it
        {t.aboveManager ? " and, as it is above her ₹5 L authority, refers it to the Zonal Claims Head" : ""}.
      </p>
      {t.financier && (
        <label className="block">
          <Label req>Loan outstanding – {t.financier.name}</Label>
          <input inputMode="numeric" value={n || loan === "0" ? n.toLocaleString("en-IN") : ""} onChange={(e) => setLoan(e.target.value.replace(/[^\d]/g, "").slice(0, 8))} className={`${inputCls} tabular-nums`} aria-invalid={!!err("loan")} />
          <Err msg={err("loan")} />
          <span className="mt-1 block text-[12px] text-slate-500">Paid to the financier first; the balance goes to the insured.</span>
        </label>
      )}
      <label className="block">
        <Label req>{t.request?.status === "RETURNED" ? "What you changed" : "Recommendation"}</Label>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} className={areaCls} aria-invalid={!!err("note")} />
        <Err msg={err("note")} />
      </label>
    </Frame>
  );
}

/* ---------------- Vehicle traced ---------------- */
export function TracedDialog({ c, t, onCancel, onDone }) {
  const [on, setOn] = useState("");
  const [where, setWhere] = useState("");
  const [tried, setTried] = useState(false);
  const errors = {};
  const de = dateErr(on, c.loss.date, "the theft");
  if (de) errors.on = de;
  if (where.trim().length < 5) errors.where = "Enter where and by whom it was found.";
  const err = (k) => (tried || (k === "on" && on) ? errors[k] : null);
  return (
    <Frame
      id="traced-title"
      title="Vehicle traced"
      sub={`${c.claimNo} · ${c.regNo}`}
      onCancel={onCancel}
      submitLabel="Save"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!Object.keys(errors).length) onDone({ on, where: where.trim(), afterPayment: t.paid });
      }}
    >
      <p className={`rounded-lg px-3 py-2 text-[12px] ${t.paid ? "bg-slate-50 text-slate-600" : "bg-amber-50 text-amber-900"}`}>
        {t.paid
          ? "Already settled – the vehicle now belongs to the insurer (subrogation). It goes to the salvage team for auction; the sale is a recovery on this claim."
          : "Not settled yet – the vehicle is released to the insured through the police. The theft claim stops here; any damage is assessed as an own damage claim."}
      </p>
      <label className="block">
        <Label req>Traced on</Label>
        <input type="date" value={on} min={c.loss.date} max={todayIso()} onChange={(e) => setOn(e.target.value)} className={inputCls} aria-invalid={!!err("on")} />
        <Err msg={err("on")} />
      </label>
      <label className="block">
        <Label req>Where / by whom</Label>
        <input value={where} onChange={(e) => setWhere(e.target.value.slice(0, 120))} className={inputCls} placeholder="e.g. Recovered by Tambaram police, held at the station yard" aria-invalid={!!err("where")} />
        <Err msg={err("where")} />
      </label>
    </Frame>
  );
}

/* ---------------- panel ---------------- */
export default function TheftPanel({ c, t, canAct, closed, onReport, onNtr, onSend, onDoc, onPayee, onDischarge, onRequestPayment, onMarkPaid, onTraced }) {
  const f = t.facts;
  const rq = t.request;
  const siuHold = t.final?.outcome === "redflags";
  const steps = [
    {
      key: "fir",
      Icon: Siren,
      title: "Intimation & FIR",
      done: true,
      text: `FIR ${f.firNo} · ${f.station} · ${fmt(f.firDate)} (${f.firAfter ? `${f.firAfter} day after the theft` : "same day"}) · intimated to us after ${f.intimationDays} day(s) · keys ${f.keysGiven} of ${f.keysIssued} · parked: ${f.parked}`,
      flags: t.flags,
    },
    {
      key: "inv",
      Icon: Search,
      title: "Investigation",
      done: t.cleared,
      warn: siuHold,
      text: siuHold
        ? `Red flags – with SIU, can't be settled · ${t.final.text}`
        : t.final
          ? `Final report ${fmt(t.final.on)} – genuine theft · ${t.final.text}`
          : t.prelim
            ? `Preliminary report ${fmt(t.prelim.on)} · ${t.prelim.text} · final report awaited`
            : `${c.survey?.surveyor?.name || "Investigator"} appointed – preliminary report awaited`,
      action: siuHold ? null : !t.prelim ? ["Record preliminary report", () => onReport("prelim")] : !t.final ? ["Record final report", () => onReport("final")] : null,
    },
    {
      key: "ntr",
      Icon: FileText,
      title: "Police non-traceable report",
      done: !!t.ntr,
      text: t.ntr ? `Dated ${fmt(t.ntr.on)} · accepted ${fmt(t.ntr.accepted)} by ${t.ntr.court}` : "Untraced final report accepted by the magistrate – usually 60–90 days after the FIR",
      action: !t.ntr ? ["Record report", onNtr, siuHold] : null,
    },
    {
      key: "approval",
      Icon: Gavel,
      title: "Approval",
      done: t.approved,
      warn: rq?.status === "RETURNED",
      text: !rq
        ? `${inr(t.amount)} (IDV − deductibles) · needs the final report and the non-traceable report, then the Claims Manager checks it`
        : rq.status === "PENDING"
          ? `Sent ${fmt(rq.at)} – waiting for Priya Raghavan (maker–checker)${t.aboveManager ? "; above her ₹5 L authority she refers it to the Zonal Claims Head" : ""}`
          : rq.status === "APPROVED"
            ? `Approved by ${rq.by} · ${fmt(rq.decidedAt)} · ${inr(t.amount)}${rq.remarks ? ` · ${rq.remarks}` : ""}`
            : rq.status === "REFERRED"
              ? `Referred by ${rq.by} to R. Venkatesh, Zonal Claims Head · ${fmt(rq.decidedAt)}`
              : `Returned by ${rq.by}: ${rq.remarks}`,
      action: t.canSend ? [rq?.status === "RETURNED" ? "Resubmit" : "Send for approval", onSend] : null,
    },
    {
      key: "docs",
      Icon: FileCheck2,
      title: "Transfer documents",
      done: t.docsOk,
      text: t.docsOk ? `All ${t.docs.length} received` : `${t.docs.filter((x) => x.ok).length} of ${t.docs.length} received · payment is held until all are in`,
      docs: true,
    },
    {
      key: "payee",
      Icon: Landmark,
      title: "Payees & bank",
      done: !!t.payee,
      text: t.payee
        ? `${t.split.map((p) => `${p.to} ${inr(p.amount)}`).join(" · ")} · accounts verified ${fmt(t.payee.validatedOn)}`
        : t.financier
          ? `${t.financier.name} first (loan outstanding${t.financier.outstanding != null ? ` ${inr(t.financier.outstanding)}` : " – entered when sending for approval"}), balance to ${c.insured}`
          : `${inr(t.amount)} to ${c.insured}`,
      action: t.approved && !t.payee ? ["Verify accounts", onPayee] : null,
    },
    {
      key: "discharge",
      Icon: FileSignature,
      title: "Discharge voucher",
      done: !!t.discharge,
      text: t.discharge ? `${t.discharge.mode} · ${fmt(t.discharge.on)}` : `Insured accepts ${inr(t.amount)} in full and final settlement`,
      action: t.approved && !t.discharge ? ["Record voucher", onDischarge] : null,
    },
    {
      key: "payment",
      Icon: Send,
      title: "Payment",
      done: t.paid,
      text: !t.payment ? `${inr(t.amount)} by NEFT – after approval, all documents, payees and the discharge voucher` : t.paid ? `Paid · UTR ${t.payment.utr} · ${fmt(t.payment.paidOn)}` : `${inr(t.amount)} sent to Finance ${fmt(t.payment.requestedOn)} – awaiting UTR`,
      action: !t.payment && t.approved ? ["Raise payment request", onRequestPayment, !t.readyToPay] : t.payment && !t.paid ? ["Mark paid (Finance)", onMarkPaid] : null,
    },
    {
      key: "close",
      Icon: Lock,
      title: "Claim closed",
      done: closed,
      text: closed ? "Closed after full settlement – reserve ₹0 · policy ends · RC with the insurer" : "Closes automatically when the payment succeeds",
    },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);

  return (
    <section className="rounded-lg border border-slate-200 bg-white" aria-label="Theft claim">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <h3 className="flex items-center gap-2 text-[13.5px] font-semibold text-slate-900">
          <Siren className="h-4 w-4 text-teal-700" aria-hidden="true" /> Theft claim
          <span className="rounded bg-slate-100 px-1.5 text-[12px] font-semibold text-slate-600">
            {doneCount} of {steps.length} done
          </span>
        </h3>
        <span className="flex items-center gap-3 text-[12px] text-slate-600">
          <span>
            IDV − deductibles <b className="text-slate-900">{inr(t.amount)}</b>
          </span>
          {canAct && !t.traced && (
            <button type="button" onClick={onTraced} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[12px] font-semibold text-slate-700 hover:bg-slate-50">
              <MapPinCheck className="h-3.5 w-3.5" aria-hidden="true" /> Vehicle traced
            </button>
          )}
        </span>
      </div>
      {t.traced && (
        <p className="mx-3 mt-2 flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[12.5px] text-sky-900">
          <MapPinCheck className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          <span>
            Traced {fmt(t.traced.on)} – {t.traced.where}.{" "}
            {t.traced.afterPayment
              ? "The vehicle belongs to the insurer – hand it to the salvage team for auction; the sale is a recovery."
              : "Release it to the insured through the police and close the theft claim; register any damage as an own damage claim."}
          </span>
        </p>
      )}
      {t.rti && (
        <p className="mx-3 mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[12px] text-slate-600">
          Return to Invoice opted – the gap between invoice value (with road tax and registration) and IDV is paid separately on the invoice copy.
        </p>
      )}
      <ol className="mt-1 divide-y divide-slate-100">
        {steps.map((st, i) => {
          const isNext = next?.key === st.key;
          return (
            <li key={st.key} className={`flex items-start gap-3 px-3 py-2 ${isNext ? (st.warn ? "bg-amber-50/60" : "bg-teal-50/50") : ""}`}>
              <span
                className={`mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full text-[12px] font-bold ${st.done ? "bg-teal-600 text-white" : st.warn ? "bg-amber-500 text-white" : isNext ? "bg-[#0B1F3A] text-white" : "border border-slate-300 text-slate-500"}`}
              >
                {st.done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : st.warn ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                  <st.Icon className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" /> {st.title}
                </span>
                <span className="block text-[12px] text-slate-600">{st.text}</span>
                {st.flags?.length > 0 && (
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {st.flags.map((x) => (
                      <li key={x.key} className="inline-flex h-6 items-center gap-1 rounded-md bg-amber-50 px-2 text-[12px] font-medium text-amber-900 ring-1 ring-inset ring-amber-200">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {x.text}
                      </li>
                    ))}
                  </ul>
                )}
                {st.docs && !t.docsOk && (
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {t.docs.map((x) => (
                      <li key={x.name}>
                        {x.ok ? (
                          <span className="inline-flex h-7 items-center gap-1 rounded-md bg-teal-50 px-2 text-[12px] font-medium text-teal-800">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" /> {x.name}
                          </span>
                        ) : canAct ? (
                          <button type="button" onClick={() => onDoc(x.name)} className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-[12px] font-medium text-amber-900 hover:bg-amber-100" title="Mark as received today">
                            ○ {x.name} – mark received
                          </button>
                        ) : (
                          <span className="inline-flex h-7 items-center rounded-md border border-amber-300 bg-amber-50 px-2 text-[12px] font-medium text-amber-900">○ {x.name}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </span>
              {canAct && st.action && (
                <button
                  type="button"
                  onClick={st.action[1]}
                  disabled={!!st.action[2]}
                  title={st.action[2] ? "Complete the earlier steps first" : undefined}
                  className={`h-7 flex-none rounded-md px-2.5 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${isNext ? "bg-teal-700 text-white hover:bg-teal-800" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
                >
                  {st.action[0]}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}