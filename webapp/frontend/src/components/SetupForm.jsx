/* Researcher setup screen: participant code (empty = guest mode), ONE
 * condition pick (A/B/C), procedure, practice toggle. Fields mirror the
 * server's SessionStart model; validation errors surface here. */
import { useState } from "react";

export default function SetupForm({ onStart, error, notice }) {
  const [code, setCode] = useState("");
  const [cond, setCond] = useState("A");
  const [proc, setProc] = useState("pc_ram");
  const [practice, setPractice] = useState(true);
  const guest = code.trim() === "";

  return (
    <section className="card bg-white/85 backdrop-blur rounded-2xl border border-slate-200 shadow-lg p-8 w-[26rem]">
      <h2 className="text-lg font-bold text-ink mb-4">Session setup (researcher)</h2>

      <label className="block mb-4 text-sm font-semibold text-muted">
        Participant code
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="e.g. P07 — leave empty for guest mode"
          autoComplete="off"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-ink font-normal focus:outline-none focus:ring-2 focus:ring-accent"
        />
      </label>

      {guest && (
        <p className="mb-4 rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-sm text-sky-800">
          No code entered: this session will run as <strong>guest</strong>.
        </p>
      )}

      <label className="block mb-4 text-sm font-semibold text-muted">
        Condition (one per session)
        <select
          value={cond}
          onChange={(e) => setCond(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-ink font-normal bg-white focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="A">A — pictured manual</option>
          <option value="B">B — step overlay</option>
          <option value="C">C — overlay + explanation</option>
        </select>
      </label>

      <label className="block mb-4 text-sm font-semibold text-muted">
        Procedure
        <select
          value={proc}
          onChange={(e) => setProc(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-ink font-normal bg-white focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="pc_ram">RAM replacement</option>
          <option value="pc_gpu">Graphics card replacement</option>
          <option value="pc_fan">Case fan replacement</option>
        </select>
      </label>

      <label className="flex items-center gap-2 mb-5 text-sm text-muted">
        <input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} />
        Practice mode
      </label>

      {notice && <p className="mb-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800">{notice}</p>}
      {error && <p className="error text-sm text-red-600 mb-3">{error}</p>}

      <button
        onClick={() => onStart({
          participant_code: code.trim() || "GUEST",
          condition: cond,
          procedure_id: proc,
          is_practice: practice,
        })}
        className="w-full rounded-lg bg-accentdeep hover:bg-accent text-white font-bold py-2.5 transition-colors"
      >
        Start session
      </button>

      <p className="note mt-4 text-xs text-muted">
        Logs land in <code className="font-mono">data/raw-local/&lt;session_id&gt;/</code>.
      </p>
    </section>
  );
}
