#!/usr/bin/env python3
"""Assemble a new bounded-documentary R3 native package from approved finals.

Default operation validates approved public R2/R3 files only. --write explicitly
creates the new package and public payloads in the designated isolated carrier.
This script cannot execute runtime, Git, tests, binding, evaluation or publication.
"""
from __future__ import annotations

import argparse
import copy
import json
from pathlib import Path

from native_successor_common import (
    BASELINE_C, CARRIER, CRITERIA, OLD_PACKAGE_REL, PACKAGE_REL, PREFIX,
    PRIOR_CANDIDATE, PRIOR_PACKAGE_SHA, PRIOR_PREPARED_SHA, R3, RECIPE_FILES,
    ROOT, SUBJECTS, WORK, compact, json_bytes, keyed, load_baseline,
    load_public_evidence, payload_ref, read, require, safe_path, save_new, sha,
    verify_carrier, verify_package_delta, write_new,
)


def make_package(original, prior, final, files, request=None):
    payloads = {f"{PREFIX}/{name}": data for name, data in files.items()}
    refs = {name: payload_ref(f"{PREFIX}/{name}", data) for name, data in files.items()}
    for name in RECIPE_FILES:
        data = read(WORK / name)
        payloads[f"{PREFIX}/native/{name}"] = data
        refs["recipe/" + name] = payload_ref(f"{PREFIX}/native/{name}", data)
    if request is not None:
        data = read(request)
        payloads[f"{PREFIX}/native/assembly-request.md"] = data
        refs["assembly-request"] = payload_ref(f"{PREFIX}/native/assembly-request.md", data)
    refs["prior-r2-package"] = {"payload_path": OLD_PACKAGE_REL, "sha256": PRIOR_PACKAGE_SHA}
    new_keys = ["file:" + ref["payload_path"] for ref in refs.values()]
    package = copy.deepcopy(original)
    package["package_state"] = "NINE_API_L1_BODIES_WITH_FINAL_R3_BOUNDED_DOCUMENTARY_SUPPORT_OPERATIONS_AND_CAMPAIGN_PENDING"
    package["known_limits"] = [
        "This remains the nine-body API L1 preparation unit, with the original roots and source baseline C; it is not the full 69-body S1 population.",
        "Six original artifact records are unchanged. Only Schema, Session and Surface metadata receives the actual final R3 documentary decisions.",
        "Supported validity on the three new results is limited to bounded source-documentary support for the 21 R3 criteria; no operational or campaign PASS is supplied.",
        "Both actual judges limited prospective process PASS to the observed R3 documentary review. R2 original reports and literal process HOLD remain unchanged in the prior package and evidence.",
        "R3 supplies no host message byte attestation, new judge context, technical context isolation, or reestablished pre-production oracle chronology.",
        "All original input keys and source references remain; all 688 prior native observations must be retained with their exact returned versions.",
        "The original 50-ID contract, opaque reserved oracle reference and native 51-ID obligation set are unchanged; these documentary decisions do not discharge that obligation set.",
        "Preparation is a CAS data operation. Native admission remains zero; independent applicable evaluation, reader/consumer work, CI and campaign obligations remain pending.",
        "No binding, legacy publish, evaluation run, activation, merge or product test is performed by this assembly or its separate prepare script.",
        "The carrier retains its original partial Git history and membership scopes. The installed unbundled R implementation is independently pinned; the carrier is not made into a full product checkout.",
    ]
    old_entries = keyed(prior["candidate"]["entries"])
    current_reviews = [refs["j1/opinion-original.md"], refs["j2/opinion-original.md"], refs["j2/supplement-addendum-original.md"]]
    for artifact in package["artifacts"]:
        key = artifact["key"]
        if key not in SUBJECTS:
            continue
        before = next(a for a in original["artifacts"] if a["key"] == key)
        previous_basis = json.loads(before["authority"]["basis"])
        prior_authority_ref = {
            "reference": refs["prior-r2-package"],
            "selector": {"artifact_key": key, "field": "authority"},
            "authority_basis_utf8_sha256": sha(before["authority"]["basis"].encode("utf-8")),
            "prior_candidate_id": PRIOR_CANDIDATE,
            "prior_native_result_id": old_entries[key]["artifact"]["result"],
            "prior_validity": before["validity"],
        }
        basis = {
            "kind": "BOUNDED_CURRENT_SOURCE_DOCUMENTARY_REQUALIFICATION_R3",
            "current_source_baseline": BASELINE_C,
            "body_source": previous_basis["body_source"],
            "body_sha256": artifact["body"]["sha256"],
            "effective_validity_scope": "BOUNDED_SOURCE_DOCUMENTARY_ONLY",
            "documentary_review_state": "ACTUAL_SAME_PAIR_FINAL_R3_BODY_PASS",
            "applicable_documentary_criteria": CRITERIA,
            "current_reviews": current_reviews,
            "current_semantic_reference_meaning": "ACTUAL_FINAL_R3_DOCUMENTARY_DECISIONS; RETAINED_R2_REFERENCES_ARE_HISTORICAL",
            "current_result_ref": refs["result.json"],
            "r3_consolidated_axes_as_record": final["consolidated_axes"],
            "r3_process_decisions_as_record": [{"judge_id": j["judge_id"], "decision": j["prospective_process_decision"]} for j in final["judges"]],
            "operational_status": "PENDING",
            "campaign_status": "PENDING",
            "r3_operational_and_campaign_decision": final["consolidated_axes"]["operational_and_campaign"]["decision"],
            "retained_operational_and_campaign_obligations": final["maintained_obligations"],
            "operational_scope_note": final["operational_scope_note"],
            "prior_r2_authority_ref": prior_authority_ref,
            "prior_r2_process_record": {name: previous_basis[name] for name in ["literal_original_tool_free_process_status", "operational_status", "dispatch_commit_before_review"]},
            "prior_r2_semantic_review_refs": before["semantic_review_refs"],
            "prior_r2_recipe_ref": before["recipe_ref"],
            "metadata_assembly_recipe": refs["recipe/build-native-successor.py"],
            "metadata_assembly_recipe_dependencies": [refs["recipe/native_successor_common.py"], refs["recipe/prepare-and-verify-native.py"]],
            "native_admission_status": "NOT_ADMITTED",
            "native_admissions": 0,
            "scope_limit": "Bounded documentary support only. No operational, campaign, native admission, publication, production freshness or reader/consumer acceptance is conferred.",
        }
        if request is not None:
            basis["metadata_assembly_request"] = refs["assembly-request"]
        artifact["authority"] = {**before["authority"], "basis": compact(basis)}
        artifact["validity"] = "supported"
        historical_process_gap = "BLOCKING: both R2 judges retain HOLD for literal original no-tool process qualification; body PASS does not waive this hold."
        artifact["gaps"] = [
            "Historical R2 process HOLD retained; the R3 prospective process disposition recorded "
            + final["recorded_at_utc"] + " applies only to R3. Original R2 gap: " + gap
            if gap == historical_process_gap else gap
            for gap in before["gaps"]
        ] + [
            "R3 current support is bounded source-documentary support for the 21 specified criteria; operational qualification, native admission and campaign obligations remain pending.",
            "R3 prospective process PASS applies only to the observed R3 documentary review. It does not retroactively qualify R2 or attest host payload bytes, context isolation or original oracle chronology.",
        ]
        artifact["semantic_review_refs"] = before["semantic_review_refs"] + copy.deepcopy(current_reviews)
        artifact["recipe_ref"] = refs["recipe/build-native-successor.py"]
        artifact["input_keys"] = list(dict.fromkeys(before["input_keys"] + new_keys))
        artifact["evidence"].append(compact({
            "kind": "ACTUAL_S1_121_R3_FINAL_DOCUMENTARY_METADATA_SUCCESSOR",
            "result_ref": refs["result.json"], "coverage_ref": refs["coverage-verification.json"],
            "custody_scan_ref": refs["scan-final-results.json"], "original_opinion_refs": current_reviews,
            "prior_r2_authority_ref": prior_authority_ref,
            "body_unchanged": True, "runtime_admission": "NOT_ADMITTED", "native_admissions": 0,
            "scope": "Metadata-only successor for bounded source-documentary support; operational and campaign obligations remain pending.",
        }))
    verify_package_delta(package, original, new_keys)
    return package, payloads, refs, new_keys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--carrier", type=Path, help="Optional for read-only evidence validation; required with --write")
    parser.add_argument("--output-directory", type=Path, default=R3 / "native")
    parser.add_argument("--assembly-request", type=Path, help="Optional root-authored public assembly request, archived byte-for-byte")
    parser.add_argument("--write", action="store_true", help="Explicitly write the new metadata package; never executes runtime")
    args = parser.parse_args()
    original, prior, _, original_raw = load_baseline()
    final, files = load_public_evidence()
    package, payloads, refs, new_keys = make_package(original, prior, final, files, args.assembly_request)
    package_raw = json_bytes(package)
    all_keys = set(k for a in package["artifacts"] for k in a["input_keys"])
    protocol = package["protocol_ref"]
    all_keys.add("file:" + protocol.get("payload_path", protocol.get("path")))
    prior_keys = {o["key"] for o in prior["candidate"]["observations"]}
    require(prior_keys <= all_keys, "A prior observation key would be removed")
    membership_scopes = [key.removeprefix("members:").rstrip("/") for key in prior_keys if key.startswith("members:")]
    for path in [*payloads, PACKAGE_REL]:
        require(not any(scope in {"", "."} or path == scope or path.startswith(scope + "/") for scope in membership_scopes), f"New payload would change an old membership scope: {path}")
    if args.carrier is not None:
        verify_carrier(args.carrier, original, original_raw)
    output = safe_path(args.output_directory)
    require(output.is_relative_to(R3) or output.is_relative_to(WORK), "Output must be in the public R3 review or assembly work directory")
    manifest = {
        "schema": "genesis.native.r3-documentary-successor-plan.v1",
        "prior_candidate_id": PRIOR_CANDIDATE,
        "prior_prepared_sha256": PRIOR_PREPARED_SHA,
        "original_package_sha256": PRIOR_PACKAGE_SHA,
        "package_path": PACKAGE_REL, "package_sha256": sha(package_raw), "package_bytes": len(package_raw),
        "source_revision": BASELINE_C,
        "modified_metadata_only": list(SUBJECTS),
        "unchanged_artifacts": [a["key"] for a in original["artifacts"] if a["key"] not in SUBJECTS],
        "effective_validity_scope": "BOUNDED_SOURCE_DOCUMENTARY_ONLY",
        "operational_status": "PENDING", "campaign_status": "PENDING",
        "new_payloads": [{**payload_ref(path, data), "byte_length": len(data)} for path, data in payloads.items()],
        "preserved_prior_r2_package_ref": refs["prior-r2-package"],
        "new_input_keys": new_keys,
        "expected_unique_observation_keys": len(all_keys),
        "prior_observations_to_preserve_exactly": 688,
        "body_changes": 0, "source_ref_changes": 0, "dependency_changes": 0, "original_input_keys_removed": 0,
        "original_contract_criteria": 50, "prepared_obligation_criteria": 51,
        "original_contract_unchanged": True, "original_oracle_reference_unchanged": True,
        "r2_original_reports_and_process_holds_unchanged": True,
        "actual_final_result_ref": refs["result.json"],
        "runtime_prepare": "NOT_RUN_AT_ASSEMBLY", "native_binding": "NONE", "native_admissions": 0,
        "evaluation": "NOT_RUN", "publication": "NOT_RUN", "activation": "NOT_RUN", "product_tests": "NOT_RUN",
        "state": "BOUNDED_DOCUMENTARY_SUCCESSOR_INPUT_READY_OPERATIONS_AND_CAMPAIGN_PENDING",
    }
    if not args.write:
        print(json.dumps({"mode": "READ_ONLY_VALIDATION", "actual_final_result_sha256": refs["result.json"]["sha256"], "documentary_cells_checked": 126, "prior_candidate_id": PRIOR_CANDIDATE, "planned_observations": len(all_keys), "carrier_read": args.carrier is not None, "files_written": 0, "runtime_executed": False}))
        return
    require(args.carrier is not None, "--carrier is required for --write")
    carrier = verify_carrier(args.carrier, original, original_raw)
    writes = {carrier / rel: data for rel, data in payloads.items()}
    writes[carrier / PACKAGE_REL] = package_raw
    writes[output / Path(PACKAGE_REL).name] = package_raw
    writes[output / "assembly.json"] = json_bytes(manifest)
    # Validate every destination before any mutation; existing outputs are never overwritten.
    for path in writes:
        require(not safe_path(path).exists(), f"Refusing to overwrite: {path}")
    write_new(output / "assembly-started.json", json_bytes({"schema": "genesis.native.r3-assembly-started.v1", "prior_candidate_id": PRIOR_CANDIDATE, "package_sha256": sha(package_raw), "explicit_write_requested": True}))
    for path, data in writes.items():
        write_new(path, data)
    verify_carrier(carrier, original, original_raw)
    load_baseline()
    load_public_evidence()
    print(json.dumps({"package_path": PACKAGE_REL, "package_sha256": sha(package_raw), "package_bytes": len(package_raw), "expected_unique_observation_keys": len(all_keys), "unchanged_artifacts": 6, "metadata_only_artifacts": 3, "native_admissions": 0, "runtime_executed": False}))


if __name__ == "__main__":
    main()
