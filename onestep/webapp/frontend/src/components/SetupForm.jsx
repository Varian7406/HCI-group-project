/* Session setup, two modes.
 *
 * Participant (default): a streamlined screen. The participant code is an
 * OPEN field (any number) that only accepts the shape PXX - the letter P and
 * two digits - and is left empty for a guest / practice run. The guidance
 * condition (A / B / C) and the procedure are the participant's own choice;
 * "Assign automatically" hands the choice to the server's balanced allocator.
 *
 * Researcher: the same choices plus a free-text code and the practice toggle.
 * Reached from the bottom of the welcome page.
 *
 * Both forms carry the two order options:
 *   - screws in order  (any condition, any procedure; off = any screw first)
 *   - steps in any order (condition A only; off = the scripted order)
  *
 * The setup form. Collects a handful of settings and POSTs them; the
 * server does the thinking.
*/
import { useId, useRef, useState } from "react";

const FIELD =
  "mt-1.5 w-full appearance-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 " +
  "text-base font-normal text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15";

const PRIMARY =
  "mt-6 w-full rounded-xl bg-gradient-to-b from-accent to-accentdeep px-4 py-3 text-base font-bold text-white " +
  "shadow-[0_10px_24px_-12px_rgba(28,78,216,.9)] transition hover:brightness-110";

const COND_LABEL = {
  A: "Pictured manual",
  B: "Step overlay",
  C: "Overlay + explanation",
};

const CONDITIONS = [
  ["A", "A – Pictured manual"],
  ["B", "B – Step overlay"],
  ["C", "C – Overlay + explanation"],
];

const PROCEDURES = [
  ["pc_ram", "RAM"],
  ["pc_gpu", "GPU"],
  ["pc_fan", "Case Fan"],
  ["balanced_random", "Balanced Random"],
];

/* ---- participant code: open, but only ever shaped like PXX ---- */

/* Live mask: uppercase, a single leading P, at most two digits. Anything
 * else is dropped as it is typed, so the field can never hold another shape.
 * A bare digit gets its P (typing "7" shows "P7"); a bare "P" is kept so the
 * participant can carry on typing. */
export function maskParticipantCode(raw) {
  const up = String(raw ?? "").toUpperCase();
  const digits = up.replace(/\D/g, "").slice(0, 2);
  if (digits) return `P${digits}`;
  return up.startsWith("P") ? "P" : "";
}

/* "P7" -> "P07"; "P07" -> "P07"; "", "P" -> null (not a finished code). */
export function normaliseParticipantCode(code) {
  const m = /^P(\d{1,2})$/.exec(String(code ?? ""));
  return m ? `P${m[1].padStart(2, "0")}` : null;
}

