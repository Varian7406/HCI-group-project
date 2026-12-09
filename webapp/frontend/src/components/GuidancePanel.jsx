/* The instruction side panel: step text, condition-C explanation, feedback,
 * the step-based recovery hint, the reviewed-previous box, and the
 * static-charge meter (the secondary task; Space discharges). */

export default function GuidancePanel({ s, feedback, hintReady, reviewed, onHint, onDischarge }) {
  const sec = (s && s.secondary) || {};
  const pct = Math.round((sec.value || 0) * 100);
  const showExp = s && s.condition === "C" && s.explanation;
  const urgent = pct >= 75;

  return (
    <aside className="guidance w-[23rem] shrink-0 flex flex-col gap-3.5 min-h-0 overflow-y-auto">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <div className="mb-2.5 flex items-baseline justify-between">
          <p className="eyebrow">Instructions</p>
          <p className="tabular text-sm font-bold text-accentdeep">
            {s ? `${s.step_index + 1} / ${s.total_steps}` : ""}
          </p>
        </div>
        <p className="text-lg font-semibold leading-snug text-ink">{s ? s.instruction : ""}</p>

        {showExp && (
          <p className="mt-3 border-t border-slate-200 pt-3 text-sm leading-relaxed text-muted">
            {s.explanation}
          </p>
        )}

        {reviewed && (
          <p className="mt-3 border-t border-slate-200 pt-3 text-sm leading-relaxed text-muted">
            <strong className="text-ink">Previous step:</strong> {reviewed}
          </p>
        )}

        {feedback && (
          <p
            role="status"
            className={
              "mt-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold " +
              (feedback.kind === "ok"
                ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                : feedback.kind === "error"
                  ? "border border-red-200 bg-red-50 text-red-700"
                  : "border border-sky-200 bg-sky-50 text-sky-900")
            }
          >
            {feedback.text}
          </p>
        )}

        {hintReady && (
          <button
            onClick={onHint}
            className="mt-3 w-full rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-amber-950 transition-colors hover:bg-amber-300"
          >
            Show me
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <div className="mb-2 flex items-center justify-between">
          <p className="eyebrow">Static charge</p>
          <p className={"tabular text-sm font-bold " + (urgent ? "text-red-600" : "text-ink")}>{pct}%</p>
        </div>

        {sec.full && (
          <p role="alert" className="charge-critical mb-2 text-sm font-bold text-red-700">
            CRITICAL — discharge NOW or the PC overheats.
          </p>
        )}

        <div className="mb-3 h-3.5 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
          <div
            id="charge-fill"
            className={
              "h-full rounded-full transition-[width] duration-200 " +
              (sec.full
                ? "charge-full bg-gradient-to-r from-amber-400 to-red-500"
                : "bg-gradient-to-r from-sky-400 to-accent")
            }
            style={{ width: `${pct}%` }}
          />
        </div>

        <button
          type="button"
          onClick={onDischarge}
          className="mb-2 w-full rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-bold text-sky-900 transition-colors hover:bg-sky-100"
        >
          Discharge static
          <kbd className="ml-2">Space</kbd>
        </button>

        <p className="text-xs leading-relaxed text-muted">
          {sec.opportunities > 0
            ? `Cleared ${sec.corrections || 0} of ${sec.opportunities} charge events.`
            : "Bring the charge back down before the meter fills."}
        </p>
      </div>
    </aside>
  );
}
