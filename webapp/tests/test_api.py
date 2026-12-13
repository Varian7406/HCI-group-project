"""API tests: a browser-less client plays full sessions and checks the
study-compliance features (pause freeze, log schema, auto condition, summary
export, client events, post-end safety).

One file: both halves drive the same FastAPI app through the same client,
and two files only ever disagreed about which fixtures existed.

Run the whole suite with:  python -m pytest -q
"""
import csv
import sys
from pathlib import Path

import pytest

fastapi = pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from webapp.server import app, ROOT  # noqa: E402

RAM_STEPS = ["power_button", "psu_switch", "mains_cable",
             "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4",
             "side_panel",
             "dimm_clip_top", "dimm_clip_bottom", "dimm_a2", "dimm_a2",
             "side_panel",
             "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4",
             "mains_cable", "psu_switch", "power_button"]


@pytest.fixture
def client(tmp_path, monkeypatch):
    import webapp.server as server
    monkeypatch.setattr(server, "SUMMARIES_PATH", tmp_path / "summaries.csv")
    with TestClient(app) as c:
        yield c


def _play(client, condition):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": condition,
        "is_practice": True,
    })
    assert r.status_code == 201, r.text
    sid = r.json()["session_id"]

    # Wrong component first: must be rejected, state untouched.
    r = client.post(f"/api/session/{sid}/action",
                    json={"component_id": "gpu_card", "action_seq": 1})
    assert r.json()["outcome"] == "rejected"

    # Duplicate action_seq: replayed, never re-executed.
    r2 = client.post(f"/api/session/{sid}/action",
                     json={"component_id": "gpu_card", "action_seq": 1})
    assert r2.json()["outcome"] == "rejected"
    assert r.json()["state"]["seq"] == r2.json()["state"]["seq"]

    # Play the whole procedure.  Two consecutive steps target the same
    # component (dimm_a2: remove, then insert) and both clicks are accepted
    # at once - the double-click guard never spans a step change.  The hazard
    # fires right after the panel comes off and is answered by DISCHARGING
    # (Space), which does not advance steps, so the loop resyncs its pointer
    # from the server.
    hazard_seen = False
    seq = 10
    i = 0
    while i < len(RAM_STEPS):
        state = client.get(f"/api/session/{sid}/state").json()
        if state["completed"]:
            break
        if state["hazard"]:
            hazard_seen = True
            r = client.post(f"/api/session/{sid}/discharge", json={})
            assert r.json()["outcome"] == "accepted"
            seq += 1
            i = client.get(f"/api/session/{sid}/state").json()["step_index"]
            continue
        comp = RAM_STEPS[i]
        r = client.post(f"/api/session/{sid}/action",
                        json={"component_id": comp, "action_seq": seq})
        assert r.json()["outcome"] == "accepted", (comp, r.json())
        seq += 1
        i += 1
    assert hazard_seen, "hazard never presented"
    assert client.get(f"/api/session/{sid}/state").json()["completed"]
    return sid


def test_full_session_condition_b_logs_validate(client):
    sid = _play(client, "B")
    logs = sorted((ROOT / "data" / "raw-local" / sid).glob("*.csv"))
    assert len(logs) == 1
    sys.path.insert(0, str(ROOT))
    from analysis.validate_logs import validate
    errors = validate(logs[0])
    assert errors == [], errors
    with logs[0].open() as f:
        rows = list(csv.DictReader(f))
    types = {row["event_type"] for row in rows}
    assert {"SESSION_STARTED", "TASK_STARTED", "STEP_PRESENTED",
            "ACTION_ACCEPTED", "ACTION_REJECTED", "HAZARD_RESPONSE",
            "TASK_COMPLETED", "SESSION_ENDED"} <= types
    hazard_rows = [r for r in rows if r["event_type"] == "HAZARD_RESPONSE"]
    assert len(hazard_rows) == 1 and hazard_rows[0]["outcome"] == "accepted"
    assert hazard_rows[0]["component_id"] == "static_discharge"


