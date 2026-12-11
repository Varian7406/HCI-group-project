/* Welcome splash (R12): the participant-facing welcome screen shown before
 * the researcher's setup form.  Carries the spoken briefing as audio
 * (/assets/audio/briefing.mp3, built from frontend/public/) with a
 * listen/pause toggle, and the same script as a transcript box so the
 * briefing is accessible without sound. */
import { useEffect, useRef, useState } from "react";

const BRIEFING_URL = "/assets/audio/briefing.mp3";

export const BRIEFING_SCRIPT = [
  "Welcome to our HCI project, One Step at a Time.",
  "This project explores how step-by-step guidance can improve hands-busy tasks.",
  "You will complete a simulated procedure using one of three guidance conditions.",
  "Please select your procedure and preferred condition to begin.",
  "Thank you!",
].join("\n");

const CARD =
  "relative w-[34rem] max-w-full overflow-hidden rounded-[1.4rem] border border-white/70 " +
  "bg-white/95 shadow-card";

export default function WelcomeSplash({ onContinue }) {
  const [playing, setPlaying] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return undefined;
    const onEnded = () => setPlaying(false);
    el.addEventListener("ended", onEnded);
    return (
    <section className={`welcome-shell ${showControls ? "welcome-shell-expanded" : ""}`}>
      <div className="welcome-visual" aria-hidden="true">
        <div className="welcome-visual-grid" />
        <div className="welcome-kicker"><span className="welcome-live-dot" /> VIRTUAL WORKSHOP · PROJECT 11</div>
        <div className="welcome-machine-wrap">
          <div className="welcome-machine-glow" />
          <div className="welcome-machine">
            <div className="welcome-machine-top" />
            <div className="welcome-machine-glass">
              <div className="welcome-fan welcome-fan-one"><i /><i /><i /></div>
              <div className="welcome-fan welcome-fan-two"><i /><i /><i /></div>
              <div className="welcome-fan welcome-fan-three"><i /><i /><i /></div>
              <div className="welcome-machine-board"><span /><span /><span /><b /></div>
            </div>
            <div className="welcome-machine-front"><span /><span /><span /></div>
            <div className="welcome-machine-foot" />
          </div>
          <div className="welcome-orbit welcome-orbit-one" />
          <div className="welcome-orbit welcome-orbit-two" />
        </div>
        <div className="welcome-visual-caption">
          <span className="welcome-caption-mark">P11</span>
          <span><strong>Hands-on. Step by step.</strong><small>A simulated PC maintenance experience</small></span>
        </div>
      </div>

      <div className="welcome-content">
        <p className="eyebrow mb-3">Simulated maintenance study</p>
        <h1 className="welcome-title">One Step<br /><span>at a Time.</span></h1>
        <p className="welcome-intro">
          A short guided PC-maintenance task. Follow the steps at your own pace; nothing you do here can damage real hardware.
        </p>

        <div className="welcome-audio">
          <button
            onClick={toggle}
            aria-pressed={playing}
            aria-label={playing ? "Pause briefing" : "Listen to briefing"}
            className="welcome-play"
          >
            {playing ? (
              <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                <rect x="5" y="4" width="4.5" height="16" rx="1.4" fill="currentColor" />
                <rect x="14.5" y="4" width="4.5" height="16" rx="1.4" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="ml-0.5 h-4 w-4" aria-hidden="true">
                <path d="M7 4.5v15l13-7.5z" fill="currentColor" />
              </svg>
            )}
          </button>
          <div className="min-w-0">
            <p className="text-[0.98rem] font-bold leading-tight text-ink">
              {playing ? "Pause briefing" : "Listen to briefing"}
            </p>
            <p className="text-sm text-muted">A short spoken introduction · transcript below</p>
          </div>
          <span className="welcome-audio-wave" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></span>
        </div>
        <audio ref={audioRef} src={BRIEFING_URL} preload="auto" />

        <div className="welcome-transcript">
          <p className="eyebrow mb-2">Your briefing</p>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{BRIEFING_SCRIPT}</p>
        </div>

        <button onClick={onContinue} className="welcome-continue">
          Continue to session setup <span aria-hidden="true">→</span>
        </button>
        <button
          onClick={() => setShowControls((v) => !v)}
          aria-expanded={showControls}
          className="welcome-controls"
        >
          {showControls ? "Hide controls" : "View controls"} <span aria-hidden="true">{showControls ? "−" : "+"}</span>
        </button>

        {showControls && (
          <div className="welcome-controls-panel">
            <p className="eyebrow mb-2">Controls</p>
            <dl className="space-y-2 text-sm text-ink">
              {[
                ["Look around", "right-drag or middle-drag (drag with one finger on touch)"],
                ["Zoom", "scroll wheel, pinch, or the + / − buttons"],
                ["Interact with a part", "left-click or tap it"],
                ["Discharge static", "press Space when the meter rises"],
                ["Pause / resume", "press Esc"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <dt className="w-[9.5rem] shrink-0 font-semibold">{k}</dt>
                  <dd className="text-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}
