"""Controller tests (R03, R05)."""
import csv
import json
from pathlib import Path

import pytest

from project11.controller import SessionContext, SessionController
from project11.event_logger import EventLogger
from project11.models import Condition, Outcome
from project11.models import load_procedure
from project11.scheduler import Scheduler


FIXTURE = {
    "schema_version": 1, "procedure_id": "p", "content_version": "v",
    "image": "images/panel.png", "source": "t",
    "components": [
        {"id": "a", "label": "A", "bounds": [0.1, 0.1, 0.3, 0.3]},
        {"id": "b", "label": "B", "bounds": [0.5, 0.5, 0.8, 0.8]},
    ],
    "steps": [
        {"id": "s01", "instruction": "x", "expected_action": "select", "component_id": "a"},
        {"id": "s02", "instruction": "x", "expected_action": "select", "component_id": "b"},
        {"id": "s03", "instruction": "x", "expected_action": "select", "component_id": "a"},
        {"id": "s04", "instruction": "x", "expected_action": "select", "component_id": "b"},
        {"id": "s05", "instruction": "x", "expected_action": "select", "component_id": "a"},
        {"id": "s06", "instruction": "x", "expected_action": "select", "component_id": "b"},
    ],
    "hazard": {"message": "w"},
}


@pytest.fixture
def ctrl(tmp_path):
    p = tmp_path / "proc.json"
    p.write_text(json.dumps(FIXTURE))
    proc = load_procedure(p)
    log = EventLogger(tmp_path / "log.csv", "att1")
    sched = Scheduler()
    ctx = SessionContext("P1", "S1", Condition.A_MANUAL, 1, True, "t1")
    c = SessionController(proc, ctx, log, sched)
    c.start(0)
    return c, log


def _rows(log) -> list:
    """Read back what the logger wrote (tests read the CSV, not internals)."""
    return list(csv.DictReader(log.destination.open()))


def test_correct_action_advances(ctrl):
    c, _ = ctrl
    assert c.step_index == 0
    out = c.handle_click("a", 100, 0.2, 0.2)
    assert out == Outcome.ACCEPTED
    assert c.step_index == 1


def test_wrong_action_rejected(ctrl):
    c, _ = ctrl
    out = c.handle_click("b", 100, 0.6, 0.6)
    assert out == Outcome.REJECTED
    assert c.step_index == 0


def test_review_does_not_reverse_state(ctrl):
    c, _ = ctrl
    c.handle_click("a", 100, 0.2, 0.2)
    assert c.step_index == 1
    c.review_previous(200)
    assert c.step_index == 1


def test_double_click_guard_never_spans_a_step_change(ctrl):
    c, _ = ctrl
    assert c.handle_click("a", 100, 0.2, 0.2) == Outcome.ACCEPTED
    assert c.step_index == 1
    # Same part, 100 ms later: the step advanced, so this is a real click on
    # the new step, not the tail of a double-click.  It is evaluated and here
    # rejected because s02 expects component b.
    assert c.handle_click("a", 200, 0.2, 0.2) == Outcome.REJECTED
    assert c.step_index == 1


def test_repeat_click_on_same_step_target_is_not_scored_twice(tmp_path):
    """A part that is removed and then re-seated is two steps on the same
    component: the second click must count (pc_ram s09 -> s10)."""
    proc = load_procedure(
        Path(__file__).resolve().parent.parent / "assets/procedures/pc_ram.json")
    log = EventLogger(tmp_path / "log.csv", "att3")
    ctx = SessionContext("P1", "S3", Condition.A_MANUAL, 1, False, "t1")
    c = SessionController(proc, log and ctx, log, Scheduler())
    c.start(0)
    # Walk to the RAM removal step, clicking every target as fast as a real
    # participant would (well inside the 350 ms double-click window).
    t = 0
    while c.current_step().id != "s09":
        step = c.current_step()
        t += 120
        out = c.handle_click(step.component_id, t, 0.5, 0.5,
                             fastener_action="remove"
                             if step.component_id.startswith("side_screw") else "")
        assert out == Outcome.ACCEPTED, (step.id, out)
    assert c.current_step().id == "s09"
    assert c.handle_click("dimm_a2", t + 120, 0.5, 0.5) == Outcome.ACCEPTED
    assert c.current_step().id == "s10"
    # 120 ms after grabbing the module: seating it again must be accepted.
    assert c.handle_click("dimm_a2", t + 240, 0.5, 0.5) == Outcome.ACCEPTED
    assert c.current_step().id == "s11"


