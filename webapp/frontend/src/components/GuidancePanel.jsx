/* The instruction side panel: step text, condition-C explanation, feedback,
 * the step-based recovery hint, the reviewed-previous box, and the
 * static-charge meter (the secondary task; Space discharges). */

export default function GuidancePanel({ s, feedback, hintReady, reviewed, onHint }) {
  const sec = (s && s.secondary) || {};
  const pct = Math.round((sec.value || 0) * 100);
  const showExp = s && s.condition === "C" && s.explanation;

  return (
    <aside className="guidance w-[22rem] shrink-0 flex flex-col gap-4">
      <div className="bg-white/85 backdrop-blur rounded-2xl border border-slate-200 shadow-lg p-6">
        <h2 className="text-lg font-bold text-ink mb-3">Instructions</h2>
        <p className="text-sm font-semibold text-accentdeep mb-1">
          {s ? `Step ${s.step_index + 1} / ${s.total_steps}` : ""}
        </p>
        <p className="text-ink leading-snug">{s ? s.instruction : ""}</p>

        {showExp && (
          <p className="mt-3 pt-3 border-t border-slate-200 text-sm text-muted leading-relaxed">
            {s.explanation}
          </p>
        )}

        {reviewed && (
          <p className="mt-3 pt-3 border-t border-slate-200 text-sm text-muted">
            <strong className="text-ink">Previous step:</strong> {reviewed}
          </p>
        )}

        {feedback && (
          <p
            role="status"
            className={
              "mt-3 rounded-lg px-3 py-2 text-sm font-semibold " +
              (feedback.kind === "ok"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : feedback.kind === "error"
                  ? "bg-red-50 text-red-700 border border-red-200"
                  : "bg-sky-50 text-sky-800 border border-sky-200")
            }
          >
            {feedback.text}
          </p>
        )}

        {hintReady && (
          <button
            onClick={onHint}
            className="mt-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold px-4 py-2 text-sm transition-colors"
          >
            Show me
          </button>
        )}
      </div>

      <div className="bg-white/85 backdrop-blur rounded-2xl border border-slate-200 shadow-lg p-6">
        <p className="text-sm text-muted mb-2">
          Static charge — press <kbd className="font-mono rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-xs">Space</kbd>{" "}
          to discharge
          {sec.opportunities > 0 && (
            <span> — cleared {sec.corrections || 0}/{sec.opportunities}</span>
          )}
        </p>
        <div className="h-4 rounded-full bg-slate-200 border border-slate-300 overflow-hidden">
          <div
            id="charge-fill"
            className={`h-full rounded-full transition-[width] duration-200 ${
              sec.full ? "charge-full bg-gradient-to-r from-amber-400 to-red-500" : "bg-gradient-to-r from-sky-300 to-accent"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </aside>
  );
}
