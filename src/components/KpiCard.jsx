// src/components/KpiCard.jsx
// KPI card for the Claims Manager dashboard (reference: TL dashboard cards, in our style):
//   LABEL (small capitals)
//   [icon] 25            ← big number, icon in the card's colour
//   one line on what it means / what to do
// Clickable cards open the list behind them (keyboard: Tab + Enter).

export default function KpiCard({ label, value, sub, Icon, tone = "slate", valueCls = "text-[#0B1F3A]", onClick, title }) {
  const ICON = { red: "text-red-600", amber: "text-amber-600", teal: "text-teal-700", violet: "text-violet-600", sky: "text-sky-700", emerald: "text-emerald-600", slate: "text-slate-600", indigo: "text-indigo-700" };
  const body = (
    <>
      <span className="block truncate text-[11.5px] font-semibold uppercase tracking-[0.06em] text-slate-700">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        {Icon && <Icon className={`h-[22px] w-[22px] flex-none ${ICON[tone]}`} strokeWidth={2.2} aria-hidden="true" />}
        <span className={`truncate text-[26px] font-bold leading-8 tabular-nums ${valueCls}`}>{value}</span>
      </span>
      <span className="mt-0.5 block truncate text-[12.5px] text-slate-600" title={typeof sub === "string" ? sub : undefined}>
        {sub}
      </span>
    </>
  );
  const cls = "min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
  return onClick ? (
    <button type="button" onClick={onClick} title={title} className={`${cls} transition hover:border-teal-600/50 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40`}>
      {body}
    </button>
  ) : (
    <div className={cls} title={title}>
      {body}
    </div>
  );
}