HAZARD_FIXTURE = dict(FIXTURE)
HAZARD_FIXTURE["hazard"] = {"message": "w", "trigger_after_step": "s02"}


def _hazard_ctrl(tmp_path):
    p = tmp_path / "proc.json"
    p.write_text(json.dumps(HAZARD_FIXTURE))
    proc = load_procedure(p)
    log = EventLogger(tmp_path / "log.csv", "att2")
    ctx = SessionContext("P1", "S1", Condition.A_MANUAL, 1, True, "t1")
    c = SessionController(proc, ctx, log, Scheduler())
    c.start(0)
    return c, log


def test_hazard_presents_after_trigger_step(tmp_path):
    c, _ = _hazard_ctrl(tmp_path)
    c.handle_click("a", 100, 0.2, 0.2)          # s01
    assert not c.hazard.state.active
    c.handle_click("b", 200, 0.6, 0.6)          # s02 = trigger
    assert c.hazard.state.active
    assert c.hazard.state.presented_at_ms == 200


def test_hazard_is_answered_by_discharge_not_clicks(tmp_path):
    """The scripted hazard resolves through the discharge action (Space);
    clicks during the hazard are ordinary actions, scored as such."""
    c, log = _hazard_ctrl(tmp_path)
    c.handle_click("a", 100, 0.2, 0.2)
    c.handle_click("b", 200, 0.6, 0.6)          # presents at 200
    # a click does NOT answer the hazard: s03 expects component a, so this
    # is an ordinary rejected action and the hazard stays active
    # (t=600 is past the 350 ms double-click guard on the s02 click)
    assert c.handle_click("b", 600, 0.6, 0.6) == Outcome.REJECTED
    assert c.hazard.state.active
    # discharging answers it
    out = c.discharge(800)
    assert out == Outcome.ACCEPTED
    assert c.hazard.latency_ms() == 600
    assert not c.hazard.state.active
    rows = list(csv.DictReader((tmp_path / "log.csv").open()))
    presented = [r for r in rows if r["event_type"] == "HAZARD_PRESENTED"]
    responded = [r for r in rows if r["event_type"] == "HAZARD_RESPONSE"]
    assert len(presented) == 1 and len(responded) == 1
    assert responded[0]["component_id"] == "static_discharge"
    assert responded[0]["outcome"] == "accepted"


def test_hazard_response_does_not_advance_steps(tmp_path):
    """Discharging answers the alarm only; the current step still needs its
    own click afterwards."""
    c, _ = _hazard_ctrl(tmp_path)
    c.handle_click("a", 100, 0.2, 0.2)
    c.handle_click("b", 200, 0.6, 0.6)
    assert c.current_step().id == "s03"
    assert c.discharge(500) == Outcome.ACCEPTED
    assert c.step_index == 2, "hazard response never advances a step"
    assert c.handle_click("a", 900, 0.2, 0.2) == Outcome.ACCEPTED
    assert c.step_index == 3


def test_wrong_clicks_count_and_hint(tmp_path):
    p = tmp_path / "proc.json"
    p.write_text(json.dumps(FIXTURE))
    proc = load_procedure(p)
    log = EventLogger(tmp_path / "log.csv", "att4")
    ctx = SessionContext("P1", "S1", Condition.A_MANUAL, 1, True, "t1")
    c = SessionController(proc, ctx, log, Scheduler())
    c.start(0)
    assert not c.hint_ready
    assert c.handle_click("b", 100, 0.6, 0.6) == Outcome.REJECTED
    assert c.handle_click("b", 200, 0.6, 0.6) == Outcome.REJECTED
    assert c.wrong_on_step == 2 and c.hint_ready
    hint = c.take_hint(300)
    assert hint["step_id"] == "s01" and hint["target_component_id"] == "a"
    assert c.step_index == 0, "hint never changes state"
    # a correct click resets the counter for the new step
    assert c.handle_click("a", 400, 0.2, 0.2) == Outcome.ACCEPTED
    assert c.wrong_on_step == 0 and not c.hint_ready
    assert c.last_completed_step_id == "s01"
    rows = list(csv.DictReader((tmp_path / "log.csv").open()))
    assert len([r for r in rows if r["event_type"] == "HINT_SHOWN"]) == 1


