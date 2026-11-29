"""Generate example study data with simulated participants.

Creates a small fake dataset (a few participants x three conditions) under
data/example/, ready for the analysis pipeline:

    python tools/generate_example_data.py
    python -m analysis.analyse --input data/example --output results/example
"""
from __future__ import annotations

import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from project11.models import Condition
from project11.procedure_loader import load_procedure
from tools.simulated_participant import BotProfile, simulate_attempt

N_PARTICIPANTS = 6
CONDITIONS = ["A", "B", "C"]       # one condition per session, rotated


def main() -> None:
    proc = load_procedure(Path("assets/procedures/pc_ram.json"))
    out_root = Path("data/example")
    rng = random.Random(7)

    for p in range(1, N_PARTICIPANTS + 1):
        code = f"P{p:02d}"
        session_id = f"ex{p:02d}"
        cond_id = CONDITIONS[(p - 1) % len(CONDITIONS)]
        # Everyone gets slightly different speed/accuracy, like real people.
        profile = BotProfile(
            step_seconds=rng.uniform(2.5, 5.0),
            error_prob=rng.uniform(0.02, 0.10),
            hazard_respond_prob=rng.uniform(0.75, 1.0),
        )
        out_dir = out_root / session_id
        path = simulate_attempt(proc, out_dir, code, session_id,
                                Condition(cond_id), 1, profile, rng)
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
