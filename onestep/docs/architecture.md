# Architecture in one page

## The rule that makes the study valid
**One task engine for all three conditions.** `project11/controller.py`
(`SessionController`) knows nothing about the browser and nothing about
A/B/C. The conditions only change what the *screen* draws (the target
overlay in B/C, the explanation text in C, both suppressed for A by the
server). Every click is handled by the same code path in every condition,
so differences in the logs come from the guidance, not from the engine.

## One action, end to end
```
click in the SVG scene
  -> app.js submitAction          bbox centre -> normalised source coords
  -> POST /api/session/{sid}/action
  -> SessionController.handle_click
       1 completed/aborted?  -> IGNORED
       2 double-click tail?  -> DOUBLE_CLICK_IGNORED
           (same component within 350 ms of an accepted action;
            logged, not an error)
       3 wrong component?    -> ACTION_REJECTED (state untouched)
       4 right component     -> ACTION_ACCEPTED, next step presented
  -> EventLogger.log              one CSV row per event, monotonic numbering
```
Every attempt ends in exactly one ACCEPTED / REJECTED / IGNORED row.

The scripted hazard is answered by DISCHARGING (Space ->
`POST .../discharge` -> `SessionController.discharge`), never by clicking.
While the hazard is active and unanswered, the same discharge resolves it
(HAZARD_RESPONSE); otherwise it is the recurring secondary task
(SECONDARY_DISCHARGE, outcome says whether it cleared a full charge).

## Modules
| module | job | knows about the browser? |
|---|---|---|
| `project11/models.py` | data classes: Condition, Procedure, Step, Event | no |
|  `project11/models.py` (loader half) | load + validate procedure JSON, clear errors | no |
| `project11/scheduler.py` | pause-aware timers and elapsed time | no |
|  `project11/static.py` (hazard half) | scripted hazard state machine | no |
|  `project11/static.py` (meter half) | static-charge build-up (15 s), discharge | no |
| `project11/event_logger.py` | the ONLY writer of experiment events | no |
| `project11/controller.py` | task/session rules, one engine for A/B/C | no |
| `webapp/server.py` | thin FastAPI adapter; serves the built frontend | yes |
| `webapp/static/*` | HTML/CSS/JS + SVG scene; presentation only | yes |
| `analysis/*` | validate + summarise CSV logs | no |
| `tools/*` | simulated participant, example data | no |

Everything in `project11/` is the backend. The frontend never decides what
is a correct action; it renders state and forwards input.

## Tools
`tools/simulated_participant.py` plays the real controller with a fake
clock, so example data is produced in milliseconds and the analysis
pipeline can be tested without a human.
`tools/generate_example_data.py` writes a small fake study under
`data/example/` for the analysis pipeline.
