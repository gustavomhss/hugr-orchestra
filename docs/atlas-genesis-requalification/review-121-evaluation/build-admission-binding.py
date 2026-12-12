#!/usr/bin/env python3
"""Map two actual, released decisions to the exact native evaluation binding.

This is mechanical preparation. It neither produces a vote nor executes Atlas.
Original response bytes and all reasons remain in the copied public evidence.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate authored JSON key: {key}")
        result[key] = value
    return result


def authored_json(data):
    text = data.decode("utf-8").strip()
    if text.startswith("```"):
        match = re.fullmatch(r"```(?:json)?\s*\n(.*?)\n```", text, re.DOTALL)
        if match is None:
            raise ValueError("Response is not a single complete authored JSON block")
        text = match.group(1)
    return json.loads(text, object_pairs_hook=unique_object)


def main():
    if not __debug__:
        raise RuntimeError("Decision mapping requires Python without optimization")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, required=True)
    parser.add_argument("--request", type=Path, required=True)
    parser.add_argument("--j1-response", type=Path, required=True)
    parser.add_argument("--j2-response", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    prepared_bytes = args.prepared.read_bytes()
    assert digest(prepared_bytes) == "0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85"
    prepared = json.loads(prepared_bytes)
    candidate = prepared["candidate_id"]
    assert candidate == "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
    criteria = ["ADMIT-EXACT-TRANSFORM", "ADMIT-SOURCE-BINDINGS", "ADMIT-SEMANTIC-SCOPE", "ADMIT-ISOLATED-PLAN"]
    reviewers = ["/root/gene10_custodian/review121_j1", "/root/gene10_custodian/review121_j2"]
    request_bytes = args.request.read_bytes()
    request_bytes.decode("utf-8")
    assert request_bytes, "Actual request evidence is required"
    payload = "admission-evidence-v1"
    request_ref = {"payload_path": f"{payload}/request-original.md", "sha256": digest(request_bytes)}
    decisions, originals, sources = [], [], []
    expected = prepared["candidate"]["entries"]
    assert len(expected) == 9
    for index, (reviewer, path) in enumerate(zip(reviewers, [args.j1_response, args.j2_response]), 1):
        raw = path.read_bytes()
        response = authored_json(raw)
        assert set(response) == {"schema", "reviewer", "candidate_id", "purpose", "scope_and_limits", "response_mode", "verdict", "entries", "requests_for_evidence"}
        assert response["schema"] == "s1-evaluation-admission-review/v1"
        assert response["reviewer"] == reviewer
        assert response["candidate_id"] == candidate
        assert response["purpose"] == "isolated-evaluation-admission"
        assert response["response_mode"] == "DECISION" and response["verdict"] == "PASS"
        assert response["requests_for_evidence"] == [], "An open request cannot be converted to admission"
        assert isinstance(response["scope_and_limits"], str) and response["scope_and_limits"].strip()
        assert isinstance(response["entries"], list) and len(response["entries"]) == len(expected)
        entries = []
        for authored, actual in zip(response["entries"], expected):
            assert set(authored) == {"key", "contract", "result", "inputs_id", "criteria", "semantic_scope_and_limits"}
            assert isinstance(authored["semantic_scope_and_limits"], str) and authored["semantic_scope_and_limits"].strip()
            for field, value in {"key": actual["key"], "contract": actual["contract"], "result": actual["artifact"]["result"], "inputs_id": actual["inputs_id"]}.items():
                assert authored[field] == value, f"Decision identity mismatch: {field}"
            assert isinstance(authored["criteria"], list) and len(authored["criteria"]) == 4
            for criterion, criterion_id in zip(authored["criteria"], criteria):
                assert set(criterion) == {"id", "verdict", "reason", "evidence_anchors"}
                assert criterion["id"] == criterion_id and criterion["verdict"] == "PASS"
                assert isinstance(criterion["reason"], str) and criterion["reason"].strip()
                assert isinstance(criterion["evidence_anchors"], list) and all(isinstance(x, str) for x in criterion["evidence_anchors"])
            entries.append({"key": authored["key"], "contract": authored["contract"], "result": authored["result"], "inputs": authored["inputs_id"], "criteria": [{"id": c["id"], "verdict": c["verdict"]} for c in authored["criteria"]]})
        response_ref = {"payload_path": f"{payload}/j{index}-response-original.md", "sha256": digest(raw)}
        decisions.append({"reviewer": reviewer, "decision_id": "sha256:" + digest(raw), "purpose": response["purpose"], "candidate_id": candidate, "verdict": response["verdict"], "entries": entries, "request_ref": request_ref, "response_ref": response_ref})
        originals.append((f"j{index}-response-original.md", raw))
        sources.append({"reviewer": reviewer, "path": str(path.resolve()), "bytes": len(raw), "sha256": digest(raw), "cells": 36})
    assert sources[0]["sha256"] != sources[1]["sha256"], "Two distinct original responses are required"
    binding = {"schema": "genesis-evaluation-binding/v1", "purpose": "isolated-evaluation-admission", "candidate_id": candidate, "reviewers": reviewers, "decisions": decisions}
    args.output.mkdir(parents=True, exist_ok=False)
    for name, raw in [("request-original.md", request_bytes), *originals]:
        (args.output / name).write_bytes(raw)
    (args.output / "binding.json").write_text(json.dumps(binding, ensure_ascii=False, indent=2) + "\n")
    receipt = {"schema": "genesis.actual-decision-binding-materialization/v1", "candidate_id": candidate, "prepared_sha256": digest(prepared_bytes), "request": {"path": str(args.request.resolve()), "bytes": len(request_bytes), "sha256": digest(request_bytes)}, "responses": sources, "original_bytes_preserved": True, "mapping": "inputs_id maps to native inputs; original scope, reasons and anchors remain in complete original response evidence", "votes_created": 0, "runtime_executed": False, "final_obligations": "ALL_51_PENDING_FINAL_EVIDENCE", "carrier_materialized": False}
    (args.output / "materialization.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(receipt, ensure_ascii=False))


if __name__ == "__main__":
    main()
