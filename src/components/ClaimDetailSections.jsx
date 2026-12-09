// src/components/ClaimDetailSections.jsx
// Claim 360 → "Claim details": the whole claim on one page, section by section (Policy, Insured,
// Vehicle, Loss, Driver, Third party, Survey, Assessment, Repairer). Each section is a three-column
// label / value grid (middle column tinted) with "View more" for the less-used fields and, in edit
// mode, "Edit". Alerts that need attention before settlement show as strips at the top.
// Catalogue: 6 (policy & coverage), 8 (vehicle), 9–10 (loss & driver), 33–48 (survey),
// 57–62 (repairer), 160 (single claim view).

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ExternalLink, Maximize2, Pencil, X } from "lucide-react";

const dt = (iso) =>
  iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "–";
const tm = (hhmm) => {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const dtm = (iso, hhmm) => (iso ? `${dt(iso)}${hhmm ? `, ${tm(hhmm)}` : ""}` : "–");
const inr = (n) => (n == null ? "–" : "₹" + Number(n).toLocaleString("en-IN"));

const TONE = { red: "text-red-700", amber: "text-amber-800", green: "text-emerald-700" };

// fields shown before "View more" – the same in every card, so the paired cards are the same size
const SHOW_FIRST = 4;

/** "View more" pop-up: every field of the section in three columns – label on the left, value on the right,
 *  middle column tinted (reference: policy details pop-up). Esc, the × or a click outside closes it. */
function DetailsDialog({ title, fields, onClose }) {
  const box = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    box.current?.focus();
    const key = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = scroll;
      prev?.focus?.();
    };
  }, [onClose]);
  // fill column by column (top to bottom), like the reference
  const per = Math.ceil(fields.length / 3);
  const cols = [0, 1, 2].map((i) => fields.slice(i * per, (i + 1) * per));
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-[6vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {/* same chrome as the other Smart Claims dialogs: white, navy title with the teal bar, slate dividers */}
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dd-title" className="relative flex w-full max-w-[1100px] flex-col overflow-hidden rounded-xl bg-white shadow-[0_24px_60px_rgba(11,31,58,0.3)] focus:outline-none">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <h2 id="dd-title" className="flex items-center gap-2 text-[15px] font-semibold text-[#0B1F3A]">
            <span className="h-4 w-[3px] rounded-full bg-teal-600" aria-hidden="true" />
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 flex-none place-items-center rounded-md text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3">
          {cols.map((col, ci) => (
            <dl key={ci} className={`px-5 py-2.5 ${ci === 1 ? "bg-slate-50/80 md:border-x md:border-slate-200" : ""}`}>
              {col.map(([k, v, opt = {}]) => (
                <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-start gap-4 border-b border-slate-100 py-2 last:border-0">
                  <dt className="text-[12.5px] leading-5 text-slate-500">{k}</dt>
                  <dd title={opt.title} className={`text-right text-[13px] font-semibold leading-5 [overflow-wrap:anywhere] ${opt.tone ? TONE[opt.tone] : "text-[#0B1F3A]"} ${opt.mono ? "tabular-nums" : ""}`}>
                    {v ?? "–"}
                  </dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
        <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-2.5">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-[13px] font-semibold text-slate-700 hover:bg-slate-50">
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** One section: header (title + links) and the label / value grid. The first SHOW_FIRST fields show; View more opens all of them in a pop-up. */
function Section({ title, items, more = [], links = [], onEdit, empty, limit = SHOW_FIRST }) {
  const [open, setOpen] = useState(false);
  const all = [...items, ...more].filter(Boolean);
  const close = useCallback(() => setOpen(false), []);
  const shown = all.slice(0, limit);
  const hidden = all.length - Math.min(limit, all.length);
  const id = `cd-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    // one card per area; heading with a short teal bar, links on the right, fields underneath
    <section aria-labelledby={id} className="@container h-full overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-1.5">
        <h3 id={id} className="flex items-center gap-2 text-[13.5px] font-semibold text-[#0B1F3A]">
          <span className="h-4 w-[3px] rounded-full bg-teal-600" aria-hidden="true" />
          {title}
        </h3>
        <div className="flex flex-wrap items-center gap-3 text-[12px] font-medium">
          {links.map((l) => (
            <button key={l.label} type="button" onClick={l.onClick} title={l.title} className="inline-flex items-center gap-1 text-teal-700 hover:underline">
              {l.label}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}
          {onEdit && (
            <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 text-teal-700 hover:underline">
              <Pencil className="h-3 w-3" aria-hidden="true" />
              Edit
            </button>
          )}
          {hidden > 0 && (
            <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="inline-flex items-center gap-1 text-teal-700 hover:underline">
              View more
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <div id={`${id}-grid`}>
        {empty ? (
          <p className="px-3 py-3 text-[12.5px] text-slate-500">{empty}</p>
        ) : (
          // label and value side by side on one line ("parallel"), three pairs to a row on a wide screen
          // label above value in two columns (three on a full-width card): values get the whole column, so nothing is cut off with "…"
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-4 py-3 @4xl:grid-cols-3">
            {shown.map(([k, v, opt = {}]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[11.5px] leading-4 text-slate-500">{k}</dt>
                <dd title={opt.title} className={`mt-0.5 break-words text-[13px] font-medium leading-[18px] [overflow-wrap:anywhere] ${opt.tone ? TONE[opt.tone] : "text-slate-900"} ${opt.mono ? "tabular-nums" : ""}`}>{v ?? "–"}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {open && <DetailsDialog title={title} fields={all} onClose={close} />}
    </section>
  );
}

export default function ClaimDetailSections({ c, editMode, onSoon }) {
  const p = c.profile;
  const edit = (what) => (editMode ? () => onSoon(`Edit ${what}`) : undefined);
  const sv = c.survey.surveyor;
  const ips = sv && /IPS|panel/i.test(sv.type || "");

  // things to sort out before the claim can be settled
  const alerts = [
    p.policy.uwDocsMissing && "Underwriting documents not available – break-in policy, vehicle inspection report (VIR) not on file",
    c.stage === "NBNR" && "Policy under verification – premium realisation (Section 64VB) not yet confirmed by PAS",
    p.insured.kyc !== "Verified" && "KYC not verified – complete before any payment is released",
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-3">
      {alerts.map((a) => (
        <p key={a} role="note" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-[12px] font-medium text-red-800">
          <AlertTriangle className="mt-px h-3.5 w-3.5 flex-none" aria-hidden="true" />
          {a}
        </p>
      ))}

      {/* Policy and Insured side by side – both short, read together when checking cover */}
      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
      <Section
        title="Policy details"
        links={[
          ...(p.policy.vir ? [{ label: "View VIR", title: "Vehicle inspection report (break-in)", onClick: () => onSoon("Vehicle inspection report") }] : []),
          { label: "IIB", title: "Claim history from Insurance Information Bureau", onClick: () => onSoon("IIB claim history") },
        ]}
        items={[
          ["Policy number", c.policy.policyNo, { mono: true }],
          ["Policy period", `${dt(c.policy.periodFrom)} – ${dt(c.policy.periodTo)}`, { title: `${dtm(c.policy.periodFrom, p.policy.startTime)} to ${dtm(c.policy.periodTo, p.policy.endTime)}` }],
          ["IDV", inr(c.policy.idv)],
          ["NCB status", p.policy.ncbStatus],
          ["NCB %", c.policy.ncb],
          ["64VB status", p.policy.sec64VB, { tone: p.policy.sec64VB === "Confirmed" ? "green" : "amber" }],
          ["Roll over policy", p.policy.rollover],
          ["Break in insurance", p.policy.breakIn, { tone: p.policy.breakIn === "Yes" ? "amber" : undefined }],
          ["Product", c.policy.product],
        ]}
        more={[
          ["Policy status", c.policy.status],
          ["Premium realised", c.policy.premiumRealised],
          ["Business channel", c.policy.channel],
          ["Deductibles", `Compulsory ${inr(c.policy.compulsoryDeductible)} · Voluntary ${inr(c.policy.voluntaryDeductible)}`],
          ["Add-on covers", c.policy.addOns.join(", ")],
          ["Financier (hypothecation)", c.policy.financier ?? "None"],
          ["Previous claims on vehicle", c.policy.previousClaims],
        ]}
      />

      <Section
        title="Insured details"
        onEdit={edit("insured details")}
        items={[
          ["Name (policy)", c.insured],
          ["Name (KYC doc)", p.insured.nameAsPerDoc],
          ["Mobile number", c.contact.mobile],
          ["Email ID", c.contact.email],
          ["City", p.insured.city],
          ["KYC status", p.insured.kyc, { tone: p.insured.kyc === "Verified" ? "green" : "red" }],
        ]}
      />
      </div>

      {/* Vehicle and Loss side by side – read together to check the damage fits the accident */}
      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
      <Section
        title="Vehicle details"
        onEdit={edit("vehicle details")}
        items={[
          ["Vehicle number", c.vehicle.regNo, { mono: true }],
          ["Engine number", c.vehicle.engine, { mono: true }],
          ["Chassis number", c.vehicle.chassis, { mono: true }],
          ["Make", p.vehicle.make],
          ["Model", p.vehicle.model],
          ["Registration date", dt(p.vehicle.regDate)],
          ["No. of owners", p.vehicle.owners],
        ]}
        more={[
          ["Year of manufacture", c.vehicle.yearOfMfg],
          ["Fuel · cc", `${c.vehicle.fuel} · ${c.vehicle.cc} cc`],
          ["Usage", c.vehicle.usage],
          ["Odometer", `${c.vehicle.odometer.toLocaleString("en-IN")} km`],
        ]}
      />

      <Section
        title="Loss details"
        onEdit={edit("loss details")}
        items={[
          ["Date of loss", dtm(c.loss.date, c.loss.time)],
          ["Intimation date", dtm(c.loss.intimatedOn, p.loss.intimationTime)],
          ["Loss location", c.loss.place],
          ["Loss type", c.lossType],
          ["Nature of loss", c.loss.cause],
          ["Is vehicle parked", p.loss.parked],
        ]}
        more={[
          ["Intimated via", c.loss.intimationChannel],
          ["Intimation delay", `${c.loss.intimationDelayDays} day(s)`, { tone: c.loss.intimationDelayDays > 7 ? "amber" : undefined }],
          ["Vehicle now at", c.loss.vehicleLocation],
          c.loss.catEvent && ["Catastrophe (CAT) event", c.loss.catEvent],
        ]}
      />
      </div>

      {/* Driver and Surveyor side by side */}
      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
      <Section
        title="Driver details"
        onEdit={c.driver ? edit("driver details") : undefined}
        empty={!c.driver && "Not applicable – vehicle was parked / not being driven at the time of loss."}
        items={
          c.driver
            ? [
                ["Driver name", c.driver.name],
                ["Date of birth", dt(p.driver.dob)],
                ["DL number", c.driver.dlNo, { mono: true }],
                ["Class of vehicle", c.driver.dlClass],
                ["DL valid till", dt(c.driver.dlValidTill), { tone: c.driver.dlValidTill < c.loss.date ? "red" : undefined }],
              ]
            : []
        }
      />

      <Section
        title="Survey details"
        empty={
          !sv &&
          (c.stage === "NBNR"
            ? "Survey starts after the claim is registered."
            : "External surveyor (IPS) not appointed yet – CAT / theft / total loss claims need one.")
        }
        items={
          sv
            ? [
                ["Type of survey", p.survey.type],
                ["Surveyor name", sv.name],
                ["Classification", ips ? "External surveyor (IPS)" : "In-house – claims handler"],
                ["Allotted on", dtm(c.survey.appointedOn || c.regDate, p.survey.allottedTime)],
                ["Surveyed on", c.survey.surveyDoneOn ? dtm(c.survey.surveyDoneOn, p.survey.surveyTime) : "Pending"],
                ["Report submitted", p.survey.reportOn ? dtm(p.survey.reportOn, p.survey.reportTime) : "Pending"],
              ]
            : []
        }
        more={
          sv
            ? [
                ["IRDAI licence no", sv.licence, { mono: true }],
                ["Survey mode", c.survey.surveyType],
                ["Garage estimate", inr(c.survey.estimate)],
              ]
            : []
        }
      />
      </div>

      {/* Third party and Repairer side by side */}
      <div className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
      <Section
        title="Third party details"
        onEdit={edit("third party details")}
        items={[
          ["TP involved", c.loss.tpInvolved ? "Yes – passed to TP claims" : "No"],
          ["Police complaint", p.tp.policeMode],
          ["FIR / GD available", p.tp.firAvailable],
          ["Subrogation", p.tp.subrogation, { tone: p.tp.subrogation.startsWith("Yes") ? "green" : undefined }],
        ]}
      />

      <Section
        title="Repairer details"
        onEdit={c.garage ? edit("repairer details") : undefined}
        empty={!c.garage && "No repairer – theft claim (vehicle not traced)."}
        items={
          c.garage
            ? [
                ["Repairer name", c.garage.name.split(",")[0]],
                ["City / State", `${c.garage.city} / ${p.repairer.state}`],
                ["Repairer type", p.repairer.type],
                ["Repairer code", p.repairer.code, { mono: true }],
                ["Party type", "Repairer"],
                ["Address", `${c.garage.name.split(",")[1]?.trim() || ""}, ${c.garage.city}`],
                ["E-invoice", p.repairer.eInvoice],
                ["Network", p.repairer.network],
                ["GSTIN", p.repairer.gstin, { mono: true }],
              ]
            : []
        }
      />
      </div>


      {c.survey.assessed != null && (
        <Section
          title="Assessment details"
          limit={99}
          items={[
            ["Garage estimate", inr(c.survey.estimate)],
            ["Assessed loss", inr(c.survey.assessed)],
            ["Depreciation", c.survey.zeroDep ? "Nil – zero depreciation" : inr(c.survey.depreciation)],
            ["Salvage value", inr(c.survey.salvage)],
            ["Deductible", inr(c.survey.deductible)],
            ["Net liability (approx.)", inr(c.survey.netLiability), { tone: "green" }],
          ]}
        />
      )}

    </div>
  );
}