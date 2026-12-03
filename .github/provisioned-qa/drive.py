import importlib
import sys

import gui

name = sys.argv[1]
try:
    _, png, _ = gui.observe(["Extensions", "Pick the folder Maestro works in", "Project Board"],
                            "desktop-ready", timeout=120)
    png = gui.maximize()
    gui.record("SETUP", "Open packaged Desktop on Wayland", "pass", "Stock window is visible.", png)
    start = len(gui.results)
    importlib.import_module(name).run()
    visited = gui.results[start:]
    if not visited or not any(row["status"] == "pass" for row in visited):
        raise gui.Blocked("The positive journey has no visible confirmation and effect.")
except (gui.Blocked, gui.Unclear) as error:
    png, _, screen = gui.capture("journey-stopped")
    gui.record(name, "First incomplete checkpoint", "blocked" if isinstance(error, gui.Blocked) else "inconclusive",
               f"{error}\n{screen[-1900:]}", png)
except Exception as error:
    png, _, _ = gui.capture("journey-error")
    gui.record(name, "Visual runner exception", "fail", str(error), png)
    raise
finally:
    gui.write_summary()

raise SystemExit(1 if any(row["status"] not in ("pass", "observed") for row in gui.results) else 0)
