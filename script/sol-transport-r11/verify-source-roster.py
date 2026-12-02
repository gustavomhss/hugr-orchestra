#!/usr/bin/env python3
import hashlib, json, os, pathlib, platform
root = pathlib.Path(__file__).resolve().parents[2]
assert platform.system() == "Linux" and os.environ.get("GITHUB_ACTIONS") == "true"
manifest = json.loads((pathlib.Path(__file__).parent / "source-roster.json").read_bytes())
assert manifest["schema"] == "sol-approved-v10-transport-source-roster-r11"
rows = manifest["files"]
assert len({row["path"] for row in rows}) == len(rows)
for row in rows:
    relative = pathlib.PurePosixPath(row["path"])
    assert not relative.is_absolute() and ".." not in relative.parts
    raw = (root / str(relative)).read_bytes()
    assert len(raw) == row["bytes"] and hashlib.sha256(raw).hexdigest() == row["sha256"], str(relative)
out = pathlib.Path(os.environ["RUNNER_TEMP"]) / "sol-r11-source-guards"
out.mkdir(parents=True, exist_ok=True)
proof = {"schema": "sol-r11-source-roster-readback", "runID": int(os.environ["GITHUB_RUN_ID"]), "attempt": int(os.environ["GITHUB_RUN_ATTEMPT"]), "commit": os.environ["GITHUB_SHA"], "files": rows, "sourceRosterMatched": True, "nativeInputsCreated": False}
(out / "source-roster-readback.json").write_text(json.dumps(proof, indent=2) + "\n")
print(json.dumps({"sourceRosterMatched": True, "filesVerified": len(rows), "commit": os.environ["GITHUB_SHA"]}))
