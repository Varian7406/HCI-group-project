"""Order options: screws in any/strict order, and Condition A's unordered
steps, on the real procedure files."""
import csv
import json
from pathlib import Path

import pytest

from project11.controller import SessionContext, SessionController
from project11.event_logger import EventLogger
from project11.models import Condition, Outcome
from project11.models import load_procedure
from project11.scheduler import Scheduler

PROC_DIR = Path(__file__).resolve().parents[1] / "assets" / "procedures"


def make(tmp_path, proc_id, *, screws_in_order=False, unordered_steps=False,
         condition=Condition.A_MANUAL, log_name="log.csv"):
    proc = load_procedure(PROC_DIR / f"{proc_id}.json")
    log = EventLogger(tmp_path / log_name, "att1")
    ctx = SessionContext("P01", "S1", condition, 1, True, "t1",
                         screws_in_order=screws_in_order,
                         unordered_steps=unordered_steps)
    c = SessionController(proc, ctx, log, Scheduler())
    c.start(0)
    return c, log


class Clock:
    """Strictly increasing click times, well apart (clear of the
    double-click guard)."""
    def __init__(self):
        self.t = 0

    def __call__(self):
        self.t += 1000
        return self.t


def click(c, clock, comp, fastener_action=""):
    return c.handle_click(comp, clock(), 0.5, 0.5, fastener_action)


def walk_to(c, clock, step_id):
    """Perform the scripted steps in order until `step_id` is current."""
    while c.current_step().id != step_id:
        assert click(c, clock, c.current_step().component_id) == Outcome.ACCEPTED


def rows(log):
    return list(csv.DictReader(log.destination.open()))


# ---------------------------------------------------------------- screws ----
def test_side_screws_default_to_any_order(tmp_path):
    c, _ = make(tmp_path, "pc_ram")
    clk = Clock()
    walk_to(c, clk, "s02")
    # screw 3 first: allowed, the pointer stays on screw 1's step
    assert click(c, clk, "side_screw_3", "remove") == Outcome.ACCEPTED
    assert c.current_step().id == "s02"
    assert click(c, clk, "side_screw_1", "remove") == Outcome.ACCEPTED
    assert c.current_step().id == "s03"
    assert click(c, clk, "side_screw_2", "remove") == Outcome.ACCEPTED
    # screw 3 was already out, so its step is skipped: straight to screw 4
    assert c.current_step().id == "s05"
    assert c.total_wrong == 0


def test_side_screws_strict_order_rejects_the_wrong_screw(tmp_path):
    c, log = make(tmp_path, "pc_ram", screws_in_order=True)
    clk = Clock()
    walk_to(c, clk, "s02")
    assert click(c, clk, "side_screw_3", "remove") == Outcome.REJECTED
    assert c.current_step().id == "s02"
    assert c.total_wrong == 1 and c.wrong_on_step == 1     # feeds the hint
    assert [r for r in rows(log) if r["event_type"] == "FASTENER_REJECTED"]
    # the right one works, and the order then continues strictly
    assert click(c, clk, "side_screw_1", "remove") == Outcome.ACCEPTED
    assert click(c, clk, "side_screw_4", "remove") == Outcome.REJECTED
    assert click(c, clk, "side_screw_2", "remove") == Outcome.ACCEPTED
    assert c.current_step().id == "s04"


def test_panel_install_leaves_the_screws_for_their_own_steps(tmp_path):
    """The PC procedures screw the panel back on one thumbscrew at a time,
    so the panel install step must NOT auto-refit them: that would fill the
    cycle before the install steps ran and they could never complete."""
    c, log = make(tmp_path, "pc_ram", screws_in_order=True)
    clk = Clock()
    walk_to(c, clk, "s11")                                  # panel install step
    assert c._fasteners_out == {f"side_screw_{k}" for k in range(1, 5)}
    assert click(c, clk, "side_panel") == Outcome.ACCEPTED  # panel is back on
    assert c._fasteners_out == {f"side_screw_{k}" for k in range(1, 5)}
    assert not [r for r in rows(log) if r["event_type"] == "FASTENER_INSTALLED"]
    # the participant screws them back in as their own steps, in strict order
    for k in range(1, 5):
        assert click(c, clk, f"side_screw_{k}", "install") == Outcome.ACCEPTED
    assert c._fasteners_out == set()
    assert c.total_wrong == 0


