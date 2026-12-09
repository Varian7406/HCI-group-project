/* Accessibility controls: text scaling, a high-contrast theme and the three
 * colour-blind modes.
 *
 * Text scaling works by changing the root font size: every Tailwind text
 * and spacing utility is rem-based, so the whole UI scales together.
 * High contrast is an `hc` class on <html>; index.css re-skins the main
 * surfaces under it (black panels, white text, amber accents).
 *
 * Both choices persist in localStorage: they are per-viewer display
 * preferences, never part of the session data.
 */
import { useEffect, useState } from "react";

const FONT_KEY = "p11_font_scale";
const HC_KEY = "p11_high_contrast";
const CB_KEY = "p11_colour_blind";

/* Red-green covers the whole protan/deutan family (about 99% of colour
 * vision deficiency); blue-yellow is tritanopia; "mono" is total colour
 * blindness. The classes are defined in index.css, the matrices in
 * index.html. */
export const CB_MODES = [
  { id: "rg", label: "Red–green", cls: "cb-rg" },
  { id: "by", label: "Blue–yellow", cls: "cb-by" },
  { id: "mono", label: "Monochrome", cls: "cb-mono" },
];
const CB_IDS = CB_MODES.map((m) => m.id);
export const FONT_STEPS = [1, 1.12, 1.26, 1.42];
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
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode: preference just won't persist */
  }
}

export default function useA11y() {
  const [fontStep, setFontStep] = useState(() => {
    const v = parseFloat(read(FONT_KEY, "1"));
    return FONT_STEPS.includes(v) ? FONT_STEPS.indexOf(v) : 0;
  });
  const [hc, setHc] = useState(() => read(HC_KEY, "0") === "1");
  const [colourBlind, setColourBlindState] = useState(() => {
    const v = read(CB_KEY, "");
    return CB_IDS.includes(v) ? v : "";
  });

  useEffect(() => {
    document.documentElement.style.fontSize = `${BASE_FONT_PX * FONT_STEPS[fontStep]}px`;
    write(FONT_KEY, String(FONT_STEPS[fontStep]));
  }, [fontStep]);

  useEffect(() => {
    document.documentElement.classList.toggle("hc", hc);
    write(HC_KEY, hc ? "1" : "0");
  }, [hc]);

  useEffect(() => {
    const root = document.documentElement;
    for (const m of CB_MODES) root.classList.toggle(m.cls, colourBlind === m.id);
    write(CB_KEY, colourBlind);
  }, [colourBlind]);

  return {
    fontScale: FONT_STEPS[fontStep],
    fontStep,
    setFontStep,
    zoomIn: () => setFontStep((v) => Math.min(v + 1, FONT_STEPS.length - 1)),
    zoomOut: () => setFontStep((v) => Math.max(v - 1, 0)),
    highContrast: hc,
    toggleHighContrast: () => setHc((v) => !v),
    colourBlind,
    setColourBlind: (v) => setColourBlindState(CB_IDS.includes(v) ? v : ""),
    colourBlindModes: CB_MODES,
  };
}