def test_hazard_miss_after_window(tmp_path):
    c, _ = _hazard_ctrl(tmp_path)
    c.handle_click("a", 100, 0.2, 0.2)
    c.handle_click("b", 200, 0.6, 0.6)          # presents at 200
    missed = c.hazard.miss_if_expired(200 + 6000 + 1)
    assert missed
    assert c.hazard.state.correct is False


# ---- secondary task: static charge, 15 s build-up, Space to discharge ----

def test_charge_builds_to_full_in_15s(ctrl):
    c, _ = ctrl
    c.secondary.start(0)
    c.secondary.tick(14_999)
    assert c.secondary.state.value < 1.0
    assert c.secondary.state.opportunities == 0
    c.secondary.tick(15_000)
    assert c.secondary.state.value == 1.0
    assert c.secondary.state.opportunities == 1


def test_discharge_clears_full_charge_and_counts(ctrl):
    c, _ = ctrl
    c.secondary.start(0)
    c.secondary.tick(15_000)                    # full
    assert c.discharge(16_000) == Outcome.ACCEPTED
    assert c.secondary.state.value == 0.0
    assert c.secondary.state.corrections == 1
    assert c.secondary.misses == 0


def test_early_discharge_earns_nothing(ctrl):
    c, _ = ctrl
    c.secondary.start(0)
    c.secondary.tick(5_000)                     # half full
    assert c.discharge(6_000) == Outcome.IGNORED
    assert c.secondary.state.value == 0.0
    assert c.secondary.state.corrections == 0
    assert c.secondary.state.opportunities == 0


def test_discharge_while_hazard_active_answers_hazard_not_meter(tmp_path):
    c, _ = _hazard_ctrl(tmp_path)
    c.secondary.start(0)
    c.secondary.tick(15_000)                    # meter full when hazard hits
    c.handle_click("a", 100, 0.2, 0.2)
    c.handle_click("b", 200, 0.6, 0.6)          # hazard presents at 200
    out = c.discharge(1_000)
    assert out == Outcome.ACCEPTED
    assert c.hazard.state.responded and c.hazard.state.correct
    # the meter was NOT reset by the hazard answer: one action, one meaning
    assert c.secondary.state.value == 1.0
    assert c.secondary.state.corrections == 0


def test_unanswered_full_charge_is_a_nonfatal_esd_incident(ctrl):
    """The meter sitting full past the grace window must NEVER end the run
    (testers disliked that): it logs + counts an incident and restarts."""
    c, log = ctrl
    c.secondary.start(0)
    c.secondary.tick(15_000)                    # charge full
    assert not c.secondary.state.overheated
    c.check_esd_incident(16_000)                # 1s at full: inside the 6s grace
    assert c.secondary.state.incidents == 0 and c.secondary.state.value == 1.0
    c.secondary.tick(21_500)                    # 6.5s sitting full
    c.check_esd_incident(21_500)
    # ...the session is untouched
    assert not c.aborted and not c.completed
    assert c.failure_reason == ""
    # the incident is counted, logged once, and the meter restarted
    assert c.secondary.state.incidents == 1
    assert c.secondary.state.value == 0.0 and not c.secondary.state.overheated
    rows = [r for r in _rows(log) if r["event_type"] == "ESD_INCIDENT"]
    assert len(rows) == 1 and rows[0]["outcome"] == "unanswered_full_charge"
    assert not [r for r in _rows(log) if r["event_type"] == "SESSION_ABORTED"]
    # it is a MISS (not a correction) so the headline numbers still add up
    assert c.secondary.state.corrections == 0
    assert c.secondary.misses == 1
    # and the run keeps accepting input afterwards
    assert c.handle_click("a", 22_000, 0.2, 0.2) != Outcome.IGNORED


