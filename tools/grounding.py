"""Test-process grounding for the static-charge secondary task.

SwiftShader's software rendering stalls the page's main thread for 20+
seconds during WebGL warmup, so neither keyboard events nor the page's
own timers can ground the participant reliably - and the server ticks
the charge lazily per request, so any silent gap longer than the 15 s
build-up plus the 6 s grace window aborts the session with
critical_overheat_esd.

Discharges posted straight from the test process (plain HTTP) bypass
the page entirely and keep landing during the stall.  The loop pauses
around the scripted hazard so the test can see and answer it itself,
because a discharge resolves the hazard.
"""
from __future__ import annotations

import http.client
import threading


class Grounding:
    """A background thread discharging the participant every 1.5 s."""

    def __init__(self, host="127.0.0.1", port=8000, period_s=1.5):
        self._host, self._port, self._period = host, port, period_s
        self._sid = ""
        self._run = threading.Event()
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._loop, daemon=True)

    def start(self, sid: str) -> None:
        self._sid = sid
        self._run.set()
        if not self._thread.is_alive():
            self._thread.start()

    def pause(self) -> None:
        self._run.clear()

    def resume(self) -> None:
        self._run.set()

    def close(self) -> None:
        self._stop.set()

    def _loop(self) -> None:
        while not self._stop.is_set():
            if self._run.is_set() and self._sid:
                try:
                    conn = http.client.HTTPConnection(
                        self._host, self._port, timeout=5)
                    conn.request("POST",
                                 f"/api/session/{self._sid}/discharge")
                    conn.getresponse().read()
                    conn.close()
                except OSError:
                    pass  # server down or session gone; retry next period
            self._stop.wait(self._period)
