"""Thin FastAPI adapter: web frontend <-> project11 experiment engine.

The engine (project11.controller + event_logger) stays the SINGLE
authoritative copy of the experiment logic. This server never re-implements
task rules; it creates one SessionController per browser session and drives
it from the API.

Run from the repo root:
    python -m pip install -r requirements-web.txt
    python -m uvicorn webapp.server:app --port 8000
Then open http://127.0.0.1:8000 in Firefox.

Timing: the server's pause-aware Scheduler (perf_counter) is the only
authoritative clock. Browser timestamps are never mixed with server times.
The secondary task and hazard expiry advance on every state poll, so the
browser polls every 250 ms; event times are server-side to the millisecond.
"""
from __future__ import annotations

import itertools
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional, Tuple

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from project11.controller import SessionContext, SessionController
from project11.event_logger import EventLogger
from project11.models import Condition
from project11.summaries import append_summary
from project11.procedure_loader import load_procedure
from project11.scheduler import Scheduler, now_ms

ROOT = Path(__file__).resolve().parents[1]
SUMMARIES_PATH = ROOT / "data" / "participant_summaries.csv"
ASSETS = ROOT / "assets"
STATIC = ROOT / "webapp" / "static"

app = FastAPI(title="Project 11 web adapter")

_PROCEDURES: Dict[str, object] = {}

# "balanced_random" hands the three PC procedures out round-robin so
# conditions x procedures stay balanced across participants without a
# researcher keeping count.  In-memory on purpose: it resets when the server
# restarts, which is the start of a lab day anyway.
_BALANCED_RANDOM = itertools.cycle(["pc_ram", "pc_gpu", "pc_fan"])

# Participant codes: letters, digits, underscores, dashes, 2-32 characters
# (an empty code means guest mode and is handled in start_session).
_CODE_RE = re.compile(r"^[A-Za-z0-9_-]{2,32}$")


def _procedure(pid: str):
    if pid not in _PROCEDURES:
        path = ASSETS / "procedures" / f"{pid}.json"
        if not path.exists():
            raise HTTPException(400, f"unknown procedure '{pid}'")
        try:
            _PROCEDURES[pid] = load_procedure(path)
        except ValueError as e:
            raise HTTPException(500, f"procedure '{pid}' is invalid: {e}")
    return _PROCEDURES[pid]


# --------------------------------------------------------------------------
# Request bodies
# --------------------------------------------------------------------------
class SessionStart(BaseModel):
    # Guest mode: an empty or whitespace-only code runs the session as
    # "GUEST"; anything else must be 2-32 sanitized characters.
    participant_code: str = Field("GUEST", max_length=32)
    condition: str = Field(pattern=r"^[ABC]$")   # ONE condition per session
    procedure_id: str = "pc_ram"
    task_id: str = "task_01"
    is_practice: bool = False


class ActionReq(BaseModel):
    component_id: str
    action_seq: int = Field(ge=0)
    x_source: float = Field(0.5, ge=0.0, le=1.0)
    y_source: float = Field(0.5, ge=0.0, le=1.0)
    # Case-fastener interactions only ("remove"/"install"); ignored for
    # every other component.  Fastener clicks never advance a step.
    fastener_action: str = ""


