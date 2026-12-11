#!/usr/bin/env python3
"""Verify already returned public evaluation records; never invoke a runtime."""
import hashlib
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
OUT = BASE / "review121-evaluation"
ROOT = BASE / "runtime-review121-evaluation"


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def load(path):
    return json.loads(path.read_bytes())


def save(name, value):
    with (OUT / name).open("xb") as stream:
        stream.write((json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode())


def main():
    raw = (OUT / "prepared.json").read_bytes()
    prepared = json.loads(raw)
    receipt = load(OUT / "prepare-receipt.json")
    stdout = (OUT / "prepare.stdout.json").read_bytes()
    assert receipt["exit_code"] == 0 and (OUT / "prepare.stderr").read_bytes() == b""
    assert sha(stdout) == receipt["stdout_sha256"] and prepared == json.loads(stdout)
    assert prepared["schema"] == "genesis-native-prepared/v2"
    prior_raw = (BASE / "review121-r3/native/prepared.json").read_bytes()
    assert sha(prior_raw) == "8fabb219474d4b7398f9a04cd0f3bc2b98ec827afb504acad3ca448c701db9f6"
    prior = json.loads(prior_raw)
    c, old = prepared["candidate"], prior["candidate"]
    assert c["kind"] == "genesis-evaluation-candidate" and c["version"] == 2 and c["phase"] == "evaluation"
    assert c["repo_root"] == str(ROOT) and c["original_candidate"] == prior["candidate_id"]
    assert c["original_contract"] == old["contract"] and c["transport"] == old["transport"]
    for field in ["observed_head", "source_revision", "scope", "session", "roots", "required_artifact_keys", "references"]:
        assert c[field] == old[field], field
    expected_runtime = load(BASE / "evaluation-runtime/download/runtime-identity.json")
    assert c["runtime_identity"] == expected_runtime
    plan = load(ROOT / "evaluation-plan-payload/plan.json")
    obligations = load(ROOT / plan["obligations"]["payload_path"])
    original = {v["key"]: v for v in old["observations"]}
    current = {v["key"]: v for v in c["observations"]}
    assert len(original) == len(old["observations"]) == 706
    assert len(current) == len(c["observations"]) and set(original) <= set(current)
    assert [v["key"] for v in c["observations"] if v["key"] in original] == list(original)
    assert all(v["version"] == current[k]["version"] for k, v in original.items())
    refs = [plan["original_prepared"], plan["obligations"], *obligations["normative_refs"], *obligations["oracle_refs"]]
    refs += [ref for e in plan["entries"] for ref in e["semantic_refs"]]
    captured = {"file:" + ref.get("payload_path", ref.get("path")) for ref in refs}
    representation = []
    for key, before in original.items():
        after = current[key]
        if before != after:
            assert key in captured and set(before) == {"key", "version", "sha256"}
            assert after == {"key": before["key"], "version": before["version"]}
            representation.append({"key": key, "unchanged_version": before["version"],
                                   "auxiliary_sha256_preserved_in_original": before["sha256"]})
    assert len(representation) == 10
    assert [e["key"] for e in c["entries"]] == [e["key"] for e in old["entries"]]
    for entry, original_entry in zip(c["entries"], old["entries"]):
        assert {k: v for k, v in entry.items() if k not in {"contract", "semanticEvidence"}} == original_entry
        assert len(entry["semanticEvidence"]) >= 2
    assert obligations["criteria"] == old["criteria"] and len(obligations["criteria"]) == 51
    assert obligations["status"] == "PENDING_FINAL_EVIDENCE" and c["evaluation"]["phase"] == "evaluation"
    assert {p.name for p in (ROOT / ".atlas").iterdir()} == {"cas"}
    result = {"schema": "genesis-evaluation-preparation-verification/v1", "candidate_id": prepared["candidate_id"],
        "prepared_bytes": len(raw), "prepared_sha256": sha(raw), "original_candidate": prior["candidate_id"],
        "evaluation": c["evaluation"], "entries": len(c["entries"]), "nine_original_entry_payloads_exact": True,
        "prior_observation_keys_and_versions_preserved": len(original), "observations": len(c["observations"]),
        "additional_observations": [v for v in c["observations"] if v["key"] not in original],
        "representation_only_changes": representation,
        "representation_explanation": "R's capture creates {key,version}; its Map merge replaces ten duplicate records, omitting optional SHA256 metadata. All keys, source versions and immutable original records remain exact.",
        "runtime_identity_matches_ci": True, "runtime_identity_entries": len(expected_runtime),
        "original_package_references_roots_preserved": True, "final_obligations": 51,
        "final_obligation_status": "PENDING_FINAL_EVIDENCE", "consumer_cases": len(plan["consumer_ids"]),
        "cas_only_after_prepare": True, "store_initialization": "NOT_RUN", "policy": "NOT_CREATED",
        "admission_decisions": 0, "admissions": 0, "consumer_operations": 0,
        "private_oracle_read_by_verifier": False, "runtime_invocations_by_this_verifier": 0,
        "source_tests_run_locally": False, "scope": "Public identity verification of the single successful prepare; no semantic or operational verdict."}
    save("verification.json", result)
    print(json.dumps({k: result[k] for k in ["candidate_id", "prepared_sha256", "entries", "prior_observation_keys_and_versions_preserved", "observations", "runtime_identity_entries", "admissions"]}))


if __name__ == "__main__":
    main()
