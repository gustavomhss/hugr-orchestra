"""Preserve the completed documentary L4 review without upgrading its scope."""
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent
REVIEWS = ROOT / "reviews"
L4 = ROOT / "s1-next/l4"


def identity(path):
    data = path.read_bytes()
    return {"path": str(path.relative_to(ROOT)), "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest()}


body = identity(L4 / "r1/body-maintenance-r1.md")
assert body["bytes"] == 15964
assert body["sha256"] == "05ea1ceb9843d7892c76255cb268728d5e042a18f5209b75a3796a9e01226537"
packet = identity(L4 / "r1/review-packet.md")
assert packet["sha256"] == "aa94fb2acfc0e53064bfb2777d538557033e42ed0d07625b9faf44ae7205003f"
supplement = identity(L4 / "supplement-01/evidence.md")
assert supplement["sha256"] == "93d435bb6828fafe11ca12f5f1ab8194332852c9971565e7d85877f5372fa4a2"
parts = sorted((L4 / "r1/dispatch/messages").glob("part-*.txt"))
assert b"".join(p.read_bytes() for p in parts) == (ROOT / packet["path"]).read_bytes()
supplement_parts = sorted((L4 / "supplement-01/dispatch/messages").glob("part-*.txt"))
assert b"".join(p.read_bytes() for p in supplement_parts) == (ROOT / supplement["path"]).read_bytes()
release = {
    "schema": "genesis.s1-documentary-release/v1",
    "execution": "1324cbe454b9", "coordinator": "/root",
    "reviewers": ["/root/resume_j1", "/root/resume_j2"],
    "source_C": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "protocol": "ee2521a5b966bd505cc95bd1c733e09e12f33531",
    "unit": "s1.subslice04.maintenance", "body": body,
    "decision": "PAIRED_DOCUMENTARY_PASS",
    "required_findings_open": [],
    "criteria_local_pass": 20, "criteria_final_hold": ["CC-2"],
    "initial_responses": [identity(REVIEWS / f"l4-j{i}-original.md") for i in (1, 2)],
    "initial_j2_decision_preserved": "REQUEST_EVIDENCE: J2-L4-E1 and J2-L4-E2",
    "supplement": supplement,
    "supplemental_responses": [identity(REVIEWS / f"l4-j{i}-supplement-01.md") for i in (1, 2)],
    "finding_disposition": {
        "J2-L4-E1": "Closed by J2's actual supplemental response: exact public API signatures, selection guards and maxBytes behavior are statically supported. No observed runtime execution inferred.",
        "J2-L4-E2": "Closed by J2's actual supplemental response: the 22 case IDs and fixed read limits match the public contract. No observed consumption or budget reset inferred."
    },
    "packet": packet,
    "parts": [identity(p) for p in parts],
    "transmission": identity(L4 / "transmission-receipt-r1.json"),
    "supplement_transmission": identity(L4 / "supplement-01-transmission-receipt.json"),
    "read_mode": "Literal public packet and supplement delivered in messages. Reviewers did not open files or run tools for L4. Hash verification belongs to ROOT, not the judges.",
    "response_preservation": "Actual collaboration responses transcribed with a terminal LF. Hashes identify preserved text bytes, not provider payload attestation. Original REQUEST_EVIDENCE and later closure both retained.",
    "predecessors": {
        "core_and_l2": identity(REVIEWS / "release.json"),
        "l3": identity(REVIEWS / "l3-release.json"),
        "seven_exact_dependencies": identity(L4 / "r1/predecessor-reconciliation.json")
    },
    "limits": [
        "Documentary acceptance only",
        "No native preparation, binding, admission or consumer result for this L4 body",
        "Historical M0/M1 failures and the unmet original M5 remain recorded without reclassification",
        "All operational and superior holds remain; CC-2 remains HOLD",
        "No production activation, global acceptance, PR or merge"
    ]
}
(REVIEWS / "l4-release.json").write_text(json.dumps(release, ensure_ascii=False, indent=2) + "\n")
selected = sorted(p for p in L4.rglob("*") if p.is_file())
selected += sorted(REVIEWS.glob("l4-*.md")) + [REVIEWS / "l4-release.json"]
for path in selected:
    if path.is_symlink():
        raise ValueError(f"Unexpected symlink: {path}")
out = ROOT / "l4-reviewed-public.zip"
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for path in sorted(set(selected)):
        info = zipfile.ZipInfo(str(path.relative_to(ROOT)), date_time=(2026, 12, 13, 0, 0, 0))
        info.external_attr = 0o100644 << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, path.read_bytes())
manifest = {
    "schema": "genesis.public-review-preservation/v1",
    "unit": release["unit"], "archive": identity(out),
    "files": [identity(p) for p in sorted(set(selected))],
    "authority": "Preservation only; exact documentary decision and limitations in reviews/l4-release.json"
}
(ROOT / "l4-reviewed-public-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
print(json.dumps({"release": identity(REVIEWS / "l4-release.json"), "archive": identity(out), "files": len(set(selected))}))
