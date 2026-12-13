"""Start the app server and open it in the browser.

Cross-platform replacement for "run uvicorn, then click the link yourself":
    python tools/serve.py            # http://127.0.0.1:8000
    python tools/serve.py --port 8080

The browser opens a moment after the server is up; if it cannot (headless
machine), the URL is printed instead. Ctrl+C stops the server.
"""
import argparse
import sys
import threading
import webbrowser
from pathlib import Path

import uvicorn

# Running as a script puts tools/ on sys.path; add the repo root so
# uvicorn can import webapp.server.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

URL = "http://127.0.0.1:{port}"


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
    args = ap.parse_args()

    open_when_ready(args.port)
    uvicorn.run("webapp.server:app", port=args.port)


if __name__ == "__main__":
    main()
