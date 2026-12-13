/* Pause modal and hazard banner. (The end-of-session screen is
 * PostSessionModal.)  The banner is pointer-events-none: the hazard is
 * answered with Space or the wrist strap and must never block clicks on the
 * components beneath it. */
import { useRef } from "react";
import useFocusTrap from "../hooks/useFocusTrap.js";

export function PausedModal({ onResume }) {
  const ref = useRef(null);
  useFocusTrap(ref, true);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/80 p-4">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="paused-title"
        className="w-[26rem] max-w-full rounded-2xl bg-white p-8 text-center shadow-float">
        <h2 id="paused-title" className="text-3xl font-extrabold text-ink">Session Paused</h2>
        <p className="mt-2 text-base text-muted">
          The clock, the static-charge meter and the PC are frozen. Nothing is lost and no time is counted against you.
        </p>
        <button type="button" onClick={onResume}
          className="mt-6 w-full rounded-xl bg-gradient-to-b from-accent to-accentdeep px-6 py-3 text-lg font-bold text-white hover:brightness-110">
          Resume
        </button>
        <p className="mt-3 text-sm text-muted">or press <kbd>P</kbd> or <kbd>Esc</kbd></p>
      </div>
    </div>
  );
}

export function HazardBanner({ hazard, windowMs }) {
  if (!hazard) return null;
  const pct = Math.max(0, Math.min(100, (hazard.remaining_ms / windowMs) * 100));
  return (
    <div
      role="alert"
      className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-3 z-10 w-[92%] max-w-xl rounded-xl border-2 border-red-500 bg-red-50/95 shadow-lg px-4 py-3"
    >
      <p className="text-sm font-bold text-red-700">{hazard.message}</p>
      <div className="mt-2 h-1.5 rounded-full bg-red-100 overflow-hidden">
        <div className="h-full bg-red-500 transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
