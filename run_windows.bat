@echo off
rem Project 11 - One Step at a Time: one-click launcher for Windows.
rem Double-click this file (or run it from a terminal). It creates the
rem virtual environment on first run, installs what it needs, then starts
rem the server and opens the app in your browser. Close the window or
rem press Ctrl+C to stop.
setlocal
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo Python was not found on PATH. Install it from https://www.python.org/downloads/
    echo and tick "Add python.exe to PATH" during setup, then run this file again.
    pause
    exit /b 1
)

rem Shortcut: if this Python already has everything, skip the venv entirely.
python tools\check_env.py >nul 2>nul
if not errorlevel 1 (
    echo Found all requirements in the system Python - starting without a venv.
    python tools\serve.py
    if errorlevel 1 goto failed
    goto done
)

if not exist .venv\Scripts\python.exe (
    echo First run: creating the virtual environment...
    python -m venv .venv
    if errorlevel 1 goto failed
    .venv\Scripts\python -m pip install --upgrade pip
    if errorlevel 1 goto failed
    .venv\Scripts\python -m pip install -r requirements-dev.txt
    if errorlevel 1 goto failed
)

.venv\Scripts\python tools\serve.py
if errorlevel 1 goto failed
goto done

:failed
echo.
echo Something went wrong starting the app. Check the messages above;
echo the usual fix is deleting the .venv folder and running this again.
pause

:done
endlocal