function Banners({ notice, error }) {
  return (
    <>
      {notice && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{notice}</p>
      )}
      {error && (
        <p role="alert" className="error rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

/* One on/off row: label + hint on the left, an ARIA switch on the right. */
function Switch({ label, hint, checked, onChange, disabled = false }) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const hintId = `${uid}-hint`;
  return (
    <div
      className={
        "flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3 " +
        (disabled ? "opacity-60" : "")
      }
    >
      <div className="min-w-0">
        <p id={labelId} className="text-sm font-bold text-ink">{label}</p>
        <p id={hintId} className="text-xs text-muted">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={
          "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed " +
          (checked ? "bg-accentdeep" : "bg-slate-300")
        }
      >
        <span
          className={
            "absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all " +
            (checked ? "left-[1.4rem]" : "left-0.5")
          }
        />
      </button>
    </div>
  );
}

/* The two order switches shared by both forms. `cond` is the chosen
 * condition: unordered steps only exist for the pictured manual (A), so the
 * switch is shown but locked for anything else. */
function OrderOptions({ cond, screwsInOrder, onScrews, unordered, onUnordered }) {
  const isA = cond === "A";
  return (
    <div role="group" aria-label="Order options" className="space-y-3">
      <Switch
        label="Remove screws in order"
        hint="Off: any screw can come out first. On: follow the listed order."
        checked={screwsInOrder}
        onChange={onScrews}
      />
      <Switch
        label="Allow steps in any order"
        hint={
          isA
            ? "Steps that do not depend on each other can be done in either order."
            : "Only available with condition A (pictured manual)."
        }
        checked={isA && unordered}
        onChange={onUnordered}
        disabled={!isA}
      />
    </div>
  );
}

function ParticipantSetup({ onStart, error, notice }) {
  const [code, setCode] = useState("");
  const [cond, setCond] = useState("A");
  const [proc, setProc] = useState("balanced_random");
  const [screwsInOrder, setScrewsInOrder] = useState(false);
  const [unordered, setUnordered] = useState(false);
  const [codeError, setCodeError] = useState("");
  const codeRef = useRef(null);
  const guest = code === "";
  const codeHint = useId();

  const submit = () => {
    const finished = code === "" ? "" : normaliseParticipantCode(code);
    if (finished === null) {
      setCodeError("Finish the code: the letter P and two digits, for example P07.");
      if (codeRef.current) codeRef.current.focus();
      return;
    }
    setCodeError("");
    onStart({
      participant_code: finished || "GUEST",
      condition: cond,
      procedure_id: proc,
      is_practice: finished === "",
      screws_in_order: screwsInOrder,
      unordered_steps: cond === "A" && unordered,
    });
  };

  return (
    <>
      <p className="eyebrow mb-2">Participant</p>
      <h2 className="text-2xl font-extrabold leading-tight text-ink">Ready when you are</h2>
      <p className="mt-1.5 text-sm text-muted">Enter your code, pick your guidance style and the task, then start.</p>

      <div className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-bold text-ink">
            Participant Code
            <input
              ref={codeRef}
              value={code}
              onChange={(e) => { setCode(maskParticipantCode(e.target.value)); setCodeError(""); }}
              onBlur={() => {
                const n = normaliseParticipantCode(code);
                if (n) setCode(n);
              }}
              placeholder="PXX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={codeError ? "true" : undefined}
              aria-describedby={codeHint}
              className={FIELD + " font-mono tracking-widest"}
            />
          </label>
          <p id={codeHint} className="mt-1.5 text-xs text-muted">
            The letter P and two digits, like P07. Leave it empty to try the system as a guest.
          </p>
          {codeError && (
            <p role="alert" className="error mt-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-700">
              {codeError}
            </p>
          )}
        </div>

        {guest && (
          <p className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-sm text-sky-900">
            Running as Guest / Practice
          </p>
        )}

        <label className="block text-sm font-bold text-ink">
          Condition
          <select value={cond} onChange={(e) => setCond(e.target.value)} className={FIELD}>
            {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            <option value="auto">Assign automatically (balanced)</option>
          </select>
        </label>

        <label className="block text-sm font-bold text-ink">
          Procedure
          <select value={proc} onChange={(e) => setProc(e.target.value)} className={FIELD}>
            {PROCEDURES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>

        <OrderOptions
          cond={cond}
          screwsInOrder={screwsInOrder}
          onScrews={setScrewsInOrder}
          unordered={unordered}
          onUnordered={setUnordered}
        />
        <Banners notice={notice} error={error} />
      </div>

      <button className={PRIMARY} onClick={submit}>
        Start Participant Run
      </button>
    </>
  );
}

function ResearcherSetup({ onStart, onBack, error, notice }) {
  const [code, setCode] = useState("");
  const [cond, setCond] = useState("A");
  const [proc, setProc] = useState("pc_ram");
  const [practice, setPractice] = useState(true);
  const [screwsInOrder, setScrewsInOrder] = useState(false);
  const [unordered, setUnordered] = useState(false);
  const guest = code.trim() === "";

  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-ink transition hover:bg-slate-50"
      >
        ← Return to Participant View
      </button>
      <p className="eyebrow mb-2">Researcher</p>
      <h2 className="text-2xl font-extrabold leading-tight text-ink">Session setup</h2>
      <p className="mt-1.5 text-sm text-muted">One condition per session. Everything is logged locally.</p>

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
              {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>

          <label className="block text-sm font-bold text-ink">
            Procedure
            <select value={proc} onChange={(e) => setProc(e.target.value)} className={FIELD}>
              {PROCEDURES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>

        <Switch
          label="Practice Mode"
          hint="Rehearse first; practice runs are flagged in the logs."
          checked={practice}
          onChange={setPractice}
        />
        <OrderOptions
          cond={cond}
          screwsInOrder={screwsInOrder}
          onScrews={setScrewsInOrder}
          unordered={unordered}
          onUnordered={setUnordered}
        />
        <Banners notice={notice} error={error} />
      </div>

      <button
        className={PRIMARY}
        onClick={() =>
          onStart({
            // Sanitized per the study spec: letters, digits, underscores,
            // dashes; the server enforces 2-32 chars (empty = guest mode).
            participant_code: code.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "GUEST",
            condition: cond,
            procedure_id: proc,
            is_practice: practice,
            screws_in_order: screwsInOrder,
            unordered_steps: cond === "A" && unordered,
          })
        }
      >
        Start session
      </button>

      <p className="mt-4 text-xs text-muted">
        Condition <strong className="text-ink">{cond}</strong> · {COND_LABEL[cond]} — logs land in{" "}
        <code className="font-mono text-[0.82rem]">data/raw-local/&lt;session_id&gt;/</code>.
      </p>
    </>
  );
}

export default function SetupForm({ mode = "participant", onStart, onBack, error, notice }) {
  return (
    <section className="panel-card relative w-[30rem] max-w-full overflow-hidden rounded-[1.4rem] border border-white/70 bg-[#fffaf7]/95 shadow-card">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-28 bg-gradient-to-b from-[#f6ddd5] to-transparent" />
      <div className="relative z-10 px-8 pb-7 pt-8">
        {mode === "researcher"
          ? <ResearcherSetup onStart={onStart} onBack={onBack} error={error} notice={notice} />
          : <ParticipantSetup onStart={onStart} error={error} notice={notice} />}
      </div>
    </section>
  );
}
