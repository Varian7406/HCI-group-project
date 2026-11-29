# Traceability

Pattern: **requirement -> code -> test -> observation -> report limitation**,
plus the human-factors reason.

| Req | Code | Test | Human-factors rationale | Observation / limitation (fill in) |
|---|---|---|---|---|
| R01 | `procedure_loader.load_procedure` | `test_loader.py` | error prevention for content authors | |
| R02 | SVG scene hotspots (`webapp/static`) | Playwright smoke run | feedback: the click lands where the eye sees the part | hotspots re-checked at 1280x800 after each change |
| R03 | `controller.SessionController.handle_click` | `test_controller.py` | consistency across conditions | |
| R04 | `controller.pause` -> `scheduler.Scheduler.pause` | `test_timing.py` | user control; fair attention measurement | |
| R05 | `controller.review_previous` | `test_review_does_not_reverse_state` | user control without risk of accidental undo | |
| R06 | `hazard.HazardManager` | `test_hazard_*` (controller), web smoke test | attention: spontaneous detection, not forced acknowledgement | 2026-11-21: found the hazard was armed but never PRESENTED; fixed in `controller._advance`. 2026-11-24: hazard is now answered by DISCHARGING (Space), not by clicking; clicks during a hazard are ordinary actions. |
| R07 | `secondary_task.SecondaryTask` | `test_charge_*` (controller), web smoke test | attention: divided-attention load | 2026-11-24: replaced the drifting gauge with a static-charge meter (15 s build-up, Space to discharge); every discharge logged as SECONDARY_DISCHARGE. Pilot the difficulty. |
| R08 | `event_logger.EventLogger`, `analysis/validate_logs.py` | `test_logs.py` | trustworthy evidence | |
| R09 | `EventLogger._open` raises `RuntimeError` | `test_bad_destination_raises` | never run an unrecorded study | |
| R10 | `.gitignore`, participant codes only | - | privacy | privacy review pending |
| R11 | `tools/generate_example_data.py` + analysis | - | reproducibility | lab run pending |
| R12 | `ui/guidance_panel.py`, `ui/machine_canvas.py` | - | perception: text + shape + colour | lab checklist pending |
| R13 | `controller.take_hint`, `HINT_AFTER_WRONG`, web `/hint` | `test_wrong_clicks_count_and_hint`, web smoke test | step-based recovery: a mistake guides back to the step instead of dead-ending; no undo exists | 2026-11-22: wrong clicks counted per step; after two, the frontend offers a logged hint. 2026-11-24: hazard answers no longer merge with step actions (the hazard is a Space press, not a click). |

Data-quality note: the double-click guard in `controller.py`
(`DOUBLE_CLICK_GUARD_MS`) keeps the tail of a double-click out of the error
counts; see `test_double_click_tail_is_ignored_not_an_error`.
