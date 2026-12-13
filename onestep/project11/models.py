"""Data models and the procedure loader.

The first half defines every shape the engine passes around (pure data, no
I/O, easy to unit-test); the second half turns a procedure JSON file into
those shapes and raises ValueError with a clear message on any problem (R01).
One file because the loader exists to build exactly these models and nothing
else."""

# Pure data. If you came here looking for behaviour, there isn't any:
# this file only says what a step or a procedure IS, at length.
import json
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import List, Optional, Tuple


class Condition(str, Enum):
    A_MANUAL = "A"
    B_OVERLAY = "B"
    C_EXPLANATORY = "C"


class Outcome(str, Enum):
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    IGNORED = "ignored"


@dataclass(frozen=True, slots=True)
class Component:
    id: str
    label: str
    bounds: Tuple[float, float, float, float]

    def contains_norm(self, x: float, y: float) -> bool:
        l, t, r, b = self.bounds
        return l <= x <= r and t <= y <= b


@dataclass(frozen=True, slots=True)
class Step:
    id: str
    instruction: str
    expected_action: str
    component_id: str
    explanation: str = ""


@dataclass(frozen=True, slots=True)
class HazardConfig:
    trigger_after_step: Optional[str]
    message: str
    # The scripted hazard is answered by DISCHARGING (Space), not by clicking
    # a component; the field names the action that resolves it.
    correct_action: str = "discharge"
    response_window_ms: int = 6000


@dataclass(frozen=True, slots=True)
class SecondaryConfig:
    kind: str = "charge"
    charge_seconds: float = 15.0
    correct_key: str = "Space"
    # How long the charge may sit at 100% before it counts as an ESD
    # incident.  A discharge inside the window is the correct response;
    # sitting full past it logs an incident and restarts the meter - it
    # never ends the session.  (Key name kept for the procedure JSON files.)
    overheat_grace_ms: int = 6000


@dataclass(frozen=True, slots=True)
class FastenerCycle:
    """The case-fastener cycle around the panel step (ported from OneStep).

    Fasteners (screws or bolts) hold one panel component.  They never advance
    a step by being clicked as free interactions; every attempt is logged.
    Two procedure styles are supported:

    - fasteners as their own remove/install STEPS (our pc_* procedures): the
      engine tracks them as "out" once their remove step completes, and after
      the panel's install step they may be put back as free interactions.
    - fasteners as free interactions only (OneStep's glass panel): removal
      is allowed only while the current step asks for the panel to come off,
      and the panel's remove step is rejected until every fastener is out.
    """
    panel: str
    fasteners: List[str]


@dataclass(frozen=True, slots=True)
class OrderGroup:
    """Consecutive steps that do not depend on one another, so a session may
    let them be done in any order.

    kind "screws": the fasteners of one run (any order unless the session
    requires screws in order).  kind "steps": other independent steps (any
    order only when the session allows unordered steps - Condition A, whose
    participant has the whole manual and so chooses what to do next).
    """
    kind: str
    step_ids: Tuple[str, ...]


@dataclass
class Procedure:
    schema_version: int
    procedure_id: str
    content_version: str
    image_rel_path: str
    source: str
    components: List[Component]
    steps: List[Step]
    hazard: HazardConfig
    secondary: SecondaryConfig = field(default_factory=SecondaryConfig)
    fastener_cycle: Optional[FastenerCycle] = None
    order_groups: Tuple[OrderGroup, ...] = ()

    def component_by_id(self, cid: str) -> Optional[Component]:
        for c in self.components:
            if c.id == cid:
                return c
        return None


@dataclass
class Event:
    """One row in the CSV log."""
    schema_version: int
    app_version: str
    study_version: str
    participant_code: str
    session_id: str
    attempt_id: str
    task_id: str
    condition: str
    condition_order: int
    is_practice: bool
    event_number: int
    elapsed_ms: int
    event_type: str
    step_id: str = ""
    component_id: str = ""
    outcome: str = ""
    x_source: float = 0.0
    y_source: float = 0.0
    # Added in schema_version 2.  step_index is the 0-based index of the
    # step the event belongs to; timestamp is wall-clock UTC (ISO 8601, ms).
    step_index: int = -1
    timestamp: str = ""


# ---------------------------------------------------------------------------
# Loading and validating procedure JSON
# ---------------------------------------------------------------------------
def _require(d: dict, key: str, ctx: str):
    if key not in d or d[key] is None or d[key] == "":
        raise ValueError(f"{ctx}: missing required field '{key}'")
    return d[key]


def _parse_component(d: dict) -> Component:
    cid = _require(d, "id", "component")
    label = _require(d, "label", f"component {cid}")
    bounds = _require(d, "bounds", f"component {cid}")
    if not (isinstance(bounds, list) and len(bounds) == 4):
        raise ValueError(f"component {cid}: bounds must be [l,t,r,b]")
    l, t, r, b = map(float, bounds)
    if not (0 <= l < r <= 1 and 0 <= t < b <= 1):
        raise ValueError(f"component {cid}: bounds out of 0..1 or inverted")
    return Component(id=cid, label=label, bounds=(l, t, r, b))


