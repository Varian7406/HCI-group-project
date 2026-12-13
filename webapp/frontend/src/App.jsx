/* Root component: welcome -> setup (participant or researcher) -> task
 * (3D workspace or 2D schematic + guidance panel) -> post-session summary.
 * All experiment state lives in useSession; this file arranges the layout
 * and wires the global bits: accessibility drawer, speech switch (condition
 * C only once a task is running), pause modal, toolbox, captions and the
 * study footer.  *
 * App: the shell. It holds which screen you are on and forwards clicks to
 * the server. All experiment state lives server-side; this file just
 * draws what the server says, which is the entire job.
*/
import { useEffect, useRef, useState } from "react";
import { useSession } from "./hooks/useSession.js";
import useA11y from "./hooks/useA11y.js";
import WelcomeSplash from "./components/WelcomeSplash.jsx";
import SetupForm from "./components/SetupForm.jsx";
import PcScene from "./components/PcScene.jsx";
import ThreeScene from "./components/ThreeScene.jsx";
import GuidancePanel from "./components/GuidancePanel.jsx";
import ToolPanel, { ViewControls } from "./components/ToolPanel.jsx";
import { PausedModal, HazardBanner } from "./components/Overlays.jsx";
import AccessibilityMenu from "./components/AccessibilityMenu.jsx";
import PostSessionModal from "./components/PostSessionModal.jsx";
import CaptionBar from "./components/CaptionBar.jsx";
import Footer from "./components/Footer.jsx";
import { cancelSpeech } from "./lib/audio.js";
import { needsScrewdriver } from "./lib/labels.js";

const BTN =
  "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-ink transition-colors hover:border-slate-400 hover:bg-slate-50";

