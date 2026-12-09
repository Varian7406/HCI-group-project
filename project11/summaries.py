"""One summary row per finished session: data/participant_summaries.csv.

The event CSVs are the raw record; this file is the researcher's quick
overview, one line per session with the headline numbers, appended when the
session finishes (completed or aborted) so it can never duplicate.  Written
by the server's _after_change, which runs exactly once per session.
"""
import csv
from pathlib import Path

FIELDS = [
    "session_id", "participant_code", "condition", "task_id", "is_practice",
    "outcome", "failure_reason", "elapsed_ms",
    "steps_completed", "total_steps", "wrong_clicks", "hints_taken",
    "secondary_corrections", "secondary_opportunities", "secondary_misses",
    "ended_at",
]


def append_summary(path: Path, ctrl, ended_at: str) -> None:
    """Append ctrl's final row to the summaries CSV at path."""
    path.parent.mkdir(parents=True, exist_ok=True)
    write_header = not path.exists()
    c = ctrl
    row = {
        "session_id": c.ctx.session_id,
        "participant_code": c.ctx.participant_code,
        "condition": c.ctx.condition.value,
        "task_id": c.ctx.task_id,
        "is_practice": c.ctx.is_practice,
        "outcome": "completed" if c.completed else "aborted",
        "failure_reason": c.failure_reason,
        "elapsed_ms": c.sched.elapsed_ms(),
        "steps_completed": len(c.proc.steps) if c.completed else c.step_index,
        "total_steps": len(c.proc.steps),
        "wrong_clicks": c.total_wrong,
        "hints_taken": c.hints_taken,
        "secondary_corrections": c.secondary.state.corrections,
        "secondary_opportunities": c.secondary.state.opportunities,
        "secondary_misses": c.secondary.misses,
        "ended_at": ended_at,
    }
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        if write_header:
            w.writeheader()
        w.writerow(row)