def test_condition_a_gets_no_target_or_explanation(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"})
    state = r.json()["state"]
    assert state["condition"] == "A"
    assert state["target_component"] == ""
    assert state["explanation"] == ""


def test_condition_c_gets_explanation(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "C"})
    state = r.json()["state"]
    assert state["condition"] == "C"
    assert state["explanation"]
    assert state["target_component"]  # C also highlights


def test_condition_letter_is_validated(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "ABC"})
    assert r.status_code == 422
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "D"})
    assert r.status_code == 422


def test_guest_mode_when_code_missing_or_blank(client):
    # no code at all: session starts, logged as GUEST
    r = client.post("/api/session", json={"condition": "A"})
    assert r.status_code == 201
    sid = r.json()["session_id"]
    csv_text = _session_csv(client, sid)
    assert "GUEST" in csv_text
    # whitespace-only code: same deal
    r = client.post("/api/session", json={"condition": "A", "participant_code": "   "})
    assert r.status_code == 201
    # a one-character code gets a meaningful error, not a cryptic 422
    r = client.post("/api/session", json={"condition": "A", "participant_code": "X"})
    assert r.status_code == 422
    assert "guest" in r.json()["detail"]
    # unsanitized characters are refused with the same meaningful error
    r = client.post("/api/session", json={"condition": "A", "participant_code": "P 07!"})
    assert r.status_code == 422
    assert "guest" in r.json()["detail"]
    # sanitized codes up to 32 characters are fine
    r = client.post("/api/session", json={
        "condition": "A", "participant_code": "P07_a-b"})
    assert r.status_code == 201


def test_balanced_random_round_robin(client):
    # three starts hand out the three procedures in order, then it wraps;
    # the state reports the RESOLVED procedure, never the keyword
    seen = []
    for _ in range(3):
        r = client.post("/api/session", json={
            "participant_code": "TST", "condition": "A",
            "procedure_id": "balanced_random"})
        assert r.status_code == 201
        seen.append(r.json()["state"]["procedure"])
    assert sorted(seen) == ["pc_fan", "pc_gpu", "pc_ram"]
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A",
        "procedure_id": "balanced_random"})
    assert r.json()["state"]["procedure"] == seen[0]  # wrapped around


def _session_csv(client, sid):
    # the participant code is written into the event CSV header line
    from webapp.server import _SESSIONS
    path = _SESSIONS[sid].logger.destination
    return path.read_text(encoding="utf-8")


def test_discharge_builds_and_resets(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "B"})
    sid = r.json()["session_id"]
    s = client.get(f"/api/session/{sid}/state").json()["secondary"]
    assert s["value"] < 0.01 and not s["full"]   # just started: barely charged
    d = client.post(f"/api/session/{sid}/discharge", json={}).json()
    assert d["outcome"] == "ignored"     # nothing full yet: harmless, no credit
    s = d["state"]["secondary"]
    assert s["value"] == 0.0 and s["corrections"] == 0


