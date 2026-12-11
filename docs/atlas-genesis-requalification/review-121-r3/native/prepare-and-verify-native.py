#!/usr/bin/env python3
"""Run one designated native prepare, then verify only its public results.

--run-once is the only runtime action and is guarded by an exclusive start
receipt. --verify-only never invokes runtime. There are no evaluation, publish,
binding, index/read, product-test, Git mutation or model calls in this script.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

from native_successor_common import (
    BASELINE_C, CARRIER, OLD_PACKAGE_REL, PACKAGE_REL, PREFIX,
    PRIOR_CANDIDATE, PRIOR_PACKAGE_SHA, PRIOR_PREPARED_SHA, R3, RECIPE_FILES,
    RUNTIME, RUNTIME_FILES, SUBJECTS, WORK, designated_cas_read, json_bytes,
    keyed, load_baseline, load_public_evidence, read, require, runtime_pins,
    safe_path, save_new, sha, verify_carrier, verify_package_delta, write_new,
)


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def preflight(output):
    original, prior, old_verification, original_raw = load_baseline()
    final, public_files = load_public_evidence()
    carrier = verify_carrier(CARRIER, original, original_raw)
    assembly_raw = read(output / "assembly.json")
    assembly = json.loads(assembly_raw)
    require(assembly["schema"] == "genesis.native.r3-documentary-successor-plan.v1", "Wrong assembly schema")
    require(assembly["prior_candidate_id"] == PRIOR_CANDIDATE and assembly["prior_prepared_sha256"] == PRIOR_PREPARED_SHA, "Prior candidate identity mismatch")
    require(assembly["original_package_sha256"] == PRIOR_PACKAGE_SHA and assembly["package_path"] == PACKAGE_REL, "Package lineage mismatch")
    require(assembly["modified_metadata_only"] == list(SUBJECTS) and len(assembly["unchanged_artifacts"]) == 6, "Wrong modification population")
    package_raw = read(carrier / PACKAGE_REL, assembly["package_sha256"], assembly["package_bytes"])
    require(read(output / Path(PACKAGE_REL).name) == package_raw, "Output/carrier package copies differ")
    package = json.loads(package_raw)
    refs = {}
    for payload in assembly["new_payloads"]:
        path = payload["payload_path"]
        require(path.startswith(PREFIX + "/") and path not in refs, "Duplicate or non-R3 payload destination")
        data = read(carrier / path, payload["sha256"], payload["byte_length"])
        refs[path] = payload
        local_name = path.removeprefix(PREFIX + "/")
        if local_name in public_files:
            require(data == public_files[local_name], f"Public R3 copy differs: {local_name}")
    for name in public_files:
        require(PREFIX + "/" + name in refs, f"Missing released R3 evidence input: {name}")
    for name in RECIPE_FILES:
        ref = refs[PREFIX + "/native/" + name]
        read(WORK / name, ref["sha256"], ref["byte_length"])
    expected_new_keys = ["file:" + p["payload_path"] for p in assembly["new_payloads"]] + ["file:" + OLD_PACKAGE_REL]
    require(assembly["new_input_keys"] == expected_new_keys, "New input list not tied to exact archived payloads")
    verify_package_delta(package, original, expected_new_keys)
    for a in package["artifacts"]:
        if a["key"] in SUBJECTS:
            basis = json.loads(a["authority"]["basis"])
            require(basis["r3_consolidated_axes_as_record"] == final["consolidated_axes"], "Effective metadata does not preserve actual final axes")
            require(basis["applicable_documentary_criteria"] == final["criteria"], "Documentary criteria changed")
            require(basis["current_result_ref"] == assembly["actual_final_result_ref"], "Effective metadata points to another final result")
    pins = runtime_pins()
    return original, prior, old_verification, original_raw, assembly, package, pins, sha(assembly_raw)


def run_once(output, prior, assembly, pins, assembly_sha, source_revision):
    prepared_path = output / "prepared.json"
    for name in ["prepared.json", "prepare-started.json", "prepare.stdout.json", "prepare.stderr", "prepare-receipt.json", "verification.json", "public-cas-results.json"]:
        require(not (output / name).exists(), f"One-shot operation already started or output exists: {name}")
    argv = [str(RUNTIME / "bin/bun"), str(RUNTIME / "modules/atlas/scripts/genesis-native.ts"), "prepare", str(CARRIER), PACKAGE_REL, str(prepared_path)]
    started_at = utc_now()
    start = {
        "schema": "genesis.native.r3-prepare-started.v1", "operation": "prepare",
        "started_at_utc": started_at, "argv": argv, "cwd": str(RUNTIME),
        "assembly_sha256": assembly_sha, "package_sha256": assembly["package_sha256"],
        "prior_candidate_id": PRIOR_CANDIDATE, "one_shot_no_automatic_retry": True,
    }
    save_new(output / "prepare-started.json", start)
    then = time.monotonic()
    stdout, stderr, exit_code, failure = b"", b"", None, None
    try:
        proc = subprocess.run(argv, cwd=RUNTIME, capture_output=True, timeout=300, check=False)
        stdout, stderr, exit_code = proc.stdout, proc.stderr, proc.returncode
    except subprocess.TimeoutExpired as exc:
        stdout = exc.stdout or b""
        stderr = exc.stderr or b""
        failure = "PREPARE_TIMEOUT_AFTER_300_SECONDS_NO_RETRY"
    except OSError as exc:
        failure = f"PREPARE_INVOCATION_FAILED_NO_RETRY: {exc}"
    duration = round(time.monotonic() - then, 3)
    write_new(output / "prepare.stdout.json", stdout)
    write_new(output / "prepare.stderr", stderr)
    receipt = {
        "schema": "genesis-native-operation/v1", "operation": "prepare",
        "phase": "FINAL_R3_BOUNDED_DOCUMENTARY_METADATA_OPERATIONS_AND_CAMPAIGN_PENDING",
        "started_at_utc": started_at, "completed_at_utc": utc_now(), "duration_seconds": duration,
        "argv": argv, "cwd": str(RUNTIME), "exit_code": exit_code, "invocation_failure": failure,
        "runtime_source_revision_asserted_by_caller": source_revision,
        "runtime_files_rechecked": pins,
        "assembly_sha256": assembly_sha, "package_sha256": assembly["package_sha256"],
        "prior_candidate_id": prior["candidate_id"], "prior_prepared_sha256": PRIOR_PREPARED_SHA,
        "stdout_bytes": len(stdout), "stdout_sha256": sha(stdout),
        "stderr_bytes": len(stderr), "stderr_sha256": sha(stderr),
        "candidate_written": prepared_path.exists(), "native_admissions_created": 0,
        "product_tests": "NOT_RUN", "runtime_binding": "NONE", "evaluation": "NOT_RUN",
        "publication": "NOT_RUN", "activation": "NOT_RUN", "consumer": "NOT_RUN",
    }
    if prepared_path.exists():
        raw = read(prepared_path)
        receipt.update({"prepared_bytes": len(raw), "prepared_sha256": sha(raw)})
        try:
            candidate = json.loads(raw)
            receipt["candidate_id"] = candidate.get("candidate_id")
        except (ValueError, TypeError):
            receipt["candidate_parse_error"] = True
    save_new(output / "prepare-receipt.json", receipt)
    require(failure is None and exit_code == 0, f"Prepare failed; exact output preserved; no retry: {failure or exit_code}")
    require(stderr == b"", "Prepare wrote stderr; exact stderr preserved")


def verify(output, original, prior, old_verification, original_raw, assembly, package, pins, assembly_sha):
    receipt = json.loads(read(output / "prepare-receipt.json"))
    require(receipt["operation"] == "prepare" and receipt["exit_code"] == 0 and receipt["invocation_failure"] is None, "No successful recorded prepare")
    require(receipt["assembly_sha256"] == assembly_sha and receipt["package_sha256"] == assembly["package_sha256"], "Prepare receipt input identity mismatch")
    require(receipt["runtime_files_rechecked"] == pins, "Runtime source/binary identity drift")
    expected_argv = [str(RUNTIME / "bin/bun"), str(RUNTIME / "modules/atlas/scripts/genesis-native.ts"), "prepare", str(CARRIER), PACKAGE_REL, str(output / "prepared.json")]
    require(receipt["argv"] == expected_argv and receipt["cwd"] == str(RUNTIME), "Recorded operation was not the designated prepare")
    stdout = read(output / "prepare.stdout.json", receipt["stdout_sha256"], receipt["stdout_bytes"])
    require(read(output / "prepare.stderr", receipt["stderr_sha256"], receipt["stderr_bytes"]) == b"", "Prepare stderr is not empty")
    prepared_raw = read(output / "prepared.json", receipt["prepared_sha256"], receipt["prepared_bytes"])
    prepared = json.loads(prepared_raw)
    require(prepared == json.loads(stdout), "Native stdout/prepared output differ")
    require(prepared["schema"] == "genesis-native-prepared/v1", "Wrong native prepared schema")
    require(prepared["candidate_id"] == receipt["candidate_id"] and prepared["candidate_id"] != PRIOR_CANDIDATE, "Candidate not fresh or receipt mismatch")
    c, old = prepared["candidate"], prior["candidate"]
    require(c["repo_root"] == str(CARRIER), "Wrong native carrier")
    for field in ["kind", "version", "observed_head", "source_revision", "scope", "session", "reference_commit_verification", "implementation", "contract", "criteria", "roots", "required_artifact_keys"]:
        require(c[field] == old[field], f"Frozen native candidate field changed: {field}")
    require(c["source_revision"] == c["observed_head"] == BASELINE_C, "Carrier source identity mismatch")
    require(c["transport"]["path"] == PACKAGE_REL and c["transport"]["sha256"] == assembly["package_sha256"], "Native transport mismatch")
    observations, previous = keyed(c["observations"]), keyed(old["observations"])
    require(len(observations) == assembly["expected_unique_observation_keys"], "Native observation count mismatch")
    require([o for o in c["observations"] if o["key"] in previous] == old["observations"], "Old observations/versions/order changed")
    new_keys = set(assembly["new_input_keys"]) - set(previous)
    require(set(observations) - set(previous) == new_keys, "Unexpected or missing new observations")
    payloads = {"file:" + p["payload_path"]: p for p in assembly["new_payloads"]}
    payloads["file:" + OLD_PACKAGE_REL] = {"sha256": PRIOR_PACKAGE_SHA}
    for key in new_keys:
        require(observations[key]["sha256"] == payloads[key]["sha256"], f"Observed public payload bytes differ: {key}")
    # References are compared as metadata only; no reference body, contract or oracle is opened.
    oracle_ref = original["contract"]["oracle_ref"]
    old_oracle = [r for r in old["references"] if r["reference"] == oracle_ref]
    new_oracle = [r for r in c["references"] if r["reference"] == oracle_ref]
    require(len(old_oracle) == 1 and new_oracle == old_oracle, "Opaque oracle reference identity changed")
    old_entries, artifacts, old_bodies = keyed(old["entries"]), keyed(package["artifacts"]), keyed(old_verification["entries"])
    entries_by_key = keyed(c["entries"])
    require(list(entries_by_key) == list(old_entries) == list(artifacts), "Native artifact set/order changed")
    allowed_results = {e["artifact"]["result"] for e in c["entries"]}
    allowed_bodies = {e["body"] for e in old_verification["entries"]}
    require(len(allowed_results) == 9, "Unexpected repeated native result IDs")
    entries, results = [], []
    for entry in c["entries"]:
        key = entry["key"]
        before, artifact, body_id = old_entries[key], artifacts[key], old_bodies[key]["body"]
        result_id = entry["artifact"]["result"]
        require({k: v for k, v in entry["artifact"].items() if k != "result"} == {k: v for k, v in before["artifact"].items() if k != "result"}, f"Native artifact identity changed: {key}")
        require(entry["dependencies"] == before["dependencies"], f"Native build dependencies changed: {key}")
        previous_inputs, inputs = keyed(before["inputs"]), keyed(entry["inputs"])
        require([i for i in entry["inputs"] if i["key"] in previous_inputs] == before["inputs"], f"Original input keys/versions/order changed: {key}")
        expected_input_keys = list(dict.fromkeys(artifact["input_keys"] + ["file:" + package["protocol_ref"].get("payload_path", package["protocol_ref"].get("path"))]))
        require(list(inputs) == expected_input_keys, f"Native input population mismatch: {key}")
        require(all(i["version"] == observations[i["key"]]["version"] for i in entry["inputs"]), f"Entry/observation versions differ: {key}")
        if key in SUBJECTS:
            require(result_id != before["artifact"]["result"] and entry["inputs_id"] != before["inputs_id"], f"No fresh metadata/input identity: {key}")
        else:
            require(entry == before, f"One of six unchanged native entries changed: {key}")
        raw = designated_cas_read(CARRIER, result_id, allowed_results)
        record = json.loads(raw)
        expected_result = {"kind": "ownership-result", "version": 1, "body": body_id, "authority": artifact["authority"], "validity": artifact["validity"], "gaps": artifact["gaps"], "evidence": artifact["evidence"]}
        require(record == expected_result, f"Native result differs from approved package metadata: {key}")
        # The body ID must equal the already-public, hash-pinned R2 verification ID.
        body_raw = designated_cas_read(CARRIER, body_id, allowed_bodies)
        body = json.loads(body_raw)
        require(set(body) == {"kind", "version", "bytes"} and body["kind"] == "ownership-body" and body["version"] == 1, f"Wrong public body record: {key}")
        body_bytes = bytes(body["bytes"])
        require(len(body_bytes) == artifact["body"]["byte_length"] and sha(body_bytes) == artifact["body"]["sha256"], f"Frozen body content changed: {key}")
        require(body_bytes == read(CARRIER / "genesis-api" / artifact["body"]["path"]), f"CAS/file body bytes differ: {key}")
        results.append({"key": key, "result_id": result_id, "cas_record_sha256": sha(raw), "record": record})
        entries.append({"key": key, "result_id": result_id, "prior_result_id": before["artifact"]["result"], "validity": record["validity"], "body": body_id, "body_bytes": len(body_bytes), "body_sha256": sha(body_bytes), "body_matches_frozen_bytes": True, "input_count": len(entry["inputs"]), "inputs_id": entry["inputs_id"], "original_inputs_preserved": len(previous_inputs), "new_input_count": len(inputs) - len(previous_inputs), "entry_unchanged": entry == before})
    verify_carrier(CARRIER, original, original_raw)
    load_baseline()
    load_public_evidence()
    verification = {
        "schema": "genesis.native.r3-documentary-successor-verification.v1",
        "candidate_id": prepared["candidate_id"], "prior_candidate_id": PRIOR_CANDIDATE,
        "package_sha256": assembly["package_sha256"], "prepared_sha256": sha(prepared_raw),
        "entries": entries, "frozen_bodies_matching": 9,
        "unchanged_full_entries": sum(e["entry_unchanged"] for e in entries),
        "changed_bounded_documentary_entries": len(SUBJECTS),
        "prior_observations_preserved_exactly": len(previous),
        "new_observations": [o for o in c["observations"] if o["key"] not in previous],
        "file_observations": sum(k.startswith("file:") for k in observations),
        "membership_observations": sum(k.startswith("members:") for k in observations),
        "source_refs_roots_dependencies_unchanged": True,
        "original_contract_criteria": 50, "prepared_obligation_criteria": len(c["criteria"]),
        "original_contract_and_opaque_oracle_reference_unchanged": True,
        "r2_original_package_candidate_receipts_and_holds_unchanged": True,
        "implementation_unchanged_and_runtime_source_hashes_rechecked": True,
        "versions_returned_by_native_runtime_not_synthesized": True,
        "cas_reads_limited_to_candidate_public_result_ids_and_known_public_body_ids": True,
        "cas_result_records_read": 9, "cas_body_records_read": 9,
        "private_oracle_content_read_by_verifier": False,
        "effective_validity_scope": "BOUNDED_SOURCE_DOCUMENTARY_ONLY",
        "operational_status": "PENDING", "campaign_status": "PENDING",
        "native_admissions": 0, "runtime_binding": "NONE", "evaluation": "NOT_RUN",
        "publication": "NOT_RUN", "activation": "NOT_RUN", "product_tests": "NOT_RUN", "consumer": "NOT_RUN",
        "scope": "Mechanical public native result/body/input preservation only. No semantic vote, 51-ID qualification, reader/consumer success, campaign result or admission is supplied.",
    }
    require(verification["unchanged_full_entries"] == 6, "Expected six exact unchanged entries")
    capture = {"schema": "genesis-native-public-result-capture/v1", "candidate_id": prepared["candidate_id"], "private_oracle_content_included": False, "results": results}
    for name, value in [("public-cas-results.json", capture), ("verification.json", verification)]:
        path = output / name
        data = json_bytes(value)
        if path.exists():
            require(read(path) == data, f"Refusing to replace existing verification output: {name}")
        else:
            write_new(path, data)
    return verification


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-directory", type=Path, default=R3 / "native")
    parser.add_argument("--runtime-source-revision", help="Optional exact R Git revision asserted by caller; bytes are independently pinned, no Git command is run")
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--run-once", action="store_true")
    action.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    output = safe_path(args.output_directory)
    require(output.is_relative_to(R3) or output.is_relative_to(WORK), "Output outside the public R3 review/work directory")
    require(output.is_dir(), "Assemble first; output directory does not exist")
    original, prior, old_verification, original_raw, assembly, package, pins, assembly_sha = preflight(output)
    if args.run_once:
        run_once(output, prior, assembly, pins, assembly_sha, args.runtime_source_revision)
    try:
        verification = verify(output, original, prior, old_verification, original_raw, assembly, package, pins, assembly_sha)
    except Exception as exc:
        failure = output / "verification-failure.json"
        if not failure.exists():
            save_new(failure, {"schema": "genesis.native.r3-verification-failure.v1", "recorded_at_utc": utc_now(), "error_type": type(exc).__name__, "error": str(exc), "runtime_retried": False, "verification_success_claimed": False})
        raise
    print(json.dumps({k: verification[k] for k in ["candidate_id", "frozen_bodies_matching", "unchanged_full_entries", "changed_bounded_documentary_entries", "prior_observations_preserved_exactly", "prepared_obligation_criteria", "native_admissions", "operational_status", "campaign_status"]}))


if __name__ == "__main__":
    main()
