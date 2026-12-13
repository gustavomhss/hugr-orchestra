"""Freeze coordinator inputs only after actual, fully resolved paired responses."""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
PREFIX = "docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/"


def require(value, message):
    if not value:
        raise ValueError(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fill(ref):
    require(ref["path"].startswith(PREFIX), "Input outside the public admission namespace")
    path = HERE / ref["path"][len(PREFIX):]
    require(path.is_file() and not path.is_symlink(), "Missing or unsafe final input")
    return {"path": ref["path"], "bytes": path.stat().st_size, "sha256": digest(path)}


def unresolved(value):
    if value is None:
        return True
    if isinstance(value, dict):
        return any(unresolved(item) for item in value.values())
    if isinstance(value, list):
        return any(unresolved(item) for item in value)
    return False


def write_new(path, value):
    require(not path.exists(), "Do not overwrite a frozen final input: " + path.name)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


state = json.loads((HERE.parent / "current-operation-state.json").read_bytes())
require(state["admission_review"] == "PAIRED_FINAL_ADMISSION_PASS", "ROOT has not recorded the actual final paired review")
require(state["native_admission_new_candidate"] is False, "Do not re-admit an executed generation")
cfg = json.loads((HERE / "config.template.json").read_bytes())
receipt = json.loads((HERE / "principal-ratification.template.json").read_bytes())
assembly = json.loads((HERE / "binding-assembly-verification.json").read_bytes())
binding_path = HERE / "evaluation-admission-membership-v2/binding.json"
binding = json.loads(binding_path.read_bytes())
require(assembly["binding_sha256"] == digest(binding_path) and assembly["selected_cells"] == 80, "Actual binding differs from the reviewed assembly")
require(binding["candidate_id"] == cfg["identities"]["candidate_id"] and binding["reviewers"] == ["/root/resume_j1", "/root/resume_j2"], "Unexpected candidate or reviewer pair")
require(len(binding["decisions"]) == 2, "Incomplete actual pair")
inputs = cfg["admission_inputs"]
inputs["binding"]["source"] = fill(inputs["binding"]["source"])
for item, decision in zip(inputs["reviews"], binding["decisions"]):
    require(item["reviewer"] == decision["reviewer"] and decision["verdict"] == "PASS", "Reviewer identity or verdict changed")
    require(len(decision["entries"]) == 10 and all(len(row["criteria"]) == 4 and all(cell["verdict"] == "PASS" for cell in row["criteria"]) for row in decision["entries"]), "Actual forty-cell decision is incomplete")
    for name in ("request", "response"):
        item[name]["source"] = fill(item[name]["source"])
        require(decision[name + "_ref"] == {"payload_path": item[name]["destination_path"], "sha256": item[name]["source"]["sha256"]}, "Final evidence reference mismatch")
    require(decision["decision_id"] == "sha256:" + item["response"]["source"]["sha256"], "Actual response identity mismatch")
receipt["decision"] = "RATIFY_THIS_EXACT_ISOLATED_ADMISSION"
receipt["ratifier"] = "/root"
receipt["exact_files"]["binding"] = inputs["binding"]["source"]
receipt["review_evidence"] = [{key: decision[key] for key in ("reviewer", "decision_id", "request_ref", "response_ref")} for decision in binding["decisions"]]
receipt["coordinator_basis"] = {
    "author": "/root",
    "authorization": "User directed continuation of the Genesis campaign and explicitly authorized the same pair to read the public candidate evidence.",
    "decision_scope": "Only the first admission of this exact reviewed evaluation candidate and the frozen bounded controls; target admission requires its own subsequent gate.",
    "actual_review_cells": 80,
    "initial_requests_and_responses_preserved": True,
    "effective_request_manifest_sha256": assembly["effective_request_manifest_sha256"],
    "public_manifest_sha256": assembly["public_manifest_sha256"],
    "supplement_manifest_sha256": assembly["supplement_manifest_sha256"],
    "coordinator_does_not_substitute_for_independent_judgments": True,
    "human_review_claimed": False,
    "prior_failures_and_budget_ledgers_remain_authoritative": True
}
require(not unresolved(receipt), "Incomplete principal ratification")
write_new(HERE / "principal-ratification.json", receipt)
cfg["principal_ratification"] = fill(cfg["principal_ratification"])
require(not unresolved(cfg), "Incomplete final CI config")
write_new(HERE / "config.json", cfg)
require(not (HERE / "config.sha256").exists(), "Final config hash already exists")
(HERE / "config.sha256").write_text(digest(HERE / "config.json") + "\n")
verification = {
    "schema": "genesis.final-admission-inputs/v1",
    "coordinator": "/root",
    "candidate_id": cfg["identities"]["candidate_id"],
    "config_sha256": digest(HERE / "config.json"),
    "executor_sha256": digest(HERE / "ci-admit-controls.py"),
    "binding_sha256": digest(binding_path),
    "ratification_sha256": digest(HERE / "principal-ratification.json"),
    "selected_actual_review_cells": 80,
    "unresolved_config_fields": 0,
    "native_initialization": "NOT_RUN",
    "native_admission": "NOT_RUN",
    "controls": "NOT_RUN",
    "target_admission": "NOT_AUTHORIZED_BY_THIS_RECEIPT"
}
require(verification["executor_sha256"] == cfg["executor_sha256"], "Frozen executor changed")
write_new(HERE / "final-input-verification.json", verification)
print(json.dumps(verification, ensure_ascii=False))
