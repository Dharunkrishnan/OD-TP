// src/data/ctlSettlement.js
// Total loss (CTL – Constructive Total Loss) settlement on Claim 360, in the order the work happens:
//   1 Total loss approved by the checker (maker–checker)                       – catalogue 98
//   2 Transfer / settlement documents for the agreed basis                       – 100
//   3 Salvage: insurer takes the wreck → sold to the highest bidder before payment;
//              net of salvage → the insured keeps the wreck                       – 97, 100
//   4 Payees: financier paid first up to the loan outstanding, balance to insured – 101, 120, 122
//   5 Discharge voucher signed by the insured                                    – 121
//   6 Payment request to Finance → paid (UTR)                                     – 125, 126
//   7 Claim closed, reserve to nil, policy ends (vehicle no longer exists as insured)– 130
// Settlement amount:
//   Insurer takes salvage → IDV − compulsory deductible (the wreck sale comes back as a recovery)
//   Net of salvage        → IDV − compulsory deductible − highest wreck bid (insured keeps the wreck)
// Document lists follow common Indian motor practice – confirm the final list with the business.

export const DISCHARGE_MODES = ["Signed discharge voucher (physical)", "e-Sign (Aadhaar)", "OTP to insured's mobile"];

// Documents needed after approval, by settlement basis. Names match the approval file, so documents
// already received there show as received here.
export function ctlDocList(basis, financier) {
  const list =
    basis === "insurer"
      ? ["Original RC", "All keys", "Form 28 / 29 / 30 (transfer)", "Letter of subrogation", "Indemnity bond", "KYC & bank details"]
      : ["Consent for net-of-salvage settlement", "Indemnity bond", "KYC & bank details"];
  // vehicle under loan: the financier's NOC with the loan outstanding (and Form 35 when the wreck is transferred)
  if (financier) list.splice(basis === "insurer" ? 3 : 1, 0, basis === "insurer" ? "Financier NOC & Form 35" : "Financier NOC");
  return list;
}

const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Where the total loss stands.
 * @param c        claim (Claim 360)
 * @param ap       approval file (getApproval)
 * @param decision manager's decision ({ outcome, amount, at, by, subjectToDocs })
 * @param saved    handler's entries this session (work.ctl)
 */
export function ctlState(c, ap, decision, saved = {}) {
  const a = c.survey?.assessment || {};
  const basis = ap?.ctlBasis || a.settleBasis || "insured";
  const financier = ap?.financier || (c.policy?.financier ? { name: c.policy.financier, outstanding: null } : null);
  const amount = decision?.amount ?? ap?.amount ?? a.net;
  const approvedOn = decision?.at ? toIso(new Date(decision.at)) : null;
  const received = new Set((ap?.docs || []).filter((d) => d.ok).map((d) => d.name));
  const docs = ctlDocList(basis, financier).map((name) => {
    const rec = saved.docs?.[name];
    return { name, ok: received.has(name) || !!rec, on: rec?.on || null, pre: received.has(name) };
  });
  const docsOk = docs.every((d) => d.ok);
  // financier first, up to the loan outstanding from the NOC
  const finAmt = financier ? Math.min(financier.outstanding ?? 0, amount) : 0;
  const split = financier ? [{ to: financier.name, kind: "Financier", amount: finAmt }, { to: c.insured, kind: "Insured", amount: amount - finAmt }] : [{ to: c.insured, kind: "Insured", amount }];
  const salvageDone = basis === "insured" || !!saved.salvage;
  const payment = saved.payment || null;
  const readyToPay = docsOk && salvageDone && !!saved.payee && !!saved.discharge;
  const s = {
    basis,
    basisLabel: basis === "insurer" ? "Insurer takes salvage" : "Net of salvage",
    idv: c.policy?.idv,
    deductible: c.policy?.compulsoryDeductible ?? ap?.compulsoryDed ?? 0,
    bestBid: a.best ?? ap?.salvageValue ?? 0,
    quotes: a.quotes || [],
    repairCost: a.repairCost ?? ap?.repairEstimate,
    pctIdv: a.pctIdv ?? ap?.assessment?.repairPct,
    amount,
    financier,
    split,
    docs,
    docsOk,
    approvedOn,
    decision,
    salvage: saved.salvage || null,
    salvageDone,
    payee: saved.payee || null,
    discharge: saved.discharge || null,
    payment,
    readyToPay,
    paid: payment?.status === "PAID",
  };
  return s;
}