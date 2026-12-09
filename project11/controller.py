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
        # Why the session ended without completing ("" when it completed):
        # "participant_request" for a manual exit, "critical_overheat_esd"
        # when the secondary charge sat at 100% past its grace window.
        self.failure_reason: str = ""
        # Session-wide totals for the summaries file (per-step counters reset
        # on every advance; these never do).
        self.total_wrong: int = 0
        self.hints_taken: int = 0
        # (component_id, now_ms, step_id that was current when accepted)
        self._last_accepted: Tuple[Optional[str], int, Optional[str]] = (
            None, -(10**9), None)
        self.wrong_on_step: int = 0
        self.last_completed_step_id: Optional[str] = None
        # Fastener cycle (ported from GeorgiEdit's bolt mechanic): which case
        # fasteners are currently out, and whether the panel is back on.
        # Fastener clicks NEVER advance a step; every attempt is logged.
        self._fasteners_out: set = set()
        self._panel_reinstalled: bool = False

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
                     x_norm: float, y_norm: float,
                     fastener_action: str = "") -> Outcome:
        if self.completed or self.aborted:
            return Outcome.IGNORED

        last_cid, last_t, last_step = self._last_accepted
        # A second click on the SAME component this soon after an accepted
        # action is the tail of a double-click: logged, not an error, and not
        # a step action.  Clicks on OTHER components are never discarded, and
        # the guard never spans a step change: a task like "pull the module
        # out, then seat it again" asks for two quick clicks on the very same
        # part, so once the step has advanced the click must count.
        if (component_id == last_cid
                and self.current_step().id == last_step
                and now_ms - last_t < DOUBLE_CLICK_GUARD_MS):
            self._emit("DOUBLE_CLICK_IGNORED", component_id=component_id,
                       x_source=x_norm, y_source=y_norm)
            return Outcome.IGNORED

        # The scripted hazard is NOT answered by clicking: it is answered by
        # discharging (Space -> discharge()).  Clicks during an active hazard
        # are ordinary actions and are scored as such.

        step = self.current_step()
        cycle = self.proc.fastener_cycle

        # A click on the CURRENT step's target is the step action, even when
        # that target is itself a fastener (our procedures make every screw
        # its own step).  Everything below decides non-step clicks.
        if cycle is not None and component_id in cycle.fasteners:
            # Backwards-compatible direct step clicks: the current fastener
            # target implies its expected remove/install action.
            if not fastener_action and component_id == step.component_id:
                fastener_action = step.expected_action
            return self._handle_fastener(
                component_id, fastener_action, now_ms, x_norm, y_norm
            )

        # The panel cannot come off while its fasteners still hold it.  In
        # our procedures the fasteners come out as their own steps before the
        # panel step, so this backstop is satisfied by then; in procedures
        # where fasteners are free interactions (GeorgiEdit's glass panel) it
        # is what forces them out first.  The frontend also blocks this; the
        # check here keeps the log truthful.
        if (cycle is not None
                and component_id == cycle.panel
                and step.expected_action == "remove"
                and not self._fasteners_out >= set(cycle.fasteners)):
            self.total_wrong += 1
            self._emit("ACTION_REJECTED",
                       step_id=step.id, component_id=component_id,
                       outcome=Outcome.REJECTED.value,
                       x_source=x_norm, y_source=y_norm)
            return Outcome.REJECTED

        if component_id == step.component_id:
            self._emit("ACTION_ACCEPTED",
                       step_id=step.id, component_id=component_id,
                       outcome=Outcome.ACCEPTED.value,
                       x_source=x_norm, y_source=y_norm)
            self._last_accepted = (component_id, now_ms, step.id)
            if cycle is not None:
                # A fastener removed/installed as its own STEP changes the
                # cycle state exactly as a free interaction would.
                if component_id in cycle.fasteners:
                    if step.expected_action == "remove":
                        self._fasteners_out.add(component_id)
                    elif step.expected_action == "install":
                        self._fasteners_out.discard(component_id)
                if (component_id == cycle.panel
                        and step.expected_action == "install"):
                    # The panel is back on: from here on the fasteners may
                    # be put back in (any order, tracked per fastener).
                    self._panel_reinstalled = True
            self.hazard.maybe_arm_after_step(step.id)
            self._advance(now_ms)
            return Outcome.ACCEPTED
        else:
            self.wrong_on_step += 1
            self.total_wrong += 1
            self._emit("ACTION_REJECTED",
                       step_id=step.id, component_id=component_id,
                       outcome=Outcome.REJECTED.value,
                       x_source=x_norm, y_source=y_norm)
            return Outcome.REJECTED

    def _handle_fastener(self, component_id: str, fastener_action: str,
                         now_ms: int, x_norm: float, y_norm: float) -> Outcome:
        """A free-interaction click on a case fastener (ported from
        GeorgiEdit's bolt mechanic).

        Fastener clicks are logged but NEVER advance a step and NEVER count
        as a wrong click on the current step (wrong_on_step drives the hint,
        which must not fire for the wrong step); rejected attempts do count
        in the session-wide total_wrong.  Putting one back is allowed only
        after the panel's install step has completed, and only for a
        fastener that is actually out; free removal is allowed only while
        the current step asks for the panel to come off (procedures where
        fasteners are steps handle removal through those steps instead).
        """
        step = self.current_step()
        cycle = self.proc.fastener_cycle

        if fastener_action == "remove":
            allowed = (
                step.expected_action == "remove"
                and (step.component_id in cycle.fasteners or step.component_id == cycle.panel)
                and component_id not in self._fasteners_out
            )
        elif fastener_action == "install":
            allowed = (
                self._panel_reinstalled
                and component_id in self._fasteners_out
            )
        else:
            allowed = False

        if not allowed:
            self.total_wrong += 1
            self._emit("FASTENER_REJECTED",
                       component_id=component_id,
                       outcome=Outcome.REJECTED.value,
                       x_source=x_norm, y_source=y_norm)
            return Outcome.REJECTED

        if fastener_action == "remove":
            self._fasteners_out.add(component_id)
            self._emit("FASTENER_REMOVED",
                       component_id=component_id,
                       outcome=Outcome.ACCEPTED.value,
                       x_source=x_norm, y_source=y_norm)
        else:
            self._fasteners_out.discard(component_id)
            self._emit("FASTENER_INSTALLED",
                       component_id=component_id,
                       outcome=Outcome.ACCEPTED.value,
                       x_source=x_norm, y_source=y_norm)
        # The guard window covers the tail of a double-click on the same
        # fastener too, so a hurried second click is not scored a mistake.
        self._last_accepted = (component_id, now_ms, step.id)
        # If this was the currently presented fastener step, complete it.
        # If it was another corner, leave the current step in place; when
        # that step is reached _advance will automatically skip it if it
        # has already been removed. This permits any removal order.
        if fastener_action == "remove" and component_id == step.component_id:
            self._advance(now_ms)
        return Outcome.ACCEPTED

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
        self.hints_taken += 1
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
        cycle = self.proc.fastener_cycle
        while (cycle is not None and self.step_index < len(self.proc.steps)
               and self.current_step().component_id in cycle.fasteners
               and self.current_step().expected_action == "remove"
               and self.current_step().component_id in self._fasteners_out):
            skipped = self.current_step()
            self._emit("FASTENER_STEP_SKIPPED", step_id=skipped.id,
                       component_id=skipped.component_id,
                       outcome=Outcome.ACCEPTED.value)
            self.last_completed_step_id = skipped.id
            self.step_index += 1
            self.wrong_on_step = 0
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

    def abort(self, now_ms: int, reason: str = "participant_request") -> None:
        self.failure_reason = reason
        self.aborted = True
        self._emit("SESSION_ABORTED", outcome=reason)
        self._emit("SESSION_ENDED")

    def check_overheat(self, now_ms: int) -> None:
        """End the run when the secondary charge sat at 100% too long (R08).

        Called from the server's tick; a no-op unless the flag is set and
        the session is still live.
        """
        if (self.secondary.state.overheated
                and not self.completed and not self.aborted):
            self.abort(now_ms, reason="critical_overheat_esd")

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
