/* Welcome splash (R12): the participant-facing welcome screen shown before
 * the researcher's setup form.  Carries the spoken briefing as audio
 * (/assets/audio/briefing.mp3, built from frontend/public/) with a
 * listen/pause toggle, and the same script as a transcript box so the
 * briefing is accessible without sound.  *
 * The first screen: briefing audio, transcript, and a button onward.
*/
import { useEffect, useRef, useState } from "react";
import { setCaption } from "../lib/audio.js";

const BRIEFING_URL = "/assets/audio/briefing.mp3";

export const BRIEFING_SCRIPT = [
  "Welcome to our HCI project, One Step at a Time.",
  "This project explores how step-by-step guidance can improve hands-busy tasks.",
  "You will complete a simulated procedure using one of three guidance conditions.",
  "Please select your procedure and preferred condition to begin.",
  "Thank you!",
].join("\n");

const BRIEFING_LINES = BRIEFING_SCRIPT.split("\n");

const CARD =
  "relative w-[34rem] max-w-full overflow-hidden rounded-[1.4rem] border border-white/70 " +
  // Warm-tinted card, not pure white: on the red gradient a stark white
  // rectangle reads as "error page", and the tint lets the backdrop through.
  "bg-[#fffaf7]/95 shadow-card";

export default function WelcomeSplash({
  onContinue, onResearcher, speech = true, onToggleSpeech,
}) {
  const [playing, setPlaying] = useState(false);
  const [showControls, setShowControls] = useState(false);
  // The transcript is NOT permanent any more: collapsed until asked for.
  const [showTranscript, setShowTranscript] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return undefined;
    const stop = () => { setPlaying(false); setCaption(null); };
    /* Captions follow the recording: the line shown is the one whose share
     * of the total characters matches how far through the audio we are. */
    const onTime = () => {
      if (!el.duration || !isFinite(el.duration)) return;
      const total = BRIEFING_LINES.reduce((n, l) => n + l.length, 0);
      const at = (el.currentTime / el.duration) * total;
      let acc = 0;
      for (const line of BRIEFING_LINES) {
        acc += line.length;
        if (at <= acc) { setCaption(line); return; }
      }
    };
    el.addEventListener("ended", stop);
    el.addEventListener("pause", stop);
    el.addEventListener("timeupdate", onTime);
    return () => {
      el.removeEventListener("ended", stop);
      el.removeEventListener("pause", stop);
      el.removeEventListener("timeupdate", onTime);
      setCaption(null);
    };
  }, []);

  // Muting silences the recording at once.
  useEffect(() => {
    const el = audioRef.current;
    if (!speech && el) {
      try { el.pause(); } catch (e) { /* jsdom has no media */ }
      setPlaying(false);
    }
  }, [speech]);

  const toggle = () => {
    const el = audioRef.current;
    if (!el || !speech) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      const p = el.play();
      if (p && p.catch) p.catch(() => setPlaying(false));
      setPlaying(true);
    }
  };

  return (
    <section className={`${CARD} panel-card`}>
      {/* soft warm wash behind the heading, matching the red backdrop */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-40 bg-gradient-to-b from-[#f6ddd5] to-transparent" />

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
            disabled={!speech}
            aria-label={playing ? "Pause briefing" : "Listen to briefing"}
            className="grid h-11 disabled:opacity-40 w-11 shrink-0 place-items-center rounded-full bg-accentdeep text-white transition-colors hover:bg-accent"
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
            <p className="text-sm text-muted">
              {speech
                ? "Spoken welcome, about a minute. Captions appear while it plays."
                : "Speech is muted. Use View Transcript to read the briefing."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleSpeech}
          aria-pressed={speech}
          className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-ink transition hover:bg-slate-50"
        >
          {speech ? "Speech Guidance: On (click to Mute)" : "Speech Guidance: Muted (click to turn On)"}
        </button>
        {/* Preloaded here so the first click plays instantly; never autoplays. */}
        <audio ref={audioRef} src={BRIEFING_URL} preload="auto" />

        <button
          type="button"
          onClick={() => setShowTranscript((v) => !v)}
          aria-expanded={showTranscript}
          aria-controls="briefing-transcript"
          className="mt-3 w-full rounded-xl border border-transparent px-4 py-2 text-sm font-semibold text-muted transition hover:bg-slate-100 hover:text-ink"
        >
          {showTranscript ? "Hide Transcript" : "View Transcript"}
        </button>
        {showTranscript && (
          <div id="briefing-transcript" role="region" aria-label="Briefing transcript"
            className="mt-1 rounded-xl border border-slate-200 bg-white p-4">
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{BRIEFING_SCRIPT}</p>
          </div>
        )}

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
                ["Pause / resume", "press P or Esc, or the Pause button"],
                ["Toolbox", "pick a tool, then click the part; screws need the screwdriver"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-2">
                  <dt className="w-[9.5rem] shrink-0 font-semibold">{k}</dt>
                  <dd className="text-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {/* Researcher entry sits at the very bottom, away from the
            participant's path. */}
        <button
          type="button"
          onClick={onResearcher}
          className="mt-6 w-full border-t border-slate-200 pt-4 text-center text-xs font-semibold text-muted underline-offset-2 hover:text-ink hover:underline"
        >
          Enter Researcher Setup
        </button>
      </div>
    </section>
  );
}
