/* Shown automatically when a session ends (completed, or ended early).
 * Summary numbers come from the server's /summary, so they are the same
 * numbers that are in the log. The survey is part of the study protocol:
 * the dialog has no close button, only "Return to Home / Next Participant". */
import { useEffect, useRef, useState } from "react";
import { getSummary } from "../api.js";
import useFocusTrap from "../hooks/useFocusTrap.js";
import { COND_NAME, PROCEDURE_NAME } from "../lib/labels.js";
import {
  buildFullJson, buildReadableCsv, download, exportName, formatDuration, hazardText,
} from "../lib/exportSession.js";

export const SURVEY_URL = "https://forms.gle/YKjzfyCprbdtJg6o6";

const FAILURE_TEXT = {
  participant_request: "The session was ended early.",
};

const BTN =
  "rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-slate-50";
const PRIMARY =
  "rounded-xl bg-gradient-to-b from-accent to-accentdeep px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-110";

export default function PostSessionModal({ sessionId, ended, failureReason, onFinish }) {
  const ref = useRef(null);
  const [sum, setSum] = useState(null);
  const [err, setErr] = useState(false);
  useFocusTrap(ref, true, { initial: "h2" });

  const load = () => {
    setErr(false);
    getSummary(sessionId).then(setSum).catch(() => setErr(true));
  };
  useEffect(load, [sessionId]);                         // eslint-disable-line

  const rows = sum && [
    ["Participant Code", sum.participant_code],
    ["Condition", COND_NAME[sum.condition] || sum.condition],
    ["Procedure", PROCEDURE_NAME[sum.procedure_id] || sum.procedure_id],
    ["Total Time Elapsed", `${formatDuration(sum.total_elapsed_seconds)} (${sum.total_elapsed_seconds.toFixed(1)} s)`],
    ["Mistakes / Errors", String(sum.mistakes_total)],
    ["Hazard Reaction", hazardText(sum.hazard)],
  ];
  const failure = ended === "aborted"
    ? FAILURE_TEXT[failureReason] || "The session ended early."
    : null;

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-ink/60 p-4 backdrop-blur-sm">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="post-title"
        className="mx-auto my-4 w-[40rem] max-w-full rounded-2xl bg-white p-7 shadow-float"
      >
        <p className="eyebrow mb-1">{ended === "completed" ? "Procedure complete" : "Session ended early"}</p>
        <h2 id="post-title" tabIndex={-1} className="text-2xl font-extrabold text-ink">Session summary</h2>
        {failure && <p className="mt-2 text-sm font-semibold text-red-700">{failure} Data up to this point is saved.</p>}

        {err && (
          <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            Could not load the summary from the server.{" "}
            <button className="font-bold underline" onClick={load}>Try again</button>
          </p>
        )}
        {!sum && !err && <p className="mt-4 text-sm text-muted" role="status">Loading summary…</p>}

        {sum && (
          <>
            <dl className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200">
              {rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
                  <dt className="font-semibold text-muted">{k}</dt>
                  <dd className="text-right font-bold text-ink">{v}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex flex-wrap gap-2">
              <button className={BTN}
                onClick={() => download(buildReadableCsv(sum), exportName(sum, "csv"), "text/csv")}>
                Export Readable CSV
              </button>
              <button className={BTN}
                onClick={() => download(buildFullJson(sum), exportName(sum, "json"), "application/json")}>
                Export Full JSON
              </button>
            </div>
          </>
        )}

        <section className="mt-6 rounded-xl border-2 border-accent/40 bg-sky-50 p-5" aria-labelledby="survey-title">
          <h3 id="survey-title" className="text-lg font-extrabold text-ink">
            Post-Task Usability Survey (Required for Study)
          </h3>
          <p className="mt-1 text-sm text-ink">Please take 2 minutes to rate system usability and task workload.</p>
          <a href={SURVEY_URL} target="_blank" rel="noopener noreferrer"
            className={PRIMARY + " mt-3 inline-block no-underline"}>
            Complete Usability Survey (Google Forms)
          </a>
        </section>

        <button className={BTN + " mt-5 w-full"} onClick={onFinish}>
          Return to Home / Next Participant
        </button>
      </div>
    </div>
  );
}
