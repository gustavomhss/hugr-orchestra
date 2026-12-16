"""Hosted-only integration checks. Never start a workflow to supply an observation."""
from hashlib import sha256
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tempfile
import time

P7 = "pipeline::diagnose_before_accepting_checkout"
ACTIONS = "actions::one_terminal_snapshot_two_consumers"
LIVE = "actions::live::follow_attempt_to_end"
PRESSURE = "pressure::lag_loss_and_cut_survive_reopen"
DELIVERY = "journey::delivery::historical_bytes_and_reconnect_after_edit"
REQUIRED = {P7, ACTIONS, LIVE, PRESSURE, DELIVERY, "pressure::combined_load",
            "recorder::store::faults::blocked::control_and_delivery_while_writer_and_reader_stall"}
CONTROLS = [
    ("tests/b5/pipeline/mod.rs", "codes.iter().all(|n| *n == 0)", "codes.last() == Some(&0)", P7),
    ("src/recorder/buffer/mod.rs", "c.lag += lag;", "c.lag += lag + 1;", PRESSURE),
    ("src/artifacts/delivery/publish/mod.rs", "Ok(()) => (Effect::Published, None),",
     "Ok(()) => {result.attempts += 1; let _ = fs::hard_link(temp, &item.destination); (Effect::Published, None)},", DELIVERY),
]
PROGRAM = {P7: "b2", PRESSURE: "b3", DELIVERY: "b4"}
REPORT = Path("docs/evidence/qualification-2026-12-03/runs/27685c8a/full-qa/negative/report.md")
SYSTEMS = ("linux", "darwin", "win32")
# Only the owner with independent proof may supply a pass. Missing rows never default to success.
GROUPS = {
    "controlled": ("suite", "checkout", "pressure", "delivery", "load"),
    "runtime": ("pipeline", "tree_sdk", "durable_delivery"),
    "external": ("terminal", "live_transition"),
    "qualification": tuple(f"K{i}" for i in range(1, 9)),
}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def verdict(head, rows):
    result = {}
    for group, fields in GROUPS.items():
        missing, failed = [], []
        for system in SYSTEMS:
            matches = [r for r in rows if r.get("system") == system and r.get("sha") == head
                       and any(key in r for key in fields)]
            for field in fields:
                key = system + "/" + field
                if any(r.get(field) == "failed" for r in matches):
                    failed.append(key)
                elif (len(matches) != 1 or matches[0].get(field) != "passed"
                      or not matches[0].get("binaries") or not matches[0].get("run")):
                    missing.append(key)
        result[group] = {"failed": failed, "pending": missing}
    linked = [r for r in rows if r.get("system") in SYSTEMS and r.get("sha") == head]
    targets = {(r.get("target"), r.get("target_sha"), r.get("conclusion"))
               for r in linked if r.get("live_transition") == "passed"}
    runs = {r.get("run") for r in linked if "suite" in r or "live_transition" in r}
    if len(targets) != 1 or not all(next(iter(targets))) or len(runs) != 1:
        result["external"]["pending"].append("matching run, target, revision and outcome")
    result["status"] = ("failed" if any(x["failed"] for x in result.values()) else
                        "pending" if any(x["pending"] for x in result.values()) else "approved")
    return result


