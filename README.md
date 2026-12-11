# Project 11 — One Step at a Time

A local web simulation comparing three guidance conditions for a
simulated maintenance-guidance experiment. The tkinter desktop app has
been removed; the web app is the only interface.

Everything on screen is a SIMULATION: the static hazard is scripted, the
"static charge" meter is a task display, and no real sensing takes place.

## Requirements
- Python 3.10+
- Node 18+ (only for rebuilding the frontend; a prebuilt bundle ships in
  `webapp/static/`, so running the app does not need Node)

## Install and run (make)

    make setup        # creates .venv and installs requirements-dev.txt
    make run          # starts the server AND opens http://127.0.0.1:8000
    make test         # pytest
    make clean        # removes .venv

`make run` on a fresh clone creates the venv by itself, then starts the app
and opens your browser. Logs land in `data/raw-local/<session_id>/`.

### Without make (e.g. Windows)
- Check if you have Python Install Manager from Microsoft Store; install it if you don't have it
- Download the repository as ZIP or clone the repository
- If installed as ZIP: extract the ZIP
- Run `install.exe` that comes with the folder
- NOTE: Windows will prevent the executable from running as it is unsigned, so you will have to manually allow it to run

`tools/serve.py` starts uvicorn and opens the browser; `--port 8080` changes
the port. On any OS you can also run uvicorn directly:
`python -m uvicorn webapp.server:app --port 8000`.

### Guest mode

The participant code on the setup screen is optional: leave it empty and the
session runs as `GUEST` (the setup screen says so). A code of one character
or fewer is rejected with a clear message. If the browser is refreshed and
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
the log column `condition_order` is vestigial (always 1, kept so the
schema_version-1 CSV format is unchanged).

Three procedures ship, all starting from a realistic state (PC powered ON,
case CLOSED): `pc_ram` (12 steps), `pc_gpu` (13) and `pc_fan` (20). Every
panel thumbscrew and fan screw is its own step, as it is in real life.

The secondary task is a STATIC-CHARGE meter: charge builds up over 15
seconds and Space discharges it (grounding yourself). A discharge that
clears a FULL charge counts as a correction; early ones are logged but
earn nothing. Every discharge is logged as SECONDARY_DISCHARGE.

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

## Project structure
    Makefile                 one-command setup/run/test (creates .venv itself)
    requirements.txt         runtime deps (FastAPI, uvicorn)
    requirements-dev.txt     runtime + test deps (pytest, httpx2)
    tools/serve.py           starts the server and opens the browser
    tools/simulated_participant.py   bot that plays sessions for demo data
    tools/generate_example_data.py   builds the example dataset for analysis
    project11/               experiment engine (condition logic, scheduling,
                             hazard, secondary task, CSV event logging)
    webapp/server.py         FastAPI app: sessions, actions, state snapshots
    webapp/frontend/         React source (only needed when changing the UI)
    webapp/static/           compiled bundle served by FastAPI (prebuilt)
    assets/procedures/       step scripts for pc_ram, pc_gpu, pc_fan (JSON)
    analysis/                log validation and per-session/per-condition stats
    tests/, webapp/tests/    engine unit tests and API smoke tests
    docs/                    architecture, requirements register, traceability
    data/raw-local/          session logs (created at runtime, git-ignored)

## Docs
See `docs/architecture.md` (how the code fits together),
`docs/requirements.md` (requirements register) and `docs/traceability.md`
(requirement -> code -> test map).
