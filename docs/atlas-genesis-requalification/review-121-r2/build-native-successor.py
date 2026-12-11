#!/usr/bin/env python3
"""Assemble review metadata for an isolated, still-blocked native successor.

This is document assembly. It does not judge, waive a hold, invoke product tests,
create binding decisions, publish knowledge, or read reserved oracle content.
"""
import argparse
import copy
import hashlib
import json
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def dump(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
    if path.exists():
        raise FileExistsError(path)
    path.write_bytes(data)
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--carrier", type=Path, required=True)
    parser.add_argument("--review-directory", type=Path, required=True)
    parser.add_argument("--prior-prepared", type=Path, required=True)
    parser.add_argument("--original-packet", type=Path, required=True)
    args = parser.parse_args()
    carrier = args.carrier.resolve()
    review = args.review_directory.resolve()
    destination = review / "native"
    old_path = carrier / "genesis-api/native-package-pending-121.json"
    old_bytes = old_path.read_bytes()
    original = json.loads(old_bytes)
    prior = json.loads(args.prior_prepared.read_bytes())
    result = json.loads((review / "result.json").read_bytes())
    custody = json.loads((review / "custodian-verification.json").read_bytes())
    required = {"s1.api.schema-contracts", "s1.api.session-contract", "s1.api.surface-disposition"}
    assert set(custody["body_decisions"]) == required
    for key, pair in custody["body_decisions"].items():
        assert set(pair) == {"J1", "J2"}
        assert all(x["decision"] == "PASS" and x["operational"] == "HOLD" and x["literal_process"] == "HOLD" for x in pair.values())
        assert len({x["body_sha256"] for x in pair.values()}) == 1
    assert original["source_revision"] == prior["candidate"]["source_revision"]
    assert len(original["contract"]["criteria"]) == 50
    assert custody["native_admissions_created"] == 0
    assert custody["mandatory_body_corrections"] == custody["body_evidence_requests"] == []
    repo_prefix = "docs/atlas-genesis-requalification/review-121-r2"
    files = [
        "result.json", "custodian-verification.json", "custody-public-r2.json",
        "dispatch-receipt.json", "input/reconstruction.json", "input/reconstructed-reuse.md",
        "results/j1/review.md", "results/j1/decisions.json", "results/j1/read-receipt.json",
        "results/j2/review.md", "results/j2/decisions.json", "results/j2/read-receipt.json",
        "build-native-successor.py", "native-assembly-request.md",
    ]
    refs = {}
    for name in files:
        data = (review / name).read_bytes()
        target = carrier / repo_prefix / name
        if target.exists():
            assert target.read_bytes() == data, f"Frozen payload differs: {name}"
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        refs[name] = {"payload_path": f"{repo_prefix}/{name}", "sha256": digest(data)}
    packet_path = "docs/atlas-genesis-requalification/review-121/dispatch-packet.md"
    packet = args.original_packet.read_bytes()
    assert len(packet) == 592370
    assert digest(packet) == "7381d200e2e581baa93227a696955821115c40af84159bc78df680a4c56af664"
    packet_target = carrier / packet_path
    if packet_target.exists():
        assert packet_target.read_bytes() == packet
    else:
        packet_target.parent.mkdir(parents=True, exist_ok=True)
        packet_target.write_bytes(packet)
    refs["original-dispatch-packet"] = {"payload_path": packet_path, "sha256": digest(packet)}
    new_inputs = ["file:" + ref["payload_path"] for ref in refs.values()]
    package = copy.deepcopy(original)
    package["package_state"] = "NINE_API_L1_BODIES_WITH_ACTUAL_S1_121_R2_DOCUMENTARY_REVIEWS_AND_THREE_PROCESS_BLOCKS"
    package["known_limits"] = [
        "This is a nine-body API L1 preparation unit, not the full 69-body S1 population or its final global roots.",
        "Six previous documentary decisions are retained unchanged. The three new R2 pairs are favorable on body content but both retain operational and literal no-tool process HOLD.",
        "The three R2 results remain blocked. No prior blocked result or original pending receipt is edited or relabeled as admitted.",
        "The original 50-criterion contract and reserved oracle reference are unchanged; 21 documentary components do not discharge the full campaign contract.",
        "R2 used local file-read tools. A later archive commit is not a retroactive dispatch receipt. No binding or admission is authorized by R2.",
        "The original C carrier and membership scopes are retained. Its Git index/history is explicitly partial and is not a full checkout for the canonical guard.",
        "The verified Linux companion is pinned to R, not built from this review branch. Preparation is a CAS data operation, not a product test, reader proof, consumer result or publication.",
        "Every old preparation input remains present with its original source identity. Only the three affected entries receive additional current review metadata inputs.",
        "This package must not be published. Process disposition, exact native binding, independent consumer/reader work and remaining campaign obligations are still required.",
    ]
    modified = []
    untouched = []
    for artifact in package["artifacts"]:
        key = artifact["key"]
        before = next(x for x in original["artifacts"] if x["key"] == key)
        body_path = carrier / "genesis-api" / artifact["body"]["path"]
        data = body_path.read_bytes()
        assert len(data) == artifact["body"]["byte_length"] and digest(data) == artifact["body"]["sha256"]
        if key not in required:
            assert artifact == before
            untouched.append(key)
            continue
        assert artifact["validity"] == "blocked"
        assert all(x["body_sha256"] == artifact["body"]["sha256"] for x in custody["body_decisions"][key].values())
        authority = json.loads(artifact["authority"]["basis"])
        authority["previous_preparation_authority_preserved_as_record"] = before["authority"]
        authority["previous_semantic_references_preserved_as_historical"] = before["semantic_review_refs"]
        authority["documentary_review_state"] = "PAIRED_BODY_PASS_21_COMPONENTS_PROCESS_AND_OPERATIONAL_HOLD"
        authority["current_reviews"] = [refs["results/j1/review.md"], refs["results/j2/review.md"]]
        authority["current_semantic_reference_meaning"] = "ACTUAL_R2_BODY_DECISIONS_WITH_EXPLICIT_PROCESS_AND_OPERATIONAL_HOLDS_RESULT_BLOCKED"
        authority["current_result_ref"] = refs["result.json"]
        authority["metadata_assembly_request"] = refs["native-assembly-request.md"]
        authority["metadata_assembly_recipe"] = refs["build-native-successor.py"]
        authority["literal_original_tool_free_process_status"] = "HOLD"
        authority["operational_status"] = "HOLD"
        authority["dispatch_commit_before_review"] = "NOT_SUPPLIED_NO_RETROACTIVE_CLAIM"
        artifact["authority"]["basis"] = json.dumps(authority, ensure_ascii=False, separators=(",", ":"))
        previous_pending = "BLOCKING: actual current same-pair S1-121 documentary decision is pending; historical semantic reviews do not authorize this result."
        assert previous_pending in artifact["gaps"]
        artifact["gaps"] = [
            "Historical preparation blocker (now superseded only for body judgment): S1-121 current documentary decisions were pending; original candidate and receipts are preserved."
            if gap == previous_pending else gap for gap in artifact["gaps"]
        ]
        artifact["gaps"] += [
            "BLOCKING: both R2 judges retain HOLD for literal original no-tool process qualification; body PASS does not waive this hold.",
            "BLOCKING: R2 operational qualification and native admission remain HOLD; no exact binding decision or independent consumer success is provided here.",
            "R2 dispatch is identified by actual input hashes and delivery records; no prior commit-qualified dispatch is claimed, and a later archival commit does not retroact.",
        ]
        artifact["semantic_review_refs"] = [refs["results/j1/review.md"], refs["results/j2/review.md"]]
        artifact["recipe_ref"] = refs["build-native-successor.py"]
        artifact["input_keys"] = list(dict.fromkeys(artifact["input_keys"] + new_inputs))
        artifact["evidence"].append(json.dumps({
            "kind": "ACTUAL_S1_121_R2_DOCUMENTARY_REVIEW_WITH_PRESERVED_HOLDS",
            "result_ref": refs["result.json"], "custody_ref": refs["custodian-verification.json"],
            "review_refs": artifact["semantic_review_refs"],
            "prior_candidate": prior["candidate_id"],
            "body_unchanged": True, "runtime_admission": "NOT_ADMITTED",
            "scope": "Metadata-only successor; no semantic waiver, full campaign decision, native binding or publication."
        }, ensure_ascii=False, separators=(",", ":")))
        assert set(before["input_keys"]) <= set(artifact["input_keys"])
        for field in ["body", "source_refs", "build_dependencies", "navigation", "producer_request_ref", "producer_response_ref", "runtime_receipt_refs"]:
            assert artifact[field] == before[field], (key, field)
        modified.append(key)
    assert set(modified) == required and len(untouched) == 6
    assert package["contract"] == original["contract"]
    assert package["roots"] == original["roots"]
    target_rel = "genesis-api/native-package-review121-r2-blocked.json"
    package_bytes = dump(carrier / target_rel, package)
    dump(destination / "native-package-review121-r2-blocked.json", package)
    all_keys = set(k for a in package["artifacts"] for k in a["input_keys"])
    all_keys.add("file:" + package["protocol_ref"]["path"])
    manifest = {
        "schema": "genesis.native.review-metadata-successor-plan.v1",
        "prior_candidate_id": prior["candidate_id"],
        "original_package_sha256": digest(old_bytes),
        "package_path": target_rel, "package_sha256": digest(package_bytes), "package_bytes": len(package_bytes),
        "source_revision": package["source_revision"], "modified_metadata_only": modified,
        "unchanged_artifacts": untouched, "blocked_artifacts": modified,
        "body_changes": 0, "source_ref_changes": 0, "dependency_changes": 0,
        "original_input_keys_removed": 0, "new_payloads": list(refs.values()),
        "expected_unique_observation_keys": len(all_keys),
        "original_contract_criteria": len(package["contract"]["criteria"]),
        "original_contract_unchanged": True, "original_oracle_reference_unchanged": True,
        "producer_refs_preserved_because_bodies_unchanged": True,
        "native_prepare": "NOT_RUN_AT_ASSEMBLY", "native_binding": "NONE",
        "native_admissions": 0, "publication": "NOT_RUN", "product_tests": "NOT_RUN",
        "state": "BLOCKED_SUCCESSOR_INPUT_READY"
    }
    dump(destination / "assembly.json", manifest)
    print(json.dumps({k:manifest[k] for k in ["package_path", "package_bytes", "package_sha256", "expected_unique_observation_keys", "blocked_artifacts", "native_admissions"]}))


if __name__ == "__main__":
    main()
