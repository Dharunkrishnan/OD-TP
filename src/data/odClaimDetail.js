// src/data/odClaimDetail.js
// Demo detail for the Claim 360 page. Every claim in WORK_QUEUE gets a full,
// consistent record (policy, vehicle, loss, survey, documents, reserve, timeline)
// generated from its queue row – same claim always gives the same data.
// Replace with:  GET /od/claims/{claimNo}
//
// All people, policy numbers and amounts are fictional.

import { WORK_QUEUE, needsIps, HANDLER_AS_SURVEYOR } from "./odHandlerMock";
import { CLOSED_CLAIMS } from "./odClosedClaims";
import { HANDLER_AUTHORITY, MANAGER_AUTHORITY } from "./odTeamMock";
import { getApproval } from "./odApprovalsMock";
import { partialAssessment, ctlAssessment, theftAssessment, compulsoryDeductible } from "./odAssessment";

/* ---------------- URL helpers: claim no has "/" so use "-" in URLs ---------------- */
export const claimSlug = (claimNo) => claimNo.replaceAll("/", "-");
export const claimFromSlug = (slug) => String(slug || "").replaceAll("-", "/");

/* ---------------- Lifecycle used by the stepper (5 business stages) ----------------
   Intake                – intimation, policy/coverage validation, registration (or NBNR)
   Survey / Investigation – surveyor appointment & inspection; SIU investigation for theft / fraud
   Assessment            – estimate, part-wise assessment, documents, liability
   Decision              – admissibility & approval / repudiation by authority
   Settlement            – repair authorisation, delivery order, payment, closure
------------------------------------------------------------------------------------ */
export const LIFECYCLE = [
  { key: "intake", label: "Intake" },
  { key: "survey", label: "Survey / Investigation" },
  { key: "assessment", label: "Assessment" },
  { key: "decision", label: "Decision" },
  { key: "settlement", label: "Settlement" },
];

// Work-queue stage → lifecycle step (0-based) + what "in progress" means there
export const STAGE_TO_STEP = {
  NBNR: { step: 0, note: "On hold · NBNR", hold: true },
  Registered: { step: 1, note: "Surveyor to be appointed" },
  "Survey pending": { step: 1, note: "In progress" },
  Assessment: { step: 2, note: "In progress" },
  "Documents pending": { step: 2, note: "Documents pending" },
  Approval: { step: 3, note: "Awaiting approval" },
  "Repair / DO": { step: 4, note: "Repair in progress" },
  Payment: { step: 4, note: "Payment in process" },
  Closed: { step: 5, note: "Closed" },
};

// Detailed stage index used internally for dates, documents and timeline
const STAGE_STEP = {
  NBNR: 0,
  Registered: 1,
  "Survey pending": 2,
  Assessment: 3,
  "Documents pending": 4,
  Approval: 5,
  "Repair / DO": 6,
  Payment: 7,
};