def test_pause_freezes_elapsed(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"})
    sid = r.json()["session_id"]
    client.post(f"/api/session/{sid}/pause")
    e1 = client.get(f"/api/session/{sid}/state").json()["elapsed_ms"]
    e2 = client.get(f"/api/session/{sid}/state").json()["elapsed_ms"]
    assert e1 == e2
    client.post(f"/api/session/{sid}/resume")
    e3 = client.get(f"/api/session/{sid}/state").json()["elapsed_ms"]
    assert e3 >= e1


def test_review_does_not_change_pc_state(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"})
    sid = r.json()["session_id"]
    client.post(f"/api/session/{sid}/action",
                json={"component_id": "power_button", "action_seq": 1})
    s1 = client.get(f"/api/session/{sid}/state").json()
    d = client.post(f"/api/session/{sid}/review").json()
    assert d["reviewed_instruction"]
    s2 = client.get(f"/api/session/{sid}/state").json()
    assert s1["step_index"] == s2["step_index"]


def test_stale_action_seq_rejected(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"})
    sid = r.json()["session_id"]
    client.post(f"/api/session/{sid}/action",
                json={"component_id": "psu_switch", "action_seq": 5})
    r = client.post(f"/api/session/{sid}/action",
                    json={"component_id": "m2_shield", "action_seq": 2})
    assert r.status_code == 409


def test_starting_state_is_on_and_closed(client):
    s = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"}).json()["state"]
    assert s["step_index"] == 0
    assert s["step_id"] == "p01_power"
    assert s["instruction"].startswith("Press the power button")
    assert s["last_completed_step_id"] is None
    assert s["wrong_count"] == 0 and not s["hint_ready"]


def test_wrong_clicks_then_hint_is_logged_not_state_changing(client):
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "B"})
    sid = r.json()["session_id"]
    # two wrong clicks on the same step -> hint offered
    for seq in (1, 2):
        out = client.post(f"/api/session/{sid}/action",
                          json={"component_id": "m2_shield", "action_seq": seq})
        assert out.json()["outcome"] == "rejected"
    s = client.get(f"/api/session/{sid}/state").json()
    assert s["wrong_count"] == 2 and s["hint_ready"]
    assert s["step_index"] == 0, "wrong clicks never advance or undo"

    d = client.post(f"/api/session/{sid}/hint").json()
    assert d["hint"]["step_id"] == "p01_power"
    assert d["hint"]["target_component"] == "power_button"  # B sees the target
    s2 = client.get(f"/api/session/{sid}/state").json()
    assert s2["step_index"] == 0, "hint never changes state"

    # condition A: hint re-presents the instruction but names no target
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"})
    sid_a = r.json()["session_id"]
    for seq in (1, 2):
        client.post(f"/api/session/{sid_a}/action",
                    json={"component_id": "m2_shield", "action_seq": seq})
    d = client.post(f"/api/session/{sid_a}/hint").json()
    assert d["hint"]["target_component"] == ""
    assert d["hint"]["instruction"]

    # hint use is part of the data
    logs = sorted((ROOT / "data" / "raw-local" / sid_a).glob("*.csv"))
    with logs[0].open() as f:
        types = {row["event_type"] for row in csv.DictReader(f)}
    assert "HINT_SHOWN" in types

    # a correct click resets the wrong-click counter for the new step
    client.post(f"/api/session/{sid_a}/action",
                json={"component_id": "power_button", "action_seq": 3})
    s3 = client.get(f"/api/session/{sid_a}/state").json()
    assert s3["wrong_count"] == 0 and not s3["hint_ready"]
    assert s3["last_completed_step_id"] == "p01_power"


def test_fastener_action_endpoint_roundtrip(client):
    # screws come out as steps; after the panel reinstall step they may be
    # put back through the fastener_action field, and the state carries the
    # cycle so the frontend can render screw states.
    r = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"})
    sid = r.json()["session_id"]
    s = r.json()["state"]
    assert s["fastener_cycle"]["panel"] == "side_panel"
    assert s["fastener_cycle"]["fasteners"] == [
        "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4"]
    assert s["fastener_cycle"]["out"] == []

    seq = 1
    for comp in ["power_button", "psu_switch", "mains_cable",
                 "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4"]:
        out = client.post(f"/api/session/{sid}/action",
                          json={"component_id": comp, "action_seq": seq})
        assert out.json()["outcome"] == "accepted"
        seq += 1
    out = client.post(f"/api/session/{sid}/action",
                      json={"component_id": "side_panel", "action_seq": seq})
    assert out.json()["outcome"] == "accepted"
    seq += 1
    s = client.get(f"/api/session/{sid}/state").json()
    assert s["fastener_cycle"]["out"] == [
        "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4"]
    # panel is off: an early install attempt is rejected and logged
    out = client.post(f"/api/session/{sid}/action", json={
        "component_id": "side_screw_1", "action_seq": seq,
        "fastener_action": "install"})
    assert out.json()["outcome"] == "rejected"
    seq += 1
    # finish the procedure (RAM steps after the panel: the four thumbscrews
    # go back in as their own install steps, then power-up)
    for comp in ["dimm_clip_top", "dimm_clip_bottom", "dimm_a2", "dimm_a2",
                 "side_panel",
                 "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4",
                 "mains_cable", "psu_switch", "power_button"]:
        out = client.post(f"/api/session/{sid}/action",
                          json={"component_id": comp, "action_seq": seq})
        assert out.json()["outcome"] == "accepted", (comp, out.json())
        seq += 1
    state = client.get(f"/api/session/{sid}/state").json()
    assert state["completed"]
    # after completion the fastener cycle state is still reported
    assert state["fastener_cycle"]["panel_reinstalled"] is True


def test_summaries_row_written_on_completion(client, tmp_path, monkeypatch):
    # point the summaries file at a scratch dir so the test stays hermetic
    import webapp.server as srv
    out = tmp_path / "participant_summaries.csv"
    monkeypatch.setattr(srv, "SUMMARIES_PATH", out)
    sid = _play(client, "B")
    rows = list(csv.DictReader(out.open()))
    assert len(rows) == 1
    r = rows[0]
    assert r["session_id"] == sid
    assert r["outcome"] == "completed" and r["failure_reason"] == ""
    assert r["condition"] == "B" and r["task_id"] == "task_01"
    assert r["is_practice"] == "True"
    # abort path: exit a fresh session, expect an aborted row with the reason
    r2 = client.post("/api/session", json={
        "participant_code": "TST", "condition": "A"})
    sid2 = r2.json()["session_id"]
    client.post(f"/api/session/{sid2}/abort")
    rows = list(csv.DictReader(out.open()))
    assert len(rows) == 2
    assert rows[1]["outcome"] == "aborted"
    assert rows[1]["failure_reason"] == "participant_request"


# ---------------------------------------------------------------------------
# Study-compliance features: pause freeze, log schema, auto condition,
# summary export, client events, post-end safety
# ---------------------------------------------------------------------------
import sys
import time
from pathlib import Path

import pytest

pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import webapp.server as server  # noqa: E402
from project11.event_logger import FIELDS  # noqa: E402


def _start(client, condition="A", **kw):
    body = {"participant_code": "TST", "condition": condition,
            "procedure_id": "pc_ram", "is_practice": True, **kw}
    r = client.post("/api/session", json=body)
    assert r.status_code == 201, r.text
    return r.json()["session_id"], r.json()["state"]


def test_log_has_every_required_field():
    for f in ["schema_version", "app_version", "participant_code", "session_id",
              "task_id", "condition", "step_index", "event_type",
              "component_id", "outcome", "elapsed_ms", "timestamp"]:
        assert f in FIELDS


def test_events_carry_step_index_timestamp_and_schema_2(client):
    sid, _ = _start(client)
    client.post(f"/api/session/{sid}/action",
                json={"component_id": "power_button", "action_seq": 1})
    ev = client.get(f"/api/session/{sid}/summary").json()["events"]
    assert {e["schema_version"] for e in ev} == {2}
    assert all(e["timestamp"].endswith("+00:00") for e in ev)
    accepted = [e for e in ev if e["event_type"] == "ACTION_ACCEPTED"][0]
    assert accepted["step_index"] == 0
    assert [e for e in ev if e["event_type"] == "STEP_PRESENTED"][-1]["step_index"] == 1


def test_pause_freezes_charge_elapsed_and_clicks(client):
    sid, _ = _start(client)
    time.sleep(0.4)
    client.post(f"/api/session/{sid}/pause")
    a = client.get(f"/api/session/{sid}/state").json()
    time.sleep(0.5)
    b = client.get(f"/api/session/{sid}/state").json()
    assert a["paused"] and b["paused"]
    assert a["elapsed_ms"] == b["elapsed_ms"]
    assert a["secondary"]["value"] == b["secondary"]["value"]
    # clicks and discharges are refused while paused
    r = client.post(f"/api/session/{sid}/action",
                    json={"component_id": "power_button", "action_seq": 1}).json()
    assert r["outcome"] == "ignored" and r["state"]["step_index"] == 0
    assert client.post(f"/api/session/{sid}/discharge").json()["outcome"] == "ignored"
    # resume: no penalty, the meter continues from where it stopped
    client.post(f"/api/session/{sid}/resume")
    c = client.get(f"/api/session/{sid}/state").json()
    assert not c["paused"]
    assert c["secondary"]["value"] - b["secondary"]["value"] < 0.05
    assert c["elapsed_ms"] - b["elapsed_ms"] < 400


def test_pause_twice_logs_once(client):
    sid, _ = _start(client)
    client.post(f"/api/session/{sid}/pause")
    client.post(f"/api/session/{sid}/pause")
    client.post(f"/api/session/{sid}/resume")
    client.post(f"/api/session/{sid}/resume")
    types = [e["event_type"] for e in client.get(f"/api/session/{sid}/summary").json()["events"]]
    assert types.count("PAUSE_STARTED") == 1 and types.count("PAUSE_ENDED") == 1


def test_auto_condition_assigns_and_balances(client):
    server._CONDITION_COUNTS.clear()
    got = [_start(client, "auto", is_practice=False)[1]["condition"] for _ in range(6)]
    assert set(got) <= {"A", "B", "C"}
    assert sorted(got.count(c) for c in "ABC") == [2, 2, 2]


def test_condition_a_gets_manual_others_do_not(client):
    _, a = _start(client, "A")
    _, b = _start(client, "B")
    assert len(a["manual"]) == a["total_steps"] and a["target_component"] == ""
    assert b["manual"] is None
    assert a["component_labels"]["side_screw_1"]


def test_wrist_strap_discharge_is_logged(client):
    sid, _ = _start(client)
    client.post(f"/api/session/{sid}/discharge", json={"via": "wrist_strap"})
    ev = client.get(f"/api/session/{sid}/summary").json()["events"]
    d = [e for e in ev if e["event_type"] == "SECONDARY_DISCHARGE"][0]
    assert d["component_id"] == "wrist_strap"
    assert client.post(f"/api/session/{sid}/discharge", json={"via": "x"}).status_code == 422


def test_client_events_are_whitelisted(client):
    sid, _ = _start(client)
    ok = client.post(f"/api/session/{sid}/event",
                     json={"event_type": "TOOL_SELECTED", "component_id": "screwdriver"})
    assert ok.status_code == 200
    bad = client.post(f"/api/session/{sid}/event", json={"event_type": "ACTION_ACCEPTED"})
    assert bad.status_code == 409


def test_summary_after_abort_and_endpoints_stay_safe(client):
    sid, _ = _start(client)
    client.post(f"/api/session/{sid}/action",
                json={"component_id": "gpu_card", "action_seq": 1})   # one mistake
    client.post(f"/api/session/{sid}/abort")
    s = client.get(f"/api/session/{sid}/summary").json()
    assert s["aborted"] and s["mistakes_total"] == 1
    assert s["hazard"]["outcome"] == "not_triggered"
    assert s["steps"][0]["mistakes"] == 1 and len(s["steps"]) == 20
    for path in ("pause", "resume", "review", "discharge", "abort"):
        assert client.post(f"/api/session/{sid}/{path}").status_code == 200
    assert client.post(f"/api/session/{sid}/hint").status_code == 409