def test_fan_screws_any_order_by_default(tmp_path):
    c, _ = make(tmp_path, "pc_fan")
    clk = Clock()
    walk_to(c, clk, "s08")
    assert click(c, clk, "fan_screw_3") == Outcome.ACCEPTED   # not the current step
    assert c.current_step().id == "s08"
    assert "s10" in c.done_step_ids()
    assert click(c, clk, "fan_screw_1") == Outcome.ACCEPTED
    assert c.current_step().id == "s09"
    assert click(c, clk, "fan_screw_2") == Outcome.ACCEPTED
    assert c.current_step().id == "s11"                       # s10 skipped (done)
    assert click(c, clk, "fan_screw_4") == Outcome.ACCEPTED
    assert c.current_step().id == "s12"                       # the fan itself
    assert c.total_wrong == 0


def test_fan_screws_strict_order(tmp_path):
    c, _ = make(tmp_path, "pc_fan", screws_in_order=True)
    clk = Clock()
    walk_to(c, clk, "s08")
    assert click(c, clk, "fan_screw_3") == Outcome.REJECTED
    assert c.current_step().id == "s08" and c.total_wrong == 1
    assert click(c, clk, "fan_screw_1") == Outcome.ACCEPTED


def test_fan_screws_cannot_be_done_before_their_group_opens(tmp_path):
    """Free order is WITHIN a group: the fan screws are not available while
    the header is still plugged in."""
    c, _ = make(tmp_path, "pc_fan")
    clk = Clock()
    walk_to(c, clk, "s07")                                    # header unplug
    assert click(c, clk, "fan_screw_2") == Outcome.REJECTED
    assert c.done_step_ids().count("s09") == 0


def test_install_screws_group_is_free_too(tmp_path):
    c, _ = make(tmp_path, "pc_fan")
    clk = Clock()
    walk_to(c, clk, "s14")
    assert click(c, clk, "fan_screw_4") == Outcome.ACCEPTED
    assert click(c, clk, "fan_screw_2") == Outcome.ACCEPTED
    assert click(c, clk, "fan_screw_1") == Outcome.ACCEPTED
    assert c.current_step().id == "s16"                      # screw 3 still to do
    assert click(c, clk, "fan_screw_3") == Outcome.ACCEPTED
    assert c.current_step().id == "s18"


# ----------------------------------------------------------------- steps ----
def test_steps_are_ordered_unless_unordered_steps_is_on(tmp_path):
    c, _ = make(tmp_path, "pc_ram")
    clk = Clock()
    walk_to(c, clk, "s01")
    assert click(c, clk, "mains_cable") == Outcome.REJECTED   # p02 before s01
    assert c.total_wrong == 1


def test_unordered_steps_lets_independent_steps_swap(tmp_path):
    c, log = make(tmp_path, "pc_ram", unordered_steps=True)
    clk = Clock()
    walk_to(c, clk, "s01")
    assert c.available_step_ids() == ["s01", "p02_cable"]
    assert click(c, clk, "mains_cable") == Outcome.ACCEPTED   # p02 first
    assert c.current_step().id == "s01"
    assert c.available_step_ids() == ["s01"]
    assert click(c, clk, "psu_switch") == Outcome.ACCEPTED
    assert c.current_step().id == "s02"                       # p02 skipped
    assert c.done_step_ids()[:3] == ["p01_power", "s01", "p02_cable"]
    assert c.total_wrong == 0
    # both group members were presented together, then each accepted once
    ev = rows(log)
    pres = [r["step_id"] for r in ev if r["event_type"] == "STEP_PRESENTED"]
    assert pres.count("s01") == 1 and pres.count("p02_cable") == 1
    acc = [r["step_id"] for r in ev if r["event_type"] == "ACTION_ACCEPTED"]
    assert acc.count("p02_cable") == 1 and acc.count("s01") == 1


