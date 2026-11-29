# Project 11 — One Step at a Time

A local desktop simulation comparing three guidance conditions for a
simulated maintenance-guidance experiment.

## Requirements
- Python 3.10+
- univcorn/fastapi

## Install
    python3 -m venv .venv
    source .venv/bin/activate  # Windows: .venv\Scripts\activate
    python -m pip install -r requirements-dev.txt
    pip install fastapi uvicorn

## Run
    python -m project11 --practice   # Practice mode
    python -m project11 --session    # Researcher-run study
    python -m project11              # Just open the app

## Run Web Server
    python -m uvicorn web_server:app --reload --port 8000
    http://127.0.0.1:8000 - web access(previous command necessary for execution)

## Test
    python -m pytest -q

## Analyse
    python -m analysis.analyse --input data/example --output results/example

## Tools
    python tools/make_training_panel.py      # redraw panel + rewrite procedure JSONs
    python tools/simulated_participant.py    # one bot-run attempt per condition -> data/demo
    python tools/generate_example_data.py    # 6 fake participants -> data/example

The panel image and the procedure JSONs come from ONE Python spec
(`tools/make_training_panel.py`), so the clickable regions can never drift
away from the picture. Edit the spec, re-run the tool, commit both.

## 3D scene
The web view is drawn with Three.js (vendored, so it works offline). No build
step and no image files: all geometry and textures are generated in code.

| file | contents |
|---|---|
| `static/js/scene/pc.js` | the ATX tower; group names are the procedure component IDs |
| `static/js/scene/room.js` | desk, room and lighting |
| `static/js/scene/materials.js` | materials and procedural textures |
| `static/js/scene/shapes.js` | mesh helpers |
| `static/js/scene/pipeline.js` | ambient occlusion, bloom, anti-aliasing |

The default favours speed. Add `?quality=high` to the training URL for ambient
occlusion, glow and full resolution, or `?quality=low` on a very slow computer.
Use the same setting for every participant.

## Docs
See `docs/architecture.md` (how the code fits together),
`docs/requirements.md` (requirements register) and `docs/traceability.md`
(requirement -> code -> test map).
