"""Procedure loader tests (R01)."""
import json
import re
import pytest
from pathlib import Path

from project11.models import load_procedure


def _write(tmp_path, data):
    p = tmp_path / "proc.json"
    p.write_text(json.dumps(data), encoding="utf-8")
    return p


GOOD = {
    "schema_version": 1,
    "procedure_id": "p1",
    "content_version": "v1",
    "image": "images/panel.png",
    "source": "test",
    "components": [
        {"id": "a", "label": "A", "bounds": [0.1, 0.1, 0.3, 0.3]},
        {"id": "b", "label": "B", "bounds": [0.5, 0.5, 0.8, 0.8]},
    ],
    "steps": [
        {"id": f"s{i:02d}", "instruction": f"do {i}",
         "expected_action": "select", "component_id": "a"}
        for i in range(1, 7)
    ],
    "hazard": {"message": "warn", "correct_component_id": "b"},
}


def test_loads_valid(tmp_path):
    p = _write(tmp_path, GOOD)
    proc = load_procedure(p)
    assert proc.procedure_id == "p1"
    assert len(proc.steps) == 6


def test_missing_field_raises(tmp_path):
    bad = dict(GOOD); bad.pop("procedure_id")
    with pytest.raises(ValueError):
        load_procedure(_write(tmp_path, bad))


def test_unknown_component_in_step_raises(tmp_path):
    bad = dict(GOOD)
    bad["steps"] = [dict(GOOD["steps"][0]), *GOOD["steps"][1:]]
    bad["steps"][0]["component_id"] = "zzz"
    with pytest.raises(ValueError):
        load_procedure(_write(tmp_path, bad))


def test_bounds_out_of_range_raises(tmp_path):
    bad = dict(GOOD)
    bad["components"] = [dict(GOOD["components"][0]), GOOD["components"][1]]
    bad["components"][0]["bounds"] = [0.5, 0.1, 0.3, 0.3]
    with pytest.raises(ValueError):
        load_procedure(_write(tmp_path, bad))


def test_pc_procedures_load():
    """The three web procedures (RAM, GPU, case fan) all pass validation."""
    root = Path(__file__).resolve().parents[1]
    for pid in ("pc_ram", "pc_gpu", "pc_fan"):
        proc = load_procedure(root / "assets" / "procedures" / f"{pid}.json")
        assert proc.procedure_id == pid
        assert 16 <= len(proc.steps) <= 28
        # Every procedure runs the same shutdown and start-up bookends:
        # power button -> PSU off -> mains cable out ... panel back on ->
        # mains cable in -> PSU on -> power button.  In between: four
        # separate thumbscrew steps, then the panel.
        # (Grounding is no longer a step: it is the recurring secondary task.)
        assert [(s.component_id, s.expected_action) for s in proc.steps[:3]] == [
            ("power_button", "press"), ("psu_switch", "toggle"),
            ("mains_cable", "disconnect")]
        assert [s.component_id for s in proc.steps[3:7]] == [
            "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4"]
        assert proc.steps[7].component_id == "side_panel"
        assert proc.steps[-8].component_id == "side_panel"
        assert proc.steps[-8].expected_action == "install"
        # the panel goes back on AND its four thumbscrews go back in
        assert [s.component_id for s in proc.steps[-7:-3]] == [
            "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4"]
        assert all(s.expected_action == "install" for s in proc.steps[-7:-3])
        assert [(s.component_id, s.expected_action) for s in proc.steps[-3:]] == [
            ("mains_cable", "connect"), ("psu_switch", "toggle"),
            ("power_button", "press")]
        # the hazard is answered by discharging, never by clicking
        assert proc.hazard.correct_action == "discharge"
        assert not hasattr(proc.hazard, "correct_component_id")


KNOWN_ACTIONS = {
    "remove", "install", "disconnect", "connect", "toggle", "release", "press",
}


@pytest.mark.parametrize("pid", ["pc_ram", "pc_gpu", "pc_fan"])
def test_every_step_has_a_real_component_and_action(pid):
    """No step may point at a component the scene does not render, and no
    step may use an action the frontend does not know how to draw."""
    root = Path(__file__).resolve().parents[1]
    proc = load_procedure(root / "assets" / "procedures" / f"{pid}.json")
    declared = {c.id for c in proc.components}
    seen = set()
    for s in proc.steps:
        assert s.id not in seen, f"duplicate step id {s.id}"
        seen.add(s.id)
        assert s.component_id in declared, (s.id, s.component_id)
        assert s.expected_action in KNOWN_ACTIONS, (s.id, s.expected_action)
        assert s.instruction.strip()
        assert s.explanation.strip(), f"{s.id} has no explanation (condition C)"
    # the fastener cycle and the hazard must keep pointing at real steps
    for f in (proc.fastener_cycle.fasteners if proc.fastener_cycle else []):
        assert f in declared
    if proc.fastener_cycle:
        assert proc.fastener_cycle.panel in declared
    if proc.hazard and getattr(proc.hazard, "trigger_after_step", None):
        assert proc.hazard.trigger_after_step in seen


def test_prepare_steps_come_in_the_right_order():
    """Power down before the case is opened, power up after it is closed."""
    root = Path(__file__).resolve().parents[1]
    for pid in ("pc_ram", "pc_gpu", "pc_fan"):
        proc = load_procedure(root / "assets" / "procedures" / f"{pid}.json")
        ids = [s.id for s in proc.steps]
        assert ids.index("p01_power") < ids.index("s01")        # PC off, then PSU
        assert ids.index("s01") < ids.index("p02_cable")        # PSU off, then plug
        assert ids.index("p02_cable") < ids.index("s06")        # unplugged, then open
        assert ids.index("p13_cable") > ids.index("s06")        # re-plugged after
        assert ids.index("s12" if pid == "pc_ram" else
                         "s13" if pid == "pc_gpu" else "s20") < ids.index("p14_power")


def test_every_component_is_rendered_in_the_3d_model():
    """Every component a step clicks must exist as a group in the 3D model.

    A step that points at nothing is unclickable in the 3D view: this is what
    happened to the PCIe retention latch, which only ever existed in the
    schematic.  Ids come from pc.js, where ``group('id')`` and
    ``makeFan('id')`` register a component; families built in a loop
    (``group(`fan_screw_${n}`)``) are recognised by their prefix.
    """
    root = Path(__file__).resolve().parents[1]
    src = (root / "webapp" / "frontend" / "src" / "three" / "pc.js").read_text()
    rendered = set(re.findall(r"\b(?:group|makeFan)\(\s*'([a-z0-9_]+)'", src))
    families = set(re.findall(r"`([a-z0-9_]+)_\$\{", src))

    def built(cid):
        return cid in rendered or any(
            cid.startswith(f + "_") and cid[len(f) + 1:].isdigit() for f in families
        )

    used = set()
    for pid in ("pc_ram", "pc_gpu", "pc_fan"):
        proc = load_procedure(root / "assets" / "procedures" / f"{pid}.json")
        used |= {s.component_id for s in proc.steps}
        if proc.fastener_cycle:
            used.add(proc.fastener_cycle.panel)
            used |= set(proc.fastener_cycle.fasteners)
    missing = sorted(cid for cid in used if not built(cid))
    assert not missing, f"procedures click components the 3D scene never builds: {missing}"
