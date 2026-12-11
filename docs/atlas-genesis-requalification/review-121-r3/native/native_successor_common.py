"""Mechanical, public-input-only support for the Review 121 R3 successor.

No function in this module traverses a repository, CAS, oracle index, or private
review directory. Exact approved public files are named below. Runtime execution
exists only in prepare-and-verify-native.py and is limited to one prepare call.
"""
from __future__ import annotations

import copy
import hashlib
import json
import os
import re
from pathlib import Path, PurePosixPath


ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "review121-r3-nativework"
R2 = ROOT / "review121-r2/native"
R3 = ROOT / "review121-r3"
CARRIER = ROOT / "runtime-review121-r3"
RUNTIME = ROOT / "evaluation-runtime/installed"
PREFIX = "docs/atlas-genesis-requalification/review-121-r3"
OLD_PACKAGE_REL = "genesis-api/native-package-review121-r2-blocked.json"
PACKAGE_REL = "genesis-api/native-package-review121-r3-documentary.json"
BASELINE_C = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
PRIOR_CANDIDATE = "876afe6972ca95f5c203e84e28868ec7514bbcc2f5510f0164ae9a80dc10dc81"
PRIOR_PACKAGE_SHA = "7986b06501944998d25cf7b8f226baf5f2934313e36507ad03a11c12516c2c29"
PRIOR_PREPARED_SHA = "84a108964baa8425f99a9467d0d333807ca94ba6b5327365aeed14da063f91e5"
PRIOR_ASSEMBLY_SHA = "1886fec9ea8cde5b9037ffa17505601f10b1b633dce030b28d2da9aa7fdcf9d2"
PRIOR_VERIFICATION_SHA = "02a2902ff0f0a0d772c63b56b20077a5ea014dafef407c73beab31a55d398b3a"
JUDGES = ["/root/gene10_custodian/review121_j1", "/root/gene10_custodian/review121_j2"]
SUBJECTS = {
    "s1.api.schema-contracts": (10075, "1206109b07417146217dedcdf90904f2df18efbad8b6a5dd48e5663d04fe9858"),
    "s1.api.session-contract": (7039, "ed01b806b845da757893e112a57cd0e8604c3daba81e58f86922ecf4c313d745"),
    "s1.api.surface-disposition": (11282, "76f690e740435f97754fabc330113fe0b435d971cb77e7db473d57b3ea628c07"),
}
CRITERIA = [
    "GO-A1", "GO-A2", "GO-A3", "GO-A4", "GO-A5", "GO-A6", "GO-A7",
    "QS-1", "QS-2", "QS-3", "QS-4", "QS-5", "QS-6", "CC-1", "CC-2", "CC-3", "CC-7",
    "GO-I1", "GO-I2", "GO-I7", "GO-I8",
]
PUBLIC_FILES = {
    "result.json": (58589, "ad29c968721c80930addfb80231d7d1fe15335211739bd54924f968f64141a6f"),
    "result.md": (8733, "12b48bdd2261a71f87b2bd85c411764e07c74eef47398fb0dcf080df03ec192d"),
    "coverage-verification.json": (2993, "80f98ed28db5c7459fce3f60400deba5802db2e1a031fd12687e7e3b9303fc2a"),
    "scan-final-results.json": (3760, "8a779a5419ad868b04dece30195ecf6c51fbf336ea2d5638c6ae06063822169c"),
    "j1/opinion-original.md": (36640, "90508373a92347ddbd07f6d9f0745e4de062adebd32bad53af9eca1cbc687bd7"),
    "j2/opinion-original.md": (30722, "d407c27e535dbca0f9f21a9154201d59b9de757c4e5ac8ece66c33fb0e3a7075"),
    "j2/supplement-addendum-original.md": (3311, "b149f81ed0d58cb88ed2887a6c08ad99c42bd76d56418faced9919df3089c09d"),
    "supplement-01/delivery-receipt.json": (4538, "295b5393430b5f35b6f8daeaf5bbce671d66396f08626a020d6041609bcbde1b"),
    "scan-initial-results.json": (3674, "87c86ba5d1de53a33ad8557c9ebbc919b10f55d4f0c3ac4aa029a1f4267b58a6"),
    "consumer-public-cases.json": (33282, "bcfeb4097dfaf6a02e8babc61b8f2dfb47055d7af2ac2620afc4e9517b471c16"),
    "delivery-receipt.json": (30935, "bf1430fcafdf45a06e67609679a3a5a93b7fe8aa31a1ee5991d8aefee22b79bc"),
    "dispatch-packet.md": (176612, "918ef2440031536f3c8c3c71d5a25bd80a2ed5b85f815e3b6f04683985682275"),
    "supplement-01/packet.md": (17840, "7c867c9b1946516eb2c815adf3e648f813b552ca1fe2fcfaa2921b368fe53f3b"),
    "supplement-01/manifest.json": (6385, "a2be89954a578f14fd90cf9708ef693359f15ad6f6b9f6854096e54d4d02802a"),
}
RECIPE_FILES = ["build-native-successor.py", "native_successor_common.py", "prepare-and-verify-native.py"]
RUNTIME_FILES = {
    "bin/bun": (91802480, "a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791"),
    "modules/atlas/scripts/genesis-native.ts": (3004, "18dc473b79c9bf986f07677bdba728d38490e0df36e6a39763f3765f422af3ce"),
    "modules/atlas/packages/adapter-io/src/genesis-native.ts": (12432, "07c8103ef3809ff6d91e8678fa4193e397706a93f7705fc990aaa29d32d44a84"),
    "modules/atlas/packages/adapter-io/src/genesis-native-format.ts": (13356, "fe68c090812df6c15fc2dab9d36ec79315e8198908bc7e8570859454da600e21"),
    "modules/atlas/packages/adapter-io/src/genesis-native-io.ts": (4162, "04d04c1ad64d5f8f916d5416df650d23e13aba997ad19baf78e6ec32e9397983"),
    "modules/atlas/packages/adapter-io/src/genesis-native-binding.ts": (5198, "ef424a0b5bdb9590f48b8b21b418de1aa033189578790c0bb93a92e1c1d38021"),
}
MUTABLE_ARTIFACT_FIELDS = {"authority", "validity", "gaps", "evidence", "input_keys", "recipe_ref", "semantic_review_refs"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def safe_path(path, *, cas=False):
    """Reject traversal, symlinks, private paths and ordinary CAS/Git reads."""
    path = Path(os.path.abspath(path))
    require(path.is_relative_to(ROOT), f"Path outside task workspace: {path}")
    rel = path.relative_to(ROOT)
    for part in rel.parts:
        lower = part.lower()
        require("private" not in lower and "oracle" not in lower, f"Reserved path rejected: {path}")
        require(part != ".git", f"Git path rejected: {path}")
        if not cas:
            require(part != ".atlas", f"CAS path rejected: {path}")
    probe = ROOT
    for part in rel.parts:
        probe /= part
        require(not probe.is_symlink(), f"Symlink path rejected: {probe}")
    return path


def relative_path(value):
    p = PurePosixPath(value)
    require(isinstance(value, str) and value == p.as_posix() and not p.is_absolute(), "Invalid relative path")
    require(all(x not in {".", "..", ""} for x in p.parts), "Path traversal rejected")
    return value


def read(path, expected_sha=None, expected_length=None):
    path = safe_path(path)
    data = path.read_bytes()
    if expected_sha is not None:
        require(sha(data) == expected_sha, f"SHA mismatch: {path}")
    if expected_length is not None:
        require(len(data) == expected_length, f"Byte-length mismatch: {path}")
    return data


def write_new(path, data):
    path = safe_path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as stream:
        stream.write(data)


def save_new(path, value):
    data = json_bytes(value)
    write_new(path, data)
    return data


def payload_ref(path, data):
    return {"payload_path": relative_path(path), "sha256": sha(data)}


def keyed(values, field="key"):
    result = {x[field]: x for x in values}
    require(len(result) == len(values), f"Duplicate {field}")
    return result


def load_baseline():
    package_raw = read(R2 / "native-package-review121-r2-blocked.json", PRIOR_PACKAGE_SHA, 812810)
    prepared_raw = read(R2 / "prepared.json", PRIOR_PREPARED_SHA, 550246)
    assembly_raw = read(R2 / "assembly.json", PRIOR_ASSEMBLY_SHA, 4431)
    package, prepared, assembly = [json.loads(x) for x in (package_raw, prepared_raw, assembly_raw)]
    verification = json.loads(read(R2 / "verification.json", PRIOR_VERIFICATION_SHA, 11497))
    require(prepared["candidate_id"] == PRIOR_CANDIDATE == verification["candidate_id"], "R2 candidate mismatch")
    require(assembly["package_sha256"] == PRIOR_PACKAGE_SHA, "R2 assembly/package mismatch")
    c = prepared["candidate"]
    require(package["source_revision"] == c["source_revision"] == BASELINE_C, "Source baseline mismatch")
    require(len(c["observations"]) == 688 and len(keyed(c["observations"])) == 688, "R2 observation count mismatch")
    require(len(package["artifacts"]) == len(c["entries"]) == 9, "Expected nine R2 artifacts")
    require(len(package["contract"]["criteria"]) == 50 and len(set(package["contract"]["criteria"])) == 50, "50-ID contract mismatch")
    require(c["criteria"] == package["contract"]["criteria"] + ["runtime-import-binding"], "Prepared 51-ID obligation set mismatch")
    require(verification["original_observations_preserved_exactly"] == 673 and len(verification["new_observations"]) == 15, "R2 preservation receipt mismatch")
    artifacts, entries, verified = keyed(package["artifacts"]), keyed(c["entries"]), keyed(verification["entries"])
    require(set(artifacts) == set(entries) == set(verified), "R2 artifact/entry key mismatch")
    for key, artifact in artifacts.items():
        old = verified[key]
        require(entries[key]["artifact"]["result"] == old["result_id"], f"R2 result ID mismatch: {key}")
        require(entries[key]["inputs_id"] == old["inputs_id"], f"R2 inputs ID mismatch: {key}")
        require(artifact["body"]["sha256"] == old["body_sha256"] and artifact["body"]["byte_length"] == old["body_bytes"], f"R2 body metadata mismatch: {key}")
        if key in SUBJECTS:
            require((old["body_bytes"], old["body_sha256"]) == SUBJECTS[key], f"Frozen R3 subject mismatch: {key}")
            require(artifact["validity"] == "blocked", f"R2 subject must remain blocked: {key}")
            basis = json.loads(artifact["authority"]["basis"])
            require(basis["literal_original_tool_free_process_status"] == basis["operational_status"] == "HOLD", f"R2 hold mismatch: {key}")
        else:
            require(old["entry_unchanged"] is True, f"Six-entry R2 identity mismatch: {key}")
    return package, prepared, verification, package_raw


def load_public_evidence():
    files = {name: read(R3 / name, digest, length) for name, (length, digest) in PUBLIC_FILES.items()}
    final = json.loads(files["result.json"])
    require(final["schema"] == "s1-r3-public-result/v1" and final["round_id"] == "S1-121-R3", "Wrong final result schema or round")
    require(final["state"] == "BOTH_DOCUMENTARY_REVIEWS_COMPLETE_OPERATIONAL_HOLD_PRESERVED", "Final result not complete")
    require(final["comparison_baseline"] == BASELINE_C, "Final result source baseline mismatch")
    require(final["criteria"] == CRITERIA and final["criterion_count_per_body"] == 21, "R3 documentary criteria mismatch")
    subjects = keyed(final["subjects"])
    require(set(subjects) == set(SUBJECTS), "Wrong final subject population")
    for key, expected in SUBJECTS.items():
        s = subjects[key]
        require((s["byte_length"], s["sha256"]) == expected, f"Final subject identity mismatch: {key}")
        require(s["exact_delimited_body_rehashed"] is True and s["matched_in_both_original_opinions"] is True, f"Incomplete custody identity: {key}")
    require([j["judge_id"] for j in final["judges"]] == JUDGES, "Actual judge pair mismatch")
    for judge in final["judges"]:
        ref = judge["original_opinion"]
        rel = ref["path"].removeprefix("review121-r3/")
        require(rel in files and ref["path"] == "review121-r3/" + rel, "Opinion path not on public allowlist")
        require(sha(files[rel]) == ref["sha256"] and len(files[rel]) == ref["byte_length"], "Original opinion identity mismatch")
        require(judge["documentary_cells"] == 63, "Expected 63 actual documentary cells per judge")
        require(judge["prospective_process_decision"] == "PASS_LIMITED_TO_OBSERVED_R3_DOCUMENTARY_REVIEW", "Prospective process result mismatch")
        require(judge["operational_and_campaign_decision"] == "HOLD", "Operational/campaign result must remain HOLD")
        require(judge["r2_historical_process_hold_preserved"] is True and judge["original_response_preserved_without_editorial_changes"] is True, "Original reports/holds not preserved")
        decisions = keyed(judge["documentary_body_decisions"])
        require(set(decisions) == set(SUBJECTS), "Judge subject population mismatch")
        for key, decision in decisions.items():
            require(decision["body_sha256"] == SUBJECTS[key][1] and decision["documentary_decision"] == "PASS", f"Actual body decision mismatch: {key}")
            require([r["criterion_id"] for r in decision["criteria"]] == CRITERIA, f"Judge criteria identity/order mismatch: {key}")
            require(all(r["decision"] == "PASS" and isinstance(r["public_evidence_and_reason_verbatim"], str) and r["public_evidence_and_reason_verbatim"].strip() for r in decision["criteria"]), f"Missing actual PASS or evidence: {key}")
    addendum = final["judges"][1]["supplement_addendum"]
    require(addendum["path"] == "review121-r3/j2/supplement-addendum-original.md", "Wrong J2 addendum path")
    require(sha(files["j2/supplement-addendum-original.md"]) == addendum["sha256"] and len(files["j2/supplement-addendum-original.md"]) == addendum["byte_length"], "J2 addendum identity mismatch")
    axes = final["consolidated_axes"]
    documentary = axes["documentary_sufficiency"]
    require(documentary["decision"] == "BOTH_PASS", "Consolidated documentary decision mismatch")
    require(documentary["body_decisions"] == {k: {"J1": "PASS", "J2": "PASS"} for k in SUBJECTS}, "Consolidated body decisions mismatch")
    require(documentary["open_mandatory_body_findings"] == documentary["open_documentary_evidence_requests"] == 0, "Open mandatory documentary items")
    process = axes["prospective_process"]
    require(process["decision"] == "BOTH_PASS_WITH_EXPLICIT_SCOPE_LIMITS" and process["historical_r2_holds_preserved"] is True, "Prospective process scope mismatch")
    require(all(process[k] is False for k in ["r2_retroactively_requalified", "host_payload_byte_attestation", "new_judge_context", "technical_context_isolation_claimed", "preproduction_oracle_chronology_reestablished"]), "Prospective process limitations changed")
    operations = axes["operational_and_campaign"]
    require(operations["decision"] == "HOLD_IN_THE_R3_EVIDENCE_SCOPE", "Operational/campaign scope mismatch")
    require(operations["native_binding_decision"] == "NOT_PRODUCED_BY_R3" and operations["native_publication"] == "NOT_AUTHORIZED_BY_R3", "Unexpected binding/publication claim")
    require(all(v is True for v in final["history_preserved"].values()), "Historical records not preserved")
    require(all(v is False for v in final["mutations"].values()), "Unexpected mutation in R3 closure")
    for ref in [final["main_freeze"]["packet"], final["supplement"], *final["custody_records"].values()]:
        name = ref["path"].removeprefix("review121-r3/")
        require(name in files and ref["path"] == "review121-r3/" + name, "Final public input not on released allowlist")
        require(sha(files[name]) == ref["sha256"] and len(files[name]) == ref["byte_length"], f"Final input hash mismatch: {name}")
    coverage = json.loads(files["coverage-verification.json"])
    require(coverage["body_identity_checks"] == final["subjects"] and coverage["required_criterion_ids"] == CRITERIA, "Coverage identity mismatch")
    require(coverage["total_documentary_cells"] == 126 and coverage["no_opinion_or_body_rewritten"] is True, "Coverage count or preservation mismatch")
    require([j["judge_id"] for j in coverage["judges"]] == JUDGES, "Coverage judge pair mismatch")
    for j in coverage["judges"]:
        require(j["decision_counts"] == {"PASS": 63, "FIX-FIRST": 0, "HOLD": 0, "REQUEST_EVIDENCE": 0}, "Coverage decision counts mismatch")
    for scan_name in ["scan-initial-results.json", "scan-final-results.json"]:
        scan = json.loads(files[scan_name])
        require(scan["state"] == "PUBLIC_ALLOWLIST_VERIFIED", "Public custody scan not released")
        for item in scan["files"]:
            name = item["path"].removeprefix("review121-r3/")
            if name in files:
                require(sha(files[name]) == item["sha256"] and len(files[name]) == item["byte_length"], f"Public scan/hash mismatch: {name}")
                require(item["reserved_formulations_found"] == item["full_reserved_carriers_found"] == 0, f"Unreleased public payload: {name}")
    return final, files


def verify_carrier(carrier, original, original_raw):
    carrier = safe_path(carrier)
    require(carrier == CARRIER and carrier.is_dir(), "Only the designated isolated R3 carrier is allowed")
    require(read(carrier / OLD_PACKAGE_REL, PRIOR_PACKAGE_SHA) == original_raw, "Opaque R2 package copy differs")
    for a in original["artifacts"]:
        read(carrier / "genesis-api" / relative_path(a["body"]["path"]), a["body"]["sha256"], a["body"]["byte_length"])
    return carrier


def verify_package_delta(package, original, new_keys):
    require(set(package) == set(original), "Top-level package fields changed")
    for field in original:
        if field not in {"package_state", "known_limits", "artifacts"}:
            require(package[field] == original[field], f"Frozen package field changed: {field}")
    require([a["key"] for a in package["artifacts"]] == [a["key"] for a in original["artifacts"]], "Artifact order changed")
    old = keyed(original["artifacts"])
    for artifact in package["artifacts"]:
        key, before = artifact["key"], old[artifact["key"]]
        if key not in SUBJECTS:
            require(artifact == before, f"One of six unchanged artifacts changed: {key}")
            continue
        require(set(artifact) == set(before), f"Artifact field set changed: {key}")
        for field in before:
            if field not in MUTABLE_ARTIFACT_FIELDS:
                require(artifact[field] == before[field], f"Frozen artifact field changed: {key}/{field}")
        require(artifact["validity"] == "supported", f"Wrong bounded documentary validity: {key}")
        require(artifact["input_keys"] == list(dict.fromkeys(before["input_keys"] + new_keys)), f"Input keys not append-only: {key}")
        require(artifact["evidence"][:len(before["evidence"])] == before["evidence"], f"Historical evidence changed: {key}")
        require(artifact["semantic_review_refs"][:len(before["semantic_review_refs"])] == before["semantic_review_refs"], f"R2 review refs changed: {key}")
        require(len(artifact["gaps"]) == len(before["gaps"]) + 2, f"Unexpected gap population: {key}")
        process_gap = "BLOCKING: both R2 judges retain HOLD for literal original no-tool process qualification; body PASS does not waive this hold."
        for prior_gap, gap in zip(before["gaps"], artifact["gaps"]):
            if prior_gap == process_gap:
                require(gap.startswith("Historical R2 process HOLD retained;") and gap.endswith(prior_gap), f"Historical process gap lost: {key}")
            else:
                require(gap == prior_gap, f"Execution/publication or other existing gap changed: {key}")
        require({k: v for k, v in artifact["authority"].items() if k != "basis"} == {k: v for k, v in before["authority"].items() if k != "basis"}, f"Authority scope changed: {key}")
        basis = json.loads(artifact["authority"]["basis"])
        require(basis["effective_validity_scope"] == "BOUNDED_SOURCE_DOCUMENTARY_ONLY", f"Validity scope mismatch: {key}")
        require(basis["operational_status"] == basis["campaign_status"] == "PENDING", f"Operational/campaign state promoted: {key}")
        require(basis["native_admissions"] == 0 and basis["native_admission_status"] == "NOT_ADMITTED", f"Admission claim in metadata: {key}")
        require(basis["prior_r2_authority_ref"]["reference"] == {"payload_path": OLD_PACKAGE_REL, "sha256": PRIOR_PACKAGE_SHA}, f"Prior R2 authority reference changed: {key}")
        require(basis["prior_r2_authority_ref"]["authority_basis_utf8_sha256"] == sha(before["authority"]["basis"].encode()), f"Prior authority content identity changed: {key}")
        old_basis = json.loads(before["authority"]["basis"])
        require(basis["prior_r2_process_record"] == {name: old_basis[name] for name in ["literal_original_tool_free_process_status", "operational_status", "dispatch_commit_before_review"]}, f"R2 process/operation record changed: {key}")


def runtime_pins():
    pins = []
    for relative, (length, digest) in RUNTIME_FILES.items():
        read(RUNTIME / relative, digest, length)
        pins.append({"relative_path": relative, "byte_length": length, "sha256": digest})
    return pins


def designated_cas_read(carrier, record_id, allowed_ids):
    """Read only a result returned by this candidate or an already-known body ID."""
    require(record_id in allowed_ids and re.fullmatch(r"[0-9a-f]{64}", record_id) is not None, "CAS ID not expressly designated")
    path = safe_path(Path(carrier) / ".atlas/cas" / record_id[:2] / record_id, cas=True)
    return path.read_bytes()