/* ---------------- deterministic pseudo-random ---------------- */
function seedOf(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const round = (n, to = 100) => Math.round(n / to) * to;

// Real "today" (local date) – demo claim dates are already moved to match it (see odHandlerMock.js)
const TODAY_LOCAL = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
})();
// Date maths in UTC so the result never slips a day in IST (UTC+5:30)
const addDays = (iso, d) => {
  const x = new Date(iso + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);

// External surveyors (IPS) on the panel – used only for CAT, theft and total-loss claims
const IPS_SURVEYORS = [
  { name: "Er. S. Balasubramanian", licence: "IRDAI/SLA/14982", type: "External surveyor (IPS)" },
  { name: "Er. M. Karpagam", licence: "IRDAI/SLA/16247", type: "External surveyor (IPS)" },
  { name: "Er. V. Lakshmi Narayanan", licence: "IRDAI/SLA/18815", type: "External surveyor (IPS)" },
];
// Legacy list – still drawn from so every other demo value stays the same (see survey section)
const SURVEYORS = [
  { name: "R. Senthil Kumar", licence: "SLA-87654", type: "In-house surveyor" },
  { name: "M. Farook", licence: "SLA-91230", type: "In-house surveyor" },
  { name: "K. Ilango", licence: "SLA-77821", type: "In-house surveyor" },
  { name: "P. Jayaraman", licence: "SLA-80345", type: "In-house surveyor" },
];
const GARAGES = [
  { name: "Lakshmi Tata Motors, Guindy", type: "Dealer · network", city: "Chennai" },
  { name: "Sundaram Motors (Maruti), Anna Salai", type: "Dealer · network", city: "Chennai" },
  { name: "Hyundai Motor Plaza, Ambattur", type: "Dealer · network", city: "Chennai" },
  { name: "Sri Murugan Car Care, Velachery", type: "Multi-brand · network", city: "Chennai" },
  { name: "Kun Honda, Porur", type: "Dealer · network", city: "Chennai" },
];
// the repairer must match the vehicle: the make's own dealer when we have one, otherwise the multi-brand network garage
const DEALER_BY_MAKE = { Tata: 0, Maruti: 1, Hyundai: 2, Honda: 4 };
const garageFor = (vehicle) => GARAGES[DEALER_BY_MAKE[String(vehicle || "").split(" ")[0]] ?? 3];
// causes where another vehicle hit ours – a third party is involved (and may be liable)
const TP_CAUSE = /another vehicle|collided with|lorry|two-wheeler/i;
const TP_AT_FAULT = /hit from behind/i;
const FINANCIERS = ["HDFC Bank", "ICICI Bank", "State Bank of India", "Axis Bank", "Bajaj Finance", null, null];
const PLACES = [
  "OMR, Thoraipakkam, Chennai",
  "GST Road, Tambaram, Chennai",
  "Poonamallee High Road, Koyambedu, Chennai",
  "ECR, Neelankarai, Chennai",
  "Inner Ring Road, Ashok Nagar, Chennai",
  "100 Feet Road, Velachery, Chennai",
];
const CAUSES = {
  "Accident – partial": [
    "Hit from behind by another vehicle at a signal",
    "Skidded and hit the median while braking in rain",
    "Collided with a two-wheeler while taking a right turn",
    "Hit a pole while reversing in a parking lot",
  ],
  "Flood – CAT": ["Vehicle submerged in flood water at residence parking"],
  "Total loss / CTL": ["Head-on collision with a lorry on the highway"],
  Theft: ["Vehicle stolen from outside residence overnight"],
  "Partial theft": ["Battery and alloy wheels stolen while parked"],
  Fire: ["Fire in engine compartment due to suspected short circuit"],
};
const CHANNELS = ["Call centre", "Customer portal", "Network garage", "Agent / intermediary", "Branch walk-in"];

// Mobile shown masked on screen (privacy); the full number is kept for Universal Search (catalogue 178)
function mobileOf(r, claimNo) {
  const tail = String(1000 + Math.floor(r() * 9000)).slice(0, 3);
  const mid = String(10000 + (seedOf(claimNo + "|mobile") % 90000));
  return { masked: `98XXXXX${tail}`, full: `98${mid}${tail}` };
}

// thefts reported within 30 days of the policy start (mandatory SIU referral – see the claim's flags)
const THEFT_EARLY = new Set(["OD/CHN/26/004533"]);

// VIN maker code (WMI) and engine-number prefix by make – so a Hyundai never shows a Maruti chassis
const VIN_BY_MAKE = [
  [/maruti/i, ["MA3", "K12N"]],
  [/hyundai/i, ["MAL", "G4FG"]],
  [/honda/i, ["MAK", "L15Z"]],
  [/tata/i, ["MAT", "RVTN"]],
  [/mahindra/i, ["MA1", "MHWK"]],
  [/kia/i, ["MZB", "G4FL"]],
  [/toyota/i, ["MBJ", "2NR"]],
];
const vinOf = (vehicle) => (VIN_BY_MAKE.find(([re]) => re.test(vehicle)) || [null, ["MA3", "ENGN"]])[1];

/* ---------------- claims with known (real) details ----------------
   The builder below makes up demo values; a claim listed here shows these exact values instead
   (policy, vehicle, driver, loss, garage). Used for the claim matching the RC / DL that were used
   to test document reading. Keep this list private – it holds real card details. */
const KNOWN_DETAILS = {
  "OD/CHN/26/004652": {
    policy: {
      policyNo: "OG-26-1802-7741-00152452",
      status: "In force",
      periodFrom: "2026-02-19",
      periodTo: "2027-02-18",
      premiumRealised: "Yes",
      idv: 520000,
      ncb: "50%",
      voluntaryDeductible: 0,
      addOns: ["Zero depreciation", "Consumables", "Roadside assistance"],
      financier: null,
      previousClaims: 0,
      channel: "Agent",
    },
    vehicle: { makeModel: "Hyundai Diesel", yearOfMfg: 2021, fuel: "Diesel", chassis: "MALFC81DLMM176541", engine: "D4FALM158370" },
    driver: { name: "Mahesh A", dlNo: "TN41 20170004168", dlValidTill: "2027-12-18", dlClass: "LMV" },
    loss: {
      time: "18:40",
      place: "Pollachi – Coimbatore Road, Kinathukadavu, Coimbatore",
      cause: "Hit from behind by another vehicle at a signal",
      tpInvolved: true,
      policeReport: "Not reported",
    },
    garage: { name: "Hyundai authorised service, Pollachi", type: "Dealer · network", city: "Pollachi" },
    survey: { estimate: 62000 }, // garage estimate – reserve ₹58,500 is within the 20% variance limit
    contact: { mobile: "90XXXXX452", mobileFull: "9000000452", email: "thiyagarajan.mani@example.com" },
    profile: {
      insured: { nameAsPerDoc: "THIYAGARAJAN MANI", city: "Pollachi, Coimbatore", kyc: "Verified" },
      vehicle: { make: "Hyundai", model: "Diesel (model to be confirmed)", regDate: "2021-02-19", owners: 1 },
      driver: { dob: "1977-12-19" },
      policy: { rollover: "Yes", breakIn: "No", vir: false, uwDocsMissing: false, ncbStatus: "Applicable", sec64VB: "Confirmed", startTime: "00:00" },
    },
  },
};
function withKnownDetails(claimNo, d) {
  const k = KNOWN_DETAILS[claimNo];
  if (!k) return d;
  const vehicleLocation = k.garage?.name || d.loss.vehicleLocation;
  const driver = d.driver ? { ...d.driver, ...k.driver } : d.driver;
  return {
    ...d,
    policy: { ...d.policy, ...k.policy },
    vehicle: { ...d.vehicle, ...k.vehicle },
    driver,
    // checks that quote overridden values
    checks: d.checks.map((c) =>
      c.label === "Driving licence valid" && driver ? { ...c, ok: driver.dlValidTill >= d.loss.date, note: `Valid till ${new Date(driver.dlValidTill + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}` } : c
    ),
    loss: { ...d.loss, ...k.loss, vehicleLocation },
    garage: k.garage ? { ...d.garage, ...k.garage } : d.garage,
    survey: k.survey && d.survey.estimate != null ? { ...d.survey, ...k.survey } : d.survey,
    contact: { ...d.contact, ...k.contact },
    profile: Object.fromEntries(Object.entries(d.profile).map(([sec, v]) => [sec, v && k.profile?.[sec] ? { ...v, ...k.profile[sec] } : v])),
  };
}

/* ---------------- main builder ---------------- */
export function getClaimDetail(claimNo) {
  // open queue first, then claims closed earlier (My Work Queue → Closed)
  const row = WORK_QUEUE.find((r) => r.claimNo === claimNo) || CLOSED_CLAIMS.find((r) => r.claimNo === claimNo);
  if (!row) return null;
  const r = rng(seedOf(claimNo));
  const step = STAGE_STEP[row.stage] ?? 0;
  const isNbnr = row.stage === "NBNR";
  const lossIsTheft = row.lossType === "Theft";
  const year = 2018 + Math.floor(r() * 7);
  let idv = round(row.lossType === "Total loss / CTL" || lossIsTheft ? row.reserve * 1.05 : 350000 + r() * 900000, 1000);
  // A claim in the manager's approval file shows the same policy, vehicle, loss, garage and surveyor
  // figures there and here – one claim, one IDV (the demo values below are still rolled so others don't move)
  const ap = getApproval(claimNo);

  /* ---- policy ---- */
  const policyStart = addDays(row.regDate, -Math.floor(40 + r() * 300));
  const policy = {
    policyNo: `OG-26-1801-${1000 + Math.floor(r() * 8999)}-${String(Math.floor(r() * 99999999)).padStart(8, "0")}`,
    product: "Private Car Package Policy (Comprehensive)",
    status: isNbnr ? "Under verification" : "In force",
    periodFrom: policyStart,
    periodTo: addDays(policyStart, 364),
    premiumRealised: isNbnr ? "Pending confirmation from PAS" : "Yes",
    idv,
    ncb: pick(r, ["0%", "20%", "25%", "35%", "45%", "50%"]),
    compulsoryDeductible: 1000,
    voluntaryDeductible: pick(r, [0, 0, 2500, 5000]),
    addOns: [
      ...(r() > 0.35 ? ["Zero depreciation"] : []),
      ...(r() > 0.5 ? ["Engine protect"] : []),
      ...(r() > 0.4 ? ["Consumables"] : []),
      ...(r() > 0.6 ? ["Return to invoice"] : []),
      "Roadside assistance",
    ],
    financier: pick(r, FINANCIERS),
    previousClaims: Math.floor(r() * 3),
    channel: pick(r, ["Direct", "Agent", "Broker", "OEM dealer"]),
  };
  if (ap) {
    idv = ap.idv;
    const ADDON = { "Zero Depreciation": "Zero depreciation", "Return to Invoice": "Return to invoice" };
    Object.assign(policy, {
      policyNo: ap.policyNo,
      periodFrom: ap.policyFrom,
      periodTo: ap.policyTo,
      idv: ap.idv,
      ncb: `${ap.ncb}%`,
      addOns: ap.addons.map((x) => ADDON[x] || x),
      voluntaryDeductible: ap.voluntaryDed ?? 0,
      financier: ap.financier?.name ?? null,
    });
  }
  const zeroDep = policy.addOns.includes("Zero depreciation");

  /* ---- vehicle & driver ---- */
  const vehicle = {
    regNo: row.regNo,
    makeModel: row.vehicle,
    yearOfMfg: year,
    fuel: pick(r, ["Petrol", "Petrol", "Diesel", "CNG"]),
    cc: pick(r, [998, 1197, 1199, 1462, 1497, 1498, 2184]),
    // chassis (VIN maker code) and engine prefix follow the make
    chassis: `${vinOf(row.vehicle)[0]}XXXXXXXX${String(Math.floor(r() * 900000) + 100000)}`,
    engine: `${vinOf(row.vehicle)[1]}XXXX${String(Math.floor(r() * 9000) + 1000)}`,
    usage: "Private",
    odometer: Math.floor(8000 + r() * 70000),
  };
  if (ap?.cc) vehicle.cc = ap.cc;
  // theft is settled on IDV less the deductibles (compulsory + voluntary), so the reserve (expected payout) = IDV − deductibles
  if (lossIsTheft) {
    idv = row.reserve + compulsoryDeductible(vehicle.cc) + (policy.voluntaryDeductible || 0);
    policy.idv = idv;
    // a theft flagged "within 30 days of policy start" has a policy that really started within 30 days
    if ((row.flags || []).includes("Fraud flag") && THEFT_EARLY.has(claimNo)) {
      policy.periodFrom = addDays(row.lossDate, -22);
      policy.periodTo = addDays(policy.periodFrom, 364);
    }
  }
  const driver = lossIsTheft || row.lossType === "Flood – CAT" || row.lossType === "Partial theft"
    ? null
    : {
        name: r() > 0.3 ? row.insured : pick(r, ["S. Arun (son)", "K. Ravi (driver)", "M. Latha (spouse)"]),
        dlNo: `TN09 20${10 + Math.floor(r() * 12)}XXXX${String(Math.floor(r() * 900) + 100)}`,
        dlValidTill: addDays(row.regDate, 400 + Math.floor(r() * 3000)),
        dlClass: "LMV",
      };

  /* ---- loss ---- */
  const lossTime = `${String(6 + Math.floor(r() * 16)).padStart(2, "0")}:${pick(r, ["05", "20", "35", "50"])}`;
  const loss = {
    date: row.lossDate,
    time: lossTime,
    place: pick(r, PLACES),
    cause: pick(r, CAUSES[row.lossType] || CAUSES["Accident – partial"]),
    tpInvolved: (r(), false), // set from the cause below (the roll is kept so the other demo values don't move)
    policeReport: lossIsTheft || row.lossType === "Total loss / CTL" || row.lossType === "Fire" ? "FIR registered" : r() > 0.7 ? "Not required" : "Not reported",
    vehicleLocation: lossIsTheft ? "Not traced" : (pick(r, GARAGES), garageFor(row.vehicle).name),
    intimationChannel: pick(r, CHANNELS),
    intimatedOn: row.regDate,
    intimationDelayDays: daysBetween(row.lossDate, row.regDate),
    catEvent: row.lossType === "Flood – CAT" ? "CAT-2026-TN-04 · NE monsoon floods, Chennai" : null,
  };
  if (ap) Object.assign(loss, { place: ap.lossPlace, cause: ap.cause, ...(ap.garage && { vehicleLocation: ap.garage }) });
  loss.tpInvolved = TP_CAUSE.test(loss.cause);
  const garage = lossIsTheft ? null : ap?.garage ? { ...garageFor(row.vehicle), name: ap.garage } : garageFor(row.vehicle);

  /* ---- survey & assessment ---- */
  if (step >= 2) pick(r, SURVEYORS); // keeps the demo random sequence unchanged
  // Handler = surveyor (one persona): allocated at registration. CAT / theft / total loss go to an
  // external surveyor (IPS), appointed by the handler once the claim is registered.
  const ips = needsIps(row);
  const ipsPick = ap?.surveyor
    ? IPS_SURVEYORS.find((x) => x.name === ap.surveyor) || { name: ap.surveyor, licence: "IRDAI/SLA/17530", type: "External surveyor (IPS)" }
    : IPS_SURVEYORS[seedOf(claimNo + "|ips") % IPS_SURVEYORS.length];
  const surveyor = isNbnr || step < 1 ? null : ips ? (step >= 2 ? ipsPick : null) : HANDLER_AS_SURVEYOR;
  const estK = 1.12 + r() * 0.2;
  const reached = step >= 3; // survey done → assessed
  let depreciation = !reached ? null : zeroDep ? 0 : round(row.reserve * (0.06 + r() * 0.08)); // r() kept for the demo sequence
  let salvage = !reached ? null : round(row.reserve * 0.015);
  let assessed = reached ? row.reserve : null;
  let estimate = round(row.reserve * estK);
  // compulsory deductible follows engine capacity (private car: ₹1,000 up to 1500 cc, ₹2,000 above)
  policy.compulsoryDeductible = compulsoryDeductible(vehicle.cc);
  const deductible = policy.compulsoryDeductible + policy.voluntaryDeductible;
  // Assessment working (odAssessment.js) – depreciation and net liability come from the part-wise
  // lines / total loss / theft working, so every screen shows the same reconciled numbers
  let assessment = null;
  if (assessed != null) {
    if (lossIsTheft) {
      assessment = theftAssessment({ idv, deductible: policy.compulsoryDeductible, financier: policy.financier });
      depreciation = 0;
      salvage = 0;
    } else if (row.lossType === "Total loss / CTL") {
      if (ap?.basis === "ctl") estimate = ap.repairEstimate;
      assessment = ctlAssessment({ claimNo, idv, estimate, deductible: policy.compulsoryDeductible, ...(ap?.basis === "ctl" && { best: ap.salvageValue, basis: ap.ctlBasis }) });
      depreciation = 0;
      salvage = assessment.best;
    } else {
      // Reserve = expected payout (net liability) – or, for a claim in the approval file, the amount the
      // handler recommended there (a short reserve then shows as a variance to revise).
      const target = ap?.amount ?? row.reserve;
      // The assessed loss is worked back from it so that
      // assessed − depreciation − salvage − deductibles = reserve, and the garage estimate sits above it.
      const run = (A) =>
        partialAssessment({ estimate: round(A * estK, 10), assessed: A, zeroDep, yom: year, lossDate: row.lossDate, cause: loss.cause, lossType: row.lossType, addOns: policy.addOns, salvage: round(A * 0.015, 10), deductibles: deductible });
      let A = round((target + deductible) / (zeroDep ? 0.985 : 0.82), 10);
      for (let i = 0; i < 5; i++) {
        const t = run(A);
        const net = A - t.dep - round(A * 0.015, 10) - deductible;
        const eff = 1 - t.dep / A - 0.015;
        A = Math.max(10, A + round((target - net) / eff, 10));
      }
      assessment = run(A);
      assessed = A;
      estimate = assessment.estimate;
      depreciation = assessment.dep;
      // salvage absorbs the last few rupees of rounding so the net payable equals the reserve exactly
      salvage = Math.max(0, A - depreciation - deductible - target);
      assessment.net = Math.max(0, A - depreciation - salvage - deductible);
    }
  }
  const netLiability =
    assessed == null ? null : assessment?.basis === "theft" || assessment?.basis === "ctl" ? assessment.net : Math.max(0, assessed - depreciation - salvage - deductible);
  const survey = {
    surveyor,
    appointedOn: step >= 2 ? addDays(row.regDate, 1) : null,
    surveyDoneOn: step >= 3 ? addDays(row.regDate, 3) : null,
    surveyType: lossIsTheft ? "Investigation (SIU)" : row.lossType === "Flood – CAT" ? "Spot / CAT survey" : "Garage survey",
    estimate: lossIsTheft || step < 2 ? null : estimate, // garage estimate arrives after registration
    assessed,
    depreciation,
    salvage,
    deductible,
    netLiability,
    zeroDep,
    assessment,
  };

  /* ---- documents ---- */
  const docDefs = [
    { name: "Claim form (signed)", need: true },
    { name: "Policy copy", need: true },
    { name: "RC copy", need: true },
    { name: "Driving licence", need: !!driver },
    { name: "KYC – PAN / Aadhaar", need: true },
    { name: "Cancelled cheque / bank details", need: true },
    { name: "Garage estimate", need: !lossIsTheft },
    { name: "Vehicle photos", need: !lossIsTheft },
    { name: "FIR / police report", need: loss.policeReport === "FIR registered" },
    { name: "Fire brigade report", need: row.lossType === "Fire" },
    { name: "Survey report", need: !lossIsTheft },
    { name: "Final invoice", need: !lossIsTheft },
    { name: "Satisfaction note / delivery", need: !lossIsTheft },
    { name: "Non-traceable report (police)", need: lossIsTheft },
    { name: "Original keys & Form 28/29/30", need: lossIsTheft },
  ].filter((d) => d.need);
  // which docs are still pending, by stage
  const pendingSet = new Set();
  if (row.stage === "Documents pending" && row.pendingWith === "Insured") {
    const na = row.nextAction.toLowerCase();
    if (na.includes("dl")) pendingSet.add("Driving licence");
    if (na.includes("claim form")) pendingSet.add("Claim form (signed)");
    if (na.includes("rc")) pendingSet.add("RC copy");
    if (na.includes("kyc")) pendingSet.add("KYC – PAN / Aadhaar");
    if (na.includes("cheque") || na.includes("bank")) pendingSet.add("Cancelled cheque / bank details");
    if (na.includes("fir") || na.includes("police")) pendingSet.add("FIR / police report");
    if (na.includes("fire")) pendingSet.add("Fire brigade report");
    if (pendingSet.size === 0) pendingSet.add("Driving licence");
  }
  if (row.stage === "Documents pending" && row.pendingWith === "Garage / dealer") {
    pendingSet.add(row.nextAction.toLowerCase().includes("pre-invoice") ? "Garage estimate" : "Final invoice");
  }
  const laterDocs = {
    "Survey report": 3,
    "Final invoice": 6,
    "Satisfaction note / delivery": 6,
    "Non-traceable report (police)": 7,
    "Original keys & Form 28/29/30": 7,
  };
  const documents = docDefs.map((d, i) => {
    let status;
    if (pendingSet.has(d.name)) status = "Pending";
    else if (laterDocs[d.name] != null && step < laterDocs[d.name]) status = "Not yet due";
    else if (isNbnr && i > 1) status = "Not yet due";
    else status = "Received";
    const receivedOn = status === "Received" ? addDays(row.regDate, Math.min(row.ageDays, Math.floor(r() * 6))) : null;
    return {
      name: d.name,
      status,
      receivedOn,
      requestedOn: status === "Pending" ? addDays(row.regDate, Math.max(1, row.ageDays - 9)) : null,
      reminders: status === "Pending" ? 1 + Math.floor(r() * 3) : 0,
      source: status === "Received" ? pick(r, ["Insured (email)", "Garage upload", "Branch scan", "Surveyor upload"]) : null,
    };
  });

  /* ---- reserve history ---- */
  const initialReserve = round(row.reserve * (0.6 + r() * 0.3), 500);
  const reserveHistory = [
    { date: row.regDate, type: "Initial reserve", amount: initialReserve, by: "System (auto)", reason: "Standard reserve by product & loss type" },
  ];
  if (step >= 3) {
    reserveHistory.push({
      date: addDays(row.regDate, 3),
      type: "Revision",
      amount: row.reserve,
      by: surveyor ? surveyor.name : "Claims handler",
      reason: "Revised to net liability after assessment",
    });
  }
  const payments = row.closure?.type === "Paid"
    ? [{ date: row.closure.closedOn, payee: row.closure.payee, mode: "NEFT", amount: row.closure.paid, status: `Paid · UTR ${row.closure.utr}` }]
    : row.stage === "Payment"
      ? [{ date: addDays(TODAY_LOCAL, -1), payee: garage?.name || row.insured, mode: "NEFT", amount: netLiability ?? row.reserve, status: "Sent to Finance" }]
      : [];

  /* ---- timeline / audit ---- */
  let decision = null; // approval routing & decision (set below for claims past assessment)
  const t = [];
  const push = (dayOffset, time, event, by, detail) =>
    t.push({ date: addDays(row.regDate, dayOffset), time, event, by, detail });
  push(0, lossTime < "20:00" ? "21:10" : "09:40", "Claim intimated", loss.intimationChannel, `Loss on ${new Date(row.lossDate + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} · ${loss.place}`);
  if (isNbnr) {
    push(0, "21:11", "Parked as NBNR", "System (auto)", row.nextAction);
  } else {
    push(0, "21:11", "Policy & coverage validated", "System (auto)", "Policy in force · OD cover available");
    push(0, "21:11", "Claim registered", "System (auto)", `Claim no ${row.claimNo} · initial reserve ₹${initialReserve.toLocaleString("en-IN")}`);
    push(0, "21:12", "Assigned to handler", "System (auto)", "Karthik Subramanian · Chennai");
  }
  if (surveyor && !ips) push(0, "10:05", "Allocated for survey", "System", `${surveyor.name} – claims handler and in-house surveyor (${surveyor.licence})`);
  if (step >= 2 && surveyor && ips) push(1, "10:05", "Surveyor appointed", "Karthik Subramanian", `${surveyor.name} (${surveyor.licence}) – external surveyor (IPS)`);
  if (step >= 3 && surveyor) push(3, "15:30", "Survey completed", surveyor.name, `Estimate ₹${estimate.toLocaleString("en-IN")} · photos uploaded`);
  if (step >= 3) push(3, "16:10", "Reserve revised", surveyor ? surveyor.name : "Karthik Subramanian", `₹${row.reserve.toLocaleString("en-IN")}`);
  documents
    .filter((d) => d.status === "Pending")
    .forEach((d) => push(Math.max(1, row.ageDays - 9), "11:20", "Document requested", "Karthik Subramanian", `${d.name} · ${d.reminders} reminder(s) sent`));
  // decision within the IRDAI 7 days of the survey report (survey on day 3): approval day 4, DO day 5
  // Authority matrix (catalogue 114, 115): within the handler's limit the handler decides; above it the
  // claim goes to the Claims Manager, above the manager's limit to the Zonal Claims Head
  if (step >= 5) {
    const amt = netLiability ?? row.reserve;
    const referred = amt <= HANDLER_AUTHORITY && step === 5 && /approver|manager/i.test(row.pendingWith);
    const needsApproval = amt > HANDLER_AUTHORITY || referred;
    const level = amt > MANAGER_AUTHORITY ? "Zonal Claims Head" : needsApproval ? "Claims Manager" : "Claims Handler";
    decision = {
      amount: amt,
      needsApproval,
      referred,
      level,
      approver: level === "Zonal Claims Head" ? "R. Venkatesh" : level === "Claims Manager" ? "Priya Raghavan" : "Karthik Subramanian",
      kind: lossIsTheft ? "theft" : row.lossType === "Total loss / CTL" ? "ctl" : "repair",
    };
    if (needsApproval) push(4, "12:45", "Sent for approval", "Karthik Subramanian", `Net liability ₹${amt.toLocaleString("en-IN")} · to ${decision.approver} (${level})`);
    if (step >= 6) {
      const by = `${decision.approver} · ${level}${needsApproval ? "" : " (within own authority)"}`;
      if (decision.kind === "repair") push(5, "17:00", "Repair authorised", by, `Delivery order issued to ${garage?.name.split(",")[0] || "garage"} · ₹${amt.toLocaleString("en-IN")}`);
      else push(5, "17:00", "Approved", by, decision.kind === "ctl" ? `Total loss – net of salvage · ₹${amt.toLocaleString("en-IN")}` : `Theft – IDV less deductible · ₹${amt.toLocaleString("en-IN")}`);
    }
  }
  if (step >= 7) push(Math.max(6, row.ageDays - 1), "11:00", "Payment requested", "Karthik Subramanian", `NEFT to ${garage?.name || row.insured}`);
  // calls, reminders and notes – the Notes tab of the Claim 360 Activity drawer
  const upto = (d) => Math.max(0, Math.min(d, row.ageDays));
  if (!isNbnr && row.ageDays >= 1)
    push(upto(1), "11:20", "Call logged", "Karthik Subramanian", `Spoke to ${row.insured} – vehicle at ${garage?.name || "the garage"}; photos to come on WhatsApp`);
  if (row.pendingWith === "Insured" || row.stage === "Documents pending") {
    push(upto(3), "10:05", "Reminder sent", "System (auto)", `SMS & email to the insured – ${row.nextAction.replace(/^follow up\s*/i, "")}`);
    if (row.ageDays >= 5) push(upto(5), "16:30", "Note added", "Karthik Subramanian", "Insured says the driver has the DL; will upload by tomorrow");
  }
  if (isNbnr) push(upto(1), "12:15", "Note added", "Karthik Subramanian", "Asked PAS to confirm premium realisation before registration");
  row.flags.forEach((f) => push(1, "09:00", `Flag raised: ${f}`, "System (rules)", f === "Fraud flag" ? "Theft within 30 days of policy inception" : f));
  if (row.closure) {
    const c = row.closure;
    t.push({
      date: c.closedOn,
      time: "16:40",
      event: c.type === "Paid" ? "Claim closed – settled" : `Claim closed – ${c.type.toLowerCase()}`,
      by: c.type === "Paid" ? "System (auto)" : c.approvedBy ? `Karthik Subramanian · approved by ${c.approvedBy}` : "Karthik Subramanian",
      detail: c.type === "Paid" ? `Paid ₹${c.paid.toLocaleString("en-IN")} to ${c.payee} · UTR ${c.utr} · reserve released to ₹0` : `${c.reason}${c.by ? ` · request by ${c.by}` : ""} · reserve released to ₹0`,
    });
  }
  t.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));

  /* ---- red flags / checks ---- */
  const checks = [
    { label: "Policy in force on loss date", ok: isNbnr ? "pending" : true, note: isNbnr ? "Awaiting PAS confirmation" : "Yes" },
    { label: "Own Damage cover available", ok: true, note: "Comprehensive" },
    { label: "Duplicate claim check", ok: true, note: "No duplicate found" },
    {
      label: "Intimation within 7 days",
      ok: loss.intimationDelayDays <= 7,
      note: `${loss.intimationDelayDays} day(s) after loss`,
    },
    { label: "Driving licence valid", ok: driver ? true : null, note: driver ? `Valid till ${new Date(driver.dlValidTill + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}` : "Not applicable" },
    // ok: true = passed · false = failed · "pending" = waiting for confirmation · null = not applicable
    { label: "Fraud rules", ok: !row.flags.includes("Fraud flag"), note: row.flags.includes("Fraud flag") ? "Red flag – referred to SIU" : "No red flags" },
  ];

  /* ---- Claim 360 profile: extra fields for the sectioned claim view ----
     Drawn from a separate seed so every other demo value above stays exactly the same. */
  const x = rng(seedOf(claimNo + "|360"));
  const hhmm = (h0, span) => `${String(h0 + Math.floor(x() * span)).padStart(2, "0")}:${String(Math.floor(x() * 60)).padStart(2, "0")}`;
  const rollover = x() > 0.3;
  const breakIn = !rollover && x() > 0.5;
  const [make, ...modelParts] = row.vehicle.split(" ");
  const regYear = Math.min(year + (x() > 0.6 ? 1 : 0), 2026);
  const firstEvent = t[t.length - 1];
  const tpInvolved = loss.tpInvolved;
  const profile = {
    policy: {
      startTime: rollover ? "00:00" : hhmm(9, 9), // fresh / break-in policies start at issue time
      endTime: "23:59",
      ncbStatus: policy.ncb === "0%" ? "Not applicable" : "Applicable",
      sec64VB: isNbnr ? "Pending" : "Confirmed", // premium received before risk – Section 64VB, Insurance Act
      rollover: rollover ? "Yes" : "No",
      breakIn: breakIn ? "Yes" : "No",
      vir: breakIn, // break-in → vehicle inspection report (VIR) before cover
      uwDocsMissing: breakIn && x() > 0.4,
    },
    insured: {
      nameAsPerDoc: row.insured.toUpperCase(),
      city: "Chennai",
      // KYC already received in the approval file → verified (the roll is kept so other values don't move)
      kyc: x() > 0.25 || ap?.docs?.some((d) => /^KYC/.test(d.name) && d.ok) ? "Verified" : "Not verified",
    },
    vehicle: {
      make,
      model: modelParts.join(" "),
      regDate: `${regYear}-${String(1 + Math.floor(x() * 12)).padStart(2, "0")}-${String(1 + Math.floor(x() * 28)).padStart(2, "0")}`,
      owners: x() > 0.8 ? 2 : 1,
    },
    loss: {
      intimationTime: firstEvent?.time || "10:00",
      parked: driver ? "No" : "Yes",
    },
    driver: driver
      ? {
          dob: `${1965 + Math.floor(x() * 35)}-${String(1 + Math.floor(x() * 12)).padStart(2, "0")}-${String(1 + Math.floor(x() * 28)).padStart(2, "0")}`,
        }
      : null,
    tp: {
      policeMode: loss.policeReport === "FIR registered" ? "FIR" : tpInvolved ? "GD entry (general diary)" : "Not reported",
      firAvailable: loss.policeReport === "FIR registered" ? "Yes" : "No",
      // rear-ended = the other driver is at fault → recovery (subrogation) from the TP insurer
      subrogation: tpInvolved && (TP_AT_FAULT.test(loss.cause) || x() > 0.4) ? "Yes – TP vehicle at fault" : "No",
    },
    survey: surveyor
      ? {
          type: step >= 3 ? "Final" : ips ? "Spot" : "Final",
          allottedTime: hhmm(10, 7),
          surveyTime: step >= 3 ? hhmm(10, 7) : null,
          reportOn: step >= 3 ? addDays(row.regDate, 3) : null,
          reportTime: step >= 3 ? hhmm(15, 4) : null,
        }
      : null,
    repairer: garage
      ? {
          code: `GAR-CHN-${String(100 + Math.floor(x() * 900))}`,
          state: "Tamil Nadu",
          type: garage.type.startsWith("Dealer") ? "Dealer" : "Multi-brand",
          network: garage.type.includes("network") ? "Network (cashless)" : "Non-network",
          gstin: `33AAB${"CFHJK"[Math.floor(x() * 5)]}${String(1000 + Math.floor(x() * 8999))}R1Z${Math.floor(x() * 9)}`,
          eInvoice: x() > 0.3 ? "Yes" : "No",
        }
      : null,
  };

  return withKnownDetails(claimNo, {
    ...row,
    step, // detailed internal step
    profile,
    lifecycle: STAGE_TO_STEP[row.stage] ?? { step: 0, note: "" }, // 5-stage stepper position
    contact: (() => {
      const m = mobileOf(r, claimNo); // drawn here so every other demo value stays the same
      return { mobile: m.masked, mobileFull: m.full, email: `${row.insured.split(" ").pop().toLowerCase()}.***@gmail.com` };
    })(),
    policy,
    vehicle,
    driver,
    loss,
    garage,
    survey,
    decision,
    documents,
    reserveHistory,
    payments,
    closure: row.closure || null,
    timeline: t,
    checks,
  });
}