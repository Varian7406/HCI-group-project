# Changelog — v4.5 → this build

Everything below is measured against what is actually on `main` right now
(last commit there: "fixed readme change", 2026-12-11). The diff is 86
files, roughly 5,100 changed lines. Nothing in this file is from memory:
every entry was checked against the working tree or verified by running
the code.

Current state of this build: **102/102 pytest passing, 80/80 vitest
passing, frontend rebuilt and served, server smoke-tested.**

---

## Version map (so nobody has to archaeology this again)

| Name | What it was |
|---|---|
| v1 | tkinter draft (removed from the app long ago) |
| v2 | lovable-based PC rebuild |
| v3 | experiment-core rework |
| v4 | React migration |
| v4.5 | Makefile + guest mode — **what is on `main` now** |
| v5 / v6 | earlier merge attempts by Thaura (retired, both dropped) |
| round 3 | the rework of Georgi's fork — the base of this tree ("onestep") |
| round 4 | Claude's parallel cleanup (packaging, CI, port memory, auto-stop) |
| **this build** | round 3 + the best of round 4, merged, fixed, tested |

---

## What changed vs `main` (v4.5)

### 1. The PC scene went from SVG to real 3D
- New `webapp/frontend/src/three/` module: the entire PC is modelled in
  three.js (0.169) — case, side panel with four clickable thumbscrews,
  motherboard, 2 RAM sticks, GPU with its 8-pin power plug, case fan,
  PSU with a mains lead running to a power strip, desk, and the
  anti-static wrist strap clip.
- `ThreeScene.jsx` replaces the SVG `PcScene.jsx` as the live scene;
  OrbitControls (drag to rotate, scroll to zoom), RoomEnvironment
  lighting, GTAO + bloom post-processing.
- Every removal has an animation; parts leave with their cables instead
  of floating where the part used to be.
- A hidden `?e2e=1` hook exposes `window.__p11` (components, camera,
  controls, ray casting) so the browser E2E checks can drive the 3D
  scene headlessly.

### 2. Procedures grew and got honest
- `pc_ram` 12 → **16 steps**, `pc_gpu` 13 → **19**, `pc_fan` 20 → **24**.
- Every procedure now powers the PC DOWN first and works on it powered
  off, matching how you'd actually do this.
- The scripted static hazard fires after step s06 in every procedure.
- New `order_groups` in the procedure JSON: steps that don't depend on
  each other can be done in either order when the researcher allows it.
- Screws-in-order and unordered-steps options on the setup screen
  (unordered steps only for condition A), with a new
  `tests/test_order_options.py` covering the rules.

### 3. Session setup: two modes, guest mode, proper codes
- Manual mode selection is back: a participant screen (streamlined) and
  a researcher screen (full control + practice toggle), reached from the
  welcome page.
- Participant code is an open field that only ever accepts the shape
  `PXX` (live mask while typing, `7` becomes `P07`); leaving it empty
  runs the session as GUEST / practice.
- Condition and procedure are the participant's own choice, or
  "Assign automatically" hands it to the server's balanced allocator.
- `WelcomeSplash.jsx` (the welcome page), `PostSessionModal.jsx` (the
  end-of-session screen) are new components.

### 4. Accessibility and feedback
- `AccessibilityMenu.jsx` + `useA11y.js`: font size, motion reduction,
  high contrast, persisted per browser.
- `CaptionBar.jsx`: every audio cue has a text caption.
- `useFocusTrap.js` for the modals; ARIA switch roles on every toggle;
  keyboard play (Space) unchanged.
- `LocatorDiagram.jsx`: a small always-visible diagram of where the
  current part lives in the case.
- `lib/audio.js`: beeps and spoken-style cues, with condition C getting
  the explanation audio.

### 5. Data, logging, export
- `project11/export.py` (new): per-session `summary.json` plus a
  readable CSV; `lib/exportSession.js` lets the UI trigger a download.
- New log naming: session folders are named so a human can tell who and
  what without opening them.
- `data/raw-local/` keeps one folder per session with its own
  README.txt; example data moved to `data/example`.
- `event_logger.py` and `scheduler.py` updated for the new flow;
  `controller.py` reworked (392 changed lines vs main).

### 6. Engine cleanup
- `hazard.py` + `procedure_loader.py` are gone as separate files:
  hazard logic lives in `project11/static.py` (with the static-charge
  meter), procedure loading lives in `project11/models.py`. Fewer
  files, fewer places to look.
- The secondary task is its own file: `project11/secondary_task.py`.
- `tests/test_api_smoke.py` became `webapp/tests/test_api.py` with
  study-feature tests, not just smoke.

