"""Package actual, complete reviewer responses; never author missing decisions."""
import hashlib
import json
from pathlib import Path
import re
import shutil

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / "membership-review"
REQUESTS = HERE.parent / "membership-review-requests-final"
OUTPUT = HERE / "evaluation-admission-membership-v2"
CRITERIA = {
    "ADMIT-EXACT-TRANSFORM", "ADMIT-SOURCE-BINDINGS",
    "ADMIT-SEMANTIC-SCOPE", "ADMIT-ISOLATED-PLAN",
}
MANIFEST_SHA = "3690559cc08b57404de12c8e76d813e77c8f91092c52221e78d42dc958ee7c22"
SUPPLEMENT_SHA = "33182bedaa28e4d660d600a8d2b172d08800cd1d430be9904af4daba96a5a115"
REQUEST_MANIFEST_SHA = "65d3429d4bfb3440ecb883956eed6b11686d30c6636ce6a3e3f7db21141d2184"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def reference(path):
    return {"payload_path": f"evaluation-admission-membership-v2/{path.name}", "sha256": sha(path)}


require(sha(PUBLIC / "manifest.json") == MANIFEST_SHA, "Public package is not the dispatched package")
require(sha(HERE.parent / "membership-review-supplement-01/manifest.json") == SUPPLEMENT_SHA, "Supplement changed")
require(sha(REQUESTS / "request-manifest.json") == REQUEST_MANIFEST_SHA, "Effective request manifest changed")
request_manifest = json.loads((REQUESTS / "request-manifest.json").read_bytes())
require(request_manifest["base_manifest_sha256"] == MANIFEST_SHA and request_manifest["supplement_manifest_sha256"] == SUPPLEMENT_SHA, "Wrong request evidence scope")
request_rows = {row["reviewer"]: row for row in request_manifest["requests"]}
manifest = json.loads((PUBLIC / "manifest.json").read_bytes())
listed = {row["path"]: row for row in manifest["files"]}
prepared_path = PUBLIC / "preparation/evaluation-prepared-v2.json"
require(sha(prepared_path) == listed["preparation/evaluation-prepared-v2.json"]["sha256"], "Prepared bytes changed")
prepared = json.loads(prepared_path.read_bytes())
candidate = prepared["candidate_id"]
require(request_manifest["candidate_id"] == candidate, "Effective request candidate changed")
expected = {row["key"]: row for row in prepared["candidate"]["entries"]}
require(len(expected) == 10, "Wrong admission unit")
decisions = []
evidence = []
requests_to_copy = []
for number in (1, 2):
    reviewer = f"/root/resume_j{number}"
    response_path = OUTPUT / f"J{number}-response.md"
    require(response_path.is_file() and not response_path.is_symlink(), "Missing actual response: " + reviewer)
    original_text = response_path.read_text()
    matches = re.findall(r"```json\s*\n(.*?)\n```", original_text, flags=re.DOTALL)
    require(len(matches) == 1, "Expected exactly one complete structured decision in actual response: " + reviewer)
    response = json.loads(matches[0])
    require(response["reviewer"] == reviewer and response["purpose"] == "isolated-evaluation-admission" and response["candidate_id"] == candidate, "Wrong response identity")
    require(response["verdict"] == "PASS", "Actual review does not authorize admission: " + reviewer)
    findings = response.get("findings")
    require(isinstance(findings, list), "Actual findings must remain explicit")
    for finding in findings:
        require(reviewer == "/root/resume_j2" and finding.get("id") == "J2-MV2-E1"
                and finding.get("criterion") == "ADMIT-ISOLATED-PLAN"
                and finding.get("status") == "RESOLVED_BY_SUPPLEMENT_01"
                and finding.get("verdict", "PASS") == "PASS"
                and bool(finding.get("disposition")) and bool(finding.get("evidence")),
                "Open or unclassified findings need reviewer resolution, not conversion")
        require(sha(OUTPUT / "J2-response-initial.md") == "2f1164d7ccd8126caa961499352c9522d101d34fe96ce4f8b2b55e702da7e5d3",
                "Original unresolved finding must remain preserved")
    require(isinstance(response.get("scope_statement"), str) and bool(response["scope_statement"].strip()), "Missing actual scope statement")
    entries = response["entries"]
    require(len(entries) == 10 and len({row["key"] for row in entries}) == 10, "Incomplete or duplicated review entries")
    native_entries = []
    for row in entries:
        require(row["key"] in expected, "Unexpected entry")
        actual = expected[row["key"]]
        require(row["contract"] == actual["contract"] and row["result"] == actual["artifact"]["result"] and row["inputs"] == actual["inputs_id"], "Review entry does not bind the actual native result")
        cells = row["criteria"]
        require(len(cells) == 4 and {cell["id"] for cell in cells} == CRITERIA, "Each entry must contain the four original criteria")
        require(all(cell["verdict"] == "PASS" for cell in cells), "Unresolved criterion cannot be converted to PASS")
        native_entries.append({**{key: row[key] for key in ("key", "contract", "result", "inputs")},
                               "criteria": [{"id": cell["id"], "verdict": cell["verdict"]} for cell in cells]})
    request_path = REQUESTS / f"J{number}-request.md"
    request_row = request_rows[reviewer]
    require(request_row["path"] == request_path.name and request_path.stat().st_size == request_row["bytes"] and sha(request_path) == request_row["sha256"], "Effective dispatched request changed")
    original_path = PUBLIC / "evaluation-admission-membership-v2" / request_path.name
    require(sha(original_path) == request_row["original_request_sha256"] and request_path.read_bytes().startswith(original_path.read_bytes()), "Original request was not preserved literally")
    request_ref = reference(request_path)
    response_ref = reference(response_path)
    decisions.append({"reviewer": reviewer, "decision_id": "sha256:" + response_ref["sha256"],
                      "purpose": response["purpose"], "candidate_id": candidate, "verdict": response["verdict"],
                      "entries": native_entries, "request_ref": request_ref, "response_ref": response_ref})
    evidence.append({"reviewer": reviewer, "request": request_ref, "response": response_ref,
                     "resolved_findings_preserved": findings,
                     "actual_cells": sum(len(row["criteria"]) for row in native_entries)})
    requests_to_copy.append((request_path, original_path))