# --------------------------------------------------------------------------
# One browser session = one controller + one logger (mirrors MainWindow)
# --------------------------------------------------------------------------
class WebSession:
    def __init__(self, req: SessionStart, sid: str):
        proc = _procedure(req.procedure_id)
        self.procedure = proc
        self.condition = Condition(req.condition)
        self.attempt_id = uuid.uuid4().hex[:8]
        log_dir = ROOT / "data" / "raw-local" / sid
        self.logger = EventLogger(
            log_dir / f"attempt_{self.condition.value}_{self.attempt_id}.csv",
            self.attempt_id,
        )
        ctx = SessionContext(
            participant_code=req.participant_code,
            session_id=sid,
            condition=self.condition,
            # Vestigial since sessions became single-condition: the log
            # schema keeps the column (schema_version 1) and it is always 1.
            # Counterbalancing now happens ACROSS sessions, researcher-side.
            condition_order=1,
            is_practice=req.is_practice,
            task_id=req.task_id,
        )
        self.ctrl = SessionController(proc, ctx, self.logger, Scheduler())
        self.ctrl.start(now_ms())
        self.seq = self.logger._n          # events written so far
        self.action_seq = 0                # last action_seq accepted
        self.last_reply: Optional[dict] = None
        self.finished = False

    # -- helpers ------------------------------------------------------------
    def _tick(self) -> None:
        """Advance secondary drift and hazard expiry to 'now' (poll-driven)."""
        if self.finished:
            return
        t = now_ms()
        self.ctrl.secondary.tick(t)
        self.ctrl.check_overheat(t)
        self.ctrl.hazard.miss_if_expired(t)

    def _after_change(self) -> None:
        self.seq = self.logger._n
        if (self.ctrl.completed or self.ctrl.aborted) and not self.finished:
            self.finished = True
            # One summary row per session, exactly here: this branch runs once.
            append_summary(
                SUMMARIES_PATH,
                self.ctrl,
                datetime.now(timezone.utc).isoformat(timespec="seconds"),
            )
            self.logger.close()

    def state(self) -> dict:
        self._tick()
        c = self.ctrl
        step = c.current_step()
        show_target = c.ctx.condition != Condition.A_MANUAL
        hazard = None
        if c.hazard.state.active and not c.hazard.state.responded:
            remaining = max(
                0,
                c.hazard.cfg.response_window_ms
                - (now_ms() - c.hazard.state.presented_at_ms),
            )
            hazard = {"message": c.hazard.cfg.message, "remaining_ms": remaining}
        s = c.secondary.snapshot()
        cycle = self.procedure.fastener_cycle
        return {
            "seq": self.seq,
            "session_id": c.ctx.session_id,
            "condition": c.ctx.condition.value,
            "is_practice": c.ctx.is_practice,
            "procedure": self.procedure.procedure_id,
            "step_index": c.step_index,
            "total_steps": len(self.procedure.steps),
            "step_id": step.id,
            "step_ids": [st.id for st in self.procedure.steps],
            # Per-step targets so the frontend can derive component states
            # (what is removed, what is back in) without hardcoding a
            # procedure's step layout.
            "steps": [
                {"id": st.id, "component_id": st.component_id,
                 "expected_action": st.expected_action}
                for st in self.procedure.steps
            ],
            "last_completed_step_id": c.last_completed_step_id,
            "wrong_count": c.wrong_on_step,
            "hint_ready": c.hint_ready,
            "instruction": step.instruction,
            # Condition C only: the explanation is the manipulation.
            "explanation": (step.explanation or "") if c.ctx.condition == Condition.C_EXPLANATORY else "",
            # Conditions B and C highlight the target; A never does.
            "target_component": step.component_id if show_target else "",
            # Fastener cycle: which case fasteners are out right now, so the
            # frontend can render screw/bolt states.  Null without a cycle.
            "fastener_cycle": ({
                "panel": cycle.panel,
                "fasteners": list(cycle.fasteners),
                "out": sorted(c._fasteners_out),
                "panel_reinstalled": c._panel_reinstalled,
            } if cycle else None),
            "hazard": hazard,
            "secondary": s,
            "elapsed_ms": c.sched.elapsed_ms(),
            "completed": c.completed,
            "aborted": c.aborted,
            "failure_reason": c.failure_reason,
            "paused": c.sched._paused_at is not None,
        }

    def _reply(self, extra: dict) -> dict:
        return {"state": self.state(), **extra}


# --------------------------------------------------------------------------
# API
# --------------------------------------------------------------------------
_SESSIONS: Dict[str, WebSession] = {}


def _get(sid: str) -> WebSession:
    sess = _SESSIONS.get(sid)
    if sess is None:
        raise HTTPException(404, "unknown session")
    return sess


