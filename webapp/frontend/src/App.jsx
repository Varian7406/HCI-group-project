/* Root component: setup screen before a session, task screen during it
 * (SVG scene + guidance panel), pause/done overlays on top. All state
 * lives in useSession; this file only arranges the layout. */
import { useSession } from "./hooks/useSession.js";
import SetupForm from "./components/SetupForm.jsx";
import PcScene from "./components/PcScene.jsx";
import GuidancePanel from "./components/GuidancePanel.jsx";
import { PausedOverlay, DoneOverlay, HazardBanner } from "./components/Overlays.jsx";

export default function App() {
  const s = useSession();
  const { state } = s;
  const inTask = !!s.session && !s.ended;

  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center justify-between px-6 py-3 bg-white/70 backdrop-blur border-b border-slate-200">
        <h1 className="text-lg font-bold text-ink">
          PC Maintenance{" "}
          {s.session && (
            <span className="text-accentdeep">— condition {s.session.condition}</span>
          )}
        </h1>
        {inTask && (
          <nav className="flex items-center gap-3">
            <span className="text-sm font-semibold text-muted">
              Step {state.step_index + 1} / {state.total_steps}
            </span>
            <button
              onClick={s.pause}
              disabled={state.paused}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-ink hover:bg-slate-50 disabled:opacity-40"
            >
              Pause
            </button>
            <button
              onClick={s.review}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-ink hover:bg-slate-50"
            >
              Review previous
            </button>
            <button
              onClick={() => {
                if (window.confirm("End this session? Data up to now is saved.")) s.abort();
              }}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              Exit session
            </button>
          </nav>
        )}
      </header>

      <main className="relative flex-1 min-h-0">
        {!s.session && (
          <div className="h-full flex items-center justify-center p-6">
            <SetupForm onStart={s.start} error={s.setupError} notice={s.restoreNotice} />
          </div>
        )}

        {inTask && (
          <section className="h-full flex gap-5 p-5 min-h-0">
            <div className="pc-pane relative flex-1 min-w-0 flex items-center justify-center">
              <PcScene s={state} overlayTarget={s.overlay} onAction={s.submitAction} />
              <HazardBanner hazard={state.hazard} windowMs={s.hazardWindowMs} />
              {state.paused && <PausedOverlay onResume={s.resume} />}
            </div>
            <GuidancePanel
              s={state}
              feedback={s.feedback}
              hintReady={s.hintReady}
              reviewed={s.reviewed}
              onHint={s.hint}
            />
          </section>
        )}

        {s.ended && (
          <div className="h-full flex items-center justify-center p-6">
            <DoneOverlay ended={s.ended} onFinish={s.finish} />
          </div>
        )}
      </main>
    </div>
  );
}
