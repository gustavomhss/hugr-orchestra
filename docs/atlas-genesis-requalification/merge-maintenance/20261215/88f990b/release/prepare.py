"""Reconstruct each approved request at its own Git revision into the same isolated paths."""
import hashlib
import json
import os
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / "modules/atlas/harness/gates"))
import genesis_prepare as native

base = Path(os.environ["RUNNER_TEMP"]) / "atlas-five"
controls = base.parent / "atlas-controls"
archive = controls / "five.zip"
release = json.loads((controls / "ratification.json").read_bytes())
previous = release["scopes"][0]["source"]
target = release["product"]
check = native.require

check(native.digest(archive.read_bytes()) == native.OPERATOR == release["archive_sha256"], "operator input")
plan = native.delta.plan(previous)
check(plan["target"] == target and plan["prepare"] == ["S3"], "unexpected follow-up")
check(plan["outstanding"]["scopes"] == ["S1", "S3", "S4"], "unexpected outstanding scopes")
check(plan["push"]["scopes"] == ["S3"] and not plan["reverted"], "unreviewed scope")
base.mkdir()
with zipfile.ZipFile(archive) as z:
    native.restore_operator(z, base)
    results = {}
    for rev, lanes in [(previous, ["S1", "S4"]), (target, ["S3"])]:
        native.git("checkout", "--quiet", "--detach", rev)
        report = native.delta.plan() if rev == previous else plan
        check(report["target"] == rev, "unexpected revision")
        check(report["prepare"] == (["S1","S3","S4"] if rev == previous else lanes), "scope drift")
        js = native.gzip.decompress(native.git("show", rev + ":" + native.RUNTIME))
        check(native.digest(js) == native.RUNTIME_SHA, "runtime drift")
        if rev == previous:
            (base / "runtime.mjs").write_bytes(js)
        files = native.tree(rev)
        for lane in lanes:
            request, result = native.prepare(lane, z, False, base, files, report)
            native.write(base / "review" / (lane + ".json"), request)
            results[lane] = dict(result, source=rev)
            print(lane, result["candidate"], rev, flush=True)
check(native.git("rev-parse", "HEAD").decode().strip() == target, "wrong Desktop revision")
native.write(base / "review" / "report.json", dict(prepare=sorted(results), candidates=results, followup=plan))
