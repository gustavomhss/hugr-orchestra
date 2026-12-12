#!/usr/bin/env python3
"""Finalize exact public input representation after both actual GLOBAL responses.

Supply a preserved final input JSON and a new output directory. This assembles
archival bytes and validates response structure only. It never runs the binding
builder, reviewed code, product, tests, Git, CAS, or reviewer dispatch.
"""
import argparse
import copy
import hashlib
import json
import re
from pathlib import Path
from jsonschema import Draft202012Validator


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def identity(path, raw):
    return {"path": str(path), "bytes": len(raw), "sha256": digest(raw)}


def checked(item):
    p = Path(item["path"])
    raw = p.read_bytes()
    if "bytes" in item:
        assert len(raw) == item["bytes"], (str(p), "byte length")
    if "sha256" in item:
        assert digest(raw) == item["sha256"], (str(p), "SHA256")
    raw.decode("utf-8")
    return raw


def append_literal(buffer, label, raw):
    buffer.extend(("\nBEGIN_ARCHIVED_LITERAL " + label + "\n").encode())
    start = len(buffer)
    buffer.extend(raw)
    end = len(buffer)
    buffer.extend(("\nEND_ARCHIVED_LITERAL " + label + "\n").encode())
    return [start, end]


def parse_coverage(raw, expected):
    pattern = re.compile(
        r"^\|\s*\[[^\]]+\]\(sandbox:([^)]*)\)\s*\|\s*([\d.,]+)"
        r"\s*\|\s*`([0-9a-f]{64})`\s*\|\s*(.*)\|\s*$"
    )
    rows, headings, offset = {}, [], 0
    for line in raw.splitlines(keepends=True):
        text = line.decode("utf-8").rstrip("\r\n")
        if text.startswith("#"):
            headings.append({"heading": text, "start": offset})
        match = pattern.match(text)
        if match:
            path, count, reported_hash, coverage = match.groups()
            assert path in expected and path not in rows, path
            exp = expected[path]
            reported_bytes = int(count.replace(".", "").replace(",", ""))
            start_char, end_char = match.span(4)
            labels = []
            for tag in re.findall(r"\*\*([^*]+)\*\*", coverage):
                label = re.match(r"^([DLR](?:/[DLR])*)(?:[.: ]|$)", tag)
                if label:
                    labels.extend(label.group(1).split("/"))
            rows[path] = {
                "author_row_span_in_receipt": [offset, offset + len(line)],
                "author_coverage_span_in_receipt": [
                    offset + len(text[:start_char].encode()),
                    offset + len(text[:end_char].encode()),
                ],
                "author_coverage_verbatim": coverage.rstrip(),
                "reported_labels": sorted(set(labels)),
                "reported_bytes": reported_bytes,
                "reported_sha256": reported_hash,
                "reported_bytes_match_allowed_file": reported_bytes == exp["bytes"],
                "reported_sha256_matches_allowed_file": reported_hash == exp["sha256"],
                "coverage_is_author_claim_not_host_read_attestation": True,
                "whole_file_new_read_inferred": False,
            }
        offset += len(line)
    assert set(rows) == set(expected), (len(rows), len(expected))
    for i, heading in enumerate(headings):
        heading["span_in_receipt"] = [heading.pop("start"),
            headings[i + 1]["start"] if i + 1 < len(headings) else len(raw)]
    return rows, headings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    assert not args.output.exists(), "Use a new output directory; preserved representations are immutable"
    inputs_raw = args.inputs.read_bytes()
    spec = json.loads(inputs_raw)
    assert spec["status"] == "FINAL_INPUT_REPRESENTATION"
    base_raw = checked(spec["base_representation"])
    base_index = json.loads(checked(spec["base_index"]))
    control_raw = checked(spec["authorized_control"])
    control = json.loads(control_raw)
    expected = {f["path"]: f for f in control["allowed_files"]}
    assert len(expected) == 47
    assert set(spec["coverage_receipts"]) == set(base_index["recipient_streams"])
    reviewers = set(base_index["recipient_streams"])
    closures = [e for e in spec["actual_message_events"] if e["unit"] == "FIM_GLOBAL"]
    assert len(closures) >= 2 and {e["recipient"] for e in closures} == reviewers
    for event in closures:
        record = json.loads(Path(event["dispatch_record"]).read_bytes())
        call = record
        for part in event["dispatch_selector"].strip("/").split("/"):
            call = call[int(part)] if isinstance(call, list) else call[part]
        assert call["target"] == event["recipient"]
        assert call["operation"] == "collaboration.followup_task"
        assert call["result"] == "Returned without error"
        assert record["message_sha256"] == event["message"]["sha256"]
        assert record["message_path"] == event["message"]["path"]
    assert set(spec["final_responses"]) == reviewers
    final_schema_raw = checked(spec["final_response_schema"])
    final_schema = json.loads(final_schema_raw)
    Draft202012Validator.check_schema(final_schema)
    final_validation = {}
    for reviewer, item in spec["final_responses"].items():
        raw = checked(item["original"])
        value = json.loads(raw)
        preservation = json.loads(checked(item["preservation_record"]))
        assert preservation["complete_response_visible"] is True
        assert preservation["original"]["sha256"] == digest(raw)
        assert value["reviewer"] == reviewer
        assert value["candidate_id"] == base_index["candidate_id"]
        if "execution_id" in value:
            assert value["execution_id"] == base_index["execution_id"]
        errors = list(Draft202012Validator(final_schema).iter_errors(value))
        assert not errors, [(list(e.absolute_path), e.validator) for e in errors]
        assert value["response_mode"] == "DECISION"
        assert value["requests_for_evidence"] == []
        cells = [c for e in value["entries"] for c in e["criteria"]]
        assert len(value["entries"]) == 9 and len(cells) == 36
        final_validation[reviewer] = {"schema_valid": True, "entries": 9, "cells": 36,
            "requests_for_evidence": 0,
            "execution_id_field_present": "execution_id" in value,
            "author_verdict_values": [c["verdict"] for c in cells],
            "scope": "Schema and identity constants only; no custodian semantic vote"}

    bundle = bytearray(base_raw)
    bundle.extend(b"\nBEGIN_FINAL_INPUT_REPRESENTATION_EXTENSION\n")
    bundle.extend((
        "Final archival representation of actual public review inputs at the declared cutoff. "
        "This compiled archive was not sent to reviewers as a new request. The prefix is "
        "the immutable historical base through authorization; its then-provisional labels "
        "remain historical data. Current completeness and explicit trace limits are in the "
        "final index below. Exact source storage does not assert whole-file reading. "
        "Incoming reviewer receipts are kept in a separate support archive, not in outgoing "
        "message streams. No host payload or tool-output byte attestation is claimed.\n"
    ).encode())
    support = bytearray("PUBLIC CUSTODY SUPPORT — NOT OUTGOING REVIEWER MESSAGES\n".encode())
    support_catalog = []
    support_by_identity = {}

    def support_file(path, role, pinned=None):
        raw = checked(pinned or {"path": path})
        key = (str(path), digest(raw))
        if key in support_by_identity:
            return support_by_identity[key]
        sid = "X-R%03d" % (len(support_catalog) + 1)
        row = {"id": sid, **identity(path, raw), "role": role,
               "literal_span_in_support_archive": append_literal(support, sid, raw)}
        support_catalog.append(row)
        support_by_identity[key] = sid
        return sid

    messages, catalog, message_id_by_path = [], [], {}
    streams = copy.deepcopy(base_index["recipient_streams"])
    for event in spec["actual_message_events"]:
        assert event["state"] in {"TOOL_RETURNED_WITHOUT_ERROR", "SEND_MESSAGE_RETURNED_WITHOUT_ERROR", "SEND_MESSAGE_RETURNED_OUTPUT_TRUNCATED"}
        recipient = event["recipient"]
        assert recipient in streams
        msg = event["message"]
        raw = checked(msg)
        key = (msg["path"], digest(raw))
        if key not in message_id_by_path:
            mid = "X-M%03d" % (len(catalog) + 1)
            message_id_by_path[key] = mid
            catalog.append({"id": mid, **identity(msg["path"], raw),
                "literal_span_in_request_representation": append_literal(bundle, mid, raw),
                "recipients": [], "host_payload_attestation": False})
        mid = message_id_by_path[key]
        cat = next(x for x in catalog if x["id"] == mid)
        if recipient not in cat["recipients"]:
            cat["recipients"].append(recipient)
        ordinal = len(streams[recipient]) + 1
        row = {"event_id": event["event_id"],
               "archive_position": ordinal, "archive_position_is_not_dispatch_ordinal": True,
               "ordering": event["ordering"], "type": "sent_message", "recipient": recipient,
               "message": mid, "unit": event["unit"], "sender": event["sender"],
               "operation": event["operation"], "tool_outcome": event["state"],
               "host_payload_attestation": False,
               "dispatch_record": support_file(event["dispatch_record"], "actual dispatch record"),
               "dispatch_selector": event.get("dispatch_selector"),
               "author_receipt_status": event["author_receipt_status"]}
        if event.get("receipt"):
            row["author_receipt"] = support_file(event["receipt"], "author acknowledgment")
        if event.get("after_author_response"):
            row["after_preserved_author_response"] = support_file(event["after_author_response"], "original criterion response preceding this actual request")
        streams[recipient].append(row)
        messages.append(row)

    control_span = append_literal(bundle, "AUTHORIZED_CONTROL_47", control_raw)
    receipts, coverage_by_recipient = {}, {}
    discrepancies = []
    for recipient, item in spec["coverage_receipts"].items():
        raw = checked(item["original"])
        rid = support_file(item["original"]["path"], "complete author coverage receipt",
                           item["original"])
        rows, headings = parse_coverage(raw, expected)
        coverage_by_recipient[recipient] = rows
        receipts[recipient] = {"original": identity(item["original"]["path"], raw),
            "support_artifact": rid, "preservation_record": support_file(
                item["preservation_record"], "receipt preservation and provenance"),
            "labels_meaning": item["labels_meaning"], "section_spans": headings,
            "allowed_file_rows": len(rows), "terminal_newline_added": item["terminal_newline_added"],
            "read_order_not_reconstructed": True, "no_ADMIT_decision_in_this_receipt": True}
        for path, row in rows.items():
            if not row["reported_bytes_match_allowed_file"] or not row["reported_sha256_matches_allowed_file"]:
                discrepancies.append({"recipient": recipient, "path": path,
                    "allowed_identity": expected[path], "receipt_artifact": rid,
                    "author_row_span_in_receipt": row["author_row_span_in_receipt"],
                    "reported_bytes": row["reported_bytes"],
                    "reported_sha256": row["reported_sha256"],
                    "original_preserved": True, "semantic_defect_inferred": False,
                    "resolution": "No silent correction; any actual author clarification is a later record"})

    sources, reused = [], 0
    for n, item in enumerate(control["allowed_files"], 1):
        raw = checked(item)
        sid = "X-S%03d" % n
        at = base_raw.find(raw)
        if at >= 0:
            span = [at, at + len(raw)]
            storage = "exact span in preserved base prefix"
            reused += 1
        else:
            span = append_literal(bundle, sid, raw)
            storage = "exact newly appended public source bytes"
        sources.append({"id": sid, **identity(item["path"], raw),
            "relative_path": item["relative_path"],
            "literal_span_in_request_representation": span, "storage": storage,
            "authorization_count_unchanged": 47,
            "coverage": {r: {"receipt_artifact": receipts[r]["support_artifact"], **rows[item["path"]]}
                         for r, rows in coverage_by_recipient.items()},
            "source_omissions_remain_as_declared_in_literal": True,
            "stored_whole_file_is_not_claim_of_whole_file_new_read": True})

    for record in spec["additional_support_records"]:
        support_file(record["path"], record["role"])
    coverage_updates = []
    for item in spec.get("coverage_updates", []):
        raw = checked(item["original"])
        rid = support_file(item["original"]["path"], item["role"], item["original"])
        row = copy.deepcopy(item)
        row["support_artifact"] = rid
        row["complete_receipt_span"] = [0, len(raw)]
        row["not_outgoing_peer_evidence"] = True
        coverage_updates.append(row)
    supplementary_sources = []
    for item in spec.get("supplementary_literal_sources", []):
        raw = checked(item["source"])
        message_row = next(x for x in catalog if x["path"] == item["message_path"])
        ma, mz = message_row["literal_span_in_request_representation"]
        local_at = bytes(bundle[ma:mz]).find(raw)
        assert local_at >= 0, item["source"]["path"]
        supplementary_sources.append({**copy.deepcopy(item),
            "literal_span_in_request_representation": [ma + local_at, ma + local_at + len(raw)],
            "message_catalog_id": message_row["id"],
            "delivery_mode": "literal_message_only",
            "direct_read_allowlist_expanded": False,
            "author_coverage_requires_separate_receipt": True})
    criterion_responses = []
    for item in spec.get("criterion_responses", []):
        raw = checked(item["original"])
        row = copy.deepcopy(item)
        row["support_artifact"] = support_file(item["original"]["path"], "original author criterion response", item["original"])
        row["author_text_unchanged"] = True
        row["custodian_vote_or_semantic_validation"] = False
        criterion_responses.append(row)
    final_responses = {}
    for reviewer, item in spec["final_responses"].items():
        final_responses[reviewer] = {"original": item["original"],
            "original_support_artifact": support_file(item["original"]["path"],
                "complete original GLOBAL author response; never outgoing peer evidence", item["original"]),
            "preservation_support_artifact": support_file(item["preservation_record"]["path"],
                "GLOBAL preservation and structural validation", item["preservation_record"]),
            "validation": final_validation[reviewer], "author_text_unchanged": True}
    prior_global_originals = []
    for item in spec.get("prior_global_originals", []):
        row = copy.deepcopy(item)
        row["original_support_artifact"] = support_file(item["original"]["path"],
            "preserved earlier GLOBAL original; not eligible for native binding", item["original"])
        row["preservation_support_artifact"] = support_file(item["preservation_record"]["path"],
            "earlier GLOBAL preservation and reported validation errors", item["preservation_record"])
        row["native_builder_input"] = False
        row["original_unchanged"] = True
        prior_global_originals.append(row)
    index = {"artifact": "Traceable continuation of actual public requests and author coverage",
        "status": "FINAL_INPUT_REPRESENTATION_WITH_EXPLICIT_TRACE_LIMITS", "execution_id": base_index["execution_id"],
        "candidate_id": base_index["candidate_id"],
        "base_representation": spec["base_representation"], "base_index": spec["base_index"],
        "base_span_in_request_representation": [0, len(base_raw)],
        "base_archive_commit": spec["base_archive_commit"],
        "input_manifest": identity(args.inputs, inputs_raw),
        "cutoff": spec["cutoff"], "ordering_basis": spec["ordering_basis"],
        "recipient_streams": streams, "extension_message_catalog": catalog,
        "authorized_control": {**spec["authorized_control"], "literal_span": control_span,
                               "prospective_authorization_is_base_message": "M052",
                               "new_authorization_dispatch_inferred": False},
        "coverage_receipts": receipts, "public_source_catalog": sources,
        "coverage_updates": coverage_updates,
        "final_author_coverage_clarifications": spec.get("final_author_coverage_clarifications", []),
        "supplementary_literal_sources": supplementary_sources,
        "criterion_responses": criterion_responses,
        "final_responses": final_responses,
        "prior_global_originals": prior_global_originals,
        "global_recovery_limits": spec.get("global_recovery_limits", []),
        "final_response_schema": spec["final_response_schema"],
        "finalization_basis": "Both actual separate GLOBAL requests dispatched, both complete author responses preserved and structurally valid, no unresolved evidence request in those responses. This is input-archive finalization, not semantic acceptance or native admission.",
        "receipt_identity_discrepancies": discrepancies,
        "receipt_identity_clarifications": spec.get("receipt_identity_clarifications", []),
        "preliminary_diagnostic_correction": spec["preliminary_diagnostic_correction"],
        "read_phase_partial_order": spec["read_phase_partial_order"],
        "bootstrap_gaps": base_index["bootstrap_gaps"],
        "unresolved_or_future_items": spec["unresolved_or_future_items"],
        "aborted_attempts_not_counted_as_sent": spec["aborted_attempts"],
        "supporting_record_catalog": support_catalog,
        "counts": {"base_sent_events": sum(map(len, base_index["recipient_streams"].values())), "extension_sent_events": len(messages),
                   "total_actual_sent_events": sum(map(len, streams.values())),
                   "sent_events_per_recipient": {r: len(v) for r, v in streams.items()},
                   "exact_allowed_source_files": len(sources), "source_bytes": sum(x["bytes"] for x in sources),
                   "source_files_reusing_base_spans": reused,
                   "source_files_appended": len(sources) - reused,
                   "supplementary_literal_source_packets": len(supplementary_sources),
                   "coverage_addenda": len(coverage_updates),
                   "author_criterion_responses": len(criterion_responses),
                   "author_coverage_rows_per_recipient": {r: len(v) for r, v in coverage_by_recipient.items()},
                   "receipt_identity_discrepancies": len(discrepancies),
                   "FIM_B1_sent": sum(e["unit"] == "FIM_B1" for e in messages),
                   "FIM_GLOBAL_sent": sum(e["unit"] == "FIM_GLOBAL" for e in messages),
                   "selected_valid_GLOBAL_originals": len(final_responses),
                   "preserved_complete_earlier_GLOBAL_originals": len(prior_global_originals),
                   "incomplete_earlier_GLOBAL_recovery_records": len(spec.get("global_recovery_limits", []))},
        "limits": ["No host payload export, byte attestation, or tool-read attestation.",
            "Local identity checking does not establish author content reading.",
            "Source bytes and author-specific coverage selectors remain distinct; retained earlier evidence is not a new full read.",
            "Incoming coverage and acknowledgment bodies are support only, never outgoing peer evidence.",
            "Prepared-only packets, planned-only calls, and aborted attempts are not actual sent events.",
            "The original spawn payload is unavailable for both reviewers; configuration is not reconstructed as literal text.",
            "Finalization concerns the input representation at its cutoff; it does not execute the binding builder, native admission, consumers, or final obligations."],
        "host_payload_attestation": False, "product_or_reviewed_code_executed": False}
    index_raw = encoded(index)
    index_span = append_literal(bundle, "FINAL_INPUT_INDEX", index_raw)
    bundle.extend(b"\nEND_FINAL_INPUT_REPRESENTATION_EXTENSION\n")
    assert bundle[:len(base_raw)] == base_raw
    for row in catalog + sources:
        a, z = row["literal_span_in_request_representation"]
        assert bytes(bundle[a:z]) == Path(row["path"]).read_bytes()
    for r, stream in streams.items():
        assert [e["ordinal"] for e in stream[:52]] == list(range(1, 53))
        assert [e["archive_position"] for e in stream[52:]] == list(range(53, len(stream) + 1))
        assert stream[:52] == base_index["recipient_streams"][r]
    all_events = {e["event_id"]: e for stream in streams.values() for e in stream}
    assert len(all_events) == sum(map(len, streams.values()))
    for event in messages:
        for predecessor in event["ordering"].get("after", []):
            assert predecessor in all_events, predecessor
        for other in event["ordering"].get("relative_order_unknown_with", []):
            assert other in all_events, other
    for row in support_catalog:
        a, z = row["literal_span_in_support_archive"]
        assert digest(bytes(support[a:z])) == row["sha256"]
    assert bytes(bundle[index_span[0]:index_span[1]]) == index_raw
    args.output.mkdir(parents=True)
    outputs = {"request-representation.txt": bytes(bundle), "index.json": index_raw,
               "coverage-support.txt": bytes(support), "inputs-snapshot.json": inputs_raw}
    for name, raw in outputs.items():
        (args.output / name).write_bytes(raw)
    verification = {"scope": "Static archival integrity only; not semantic validation",
        "status": "FINAL_INPUT_REPRESENTATION_COMPLETE_AT_DECLARED_CUTOFF", "base_prefix_unchanged": True,
        "old_ordinal_prefixes_unchanged": True, "extension_order_is_explicit_partial_order": True,
        "extension_archive_positions_not_claimed_as_dispatch_order": True,
        "all_catalog_spans_byte_equal": True,
        "allowed_manifest_identities_match_local_files": 47,
        "author_receipt_identity_discrepancies_preserved": discrepancies,
        "embedded_index_span": index_span, "hash_equals_reading": False,
        "host_payload_attestation": False, "product_or_reviewed_code_executed": False,
        "binding_builder_executed": False, "native_admission_executed": False,
        "final_response_validation": final_validation,
        "files": [identity(args.output / n, raw) for n, raw in outputs.items()]}
    (args.output / "verification.json").write_bytes(encoded(verification))
    print(json.dumps({"output": str(args.output), "counts": index["counts"],
                      "files": verification["files"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
