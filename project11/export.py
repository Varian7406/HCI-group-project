"""End-of-session outputs: the numbers and the files.

build_summary() produces the dict the post-session screen shows and the
full-JSON download carries; append_summary() adds the one-line-per-session
row to data/participant_summaries.csv, the researcher's quick overview,
appended exactly once per session (completed or aborted) by the server's
_after_change so it can never duplicate.  Both are pure functions over the
controller and the logger's in-memory rows, so they unit-test without a
server.  One file because they are the same job from two angles: the fancy
per-session view and the flat running ledger.
"""

# Numbers out, files out. That's the whole file.
import csv
from pathlib import Path
from typing import Dict, List

from typing import Dict, List


def hazard_summary(ctrl) -> dict:
    h = ctrl.hazard
    triggered = bool(h.state.active or h.state.responded)
    if not triggered:
        outcome = "not_triggered"
    elif h.state.active:
        outcome = "pending"
    elif h.state.correct:
        outcome = "responded_in_time"
    else:
        outcome = "missed"
    return {
        "triggered": triggered,
        "responded": bool(h.state.responded and h.state.correct),
        "outcome": outcome,
        "latency_ms": h.latency_ms() if h.state.correct else None,
    }


def step_breakdown(procedure, rows: List[dict]) -> List[dict]:
    """Per-step timing and mistakes, rebuilt from the event rows."""
    steps: Dict[str, dict] = {}
    for i, st in enumerate(procedure.steps):
        steps[st.id] = {
            "step_index": i, "step_id": st.id,
            "component_id": st.component_id,
            "expected_action": st.expected_action,
            "instruction": st.instruction,
            "presented_ms": None, "completed_ms": None,
            "duration_ms": None, "mistakes": 0, "skipped": False,
        }
    for r in rows:
        rec = steps.get(r.get("step_id"))
        if rec is None:
            continue
        et = r["event_type"]
        if et == "STEP_PRESENTED" and rec["presented_ms"] is None:
            rec["presented_ms"] = r["elapsed_ms"]
        elif et == "ACTION_ACCEPTED":
            rec["completed_ms"] = r["elapsed_ms"]
        elif et == "FASTENER_STEP_SKIPPED":
            rec["completed_ms"] = r["elapsed_ms"]
            rec["skipped"] = True
        elif et in ("ACTION_REJECTED", "FASTENER_REJECTED"):
            rec["mistakes"] += 1
    recs = list(steps.values())
    for rec in recs:
        if rec["presented_ms"] is not None and rec["completed_ms"] is not None:
            rec["duration_ms"] = max(0, rec["completed_ms"] - rec["presented_ms"])
    # Done before a step that comes earlier in the script (only possible when
    # the session allowed screws / steps in any order).
    for rec in recs:
        rec["out_of_order"] = bool(
            rec["completed_ms"] is not None and not rec["skipped"]
            and any(o["step_index"] < rec["step_index"]
                    and o["completed_ms"] is not None
                    and o["completed_ms"] > rec["completed_ms"]
                    for o in recs))
    return recs


def build_summary(ctrl, procedure, rows: List[dict],
                  started_at: str, finished_at: str) -> dict:
    elapsed = ctrl.sched.elapsed_ms()
    return {
        "participant_code": ctrl.ctx.participant_code,
        "session_id": ctrl.ctx.session_id,
        "condition": ctrl.ctx.condition.value,
        "procedure_id": procedure.procedure_id,
        "task_id": ctrl.ctx.task_id,
        "is_practice": ctrl.ctx.is_practice,
        "completed": ctrl.completed,
        "aborted": ctrl.aborted,
        "failure_reason": ctrl.failure_reason,
        "started_at": started_at,
        "finished_at": finished_at,
        "total_elapsed_ms": elapsed,
        "total_elapsed_seconds": round(elapsed / 1000.0, 3),
        "mistakes_total": ctrl.total_wrong,
        "hints_taken": ctrl.hints_taken,
        "options": {
            "screws_in_order": ctrl.ctx.screws_in_order,
            "unordered_steps": ctrl.ctx.unordered_steps,
        },
        "hazard": hazard_summary(ctrl),
        "secondary": {
            "corrections": ctrl.secondary.state.corrections,
            "opportunities": ctrl.secondary.state.opportunities,
            "misses": ctrl.secondary.misses,
            "esd_incidents": ctrl.secondary.state.incidents,
        },
        "steps": step_breakdown(procedure, rows),
    }


# ---------------------------------------------------------------------------
# The flat running ledger: one row per finished session
# ---------------------------------------------------------------------------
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