### 7. Server
- `webapp/server.py`: 228 changed lines — session lifecycle, the
  balanced condition allocator, order options, guest handling, and a
  clear message when a refreshed browser can no longer reach its
  session instead of failing silently.

### 8. Serving and ops (`tools/serve.py`, rewritten)
- **Port collisions**: if 8000 is taken it says so and takes the next
  free port.
- **Port memory**: the last port served is remembered in
  `data/.last-port` for 12 hours and skipped even when free, so an old
  browser tab cannot wander into a NEW server and silently resume
  against a session that is not its own.
- **Auto-stop**: 6 seconds after the last browser tab stops answering,
  the server shuts itself down (lab machines were collecting orphaned
  uvicorn processes). `--keep-alive` disables it.
- **`__pycache__` sweep**: on Ctrl+C, and in keep-alive mode after the
  browser has been quiet for 5 minutes. Skipped inside the packaged app.
- Verified this session against a genuinely listening socket: a taken
  port is detected and skipped (an earlier "it returned the same port"
  reading was a test-timing artefact, not a bug — the probe ran before
  uvicorn had opened the socket).

### 9. Launchers and environment check
- `run_windows.bat` (Windows), `install.sh` (Linux), `run.command` (new,
  macOS double-click), `install.exe` (Windows single executable).
- All of them first run the new `tools/check_env.py`: if your Python
  already has fastapi/uvicorn and friends, no `.venv` is created and the
  app starts straight away. It reads the environment, installs nothing,
  and exits 0 only when this Python can run the app as-is.

### 10. Packaging and CI (from round 4)
- `packaging/build.py` + `packaging/p11.spec`: PyInstaller build
  producing `dist/P11.exe` (Windows), `dist/P11.app` + `dist/P11.dmg`
  (macOS), a single binary on Linux. `make package` does the frontend
  build + the packaging in one command.
- `.github/workflows/tests.yml`: pytest on every push and PR.
- `.github/workflows/build-apps.yml`: builds all three OSes on `v*`
  tags and uploads them as artifacts.

### 11. Look and feel
- The onboarding red is darker in light mode and a deep maroon in dark
  mode (the old red washed out).
- Dark-mode fix: the welcome/setup cards use arbitrary Tailwind classes
  (`bg-[#fffaf7]/95`) that the generic dark overrides never matched, so
  the card stayed light while its text went light — unreadable. Both
  cards now carry a `panel-card` class with explicit dark overrides.
- Cynical-but-honest comments throughout (check_env.py's docstring is
  the flagship).

### 12. Docs and tests
- README rewritten: launchers first, check_env, port collision + memory,
  auto-stop, packaging, the new project-structure tree.
- `docs/architecture.md`, `requirements.md`, `traceability.md` updated
  to the new file layout.
- Test totals: **102 pytest + 80 vitest = 182, all passing.**

---

## Bugs found → bugs fixed (v4.5 → now)

1. **PSU mains lead clipped through the wall plug.** The cable's final
   bend cut sideways through the plug's rim in the rear view. Fixed by
   re-routing the approach to arc over the plug and drop straight down
   its axis, and making the plug cylinder taller. Verified from three
   camera angles with headless screenshots before and after.
2. **Same clip in the lying pose.** The lay-down view had its own copy
   of the old cable path and still clipped. The same fix was synced
   into the lying lead.
3. **Dark mode made the welcome/setup cards unreadable** (light card,
   light text). Cause and fix under §11 above.
4. **Stale-tab reconnect.** An old browser tab aimed at the app's port
   could reconnect to a brand-new server and resume against a session
   that was not its own. Fixed with the 12-hour port memory (§8).
5. **Orphaned servers on lab machines.** Closing the tab used to leave
   uvicorn running forever. Fixed with auto-stop (§8).
6. **Port collisions on shared machines.** Two runs fought over 8000.
   Fixed with the auto-switch (§8).
7. **`__pycache__` litter** in every folder Python touched. Swept on
   exit and after idle (§8).
8. **The dirty zip.** The first "clean" handoff zip shipped `.git`,
   `pytest_cache`, `CACHEDIR.TAG` and 40+ hash-named session folders
   from my own test runs. Fixed by staging a pruned copy (rsync
   exclusions) before zipping. Lesson applied to this final zip too.
9. **The floating PC (the lay-down saga).** See the next section.
10. **A false alarm worth recording:** `choose_port` appeared to return
    a taken port during testing. Re-tested against a real listening
    socket: the logic is correct; the probe had simply run 4 seconds
    after launch, before uvicorn opened the socket. No code change —
    recorded here so nobody chases it again.

Found in the final hands-on test (13 Dec), all fixed:

