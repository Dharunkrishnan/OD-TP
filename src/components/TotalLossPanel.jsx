// src/components/TotalLossPanel.jsx
// Total loss (CTL) on Claim 360 – Claims Handler (maker). Replaces the repair settlement steps for a
// total-loss claim: there is no repair, invoice, re-inspection or delivery order.
//   Before the decision : the total loss working the handler sent, and who checks it (maker–checker, 98)
//   Returned            : the checker's reason → handler corrects and resubmits
//   Approved            : documents → salvage → payees (financier first) → discharge voucher → payment → closed
//                         (catalogue 95, 97, 100, 101, 120–126, 130). Rules: data/ctlSettlement.js

import { useEffect, useRef, useState } from "react";
import { X, Check, ShieldCheck, FileCheck2, Landmark, Send, Lock, CarFront, Gavel, Undo2, Hourglass, AlertTriangle, FileSignature } from "lucide-react";
import { DISCHARGE_MODES } from "../data/ctlSettlement";

const inr = (n) => (n == null ? "–" : "₹" + Number(n).toLocaleString("en-IN"));
const fmt = (iso) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "–");
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const inputCls = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20";

/* ---------------- dialog frame (same chrome as the settlement dialogs) ---------------- */
export function Frame({ id, title, sub, onCancel, onSubmit, submitLabel, children }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector("input, select, textarea")?.focus();
    const esc = (e) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form ref={ref} onSubmit={onSubmit} role="dialog" aria-modal="true" aria-labelledby={id} className="flex max-h-[calc(100vh-32px)] w-full max-w-[480px] flex-col overflow-hidden rounded-xl bg-white shadow-[0_24px_60px_rgba(11,31,58,0.3)]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <h2 id={id} className="text-[15px] font-semibold text-[#0B1F3A]">
              {title}
            </h2>
            {sub && <p className="truncate text-[12px] text-slate-500">{sub}</p>}
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-md text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto px-4 py-3">{children}</div>
        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2.5">
          <button type="button" onClick={onCancel} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" className="h-9 rounded-lg bg-teal-700 px-3 text-[13px] font-semibold text-white hover:bg-teal-800">
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
export const Label = ({ children, req }) => (
  <span className="mb-1 block text-[12px] font-medium text-slate-700">
    {children} {req && <span className="text-red-600">*</span>}
  </span>
);
export const Err = ({ msg }) => (msg ? <span className="mt-1 block text-[12px] text-red-700">{msg}</span> : null);

/* ---------------- Salvage sale (insurer takes the wreck) ---------------- */
export function SalvageDialog({ c, t, onCancel, onDone }) {
  const top = t.quotes[0];
  const [buyer, setBuyer] = useState(top?.bidder || "");
  const [amount, setAmount] = useState(String(top?.amount || ""));
  const [on, setOn] = useState("");
  const [why, setWhy] = useState("");
  const [tried, setTried] = useState(false);
  const today = todayIso();
  const min = t.approvedOn || c.loss?.date;
  const n = Number(String(amount).replace(/[^\d]/g, ""));
  const bid = t.quotes.find((q) => q.bidder === buyer);
  const notTop = bid && top && bid.bidder !== top.bidder;
  const errors = {};
  if (!buyer) errors.buyer = "Select the buyer.";
  if (!n) errors.amount = "Enter the sale amount received.";
  else if (bid && n < bid.amount) errors.amount = `Less than this buyer's bid of ${inr(bid.amount)} – the buyer pays the bid in full before lifting.`;
  if (!on) errors.on = "Enter the date the wreck was lifted.";
  else if (on > today) errors.on = "Can't be in the future.";
  else if (min && on < min) errors.on = `Can't be before the approval (${fmt(min)}).`;
  if (notTop && why.trim().length < 10) errors.why = "Not the highest bid – write why (at least 10 characters).";
  const err = (k) => (tried || (k === "on" && on) ? errors[k] : null);
  return (
    <Frame
      id="salv-title"
      title="Record salvage sale"
      sub={`${c.claimNo} · wreck at ${c.garage?.name || "the garage"}`}
      onCancel={onCancel}
      submitLabel="Save sale"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!Object.keys(errors).length) onDone({ buyer, amount: n, liftedOn: on, receipt: `SLV-${c.claimNo.slice(-4)}-${String(Date.now()).slice(-4)}`, why: notTop ? why.trim() : null });
      }}
    >
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
        The insurer took the wreck (RC, keys and transfer forms). It is sold as-is-where-is to the highest bidder; the buyer pays before lifting. The sale amount is a recovery against this claim.
      </p>
      <label className="block">
        <Label req>Buyer</Label>
        <select value={buyer} onChange={(e) => setBuyer(e.target.value)} className={inputCls} aria-invalid={!!err("buyer")}>
          <option value="">Select</option>
          {t.quotes.map((q, i) => (
            <option key={q.bidder} value={q.bidder}>
              {q.bidder} – {inr(q.amount)}
              {i === 0 ? " (highest)" : ""}
            </option>
          ))}
        </select>
        <Err msg={err("buyer")} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <Label req>Sale amount received</Label>
          <input inputMode="numeric" value={n ? n.toLocaleString("en-IN") : ""} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, "").slice(0, 8))} className={`${inputCls} tabular-nums`} aria-invalid={!!err("amount")} />
          <Err msg={err("amount")} />
        </label>
        <label className="block">
          <Label req>Wreck lifted on</Label>
          <input type="date" value={on} min={min || undefined} max={today} onChange={(e) => setOn(e.target.value)} className={inputCls} aria-invalid={!!err("on")} />
          <Err msg={err("on")} />
        </label>
      </div>
      {notTop && (
        <label className="block">
          <Label req>Reason for not taking the highest bid</Label>
          <textarea value={why} onChange={(e) => setWhy(e.target.value.slice(0, 300))} rows={2} className="w-full resize-none rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20" aria-invalid={!!err("why")} />
          <Err msg={err("why")} />
        </label>
      )}
    </Frame>
  );
}

