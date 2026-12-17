"""Supervised VINC1 child. Stdout belongs exclusively to the private host stream."""
from dataclasses import asdict
import json
from pathlib import Path
import sys

# Only the installation made beside this relocated script may supply the client.
installation = Path(__file__).resolve().parent / "installed"
sys.path.insert(0, str(installation))
from hugr_fabric import link as transport

if not Path(transport.__file__).resolve().is_relative_to(installation):
    raise ImportError("Expected the installed observer wheel")
HostLink = transport.HostLink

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
