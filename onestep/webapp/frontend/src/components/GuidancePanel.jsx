/* The instruction side panel.
 *
 * Conditions B and C: the current step's text (C adds the explanation).
 * Condition A: a scrollable PICTURED MANUAL - the whole step list with a
 * locator diagram per step, the current step emphasised. A gets no live
 * overlay anywhere, so the manual has to be readable on its own.
 *
 * Both show the feedback line, the recovery hint and the static-charge
 * meter (the secondary task; Space or the wrist strap discharges).  *
 * Shows the current step. A gets a manual, B gets an overlay, C gets the
 * overlay plus the explanation. Same steps, three levels of hand-holding.
*/
import { useEffect, useRef } from "react";
import LocatorDiagram from "./LocatorDiagram.jsx";

function Feedback({ feedback }) {
  if (!feedback) return null;
  return (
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
  );
}

function HintButton({ hintReady, onHint }) {
  if (!hintReady) return null;
  return (
    <button
      onClick={onHint}
      className="mt-3 w-full rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-amber-950 transition-colors hover:bg-amber-300"
    >
      Show me
    </button>
  );
}

/* What "Review" shows: the step before the current one, in a callout that
 * can be dismissed (and goes away by itself when the step changes).  On the
 * first step it says there is nothing to review, so the button never looks
 * dead. */
export function ReviewCallout({ reviewed, onClose }) {
  if (!reviewed) return null;
  return (
    <div role="status" className="review-callout mt-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="eyebrow">
          {reviewed.first ? "Review" : `Previous step${reviewed.number ? ` · ${reviewed.number}` : ""}`}
        </p>
        <button type="button" onClick={onClose}
          className="rounded-md px-2 text-xs font-bold text-accentdeep hover:underline">
          Dismiss
        </button>
      </div>
      <p className="mt-1 text-sm font-semibold leading-snug text-ink">
        {reviewed.first
          ? "This is the first step, so there is no earlier step to review yet."
          : reviewed.text}
      </p>
    </div>
  );
}

