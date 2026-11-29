"""SessionController: single task engine used by every condition (R03)."""
from dataclasses import dataclass
from typing import Optional, Tuple

from project11 import __version__, __study_version__
from project11.event_logger import EventLogger
from project11.hazard import HazardManager
from project11.models import Condition, Event, Outcome, Procedure
from project11.scheduler import Scheduler
from project11.secondary_task import SecondaryTask

#: A second click on the SAME component this soon after an accepted action is
#: treated as the tail of a double-click: logged, but not an error and not a
#: step action.  Deliberately narrow: clicks on OTHER components are never
#: discarded, they are real mistakes and belong in the data.
DOUBLE_CLICK_GUARD_MS = 350

#: Wrong clicks on one step after which the frontend offers the "show me"
#: recovery hint.  The engine only counts and logs; what the hint shows is a
#: presentation decision (see webapp).  No undo exists anywhere: a wrong click
#: never changes machine state, the participant is guided back to the step.
HINT_AFTER_WRONG = 2


@dataclass
class SessionContext:
    participant_code: str
    session_id: str
    condition: Condition
    condition_order: int
    is_practice: bool
    task_id: str


class SessionController:
    def __init__(self, procedure: Procedure, ctx: SessionContext,
                 logger: EventLogger, scheduler: Scheduler):
        self.proc = procedure
        self.ctx = ctx
        self.log = logger
        self.sched = scheduler
        self.hazard = HazardManager(procedure)
        self.secondary = SecondaryTask(
            charge_seconds=procedure.secondary.charge_seconds,
            correct_key=procedure.secondary.correct_key,
        )
        self.step_index: int = 0
        self.started_at: Optional[int] = None
        self.completed: bool = False
        self.aborted: bool = False
        self._last_accepted: Tuple[Optional[str], int] = (None, -(10**9))
        self.wrong_on_step: int = 0
        self.last_completed_step_id: Optional[str] = None

    @property
    def hint_ready(self) -> bool:
        return self.wrong_on_step >= HINT_AFTER_WRONG

    def start(self, now_ms: int) -> None:
        self.started_at = now_ms
        self._emit("SESSION_STARTED")
        self._emit("TASK_STARTED")
        self._emit("STEP_PRESENTED", step_id=self.current_step().id)
        self.secondary.start(now_ms)

    def current_step(self):
        return self.proc.steps[self.step_index]

    def handle_click(self, component_id: str, now_ms: int,
                     x_norm: float, y_norm: float) -> Outcome:
        if self.completed or self.aborted:
            return Outcome.IGNORED

        last_cid, last_t = self._last_accepted
        # A second click on the SAME component this soon after an accepted
        # action is the tail of a double-click: logged, not an error, and not
        # a step action.  Clicks on OTHER components are never discarded.
        if (component_id == last_cid
                and now_ms - last_t < DOUBLE_CLICK_GUARD_MS):
            self._emit("DOUBLE_CLICK_IGNORED", component_id=component_id,
                       x_source=x_norm, y_source=y_norm)
            return Outcome.IGNORED

        # The scripted hazard is NOT answered by clicking: it is answered by
        # discharging (Space -> discharge()).  Clicks during an active hazard
        # are ordinary actions and are scored as such.

        step = self.current_step()
        if component_id == step.component_id:
            self._emit("ACTION_ACCEPTED",
                       step_id=step.id, component_id=component_id,
                       outcome=Outcome.ACCEPTED.value,
                       x_source=x_norm, y_source=y_norm)
            self._last_accepted = (component_id, now_ms)
            self.hazard.maybe_arm_after_step(step.id)
            self._advance(now_ms)
            return Outcome.ACCEPTED
        else:
            self.wrong_on_step += 1
            self._emit("ACTION_REJECTED",
                       step_id=step.id, component_id=component_id,
                       outcome=Outcome.REJECTED.value,
                       x_source=x_norm, y_source=y_norm)
            return Outcome.REJECTED

    def discharge(self, now_ms: int) -> Outcome:
        """The secondary-task interaction: ground yourself (Space).

        While the scripted hazard is active and unanswered, this same action
        resolves the hazard (one physical action, one response).  Every
        discharge is logged, with the outcome saying whether it cleared a
        full charge (accepted) or was early (ignored).
        """
        if self.completed or self.aborted:
            return Outcome.IGNORED

        if self.hazard.state.active and not self.hazard.state.responded:
            self.hazard.respond("discharge", now_ms)
            outcome = Outcome.ACCEPTED if self.hazard.state.correct else Outcome.REJECTED
            self._emit("HAZARD_RESPONSE",
                       component_id="static_discharge",
                       outcome=outcome.value)
            return outcome

        was_full = self.secondary.discharge(now_ms)
        self._emit("SECONDARY_DISCHARGE",
                   outcome=Outcome.ACCEPTED.value if was_full
                   else Outcome.IGNORED.value)
        return Outcome.ACCEPTED if was_full else Outcome.IGNORED

    def take_hint(self, now_ms: int) -> dict:
        """Recovery hint for the current step: re-present it, never undo.

        Logged as HINT_SHOWN so hint use is part of the data.  The state is
        untouched; the caller decides how to present it per condition (A gets
        the instruction text again, B/C may also flash the target overlay).
        """
        if self.completed or self.aborted:
            return {}
        step = self.current_step()
        self._emit("HINT_SHOWN", step_id=step.id, component_id=step.component_id)
        return {
            "step_id": step.id,
            "instruction": step.instruction,
            "target_component_id": step.component_id,
        }

    def _advance(self, now_ms: int) -> None:
        if self.step_index + 1 >= len(self.proc.steps):
            self.completed = True
            self._emit("TASK_COMPLETED")
            self._emit("SESSION_ENDED")
            return
        completed_step_id = self.proc.steps[self.step_index].id
        self.step_index += 1
        self.wrong_on_step = 0
        self.last_completed_step_id = completed_step_id
        self._emit("STEP_PRESENTED", step_id=self.current_step().id)
        # If the step just completed was the configured hazard trigger, the
        # hazard goes active NOW: presented_at starts the response window.
        # (Before 2026-11-21 the hazard was armed but never presented - the
        # web smoke test caught this; see docs/traceability.md R06.)
        if self.hazard.maybe_arm_after_step(completed_step_id):
            self.hazard.present(now_ms)
            self._emit("HAZARD_PRESENTED", step_id=completed_step_id)

    def review_previous(self, now_ms: int) -> Optional[str]:
        if self.step_index == 0:
            return None
        prev = self.proc.steps[self.step_index - 1].id
        self._emit("INSTRUCTION_REVIEWED", step_id=prev)
        return prev

    def pause(self, now_ms: int) -> None:
        self._emit("PAUSE_STARTED")
        self.sched.pause()

    def resume(self, now_ms: int) -> None:
        self.sched.resume()
        self._emit("PAUSE_ENDED")

    def abort(self, now_ms: int) -> None:
        self.aborted = True
        self._emit("SESSION_ABORTED")
        self._emit("SESSION_ENDED")

    def _emit(self, event_type: str, **kw) -> None:
        e = Event(
            schema_version=1,
            app_version=__version__,
            study_version=__study_version__,
            participant_code=self.ctx.participant_code,
            session_id=self.ctx.session_id,
            attempt_id=self.log.attempt_id,
            task_id=self.ctx.task_id,
            condition=self.ctx.condition.value,
            condition_order=self.ctx.condition_order,
            is_practice=self.ctx.is_practice,
            event_number=0,
            elapsed_ms=self.sched.elapsed_ms(),
            event_type=event_type,
            step_id=kw.get("step_id", self.current_step().id if not self.completed else ""),
            component_id=kw.get("component_id", ""),
            outcome=kw.get("outcome", ""),
            x_source=kw.get("x_source", 0.0),
            y_source=kw.get("y_source", 0.0),
        )
        self.log.log(e)
