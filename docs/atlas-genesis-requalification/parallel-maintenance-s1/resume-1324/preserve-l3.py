"""Preserve the actual L3 review records and exact public review input."""
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent
REVIEWS = ROOT / "reviews"

def identity(path, relative_to=ROOT):
    data = path.read_bytes()
    return {"path": str(path.relative_to(relative_to)), "bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest()}

body = identity(ROOT / "s1-next/l3/body-integrated-impact-r1.md")
assert body["bytes"] == 20908
assert body["sha256"] == "a2b26dedb72045d63640535da24ad71438b44fd475079e902c6ddb1a7ca7756d"
packet = identity(ROOT / "s1-next/l3/review-packet.md")
assert packet["sha256"] == "13b4619356f8c3b409d054de314989322e9a2a3f2a164708cbcf1c3cf83554a3"
supplement = identity(ROOT / "s1-next/l3/supplement-01/evidence.md")
assert supplement["sha256"] == "1b598556e7786ab89257709af25436ad7eec408e262fbd05ceb5bf8ec27b89a0"
parts = sorted((ROOT / "s1-next/l3/dispatch/messages").glob("part-*.txt"))
assert b"".join(p.read_bytes() for p in parts) == (ROOT / packet["path"]).read_bytes()
release = {
    "schema": "genesis.s1-documentary-release/v1",
    "execution": "1324cbe454b9", "coordinator": "/root",
    "reviewers": ["/root/resume_j1", "/root/resume_j2"],
    "source_C": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
    "protocol": "ee2521a5b966bd505cc95bd1c733e09e12f33531",
    "unit": "s1.subslice04.integrated-impact", "body": body,
    "decision": "PAIRED_DOCUMENTARY_PASS",
    "required_findings_open": [], "criteria_local_pass": 20, "criteria_final_hold": ["CC-2"],
    "initial_responses": [identity(REVIEWS / f"l3-j{i}-original.md") for i in (1, 2)],
    "initial_j2_decision_preserved": "REQUEST_EVIDENCE: J2-L3-E1",
    "supplement": supplement,
    "supplemental_responses": [identity(REVIEWS / f"l3-j{i}-supplement-01.md") for i in (1, 2)],
    "finding_disposition": {"J2-L3-E1": "Closed by actual J2 supplemental response after exact static Codegen/package.json support; candidate body unchanged."},
    "packet": packet,
    "parts": [identity(p) for p in parts],
    "transmission": identity(ROOT / "s1-next/transmission-receipt.json"),
    "read_mode": "Literal public packet and supplement delivered in messages. Reviewers did not open files or run tools for L3. Hash verification belongs to ROOT, not the judges.",
    "response_preservation": "Actual final collaboration responses transcribed with a terminal LF. J2 supplement retransmitted by the same judge after context compaction, without a new judgment. Hashes identify preserved text bytes, not provider payload attestation.",
    "predecessors": identity(REVIEWS / "release.json"),
    "next_release": {"unit": "s1.subslice04.maintenance", "action": "May reconcile and produce L4 from the accepted exact required predecessors; new independent judgments still required."},
    "limits": ["Documentary acceptance only", "No native preparation, binding, admission or consumer result for this L3 body", "Maintenance failures M0/M1 and original M5 remain open", "All operational and superior holds remain", "No production activation, global acceptance, PR or merge"]
}
(REVIEWS / "l3-release.json").write_text(json.dumps(release, ensure_ascii=False, indent=2) + "\n")
selected = sorted(p for p in (ROOT / "s1-next/l3").rglob("*") if p.is_file())
selected += [ROOT / "s1-next/transmission-receipt.json", ROOT / "s1-next/dependency-map.json", ROOT / "s1-next/producer-request-finite.md", ROOT / "s1-next/producer-response.md", ROOT / "s1-next/evidence/normative-lines-42-129.md"]
selected += sorted(REVIEWS.glob("l3-*.md")) + [REVIEWS / "l3-release.json"]
for path in selected:
    if path.is_symlink():
        raise ValueError(f"Unexpected symlink: {path}")
out = ROOT / "l3-reviewed-public.zip"
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for path in sorted(set(selected)):
        info = zipfile.ZipInfo(str(path.relative_to(ROOT)), date_time=(2026, 12, 13, 0, 0, 0))
        info.external_attr = 0o100644 << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(info, path.read_bytes())
manifest = {"schema": "genesis.public-review-preservation/v1", "unit": release["unit"], "archive": identity(out), "files": [identity(p) for p in sorted(set(selected))], "recovered_lower_package": {"sha256": "c506ab29be3f99b81a61fb78f9d3f6a9a2becf2d77b0389085aba02e94a81739", "bytes": 2549560}, "authority": "Preservation only; exact documentary decision and limitations in reviews/l3-release.json"}
(ROOT / "l3-reviewed-public-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
print(json.dumps({"release": identity(REVIEWS / "l3-release.json"), "archive": identity(out), "files": len(set(selected))}))
