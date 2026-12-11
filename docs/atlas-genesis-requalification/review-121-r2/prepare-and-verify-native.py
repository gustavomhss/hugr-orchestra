#!/usr/bin/env python3
"""Run one real isolated prepare and compare only designated public results.

No publication, binding, product test, reserved CAS read or model call is made.
"""
import argparse
import hashlib
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path


def sha(data):
    return hashlib.sha256(data).hexdigest()


def write(path, data):
    with path.open("xb") as stream:
        stream.write(data)


def save(path, data):
    write(path, (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--carrier", type=Path, required=True)
    parser.add_argument("--runtime", type=Path, required=True)
    parser.add_argument("--review-directory", type=Path, required=True)
    parser.add_argument("--prior-prepared", type=Path, required=True)
    args = parser.parse_args()
    carrier = args.carrier.resolve()
    review = args.review_directory.resolve()
    output = review / "native"
    executable = args.runtime.resolve()
    runtime_bytes = executable.read_bytes()
    expected_executable = "3e79b9e1f9ded16eaf121ce0ece89fe9ce1ef07687f7ca9d226d743542b83afa"
    assert sha(runtime_bytes) == expected_executable
    assembly = json.loads((output / "assembly.json").read_bytes())
    package = json.loads((carrier / assembly["package_path"]).read_bytes())
    assert sha((carrier / assembly["package_path"]).read_bytes()) == assembly["package_sha256"]
    old_bytes = args.prior_prepared.read_bytes()
    old = json.loads(old_bytes)
    prepared_path = output / "prepared.json"
    assert not prepared_path.exists()
    argv = [str(executable), "prepare", str(carrier), assembly["package_path"], str(prepared_path)]
    started_at = datetime.now(timezone.utc).isoformat()
    started = time.monotonic()
    proc = subprocess.run(argv, cwd=review.parent, capture_output=True, timeout=300)
    duration = time.monotonic() - started
    write(output / "prepare.stdout.json", proc.stdout)
    write(output / "prepare.stderr", proc.stderr)
    receipt = {
        "schema": "genesis-native-operation/v1", "operation": "prepare",
        "phase": "ACTUAL_R2_REVIEW_METADATA_WITH_THREE_PROCESS_BLOCKS",
        "started_at_utc": started_at, "completed_at_utc": datetime.now(timezone.utc).isoformat(),
        "argv": argv, "cwd": str(review.parent), "exit_code": proc.returncode,
        "duration_seconds": round(duration, 3), "executable_bytes": len(runtime_bytes),
        "executable_sha256": expected_executable,
        "stdout_bytes": len(proc.stdout), "stdout_sha256": sha(proc.stdout),
        "stderr_bytes": len(proc.stderr), "stderr_sha256": sha(proc.stderr),
        "candidate_written": prepared_path.exists(),
        "prior_candidate_id": old["candidate_id"], "prior_prepared_sha256": sha(old_bytes),
        "product_tests": "NOT_RUN", "runtime_binding": "NONE", "publication": "NOT_RUN",
        "consumer": "NOT_RUN", "native_admissions": 0,
    }
    if prepared_path.exists():
        prepared_bytes = prepared_path.read_bytes()
        prepared = json.loads(prepared_bytes)
        c = prepared["candidate"]
        receipt.update({"candidate_id": prepared["candidate_id"], "candidate_sha256": sha(prepared_bytes),
                        "candidate_bytes": len(prepared_bytes), "observed_head": c["observed_head"],
                        "source_revision": c["source_revision"], "entry_count": len(c["entries"]),
                        "observation_count": len(c["observations"]), "reference_count": len(c["references"]),
                        "criteria_count": len(c["criteria"]), "implementation": c["implementation"]})
    save(output / "prepare-receipt.json", receipt)
    assert proc.returncode == 0, f"prepare exit {proc.returncode}; exact stderr preserved"
    assert proc.stderr == b""
    assert json.loads(proc.stdout) == prepared
    prior = old["candidate"]
    assert c["repo_root"] == str(carrier)
    for field in ["observed_head", "source_revision", "implementation", "contract", "criteria", "roots", "required_artifact_keys"]:
        assert c[field] == prior[field], field
    assert c["transport"]["sha256"] == assembly["package_sha256"]
    previous_observations = {x["key"]: x for x in prior["observations"]}
    observations = {x["key"]: x for x in c["observations"]}
    assert len(observations) == assembly["expected_unique_observation_keys"]
    assert all(observations[key] == value for key, value in previous_observations.items())
    old_entries = {x["key"]: x for x in prior["entries"]}
    artifacts = {x["key"]: x for x in package["artifacts"]}
    cas = carrier / ".atlas/cas"
    results = []
    entries = []
    changed = set(assembly["modified_metadata_only"])
    for entry in c["entries"]:
        key = entry["key"]
        result_id = entry["artifact"]["result"]
        raw = (cas / result_id[:2] / result_id).read_bytes()
        record = json.loads(raw)
        assert record["kind"] == "ownership-result"
        body_id = record["body"]
        body = json.loads((cas / body_id[:2] / body_id).read_bytes())
        assert body["kind"] == "ownership-body"
        body_bytes = bytes(body["bytes"])
        expected = artifacts[key]["body"]
        assert len(body_bytes) == expected["byte_length"] and sha(body_bytes) == expected["sha256"]
        assert body_bytes == (carrier / "genesis-api" / expected["path"]).read_bytes()
        assert record["validity"] == artifacts[key]["validity"]
        before = old_entries[key]
        old_inputs = {x["key"]: x for x in before["inputs"]}
        new_inputs = {x["key"]: x for x in entry["inputs"]}
        assert all(new_inputs[k] == v for k, v in old_inputs.items())
        if key in changed:
            assert record["validity"] == "blocked"
            assert result_id != before["artifact"]["result"] and entry["inputs_id"] != before["inputs_id"]
            authority = json.loads(record["authority"]["basis"])
            assert authority["literal_original_tool_free_process_status"] == "HOLD"
            assert authority["operational_status"] == "HOLD"
        else:
            assert entry == before
        results.append({"key": key, "result_id": result_id, "cas_record_sha256": sha(raw), "record": record})
        entries.append({"key": key, "result_id": result_id, "prior_result_id": before["artifact"]["result"],
                        "validity": record["validity"], "body": body_id, "body_bytes": len(body_bytes),
                        "body_sha256": sha(body_bytes), "body_matches_frozen_bytes": True,
                        "input_count": len(entry["inputs"]), "inputs_id": entry["inputs_id"],
                        "original_inputs_preserved": len(old_inputs), "entry_unchanged": entry == before,
                        "new_input_count": len(new_inputs) - len(old_inputs)})
    verification = {
        "schema": "genesis.native.review-metadata-successor-verification.v1",
        "candidate_id": prepared["candidate_id"], "prior_candidate_id": old["candidate_id"],
        "entries": entries, "frozen_bodies_matching": len(entries),
        "unchanged_full_entries": sum(x["entry_unchanged"] for x in entries),
        "changed_metadata_entries_still_blocked": sum(x["validity"] == "blocked" for x in entries),
        "original_observations_preserved_exactly": len(previous_observations),
        "new_observations": [x for x in c["observations"] if x["key"] not in previous_observations],
        "file_observations": sum(k.startswith("file:") for k in observations),
        "membership_observations": sum(k.startswith("members:") for k in observations),
        "implementation_and_contract_unchanged": True, "criteria_count": len(c["criteria"]),
        "versions_returned_by_native_runtime_not_synthesized": True,
        "private_oracle_or_private_cas_read_by_root": False, "native_admissions": 0,
        "runtime_binding": "NONE", "publication": "NOT_RUN", "product_tests": "NOT_RUN",
        "scope": "Exact public record and input preservation in this isolated preparation. Not a full AC-05, reader, consumer, campaign or process qualification."
    }
    save(output / "public-cas-results.json", {"schema": "genesis-native-public-result-capture/v1",
         "candidate_id": prepared["candidate_id"], "private_oracle_content_included": False, "results": results})
    save(output / "verification.json", verification)
    print(json.dumps({k:receipt[k] for k in ["exit_code", "duration_seconds", "candidate_id", "entry_count", "observation_count", "criteria_count", "stderr_bytes"]}))
    print(json.dumps({k:verification[k] for k in ["frozen_bodies_matching", "unchanged_full_entries", "changed_metadata_entries_still_blocked", "original_observations_preserved_exactly", "native_admissions"]}))


if __name__ == "__main__":
    main()