def test_unordered_steps_never_skips_a_real_dependency(tmp_path):
    """Unordered does not mean anything goes: the case still has to be open
    before the RAM is touched, and the screws before the panel."""
    c, _ = make(tmp_path, "pc_ram", unordered_steps=True)
    clk = Clock()
    walk_to(c, clk, "s02")
    assert click(c, clk, "side_panel") == Outcome.REJECTED     # screws still in
    assert click(c, clk, "dimm_a2") == Outcome.REJECTED
    walk_to(c, clk, "s07")
    assert click(c, clk, "dimm_a2") == Outcome.REJECTED        # clips first
    assert c.available_step_ids() == ["s07", "s08"]
    assert click(c, clk, "dimm_clip_bottom") == Outcome.ACCEPTED
    assert click(c, clk, "dimm_clip_top") == Outcome.ACCEPTED
    assert c.current_step().id == "s09"


def test_unordered_closing_group_then_completion(tmp_path):
    c, _ = make(tmp_path, "pc_ram", unordered_steps=True)
    clk = Clock()
    walk_to(c, clk, "p13_cable")
    assert click(c, clk, "psu_switch") == Outcome.ACCEPTED     # PSU on first
    assert click(c, clk, "mains_cable") == Outcome.ACCEPTED
    assert c.current_step().id == "p14_power" and not c.completed
    assert click(c, clk, "power_button") == Outcome.ACCEPTED
    assert c.completed
    assert c.done_step_ids() == [s.id for s in c.proc.steps]


def test_gpu_power_and_bracket_screw_swap_but_latch_waits_for_both(tmp_path):
    c, _ = make(tmp_path, "pc_gpu", unordered_steps=True)
    clk = Clock()
    walk_to(c, clk, "s07")
    assert click(c, clk, "pcie_latch") == Outcome.REJECTED     # bracket + cable first
    assert click(c, clk, "gpu_bracket_screw") == Outcome.ACCEPTED
    assert click(c, clk, "pcie_latch") == Outcome.REJECTED     # cable still plugged in
    assert click(c, clk, "gpu_power") == Outcome.ACCEPTED
    assert c.current_step().id == "s08"
    assert click(c, clk, "pcie_latch") == Outcome.ACCEPTED


def test_options_are_logged(tmp_path):
    c, log = make(tmp_path, "pc_ram", screws_in_order=True, unordered_steps=True)
    ev = [r for r in rows(log) if r["event_type"] == "SESSION_OPTIONS"]
    assert len(ev) == 1 and ev[0]["outcome"] == "screws=ordered;steps=any"
    _, log2 = make(tmp_path, "pc_ram", log_name="second.csv")
    ev2 = [r for r in rows(log2) if r["event_type"] == "SESSION_OPTIONS"]
    assert ev2[0]["outcome"] == "screws=any;steps=ordered"


# ------------------------------------------------------- default behaviour ---
@pytest.mark.parametrize("proc_id", ["pc_ram", "pc_gpu", "pc_fan"])
@pytest.mark.parametrize("opts", [
    {}, {"screws_in_order": True},
    {"unordered_steps": True}, {"screws_in_order": True, "unordered_steps": True},
])
def test_every_procedure_completes_in_script_order_under_every_option(tmp_path, proc_id, opts):
    c, _ = make(tmp_path, proc_id, **opts)
    clk = Clock()
    n = 0
    while not c.completed:
        assert click(c, clk, c.current_step().component_id) == Outcome.ACCEPTED
        n += 1
        assert n < 60
    assert c.total_wrong == 0
    assert len(c.done_step_ids()) == len(c.proc.steps)


