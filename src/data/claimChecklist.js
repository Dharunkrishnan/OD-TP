// src/data/claimChecklist.js
// Claim checklist on Claim 360: the claim's work grouped into sections, each item with a status, so the
// handler sees at a glance what is verified, done and still pending. Built only from what the claim already
// holds (stage, survey, assessment, documents, approval, settlement) – no separate data to keep in step.
// Repair claims, total loss (CTL) and theft each get the items that apply to them.
//
// Status: Verified (a check passed) · Completed (work done) · In progress · Pending · Issue (needs action) ·
// Not needed (does not apply to how the claim ended). A section's count = items done of the items that apply.

export const DONE = ["Verified", "Completed"];

const rs = (n) => (n == null ? "–" : "₹" + Number(n).toLocaleString("en-IN"));

/**
 * @param c   claim as shown on Claim 360
 * @param x   { step, flow, surveyRec, documents, openQueries, settle, tl, th, closed, settled, variance }
 */
export function claimChecklist(c, x) {
  const step = x.closed ? 5 : (x.step ?? 0);
  const nbnr = c.stage === "NBNR";
  const theft = c.lossType === "Theft";
  const ctl = c.lossType === "Total loss / CTL";
  const surveyDone = step >= 2 || !!x.flow?.report;
  const row = (label, status, note) => ({ label, status, note });

  // ---- Policy & insured ----
  const dlOk = c.driver ? c.driver.dlValidTill >= c.loss.date : null;
  const policy = {
    title: "Policy & insured",
    rows: [
      row("Policy & cover", nbnr ? "Issue" : "Verified", nbnr ? "Notified but not registered" : `${c.policy.status} on the loss date`),
      row("Customer KYC", c.profile?.insured?.kyc === "Verified" ? "Verified" : "Pending", c.profile?.insured?.kyc === "Verified" ? null : "Needed before payment"),
      c.driver ? row("Driving licence", dlOk ? "Verified" : "Issue", dlOk ? null : "Expired on the loss date") : null,
    ],
  };

  // ---- Loss & survey / investigation ----
  const th = x.th;
  const loss = theft
    ? {
        title: "Loss & investigation",
        rows: [
          row("FIR", "Verified", th ? `${th.facts.firNo} · ${th.facts.firAfter ? `${th.facts.firAfter} day later` : "same day"}` : null),
          row(
            "Investigation",
            th?.final?.outcome === "redflags" ? "Issue" : th?.cleared ? "Completed" : th?.prelim ? "In progress" : step >= 3 ? "Completed" : "Pending",
            th?.final?.outcome === "redflags" ? "Red flags – with SIU" : th?.prelim && !th?.final ? "Final report awaited" : null
          ),
          row("Non-traceable report", th?.ntr || step >= 3 ? "Completed" : "Pending", th?.ntr ? null : step >= 3 ? null : "From the police, via the court"),
        ],
      }
    : {
        title: "Loss & survey",
        rows: [
          row("Loss details", "Completed"),
          row("Inspection", surveyDone ? "Completed" : x.surveyRec ? "In progress" : "Pending", !surveyDone && x.surveyRec ? "Scheduled" : null),
          row("Survey report", surveyDone ? "Completed" : "Pending"),
        ],
      };

  // ---- Assessment ----
  // same rule as the Claim 360 decision buttons: assessed in this session, or the claim already carries an assessment
  const assessed = step >= 3 || !!x.flow?.assessment || (step >= 2 && c.survey?.assessed != null && c.stage !== "Survey pending");
  // the reserve is created at registration (NBNR has none); after the survey it is checked against the assessment
  const reserveRow = x.variance?.alert
    ? row("Reserve", "Issue", "Differs from the assessment – revise")
    : nbnr
      ? row("Reserve", "Pending", "Created on registration")
      : row("Reserve", step >= 2 && !x.closed ? "Verified" : "Completed", x.closed ? (x.settled ? "Released after payment" : "Released") : step >= 2 ? `${rs(c.reserve)} · checked against the survey` : `${rs(c.reserve)} · initial reserve`);
  const assess = theft
    ? {
        title: "Settlement working",
        rows: [
          row("IDV less deductibles", th?.cleared || step >= 3 ? "Completed" : "Pending", th ? rs(th.amount) : null),
          th?.financier ? row("Financier's loan", th.financier.outstanding != null ? "Verified" : "Pending", th.financier.outstanding != null ? rs(th.financier.outstanding) : th.financier.name) : null,
          reserveRow,
        ],
      }
    : ctl
      ? {
          title: "Assessment",
          rows: [
            row("Repair estimate", surveyDone ? "Completed" : "Pending", surveyDone && c.survey?.assessment?.pctIdv ? `${c.survey.assessment.pctIdv}% of IDV` : null),
            row("Total loss (cost-benefit)", surveyDone ? "Completed" : "Pending"),
            row("Settlement basis", x.tl ? "Completed" : surveyDone ? "In progress" : "Pending", x.tl ? x.tl.basisLabel : null),
          ],
        }
      : {
          title: "Assessment",
          rows: [
            row("Estimate", surveyDone ? "Completed" : "Pending"),
            row("Assessment", assessed ? "Completed" : surveyDone ? "In progress" : "Pending", assessed ? "Depreciation, deductible, salvage" : null),
            reserveRow,
          ],
        };

  // ---- Documents ----
  // every document on the claim is a needed one; those not yet due (e.g. final invoice before repair) don't count yet
  const need = (x.documents || []).filter((d) => d.status !== "Not yet due");
  const pending = need.filter((d) => d.status === "Pending" || d.status === "Rejected");
  const toVerify = need.filter((d) => d.status === "Received");
  const transfer = x.tl || th;
  const docs = {
    title: "Documents",
    rows: [
      row(
        "Mandatory documents",
        pending.length ? "Pending" : toVerify.length ? "In progress" : "Verified",
        pending.length ? `${pending.length} pending` : toVerify.length ? `${toVerify.length} to verify` : `${need.length} verified`
      ),
      transfer ? row("Transfer documents", transfer.docsOk ? "Completed" : "Pending", transfer.docsOk ? null : `${transfer.docs.filter((d) => !d.ok).length} pending`) : null,
      row("Queries to the insured", x.openQueries?.length ? "In progress" : "Completed", x.openQueries?.length ? `${x.openQueries.length} open` : "None open"),
    ],
  };

  // ---- Approval ----
  const siu = !!x.flow?.siu || th?.final?.outcome === "redflags";
  const rq = th?.request;
  const approvedNow = step >= 4 || x.settled || rq?.status === "APPROVED";
  const approval = {
    title: "Approval",
    rows: [
      row(
        "Approval",
        x.closed && !x.settled && !approvedNow ? "Not needed" : approvedNow ? "Completed" : rq?.status === "RETURNED" ? "Issue" : step === 3 ? "In progress" : "Pending",
        x.closed && !x.settled && !approvedNow ? "Closed without payment" : rq?.status === "RETURNED" ? "Returned – resubmit" : step === 3 ? `With ${c.pendingWith}` : null
      ),
      c.flags?.includes("Fraud flag") || siu ? row("SIU check", siu ? "Issue" : step >= 3 || th?.cleared ? "Verified" : "In progress", siu ? "Held with SIU" : null) : null,
    ],
  };

  // ---- Settlement ----
  const s = x.settle;
  const t = x.tl || th;
  const closure = row("Claim closure", x.closed ? "Completed" : "Pending", x.closed ? (x.settled ? "Paid and closed" : c.status || "Closed") : null);
  const settleRows = t
    ? [
        x.tl ? row("Salvage", x.tl.salvageDone ? "Completed" : "Pending", x.tl.basis === "insured" ? "Insured keeps the wreck" : x.tl.salvage ? `Sold ${rs(x.tl.salvage.amount)}` : null) : row("Payees & voucher", th.payee && th.discharge ? "Completed" : th.payee || th.discharge ? "In progress" : "Pending"),
        row("Payment", t.paid || x.settled ? "Completed" : t.payment ? "In progress" : "Pending", t.paid ? `UTR ${t.payment.utr}` : t.payment ? "With Finance" : null),
        closure,
      ]
    : s
      ? [
          row("Repair & invoice", s.invoiceOk ? "Completed" : s.invoice ? "Issue" : "In progress", s.invoice && !s.invoiceOk ? "Bill above the assessment" : !s.invoice ? "Repair under way" : null),
          row(s.cashless ? "Re-inspection & DO" : "Re-inspection", s.reinspected && s.doIssued ? "Completed" : "Pending"),
          row("Payment", s.payment?.status === "PAID" ? "Completed" : s.payment ? "In progress" : "Pending", s.payment?.status === "PAID" ? `UTR ${s.payment.utr}` : s.payment ? "With Finance" : null),
          closure,
        ]
      : [row("Settlement", x.closed ? (x.settled ? "Completed" : "Not needed") : "Pending", x.closed && !x.settled ? "Closed without payment" : null), closure];
  const settlement = { title: "Settlement", rows: settleRows };

  return [policy, loss, assess, docs, approval, settlement].map((sec) => {
    const rows = sec.rows.filter(Boolean);
    const applies = rows.filter((r) => r.status !== "Not needed");
    return { ...sec, rows, done: applies.filter((r) => DONE.includes(r.status)).length, total: applies.length };
  });
}

/**
 * The same checks grouped by the 5 workflow stages of the left rail (LIFECYCLE):
 * Intake · Survey / Investigation · Assessment (incl. documents) · Decision · Settlement (incl. transfer documents).
 * Returns [{ rows, done, total }] in LIFECYCLE order.
 */
export function stageChecklist(c, x) {
  const [policy, loss, assess, docs, approval, settlement] = claimChecklist(c, x);
  const transfer = docs.rows.filter((r) => r.label === "Transfer documents");
  const groups = [policy.rows, loss.rows, [...assess.rows, ...docs.rows.filter((r) => r.label !== "Transfer documents")], approval.rows, [...transfer, ...settlement.rows]];
  return groups.map((rows) => {
    const applies = rows.filter((r) => r.status !== "Not needed");
    return { rows, done: applies.filter((r) => DONE.includes(r.status)).length, total: applies.length };
  });
}