export default function App() {
  const s = useSession();
  const { state } = s;
  const inTask = !!s.session && !s.ended;
  const a11y = useA11y();

  // welcome splash once per visit, then setup in participant or researcher mode
  const [splashDone, setSplashDone] = useState(false);
  const [mode, setMode] = useState("participant");
  // The 3D workspace is the default; the 2D schematic is one click away and
  // both keep the same session, step and completed actions (no reload).
  const [view3d, setView3d] = useState(true);
  const [a11yOpen, setA11yOpen] = useState(false);
  const [tool, setTool] = useState("hands");
  // The PC can be laid on its back (open side up) for a clearer, more
  // realistic view.  A per-viewer display choice, remembered between sessions.
  const [lying, setLying] = useState(() => {
    try { return window.localStorage.getItem("p11_pc_lying") === "1"; } catch { return false; }
  });
  const cameraApi = useRef(null);
  const paused = !!(state && state.paused);

  // a paused session is silent as well as still
  useEffect(() => { if (paused) cancelSpeech(); }, [paused]);
  useEffect(() => { if (!inTask) setTool("hands"); }, [inTask]);

  // Space discharges static, but a focused button swallows Space (it would
  // "press" the button again).  After a MOUSE click on a button during the
  // task, hand focus back to the page so Space always means "discharge".
  // Keyboard activation (detail 0) and buttons inside dialogs keep focus.
  useEffect(() => {
    if (!inTask) return undefined;
    const onClick = (e) => {
      const btn = e.target.closest && e.target.closest("button");
      if (btn && e.detail > 0 && !btn.closest('[role="dialog"]')) btn.blur();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [inTask]);

  const switchView = (to3d) => {
    if (to3d === view3d) return;
    setView3d(to3d);
    s.logEvent("VIEW_CHANGED", "", to3d ? "3d_workspace" : "2d_schematic");
  };

  const toggleLying = () => {
    const next = !lying;
    setLying(next);
    try { window.localStorage.setItem("p11_pc_lying", next ? "1" : "0"); } catch { /* not persisted */ }
    s.logEvent("VIEW_CHANGED", "", next ? "pc_on_back" : "pc_upright");
  };

  const selectTool = (id) => {
    setTool(id);
    s.logEvent("TOOL_SELECTED", id);
    if (id === "screwdriver") s.notify("recover", "Screwdriver equipped. You can now work on screws.");
    else if (id === "hands") s.notify("recover", "Hands equipped.");
  };

  const onStrap = async () => {
    s.logEvent("TOOL_SELECTED", "strap");
    await s.discharge("wrist_strap");
    s.notify("ok", "Static discharged. The charge meter is back to 0%.");
  };

  // Both renderers call this with the same component ids, so the tool rules
  // and the server action are identical in 3D and in 2D.
  const onPart = (id, el, coords) => {
    if (paused) return;
    if (needsScrewdriver(id) && tool !== "screwdriver") {
      // the same buzz + caption as any other wrong click, so a wrong tool is
      // never silent
      s.cue("error", "Buzz — wrong tool. Screws need the screwdriver.");
      s.notify("error", "Select the screwdriver from the toolbox first.");
      s.logEvent("TOOL_REQUIRED", id, "screwdriver_not_equipped");
      return;
    }
    s.submitAction(id, el, coords);
  };

  // Spoken instructions exist in condition C only.  Before a session starts
  // the switch also governs the briefing recording, so it stays there; during
  // a task in A or B it would do nothing, so it is not offered at all.
  const speechAvailable = !s.session || s.session.condition === "C";

  const confirmRestart = () => {
    if (window.confirm(
      "Restart from step 1? This ends the current attempt (its data stays saved) " +
      "and starts a fresh one with the same settings.",
    )) s.restart();
  };

  const speechBtn = (
    <button
      type="button"
      onClick={a11y.toggleSpeech}
      aria-pressed={a11y.speech}
      className={BTN}
      title="Spoken briefing and spoken instructions. Text always stays on screen."
    >
      {a11y.speech ? "Speech Guidance: On" : "Speech Guidance: Muted"}
    </button>
  );

  return (
    <div className={"h-full flex flex-col" + (!s.session ? " calm-bg" : "")}>
      <a href="#main" className="skip-link">Skip to main content</a>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-white/85 px-5 py-2.5 border-b border-slate-200 shadow-[0_1px_0_rgba(15,32,56,.04)]">
        <div className="flex items-center gap-3 min-w-0">
          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent to-accentdeep text-xs font-extrabold tracking-tight text-white shadow-sm"
          >
            P11
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold leading-tight text-ink">One Step at a Time</h1>
            <p className="truncate text-xs text-muted">
              PC maintenance study
              {s.session && ` · condition ${s.session.condition}`}
            </p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-2" aria-label="Session controls">
          {inTask && (
            <>
              <span className="tabular rounded-lg bg-ink px-3 py-1.5 text-sm font-bold text-white">
                {state.options?.unordered_steps && Array.isArray(state.done_step_ids)
                  ? <>{Math.min(state.done_step_ids.length, state.total_steps)}</>
                  : <>Step {state.step_index + 1}</>}
                <span className="font-medium text-slate-300">
                  {" "}/ {state.total_steps}{state.options?.unordered_steps ? " done" : ""}
                </span>
              </span>
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="View">
                <span className="px-1.5 text-xs font-bold text-muted">View:</span>
                <button type="button" aria-pressed={view3d} onClick={() => switchView(true)}
                  className={"rounded-md px-2.5 py-1 text-sm font-bold " + (view3d ? "bg-ink text-white" : "text-ink hover:bg-white")}>
                  3D Workspace
                </button>
                <button type="button" aria-pressed={!view3d} onClick={() => switchView(false)}
                  className={"rounded-md px-2.5 py-1 text-sm font-bold " + (!view3d ? "bg-ink text-white" : "text-ink hover:bg-white")}>
                  2D Schematic
                </button>
              </div>
              <button onClick={s.pause} disabled={paused} className={BTN + " disabled:opacity-40"}>
                Pause <kbd>P</kbd>/<kbd>Esc</kbd>
              </button>
              <button
                onClick={s.review}
                className={BTN}
                title="Show the instruction of the previous step again"
              >
                Review
              </button>
              <button
                onClick={confirmRestart}
                className={BTN}
                title="Start the procedure again from step 1"
              >
                Restart
              </button>
              <button
                onClick={() => {
                  if (window.confirm("End this session? Data up to now is saved.")) s.abort();
                }}
                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
              >
                Exit
              </button>
            </>
          )}
          {speechAvailable && speechBtn}
          <button type="button" onClick={() => setA11yOpen(true)} aria-haspopup="dialog" className={BTN + " a11y-open"}>
            Accessibility Options
          </button>
        </nav>
      </header>

      <main id="main" className="relative flex-1 min-h-0">
        {/* These screens scroll: the body is overflow-hidden, so without this
            the expanded Controls list (and a long setup form on a short
            window) was cut off at both ends with no way to reach it. */}
        {!s.session && !splashDone && (
          <div className="h-full overflow-y-auto">
            <div className="min-h-full flex items-center justify-center p-6">
              <WelcomeSplash
                onContinue={() => { setMode("participant"); setSplashDone(true); }}
                onResearcher={() => { setMode("researcher"); setSplashDone(true); }}
                speech={a11y.speech}
                onToggleSpeech={a11y.toggleSpeech}
              />
            </div>
          </div>
        )}

        {!s.session && splashDone && (
          <div className="h-full overflow-y-auto">
            <div className="min-h-full flex items-center justify-center p-6">
              <SetupForm
                mode={mode}
                onStart={s.start}
                onBack={() => setMode("participant")}
                error={s.setupError}
                notice={s.restoreNotice}
              />
            </div>
          </div>
        )}

        {inTask && (
          <section className="h-full flex gap-4 p-4 min-h-0">
            <div
              className="pc-pane relative flex-1 min-w-0 flex flex-col overflow-hidden rounded-2xl"
              data-tool={tool}
              data-view={view3d ? "3d" : "2d"}
            >
              {/* The scene and its overlays; the toolbox sits BELOW it, in
                  the normal layout, so it never covers a clickable part. */}
              <div className="relative flex-1 min-h-0 flex items-center justify-center">
              {view3d ? (
                <ThreeScene
                  s={state}
                  onAction={onPart}
                  onFallback={() => setView3d(false)}
                  apiRef={cameraApi}
                  paused={paused}
                  reducedMotion={a11y.reducedMotion}
                  tool={tool}
                  lying={lying}
                />
              ) : (
                <PcScene s={state} onAction={onPart} />
              )}
              {view3d && <ViewControls apiRef={cameraApi} lying={lying} onToggleLying={toggleLying} />}
              <HazardBanner hazard={state.hazard} windowMs={s.hazardWindowMs} />
              </div>
              <ToolPanel tool={tool} onSelect={selectTool} onStrap={onStrap} />
            </div>
            <GuidancePanel
              s={state}
              feedback={s.feedback}
              hintReady={s.hintReady}
              reviewed={s.reviewed}
              onCloseReview={s.closeReview}
              onHint={s.hint}
              onDischarge={s.discharge}
            />
          </section>
        )}

        {s.ended && (
          <PostSessionModal
            sessionId={s.sessionId}
            ended={s.ended}
            failureReason={state && state.failure_reason}
            onFinish={s.finish}
          />
        )}
      </main>

      <Footer />
      <CaptionBar enabled={a11y.subtitles} extra={s.sound} />
      {paused && inTask && <PausedModal onResume={s.resume} />}
      <AccessibilityMenu open={a11yOpen} onClose={() => setA11yOpen(false)} a11y={a11y} showSpeech={speechAvailable} />
    </div>
  );
}