def test_esd_incidents_repeat_each_unanswered_cycle(ctrl):
    c, _ = ctrl
    c.secondary.start(0)
    t = 0
    for _ in range(3):                          # three full cycles, never answered
        t += 15_000
        c.secondary.tick(t)                     # fills
        t += 6_500
        c.secondary.tick(t)                     # sits past the grace window
        c.check_esd_incident(t)
    assert c.secondary.state.incidents == 3
    assert not c.aborted


def test_discharge_inside_grace_window_prevents_incident(ctrl):
    c, _ = ctrl
    c.secondary.start(0)
    c.secondary.tick(15_000)                    # full at t=15s
    c.secondary.tick(19_000)                    # 4s at full: still inside grace
    assert c.discharge(19_500) == Outcome.ACCEPTED
    c.secondary.tick(40_000)                    # charging again from zero
    c.check_esd_incident(40_000)
    assert not c.aborted
    assert c.secondary.state.incidents == 0, "grace window counts continuous time at full, not cumulative"


def test_manual_abort_records_participant_request(ctrl):
    c, log = ctrl
    c.abort(5_000)
    assert c.aborted and c.failure_reason == "participant_request"
    rows = [r for r in _rows(log) if r["event_type"] == "SESSION_ABORTED"]
    assert rows[0]["outcome"] == "participant_request"


def test_session_totals_count_wrong_clicks_and_hints(ctrl):
    c, _ = ctrl
    c.handle_click("b", 100, 0.6, 0.6)          # wrong (step wants a)
    c.handle_click("b", 200, 0.6, 0.6)          # wrong again -> hint ready
    c.take_hint(300)
    c.handle_click("a", 400, 0.2, 0.2)          # correct: step counter resets
    assert c.total_wrong == 2 and c.hints_taken == 1
    assert c.wrong_on_step == 0


def test_summary_row_after_completion(ctrl, tmp_path):
    c, _ = ctrl
    c.handle_click("a", 100, 0.2, 0.2)
    c.handle_click("b", 200, 0.6, 0.6)
    c.handle_click("a", 300, 0.2, 0.2)
    c.handle_click("b", 400, 0.6, 0.6)
    c.handle_click("a", 500, 0.2, 0.2)
    c.handle_click("b", 600, 0.6, 0.6)          # completes the 6-step fixture
    assert c.completed
    from project11.export import FIELDS, append_summary
    out = tmp_path / "summaries.csv"
    append_summary(out, c, "2026-11-29T20:00:00+00:00")
    rows = list(csv.DictReader(out.open()))
    assert len(rows) == 1
    r = rows[0]
    assert r["outcome"] == "completed" and r["failure_reason"] == ""
    assert r["steps_completed"] == "6" and r["total_steps"] == "6"
    assert r["participant_code"] == "P1" and r["condition"] == "A"
    assert set(r) == set(FIELDS)
    # appending again (a second session) must not duplicate headers
    append_summary(out, c, "2026-11-29T20:05:00+00:00")
    lines = out.read_text().strip().splitlines()
    assert len(lines) == 3  # header + 2 rows


# ---- fastener cycle (ported from OneStep's bolt mechanic) ----
# Our procedures: every screw is its own remove STEP; after the panel's
# install step the screws may be put back as free interactions that never
# advance a step.  A second fixture mirrors OneStep's glass panel, where
# the fasteners are free interactions only.

