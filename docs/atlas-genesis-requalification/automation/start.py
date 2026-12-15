"""Open only a digest-checked neutral replay for the independent reviewers."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import zipfile
from assemble import digest, get, need


def start(root, target, artifact_digest):
    state = get(root / "current.json")
    need(re.fullmatch("[0-9a-f]{40}", target), "bad commit")
    replay = root / "replay.zip"
    need(digest(replay.read_bytes()) == artifact_digest.removeprefix("sha256:"), "replay digest")
    with zipfile.ZipFile(replay) as z:
        report = json.loads(z.read("report.json"))
        need(report["previous"] == state["product"] and report["target"] == target, "unexpected range")
        need(report["active_source"] == state["baseline"] and not report["reverted"], "reconcile baseline or revert")
        pins = json.loads(z.read("pins.json"))
        lanes = report["prepare"]
        need(lanes == sorted(pins) == sorted(report["candidates"]) and set(lanes) <= {"S1","S2","S3","S4","S5"}, "lane set")
        if not lanes:
            print("No new bindings required")
            return
        need(digest((root / "previous.zip").read_bytes()) == state["archive"], "wrong previous delivery")
        with zipfile.ZipFile(root / "previous.zip") as prior:
            need(json.loads(prior.read("bundle.json"))["generation"] == state["generation"], "generation mismatch")
            (root / "review").mkdir()
            (root / "neutral").mkdir()
            for name in ["report.json", "pins.json"]:
                (root / "review" / name).write_bytes(z.read(name))
            for lane in lanes:
                old = state["scopes"][int(lane[1]) - 1]
                req = z.read(lane + ".json")
                data = json.loads(req)
                need(data["scope"] == old["scope"] and data["source_revision"] == data["observed_head"] == target, "request source")
                need(data["candidate_id"] == report["candidates"][lane]["candidate"], "request ID")
                prev = prior.read("stores/" + old["scope"] + "/genesis-bindings/requests/" + lane + ".json")
                need(digest(prev) == old["request_sha256"], "old neutral digest")
                (root / "neutral" / (lane + ".json")).write_bytes(prev)
                (root / "review" / (lane + ".json")).write_bytes(req)
                print(lane, len(data["entries"]), digest(req))
    for path in ("A", "B"):
        (root / path).mkdir()
    need(not (root / "operator.key").exists() and not (root / "recipient.pem").exists(), "new work directory required")
    os.umask(0o077)
    subprocess.run(["openssl","req","-x509","-newkey","rsa:3072","-nodes","-subj","/CN=Atlas operator delivery",
                    "-keyout",str(root / "operator.key"),"-out",str(root / "recipient.pem"),"-days","2"],
                   stderr=subprocess.DEVNULL, check=True, timeout=60)


if __name__ == "__main__":
    start(Path(sys.argv[1]), *sys.argv[2:])