11. **The panel screws were never screwed back in.** The four
    thumbscrews came out as steps (s01–s04) but the procedure only
    ever reinstalled the panel itself. Fixed in all three procedures:
    four install steps (s11a–d / s12a–d / s19a–d) now follow the
    panel-install step, in their own `screws` order group.
12. **The controller deadlocked on those new steps.** The panel
    install step auto-refitted every fastener still out
    (`auto_with_panel`), so the new install steps found the cycle
    empty and could never complete — every session would have hung
    at the panel. Fixed: auto-refit is skipped when the procedure
    declares its own fastener install steps; a fastener install now
    completes its step like a removal always did; `_advance` skips
    install steps whose fastener is already back in (any-order
    mode); the strict-order rule covers installs too. Loader step
    cap raised 24 → 30 (pc_fan is now 28 steps).
13. **The auto-stop killed the server under alt-tab.** `GRACE_S` was
    6 seconds: a background tab throttles its polling the moment the
    participant alt-tabs, so reading something else for a few
    seconds shut the server down mid-session (seen twice in one
    testing afternoon). Now 120 seconds — two minutes of total
    silence only happens when the tab is genuinely gone.
14. **The screwdriver clipped the lying case.** The case laid on its
    side reaches z 2.4 and the handle is 0.17 in radius; the driver
    sat at z 2.55. Moved to z 3.15 (shadow follows).
15. **The mains cable still clipped when removed.** The slide-out
    tween moved 0.62 units along a steep lead — not far enough to
    clear the plug body. Now 1.0 unit along a flatter lead
    (−0.15 y), which clears it completely.

---

## The lay-down option: how it failed, and how it works now

The experiment wanted a second camera pose: the PC lying on its side,
the way you'd actually work on a bench. The first implementation
rotated the model 90 degrees and then tried to re-seat it on the desk
using the case's bounding box measured **before** the rotation — so the
math used the upright height as the lying height. The PC floated in the
air (or sank into the desk, depending on which axis the box was read
from), and several rounds of hand-tuned offsets made it worse, because
each offset was correct for exactly one camera angle and wrong for the
other five.

The fix was to stop hand-tuning and measure at the right time:

1. rotate `modelRoot` −90° about x,
2. **then** compute a fresh `THREE.Box3().setFromObject(pcCase)`,
3. set `modelRoot.position.y = PC_BASE_Y - box.min.y`, so whatever the
   rotated shape's lowest point is, it lands exactly on the desk line
   (`PC_BASE_Y = -2.55`).

Because the box is measured after the rotation, the same three lines
work for any pose, any model change, any future rotation. The mains
lead also gets rebuilt once for the lying pose, since the upright
cable's geometry no longer touches the power strip after the rotation
(and that lying lead carries the same anti-clipping fix as the upright
one).

---

## Honest leftovers

- The JS bundle is ~1 MB minified (three.js is heavy); Vite warns about
  it. Harmless on localhost, worth code-splitting only if this ever
  leaves the lab.
- The packaged-app builds (`packaging/build.py`, the CI tag builds)
  have not been run end-to-end on real Windows/macOS hardware here —
  the Linux path and the spec file are in place, but treat the first
  tagged build as the real test.
- `data/.last-port` is a new file in `data/`; it is gitignored with the
  rest of `data/`.

---

## Suggested commit message

    v5.0: 3D scene, expanded procedures, ops overhaul, packaging — round 3 + round 4 merged

    Experiment core:
    - 3D three.js PC scene (case, RAM, GPU, fan, PSU, power strip) with
      OrbitControls, removal animations and a lay-down camera pose
    - procedures expanded: pc_ram 16, pc_gpu 19, pc_fan 24 steps; every
      procedure powers down first; hazard after s06; order_groups
    - participant/researcher modes, guest mode, PXX code masking,
      screws-in-order and unordered-steps options
    - accessibility menu, captions, locator diagram, audio cues
    - per-session summary.json + readable CSV export, new log naming

    Engine:
    - hazard + loader consolidated into static.py / models.py
    - secondary task split out; controller, scheduler, server reworked

    Ops:
    - serve.py: port auto-switch, 12h port memory (stale-tab guard),
      auto-stop on tab close, __pycache__ sweep
    - check_env.py + launchers for Windows/Linux/macOS (run.command new)
    - PyInstaller packaging (packaging/) + CI: tests.yml, build-apps.yml
    - Makefile: package target

    Fixes:
    - PSU mains lead clipping through the wall plug (upright + lying)
    - dark-mode cards unreadable (arbitrary-class overrides added)
    - lay-down pose re-seats from a post-rotation bounding box (the old
      pre-rotation math floated the PC above the desk)

    Tests: 102 pytest + 80 vitest, all passing.
