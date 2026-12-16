// src/data/theftSettlement.js
// Theft of the whole vehicle on Claim 360, in the order the work happens:
//   1 Intimation & FIR checks – FIR lodged promptly, delay to the insurer, keys handed over,
//     theft soon after the policy started (red flags → SIU)                          – catalogue 104
//   2 Investigation – investigator's preliminary and final reports; red flags hold the claim with SIU – 105, 106, 69
//   3 Police non-traceable report (untraced final report accepted by the magistrate)  – 111
//   4 Send for approval (maker) → Claims Manager checks (checker) – above ₹5 L she refers it on – 98, 114–118
//   5 Transfer documents – RC, all keys, Form 28/29/30, financier NOC & Form 35, subrogation, indemnity, RTO intimation
//   6 Payees (financier first) → discharge voucher → payment → closed                  – 111, 120–126, 130
//   7 Vehicle traced later → before settlement it goes back to the insured; after settlement it belongs to the
//     insurer (subrogation) and is sold – the sale is a recovery                      – 112
// Settlement = IDV − compulsory deductible − voluntary deductible if opted (no depreciation). Return to Invoice, if opted, is paid separately
// on the invoice copy.
// Lists and norms follow common Indian motor practice – confirm the final list with the business.

const DAY = 86400000;
const toIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (iso, n) => toIso(new Date(new Date(iso + "T00:00:00").getTime() + n * DAY));
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / DAY);

export const MANAGER_LIMIT = 500000;

// FIR details for the demo thefts (dates follow the loss date, so they move with the demo shift)
const FACTS = {
  "OD/CHN/26/004533": { firAfter: 1, firNo: "1184/2026", station: "J-3 Guindy Police Station, Chennai", keysIssued: 2, keysGiven: 1, parked: "Outside the insured's office, Guindy" },
  "OD/CHN/26/004445": { firAfter: 0, firNo: "2207/2026", station: "R-1 Mylapore Police Station, Chennai", keysIssued: 2, keysGiven: 2, parked: "Apartment visitor parking, Mylapore" },
};

export const INVESTIGATION_OUTCOMES = [
  { value: "genuine", label: "Genuine theft – no adverse findings" },
  { value: "redflags", label: "Red flags – refer to SIU" },
];

export function theftDocList(financier) {
  const list = ["FIR copy", "Original RC", "All keys", "Form 28 / 29 / 30 (transfer)", "Letter of subrogation", "Indemnity bond", "RTO intimation – theft", "KYC & bank details"];
  if (financier) list.splice(4, 0, "Financier NOC & Form 35");
  return list;
}

/**
 * Where the theft claim stands.
 * @param c     claim (Claim 360)
 * @param saved handler's entries this session (work.theft)
 */
export function theftState(c, saved = {}) {
  const f = FACTS[c.claimNo] || { firAfter: 0, firNo: "–", station: "Local police station", keysIssued: 2, keysGiven: 2, parked: c.loss.place };
  const firDate = plus(c.loss.date, f.firAfter);
  const intimationDays = daysBetween(c.loss.date, c.loss.intimatedOn);
  const sincePolicy = daysBetween(c.policy.periodFrom, c.loss.date);
  const flags = [
    sincePolicy <= 30 && { key: "early", text: `Theft ${sincePolicy} days after the policy started – SIU clearance needed` },
    f.firAfter > 1 && { key: "fir", text: `FIR lodged ${f.firAfter} days after the theft` },
    f.keysGiven < f.keysIssued && { key: "keys", text: `${f.keysGiven} of ${f.keysIssued} keys handed over – explain the missing key` },
    c.flags.includes("Fraud flag") && { key: "fraud", text: "Fraud flag on the claim" },
  ].filter(Boolean);
  const financier = c.policy.financier ? { name: c.policy.financier, outstanding: saved.loan ?? null } : null;
  // compulsory deductible + voluntary deductible (if the insured opted for one) – both apply to a theft claim
  const deductible = c.policy.compulsoryDeductible + (c.policy.voluntaryDeductible || 0);
  const amount = c.policy.idv - deductible;

  // documents already on the claim count as received
  const have = new Set((c.documents || []).filter((d) => d.status === "Received").map((d) => d.name));
  const pre = {
    "FIR copy": have.has("FIR / police report"),
    "KYC & bank details": have.has("KYC – PAN / Aadhaar") && have.has("Cancelled cheque / bank details"),
  };
  const docs = theftDocList(financier).map((name) => {
    const rec = saved.docs?.[name];
    return { name, ok: !!pre[name] || !!rec, on: rec?.on || null };
  });
  const docsOk = docs.every((d) => d.ok);

  const prelim = saved.prelim || null;
  const final = saved.final || null;
  const ntr = saved.ntr || null;
  const cleared = final?.outcome === "genuine";
  const request = saved.request || null; // { status: PENDING | APPROVED | RETURNED | REFERRED, at, by, remarks }
  const approved = request?.status === "APPROVED";
  const finAmt = financier ? Math.min(financier.outstanding ?? 0, amount) : 0;
  const split = financier
    ? [
        { to: financier.name, kind: "Financier", amount: finAmt },
        { to: c.insured, kind: "Insured", amount: amount - finAmt },
      ]
    : [{ to: c.insured, kind: "Insured", amount }];
  const payment = saved.payment || null;

  return {
    facts: { ...f, firDate, intimationDays, sincePolicy },
    flags,
    amount,
    idv: c.policy.idv,
    deductible,
    voluntary: c.policy.voluntaryDeductible || 0,
    rti: c.policy.addOns?.includes("Return to invoice"),
    financier,
    split,
    docs,
    docsOk,
    prelim,
    final,
    ntr,
    cleared,
    // approval needs a clean final report and the police non-traceable report (loan figure is entered when sending)
    canSend: cleared && !!ntr && !saved.traced && (!request || request.status === "RETURNED"),
    request,
    approved,
    aboveManager: amount > MANAGER_LIMIT,
    payee: saved.payee || null,
    discharge: saved.discharge || null,
    payment,
    paid: payment?.status === "PAID",
    readyToPay: approved && docsOk && !!saved.payee && !!saved.discharge,
    traced: saved.traced || null,
  };
}