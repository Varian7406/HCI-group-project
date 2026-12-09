/* Root component: setup screen before a session, task screen during it
 * (3D scene + guidance panel), pause/done overlays on top. All state
 * lives in useSession; this file only arranges the layout. */
import { useRef, useState } from "react";
import { useSession } from "./hooks/useSession.js";
import useA11y from "./hooks/useA11y.js";
import WelcomeSplash from "./components/WelcomeSplash.jsx";
import SetupForm from "./components/SetupForm.jsx";
import PcScene from "./components/PcScene.jsx";
import ThreeScene from "./components/ThreeScene.jsx";
import GuidancePanel from "./components/GuidancePanel.jsx";
import ToolPanel, { ViewControls } from "./components/ToolPanel.jsx";
import { PausedOverlay, DoneOverlay, HazardBanner } from "./components/Overlays.jsx";

const BTN =
  "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-ink transition-colors hover:border-slate-400 hover:bg-slate-50";

export default function App() {
  const s = useSession();
  const { state } = s;
  const inTask = !!s.session && !s.ended;
  // The welcome splash (briefing audio + transcript) shows once per visit,
  // before the researcher's setup form; the task screen replaces both.
  const [splashDone, setSplashDone] = useState(false);
  // 3D is the default view (ported from GeorgiEdit); the SVG scene stays as
  // a one-click fallback, and 3D falls back by itself if WebGL fails.
  const [view3d, setView3d] = useState(true);
  // Text size and high contrast, available on every screen (feedback from
  // the pilot: font too small, and a high-contrast mode was requested).
  const a11y = useA11y();
  // Camera commands exposed by the 3D pane (zoom in / out / reset).
  const cameraApi = useRef(null);

  return (
    <div className="h-full flex flex-col">
      <header className="flex items-center justify-between gap-4 bg-white/85 px-5 py-2.5 border-b border-slate-200 shadow-[0_1px_0_rgba(15,32,56,.04)]">
        <div className="flex items-center gap-3 min-w-0">
          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-accentdeep text-xs font-extrabold tracking-tight text-white shadow-sm"
          >
            P11
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold leading-tight text-ink">
              One Step at a Time
            </h1>
            <p className="truncate text-xs text-muted">
              PC maintenance study
              {s.session && ` · condition ${s.session.condition}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Accessibility">
            <button
              onClick={a11y.zoomOut}
              disabled={a11y.fontStep === 0}
              className="rounded-md px-2 py-1 text-sm font-bold text-ink transition hover:bg-white disabled:opacity-35"
              title="Smaller text"
            >
              A−
            </button>
            <button
              onClick={a11y.zoomIn}
              disabled={a11y.fontStep === 3}
              className="rounded-md px-2 py-1 text-sm font-bold text-ink transition hover:bg-white disabled:opacity-35"
              title="Larger text"
            >
              A+
            </button>
            <button
              onClick={a11y.toggleHighContrast}
              aria-pressed={a11y.highContrast}
              className={
                "rounded-md px-2 py-1 text-sm font-bold transition hover:bg-white " +
                (a11y.highContrast ? "bg-slate-900 text-white" : "text-ink")
              }
              title="High contrast theme"
            >
              ◐
            </button>
            <span aria-hidden="true" className="h-5 w-px bg-slate-300" />
            <select
              aria-label="Colour-blind mode"
              title="Colour-blind mode"
              className="cb-select"
              value={a11y.colourBlind}
              onChange={(e) => a11y.setColourBlind(e.target.value)}
            >
              <option value="">Colours</option>
              {a11y.colourBlindModes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {inTask && (
            <nav className="flex items-center gap-2">
              <span className="tabular rounded-lg bg-ink px-3 py-1.5 text-sm font-bold text-white">
                Step {state.step_index + 1}
                <span className="font-medium text-slate-300"> / {state.total_steps}</span>
              </span>
              <button
                onClick={() => setView3d((v) => !v)}
                className={BTN}
                title="Switch between the 3D PC and the flat schematic"
              >
                {view3d ? "Schematic" : "3D view"}
              </button>
              <button onClick={s.pause} disabled={state.paused} className={BTN + " disabled:opacity-40"}>
                Pause
              </button>
              <button onClick={s.review} className={BTN}>
                Review
              </button>
              <button
                onClick={() => {
                  if (window.confirm("End this session? Data up to now is saved.")) s.abort();
                }}
                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
              >
                Exit
              </button>
            </nav>
          )}
        </div>
      </header>

      <main className="relative flex-1 min-h-0">
        {/* These screens scroll: the body is overflow-hidden, so without this
            the expanded Controls list (and a long setup form on a short
            window) was cut off at both ends with no way to reach it. */}
        {!s.session && !splashDone && (
          <div className="h-full overflow-y-auto">
            <div className="min-h-full flex items-center justify-center p-6">
              <WelcomeSplash onContinue={() => setSplashDone(true)} />
            </div>
          </div>
        )}

        {!s.session && splashDone && (
          <div className="h-full overflow-y-auto">
            <div className="min-h-full flex items-center justify-center p-6">
              <SetupForm onStart={s.start} error={s.setupError} notice={s.restoreNotice} />
            </div>
          </div>
        )}

        {inTask && (
          <section className="h-full flex gap-4 p-4 min-h-0">
            <div className="pc-pane relative flex-1 min-w-0 flex items-center justify-center overflow-hidden rounded-2xl">
              {view3d ? (
                <ThreeScene
                  s={state}
                  onAction={s.submitAction}
                  onFallback={() => setView3d(false)}
                  apiRef={cameraApi}
                />
              ) : (
                <PcScene s={state} overlayTarget={s.overlay} onAction={s.submitAction} />
              )}
              {view3d && <ToolPanel />}
              {view3d && <ViewControls apiRef={cameraApi} />}
              <HazardBanner hazard={state.hazard} windowMs={s.hazardWindowMs} />
              {s.sound && (
                <div className={`sound-caption sound-${s.sound.kind}`} role="status">
                  {s.sound.text}
                </div>
              )}
              {state.paused && <PausedOverlay onResume={s.resume} />}
            </div>
            <GuidancePanel
              s={state}
              feedback={s.feedback}
              hintReady={s.hintReady}
              reviewed={s.reviewed}
              onHint={s.hint}
              onDischarge={s.discharge}
            />
          </section>
        )}

        {s.ended && (
          <div className="h-full flex items-center justify-center p-6">
            <DoneOverlay ended={s.ended} failureReason={state && state.failure_reason} onFinish={s.finish} />
          </div>
        )}
      </main>
    </div>
  );
}