@app.post("/api/session", status_code=201)
def start_session(req: SessionStart):
    # "balanced_random" resolves to the next procedure in the round-robin
    # (the state reports the resolved procedure, never the keyword).
    if req.procedure_id == "balanced_random":
        req.procedure_id = next(_BALANCED_RANDOM)
    sid = uuid.uuid4().hex[:12]
    # Empty / whitespace-only codes mean "no participant code": guest mode.
    # Anything unsanitized or too short gets a meaningful error instead of a
    # cryptic 422.
    code = req.participant_code.strip()
    if not code:
        code = "GUEST"
    elif not _CODE_RE.match(code):
        raise HTTPException(
            422,
            "participant code must be 2-32 characters using only letters, "
            "digits, underscores and dashes "
            "(or leave it empty to run as guest)",
        )
    req.participant_code = code
    try:
        sess = WebSession(req, sid)
    except ValueError as e:
        raise HTTPException(400, f"cannot start session: {e}")
    _SESSIONS[sid] = sess
    return {"session_id": sid, "state": sess.state()}


@app.get("/api/session/{sid}/state")
def get_state(sid: str):
    return _get(sid).state()


@app.post("/api/session/{sid}/action")
def submit_action(sid: str, req: ActionReq):
    sess = _get(sid)
    if sess.finished:
        raise HTTPException(409, "session already ended")
    if req.action_seq < sess.action_seq:
        raise HTTPException(409, "stale action_seq; refetch state")
    if req.action_seq == sess.action_seq and sess.last_reply is not None:
        return sess.last_reply          # idempotent replay, never re-executes

    sess.action_seq = req.action_seq
    sess._tick()
    outcome = sess.ctrl.handle_click(
        req.component_id, now_ms(), req.x_source, req.y_source,
        fastener_action=req.fastener_action,
    ).value
    sess._after_change()
    sess.last_reply = sess._reply({"outcome": outcome})
    return sess.last_reply


@app.post("/api/session/{sid}/pause")
def pause(sid: str):
    sess = _get(sid)
    sess.ctrl.pause(now_ms())
    sess._after_change()
    return sess._reply({"paused": True})


@app.post("/api/session/{sid}/resume")
def resume(sid: str):
    sess = _get(sid)
    sess.ctrl.resume(now_ms())
    sess._after_change()
    return sess._reply({"paused": False})


@app.post("/api/session/{sid}/review")
def review(sid: str):
    sess = _get(sid)
    sess._tick()
    prev_id = sess.ctrl.review_previous(now_ms())
    sess._after_change()
    instruction = ""
    if prev_id:
        instruction = next(
            s.instruction for s in sess.procedure.steps if s.id == prev_id
        )
    # Reviewing shows the previous instruction but never changes PC state.
    return sess._reply({"reviewed_step_id": prev_id, "reviewed_instruction": instruction})


@app.post("/api/session/{sid}/hint")
def hint(sid: str):
    """Step-based recovery: re-present the current step, log HINT_SHOWN.

    Never changes machine state and never undoes anything; conditions B/C may
    additionally flash the target overlay (frontend decision).
    """
    sess = _get(sid)
    sess._tick()
    payload = sess.ctrl.take_hint(now_ms())
    sess._after_change()
    if not payload:
        raise HTTPException(409, "session already ended")
    show_target = sess.ctrl.ctx.condition != Condition.A_MANUAL
    return sess._reply({
        "hint": {
            "step_id": payload["step_id"],
            "instruction": payload["instruction"],
            "target_component": payload["target_component_id"] if show_target else "",
        }
    })


@app.post("/api/session/{sid}/discharge")
def discharge(sid: str):
    """The secondary-task interaction (Space): ground yourself.

    While the scripted hazard is active this same action resolves it; the
    outcome says whether the discharge cleared a full charge / answered the
    hazard (accepted) or came early (ignored).
    """
    sess = _get(sid)
    sess._tick()
    outcome = sess.ctrl.discharge(now_ms()).value
    sess._after_change()
    return sess._reply({"outcome": outcome})


@app.post("/api/session/{sid}/abort")
def abort(sid: str):
    sess = _get(sid)
    if not sess.finished:
        sess.ctrl.abort(now_ms())
        sess._after_change()
    return sess._reply({"aborted": True})


# Static frontend last, so /api routes keep priority.
app.mount("/", StaticFiles(directory=str(STATIC), html=True), name="static")
