#!/usr/bin/env python3
"""One real CAS-only evaluation prepare and public identity comparison."""
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
OUT = BASE / "review121-evaluation"
ROOT = BASE / "runtime-review121-evaluation"
RUNTIME = BASE / "evaluation-runtime/installed"
PLAN = "evaluation-plan-payload/plan.json"
MANIFEST = BASE / "evaluation-plan-work/r3-evaluation/materialization.json"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def save(name, value):
    data = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
    with (OUT / name).open("xb") as stream:
        stream.write(data)


def now():
    return datetime.now(timezone.utc).isoformat()


def main():
    manifest_bytes = MANIFEST.read_bytes()
    assert sha(manifest_bytes) == "c8750cee34a5adb0bd1bf9b4e8ba9dab46b85c8c7cf762b90263711eab062cbb"
    materialization = json.loads(manifest_bytes)
    for entry in materialization["generated_files"]:
        raw = (ROOT / entry["path"]).read_bytes()
        assert len(raw) == entry["byte_length"] and sha(raw) == entry["sha256"], entry["path"]
    assert {p.name for p in (ROOT / ".atlas").iterdir()} == {"cas"}
    prior_path = BASE / "review121-r3/native/prepared.json"
    prior_bytes = prior_path.read_bytes()
    assert sha(prior_bytes) == "8fabb219474d4b7398f9a04cd0f3bc2b98ec827afb504acad3ca448c701db9f6"
    prior = json.loads(prior_bytes)
    package_path = prior["candidate"]["transport"]["path"]
    assert sha((ROOT / package_path).read_bytes()) == prior["candidate"]["transport"]["sha256"]
    executable = RUNTIME / "bin/bun"
    entrypoint = RUNTIME / "modules/atlas/scripts/genesis-evaluation.ts"
    assert sha(executable.read_bytes()) == "a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791"
    assert sha(entrypoint.read_bytes()) == "3f7477b37400c1ffeea550ca0d48b328b16dedcea4deb015ad190128ff63b94c"
    prepared_path = OUT / "prepared.json"
    assert not prepared_path.exists()
    argv = [str(executable), str(entrypoint), "prepare", str(ROOT), PLAN, str(prepared_path)]
    started = now()
    save("prepare-started.json", {"argv": argv, "cwd": str(RUNTIME / "modules/atlas"), "started_at_utc": started,
         "plan_sha256": materialization["plan_ref"]["sha256"], "original_candidate": prior["candidate_id"],
         "operation": "CAS_ONLY_EVALUATION_PREPARE", "no_automatic_retry": True})
    then = time.monotonic()
    proc = subprocess.run(argv, cwd=RUNTIME / "modules/atlas", capture_output=True, timeout=180)
    for name, data in [("prepare.stdout.json", proc.stdout), ("prepare.stderr", proc.stderr)]:
        with (OUT / name).open("xb") as stream:
            stream.write(data)
    save("prepare-receipt.json", {"schema": "genesis-evaluation-operation/v1", "operation": "prepare", "argv": argv,
         "cwd": str(RUNTIME / "modules/atlas"), "started_at_utc": started, "completed_at_utc": now(),
         "duration_seconds": round(time.monotonic() - then, 3), "exit_code": proc.returncode,
         "stdout_bytes": len(proc.stdout), "stdout_sha256": sha(proc.stdout), "stderr_bytes": len(proc.stderr),
         "stderr_sha256": sha(proc.stderr), "product_tests": "NOT_RUN", "admissions": 0, "consumers": 0})
    assert proc.returncode == 0 and proc.stderr == b"", "Actual failure preserved; no success or retry"
    raw = prepared_path.read_bytes()
    prepared = json.loads(raw)
    assert prepared == json.loads(proc.stdout) and prepared["schema"] == "genesis-native-prepared/v2"
    c, old = prepared["candidate"], prior["candidate"]
    assert c["kind"] == "genesis-evaluation-candidate" and c["version"] == 2 and c["phase"] == "evaluation"
    assert c["repo_root"] == str(ROOT) and c["original_candidate"] == prior["candidate_id"]
    assert c["original_contract"] == old["contract"] and c["transport"] == old["transport"]
    for field in ["observed_head", "source_revision", "scope", "session", "roots", "required_artifact_keys", "references"]:
        assert c[field] == old[field], field
    expected_runtime = json.loads((BASE / "evaluation-runtime/download/runtime-identity.json").read_bytes())
    assert c["runtime_identity"] == expected_runtime
    previous = {v["key"]: v for v in old["observations"]}
    assert [v for v in c["observations"] if v["key"] in previous] == old["observations"]
    assert [e["key"] for e in c["entries"]] == [e["key"] for e in old["entries"]]
    for entry, original in zip(c["entries"], old["entries"]):
        assert {k: v for k, v in entry.items() if k not in {"contract", "semanticEvidence"}} == original
        assert len(entry["semanticEvidence"]) >= 2
    plan = json.loads((ROOT / PLAN).read_bytes())
    obligations = json.loads((ROOT / plan["obligations"]["payload_path"]).read_bytes())
    assert obligations["criteria"] == old["criteria"] and len(obligations["criteria"]) == 51
    assert obligations["status"] == "PENDING_FINAL_EVIDENCE"
    assert c["evaluation"]["phase"] == "evaluation"
    assert {p.name for p in (ROOT / ".atlas").iterdir()} == {"cas"}
    result = {"schema": "genesis-evaluation-preparation-verification/v1", "candidate_id": prepared["candidate_id"],
        "prepared_bytes": len(raw), "prepared_sha256": sha(raw), "original_candidate": prior["candidate_id"],
        "evaluation": c["evaluation"], "entries": len(c["entries"]), "nine_original_entry_payloads_exact": True,
        "prior_observations_preserved": len(previous), "observations": len(c["observations"]),
        "new_observations": [v for v in c["observations"] if v["key"] not in previous],
        "runtime_identity_matches_ci": True, "runtime_identity_entries": len(expected_runtime),
        "original_package_references_roots_preserved": True, "final_obligations": 51,
        "final_obligation_status": "PENDING_FINAL_EVIDENCE", "consumer_cases": len(plan["consumer_ids"]),
        "cas_only_after_prepare": True, "store_initialization": "NOT_RUN", "policy": "NOT_CREATED",
        "admission_decisions": 0, "admissions": 0, "consumer_operations": 0, "private_oracle_read_by_verifier": False,
        "source_tests_run_locally": False, "scope": "Real prepare with public metadata verification; no semantic or operational verdict."}
    save("verification.json", result)
    print(json.dumps({k: result[k] for k in ["candidate_id", "prepared_sha256", "entries", "prior_observations_preserved", "observations", "runtime_identity_entries", "admissions"]}))


if __name__ == "__main__":
    main()
