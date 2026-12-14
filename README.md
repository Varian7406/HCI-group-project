# Project 11 — One Step at a Time

## Repository Link

https://github.com/Varian7406/HCI-group-project

## Description

A local web simulation comparing three guidance conditions for a
simulated maintenance-guidance experiment. The tkinter desktop app has
been removed; the web app is the only interface.

Everything on screen is a SIMULATION: the static hazard is scripted, the
"static charge" meter is a task display, and no real sensing takes place.

## Requirements
- Python 3.10+
- Node 18+ (only for rebuilding the frontend; a prebuilt bundle ships in
  `webapp/static/`, so running the app does not need Node)

## Install and run

### One-click launchers (no terminal knowledge required)

- **Windows**: double-click `run_windows.bat` (or `install.exe`, which does
  the same thing as a single executable). First run creates the virtual
  environment and installs everything; later runs start straight away.
- **Linux**: run `./install.sh` in a terminal once (`chmod +x install.sh`
  first if needed).
- **macOS**: double-click `run.command` (which just calls `install.sh`), or
  run `./install.sh` in a terminal the same way.

All four end in the same place: the server starts and the app opens in your
browser at `http://127.0.0.1:8000`. Close the window or press Ctrl+C to stop.
Each launcher first runs `tools/check_env.py`: if your Python already has
fastapi and uvicorn (and friends), it skips creating a `.venv` entirely and
starts straight away.

### Check your Python without installing anything

    python tools/check_env.py          # runtime deps
    python tools/check_env.py --dev    # + pytest and httpx

Prints one line per requirement (installed / missing / wrong version) and
exits 0 only when this Python can run the app as-is, in which case:

    python tools/check_env.py && python tools/serve.py

### With make

    make setup        # creates .venv and installs requirements-dev.txt
    make run          # starts the server AND opens http://127.0.0.1:8000
    make test         # pytest
    make clean        # removes .venv

`make run` on a fresh clone creates the venv by itself, then starts the app
and opens your browser. Logs land in `data/raw-local/<session_id>/`.

### Without make

    python -m venv .venv
    .venv\Scripts\python -m pip install -r requirements-dev.txt   # Windows
    .venv\Scripts\python tools\serve.py

`tools/serve.py` starts uvicorn and opens the browser; `--port 8080` changes
the port. On any OS you can also run uvicorn directly:
`python -m uvicorn webapp.server:app --port 8000`.

`tools/serve.py` also handles three chores nobody wants to think about:

- **Port collisions**: if port 8000 is already taken (a previous instance of
  the app, an old version still running, something else entirely), it prints
  a note and picks the next free port instead, so a new run never lands on a
  stale session from an old instance.
- **Recently-used ports**: the last port this app served is remembered in
  `data/.last-port` for 12 hours and skipped even when free, so an old
  browser tab pointed at that port cannot wander into a NEW server and
  silently resume against a session that is not its own.
- **`__pycache__` cleanup**: Python scatters `.pyc` cache folders everywhere
  it imports. The server sweeps them when it stops (Ctrl+C) and, if the
  browser tab has been closed for a few minutes (no requests arriving), it
  sweeps then too.
- **Auto-stop**: a few seconds after the last browser tab stops answering,
  the server shuts itself down, so lab machines do not fill up with orphaned
  uvicorn processes. Start it again any time, or pass `--keep-alive` to
  disable this (the cache sweep still runs after a longer quiet period).

### Packaged desktop apps (no Python install at all)

    python packaging/build.py        # or: make package

Builds a self-contained executable with PyInstaller: `dist/P11.exe` on
Windows, `dist/P11.app` plus `dist/P11.dmg` on macOS, a single binary on
Linux. The packaged app carries its own Python, so lab machines need
nothing installed. Pushing a tag like `v6.0` also triggers the GitHub
Actions workflow in `.github/workflows/build-apps.yml`, which builds all
three and uploads them as release artifacts.

### Guest mode

The participant code on the setup screen is optional: leave it empty and the
session runs as `GUEST` / practice (the setup screen says so). The participant
field is open (any number) but only accepts the shape `PXX`: the letter P and
two digits (`P01` ... `P99`; a lone digit is padded, `7` becomes `P07`). The
researcher screen keeps a free-text code; the server accepts 2-32 characters
and rejects anything shorter with a clear message. If the browser is refreshed and
the previous session can no longer be reached, the setup screen explains
that instead of failing silently.

