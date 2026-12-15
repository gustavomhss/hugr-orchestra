"""Replay one target plus unchanged donors at their reviewed commits."""
import gzip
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
previous = release["previous"]
target = release["product"]
check = native.require
digest = native.digest
cursor = json.loads((controls / "current.json").read_bytes())
job = json.loads((controls / "job.json").read_bytes())
check(digest((controls / "current.json").read_bytes()) == job["cursor"], "stale delivery cursor")
check(cursor["generation"] == job["parent"] == release["parent"] and previous == cursor["product"], "parent")
check(digest((controls / "ratification.json").read_bytes()) == job["ratification"], "ratification")
check(digest((controls / "recipient.pem").read_bytes()) == release["recipient"], "delivery certificate")
for key in ["policies", "runtime", "capture", "baseline", "archive_sha256"]:
    check(release[key] == cursor[key], "changed policy or baseline " + key)
check(digest(archive.read_bytes()) == native.OPERATOR == release["archive_sha256"], "operator input")
plan = native.delta.plan(previous)
check(plan["target"] == target == job["target"] and not plan["reverted"], "unexpected target or revert")
check(plan["prepare"] and plan["prepare"] == release["changed"], "scope drift")
check([i["lane"] for i in release["scopes"] if i["incremental"]] == plan["outstanding"]["scopes"], "donor drift")
base.mkdir()
with zipfile.ZipFile(archive) as z:
    native.restore_operator(z, base)
    results = {}
    for item, prior in zip(release["scopes"], cursor["scopes"], strict=True):
        lane = item["lane"]
        check(lane == prior["lane"] and item["scope"] == prior["scope"], "scope identity")
        check(item["prior_manifest"] == prior["manifest"], "prior manifest")
        if lane not in plan["prepare"]:
            for key in ("candidate_id", "candidate_sha256", "source", "head", "approval_sha256", "request_sha256", "reviewers", "incremental"):
                check(item[key] == prior[key], "retained binding changed " + lane)
        else:
            check(item["source"] == item["head"] == target, "unreviewed source")
        if not item["incremental"]:
            continue
        rev = item["source"]
        native.git("merge-base", "--is-ancestor", rev, target)
        native.git("checkout", "--quiet", "--detach", rev)
        report = plan if rev == target else native.delta.plan()
        check(report["target"] == rev and lane in report["prepare"], "unexpected lane")
        js = gzip.decompress(native.git("show", rev + ":" + native.RUNTIME))
        check(digest(js) == native.RUNTIME_SHA, "runtime drift")
        if not results:
            (base / "runtime.mjs").write_bytes(js)
        request, result = native.prepare(lane, z, False, base, native.tree(rev), report)
        file = base / "review" / (lane + ".json")
        native.write(file, request)
        check(file.read_bytes() == (controls / "genesis-bindings/requests" / file.name).read_bytes(), "request drift")
        check(digest((base / (lane + ".candidate.json")).read_bytes()) == item["candidate_sha256"], "file drift")
        check(result["candidate"] == item["candidate_id"], "candidate drift")
        results[lane] = result
        print("Verified", lane, rev, flush=True)
native.git("checkout", "--quiet", "--detach", target)
check(native.git("rev-parse", "HEAD").decode().strip() == target, "wrong Desktop revision")
plan["candidates"] = {lane: results[lane] for lane in plan["prepare"]}
check(plan == json.loads((controls / "report.json").read_bytes()), "impact report changed")
native.write(base / "review" / "report.json", plan)