def _fastener_ctrl(tmp_path, steps, cycle):
    fixture = dict(FIXTURE)
    fixture["steps"] = steps
    fixture["fastener_cycle"] = cycle
    fixture["components"] = [
        {"id": "a", "label": "A", "bounds": [0.1, 0.1, 0.3, 0.3]},
        {"id": "b", "label": "B", "bounds": [0.5, 0.5, 0.8, 0.8]},
        {"id": "panel", "label": "P", "bounds": [0.1, 0.5, 0.3, 0.8]},
        {"id": "f1", "label": "F1", "bounds": [0.5, 0.1, 0.6, 0.2]},
        {"id": "f2", "label": "F2", "bounds": [0.6, 0.1, 0.7, 0.2]},
    ]
    p = tmp_path / "proc.json"
    p.write_text(json.dumps(fixture))
    proc = load_procedure(p)
    log = EventLogger(tmp_path / "log.csv", "att7")
    ctx = SessionContext("P1", "S1", Condition.A_MANUAL, 1, True, "t1")
    c = SessionController(proc, ctx, log, Scheduler())
    c.start(0)
    return c, log


OURS_STEPS = [
    {"id": "s01", "instruction": "x", "expected_action": "remove", "component_id": "f1"},
    {"id": "s02", "instruction": "x", "expected_action": "remove", "component_id": "f2"},
    {"id": "s03", "instruction": "x", "expected_action": "remove", "component_id": "panel"},
    {"id": "s04", "instruction": "x", "expected_action": "select", "component_id": "a"},
    {"id": "s05", "instruction": "x", "expected_action": "install", "component_id": "panel"},
    {"id": "s06", "instruction": "x", "expected_action": "select", "component_id": "b"},
]
OURS_CYCLE = {"panel": "panel", "fasteners": ["f1", "f2"]}

PANEL_CYCLE_STEPS = [
    {"id": "s01", "instruction": "x", "expected_action": "remove", "component_id": "panel"},
    {"id": "s02", "instruction": "x", "expected_action": "select", "component_id": "a"},
    {"id": "s03", "instruction": "x", "expected_action": "select", "component_id": "b"},
    {"id": "s04", "instruction": "x", "expected_action": "install", "component_id": "panel"},
    {"id": "s05", "instruction": "x", "expected_action": "select", "component_id": "a"},
    {"id": "s06", "instruction": "x", "expected_action": "select", "component_id": "b"},
]


def test_screw_steps_fill_the_cycle_and_panel_step_passes(tmp_path):
    c, _ = _fastener_ctrl(tmp_path, OURS_STEPS, OURS_CYCLE)
    assert c.handle_click("f1", 100, 0.55, 0.15) == Outcome.ACCEPTED
    assert c.handle_click("f2", 200, 0.65, 0.15) == Outcome.ACCEPTED
    # both screws came out via their own steps: the panel may come off
    assert c.handle_click("panel", 600, 0.2, 0.6) == Outcome.ACCEPTED
    assert c.step_index == 3


def test_refitting_the_panel_puts_the_fasteners_back_automatically(tmp_path):
    c, log = _fastener_ctrl(tmp_path, OURS_STEPS, OURS_CYCLE)
    c.handle_click("f1", 100, 0.55, 0.15)       # s01: screw out via step
    c.handle_click("f2", 200, 0.65, 0.15)       # s02
    c.handle_click("panel", 600, 0.2, 0.6)      # s03: panel off
    # panel is OFF: putting a screw back is rejected and counted as a mistake
    assert c.handle_click("f1", 700, 0.55, 0.15, "install") == Outcome.REJECTED
    assert c.total_wrong == 1
    assert c._fasteners_out == {"f1", "f2"}
    c.handle_click("a", 1_100, 0.2, 0.2)        # s04
    c.handle_click("panel", 1_500, 0.2, 0.6)    # s05: panel back on
    # ... and the screws went back in WITH the panel: nothing left to click
    assert c._fasteners_out == set()
    assert c.step_index == 5
    rows = _rows(log)
    auto = [r for r in rows if r["event_type"] == "FASTENER_INSTALLED"]
    assert [r["component_id"] for r in auto] == ["f1", "f2"]
    assert all(r["outcome"] == "auto_with_panel" for r in auto)
    # a screw that is already in cannot be installed again by hand
    assert c.handle_click("f1", 2_400, 0.55, 0.15, "install") == Outcome.REJECTED
    assert c.total_wrong == 2


