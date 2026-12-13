# Project 11 — One Step at a Time
#
#   make setup   create .venv and install everything needed to run and test
#   make run     start the server and open the app in your browser
#   make test    run the pytest suite
#   make package build the self-contained desktop app into dist/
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

.PHONY: setup run test package clean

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

# PyInstaller comes from requirements-dev.txt; the frontend bundle must be
# current first, because packaging/bundling copies webapp/static/ into the app.
package: .venv
	cd webapp/frontend && npm run build
	$(PY) packaging/build.py

clean:
	rm -rf .venv
