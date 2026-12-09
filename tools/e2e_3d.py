"""Browser e2e for the 3D scene (ported from GeorgiEdit).

Drives the real app in headless Chromium with ?e2e=1: verifies the 3D view
mounts, that clicking a component IN the canvas (raycast picking) advances
the step, that the condition-B highlight box is live, and that the SVG
fallback toggle round-trips.

The static-charge secondary task (15s build-up, then a 6s grace window
before an overheat abort) keeps running the whole time, and SwiftShader's
software rendering stalls the main thread for 20+ seconds at a time, so
the test grounds the participant with real HTTP discharges from the test
process itself (tools/grounding.py) - page-side timers and keyboard
events cannot fire during the stall.

Run with the server up on 127.0.0.1:8000:
    python tools/e2e_3d.py
"""
from __future__ import annotations

import time

from playwright.sync_api import sync_playwright

from grounding import Grounding

BASE = "http://127.0.0.1:8000"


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


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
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

        browser.close()
        print("  ok  3D scene: mount, highlight, pick-click advances, "
              "empty-space click ignored, SVG toggle round-trips")


if __name__ == "__main__":
    main()
