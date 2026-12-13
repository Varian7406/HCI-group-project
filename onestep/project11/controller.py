"""SessionController: single task engine used by every condition (R03)."""

# The engine. Everything the experiment IS happens in this file; the rest
# of the codebase mostly exists to ask it questions and draw the answers.
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List, Optional, Tuple

from project11 import __version__, __study_version__, SCHEMA_VERSION
from project11.event_logger import EventLogger
from project11.static import HazardManager
from project11.models import Condition, Event, Outcome, Procedure
from project11.scheduler import Scheduler
from project11.static import SecondaryTask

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


#: Interface events the browser may add to the log (tool use, view switches).
#: Anything else is rejected so the log can only contain events the engine
#: defines or knows about.
CLIENT_EVENT_TYPES = frozenset({"TOOL_SELECTED", "TOOL_REQUIRED", "VIEW_CHANGED"})


@dataclass
class SessionContext:
    participant_code: str
    session_id: str
    condition: Condition
    condition_order: int
    is_practice: bool
    task_id: str
    # Order options, chosen at setup and logged with the session (see
    # OrderGroup).  screws_in_order: fasteners must come out/go in in the
    # numbered order; unordered_steps (Condition A only): independent steps
    # may be done in any order.
    screws_in_order: bool = False
    unordered_steps: bool = False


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
        # "participant_request" for a manual exit.  (An unanswered static
        # charge is an ESD incident, never a reason to end the run.)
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
        # Fastener cycle (ported from OneStep's bolt mechanic): which case
        # fasteners are currently out, and whether the panel is back on.
        # Fastener clicks NEVER advance a step; every attempt is logged.
        self._fasteners_out: set = set()
        self._panel_reinstalled: bool = False
        # Order options: steps an OPEN order group let the participant do
        # before the pointer reached them, and which steps have been
        # "presented" (all members of an open group are presented at once).
        self._pos = {s.id: i for i, s in enumerate(procedure.steps)}
        self._done_ahead: set = set()
        self._presented: set = set()

    @property
    def hint_ready(self) -> bool:
        return self.wrong_on_step >= HINT_AFTER_WRONG

    def start(self, now_ms: int) -> None:
        self.started_at = now_ms
        self._emit("SESSION_STARTED")
        self._emit("TASK_STARTED")
        self._present_current()
        self.secondary.start(now_ms)
        self._emit("SESSION_OPTIONS", outcome=self.options_label())

    def current_step(self):
        return self.proc.steps[self.step_index]

    # -- order options --------------------------------------------------------
    def options_label(self) -> str:
        """Compact, parseable record of the order options for the log."""
        return ("screws=" + ("ordered" if self.ctx.screws_in_order else "any")
                + ";steps=" + ("any" if self.ctx.unordered_steps else "ordered"))

    def _group_of(self, step_id: str):
        for g in self.proc.order_groups:
            if step_id in g.step_ids:
                return g
        return None

    def _group_is_open(self, g) -> bool:
        """Does this session let the group's members be done in any order?"""
        if g.kind == "screws":
            return not self.ctx.screws_in_order
        return bool(self.ctx.unordered_steps)

    def done_step_ids(self) -> List[str]:
        """Ids of every completed step, in script order: all steps before the
        pointer, plus steps an open group let the participant do early."""
        if self.completed:
            return [s.id for s in self.proc.steps]
        steps = self.proc.steps
        return ([s.id for s in steps[:self.step_index]]
                + [s.id for s in steps[self.step_index:] if s.id in self._done_ahead])

    def available_step_ids(self) -> List[str]:
        """The steps the participant may do right now: just the current one,
        or every not-yet-done member of its open group."""
        if self.completed:
            return []
        step = self.current_step()
        g = self._group_of(step.id)
        if g is not None and self._group_is_open(g):
            return [sid for sid in g.step_ids if sid not in self._done_ahead]
        return [step.id]

    def _present_current(self) -> None:
        """STEP_PRESENTED for the current step - and, when it sits in an open
        group, for every member that is still to do (they are all asked for
        at once, so their durations are measured from the same moment)."""
        step = self.current_step()
        ids = [step.id]
        g = self._group_of(step.id)
        if g is not None and self._group_is_open(g):
            ids = [sid for sid in g.step_ids if sid not in self._done_ahead]
        for sid in ids:
            if sid in self._presented:
                continue
            self._presented.add(sid)
            self._emit("STEP_PRESENTED", step_id=sid, step_index=self._pos[sid])

    def _open_group_member(self, component_id: str, step):
        """The not-yet-done step of the current step's OPEN group that this
        component belongs to (other than the current step itself), if any."""
        g = self._group_of(step.id)
        if g is None or not self._group_is_open(g):
            return None
        for sid in g.step_ids:
            st = self.proc.steps[self._pos[sid]]
            if (sid != step.id and sid not in self._done_ahead
                    and st.component_id == component_id):
                return st
        return None

    def _accept_ahead(self, member, now_ms: int,
                      x_norm: float, y_norm: float) -> Outcome:
        """A member of an open group, done before the pointer reached it."""
        cur = self.current_step()
        self._emit("ACTION_ACCEPTED", step_id=member.id,
                   step_index=self._pos[member.id],
                   component_id=member.component_id,
                   outcome=Outcome.ACCEPTED.value,
                   x_source=x_norm, y_source=y_norm)
        self._last_accepted = (member.component_id, now_ms, cur.id)
        self._done_ahead.add(member.id)
        return Outcome.ACCEPTED

    def handle_click(self, component_id: str, now_ms: int,
                     x_norm: float, y_norm: float,
                     fastener_action: str = "") -> Outcome:
        if self.completed or self.aborted:
            return Outcome.IGNORED
        # A paused session accepts nothing: the PC is frozen, not just hidden.
        if self.sched.paused:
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
        # where fasteners are free interactions (OneStep's glass panel) it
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
                    # The panel is back on.  In procedures WITHOUT their own
                    # install steps the fasteners go back in WITH it: the
                    # participant is never asked to click four bolts again
                    # (pilot feedback), but every one is logged.  In
                    # procedures that DO make each fastener its own install
                    # step (the PC procedures screw the panel back on one
                    # thumbscrew at a time), auto-refitting here would fill
                    # the cycle before those steps ran and they could never
                    # complete - so the participant screws them in instead.
                    self._panel_reinstalled = True
                    if not self._has_fastener_install_steps():
                        self._refit_fasteners_with_panel(x_norm, y_norm)
            self.hazard.maybe_arm_after_step(step.id)
            self._advance(now_ms)
            return Outcome.ACCEPTED
        else:
            # Not the current step - but an OPEN order group may let this
            # part be done now (screws in any order, independent steps in
            # Condition A's unordered mode).
            member = self._open_group_member(component_id, step)
            if member is not None:
                return self._accept_ahead(member, now_ms, x_norm, y_norm)
            self.wrong_on_step += 1
            self.total_wrong += 1
            self._emit("ACTION_REJECTED",
                       step_id=step.id, component_id=component_id,
                       outcome=Outcome.REJECTED.value,
                       x_source=x_norm, y_source=y_norm)
            return Outcome.REJECTED

    def _has_fastener_install_steps(self) -> bool:
        """True when the procedure asks the participant to screw the
        fasteners back in as their own steps (the PC procedures do, one
        thumbscrew at a time).  The panel install step must then leave the
        cycle alone: auto-refitting would mark every fastener installed
        before its step came up and the steps could never run."""
        cycle = self.proc.fastener_cycle
        if cycle is None:
            return False
        return any(s.expected_action == "install"
                   and s.component_id in cycle.fasteners
                   for s in self.proc.steps)

    def _refit_fasteners_with_panel(self, x_norm: float, y_norm: float) -> None:
        """Refitting the panel puts every fastener that is still out back in.

        Logged as one FASTENER_INSTALLED row per fastener with outcome
        ``auto_with_panel`` so the data shows these were not participant
        clicks.  They never count as actions, mistakes or steps.
        """
        cycle = self.proc.fastener_cycle
        for fid in cycle.fasteners:
            if fid in self._fasteners_out:
                self._fasteners_out.discard(fid)
                self._emit("FASTENER_INSTALLED", component_id=fid,
                           outcome="auto_with_panel",
                           x_source=x_norm, y_source=y_norm)

    def _handle_fastener(self, component_id: str, fastener_action: str,
                         now_ms: int, x_norm: float, y_norm: float) -> Outcome:
        """A free-interaction click on a case fastener (ported from
        OneStep's bolt mechanic).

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

        # Strict order: while the current step is itself a fastener's removal
        # or install, only THAT fastener may be clicked (the others wait for
        # their turn).  It is a wrong part for this step, so it also feeds
        # the hint.
        if (allowed and self.ctx.screws_in_order
                and step.expected_action == fastener_action
                and step.component_id in cycle.fasteners
                and component_id != step.component_id):
            allowed = False
            self.wrong_on_step += 1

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
        # has already been removed (or, for an install step, put back in).
        # This permits any order within the screws group.
        if (component_id == step.component_id
                and fastener_action == step.expected_action):
            self._advance(now_ms)
        return Outcome.ACCEPTED

    def discharge(self, now_ms: int, via: str = "space") -> Outcome:
        """The secondary-task interaction: ground yourself (Space).

        While the scripted hazard is active and unanswered, this same action
        resolves the hazard (one physical action, one response).  Every
        discharge is logged, with the outcome saying whether it cleared a
        full charge (accepted) or was early (ignored).  ``via`` records how
        the participant did it ("space" key or the "wrist_strap" tool).
        """
        if self.completed or self.aborted or self.sched.paused:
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
                   component_id="wrist_strap" if via == "wrist_strap" else "",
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
        steps = self.proc.steps
        completed_step_id = steps[self.step_index].id
        self.last_completed_step_id = completed_step_id
        cycle = self.proc.fastener_cycle
        i = self.step_index + 1
        # Step over everything that is already done: steps an open order
        # group let the participant do early, and fasteners that were
        # removed as free interactions before their own step came up.
        while i < len(steps):
            st = steps[i]
            if st.id in self._done_ahead:
                self.last_completed_step_id = st.id
                i += 1
            elif (cycle is not None and st.component_id in cycle.fasteners
                  and st.expected_action == "remove"
                  and st.component_id in self._fasteners_out):
                self._emit("FASTENER_STEP_SKIPPED", step_id=st.id,
                           step_index=i, component_id=st.component_id,
                           outcome=Outcome.ACCEPTED.value)
                self.last_completed_step_id = st.id
                i += 1
            elif (cycle is not None and st.component_id in cycle.fasteners
                  and st.expected_action == "install"
                  and st.component_id not in self._fasteners_out):
                # Same idea for the screw-back steps: a fastener already put
                # back in (any order within the screws group) has its install
                # step skipped when the pointer reaches it.
                self._emit("FASTENER_STEP_SKIPPED", step_id=st.id,
                           step_index=i, component_id=st.component_id,
                           outcome=Outcome.ACCEPTED.value)
                self.last_completed_step_id = st.id
                i += 1
            else:
                break
        if i >= len(steps):
            # Nothing left to do: the pointer rests on the final step.
            self.step_index = len(steps) - 1
            self.completed = True
            self._emit("TASK_COMPLETED")
            self._emit("SESSION_ENDED")
            return
        self.step_index = i
        self.wrong_on_step = 0
        self._present_current()
        # If the step just completed was the configured hazard trigger, the
        # hazard goes active NOW: presented_at starts the response window.
        # (Before 2026-11-21 the hazard was armed but never presented - the
        # web smoke test caught this; see docs/traceability.md R06.)
        if self.hazard.maybe_arm_after_step(completed_step_id):
            self.hazard.present(now_ms)
            self._emit("HAZARD_PRESENTED", step_id=completed_step_id)

    def review_previous(self, now_ms: int) -> Optional[str]:
        # Reviewing only reports an earlier instruction: it never moves the
        # step pointer, so the PC state derived from progress is untouched.
        if self.step_index == 0 or self.completed or self.aborted:
            return None
        prev = self.proc.steps[self.step_index - 1].id
        self._emit("INSTRUCTION_REVIEWED", step_id=prev)
        return prev

    def pause(self, now_ms: int) -> None:
        """Freeze the session: elapsed time, the charge meter, the incident
        window and the hazard window all stop until resume().  Idempotent."""
        if self.completed or self.aborted or self.sched.paused:
            return
        self._emit("PAUSE_STARTED")
        self.sched.pause()

    def resume(self, now_ms: int) -> None:
        """Continue after a pause WITHOUT penalty: every timer is pushed
        forward by exactly the time spent paused."""
        if self.completed or self.aborted or not self.sched.paused:
            return
        before = self.sched._total_paused_ms
        self.sched.resume()
        paused_for = self.sched._total_paused_ms - before
        self.secondary.shift_time(paused_for)
        self.hazard.shift_time(paused_for)
        self._emit("PAUSE_ENDED")

    def tick(self, now_ms: int) -> None:
        """Advance the poll-driven clocks (charge meter, ESD incidents, hazard
        window).  A no-op while paused or once the session has ended; the
        events the clocks produce are logged here, once."""
        if self.completed or self.aborted or self.sched.paused:
            return
        opportunities = self.secondary.state.opportunities
        self.secondary.tick(now_ms)
        if self.secondary.state.opportunities > opportunities:
            self._emit("SECONDARY_FULL")
        if self.hazard.miss_if_expired(now_ms):
            self._emit("HAZARD_MISSED", component_id="static_discharge",
                       outcome=Outcome.REJECTED.value)
        self.check_esd_incident(now_ms)

    def log_client_event(self, event_type: str, component_id: str = "",
                         outcome: str = "") -> bool:
        """Record an interface event reported by the browser (tool picked,
        tool missing, view switched).  Returns False when not allowed."""
        if (event_type not in CLIENT_EVENT_TYPES
                or self.completed or self.aborted):
            return False
        self._emit(event_type, component_id=component_id[:48],
                   outcome=outcome[:48])
        return True

    def abort(self, now_ms: int, reason: str = "participant_request") -> None:
        self.failure_reason = reason
        self.aborted = True
        self._emit("SESSION_ABORTED", outcome=reason)
        self._emit("SESSION_ENDED")

    def check_esd_incident(self, now_ms: int) -> None:
        """Record an ESD incident when the charge sat at 100% too long.

        Called from tick().  The incident is logged (ESD_INCIDENT), counted
        and the meter restarts, but the session CARRIES ON: the meter must
        never end or freeze a run (testers disliked the old abort).
        """
        if (self.completed or self.aborted
                or not self.secondary.state.overheated):
            return
        self.secondary.record_incident(now_ms)
        self._emit("ESD_INCIDENT", component_id="static_discharge",
                   outcome="unanswered_full_charge")

    def _emit(self, event_type: str, **kw) -> None:
        e = Event(
            schema_version=SCHEMA_VERSION,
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
            step_index=kw.get("step_index", self.step_index),
            timestamp=datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
        )
        self.log.log(e)
