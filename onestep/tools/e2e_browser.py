"""Browser e2e: drives the REAL app in headless Chromium (Playwright).
Browser e2e: drives the REAL app in headless Chromium (Playwright).

Covers what the API tests cannot see: the welcome splash (briefing + continue), the setup form, the SVG scene rendering,
and a full played session for every condition x procedure combination.

Run from the repo root with the server already up on 127.0.0.1:8000:
    python tools/e2e_browser.py
"""
from __future__ import annotations

import json
import argparse
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright


BASE = "http://127.0.0.1:8000"
ROOT = Path(__file__).resolve().parent.parent
PROC_IDS = ("pc_ram", "pc_gpu", "pc_fan")


def _load(proc_id):
    return json.loads((ROOT / "assets" / "procedures" / f"{proc_id}.json").read_text())


# The click order is read from the shipped procedure files, so this script can
# never drift from them again (it used to hard-code the list and missed steps).
PROCEDURES = {pid: [s["component_id"] for s in _load(pid)["steps"]] for pid in PROC_IDS}
# The hazard presents right after the step named in the procedure itself.
HAZARD_TRIGGER = {
    pid: [s["id"] for s in _load(pid)["steps"]].index(_load(pid)["hazard"]["trigger_after_step"])
    for pid in PROC_IDS
}
COMBOS = [(c, p) for c in ("A", "B", "C") for p in PROCEDURES]


def _ground_stop(ground):
    """Pause the grounding thread (used around the hazard trigger step)."""
    ground.pause()


def _play(page, steps, ground, trigger_index):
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
        if i == trigger_index:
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
        if i > trigger_index:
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
    # 1. welcome splash: the speech switch is offered before a session starts
    #    (it governs the briefing), then continue to the setup form
    page.get_by_role("button", name="Listen to briefing").wait_for(timeout=5000)
    page.get_by_role("button", name="Enter Researcher Setup").click()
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
        _play(page, PROCEDURES[proc_id], ground, HAZARD_TRIGGER[proc_id])
        # 4. the done overlay shows
        page.get_by_text("Procedure complete").first.wait_for(timeout=20000)
    finally:
        ground.close()
    page.close()
    print(f"  ok  condition {condition} x {proc_id}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--3d", dest="mode_3d", action="store_true",
                    help="run the 3D scene checks instead of full sessions")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()
    global BASE
    BASE = f"http://127.0.0.1:{args.port}"
    if args.mode_3d:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                run_3d(browser)
            finally:
                browser.close()
        return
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


# ---------------------------------------------------------------------------
# Test infrastructure: the grounding thread
# ---------------------------------------------------------------------------

from __future__ import annotations



class Grounding:
    """A background thread discharging the participant every 1.5 s."""

    def __init__(self, host="127.0.0.1", port=8000, period_s=1.5):
        self._host, self._port, self._period = host, port, period_s
        self._sid = ""
        self._run = threading.Event()
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, daemon=True)

    def start(self, sid: str) -> None:
        self._sid = sid
        self._run.set()
        if not self._thread.is_alive():
            self._thread.start()

    def pause(self) -> None:
        self._run.clear()

    def resume(self) -> None:
        self._run.set()

    def close(self) -> None:
        self._stop.set()

    def _loop(self) -> None:
        while not self._stop.is_set():
            if self._run.is_set() and self._sid:
                try:
                    conn = http.client.HTTPConnection(
                        self._host, self._port, timeout=5)
                    conn.request("POST",
                                 f"/api/session/{self._sid}/discharge")
                    conn.getresponse().read()
                    conn.close()
                except OSError:
                    pass  # server down or session gone; retry next period
            self._stop.wait(self._period)


# ---------------------------------------------------------------------------
# 3D scene checks (--3d)
# ---------------------------------------------------------------------------

from __future__ import annotations

import time

from playwright.sync_api import sync_playwright




def _state(page):
    return page.evaluate(
        "async () => await (await fetch('/api/session/'"
        "+ window.__sid + '/state')).json()"
    )


def _wait_step(page, text, timeout_s=20):
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if page.get_by_text(text).first.is_visible():
            return
        page.wait_for_timeout(200)
    raise AssertionError(f"timed out waiting for '{text}' "
                         f"(state: {_state(page).get('failure_reason')})")


def _click_component(page, comp_id):
    """Click the canvas exactly where a component is drawn."""
    pos = page.evaluate("(id) => window.__p11.project(id)", comp_id)
    assert pos, f"3D scene did not expose '{comp_id}'"
    assert pos["visible"], f"'{comp_id}' is hidden (already removed?)"
    box = page.locator("canvas").bounding_box()
    page.mouse.click(
        box["x"] + pos["x"] * box["width"],
        box["y"] + pos["y"] * box["height"],
    )


def run_3d(browser):
    page = browser.new_page(viewport={"width": 1280, "height": 800})
    page.goto(BASE + "/?e2e=1")

    # splash -> setup -> session (3D is the default view)
    page.get_by_text("Welcome to our HCI project").wait_for(timeout=5000)
    page.get_by_role("button", name="Continue to session setup").click()
    page.locator("select").nth(0).select_option("B")
    page.locator("select").nth(1).select_option("pc_ram")
    with page.expect_response(
        lambda r: "/api/session" in r.url and r.request.method == "POST"
    ) as resp_info:
        page.get_by_role("button", name="Start session").click()
    page.evaluate(
        "sid => { window.__sid = sid; }",
        resp_info.value.json()["session_id"],
    )
    # keep the charge down from the very start: the WebGL warmup below
    # stalls the main thread far longer than the charge fuse allows
    ground = Grounding()
    ground.start(resp_info.value.json()["session_id"])
    try:
        # the WebGL canvas mounts and the e2e hook is live
        page.wait_for_selector("canvas", timeout=20000)
        page.wait_for_function(
            "() => window.__p11 && window.__p11.project", timeout=20000
        )

        # condition B highlights the current step's target in the 3D scene
        assert page.evaluate(
            "() => window.__p11.highlight.visible"
        ), "highlight box is not shown for condition B"

        # click the PSU switch IN the canvas: step 1 -> step 2
        _click_component(page, "psu_switch")
        _wait_step(page, "Step 2 /")

        # a small fastener is pickable too: first side screw -> step 3
        _click_component(page, "side_screw_1")
        _wait_step(page, "Step 3 /")

        # a click on empty space must NOT advance anything
        box = page.locator("canvas").bounding_box()
        page.mouse.click(box["x"] + box["width"] * 0.5,
                         box["y"] + box["height"] * 0.05)
        page.wait_for_timeout(400)
        assert _state(page)["step_index"] == 2, (
            "a background click advanced the step"
        )

        # SVG fallback toggle round-trips
        page.get_by_role("button", name="SVG view").click()
        page.wait_for_selector("#pc", timeout=5000)
        page.get_by_role("button", name="3D view").click()
        page.wait_for_selector("canvas", timeout=20000)
        page.wait_for_function(
            "() => window.__p11 && window.__p11.project", timeout=20000
        )
    finally:
        ground.close()

    print("  ok  3D scene: mount, highlight, pick-click advances, "
          "empty-space click ignored, SVG toggle round-trips")
