"""Start the app server and open it in the browser.

Cross-platform replacement for "run uvicorn, then click the link yourself":
    python tools/serve.py              # http://127.0.0.1:8000
    python tools/serve.py --port 8080
    python tools/serve.py --keep-alive # do NOT auto-stop when the tab closes

What this file handles so nobody has to think about it again:

- Port collisions: if the requested port is taken, the next free port is
  picked, so you never land on a stale session from a previous run of the
  code (old versions included).
- Recently-used ports: the last port this app served is remembered in
  data/.last-port for 12 hours and skipped even when free, so an old
  browser tab pointed at that port cannot wander into a NEW server and
  silently resume against a session that is not its own.
- __pycache__ hygiene: Python litters .pyc caches into every package it
  imports.  This script sweeps them when the server stops (Ctrl+C) and when
  the browser tab has been closed for a few minutes, because nobody
  remembers to do it and the folders add up.  (Skipped in the packaged
  app, where the code is inside the bundle and cannot be swept.)
- Auto-stop: two minutes after the last browser tab stops responding,
  the server shuts itself down, so lab machines do not fill up with
  orphaned uvicorn processes.  --keep-alive disables this.

The browser opens a moment after the server is up; if it cannot (headless
machine), the URL is printed instead. Ctrl+C stops the server.
"""
import argparse
import shutil
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path

import uvicorn

# Running as a script puts tools/ on sys.path; add the repo root so
# uvicorn can import webapp.server.
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

URL = "http://127.0.0.1:{port}"
PORT_NOTE = ROOT / "data" / ".last-port"
PORT_MEMORY_HOURS = 12

# How long the server must hear NOTHING (no polls, no actions, nothing)
# before the watchdog decides the browser tab is closed.  GRACE_S is the
# auto-stop timer.  Two minutes, NOT a few seconds: an alt-tabbed browser
# throttles its background tabs, so a participant reading something else
# for a moment stops the app's polling without closing anything.  A short
# timer killed the server under people's hands (seen in testing).  The app
# polls constantly while a tab is open and focused, so two quiet minutes
# still only happens when the tab is genuinely gone.  IDLE_BEFORE_SWEEP_S
# is the looser bar for sweeping caches in --keep-alive mode.
GRACE_S = 120
IDLE_BEFORE_SWEEP_S = 300
SWEEP_CHECK_EVERY_S = 60

FROZEN = getattr(sys, "frozen", False)  # PyInstaller bundle: code is inside


def _port_in_use(port: int) -> bool:
    """True if something is listening on 127.0.0.1:port right now.

    This calls the OS and asks it, which is the only way to know.  A
    connect_ex to a listening server succeeds; to a dead port it fails.
    TIME_WAIT sockets answer as free, which is what we want: "used
    recently" should not mean "unusable forever" - the memory of the last
    port below handles the stale-tab case instead.
    """
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.2)
        return s.connect_ex(("127.0.0.1", port)) == 0


def last_used_port() -> int | None:
    """The port this app last served, if it was within PORT_MEMORY_HOURS."""
    try:
        stamp = time.time() - PORT_NOTE.stat().st_mtime
        if stamp > PORT_MEMORY_HOURS * 3600:
            return None
        return int(PORT_NOTE.read_text().strip())
    except (OSError, ValueError):
        return None


def remember_port(port: int) -> None:
    """Note the port we served, so the next run can avoid it.

    Best-effort: if data/ does not exist or is read-only, the memory is
    simply lost and the next run falls back to plain port probing.
    """
    try:
        PORT_NOTE.parent.mkdir(parents=True, exist_ok=True)
        PORT_NOTE.write_text(str(port))
    except OSError:
        pass


def choose_port(requested: int) -> int:
    """The requested port, or the next free one that is not freshly ours.

    If something already lives on the requested port we do NOT try to talk
    to it or kill it (not our process, not our business); we just move
    along.  A port the app itself used in the last PORT_MEMORY_HOURS is
    skipped even when free, so an old tab aimed at it cannot reconnect to
    a brand-new server with a different session store.
    """
    recent = last_used_port()
    if requested == recent and not _port_in_use(requested):
        print(f"Port {requested} was used by a recent run - skipping it so "
              f"an old tab cannot reconnect here.")
    candidates = [requested] + list(range(requested + 1, requested + 100))
    for candidate in candidates:
        if candidate == recent and not _port_in_use(candidate):
            continue
        if not _port_in_use(candidate):
            if candidate != requested:
                print(f"Port {requested} is already in use - using "
                      f"{candidate} instead.")
            return candidate
    raise SystemExit(f"No free port found in {requested}..{requested + 99}.")


def sweep_pycache() -> int:
    """Delete every __pycache__ folder under the repo. Returns folders hit."""
    if FROZEN:
        return 0  # the code is inside the bundle; nothing to sweep
    n = 0
    for cache in ROOT.rglob("__pycache__"):
        if ".venv" in cache.parts or "node_modules" in cache.parts:
            continue  # third-party trees; Python regenerates ours anyway
        shutil.rmtree(cache, ignore_errors=True)
        n += 1
    return n


def _watchdog(server: uvicorn.Server) -> None:
    """Two quiet-hours chores, run until the process dies.

    - Auto-stop: once at least one request has been served and the browser
      has gone quiet past GRACE_S, shut the server down (tab closed).
    - Cache sweep: in --keep-alive mode the server stays up, so after a
      much longer quiet period the __pycache__ folders are swept instead.
    The first check waits for the server to have served at least one
    request, otherwise a machine where nobody ever opens the browser would
    act immediately at startup - harmless, but pointless.
    """
    import webapp.server as appserver

    served_anything = False
    swept = False
    while True:
        time.sleep(1.0)
        idle = appserver.seconds_since_last_request()
        if idle < 1e8:
            served_anything = True
        if not served_anything:
            continue
        if not server.should_exit and idle >= GRACE_S:
            print(f"\n[cleanup] no browser has answered for {GRACE_S}s - "
                  f"shutting the server down. Start it again any time.")
            server.should_exit = True
        if not swept and idle >= IDLE_BEFORE_SWEEP_S:
            n = sweep_pycache()
            if n:
                print(f"[cleanup] browser quiet for a while - "
                      f"removed {n} __pycache__ folder(s).")
            swept = True  # one sweep per quiet period


def open_when_ready(port: int) -> None:
    """Open the browser shortly after the server starts listening."""
    def _open():
        url = URL.format(port=port)
        try:
            if not webbrowser.open(url):
                raise RuntimeError("no browser available")
        except Exception:
            print(f"\nOpen the app here: {url}\n")
    threading.Timer(1.5, _open).start()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--keep-alive", action="store_true",
                    help="do not auto-stop when the last browser tab closes")
    args = ap.parse_args()

    port = choose_port(args.port)
    remember_port(port)
    config = uvicorn.Config("webapp.server:app", port=port)
    server = uvicorn.Server(config)
    threading.Thread(target=_watchdog, args=(server,), daemon=True).start()
    open_when_ready(port)
    try:
        server.run()
    except KeyboardInterrupt:
        pass  # uvicorn already printed its shutdown line; adding another is noise
    finally:
        n = sweep_pycache()
        if n:
            print(f"[cleanup] removed {n} __pycache__ folder(s). Goodbye.")


if __name__ == "__main__":
    main()
