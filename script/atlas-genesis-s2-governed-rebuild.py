#!/usr/bin/env python3
from __future__ import annotations

import argparse, hashlib, json, pathlib, re, shutil, tarfile
from typing import Any

HISTORICAL_CANDIDATE = "e59490a968311b5ec8dbc4236e9b5f54d013b8f738ca9808f8daa667c001ff10"
CURRENT_CANDIDATE = "a1f16226037ad4446b6f960fb022deb8113ce2a76f203396d7d443e58b95d3e5"
RUNTIME_REVISION = "34da8aa2aa2685324894aa3f8c52cfcf6d525b12"
PREFIX = pathlib.PurePosixPath("modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s2")


def sha256(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def write_json(path: pathlib.Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def safe_name(key: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "_", key)


def read_json(path: pathlib.Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def extract_atlas(archive_path: pathlib.Path, destination: pathlib.Path) -> pathlib.Path:
    destination.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive_path, "r:gz") as archive:
        for member in archive.getmembers():
            rel = pathlib.PurePosixPath(member.name)
            if rel.is_absolute() or ".." in rel.parts or member.issym() or member.islnk():
                raise RuntimeError(f"unsafe-atlas-archive-member:{member.name}")
        archive.extractall(destination, filter="data")
    return destination / ".atlas"


def cas_get(cas_root: pathlib.Path, object_id: str) -> dict[str, Any]:
    path = cas_root / object_id[:2] / object_id
    if not path.is_file():
        raise RuntimeError(f"missing-cas-object:{object_id}")
    raw = path.read_bytes()
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise RuntimeError(f"invalid-cas-object:{object_id}")
    return value


def body_text(body: dict[str, Any]) -> str:
    values = body.get("bytes")
    if not isinstance(values, list) or not all(isinstance(v, int) and 0 <= v <= 255 for v in values):
        raise RuntimeError("invalid-ownership-body")
    return bytes(values).decode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--replay-dir", type=pathlib.Path, required=True)
    parser.add_argument("--source-root", type=pathlib.Path, required=True)
    parser.add_argument("--out", type=pathlib.Path, required=True)
    args = parser.parse_args()

    replay = args.replay_dir.resolve()
    source_root = args.source_root.resolve()
    out = args.out.resolve()
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)

    final_gate = read_json(replay / "final-gate.json")
    if final_gate.get("verdict") != "HOLD_NON_PORTABLE":
        raise RuntimeError(f"expected-hold-non-portable:{final_gate.get('verdict')}")
    if not all(final_gate.get("infrastructure", {}).values()):
        raise RuntimeError("replay-infrastructure-not-green")

    prepared_raw = (replay / "prepared.json").read_bytes()
    prepared = json.loads(prepared_raw)
    candidate = prepared["candidate"]
    if prepared["candidate_id"] != CURRENT_CANDIDATE:
        raise RuntimeError("unexpected-current-candidate")

    approval_path = replay / "custody/members/s2/root-donor-binding/approval.json"
    approval_raw = approval_path.read_bytes()
    approval = json.loads(approval_raw)
    if approval["candidate_id"] != HISTORICAL_CANDIDATE:
        raise RuntimeError("unexpected-historical-candidate")
    if len(approval.get("decisions", [])) != 2 or approval["decisions"][0]["entries"] != approval["decisions"][1]["entries"]:
        raise RuntimeError("historical-review-vector-disagreement")

    package_path = source_root.joinpath(*PREFIX.parts, "native-package.json")
    package_raw = package_path.read_bytes()
    package = json.loads(package_raw)
    package_by_key = {row["key"]: row for row in package["artifacts"]}

    work = out.parent / (out.name + "-work")
    shutil.rmtree(work, ignore_errors=True)
    atlas = extract_atlas(replay / "s2-recovered-atlas.tar.gz", work)
    cas_root = atlas / "cas"
    shutil.copytree(cas_root, out / "cas")
    contract = cas_get(cas_root, candidate["contract"])
    write_json(out / "objects/contract.json", contract)

    historical_entries = {
        row["key"]: {"inputs": row["inputs"], "result": row["result"]}
        for row in approval["decisions"][0]["entries"]
    }
    current_entries = {row["key"]: row for row in candidate["entries"]}
    if set(historical_entries) != set(current_entries) or set(package_by_key) != set(current_entries):
        raise RuntimeError("entry-key-set-mismatch")

    matrix: list[dict[str, Any]] = []
    counts: dict[str, int] = {}
    for key in sorted(current_entries):
        current = current_entries[key]
        historical = historical_entries[key]
        artifact = current["artifact"]
        result_id = artifact["result"]
        result = cas_get(cas_root, result_id)
        body_id = result["body"]
        body = cas_get(cas_root, body_id)
        text = body_text(body)
        spec = package_by_key[key]

        input_same = current["inputs_id"] == historical["inputs"]
        result_same = result_id == historical["result"]
        if input_same and result_same:
            classification = "CARRY_FORWARD_EXACT_VECTOR"
            requirements = ["NEW_CANDIDATE_BINDING_REVIEW"]
        elif result_same:
            classification = "CARRY_FORWARD_SEMANTIC_ONLY"
            requirements = ["CHANGED_INPUT_BINDING_REVIEW", "NEW_CANDIDATE_BINDING_REVIEW"]
        else:
            classification = "FRESH_SEMANTIC_AND_BINDING_REVIEW"
            requirements = ["FRESH_SEMANTIC_REVIEW", "CHANGED_INPUT_BINDING_REVIEW", "NEW_CANDIDATE_BINDING_REVIEW"]
        counts[classification] = counts.get(classification, 0) + 1

        slug = safe_name(key)
        write_json(out / f"objects/artifacts/{slug}.json", artifact)
        write_json(out / f"objects/results/{slug}.json", result)
        (out / "objects/bodies").mkdir(parents=True, exist_ok=True)
        (out / f"objects/bodies/{slug}.md").write_text(text, encoding="utf-8")
        write_json(out / f"inputs/{slug}.json", {
            "key": key,
            "historical_inputs_id": historical["inputs"],
            "current_inputs_id": current["inputs_id"],
            "historical_vector_available": input_same,
            "current_input_count": len(current["inputs"]),
            "current_inputs": current["inputs"],
            "package_input_keys": spec.get("input_keys", []),
            "source_refs": spec.get("source_refs", []),
            "recipe_ref": spec.get("recipe_ref"),
            "build_dependencies": spec.get("build_dependencies", []),
        })

        matrix.append({
            "key": key,
            "layer": artifact["layer"],
            "title": artifact["title"],
            "classification": classification,
            "review_requirements": requirements,
            "historical": {
                "candidate_id": HISTORICAL_CANDIDATE,
                "inputs_id": historical["inputs"],
                "result_id": historical["result"],
                "semantic_pass_carriable": result_same,
                "input_vector_available": input_same,
            },
            "current": {
                "candidate_id": CURRENT_CANDIDATE,
                "inputs_id": current["inputs_id"],
                "input_count": len(current["inputs"]),
                "result_id": result_id,
                "body_id": body_id,
                "body_sha256": sha256(text.encode()),
                "body_bytes": len(text.encode()),
            },
            "evidence_files": {
                "artifact": f"objects/artifacts/{slug}.json",
                "result": f"objects/results/{slug}.json",
                "body": f"objects/bodies/{slug}.md",
                "inputs": f"inputs/{slug}.json",
            },
        })

    expected_counts = {
        "CARRY_FORWARD_EXACT_VECTOR": 5,
        "CARRY_FORWARD_SEMANTIC_ONLY": 5,
        "FRESH_SEMANTIC_AND_BINDING_REVIEW": 3,
    }
    if counts != expected_counts:
        raise RuntimeError(f"unexpected-classification-counts:{counts}")

    write_json(out / "review-matrix.json", {
        "schema": "atlas-genesis-s2-governed-rebuild-matrix/v1",
        "runtime_revision": RUNTIME_REVISION,
        "historical_candidate_id": HISTORICAL_CANDIDATE,
        "current_candidate_id": CURRENT_CANDIDATE,
        "contract": candidate["contract"],
        "classification_counts": counts,
        "entries": matrix,
    })
    write_json(out / "historical-approval.json", approval)
    (out / "historical-J1-request.txt").write_bytes((replay / "custody/members/root-donor-binding/J1-request.txt").read_bytes())
    (out / "historical-J1-response.json").write_bytes((replay / "custody/members/root-donor-binding/J1-response.json").read_bytes())
    (out / "historical-J2-request.txt").write_bytes((replay / "custody/members/root-donor-binding/J2-request.txt").read_bytes())
    (out / "historical-J2-response.json").write_bytes((replay / "custody/members/root-donor-binding/J2-response.json").read_bytes())
    (out / "current-prepared.json").write_bytes(prepared_raw)
    (out / "native-package.json").write_bytes(package_raw)

    review_request = {
        "schema": "atlas-genesis-s2-governed-review-request/v1",
        "purpose": "governed-rebuild-review",
        "runtime_revision": RUNTIME_REVISION,
        "historical_candidate_id": HISTORICAL_CANDIDATE,
        "current_candidate_id": CURRENT_CANDIDATE,
        "contract": candidate["contract"],
        "decision_required": "Review this exact current candidate. Do not reuse the historical approval as approval of the changed candidate.",
        "policy": {
            "exact_vector": "Prior semantic and binding evidence may be cited, but the new candidate identity must still be bound.",
            "same_result_changed_inputs": "Prior semantic PASS may carry forward for the identical result identity; independently verify current input binding.",
            "changed_result": "Perform fresh semantic review and current input binding review.",
            "publication": "No publication, activation, promotion, or release is authorized by this packet.",
        },
        "required_independent_roles": ["J1", "J2"],
        "response_schema": {
            "role": "J1|J2",
            "purpose": "governed-rebuild-review",
            "candidate_id": CURRENT_CANDIDATE,
            "verdict": "PASS|HOLD|FIX-FIRST",
            "entry_decisions": [{
                "key": "string",
                "semantic_verdict": "CARRY|PASS|HOLD|FIX-FIRST",
                "binding_verdict": "PASS|HOLD|FIX-FIRST",
                "blocking_findings": ["string"],
                "evidence": ["string"],
            }],
            "blocking_findings": ["string"],
            "evidence": ["string"],
        },
        "matrix": "review-matrix.json",
        "current_prepared": "current-prepared.json",
        "historical_approval": "historical-approval.json",
    }
    write_json(out / "review/J1-request.json", {**review_request, "role": "J1"})
    write_json(out / "review/J2-request.json", {**review_request, "role": "J2"})

    closeout = {
        "schema": "atlas-genesis-s2-historical-recovery-closeout/v1",
        "historical_replay_verdict": "HOLD_NON_PORTABLE",
        "historical_candidate_id": HISTORICAL_CANDIDATE,
        "replayed_candidate_id": CURRENT_CANDIDATE,
        "historical_search_closed": True,
        "reason": "The exact source archive, package transport, root path, runtime revision, contract, and 13-entry shape replayed successfully, but candidate, prepared digest/size, eight input identities, and three L2 result identities did not match the approved historical candidate.",
        "preserved": {
            "exact_vectors": 5,
            "identical_result_identities": 10,
            "contract_identity": candidate["contract"],
            "entry_count": 13,
        },
        "requires_new_review": {
            "changed_input_bindings": 8,
            "changed_results": 3,
            "new_candidate_binding": 13,
        },
        "forbidden": [
            "Further open-ended historical artifact search",
            "Treating the historical approval as approval of the replayed candidate",
            "Publishing or activating before two independent current-candidate reviews pass",
        ],
        "next": "GOVERNED_REBUILD_REVIEW",
    }
    write_json(out / "historical-recovery-closeout.json", closeout)

    readme = f"""# S2 governed rebuild review packet

Status: **PENDING INDEPENDENT REVIEW**. No approval, publication, activation, promotion, release, or model judgment is included.

## Closed historical gate

- Historical approved candidate: `{HISTORICAL_CANDIDATE}`
- Deterministic replay candidate: `{CURRENT_CANDIDATE}`
- Runtime revision: `{RUNTIME_REVISION}`
- Historical replay verdict: `HOLD_NON_PORTABLE`
- Historical artifact search: **closed**

## Review matrix

| Class | Count | Required treatment |
|---|---:|---|
| Exact input + result vector | 5 | Bind the new candidate identity; prior semantic/binding evidence may be cited |
| Same result, changed inputs | 5 | Carry semantic PASS only; review current input binding |
| Changed result + inputs | 3 | Fresh semantic review and current input binding review |

The three changed result identities are exactly the three L2 entries. Ten of thirteen result identities are preserved. Eight input identities changed. The historical input arrays for changed input IDs are not present in the recovered approval; this packet does not invent them.

## Packet contents

- `review-matrix.json`: authoritative per-entry classification and evidence links
- `current-prepared.json`: exact replay candidate
- `native-package.json`: exact package transport
- `historical-approval.json`: previous candidate approval, retained as evidence only
- `objects/`: current artifacts, results and body text
- `inputs/`: current input vectors and package source references
- `review/J1-request.json`, `review/J2-request.json`: independent review requests; intentionally no responses
- `historical-recovery-closeout.json`: explicit stop rule and transition to governed rebuild

## Acceptance gate

Publication remains blocked until independent J1 and J2 responses both bind candidate `{CURRENT_CANDIDATE}`, cover all 13 entries, provide fresh semantic decisions for all three L2 results, verify all eight changed input bindings, and contain no blocking findings.
"""
    (out / "README.md").write_text(readme, encoding="utf-8")

    shutil.rmtree(work, ignore_errors=True)

    files = []
    for path in sorted(p for p in out.rglob("*") if p.is_file()):
        raw = path.read_bytes()
        files.append({"path": path.relative_to(out).as_posix(), "bytes": len(raw), "sha256": sha256(raw)})
    receipt = {
        "schema": "atlas-genesis-s2-governed-rebuild-packet-receipt/v1",
        "status": "PENDING_INDEPENDENT_REVIEW",
        "file_count": len(files),
        "files": files,
        "classification_counts": counts,
        "historical_search_closed": True,
        "model_calls": 0,
        "published": False,
        "activated": False,
    }
    write_json(out / "packet-receipt.json", receipt)
    print("ATLAS_GENESIS_S2_GOVERNED_PACKET=" + json.dumps({
        "status": receipt["status"],
        "file_count": receipt["file_count"],
        "classification_counts": counts,
        "historical_search_closed": True,
    }, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
