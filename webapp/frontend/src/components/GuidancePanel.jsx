/* Instruction panel with optional explanation, speech replay, and user-requested help. */

export default function GuidancePanel({ s, feedback, hintReady, reviewed, onHint, onReplay }) {
  const showExp = s && s.condition === "C" && s.explanation;

  return (
    <aside className="guidance w-[22rem] shrink-0 flex flex-col gap-4">
      <div className="bg-white/85 backdrop-blur rounded-2xl border border-slate-200 shadow-lg p-6">
        <h2 className="text-lg font-bold text-ink mb-3">Instructions</h2>
        <p className="text-sm font-semibold text-accentdeep mb-1">
          {s ? `Step ${s.step_index + 1} / ${s.total_steps}` : ""}
        </p>
        <p className="text-ink leading-snug">{s ? s.instruction : ""}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={onReplay} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-ink hover:bg-slate-50">
            Replay voice
          </button>
          <button onClick={onHint} className="rounded-lg bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold px-4 py-2 text-sm transition-colors">
            I need help — show me
          </button>
        </div>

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

      </div>
    </aside>
  );
}
