"""Secondary task: a static charge that builds up and must be discharged.

The participant's body "accumulates" static charge over CHARGE_SECONDS
(15 s).  Reaching full charge is one opportunity; pressing the discharge key
(Space) grounds them: the charge resets, and a discharge that clears a FULL
charge counts as a correction.  Discharging early is harmless but earns
nothing - the task is to notice the full meter and respond to it.

This replaces the earlier drifting "voltage gauge": the label no longer
implies a real hardware reading, and the interaction is a recurring
grounding action rather than a needle chase.
"""
from dataclasses import dataclass, field
from typing import List


@dataclass
class SecondaryState:
    value: float = 0.0            # 0.0 (empty) .. 1.0 (full charge)
    full_since_ms: int = 0        # 0 while not full
    corrections: int = 0          # discharges that cleared a FULL charge
    opportunities: int = 0        # times the charge reached full
    total_full_ms: int = 0        # time spent sitting at full charge
    overheated: bool = False      # sat at full past the grace window (R08)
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
            # the grace window flags an overheat failure (R08); the engine
            # decides what that does to the session.
            self.state.total_full_ms += int(dt * 1000)
            if (self.state.full_since_ms
                    and now_ms - self.state.full_since_ms >= self.overheat_grace_ms):
                self.state.overheated = True
            return
        self.state.value = min(1.0, self.state.value + dt / self.charge_seconds)
        if self.state.value >= 1.0:
            self.state.full_since_ms = now_ms
            self.state.opportunities += 1

    def discharge(self, now_ms: int) -> bool:
        """Ground the participant.  True when this cleared a FULL charge."""
        was_full = self.state.value >= 1.0
        self.state.value = 0.0
        self.state.full_since_ms = 0
        if was_full:
            self.state.corrections += 1
        self.state.events.append(
            {"t": now_ms, "kind": "discharge", "was_full": was_full})
        return was_full

    @property
    def misses(self) -> int:
        return max(0, self.state.opportunities - self.state.corrections)

    def snapshot(self) -> dict:
        return {
            "value": self.state.value,
            "full": self.state.value >= 1.0,
            "overheated": self.state.overheated,
            "corrections": self.state.corrections,
            "opportunities": self.state.opportunities,
            "misses": self.misses,
            "total_full_ms": self.state.total_full_ms,
            "charge_seconds": self.charge_seconds,
        }