export function PicturedManual({ s, feedback, hintReady, reviewed, onCloseReview, onHint }) {
  const curRef = useRef(null);
  const listRef = useRef(null);
  // Review also brings the previous step into view in the manual
  useEffect(() => {
    if (!reviewed || !reviewed.stepId || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-step-id="${reviewed.stepId}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [reviewed]);
  useEffect(() => {
    const el = curRef.current;
    // no smooth scrolling: it is motion, and reduce-motion users opted out
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [s.step_index]);

  // Which steps are finished and which may be done right now.  The server
  // sends both (steps can be done in ANY order when that option is on); fall
  // back to the pointer for payloads that do not.
  const ids = s.manual.map((m) => m.id);
  const done = new Set(Array.isArray(s.done_step_ids) ? s.done_step_ids : ids.slice(0, s.step_index));
  const avail = new Set(
    Array.isArray(s.available_step_ids) && s.available_step_ids.length
      ? s.available_step_ids
      : [ids[s.step_index]],
  );
  const anyOrder = !!(s.options && s.options.unordered_steps);
  const several = [...avail].filter((id) => !done.has(id)).length > 1;

  return (
    <div className="manual flex min-h-0 flex-1 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="eyebrow">Pictured manual</h2>
        <p className="tabular text-sm font-bold text-accentdeep">
          {anyOrder
            ? `${done.size} / ${s.total_steps} done`
            : `${s.step_index + 1} / ${s.total_steps}`}
        </p>
      </div>
      <Feedback feedback={feedback} />
      <HintButton hintReady={hintReady} onHint={onHint} />
      <ReviewCallout reviewed={reviewed} onClose={onCloseReview} />
      {several && (
        <p className="mt-2 text-xs font-semibold text-accentdeep">
          The highlighted steps can be done in any order.
        </p>
      )}
      <ol
        ref={listRef}
        className="manual-list mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1"
        aria-label="All steps of this procedure"
        tabIndex={0}
      >
        {s.manual.map((st, i) => {
          const isDone = done.has(st.id);
          const cur = !isDone && avail.has(st.id);
          return (
            <li
              key={st.id}
              ref={i === s.step_index ? curRef : null}
              data-step-id={st.id}
              aria-current={cur ? "step" : undefined}
              className={
                "manual-step flex gap-3 rounded-xl border-2 p-2.5 " +
                (cur ? "is-current border-accentdeep bg-sky-50 " : "border-slate-200 ") +
                (reviewed && reviewed.stepId === st.id ? "ring-2 ring-amber-400 " : "") +
                (isDone ? "is-done opacity-70" : "")
              }
            >
              <LocatorDiagram id={st.component_id} labels={s.component_labels} className="h-16 w-[4.75rem] shrink-0" />
              <div className="min-w-0">
                <p className="tabular text-xs font-bold text-muted">
                  Step {i + 1}
                  {isDone && <span> · done ✓</span>}
                  {cur && (
                    <span className="text-accentdeep">
                      {several ? " · do next (any order)" : " · you are here"}
                    </span>
                  )}
                </p>
                <p className={"text-sm leading-snug text-ink " + (cur ? "font-bold" : "font-medium")}>
                  {st.instruction}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function GuidancePanel({ s, feedback, hintReady, reviewed, onCloseReview, onHint, onDischarge }) {
  const sec = (s && s.secondary) || {};
  const pct = Math.round((sec.value || 0) * 100);
  const showExp = s && s.condition === "C" && s.explanation;
  const urgent = pct >= 75;
  const manual = s && s.condition === "A" && Array.isArray(s.manual);

  return (
    <div role="region" aria-label="Guidance" className="guidance w-[23rem] shrink-0 flex flex-col gap-3.5 min-h-0 overflow-y-auto">
      {manual ? (
        <PicturedManual s={s} feedback={feedback} hintReady={hintReady} reviewed={reviewed}
          onCloseReview={onCloseReview} onHint={onHint} />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="mb-2.5 flex items-baseline justify-between">
            <h2 className="eyebrow">Instructions</h2>
            <p className="tabular text-sm font-bold text-accentdeep">
              {s ? `${s.step_index + 1} / ${s.total_steps}` : ""}
            </p>
          </div>
          <p className="text-lg font-semibold leading-snug text-ink">{s ? s.instruction : ""}</p>

          {showExp && (
            <p className="mt-3 border-t border-slate-200 pt-3 text-sm leading-relaxed text-muted">{s.explanation}</p>
          )}
          <ReviewCallout reviewed={reviewed} onClose={onCloseReview} />
          {Array.isArray(s && s.target_components) && s.target_components.length > 1 && (
            <p className="mt-3 text-xs font-semibold text-accentdeep">
              These can be done in any order: every one still to do is highlighted.
            </p>
          )}
          <Feedback feedback={feedback} />
          <HintButton hintReady={hintReady} onHint={onHint} />
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="eyebrow">Static charge</h2>
          <p className={"tabular text-sm font-bold " + (urgent ? "text-red-600" : "text-ink")}>{pct}%</p>
        </div>

        {sec.full && (
          <p role="alert" className="charge-critical mb-2 text-sm font-bold text-red-700">
            FULL — press Space to discharge now.
          </p>
        )}

        <div className="mb-3 h-3.5 overflow-hidden rounded-full border border-slate-200 bg-slate-100"
          role="progressbar" aria-label="Static charge" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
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
          onClick={() => onDischarge("space")}
          className="mb-2 w-full rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-bold text-sky-900 transition-colors hover:bg-sky-100"
        >
          Discharge static
          <kbd className="ml-2">Space</kbd>
        </button>

        <p className="text-xs leading-relaxed text-muted">
          {sec.opportunities > 0
            ? `Cleared ${sec.corrections || 0} of ${sec.opportunities} charge events.`
            : "Bring the charge back down before the meter fills."}
          {sec.incidents > 0 &&
            ` ${sec.incidents} left full too long (ESD incident logged; the task carries on).`}
        </p>
      </div>
    </div>
  );
}
