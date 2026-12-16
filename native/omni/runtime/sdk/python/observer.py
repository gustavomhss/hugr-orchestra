"""Supervised VINC1 child. Stdout belongs exclusively to the private host stream."""
from dataclasses import asdict
import json
from pathlib import Path
import sys

# The source qualification uses the same standalone transport module the wheel ships.
sys.path.insert(0, str(Path(__file__).resolve().parent / "hugr_fabric"))
from link import HostLink

action, origin, key, connection = sys.argv[1:]
if action != "status":
    raise ValueError("Expected status")
link = HostLink(sys.stdin.buffer, sys.stdout.buffer, origin, key, int(connection))
try:
    report = link.status()
    payload = None if report is None else {
        **asdict(report), "obligation": str(report.obligation), "owner": str(report.owner),
    }
    print(json.dumps(payload, separators=(",", ":")), file=sys.stderr)
finally:
    link.close()