## Frontend
The UI is React 18 + Tailwind, built with Vite. The compiled bundle lives in
`webapp/static/` and FastAPI serves it directly; you only need the toolchain
below when you change `webapp/frontend/src/`:

    cd webapp/frontend
    npm install
    npm run build     # writes the bundle to webapp/static/
    npm run test      # vitest unit tests

The server is authoritative for all experiment state; the frontend only
renders snapshots, forwards clicks and the Space key, and mirrors the
charge meter. Never decide correctness in the frontend.

## Test
    python -m pytest -q

## Analyse
    python -m analysis.analyse --input data/example --output results/example

## Tools
    python tools/simulated_participant.py    # bot-run demo attempts -> data/demo
    python tools/generate_example_data.py    # 6 fake participants -> data/example

## How a session works
The researcher picks ONE condition per session — A (pictured manual),
B (step overlay) or C (overlay + explanation) — plus the procedure and the
participant code. Counterbalancing happens ACROSS sessions, researcher-side;
the log column `condition_order` is vestigial (always 1, kept so older
analysis code keeps working).

Two setup modes: the default **participant** screen (`PXX` code or guest,
condition, procedure) and a **researcher** screen (link at the bottom of the
welcome page) with a free-text code and the Practice toggle. Both let you pick
the condition; the participant screen also offers "Assign automatically
(balanced)" (least-used so far, random tie-break, practice runs not counted).
The welcome and setup screens sit on a soft red-based gradient (deliberately
desaturated so it reads as calm, not as an error page; the high-contrast
mode swaps it for plain black).

**Order options** (both setup screens, logged as a `SESSION_OPTIONS` event and
in the summary JSON / readable CSV as `screws_in_order`, `unordered_steps`):

- *Remove screws in order* (any condition, any procedure). Off by default: the
  screws of a group (the four panel screws, the four fan screws going out, the
  four going back in) can be done in any order. On: they must follow the listed
  order and a wrong one counts as a wrong click.
- *Allow steps in any order* (condition A only). Steps that do not physically
  depend on each other may be done in either order: PSU switch off / mains lead
  out, the two DIMM clips, GPU power lead / rear bracket screw, and the closing
  pair (mains lead in / PSU switch on). The pictured manual ticks finished steps
  and highlights every step that may be done next. Everything else stays in
  scripted order. The groups are declared per procedure in
  `assets/procedures/*.json` (`order_groups`).

Log files are named `{participant_code}_{condition}_{YYYYMMDD-HHMMSS}.csv`
(for example `P07_B_20261213-141233.csv`), with a `summary.json` written next
to each one when the session ends. `data/participant_summaries.csv` is the
cross-session ledger: one row per finished session, appended automatically.

Log schema is **version 2**: version 1 plus `step_index` and `timestamp`
(UTC, ISO 8601) appended as the last two columns. Every event also carries
schema_version, app_version, participant_code, session_id, task_id,
condition, event_type, component_id, outcome and elapsed_ms. Interface
events the browser alone can see are logged too: TOOL_SELECTED,
TOOL_REQUIRED (screw clicked without the screwdriver), VIEW_CHANGED.

When a session ends the screen shows a summary, "Export Readable CSV" (one
tidy row per step, session totals repeated), "Export Full JSON" (summary +
every event row) and the required usability-survey link. The same data is at
`GET /api/session/{id}/summary`.

Three procedures ship, all starting from a realistic state (PC powered ON,
case CLOSED): `pc_ram` (16 steps), `pc_gpu` (19) and `pc_fan` (24). Every
panel thumbscrew and fan screw is its own step, as it is in real life. In
`pc_gpu` the card's slot bracket is held to the rear of the case by a screw:
step `s07b` removes it before the retaining latch is released, and it goes back
in with the new card (the install step says so; there is no separate re-fasten
step).

The secondary task is a STATIC-CHARGE meter: charge builds up over 15
seconds and Space discharges it (grounding yourself). A discharge that
clears a FULL charge counts as a correction; early ones are logged but
earn nothing. Every discharge is logged as SECONDARY_DISCHARGE.

The meter never stops the task. A charge left full past the grace window is a
non-fatal **ESD incident**: the buzz plays, the meter restarts, the incident is
logged (`ESD_INCIDENT`, counted as `esd_incidents` in the summary) and the
participant carries on. (Earlier builds aborted the session here; user testing
of v4 disliked that.)

