"""Package actual target reviews and ROOT's bounded decision; no native execution."""
import hashlib
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
BASE = HERE.parent
PUBLIC = BASE / "target-admission-review"
OUTPUT = HERE / "evaluation-admission-target-01"
PREFIX = "docs/atlas-genesis-requalification/parallel-maintenance-s1/target-admission/"
PAYLOAD = "evaluation-admission-target-01/"
MANIFEST_SHA = "46804c5a67e19535b0c6e71c1a90fccdd9ebfb102b5067789fab8f8fc2a5827f"
CRITERIA = {"ADMIT-EXACT-TRANSFORM", "ADMIT-SOURCE-BINDINGS", "ADMIT-SEMANTIC-SCOPE", "ADMIT-ISOLATED-PLAN"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def sha(path):
    require(path.is_file() and not path.is_symlink(), "Regular file required: " + str(path))
    return digest(path.read_bytes())


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def unresolved(value):
    if value is None:
        return True
    if isinstance(value, dict):
        return any(unresolved(x) for x in value.values())
    if isinstance(value, list):
        return any(unresolved(x) for x in value)
    return False


def ref_file(path, payload_path):
    return {"payload_path": payload_path, "sha256": sha(path)}


state = json.loads((BASE / "current-operation-state.json").read_bytes())
require(state.get("target_admission_review") == "PAIRED_TARGET_ADMISSION_PASS", "ROOT has not recorded actual target pair")
require(state.get("native_target_admission") is False, "Do not repeat target admission")
require(sha(PUBLIC / "manifest.json") == MANIFEST_SHA, "Dispatched public package changed")
manifest = json.loads((PUBLIC / "manifest.json").read_bytes())
listed = {row["path"]: row for row in manifest["files"]}
cfg = json.loads((HERE / "config.template.json").read_bytes())
receipt = json.loads((HERE / "principal-ratification.template.json").read_bytes())
require(sha(HERE / "ci-admit-target.py") == cfg["executor_sha256"], "Reviewed executor changed")
prepared_path = BASE / "target-review-inputs/controls/target-prepared.json"
require(sha(prepared_path) == cfg["origin"]["prepared_member"]["sha256"], "Actual target prepared changed")
prepared = json.loads(prepared_path.read_bytes())
candidate = prepared["candidate_id"]
require(candidate == manifest["candidate_id"] == cfg["identities"]["candidate_id"], "Target identity mismatch")
expected = {row["key"]: row for row in prepared["candidate"]["entries"]}
require(len(expected) == 10, "Ten actual target entries required")
decisions = []
evidence = []
for number in (1, 2):
    reviewer = f"/root/resume_j{number}"
    request_path = OUTPUT / f"J{number}-request.md"
    response_path = OUTPUT / f"J{number}-response.md"
    public_path = PUBLIC / PAYLOAD / request_path.name
    request_row = listed[PAYLOAD + request_path.name]
    require(sha(public_path) == request_row["sha256"] and public_path.stat().st_size == request_row["bytes"], "Dispatched request changed")
    require(request_path.read_bytes() == public_path.read_bytes(), "Installed request differs from actual dispatched request")
    require(response_path.is_file() and not response_path.is_symlink(), "Actual response absent")
    matches = re.findall(r"```json\s*\n(.*?)\n```", response_path.read_text(), re.DOTALL)
    require(len(matches) == 1, "Exactly one actual complete JSON decision required")
    decision = json.loads(matches[0])
    require(decision["reviewer"] == reviewer and decision["purpose"] == "isolated-evaluation-admission" and decision["candidate_id"] == candidate, "Actual reviewer/target identity differs")
    require(decision["verdict"] == "PASS", "Non-PASS cannot be converted to admission authority")
    require(decision.get("findings") == [], "Any finding needs an explicit disposition before finalization")
    require(isinstance(decision.get("scope_statement"), str) and decision["scope_statement"].strip(), "Actual scope statement required")
    rows = decision["entries"]
    require(len(rows) == 10 and {row["key"] for row in rows} == set(expected), "Incomplete or repeated target entries")
    native = []
    for row in rows:
        actual = expected[row["key"]]
        require(row["contract"] == actual["contract"] and row["result"] == actual["artifact"]["result"] and row["inputs"] == actual["inputs_id"], "Actual target tuple mismatch")
        cells = row["criteria"]
        require(len(cells) == 4 and {cell["id"] for cell in cells} == CRITERIA and all(cell["verdict"] == "PASS" for cell in cells), "All four actual criteria must already be PASS")
        native.append({**{key: row[key] for key in ("key", "contract", "result", "inputs")}, "criteria": [{"id": cell["id"], "verdict": cell["verdict"]} for cell in cells]})
    request_ref = ref_file(request_path, PAYLOAD + request_path.name)
    response_ref = ref_file(response_path, PAYLOAD + response_path.name)
    decisions.append({"reviewer": reviewer, "decision_id": "sha256:" + response_ref["sha256"], "purpose": decision["purpose"], "candidate_id": candidate, "verdict": decision["verdict"], "entries": native, "request_ref": request_ref, "response_ref": response_ref})
    evidence.append({"reviewer": reviewer, "request": request_ref, "response": response_ref, "actual_cells": 40, "findings": decision["findings"], "scope_statement": decision["scope_statement"]})
require(len({row["response"]["sha256"] for row in evidence}) == 2, "Distinct literal responses required")
binding = {"schema": "genesis-evaluation-binding/v1", "purpose": "isolated-evaluation-admission", "candidate_id": candidate, "reviewers": [row["reviewer"] for row in decisions], "decisions": decisions}
binding_bytes = encode(binding)
inputs = cfg["admission_inputs"]
inputs["binding"]["source"] = {"path": PREFIX + PAYLOAD + "binding.json", "bytes": len(binding_bytes), "sha256": digest(binding_bytes)}
for item, decision in zip(inputs["reviews"], decisions):
    require(item["reviewer"] == decision["reviewer"], "Config pair order changed")
    for name in ("request", "response"):
        ref = decision[name + "_ref"]
        path = OUTPUT / Path(ref["payload_path"]).name
        item[name]["source"] = {"path": PREFIX + ref["payload_path"], "bytes": path.stat().st_size, "sha256": sha(path)}
        require(item[name]["destination_path"] == ref["payload_path"], "Config evidence destination mismatch")
receipt.update(decision="RATIFY_THIS_EXACT_ISOLATED_TARGET_ADMISSION", ratifier="/root", target_admission_authorized=True, bounded_read_processes_authorized=2)
receipt["exact_files"]["binding"] = inputs["binding"]["source"]
receipt["review_evidence"] = [{key: d[key] for key in ("reviewer", "decision_id", "request_ref", "response_ref")} for d in decisions]
receipt["coordinator_basis"] = {"author": "/root", "authorization": "User directed continuation and explicitly authorized the same independent pair to read only the public maintenance candidate evidence.", "decision_scope": "One first native admission of this exact prepared target, then exactly two bounded MAINT-TARGET/deep Domains reads in separate processes on the same host.", "actual_review_cells": 80, "public_manifest_sha256": MANIFEST_SHA, "coordinator_does_not_substitute_for_independent_judgments": True, "human_review_claimed": False, "prior_failures_and_budget_ledgers_remain_authoritative": True, "no_old_consumer_replay": True}
require(not unresolved(receipt), "Incomplete exact target ratification")
receipt_bytes = encode(receipt)
cfg["principal_ratification"] = {"path": PREFIX + "principal-ratification.json", "bytes": len(receipt_bytes), "sha256": digest(receipt_bytes)}
require(not unresolved(cfg), "Incomplete final target config")
cfg_bytes = encode(cfg)
verification = {"schema": "genesis.final-target-admission-inputs/v1", "coordinator": "/root", "candidate_id": candidate, "generation": cfg["generation"], "public_manifest_sha256": MANIFEST_SHA, "config_sha256": digest(cfg_bytes), "executor_sha256": cfg["executor_sha256"], "binding_sha256": digest(binding_bytes), "ratification_sha256": digest(receipt_bytes), "actual_review_cells": 80, "reviews": evidence, "unresolved_fields": 0, "native_initialization": "NOT_RUN", "native_admission": "NOT_RUN", "bounded_reads": "NOT_RUN", "review_response_provenance": "Literal coordinator preservation of original independent agent messages, with final LF; not provider byte attestation"}
outputs = {OUTPUT / "binding.json": binding_bytes, HERE / "principal-ratification.json": receipt_bytes, HERE / "config.json": cfg_bytes, HERE / "config.sha256": (digest(cfg_bytes) + "\n").encode(), HERE / "final-input-verification.json": encode(verification)}
require(all(not path.exists() for path in outputs), "Do not overwrite a frozen final input")
for path, raw in outputs.items():
    with path.open("xb") as stream:
        stream.write(raw)
print(json.dumps({key: value for key, value in verification.items() if key != "reviews"}, ensure_ascii=False))