require(len({row["response"]["sha256"] for row in evidence}) == 2, "Distinct original responses required")
binding = {"schema": "genesis-evaluation-binding/v1", "purpose": "isolated-evaluation-admission",
           "candidate_id": candidate, "reviewers": [row["reviewer"] for row in decisions], "decisions": decisions}
require(not (OUTPUT / "binding.json").exists(), "Do not overwrite a prior binding")
for request_path, original_path in requests_to_copy:
    destination = OUTPUT / request_path.name
    if destination.exists():
        require(destination.is_file() and not destination.is_symlink(), "Unsafe request destination")
        require(destination.read_bytes() in (request_path.read_bytes(), original_path.read_bytes()), "Earlier request copy is neither the original nor effective request")
        historical = OUTPUT / request_path.name.replace("-request.md", "-request-initial.md")
        if historical.exists():
            require(historical.is_file() and not historical.is_symlink() and historical.read_bytes() == original_path.read_bytes(), "Historical request changed")
        else:
            shutil.copyfile(original_path, historical)
        shutil.copyfile(request_path, destination)
    else:
        shutil.copyfile(request_path, destination)
(OUTPUT / "binding.json").write_text(json.dumps(binding, ensure_ascii=False, indent=2) + "\n")
verification = {"schema": "genesis.actual-admission-binding-assembly/v1", "coordinator": "/root",
                "candidate_id": candidate, "public_manifest_sha256": MANIFEST_SHA,
                "supplement_manifest_sha256": SUPPLEMENT_SHA,
                "effective_request_manifest_sha256": REQUEST_MANIFEST_SHA,
                "source": "Actual independently received final responses; no template verdicts reused",
                "selected_cells": 80, "reviews": evidence, "binding_sha256": sha(OUTPUT / "binding.json"),
                "native_validation": "NOT_RUN", "ratification": "NOT_RECORDED", "admission": "NOT_RUN"}
(HERE / "binding-assembly-verification.json").write_text(json.dumps(verification, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(verification, ensure_ascii=False))
