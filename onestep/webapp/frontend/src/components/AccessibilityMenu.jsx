/* Global accessibility drawer. The button lives in the header, which is on
 * every screen, so the options are one click away from the welcome page to
 * the post-session summary. Changes apply live and persist. */
import { useRef } from "react";
import useFocusTrap from "../hooks/useFocusTrap.js";
import { FONT_PRESETS } from "../hooks/useA11y.js";

function Switch({ id, label, hint, checked, onChange }) {
  return (
    <div className="flex items-start justify-between gap-3 py-3">
      <div>
        <label htmlFor={id} className="text-sm font-bold text-ink">{label}</label>
        {hint && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onClick={() => onChange(!checked)}
        className={"relative h-7 w-12 shrink-0 rounded-full transition-colors " + (checked ? "bg-accentdeep" : "bg-slate-400")}
      >
        <span className={"absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all " + (checked ? "left-[1.4rem]" : "left-0.5")} />
        <span className="sr-only">{checked ? "On" : "Off"}</span>
      </button>
    </div>
  );
}

export default function AccessibilityMenu({ open, onClose, a11y, showSpeech = true }) {
  const ref = useRef(null);
  useFocusTrap(ref, open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="a11y-title"
        className="a11y-drawer absolute right-0 top-0 flex h-full w-[24rem] max-w-full flex-col overflow-y-auto bg-white p-6 shadow-float"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="a11y-title" className="text-xl font-extrabold text-ink">Accessibility Options</h2>
          <button type="button" onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-bold text-ink hover:bg-slate-50">
            Close
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">Changes apply immediately and are remembered on this device.</p>

        <fieldset className="mt-5">
          <legend className="text-sm font-bold text-ink">Text size</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {FONT_PRESETS.map((p) => (
              <label key={p.pct}
                className={"cursor-pointer rounded-xl border-2 px-2 py-2 text-center text-sm font-bold " +
                  (a11y.fontPct === p.pct ? "border-accentdeep bg-sky-50 text-ink" : "border-slate-300 text-ink")}>
                <input type="radio" name="font-size" className="sr-only" checked={a11y.fontPct === p.pct}
                  onChange={() => a11y.setFontPct(p.pct)} />
                {p.label}
                <span className="block text-xs font-medium text-muted">{p.sub}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-2 divide-y divide-slate-200">
          <Switch id="opt-dark" label="Dark mode"
            hint="Dark slate colours that are easier on the eyes in a dim room. The 2D schematic and the toolbox follow."
            checked={a11y.darkMode} onChange={a11y.setDarkMode} />
          <Switch id="opt-hc" label="High contrast"
            hint="White text on near-black with strong borders (WCAG AAA)."
            checked={a11y.highContrast} onChange={a11y.setHighContrast} />
          <Switch id="opt-motion" label="Reduce motion"
            hint="No camera auto-orbit, pulsing highlights, slide animations or transitions."
            checked={a11y.reducedMotion} onChange={a11y.setReducedMotion} />
          <Switch id="opt-subs" label="Subtitles"
            hint="Show on-screen captions whenever audio or speech plays."
            checked={a11y.subtitles} onChange={a11y.setSubtitles} />
          {showSpeech && (
            <Switch id="opt-speech" label="Speech guidance"
              hint="Spoken briefing and spoken instructions. Off = muted; text stays."
              checked={a11y.speech} onChange={a11y.setSpeech} />
          )}
        </div>

        <div className="mt-3">
          <label htmlFor="opt-cb" className="text-sm font-bold text-ink">Colour-blindness mode</label>
          <select id="opt-cb" value={a11y.colourBlind} onChange={(e) => a11y.setColourBlind(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-ink">
            <option value="">None</option>
            {a11y.colourBlindModes.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </div>

        <button type="button" onClick={a11y.reset}
          className="mt-6 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-ink hover:bg-slate-50">
          Reset to defaults
        </button>
      </div>
    </div>
  );
}
