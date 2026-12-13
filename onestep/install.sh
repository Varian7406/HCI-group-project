#!/usr/bin/env bash
# Project 11 - One Step at a Time: one-command launcher for Linux and macOS.
# Run it from a terminal:  ./install.sh   (or: bash install.sh)
# It creates the virtual environment on first run, installs what it needs,
# then starts the server and opens the app in your browser.  Press Ctrl+C
# to stop.
set -e
cd "$(dirname "$0")"

if ! command -v python3 >/dev/null 2>&1; then
    echo "python3 was not found on PATH."
    echo "  Linux (Debian/Ubuntu): sudo apt install python3 python3-venv"
    echo "  macOS:                 brew install python  (or install it from python.org)"
    exit 1
fi

# Shortcut: if this Python already has everything, skip the venv entirely.
if python3 tools/check_env.py >/dev/null 2>&1; then
    echo "Found all requirements in the system Python - starting without a venv."
    exec python3 tools/serve.py
fi

if [ ! -x .venv/bin/python ]; then
    echo "First run: creating the virtual environment..."
    python3 -m venv .venv
    .venv/bin/python -m pip install --upgrade pip
    .venv/bin/python -m pip install -r requirements-dev.txt
fi

exec .venv/bin/python tools/serve.py