def check_verdict():
    proof = {k: "passed" for keys in GROUPS.values() for k in keys}
    proof.update(target="attempt1", target_sha="source", conclusion="success")
    rows = [dict(proof, system=s, sha="candidate", run="fixture", binaries="fixture") for s in SYSTEMS]
    require(verdict("candidate", rows)["status"] == "approved", "Complete fixture rejected")
    separate = []
    for row in rows:
        core = row.copy()
        external = {field: core.pop(field) for field in (*GROUPS["external"], "target", "target_sha", "conclusion")}
        separate.extend([core, dict(external, system=row["system"], sha="candidate", run="fixture", binaries="fixture")])
    require(verdict("candidate", separate)["status"] == "approved", "Independent Observe job rejected")
    require(verdict("candidate", separate[:-1])["status"] == "pending", "Missing Observe job accepted")
    for change in (None, {"sha": "old"}, {"K6": None}, {"binaries": None}, {"live_transition": None},
                   {"target": "attempt2"}, {"target_sha": "wrong"}, {"run": "other"}, {"conclusion": "failure"}):
        copy = rows[:-1] if change is None else [*rows[:-1], {**rows[-1], **change}]
        answer = verdict("candidate", copy)
        require(answer["status"] == "pending", "Incomplete fixture accepted")
        if change == {"live_transition": None}:
            require(not answer["runtime"]["pending"], "Missing external evidence affected local verdict")
    require(verdict("candidate", [dict(rows[0], K1="failed")])["status"] == "failed",
            "Missing evidence masked failure")


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def replay(binary, case, key, path):
    child = subprocess.run([binary, "--exact", case, "--nocapture", "--color", "never"],
                           env={**os.environ, key: str(path)}, check=True, timeout=60,
                           stdout=subprocess.PIPE)
    lines = child.stdout.decode("utf-8")
    require("1 passed" in lines, "Missing integration replay")
    for line in lines.splitlines():
        if line.startswith("B5-"):
            print(line)
    return lines


def reference(binary, root):
    source = digest(REPORT)
    tool = Path(subprocess.check_output(["rustup", "which", "rustdoc"], text=True).strip())
    version = subprocess.check_output(["rustdoc", "--version"], text=True).strip()
    require(version.startswith("rustdoc 1.98.0 "), "Unexpected reference version")
    output = root / "reference"
    output.mkdir(mode=0o700)
    start = time.monotonic_ns()
    subprocess.run(["rustdoc", str(REPORT), "-o", str(output)], check=True, timeout=60)
    elapsed = time.monotonic_ns() - start
    html = output / "report.html"
    expected = digest(html)
    print("B5 reference", version, "tool", digest(tool), "input", source, "rustdoc_ns", elapsed)
    lines = replay(binary, DELIVERY, "FABRIC_B5_HTML", html)
    require(f"sha={expected} " in lines and digest(REPORT) == source and digest(html) == expected,
            "Reference bytes changed")


def qualify(head, binaries, cases, sample):
    check_verdict()
    require(len(cases) == 82, "Update the independent suite size and the line-84 case together")
    with tempfile.TemporaryDirectory(prefix="fabric-b5-") as folder:
        root = Path(folder)
        manifest = root / "cases"
        manifest.write_text("\n".join(sorted(cases)), encoding="utf-8")
        output = replay(binaries["b2"], P7, "FABRIC_B5_CASES", manifest)
        require(len(re.findall(r"B5-P7 controlled", output)) == 4, "Missing P7 comparison")
        reference(binaries["b4"], root)
        receipt = dict(sha=head, system=sys.platform, arch=platform.machine(), volume=root.stat().st_dev,
                       run=os.getenv("GITHUB_RUN_ID"), attempt=os.getenv("GITHUB_RUN_ATTEMPT"),
                       binaries={k: digest(v) for k, v in binaries.items()}, profile="release",
                       suite="passed", checkout="passed", pressure="passed", delivery="passed")
    for mode in ("off", "observe", "events", "text"):
        pair = []
        for n in (256, 2560):
            data = sample(binaries["b3"], mode, n, combined=True)
            print("B5 load", mode, json.dumps(data))
            require(data["delivered"] == (0 if mode == "off" else n), "Fast reader missed output")
            pair.append((data["peak"], data["reserved"], data["disk"]))
        require(pair[0][:2] == pair[1][:2], "Buffer footprint grew with duration")
        if mode == "off":
            require(pair[0] == (0, 0, 0), "Unexpected C2 work")
    receipt["load"] = "passed"
    print("B5 receipt", json.dumps(receipt, sort_keys=True))
    print("B5 controlled verified", head, sys.platform, "7 cases, 3 controls, 8 samples, campaign pending")