/* ---------------- Discharge voucher ---------------- */
export function DischargeDialog({ c, t, onCancel, onDone }) {
  const [mode, setMode] = useState("");
  const [on, setOn] = useState("");
  const [tried, setTried] = useState(false);
  const today = todayIso();
  const min = t.approvedOn || c.loss?.date;
  const errors = {};
  if (!mode) errors.mode = "Select how the insured signed.";
  if (!on) errors.on = "Enter the date signed.";
  else if (on > today) errors.on = "Can't be in the future.";
  else if (min && on < min) errors.on = `Can't be before the approval (${fmt(min)}).`;
  const err = (k) => (tried || (k === "on" && on) ? errors[k] : null);
  return (
    <Frame
      id="dv-title"
      title="Record discharge voucher"
      sub={`${c.claimNo} · ${c.insured}`}
      onCancel={onCancel}
      submitLabel="Save"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!Object.keys(errors).length) onDone({ mode, on });
      }}
    >
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
        The insured accepts <b className="text-slate-900">{inr(t.amount)}</b> in full and final settlement – {t.basisLabel.toLowerCase()}
        {t.financier ? `, ${inr(t.split[0].amount)} of it paid to ${t.financier.name}` : ""}.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <Label req>Signed by</Label>
          <select value={mode} onChange={(e) => setMode(e.target.value)} className={inputCls} aria-invalid={!!err("mode")}>
            <option value="">Select</option>
            {DISCHARGE_MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <Err msg={err("mode")} />
        </label>
        <label className="block">
          <Label req>Signed on</Label>
          <input type="date" value={on} min={min || undefined} max={today} onChange={(e) => setOn(e.target.value)} className={inputCls} aria-invalid={!!err("on")} />
          <Err msg={err("on")} />
        </label>
      </div>
    </Frame>
  );
}

/* ---------------- Resubmit after the checker returned it ---------------- */
export function ResubmitDialog({ c, t, onCancel, onDone }) {
  const [reply, setReply] = useState("");
  const [tried, setTried] = useState(false);
  const bad = reply.trim().length < 10;
  return (
    <Frame
      id="resub-title"
      title="Resubmit total loss"
      sub={`${c.claimNo} · back to ${t.decision?.by || "the manager"}`}
      onCancel={onCancel}
      submitLabel="Resubmit"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!bad) onDone(reply.trim());
      }}
    >
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
        Returned: <b>{t.decision?.reason}</b>
        {t.decision?.remarks ? ` – ${t.decision.remarks}` : ""}
      </p>
      <label className="block">
        <Label req>What you changed or attached</Label>
        <textarea value={reply} onChange={(e) => setReply(e.target.value.slice(0, 500))} rows={3} className="w-full resize-none rounded-lg border border-slate-300 px-2.5 py-2 text-[13px] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20" aria-invalid={tried && bad} />
        <Err msg={tried && bad ? "Write at least 10 characters." : null} />
      </label>
    </Frame>
  );
}

