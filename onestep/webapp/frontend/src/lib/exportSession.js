/* Builds the two researcher downloads from the server's /summary payload.
 *
 * Readable CSV: ONE tidy table. The seven session-level columns repeat on
 * every row, followed by the per-step breakdown, so it opens in Excel or
 * Sheets and pivots without any reshaping.
 * Full JSON: the summary, every raw event row and the final state.  *
 * Turns the session into CSV/JSON downloads. Formatting, not physics.
*/

export const CSV_COLUMNS = [
  "timestamp", "participant_code", "condition", "procedure_id",
  "total_elapsed_seconds", "mistakes_total", "hazard_responded",
  "step_index", "step_id", "component_id", "expected_action",
  "step_duration_seconds", "step_mistakes",
  // appended AFTER the original columns so nothing already parsing this file
  // shifts: the order options the session ran with, and the number of full
  // static charges that were left unanswered (non-fatal ESD incidents)
  "screws_in_order", "unordered_steps", "esd_incidents",
];

function cell(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildReadableCsv(sum) {
  const stamp = sum.finished_at || new Date().toISOString();
  const base = [
    stamp, sum.participant_code, sum.condition, sum.procedure_id,
    sum.total_elapsed_seconds, sum.mistakes_total,
    sum.hazard && sum.hazard.responded ? "true" : "false",
  ];
  const opts = sum.options || {};
  const extra = [
    opts.screws_in_order ? "true" : "false",
    opts.unordered_steps ? "true" : "false",
    sum.secondary && sum.secondary.esd_incidents != null ? sum.secondary.esd_incidents : 0,
  ];
  const lines = [CSV_COLUMNS.join(",")];
  const steps = sum.steps && sum.steps.length ? sum.steps : [null];
  for (const st of steps) {
    const row = st
      ? [
          st.step_index, st.step_id, st.component_id, st.expected_action,
          st.duration_ms === null ? "" : (st.duration_ms / 1000).toFixed(3),
          st.mistakes,
        ]
      : ["", "", "", "", "", ""];
    lines.push([...base, ...row, ...extra].map(cell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

export function buildFullJson(sum) {
  return JSON.stringify(sum, null, 2);
}

export function exportName(sum, ext) {
  const safe = (v) => String(v || "x").replace(/[^A-Za-z0-9_-]/g, "");
  const t = (sum.finished_at || new Date().toISOString()).replace(/[^0-9]/g, "").slice(0, 14);
  return `p11_${safe(sum.participant_code)}_${safe(sum.condition)}_${safe(sum.procedure_id)}_${t}.${ext}`;
}

export function download(text, filename, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function hazardText(h) {
  if (!h || h.outcome === "not_triggered") return "Not triggered";
  if (h.outcome === "responded_in_time")
    return `Responded in time${h.latency_ms != null ? ` (${(h.latency_ms / 1000).toFixed(1)} s)` : ""}`;
  if (h.outcome === "missed") return "Missed (no response in time)";
  return "Pending";
}
