"""Everything static: the charge meter and the scripted hazard.

The secondary task is a static charge that builds up and must be discharged.
The participant's body "accumulates" charge over CHARGE_SECONDS (15 s);
reaching full is one opportunity, Space grounds them, and a discharge that
clears a FULL charge counts as a correction.  A full charge left unanswered
for the grace window becomes an ESD INCIDENT: logged, counted, meter
restarts - it never ends or freezes the session (it used to abort the run,
which testers disliked).  This replaces the earlier drifting "voltage
gauge": the label no longer implies a real hardware reading.

The scripted hazard lives here too because it is the same static story at
experiment scale: one scripted shock after a configured step (R06), answered
by discharging within the response window.  Meter and hazard share the
Space key, the grace/window timing model and the pause-shift behaviour, so
splitting them into two files only made readers jump between them.
"""

# Yes, the meter and the hazard are two classes in one file. They share
# the Space key, the timing model and the pause logic; splitting them
# would just give future-you two files to open instead of one.
from dataclasses import dataclass
from typing import List, Optional

from project11.models import HazardConfig, Procedure

from dataclasses import dataclass
from typing import Optional

from project11.models import HazardConfig, Procedure


@dataclass
class HazardState:
    active: bool = False
    presented_at_ms: int = 0
    responded: bool = False
    response_at_ms: int = 0
    correct: Optional[bool] = None


class HazardManager:
    def __init__(self, procedure: Procedure):
        self.cfg = procedure.hazard
        self.state = HazardState()
        self._armed = self.cfg.trigger_after_step is None

    def maybe_arm_after_step(self, step_id: str) -> bool:
        if self.state.active or self.state.responded:
            return False
        if self.cfg.trigger_after_step and self.cfg.trigger_after_step == step_id:
            self._armed = True
            return True
        return False

    @property
    def armed(self) -> bool:
        return self._armed and not self.state.active and not self.state.responded

    def present(self, now_ms: int) -> None:
        self.state.active = True
        self.state.presented_at_ms = now_ms

    def shift_time(self, ms: int) -> None:
        """After a pause the response window resumes where it stopped."""
        if self.state.active:
            self.state.presented_at_ms += ms

    def respond(self, action: str, now_ms: int) -> None:
        if not self.state.active or self.state.responded:
            return
        self.state.active = False
        self.state.responded = True
        self.state.response_at_ms = now_ms
        self.state.correct = (action == self.cfg.correct_action)

    def miss_if_expired(self, now_ms: int) -> bool:
        if not self.state.active or self.state.responded:
            return False
        if now_ms - self.state.presented_at_ms >= self.cfg.response_window_ms:
            self.state.active = False
            self.state.responded = True
            self.state.correct = False
            return True
        return False

    def latency_ms(self) -> Optional[int]:
        if not self.state.responded:
            return None
        return self.state.response_at_ms - self.state.presented_at_ms


# ---------------------------------------------------------------------------
# The secondary task: the static-charge meter
# ---------------------------------------------------------------------------
from dataclasses import dataclass, field
from typing import List


@dataclass
class SecondaryState:
    value: float = 0.0            # 0.0 (empty) .. 1.0 (full charge)
    full_since_ms: int = 0        # 0 while not full
    corrections: int = 0          # discharges that cleared a FULL charge
    opportunities: int = 0        # times the charge reached full
    total_full_ms: int = 0        # time spent sitting at full charge
    overheated: bool = False      # sat at full past the grace window: an
                                  # incident is due (the controller consumes it)
    incidents: int = 0            # unanswered full charges (non-fatal ESD incidents)
    events: List[dict] = field(default_factory=list)


class SecondaryTask:
    def __init__(self, charge_seconds: float = 15.0, correct_key: str = "Space",
                 overheat_grace_ms: int = 6000):
        self.charge_seconds = charge_seconds
        self.correct_key = correct_key
        self.overheat_grace_ms = overheat_grace_ms
        self.state = SecondaryState()
        self._last_tick_ms = 0

    def start(self, now_ms: int) -> None:
        self._last_tick_ms = now_ms
        self.state.value = 0.0
        self.state.full_since_ms = 0

    def tick(self, now_ms: int) -> None:
        dt = (now_ms - self._last_tick_ms) / 1000.0
        self._last_tick_ms = now_ms
        if dt <= 0:
            return
        if self.state.value >= 1.0:
            # Already full: the window stays open until discharged, and the
            # time spent sitting full is part of the data.  Sitting full past
            # the grace window flags an incident; the controller records it
            # (record_incident) - it is not fatal.
            self.state.total_full_ms += int(dt * 1000)
            if (self.state.full_since_ms
                    and now_ms - self.state.full_since_ms >= self.overheat_grace_ms):
                self.state.overheated = True
            return
        self.state.value = min(1.0, self.state.value + dt / self.charge_seconds)
        if self.state.value >= 1.0:
            self.state.full_since_ms = now_ms
            self.state.opportunities += 1

    def shift_time(self, ms: int) -> None:
        """Push the internal clock forward after a pause so the paused time
        neither charges the meter nor counts toward the overheat window."""
        self._last_tick_ms += ms
        if self.state.full_since_ms:
            self.state.full_since_ms += ms

    def discharge(self, now_ms: int) -> bool:
        """Ground the participant.  True when this cleared a FULL charge."""
        was_full = self.state.value >= 1.0
        self.state.value = 0.0
        self.state.full_since_ms = 0
        self.state.overheated = False
        if was_full:
            self.state.corrections += 1
        self.state.events.append(
            {"t": now_ms, "kind": "discharge", "was_full": was_full})
        return was_full

    def record_incident(self, now_ms: int) -> None:
        """A full charge went unanswered past the grace window: count one ESD
        incident and restart the meter from empty.  Not a correction, so it
        stays in `misses`; the session carries on."""
        self.state.incidents += 1
        self.state.overheated = False
        self.state.value = 0.0
        self.state.full_since_ms = 0
        self.state.events.append({"t": now_ms, "kind": "esd_incident"})

    @property
    def misses(self) -> int:
        return max(0, self.state.opportunities - self.state.corrections)

    def snapshot(self) -> dict:
        return {
            "value": self.state.value,
            "full": self.state.value >= 1.0,
            "overheated": self.state.overheated,
            "incidents": self.state.incidents,
            "corrections": self.state.corrections,
            "opportunities": self.state.opportunities,
            "misses": self.misses,
            "total_full_ms": self.state.total_full_ms,
            "charge_seconds": self.charge_seconds,
        }