The scripted hazard fires right after the side panel comes off and is
answered the same way: press Space to discharge within the response
window. Clicks during the hazard are ordinary actions, scored as such.

Error policy: no undo anywhere. A wrong click never changes machine state;
the guidance points back at the current step, and after two wrong clicks on
the same step a "Show me" hint re-presents it (logged as HINT_SHOWN).
Conditions B/C flash the target overlay on the hint; A re-shows the text
only, as with every other presentation difference.

Refreshing the page re-attaches to the live session instead of starting a
new one. The tab auto-pauses while hidden.

Pause: press **P** or **Esc**, or the Pause button. Elapsed time, the charge
meter, its grace window and the hazard window all stop (the server pushes every timer
forward by the paused time on resume, so nothing is penalised), clicks are
refused, and the 3D render loop and camera controls freeze.

Toolbox: the wrist strap discharges static (same as Space); the screwdriver
must be equipped before any screw can be clicked (a wrong-tool click plays a
buzz). Putting the side panel back re-fits its screws automatically. Review
shows the previous step in a callout; Restart begins a fresh session with the
same settings. Accessibility has a Dark mode (separate from High contrast);
spoken guidance exists only in condition C. Condition A gets no target
highlighting in 3D or in the 2D schematic; its guidance is the pictured
manual (every step, with a locator diagram, current step emphasised).

3D view: drag to orbit, wheel/pinch or the +/- buttons to zoom. The **PC on its
back** button (top-left of the 3D pane) lays the case flat, open side up, on the
desk for a clearer look into it; it is remembered between sessions and logged as
a `VIEW_CHANGED` event. Tools work in 3D exactly as in 2D (a 3D-only bug that
refused every screw click was fixed).

## Project structure
    install.exe              Windows: double-click to install and run
    run_windows.bat          Windows: same, as a plain script
    install.sh               Linux: ./install.sh
    run.command              macOS: double-click (calls install.sh)
    Makefile                 one-command setup/run/test (creates .venv itself)
    packaging/build.py       PyInstaller build -> dist/P11.exe / .app / .dmg
    .github/workflows/       CI: tests on every push, app builds on v* tags
    requirements.txt         runtime deps (FastAPI, uvicorn)
    requirements-dev.txt     runtime + test deps (pytest, httpx2)
    tools/serve.py           starts the server, opens the browser, picks a
                             free port if 8000 is taken, remembers the last
                             port for 12h, auto-stops when the tab closes,
                             sweeps __pycache__ on exit and after quiet time
    tools/check_env.py       reports whether this Python already has every
                             requirement (installs nothing)
    tools/e2e_browser.py     end-to-end browser checks (--3d adds the 3D
                             checks; --port targets a non-default server)
    tools/simulated_participant.py   bot that plays sessions for demo data
    tools/generate_example_data.py   builds the example dataset for analysis
    project11/
      controller.py          the engine: session state, clicks, scoring
      models.py              step/procedure dataclasses + the JSON loader
      static.py              the hazard and the static-charge meter
      scheduler.py           condition allocation across sessions
      event_logger.py        CSV event logging
      export.py              summary building (JSON + readable CSV)
    webapp/server.py         FastAPI app: sessions, actions, state snapshots
    webapp/frontend/         React source (only needed when changing the UI)
    webapp/static/           compiled bundle served by FastAPI (prebuilt)
    webapp/tests/test_api.py API smoke + study-feature tests
    assets/procedures/       step scripts for pc_ram, pc_gpu, pc_fan (JSON)
    analysis/                log validation and per-session/per-condition stats
    tests/                   engine unit tests
    docs/                    architecture, requirements register, traceability
    data/raw-local/          session logs (one folder per session; see its
                             README.txt)

## Known Quirks & Limitations
- **PSU Mains Cable**: In both upright and lying workbench poses, the simulated rear AC power cable remains permanently modeled/rendered in its plugged position across certain transitions. The interactive disconnect state is tracked by the procedure logic, but visual geometry remains stubborn. This is a known simulation limitation documented for the report.

## Changelog
A complete audit of changes from v4.5 through the current release is documented in [`CHANGELOG.md`](CHANGELOG.md), covering the Three.js 3D migration, expanded procedure scripts (RAM, GPU, Fan), accessibility features, auto-stop server daemon, and 182 passing automated tests (102 pytest + 80 vitest).

## Docs
See `docs/architecture.md` (how the code fits together),
`docs/requirements.md` (requirements register) and `docs/traceability.md`
(requirement -> code -> test map).
