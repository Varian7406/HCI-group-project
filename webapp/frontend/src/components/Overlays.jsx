/* Full-screen overlays: paused (after Escape or a hidden tab) and the
 * end-of-session screen, plus the hazard banner that floats over the scene.
 * The banner is pointer-events-none: the hazard is answered with Space, and
 * it must never block clicks on the components beneath it. */

export function PausedOverlay({ onResume }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/40 backdrop-blur-sm">
      <div className="card bg-white rounded-2xl shadow-xl p-8 text-center">
        <h2 className="text-xl font-bold text-ink mb-2">Paused</h2>
        <p className="text-muted mb-4">Click Resume to continue.</p>
        <button
          onClick={onResume}
          className="rounded-lg bg-accentdeep hover:bg-accent text-white font-bold px-6 py-2 transition-colors"
        >
          Resume
        </button>
      </div>
    </div>
  );
}

const FAILURE_TEXT = {
  critical_overheat_esd:
    "The PC suffered a critical static-charge overheat (ESD damage) and shut down.",
  participant_request: "You ended the session early.",
};

export function DoneOverlay({ ended, failureReason, onFinish }) {
  const failure = ended === "aborted" && failureReason
    ? FAILURE_TEXT[failureReason] || `Session ended: ${failureReason}.`
    : null;
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/40 backdrop-blur-sm">
      <div className="card bg-white rounded-2xl shadow-xl p-8 text-center">
        <h2 className="text-xl font-bold text-ink mb-2">
          {ended === "completed" ? "Procedure complete" : "Session ended"}
        </h2>
        <p className="text-muted mb-4">
          {ended === "completed"
            ? "All steps finished. Thank you."
            : failure || "The session was ended early. Data up to this point is saved."}
        </p>
        <button
          onClick={onFinish}
          className="rounded-lg bg-accentdeep hover:bg-accent text-white font-bold px-6 py-2 transition-colors"
        >
          Finish
        </button>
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
