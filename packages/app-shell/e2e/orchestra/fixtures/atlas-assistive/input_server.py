"""Loopback-only native keyboard input for the isolated Linux assistive CI session.

No browser DOM, accessibility text, or Orca speech is changed by this adapter.
AT-SPI synthesizes system keyboard events so Orca can intercept its own commands;
Playwright's renderer-side keyboard API does not provide that same evidence.
"""

import datetime
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import gi

gi.require_version("Atspi", "2.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Atspi, Gdk


KEYS = {
    "Tab": ("Tab", 0),
    "Shift+Tab": ("Tab", int(Gdk.ModifierType.SHIFT_MASK)),
    "Return": ("Return", 0),
    "Escape": ("Escape", 0),
    "h": ("h", 0),
    "Down": ("Down", 0),
    "Up": ("Up", 0),
    "KP_Add": ("KP_Add", 0),
    "Control+Home": ("Home", int(Gdk.ModifierType.CONTROL_MASK)),
}

PORT = int(os.environ.get("ATLAS_ASSISTIVE_INPUT_PORT", "8765"))
LOG = Path(os.environ.get("ATLAS_ASSISTIVE_INPUT_LOG", str(Path(os.environ["ATLAS_ORCA_DEBUG_FILE"]).with_name("native-input.jsonl"))))
LOG.parent.mkdir(parents=True, exist_ok=True)
Atspi.init()


class Handler(BaseHTTPRequestHandler):
    sequence = 0

    def log_message(self, format, *args):
        pass

    def respond(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/health":
            self.respond(404, {"ok": False, "error": "unknown path"})
            return
        desktop = Atspi.get_desktop(0)
        ready = desktop is not None
        self.respond(200 if ready else 503, {
            "ok": ready,
            "backend": "AT-SPI2 native keyboard synthesis",
            "desktop": desktop.get_name() if ready else None,
            "applications": desktop.get_child_count() if ready else 0,
            "pid": os.getpid(),
        })

    def do_POST(self):
        if self.path != "/key":
            self.respond(404, {"ok": False, "error": "unknown path"})
            return
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= 256:
            self.respond(400, {"ok": False, "error": "invalid request size"})
            return
        request = json.loads(self.rfile.read(size))
        if not isinstance(request, dict) or set(request) != {"key"} or request.get("key") not in KEYS:
            self.respond(400, {"ok": False, "error": "key is not allow-listed"})
            return
        key = request["key"]
        symbol, modifiers = KEYS[key]
        keyval = Gdk.keyval_from_name(symbol)
        Handler.sequence += 1
        started = datetime.datetime.now(datetime.timezone.utc).isoformat()
        locked = False
        try:
            if modifiers:
                locked = bool(Atspi.generate_keyboard_event(modifiers, None, Atspi.KeySynthType.LOCKMODIFIERS))
                if not locked:
                    raise RuntimeError("AT-SPI refused the requested modifiers")
            accepted = bool(Atspi.generate_keyboard_event(keyval, None, Atspi.KeySynthType.SYM))
        finally:
            if locked:
                Atspi.generate_keyboard_event(modifiers, None, Atspi.KeySynthType.UNLOCKMODIFIERS)
        receipt = {
            "sequence": Handler.sequence,
            "key": key,
            "keysym": keyval,
            "modifiers": modifiers,
            "startedAt": started,
            "completedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "backend": "AT-SPI2 native keyboard synthesis",
            "ok": accepted,
            "applicationOutcome": "asserted separately by UI and Orca speech observations",
        }
        with LOG.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(receipt, ensure_ascii=False) + "\n")
        self.respond(200 if accepted else 500, receipt)


HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
