/* Presentation-only audio and voice. Identical beeps in ALL conditions;
 * speech synthesis fires in condition C only. Never blocks the task.
 *
 * Pilot feedback on the voice: too loud, too fast, and letter-soup
 * acronyms ("PCIe") came out garbled.  So the spoken text is a softened
 * copy of the on-screen text: acronyms are spelled the way people say
 * them, the rate is slower, and sentence gaps get a small pause.  The
 * on-screen text itself is never changed.  *
 * The beeps. Condition C gets a voice, everyone else gets beeps; the
 * design asked for both, so both shipped.
*/

const SPOKEN_AS = [
  [/PCIe/g, "P C I E"],
  [/PSU/g, "P S U"],
  [/GPU/g, "G P U"],
  [/CPU/g, "C P U"],
  [/RAM/g, "ram"],
  [/M\.2/g, "M dot 2"],
  [/ESD/g, "E S D"],
];

function speakable(text) {
  let out = text;
  for (const [re, said] of SPOKEN_AS) out = out.replace(re, said);
  // A comma after each sentence end makes most voices pause briefly.
  return out.replace(/([.!?])\s+/g, "$1, ");
}

let audioCtx = null;

export function beep(kind) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.connect(g);
    g.connect(audioCtx.destination);
    if (kind === "ok") { o.type = "sine"; o.frequency.value = 880; g.gain.value = 0.05; o.start(t); o.stop(t + 0.12); }
    if (kind === "error") { o.type = "square"; o.frequency.value = 220; g.gain.value = 0.04; o.start(t); o.stop(t + 0.18); }
    if (kind === "hazard") { o.type = "sawtooth"; o.frequency.value = 440; g.gain.value = 0.06; o.start(t); o.stop(t + 0.35); }
  } catch (e) { /* presentation only */ }
}

/* ---- global speech switch -------------------------------------------
 * "Speech Guidance / Mute": when muted, NO spoken audio plays (condition C
 * synthesis, the briefing recording).  Beeps are not speech and stay.  The
 * on-screen instructions never depend on this switch. */
let speechOn = true;
export function setSpeechEnabled(on) {
  speechOn = !!on;
  if (!speechOn) cancelSpeech();
}
export const isSpeechEnabled = () => speechOn;

/* ---- live captions ---------------------------------------------------
 * Whatever is being spoken is also published here, so the Subtitles switch
 * can show it on screen for exactly as long as the voice is talking. */
const captionListeners = new Set();
let currentCaption = null;
export function onCaption(fn) {
  captionListeners.add(fn);
  fn(currentCaption);
  return () => captionListeners.delete(fn);
}
export function setCaption(text) {
  currentCaption = text || null;
  captionListeners.forEach((fn) => fn(currentCaption));
}

export function speak(condition, text) {
  if (condition !== "C" || !speechOn || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.rate = 0.85;
    u.pitch = 1;
    u.volume = 0.8;
    u.onstart = () => setCaption(text);
    u.onend = () => setCaption(null);
    u.onerror = () => setCaption(null);
    window.speechSynthesis.speak(u);
  } catch (e) { /* voice is presentation only; text is always shown */ }
}

export function cancelSpeech() {
  setCaption(null);
  try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (e) {}
}