def _parse_step(d: dict) -> Step:
    sid = _require(d, "id", "step")
    return Step(
        id=sid,
        instruction=_require(d, "instruction", f"step {sid}"),
        expected_action=_require(d, "expected_action", f"step {sid}"),
        component_id=_require(d, "component_id", f"step {sid}"),
        explanation=d.get("explanation", ""),
    )


def load_procedure(path: Path) -> Procedure:
    if not path.exists():
        raise ValueError(f"Procedure file not found: {path}")
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    _require(data, "schema_version", "procedure")
    pid = _require(data, "procedure_id", "procedure")
    image = _require(data, "image", "procedure")

    raw_comps = data.get("components", [])
    if not raw_comps:
        raise ValueError("procedure: at least one component required")
    components: List[Component] = [_parse_component(c) for c in raw_comps]
    comp_ids = {c.id for c in components}
    if len(comp_ids) != len(components):
        raise ValueError("procedure: duplicate component ids")

    raw_steps = data.get("steps", [])
    # 6-30: the PC procedures open and close the case, and every panel or fan
    # screw is its own step on the way out AND on the way back in, as it is
    # in real life.
    if not (6 <= len(raw_steps) <= 30):
        raise ValueError(f"procedure: expected 6-30 steps, got {len(raw_steps)}")
    steps: List[Step] = [_parse_step(s) for s in raw_steps]
    for s in steps:
        if s.component_id not in comp_ids:
            raise ValueError(f"step {s.id}: unknown component_id {s.component_id!r}")

    hazard_raw = _require(data, "hazard", "procedure")
    hazard = HazardConfig(
        trigger_after_step=hazard_raw.get("trigger_after_step"),
        message=_require(hazard_raw, "message", "hazard"),
        correct_action=hazard_raw.get("correct_action", "discharge"),
        response_window_ms=int(hazard_raw.get("response_window_ms", 6000)),
    )

    # Optional secondary-task tuning; absent keys fall back to the defaults
    # in SecondaryConfig so existing procedure files need no changes.
    sec_raw = data.get("secondary") or {}
    secondary = SecondaryConfig(
        kind=sec_raw.get("kind", "charge"),
        charge_seconds=float(sec_raw.get("charge_seconds", 15.0)),
        correct_key=sec_raw.get("correct_key", "Space"),
        overheat_grace_ms=int(sec_raw.get("overheat_grace_ms", 6000)),
    )

    # Optional fastener cycle (ported from OneStep's bolt mechanic):
    # which panel the case fasteners hold, and which components they are.
    fc_raw = data.get("fastener_cycle") or {}
    fastener_cycle = None
    if fc_raw:
        panel = _require(fc_raw, "panel", "fastener_cycle")
        fasteners = [str(f) for f in _require(fc_raw, "fasteners", "fastener_cycle")]
        if panel not in comp_ids:
            raise ValueError(f"fastener_cycle: unknown panel {panel!r}")
        if not fasteners:
            raise ValueError("fastener_cycle: at least one fastener required")
        for f in fasteners:
            if f not in comp_ids:
                raise ValueError(f"fastener_cycle: unknown fastener {f!r}")
            if f == panel:
                raise ValueError("fastener_cycle: panel cannot be its own fastener")
        fastener_cycle = FastenerCycle(panel=panel, fasteners=fasteners)

    # Optional groups of consecutive, mutually independent steps (see
    # OrderGroup).  Absent = everything is strictly ordered.
    pos = {s.id: i for i, s in enumerate(steps)}
    used = set()
    order_groups: List[OrderGroup] = []
    for g in data.get("order_groups") or []:
        kind = _require(g, "kind", "order_group")
        if kind not in ("screws", "steps"):
            raise ValueError(f"order_group: kind must be 'screws' or 'steps', got {kind!r}")
        ids = [str(x) for x in _require(g, "steps", "order_group")]
        if len(ids) < 2:
            raise ValueError("order_group: needs at least two steps")
        for sid in ids:
            if sid not in pos:
                raise ValueError(f"order_group: unknown step {sid!r}")
            if sid in used:
                raise ValueError(f"order_group: step {sid!r} is in more than one group")
            used.add(sid)
        idx = [pos[x] for x in ids]
        if idx != list(range(idx[0], idx[0] + len(idx))):
            raise ValueError("order_group: steps must be consecutive and in script order")
        if hazard.trigger_after_step in ids:
            raise ValueError("order_group: the hazard trigger step cannot be in a group")
        if len({steps[i].component_id for i in idx}) != len(idx):
            raise ValueError("order_group: every member needs its own component")
        order_groups.append(OrderGroup(kind=kind, step_ids=tuple(ids)))

    return Procedure(
        schema_version=int(data["schema_version"]),
        procedure_id=pid,
        content_version=_require(data, "content_version", "procedure"),
        image_rel_path=image,
        source=data.get("source", "unknown"),
        components=components,
        steps=steps,
        hazard=hazard,
        secondary=secondary,
        fastener_cycle=fastener_cycle,
        order_groups=tuple(order_groups),
    )
