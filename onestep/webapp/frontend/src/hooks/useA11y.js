/* Accessibility preferences, applied to <html> so they reach every screen:
 *
 *  - text size presets 100 / 125 / 150 %: change the root font size, and
 *    every rem-based size (instructions, manual, tooltips, panels) follows;
 *  - dark mode: `dark` class, a soft slate-navy theme for dim rooms (the
 *    toolbox, 2D schematic and 3D pane follow it);
 *  - high contrast (WCAG AAA): `hc` class, #0a0a0c / #ffffff, strong borders;
 *  - colour-blind modes: classes wired to the SVG filters in index.html;
 *  - reduced motion: `reduce-motion` class (CSS) and a flag the 3D scene
 *    reads (no auto-orbit, no pulsing, no slide tweens);
 *  - subtitles: on-screen captions whenever anything is spoken;
 *  - speech guidance on/off.
 *
 * All are per-viewer display preferences kept in localStorage, never part of
 * the session data. Every storage access is wrapped: private mode must not
 * break the app.
 */
import { useCallback, useEffect, useState } from "react";
import { setSpeechEnabled } from "../lib/audio.js";

const KEYS = {
  font: "p11_font_scale",
  dark: "p11_dark_mode",
  hc: "p11_high_contrast",
  cb: "p11_colour_blind",
  motion: "p11_reduced_motion",
  subs: "p11_subtitles",
  speech: "p11_speech",
};

export const CB_MODES = [
  { id: "rg", label: "Red–green", cls: "cb-rg" },
  { id: "by", label: "Blue–yellow", cls: "cb-by" },
  { id: "mono", label: "Monochrome", cls: "cb-mono" },
];
const CB_IDS = CB_MODES.map((m) => m.id);

export const FONT_PRESETS = [
  { pct: 100, label: "Normal", sub: "100%" },
  { pct: 125, label: "Large", sub: "125%" },
  { pct: 150, label: "Extra-Large", sub: "150%" },
];
export const BASE_FONT_PX = 17;

function read(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* not persisted */ }
}
const prefersReducedMotion = () => {
  try { return !!window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  catch { return false; }
};

export default function useA11y() {
  const [fontPct, setFontPct] = useState(() => {
    const v = parseInt(read(KEYS.font, "100"), 10);
    return FONT_PRESETS.some((p) => p.pct === v) ? v : 100;   // old step values reset
  });
  const [dark, setDark] = useState(() => read(KEYS.dark, "0") === "1");
  const [hc, setHc] = useState(() => read(KEYS.hc, "0") === "1");
  const [colourBlind, setCb] = useState(() => {
    const v = read(KEYS.cb, "");
    return CB_IDS.includes(v) ? v : "";
  });
  // No stored choice: follow the operating system's setting.
  const [reducedMotion, setRm] = useState(() => {
    const v = read(KEYS.motion, "");
    return v === "" ? prefersReducedMotion() : v === "1";
  });
  const [subtitles, setSubs] = useState(() => read(KEYS.subs, "1") === "1");
  const [speech, setSpeech] = useState(() => read(KEYS.speech, "1") === "1");

  useEffect(() => {
    document.documentElement.style.fontSize = `${(BASE_FONT_PX * fontPct) / 100}px`;
    write(KEYS.font, String(fontPct));
  }, [fontPct]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    write(KEYS.dark, dark ? "1" : "0");
  }, [dark]);
  useEffect(() => {
    document.documentElement.classList.toggle("hc", hc);
    write(KEYS.hc, hc ? "1" : "0");
  }, [hc]);
  useEffect(() => {
    const root = document.documentElement;
    for (const m of CB_MODES) root.classList.toggle(m.cls, colourBlind === m.id);
    write(KEYS.cb, colourBlind);
  }, [colourBlind]);
  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reducedMotion);
    write(KEYS.motion, reducedMotion ? "1" : "0");
  }, [reducedMotion]);
  useEffect(() => { write(KEYS.subs, subtitles ? "1" : "0"); }, [subtitles]);
  useEffect(() => {
    setSpeechEnabled(speech);
    write(KEYS.speech, speech ? "1" : "0");
  }, [speech]);

  const reset = useCallback(() => {
    setFontPct(100); setDark(false); setHc(false); setCb(""); setRm(prefersReducedMotion());
    setSubs(true);
  }, []);

  return {
    fontPct, setFontPct,
    darkMode: dark, setDarkMode: setDark,
    highContrast: hc, setHighContrast: setHc,
    toggleHighContrast: () => setHc((v) => !v),
    colourBlind,
    setColourBlind: (v) => setCb(CB_IDS.includes(v) ? v : ""),
    colourBlindModes: CB_MODES,
    reducedMotion, setReducedMotion: setRm,
    subtitles, setSubtitles: setSubs,
    speech, setSpeech, toggleSpeech: () => setSpeech((v) => !v),
    reset,
  };
}