def test_fastener_rejection_does_not_move_the_step_hint_counter(tmp_path):
    c, _ = _fastener_ctrl(tmp_path, OURS_STEPS, OURS_CYCLE)
    c.handle_click("f1", 100, 0.55, 0.15)       # s01
    c.handle_click("f2", 200, 0.65, 0.15)       # s02
    c.handle_click("panel", 600, 0.2, 0.6)      # s03: panel off, s04 current
    # fumbling a screw back in while s04 is current: a session-wide mistake,
    # but NOT a wrong click on s04, so the hint must not arm
    assert c.handle_click("f1", 700, 0.55, 0.15, "install") == Outcome.REJECTED
    assert c.total_wrong == 1
    assert c.wrong_on_step == 0 and not c.hint_ready


def test_panel_step_blocked_until_free_fasteners_are_out(tmp_path):
    # OneStep-style: the fasteners are NOT steps; they must be freely
    # removed while the panel-remove step is current before it will accept.
    c, log = _fastener_ctrl(tmp_path, PANEL_CYCLE_STEPS, OURS_CYCLE)
    assert c.handle_click("panel", 100, 0.2, 0.6) == Outcome.REJECTED
    assert c.step_index == 0
    assert c.handle_click("f1", 200, 0.55, 0.15, "remove") == Outcome.ACCEPTED
    assert c.handle_click("f2", 300, 0.65, 0.15, "remove") == Outcome.ACCEPTED
    assert c.handle_click("panel", 700, 0.2, 0.6) == Outcome.ACCEPTED
    assert c.step_index == 1
    types = {r["event_type"] for r in _rows(log)}
    assert "FASTENER_REMOVED" in types


def test_free_fastener_removal_outside_panel_step_rejected(tmp_path):
    c, _ = _fastener_ctrl(tmp_path, PANEL_CYCLE_STEPS, OURS_CYCLE)
    c.handle_click("f1", 200, 0.55, 0.15, "remove")
    c.handle_click("f2", 300, 0.65, 0.15, "remove")
    c.handle_click("panel", 700, 0.2, 0.6)      # s01 done, s02 current
    # s02 does not ask for the panel: no free removal, no install either
    assert c.handle_click("f1", 800, 0.55, 0.15, "remove") == Outcome.REJECTED
    assert c.handle_click("f1", 900, 0.55, 0.15, "install") == Outcome.REJECTED
    assert c.total_wrong == 2


def test_fastener_double_click_tail_is_not_a_mistake(tmp_path):
    # OneStep-style: screws are free interactions while the panel-off step
    # is current; a hurried second click on the same screw is not a mistake.
    c, _ = _fastener_ctrl(tmp_path, PANEL_CYCLE_STEPS, OURS_CYCLE)
    assert c.handle_click("f1", 1_600, 0.55, 0.15, "remove") == Outcome.ACCEPTED
    assert c.handle_click("f1", 1_700, 0.55, 0.15, "remove") == Outcome.IGNORED
    assert c.total_wrong == 0


def test_loader_validates_fastener_cycle(tmp_path):
    base = dict(FIXTURE)
    base["components"] = FIXTURE["components"] + [
        {"id": "panel", "label": "P", "bounds": [0.1, 0.5, 0.3, 0.8]},
    ]
    p = tmp_path / "proc.json"

    base["fastener_cycle"] = {"panel": "nope", "fasteners": ["a"]}
    p.write_text(json.dumps(base))
    with pytest.raises(ValueError, match="unknown panel"):
        load_procedure(p)

    base["fastener_cycle"] = {"panel": "panel", "fasteners": ["ghost"]}
    p.write_text(json.dumps(base))
    with pytest.raises(ValueError, match="unknown fastener"):
        load_procedure(p)

    base["fastener_cycle"] = {"panel": "panel", "fasteners": []}
    p.write_text(json.dumps(base))
    with pytest.raises(ValueError, match="at least one fastener"):
        load_procedure(p)

    # a valid cycle loads, and its absence loads as None
    base["fastener_cycle"] = {"panel": "panel", "fasteners": ["a"]}
    p.write_text(json.dumps(base))
    assert load_procedure(p).fastener_cycle is not None
    del base["fastener_cycle"]
    p.write_text(json.dumps(base))
    assert load_procedure(p).fastener_cycle is None
