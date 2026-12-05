/* Presentation-only audio and voice. Speech is available in every condition. */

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

export function speak(condition, text, targetLabel = "") {
  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const spokenText = targetLabel ? `${text} The target is ${targetLabel}.` : text;
    const u = new SpeechSynthesisUtterance(spokenText);
    u.rate = 0.95;
    u.pitch = 1;
    window.speechSynthesis.speak(u);
  } catch (e) { /* voice is presentation only; text is always shown */ }
}

export function cancelSpeech() {
  try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (e) {}
}
