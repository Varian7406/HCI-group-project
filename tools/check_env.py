"""Check whether the requirements are already installed in THIS Python.

    python tools/check_env.py           # runtime deps (fastapi, uvicorn)
    python tools/check_env.py --dev     # runtime + pytest/httpx

Reads requirements.txt (and requirements-dev.txt with --dev, following -r
includes), asks the current interpreter what it actually has, and prints a
line per package. Exit code 0 means "you can run the app right now with
this Python", 1 means something is missing or the wrong version.

Why this exists: the launchers create a .venv and pip-install everything,
which is correct but slow, and anyone who already has fastapi and uvicorn
sitting in their system Python (or a conda env, or whatever) pays that cost
for nothing. Run this first; if it is happy, skip the venv entirely:

    python tools/check_env.py && python tools/serve.py

It only READS the environment. It installs nothing, upgrades nothing, and
judges nothing about how you manage your packages. That is pip's job, and
pip is welcome to it.
"""
import argparse
import re
import sys
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# The Python version the app itself is developed and tested against.
MIN_PYTHON = (3, 10)


def parse_requirements(path: Path, seen: set | None = None) -> list[tuple[str, str | None]]:
    """requirements.txt -> [(package name, version spec or None)].

    Handles the two things these files actually contain: comments and -r
    includes. Anything fancier (extras, environment markers, URL installs)
    is stripped down to its name and ignored beyond that, because if a
    requirement ever grows that complex the person who wrote it can read
    the error message like everyone else.
    """
    seen = seen or set()
    path = path.resolve()
    if path in seen:
        return []
    seen.add(path)
    out: list[tuple[str, str | None]] = []
    for raw in path.read_text().splitlines():
        line = raw.split("#", 1)[0].strip()  # comments, including trailing ones
        if not line:
            continue
        if line.startswith("-r"):
            out += parse_requirements(path.parent / line[2:].strip(), seen)
            continue
        line = line.split(";", 1)[0].strip()  # drop environment markers
        m = re.match(r"^([A-Za-z0-9_.-]+)(\[[^\]]*\])?\s*(.*)$", line)
        if not m:
            continue
        name, _, spec = m.groups()
        out.append((name, spec.strip() or None))
    return out


def _version_key(v: str) -> tuple:
    """Naive version sort key. "0.54.0" -> (0, 54, 0). Not PEP 440, but
    every pin in these files is plain digits and dots, so it does not need
    to be."""
    return tuple(int(p) if p.isdigit() else 0 for p in re.findall(r"\d+", v))


def spec_ok(spec: str | None, installed: str) -> bool:
    """True if `installed` satisfies the requirement's version spec.

    Supports the operators this project uses (==) plus the common ones
    (>=, <=, >, <, ~=). No spec means "any version is fine", which is also
    what a lazy person means when they write a bare package name.
    """
    if not spec:
        return True
    for clause in spec.split(","):
        clause = clause.strip()
        if clause.startswith("=="):
            want = clause[2:].lstrip("=").strip()
            if _version_key(installed) != _version_key(want):
                return False
        elif clause.startswith(">="):
            if _version_key(installed) < _version_key(clause[2:].strip()):
                return False
        elif clause.startswith("<="):
            if _version_key(installed) > _version_key(clause[2:].strip()):
                return False
        elif clause.startswith(">"):
            if _version_key(installed) <= _version_key(clause[1:].strip()):
                return False
        elif clause.startswith("<"):
            if _version_key(installed) >= _version_key(clause[1:].strip()):
                return False
        elif clause.startswith("~="):
            # ~=0.54.0 means >=0.54.0, <0.55. Compatible-release, minus the drama.
            base = clause[2:].strip()
            k = _version_key(base)
            if _version_key(installed) < k or (
                len(k) > 1 and _version_key(installed)[: len(k) - 1] != k[: len(k) - 1]
            ):
                return False
        else:
            print(f"  ?  unknown version spec {clause!r} - treating as satisfied")
    return True


def installed_version(name: str) -> str | None:
    """The version the current interpreter has, or None.

    Tries the name as written and its underscore/dash twin, because pip
    normalises names and Python package authors have never agreed on which
    spelling to ship.
    """
    for candidate in (name, name.replace("_", "-"), name.replace("-", "_")):
        try:
            return metadata.version(candidate)
        except metadata.PackageNotFoundError:
            continue
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dev", action="store_true",
                    help="also check requirements-dev.txt (pytest, httpx)")
    args = ap.parse_args()

    print(f"Python {sys.version.split()[0]} at {sys.executable}")
    if sys.version_info < MIN_PYTHON:
        print(f"  !!  Python {MIN_PYTHON[0]}.{MIN_PYTHON[1]}+ is required; "
              f"this is {sys.version.split()[0]}.")
        return 1

    reqs = parse_requirements(ROOT / "requirements.txt")
    if args.dev:
        # requirements-dev.txt already includes requirements.txt via -r, so
        # appending it whole would check everything twice. One dict, last
        # spec wins.
        reqs += parse_requirements(ROOT / "requirements-dev.txt")
        reqs = list(dict.fromkeys(reqs))

    missing: list[str] = []
    wrong: list[tuple[str, str, str]] = []
    for name, spec in reqs:
        have = installed_version(name)
        if have is None:
            missing.append(name)
            print(f"  ..  {name:<12} not installed")
        elif spec_ok(spec, have):
            print(f"  ok  {name:<12} {have}  {spec or ''}")
        else:
            wrong.append((name, have, spec or ""))
            print(f"  !!  {name:<12} {have} installed but {spec} required")

    if not missing and not wrong:
        print("\nAll requirements are installed in this Python. You can run the app directly:")
        print("    python tools/serve.py")
        return 0

    print("\nThis Python is not ready. Either install into it:")
    print("    python -m pip install -r requirements" + ("-dev.txt" if args.dev else ".txt"))
    print("...or just use a launcher (install.sh / run_windows.bat), which builds")
    print("an isolated .venv and does not care what state your system Python is in.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
