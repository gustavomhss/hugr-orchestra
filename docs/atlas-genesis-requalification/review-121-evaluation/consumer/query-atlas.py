#!/usr/bin/env python3
"""Capture one consumer-chosen real Atlas index/read operation and its budget.

This adapter supplies no domain answer, oracle, publication, approval or test.
The operator freezes settings before a fresh independent consumer is dispatched.
"""
import argparse
import hashlib
import json
import os
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path


def sha(data):
    return hashlib.sha256(data).hexdigest()


def save(path, value):
    data = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
    with path.open("xb") as stream:
        stream.write(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--settings", type=Path, required=True)
    parser.add_argument("--case", required=True)
    parser.add_argument("--request", required=True, help='JSON: {"operation":"index|read","query":{...}}')
    args = parser.parse_args()
    settings_bytes = args.settings.read_bytes()
    settings = json.loads(settings_bytes)
    case = next(x for x in settings["cases"] if x["id"] == args.case)
    request = json.loads(args.request)
    assert set(request) == {"operation", "query"}
    operation = request["operation"]
    assert operation in {"index", "read"}
    query = request["query"]
    assert isinstance(query, dict) and query["scope"] == settings["scope"]
    root = Path(settings["carrier"]).resolve()
    output = Path(settings["output_directory"]).resolve()
    assert not output.is_relative_to(root), "Captures must stay outside the served root"
    case_directory = output / case["id"]
    case_directory.mkdir(parents=True, exist_ok=True)
    calls = sorted(case_directory.glob("call-*"))
    used = {"index_calls": 0, "read_calls": 0, "body_bytes": 0}
    for call in calls:
        receipt_path = call / "receipt.json"
        assert receipt_path.is_file(), "Earlier operation lacks a receipt; inspect before retrying"
        receipt = json.loads(receipt_path.read_bytes())
        assert receipt["case"] == case["id"]
        assert receipt["settings_sha256"] == sha(settings_bytes), "Frozen consumer settings changed"
        used[receipt["operation"] + "_calls"] += 1
        used["body_bytes"] += receipt["returned_body_bytes"]
    budget = case["budget"]
    assert used[operation + "_calls"] < budget[operation + "_calls"], "Call budget exhausted"
    if operation == "read":
        limit = query["maxBytes"]
        assert type(limit) is int and 0 < limit <= budget["body_bytes"] - used["body_bytes"]
    executable = Path(settings["runtime"]).resolve()
    assert sha(executable.read_bytes()) == settings["runtime_sha256"], "Runtime bytes changed"
    call_directory = case_directory / f"call-{len(calls) + 1:03d}"
    call_directory.mkdir()
    save(call_directory / "consumer-request.json", request)
    query_path = call_directory / "query.json"
    save(query_path, query)
    policy_bytes = (root / ".atlas/evaluation-policy.json").read_bytes()
    policy = json.loads(policy_bytes)
    assert policy["consumer"] == {"id": case["id"], "mode": case["mode"]}
    assert set(policy["operations"]) == {"index", "read"}
    assert policy["actor"] == settings["operator_actor"]
    assert policy["evaluationCandidate"] == settings["candidate_id"]
    for field in ["evaluationPlan", "obligationSet", "generation"]:
        assert policy[field] == settings["evaluation"][field]
    with (call_directory / "evaluation-policy.json").open("xb") as stream:
        stream.write(policy_bytes)
    entrypoint = Path(settings["entrypoint"]).resolve()
    assert sha(entrypoint.read_bytes()) == settings["entrypoint_sha256"], "Entrypoint bytes changed"
    execution_cwd = Path(settings["execution_cwd"]).resolve()
    argv = [str(executable), str(entrypoint), operation, str(root), str(query_path)]
    environment = os.environ.copy()
    environment["ATLAS_ACTOR"] = settings["operator_actor"]
    started_at = datetime.now(timezone.utc).isoformat()
    start = time.monotonic()
    proc = subprocess.run(argv, cwd=execution_cwd, env=environment, capture_output=True, timeout=120)
    for name, data in [("stdout.json", proc.stdout), ("stderr.txt", proc.stderr)]:
        with (call_directory / name).open("xb") as stream:
            stream.write(data)
    parsed = None
    decode_error = None
    try:
        parsed = json.loads(proc.stdout)
    except (ValueError, UnicodeError) as error:
        decode_error = str(error)
    body_bytes = len(parsed["body"].encode("utf-8")) if isinstance(parsed, dict) and isinstance(parsed.get("body"), str) else 0
    used[operation + "_calls"] += 1
    used["body_bytes"] += body_bytes
    within_budget = all(used[key] <= budget[key] for key in used)
    receipt = {
        "schema": "genesis.consumer-atlas-operation/v1",
        "case": case["id"], "consumer": case["consumer"],
        "operation": operation, "request_origin": "INDEPENDENT_CONSUMER",
        "settings_sha256": sha(settings_bytes),
        "candidate_id": settings["candidate_id"], "expected_manifest": settings["manifest"],
        "expected_evaluation": settings["evaluation"],
        "observed_evaluation": parsed.get("evaluation") if isinstance(parsed, dict) else None,
        "evaluation_policy_sha256": sha(policy_bytes),
        "runtime_sha256": settings["runtime_sha256"],
        "entrypoint_sha256": settings["entrypoint_sha256"],
        "operator_actor": settings["operator_actor"],
        "started_at_utc": started_at,
        "completed_at_utc": datetime.now(timezone.utc).isoformat(),
        "duration_seconds": round(time.monotonic() - start, 3),
        "argv": argv, "cwd": str(execution_cwd), "exit_code": proc.returncode,
        "stdout_bytes": len(proc.stdout), "stdout_sha256": sha(proc.stdout),
        "stderr_bytes": len(proc.stderr), "stderr_sha256": sha(proc.stderr),
        "stdout_decode_error": decode_error,
        "response_kind": parsed.get("kind") if isinstance(parsed, dict) else None,
        "observed_manifest": parsed.get("manifest") if isinstance(parsed, dict) else None,
        "returned_body_bytes": body_bytes, "budget": budget,
        "used_after": used, "within_budget": within_budget,
        "domain_source_files_or_oracle_read_by_this_script": False,
        "product_tests": "NOT_RUN", "interpretation": "NONE"
    }
    save(call_directory / "receipt.json", receipt)
    print(json.dumps({"receipt": receipt, "atlas_response": parsed}, ensure_ascii=False))
    assert within_budget, "Actual response exceeded the frozen consumer budget; no success is claimed"
    assert decode_error is None and proc.returncode in {0, 2}, "Atlas operation failed; raw output preserved"
    if isinstance(parsed, dict) and parsed.get("kind") in {"ready", "index"}:
        assert parsed["manifest"] == settings["manifest"], "Observed selection changed"
        assert parsed["evaluation"] == settings["evaluation"], "Observed evaluation identity changed"


if __name__ == "__main__":
    main()
