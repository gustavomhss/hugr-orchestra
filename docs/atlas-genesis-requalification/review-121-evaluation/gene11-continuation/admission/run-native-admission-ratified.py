#!/usr/bin/env python3
"""Record the explicit principal-ratified native admission after two exact final reviews."""
import argparse
import datetime
import hashlib
import json
import os
import subprocess
from pathlib import Path

ROOT = Path("/workspace/scratch/da364b89d40c/gene11-continuation")
PLAN = ROOT / "block-1-admission-plan.json"
E = "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
G = "0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f"

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def sha(data):
    return hashlib.sha256(data).hexdigest()

def write_json(path, data):
    path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute-approved-admission", action="store_true", required=True)
    args = parser.parse_args()
    plan_bytes = PLAN.read_bytes()
    plan = json.loads(plan_bytes)
    assert plan["candidate_id"] == E and plan["generation"] == G
    assert sha(Path(plan["prepared_file"]).read_bytes()) == plan["prepared_file_sha256"]
    destination = Path(plan["binding_destination"])
    for name in ["binding.json", "request-original.md", "j1-response-original.md", "j2-response-original.md", "materialization.json"]:
        assert (destination / name).is_file(), "Strict binding output must exist before the operation"
    binding = json.loads((destination / "binding.json").read_bytes())
    assert binding["candidate_id"] == E
    assert binding["reviewers"] == ["/root/gene11_admit_j1", "/root/gene11_admit_j2"]
    for index, decision in enumerate(binding["decisions"], 1):
        assert decision["verdict"] == "PASS" and decision["candidate_id"] == E
        assert decision["response_ref"]["sha256"] == sha((destination / ("j" + str(index) + "-response-original.md")).read_bytes())
        assert decision["request_ref"]["sha256"] == sha((destination / "request-original.md").read_bytes())
    policy_path = Path(plan["argv"][3]) / ".atlas" / "evaluation-policy.json"
    policy_bytes = policy_path.read_bytes()
    assert sha(policy_bytes) == "e05c999c75297cae7bc484c62bdf131a1a6b3463fe7c7efcea3074a01ff6b3f0"
    policy = json.loads(policy_bytes)
    assert policy["actor"] == "/root" and policy["scope"] == "orchestra.s1"
    assert policy["operations"] == ["admit"] and policy["consumer"] is None
    assert policy["evaluationCandidate"] == E and policy["generation"] == G
    ratification_path = ROOT / "admission" / "lead-ratification-v3.json"
    ratification_bytes = ratification_path.read_bytes()
    assert sha(ratification_bytes) == "fd7bebd7233f8dbeb64474c2dcbfd7a98cd8980e708cb9c35a2d19b308139448"
    ratification = json.loads(ratification_bytes)
    assert ratification["decision"] == "RATIFY_THIS_EXACT_ISOLATED_ADMISSION"
    assert ratification["ratifier"] == "/root" and ratification["candidate_id"] == E and ratification["generation"] == G
    assert ratification["selected_review_cell_count"] == 72
    assert ratification["governance_class"] == {"kind": "advisory", "tier": "T2", "origin": "composed", "predicate": False, "contested": False, "full_ratification_required": True, "fast_path_requested": False}
    for evidence in ratification["exact_evidence"]:
        assert sha((ROOT / evidence["path"]).read_bytes()) == evidence["sha256"]
    operation_environment = dict(os.environ)
    operation_environment["ATLAS_ACTOR"] = "/root"
    operation_environment["ATLAS_RATIFY_TOKEN"] = "/root"
    output = ROOT / "admission" / "native-operation-v3"
    output.mkdir(parents=True, exist_ok=False)
    command = {
        "schema": "genesis.gene11-native-admission-command/v1",
        "started_at_utc": now(),
        "argv": plan["argv"],
        "cwd": plan["cwd"],
        "operation": "admit",
        "explicit_environment": {"ATLAS_ACTOR": "/root", "ATLAS_RATIFY_TOKEN": "/root"},
        "policy_file_sha256": sha(policy_bytes),
        "prior_attempts": ["native-operation-v1/outcome.json", "native-operation-v2/outcome.json"],
        "principal_ratification": {"path": "lead-ratification-v3.json", "sha256": sha(ratification_bytes)},
        "invocation_correction": "Supply the deliberate nominal ratification by the authorized principal/lead for this exact T2 advisory composed admission; preserve the full native ratification gate and existing policy.",
        "candidate_id": E,
        "generation": G,
        "plan_file_sha256": sha(plan_bytes),
        "binding_file_sha256": sha((destination / "binding.json").read_bytes()),
        "timeout_seconds": 300,
        "policy_created_or_changed": False,
        "source_or_runtime_modified": False,
        "consumer_operations_requested": 0,
        "local_product_tests_requested": 0,
    }
    write_json(output / "command.json", command)
    stdout = b""
    stderr = b""
    exit_code = None
    error = None
    try:
        completed = subprocess.run(plan["argv"], cwd=plan["cwd"], env=operation_environment, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=300, check=False)
        stdout, stderr, exit_code = completed.stdout, completed.stderr, completed.returncode
    except subprocess.TimeoutExpired as exc:
        stdout = exc.stdout or b""
        stderr = exc.stderr or b""
        error = "Native admission exceeded 300 seconds; no success inferred; inspect preserved state."
    except OSError as exc:
        error = type(exc).__name__ + ": " + str(exc)
    (output / "stdout-original.json").write_bytes(stdout)
    (output / "stderr-original.txt").write_bytes(stderr)
    result = None
    try:
        result = json.loads(stdout)
    except (ValueError, UnicodeError):
        if error is None:
            error = "Stdout is not one complete JSON value; original bytes preserved."
    success = isinstance(result, dict) and exit_code == 0 and result.get("candidate_id") == E and result.get("generation") == G and result.get("emission", {}).get("ok") is True and result.get("emission", {}).get("data", {}).get("emitted") is True
    outcome = {
        "schema": "genesis.gene11-native-admission-outcome/v1",
        "started_at_utc": command["started_at_utc"],
        "completed_at_utc": now(),
        "exit_code": exit_code,
        "candidate_id_expected": E,
        "generation_expected": G,
        "native_admission_success": bool(success),
        "stdout": {"path": "stdout-original.json", "bytes": len(stdout), "sha256": sha(stdout)},
        "stderr": {"path": "stderr-original.txt", "bytes": len(stderr), "sha256": sha(stderr)},
        "recording_error": error,
        "result_kind": result.get("kind") if isinstance(result, dict) else None,
        "candidate_id_observed": result.get("candidate_id") if isinstance(result, dict) else None,
        "generation_observed": result.get("generation") if isinstance(result, dict) else None,
        "ownership_manifest": result.get("ownership") if isinstance(result, dict) else None,
        "consumer_operations_executed_by_this_command": 0,
        "final_obligations": "ALL_51_PENDING_FINAL_EVIDENCE",
        "limits": "The native route performs its own internal ownership checks. They are not the fourteen independent consumer cases. Native refusal or partial effects remain preserved; no policy reset, forced emission or automatic retry.",
    }
    write_json(output / "outcome.json", outcome)
    print(json.dumps(outcome, ensure_ascii=False))
    raise SystemExit(0 if success else 1)

if __name__ == "__main__":
    main()

