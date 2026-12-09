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
    return () => el.removeEventListener("ended", onEnded);
  }, []);

  const toggle = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play();
      setPlaying(true);
    }
  };

  return (
    <section className={CARD}>
      {/* soft brand wash behind the heading */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-40 bg-gradient-to-b from-[#e9f1ff] to-transparent" />

      <div className="relative z-10 px-9 pb-8 pt-9">
        <p className="eyebrow mb-3">Simulated maintenance study</p>
        <h1 className="text-3xl font-extrabold leading-[1.08] text-ink">
          One Step
          <br />
          at a Time
        </h1>
        <p className="mt-3 max-w-[26rem] text-base text-muted">
          A short guided PC-maintenance task. Follow the steps at your own pace; nothing you do here can damage real hardware.
        </p>

        <div className="mt-7 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
          <button
            onClick={toggle}
            aria-pressed={playing}
            aria-label={playing ? "Pause briefing" : "Listen to briefing"}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accentdeep text-white transition-colors hover:bg-accent"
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
            <p className="text-sm text-muted">Spoken welcome, about a minute. The transcript is below.</p>
          </div>
        </div>
        {/* Preloaded here so the first click plays instantly; never autoplays. */}
        <audio ref={audioRef} src={BRIEFING_URL} preload="auto" />

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <p className="eyebrow mb-2">Transcript</p>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{BRIEFING_SCRIPT}</p>
        </div>

        <button
          onClick={onContinue}
          className="mt-6 w-full rounded-xl bg-gradient-to-b from-accent to-accentdeep px-4 py-3 text-base font-bold text-white shadow-[0_10px_24px_-12px_rgba(28,78,216,.9)] transition hover:brightness-110"
        >
          Continue to session setup
        </button>

        {/* Every control the simulation actually listens for (3D view and
            session keys); hidden until asked for, so the menu stays small. */}
        <button
          onClick={() => setShowControls((v) => !v)}
          aria-expanded={showControls}
          className="mt-2 w-full rounded-xl border border-transparent px-4 py-2 text-sm font-semibold text-muted transition hover:bg-slate-100 hover:text-ink"
        >
          {showControls ? "Hide controls" : "Controls"}
        </button>

        {showControls && (
          <div className="mt-1 rounded-xl border border-slate-200 bg-slate-50 p-4">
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
