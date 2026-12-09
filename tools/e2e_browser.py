"""Browser e2e: drives the REAL app in headless Chromium (Playwright).

Covers what the API tests cannot see: the welcome splash (briefing audio
toggle + transcript + continue), the setup form, the SVG scene rendering,
and a full played session for every condition x procedure combination.

Run from the repo root with the server already up on 127.0.0.1:8000:
    python tools/e2e_browser.py
"""
from __future__ import annotations

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

from grounding import Grounding

BASE = "http://127.0.0.1:8000"
PROCEDURES = {
    "pc_ram": ["psu_switch",
               "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4",
               "side_panel",
               "dimm_clip_top", "dimm_clip_bottom", "dimm_a2", "dimm_a2",
               "side_panel", "psu_switch"],
    "pc_gpu": ["psu_switch",
               "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4",
               "side_panel",
               "gpu_power", "pcie_latch", "gpu_card", "gpu_card",
               "gpu_power", "side_panel", "psu_switch"],
    "pc_fan": ["psu_switch",
               "side_screw_1", "side_screw_2", "side_screw_3", "side_screw_4",
               "side_panel",
               "fan_header", "fan_screw_1", "fan_screw_2", "fan_screw_3",
               "fan_screw_4", "case_fan", "case_fan",
               "fan_screw_1", "fan_screw_2", "fan_screw_3", "fan_screw_4",
               "fan_header", "side_panel", "psu_switch"],
}
COMBOS = [(c, p) for c in ("A", "B", "C") for p in PROCEDURES]


def _ground_stop(ground):
    """Pause the grounding thread (used around the hazard trigger step)."""
    ground.pause()


# Every procedure arms its scripted hazard after step s06 (the side-panel
# removal), i.e. index 5 in the play lists below.
HAZARD_TRIGGER_INDEX = 5


def _play(page, steps, ground):
    """Click through a whole procedure, resyncing from the server state.

    The hazard is answered by pressing Space (discharge); repeated clicks on
    the same component wait out the 350 ms double-click guard.  The ground
    thread is paused just before the trigger step's action (a discharge
    firing in that instant would resolve the hazard before it is ever
    seen) and resumed right after, whether or not the hazard was caught.

    The hazard is detected from the ACTION RESPONSE, not a state poll: it
    presents synchronously with the trigger step's completion, and under
    SwiftShader the next poll can land after the 6 s response window has
    already expired.
    """
    i = 0
    hazard_seen = False
    while i < len(steps):
        state = page.evaluate("async () => {"
                              "const r = await fetch(location.origin + '/api/session/'"
                              "+ window.__sid + '/state');"
                              "return await r.json(); }")
        if state["completed"]:
            break
        if state["hazard"]:
            hazard_seen = True
            page.keyboard.press("Space")
            ground.resume()
            page.wait_for_timeout(120)
            i = page.evaluate("async () => {"
                              "const r = await fetch(location.origin + '/api/session/'"
                              "+ window.__sid + '/state');"
                              "return (await r.json())['step_index']; }")
            continue
        if i == HAZARD_TRIGGER_INDEX:
            ground.pause()
        comp = steps[i]
        if i > 0 and comp == steps[i - 1]:
            page.wait_for_timeout(400)
        resp = page.evaluate(
            "async (c) => {"
            "const r = await fetch(location.origin + '/api/session/' + window.__sid + '/action',"
            "{method: 'POST', headers: {'Content-Type': 'application/json'},"
            "body: JSON.stringify({component_id: c, action_seq: window.__seq++})});"
            "return await r.json(); }",
            comp,
        )
        i += 1
        st = (resp or {}).get("state") or {}
        if st.get("hazard"):
            hazard_seen = True
            page.keyboard.press("Space")
        if i > HAZARD_TRIGGER_INDEX:
            ground.resume()   # re-arm grounding past the trigger step
    assert hazard_seen, "hazard never presented"
    state = page.evaluate("async () => {"
                          "const r = await fetch(location.origin + '/api/session/'"
                          "+ window.__sid + '/state');"
                          "return await r.json(); }")
    assert state["completed"], "session did not complete"


def _run_combo(browser, condition, proc_id):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.goto(BASE)
    # 1. welcome splash: transcript visible, listen toggle flips, continue
    assert page.get_by_text("Welcome to our HCI project").is_visible()
    page.get_by_role("button", name="▶ Listen to briefing").click()
    page.get_by_role("button", name="⏸ Pause briefing").wait_for(timeout=2000)
    page.get_by_role("button", name="Pause briefing").click()  # stop playback
    page.get_by_role("button", name="Continue to session setup").click()
    # 2. setup: pick condition + procedure, start; capture the session id
    #    from the UI's own POST /api/session response
    page.locator("select").nth(0).select_option(condition)
    page.locator("select").nth(1).select_option(proc_id)
    with page.expect_response(
        lambda r: "/api/session" in r.url and r.request.method == "POST"
    ) as resp_info:
        page.get_by_role("button", name="Start session").click()
    sid = resp_info.value.json()["session_id"]
    page.evaluate("sid => { window.__sid = sid; window.__seq = 100; }", sid)
    # WebGL warmup (3D is the default view) stalls the main thread well
    # past the old 5s wait, and the charge fuse burns meanwhile
    ground = Grounding()
    ground.start(sid)
    try:
        page.get_by_text("Step 1 /").first.wait_for(timeout=20000)
        # 3. play the whole procedure through the real UI
        _play(page, PROCEDURES[proc_id], ground)
        # 4. the done overlay shows
        page.get_by_text("Procedure complete").first.wait_for(timeout=20000)
    finally:
        ground.close()
    page.close()
    print(f"  ok  condition {condition} x {proc_id}")


def main():
    failures = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for condition, proc_id in COMBOS:
            try:
                _run_combo(browser, condition, proc_id)
            except Exception as e:  # noqa: BLE001 - report all, fail at end
                failures.append((condition, proc_id, repr(e)))
                print(f"  FAIL {condition} x {proc_id}: {e!r}")
        browser.close()
    if failures:
        print(f"\n{len(failures)} FAILED")
        sys.exit(1)
    print(f"\nall {len(COMBOS)} condition x procedure combos passed")


if __name__ == "__main__":
    main()
