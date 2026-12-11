/* Welcome splash shown before the researcher's setup form. */
import { useEffect, useRef, useState } from "react";

const BRIEFING_URL = "/assets/audio/briefing.mp3";

export const BRIEFING_SCRIPT = [
  "Welcome to our HCI project, One Step at a Time.",
  "This project explores how step-by-step guidance can improve hands-busy tasks.",
  "You will complete a simulated procedure using one of three guidance conditions.",
  "Please select your procedure and preferred condition to begin.",
  "Thank you!",
].join("\n");

export default function WelcomeSplash({ onContinue }) {
  const [playing, setPlaying] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;
    const onEnded = () => setPlaying(false);
    audio.addEventListener("ended", onEnded);
    return () => audio.removeEventListener("ended", onEnded);
  }, []);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  return (
    <section className="welcome-hero">
      <div className="welcome-hero-content">
        <p className="eyebrow mb-3">Simulated maintenance study</p>
        <h1 className="welcome-hero-title">One Step<br /><span>at a Time.</span></h1>
        <p className="welcome-hero-intro">
          A short guided PC-maintenance task. Follow the steps at your own pace; nothing you do here can damage real hardware.
        </p>

        <div className="welcome-hero-audio">
          <button onClick={toggle} aria-pressed={playing}
            aria-label={playing ? "Pause briefing" : "Listen to briefing"}
            className="welcome-hero-play">
            {playing ? "Ⅱ" : "▶"}
          </button>
          <div>
            <p className="font-bold text-ink">{playing ? "Pause briefing" : "Listen to briefing"}</p>
            <p className="text-sm text-muted">Spoken introduction · transcript below</p>
          </div>
          <span className={playing ? "welcome-hero-equalizer is-playing" : "welcome-hero-equalizer"} aria-hidden="true">
            <i /><i /><i /><i /><i />
          </span>
        </div>
        <audio ref={audioRef} src={BRIEFING_URL} preload="auto" />

        <div className="welcome-hero-transcript">
          <p className="eyebrow mb-2">Your briefing</p>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{BRIEFING_SCRIPT}</p>
        </div>

        <button onClick={onContinue} className="welcome-hero-continue">
          Continue to session setup <span aria-hidden="true">→</span>
        </button>
        <button onClick={() => setShowControls(v => !v)} aria-expanded={showControls}
          className="welcome-hero-controls">
          {showControls ? "Hide controls" : "View controls"} <span>{showControls ? "−" : "+"}</span>
        </button>
        {showControls && (
          <div className="welcome-hero-controls-panel">
            <p className="eyebrow mb-2">Controls</p>
            <dl className="space-y-2 text-sm text-ink">
              {[
                ["Look around", "right-drag or middle-drag (one-finger drag on touch)"],
                ["Zoom", "scroll wheel, pinch, or + / − buttons"],
                ["Interact with a part", "left-click or tap it"],
                ["Discharge static", "press Space when the meter rises"],
                ["Pause / resume", "press Esc"],
              ].map(([key, value]) => (
                <div key={key} className="flex gap-2">
                  <dt className="w-40 shrink-0 font-semibold">{key}</dt>
                  <dd className="text-muted">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}