/* ---------------- the working (shared by every state) ---------------- */
function Working({ t }) {
  const rows = [
    ["IDV", inr(t.idv)],
    ["Repair estimate", `${inr(t.repairCost)} · ${t.pctIdv}% of IDV (total loss above 75%)`],
    ["Less compulsory deductible", `− ${inr(t.deductible)}`],
    t.basis === "insured" ? ["Less wreck value (insured keeps it)", `− ${inr(t.bestBid)} · highest bid`] : ["Wreck", `Insurer sells it · highest bid ${inr(t.bestBid)} (recovery)`],
  ];
  return (
    <div className="grid gap-x-6 gap-y-1 px-3 py-2 text-[12px] sm:grid-cols-2">
      <dl className="divide-y divide-slate-100">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 py-1">
            <dt className="text-slate-500">{k}</dt>
            <dd className="text-right font-medium tabular-nums text-slate-800">{v}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 py-1 text-[13px] font-semibold text-[#0B1F3A]">
          <dt>Settlement – {t.basisLabel.toLowerCase()}</dt>
          <dd className="tabular-nums">{inr(t.amount)}</dd>
        </div>
      </dl>
      <div>
      <dl className="divide-y divide-slate-100">
        {t.split.map((p) => (
          <div key={p.kind} className="flex justify-between gap-3 py-1">
            <dt className="text-slate-500">
              Paid to {p.kind.toLowerCase()} <span className="text-slate-700">· {p.to}</span>
            </dt>
            <dd className="text-right font-medium tabular-nums text-slate-800">{inr(p.amount)}</dd>
          </div>
        ))}
      </dl>
      {t.financier && (
        <p className="py-1 text-slate-500">
          Loan outstanding {inr(t.financier.outstanding)} as per the financier's NOC – paid first; the balance goes to the insured.
        </p>
      )}
      </div>
    </div>
  );
}

/* ---------------- panel ---------------- */
export default function TotalLossPanel({ c, t, checker, canAct, closed, onDoc, onSalvage, onPayee, onDischarge, onRequestPayment, onMarkPaid, onResubmit }) {
  const d = t.decision;
  const head = (Icon, title, right) => (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
      <h3 className="flex items-center gap-2 text-[13.5px] font-semibold text-slate-900">
        <Icon className="h-4 w-4 text-teal-700" aria-hidden="true" /> {title}
      </h3>
      {right}
    </div>
  );

  // ---- before / without approval: maker's working + checker status ----
  if (!d || d.outcome === "query" || d.outcome === "referred" || d.outcome === "repudiated") {
    const tone =
      d?.outcome === "query" ? "border-amber-200 bg-amber-50 text-amber-900" : d?.outcome === "repudiated" ? "border-red-200 bg-red-50 text-red-900" : "border-sky-200 bg-sky-50 text-sky-900";
    const Icon = d?.outcome === "query" ? Undo2 : d?.outcome === "repudiated" ? AlertTriangle : Hourglass;
    const msg = !d
      ? `Waiting for ${checker.name} (${checker.role}) to check it. You prepared it, so you can't approve it yourself.${checker.referTo ? ` It is above her ₹5 L authority, so she refers it to ${checker.referTo.name} (${checker.referTo.role}).` : ""}`
      : d.outcome === "query"
        ? `Returned by ${d.by}: ${d.reason}${d.remarks ? ` – ${d.remarks}` : ""}`
        : d.outcome === "referred"
          ? `Above the manager's ₹5 L authority – ${d.by} referred it to ${checker.referTo?.name || "the Zonal Claims Head"} (${checker.referTo?.role || "Zonal Claims Head"}).`
          : `Repudiated by ${d.by}: ${d.reason}. Issue the repudiation letter to the insured.`;
    return (
      <section className="rounded-lg border border-slate-200 bg-white" aria-label="Total loss">
        {head(Gavel, "Total loss – sent for approval", <span className="text-[12px] text-slate-600">Maker: you · Checker: {checker.name}</span>)}
        <div className={`mx-3 mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px] ${tone}`}>
          <Icon className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          <span className="min-w-0 flex-1">{msg}</span>
          {d?.outcome === "query" && canAct && (
            <button type="button" onClick={onResubmit} className="h-7 flex-none rounded-md bg-teal-700 px-2.5 text-[12px] font-semibold text-white hover:bg-teal-800">
              Resubmit
            </button>
          )}
        </div>
        <Working t={t} />
        <p className="border-t border-slate-100 px-3 py-2 text-[12px] text-slate-600">
          Documents for this basis:{" "}
          {t.docs.map((x, i) => (
            <span key={x.name} className={x.ok ? "text-slate-700" : "font-semibold text-amber-800"}>
              {i ? " · " : ""}
              {x.ok ? "✓" : "○"} {x.name}
            </span>
          ))}
        </p>
      </section>
    );
  }

  // ---- approved: settlement steps ----
  const pendingDocs = t.docs.filter((x) => !x.ok);
  const steps = [
    {
      key: "approved",
      Icon: ShieldCheck,
      title: "Total loss approved",
      done: true,
      text: `${d.by} · ${fmt(t.approvedOn)} · ${inr(t.amount)} · ${t.basisLabel.toLowerCase()}${d.subjectToDocs?.length ? ` · subject to ${d.subjectToDocs.join(", ")}` : ""}`,
    },
    {
      key: "docs",
      Icon: FileCheck2,
      title: "Settlement documents",
      done: t.docsOk,
      text: t.docsOk ? `All ${t.docs.length} received – ${t.docs.map((x) => x.name).join(", ")}` : `${t.docs.length - pendingDocs.length} of ${t.docs.length} received · payment is held until all are in`,
      docs: true,
    },
    {
      key: "salvage",
      Icon: CarFront,
      title: t.basis === "insurer" ? "Salvage sale" : "Salvage",
      done: t.salvageDone,
      text:
        t.basis === "insured"
          ? `Insured keeps the wreck – ${inr(t.bestBid)} (highest bid) already deducted`
          : t.salvage
            ? `Sold to ${t.salvage.buyer} · ${inr(t.salvage.amount)} received · lifted ${fmt(t.salvage.liftedOn)} · receipt ${t.salvage.receipt}${t.salvage.why ? ` · not highest bid: ${t.salvage.why}` : ""}`
            : `Sell the wreck to the highest bidder (${inr(t.bestBid)}) before paying the insured`,
      action: t.basis === "insurer" && !t.salvage ? ["Record sale", onSalvage, !t.docsOk] : null,
    },
    {
      key: "payee",
      Icon: Landmark,
      title: "Payees & bank",
      done: !!t.payee,
      text: t.payee
        ? `${t.split.map((p) => `${p.to} ${inr(p.amount)}`).join(" · ")} · accounts verified ${fmt(t.payee.validatedOn)}`
        : t.financier
          ? `${t.financier.name} first ${inr(t.split[0].amount)} (loan outstanding), balance ${inr(t.split[1].amount)} to ${c.insured}`
          : `${inr(t.amount)} to ${c.insured} – verify the bank account`,
      action: !t.payee && !t.payment ? ["Verify accounts", onPayee] : null,
    },
    {
      key: "discharge",
      Icon: FileSignature,
      title: "Discharge voucher",
      done: !!t.discharge,
      text: t.discharge ? `${t.discharge.mode} · ${fmt(t.discharge.on)}` : `Insured accepts ${inr(t.amount)} in full and final settlement`,
      action: !t.discharge ? ["Record voucher", onDischarge] : null,
    },
    {
      key: "payment",
      Icon: Send,
      title: "Payment",
      done: t.paid,
      text: !t.payment
        ? `${inr(t.amount)} by NEFT – needs all documents${t.basis === "insurer" ? ", the salvage sale" : ""}, payees and the discharge voucher`
        : t.paid
          ? `Paid · UTR ${t.payment.utr} · ${fmt(t.payment.paidOn)}`
          : `${inr(t.amount)} sent to Finance ${fmt(t.payment.requestedOn)}${t.financier ? ` (${t.split.length} payees)` : ""} – awaiting UTR`,
      action: !t.payment ? ["Raise payment request", onRequestPayment, !t.readyToPay] : !t.paid ? ["Mark paid (Finance)", onMarkPaid] : null,
    },
    {
      key: "close",
      Icon: Lock,
      title: "Claim closed",
      done: closed,
      text: closed ? "Closed after full settlement – reserve ₹0 · policy ends with the total loss" : "Closes automatically when the payment succeeds · the policy ends with the total loss",
    },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);

  return (
    <section className="rounded-lg border border-slate-200 bg-white" aria-label="Total loss settlement">
      {head(
        Gavel,
        <>
          Total loss settlement
          <span className="rounded bg-slate-100 px-1.5 text-[12px] font-semibold text-slate-600">
            {doneCount} of {steps.length} done
          </span>
        </>,
        <span className="text-[12px] text-slate-600">
          {t.basisLabel} · settle <b className="text-slate-900">{inr(t.amount)}</b>
        </span>
      )}
      <ol className="divide-y divide-slate-100">
        {steps.map((st, i) => {
          const isNext = next?.key === st.key;
          return (
            <li key={st.key} className={`flex items-start gap-3 px-3 py-2 ${isNext ? "bg-teal-50/50" : ""}`}>
              <span className={`mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full text-[12px] font-bold ${st.done ? "bg-teal-600 text-white" : isNext ? "bg-[#0B1F3A] text-white" : "border border-slate-300 text-slate-500"}`}>
                {st.done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                  <st.Icon className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" /> {st.title}
                </span>
                <span className="block text-[12px] text-slate-600">{st.text}</span>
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
      <details className="border-t border-slate-100">
        <summary className="cursor-pointer px-3 py-2 text-[12px] font-semibold text-teal-800">Total loss working</summary>
        <Working t={t} />
      </details>
    </section>
  );
}