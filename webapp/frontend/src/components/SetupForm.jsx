/* Researcher setup screen: participant code (empty = guest mode), ONE
 * condition pick (A/B/C), procedure, practice toggle. Fields mirror the
 * server's SessionStart model; validation errors surface here. */
import { useState } from "react";

const FIELD =
  "mt-1.5 w-full appearance-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 " +
  "text-base font-normal text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15";

const COND_LABEL = {
  A: "Pictured manual",
  B: "Step overlay",
  C: "Overlay + explanation",
};

export default function SetupForm({ onStart, error, notice }) {
  const [code, setCode] = useState("");
  const [cond, setCond] = useState("A");
  const [proc, setProc] = useState("pc_ram");
  const [practice, setPractice] = useState(true);
  const guest = code.trim() === "";

  return (
    <section className="relative w-[30rem] max-w-full overflow-hidden rounded-[1.4rem] border border-white/70 bg-white/95 shadow-card">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-28 bg-gradient-to-b from-[#edf3ff] to-transparent" />
      <div className="relative z-10 px-8 pb-7 pt-8">
        <p className="eyebrow mb-2">Researcher</p>
        <h2 className="text-2xl font-extrabold leading-tight text-ink">Session setup</h2>
        <p className="mt-1.5 text-sm text-muted">
          One condition per session. Everything is logged locally.
        </p>

        <div className="mt-6 space-y-4">
          <label className="block text-sm font-bold text-ink">
            Participant code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. P07 — leave empty for guest mode"
              autoComplete="off"
              className={FIELD}
            />
          </label>

          {guest && (
            <p className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-sm text-sky-900">
              No code entered: this session will run as <strong>guest</strong>.
            </p>
          )}

          <div className="grid grid-cols-1 gap-4">
            <label className="block text-sm font-bold text-ink">
              Condition
              <select value={cond} onChange={(e) => setCond(e.target.value)} className={FIELD}>
                <option value="A">A — pictured manual</option>
                <option value="B">B — step overlay</option>
                <option value="C">C — overlay + explanation</option>
              </select>
            </label>

            <label className="block text-sm font-bold text-ink">
              Procedure
              <select value={proc} onChange={(e) => setProc(e.target.value)} className={FIELD}>
                <option value="pc_ram">RAM replacement</option>
                <option value="pc_gpu">Graphics card replacement</option>
                <option value="pc_fan">Case fan replacement</option>
                <option value="balanced_random">Balanced random</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3">
            <div>
              <p className="text-sm font-bold text-ink">Practice mode</p>
              <p className="text-xs text-muted">Rehearse first; practice runs are flagged in the logs.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={practice}
              onClick={() => setPractice((v) => !v)}
              className={
                "relative h-7 w-12 shrink-0 rounded-full transition-colors " +
                (practice ? "bg-accentdeep" : "bg-slate-300")
              }
            >
              <span
                className={
                  "absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all " +
                  (practice ? "left-[1.4rem]" : "left-0.5")
                }
              />
            </button>
          </div>

          {notice && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
              {notice}
            </p>
          )}
          {error && (
            <p className="error rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
        </div>

        <button
          onClick={() =>
            onStart({
              // Sanitized per the study spec: letters, digits, underscores,
              // dashes; the server enforces 2-32 chars (empty = guest mode).
              participant_code: code.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "GUEST",
              condition: cond,
              procedure_id: proc,
              is_practice: practice,
            })
          }
          className="mt-6 w-full rounded-xl bg-gradient-to-b from-accent to-accentdeep px-4 py-3 text-base font-bold text-white shadow-[0_10px_24px_-12px_rgba(28,78,216,.9)] transition hover:brightness-110"
        >
          Start session
        </button>

        <p className="mt-4 text-xs text-muted">
          Condition <strong className="text-ink">{cond}</strong> · {COND_LABEL[cond]} — logs land in{" "}
          <code className="font-mono text-[0.82rem]">data/raw-local/&lt;session_id&gt;/</code>.
        </p>
      </div>
    </section>
  );
}
