# Project 11 — One Step at a Time
#
#   make setup   create .venv and install everything needed to run and test
#   make run     start the server and open the app in your browser
#   make test    run the pytest suite
#   make clean   delete .venv
#
# On Windows (no make): see README "Without make".

ifeq ($(OS),Windows_NT)
PY := .venv/Scripts/python.exe
PIP := .venv/Scripts/python.exe -m pip
else
PY := .venv/bin/python
PIP := .venv/bin/python -m pip
endif

.PHONY: setup run test clean

# The venv is created on demand: `make run` on a fresh clone just works.
.venv:
	python3 -m venv .venv || py -m venv .venv
	$(PIP) install --upgrade pip
	$(PIP) install -r requirements-dev.txt

setup: .venv

run: .venv
	$(PY) tools/serve.py

test: .venv
	$(PY) -m pytest -q

clean:
	rm -rf .venv