# ------------------------------------------------------------- the loader ---
def _proc_json(tmp_path, groups, steps=None, hazard_after="s03"):
    comps = [{"id": c, "label": c, "bounds": [0.1, 0.1, 0.3, 0.3]} for c in "abcdef"]
    steps = steps or [{"id": f"s0{i + 1}", "instruction": "x", "expected_action": "select",
                       "component_id": "abcdef"[i]} for i in range(6)]
    d = {"schema_version": 1, "procedure_id": "p", "content_version": "v",
         "image": "i.png", "source": "t", "components": comps, "steps": steps,
         "hazard": {"message": "w", "trigger_after_step": hazard_after},
         "order_groups": groups}
    p = tmp_path / "p.json"
    p.write_text(json.dumps(d))
    return p


def test_loader_accepts_a_valid_group(tmp_path):
    proc = load_procedure(_proc_json(tmp_path, [{"kind": "steps", "steps": ["s04", "s05"]}]))
    assert proc.order_groups[0].step_ids == ("s04", "s05")


@pytest.mark.parametrize("groups,msg", [
    ([{"kind": "steps", "steps": ["s04", "s06"]}], "consecutive"),
    ([{"kind": "steps", "steps": ["s05", "s04"]}], "script order"),
    ([{"kind": "steps", "steps": ["s04"]}], "at least two"),
    ([{"kind": "steps", "steps": ["s04", "s99"]}], "unknown step"),
    ([{"kind": "sideways", "steps": ["s04", "s05"]}], "kind"),
    ([{"kind": "steps", "steps": ["s03", "s04"]}], "hazard trigger"),
    ([{"kind": "steps", "steps": ["s04", "s05"]}, {"kind": "steps", "steps": ["s05", "s06"]}], "more than one"),
])
def test_loader_rejects_bad_groups(tmp_path, groups, msg):
    with pytest.raises(ValueError, match=msg):
        load_procedure(_proc_json(tmp_path, groups))


def test_loader_rejects_two_members_on_one_component(tmp_path):
    steps = [{"id": f"s0{i + 1}", "instruction": "x", "expected_action": "select",
              "component_id": c} for i, c in enumerate("abcdee")]
    with pytest.raises(ValueError, match="own component"):
        load_procedure(_proc_json(tmp_path, [{"kind": "steps", "steps": ["s05", "s06"]}], steps=steps))


def test_shipped_procedures_declare_their_groups():
    # each procedure now declares TWO screws groups: the thumbscrews coming
    # out and the same four going back in after the panel
    for pid, n_groups in (("pc_ram", 5), ("pc_gpu", 5), ("pc_fan", 6)):
        proc = load_procedure(PROC_DIR / f"{pid}.json")
        assert len(proc.order_groups) == n_groups
        assert any(g.kind == "screws" for g in proc.order_groups)


def test_gpu_procedure_has_the_bracket_step_before_the_latch():
    proc = load_procedure(PROC_DIR / "pc_gpu.json")
    ids = [s.id for s in proc.steps]
    assert len(ids) == 23
    br = ids.index("s07b")
    assert proc.steps[br].component_id == "gpu_bracket_screw"
    assert proc.steps[br].expected_action == "remove"
    assert br < ids.index("s08")                  # before the latch is released
    assert proc.steps[ids.index("s08")].component_id == "pcie_latch"


def test_gpu_bracket_screw_goes_back_as_its_own_step_after_the_card():
    proc = load_procedure(PROC_DIR / "pc_gpu.json")
    ids = [s.id for s in proc.steps]
    seat, refit = ids.index("s10"), ids.index("s10b")
    assert refit == seat + 1
    assert proc.steps[seat].component_id == "gpu_card"
    assert proc.steps[seat].expected_action == "install"
    assert proc.steps[refit].component_id == "gpu_bracket_screw"
    assert proc.steps[refit].expected_action == "install"
    # the card step no longer smuggles the screw into its instruction
    assert "screw" not in proc.steps[seat].instruction.lower()


def test_fan_procedure_has_no_stray_gpu_text():
    proc = load_procedure(PROC_DIR / "pc_fan.json")
    for st in proc.steps:
        assert "card" not in st.instruction.lower(), st.id
        assert "PCIe" not in st.instruction, st.id
