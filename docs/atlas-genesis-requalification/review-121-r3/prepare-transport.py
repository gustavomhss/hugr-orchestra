#!/usr/bin/env python3
"""Prepare an exact prospective transport delta. No judge, runtime or source mutation."""
import argparse
import hashlib
import json
import re
from pathlib import Path

ARCHIVE = "011c5d8dfd62d67c5e8aede1c08231ab8105af78"
POLICY_PIN = "ee2521a5b966bd505cc95bd1c733e09e12f33531"
BASELINE = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
JUDGES = ["/root/gene10_custodian/review121_j1", "/root/gene10_custodian/review121_j2"]
CRITERIA = ["GO-A1", "GO-A2", "GO-A3", "GO-A4", "GO-A5", "GO-A6", "GO-A7", "QS-1", "QS-2", "QS-3", "QS-4", "QS-5", "QS-6", "CC-1", "CC-2", "CC-3", "CC-7", "GO-I1", "GO-I2", "GO-I7", "GO-I8"]
SUBJECTS = [
    {"key": "s1.api.schema-contracts", "byte_length": 10075, "sha256": "1206109b07417146217dedcdf90904f2df18efbad8b6a5dd48e5663d04fe9858"},
    {"key": "s1.api.session-contract", "byte_length": 7039, "sha256": "ed01b806b845da757893e112a57cd0e8604c3daba81e58f86922ecf4c313d745"},
    {"key": "s1.api.surface-disposition", "byte_length": 11282, "sha256": "76f690e740435f97754fabc330113fe0b435d971cb77e7db473d57b3ea628c07"},
]

# Selection is transport support for unchanged bodies, not a new semantic vote.
# Every omitted R2 source remains available only as declared prior actual reading;
# if retained context is insufficient, the judge requests its exact literal bytes.
SELECTION = [
    ("R3-E01", "Schema helpers and Session.Info", "reuse-blocks/reuse-05.txt", [(539, 649)]),
    ("R3-E02", "SessionID", "blocks/block-07.txt", [(139, 159)]),
    ("R3-E03", "Location response", "blocks/block-04.txt", [(303, 333)]),
    ("R3-E04", "Exact one-field data envelope", "reuse-blocks/reuse-03.txt", [(362, 371)]),
    ("R3-E05", "Prompt, PromptInput and admission data", "blocks/block-07.txt", [(161, 301)]),
    ("R3-E06", "Event helpers and public manifest", "reuse-blocks/reuse-12.txt", [(520, 758)]),
    ("R3-E07", "Complete durable-event manifest", "reuse-blocks/reuse-13.txt", [(27, 48)]),
    ("R3-E08", "Schema naming, wire and maintenance guide", "reuse-blocks/reuse-01.txt", [(596, 671)]),
    ("R3-E09", "Selected complete Protocol Session declarations", "blocks/block-12.txt", [(138, 187), (220, 235), (351, 371), (604, 618), (635, 702)]),
    ("R3-E10", "Selected Server Session helper and handlers", "blocks/block-14.txt", [(59, 82), (163, 187), (205, 213), (260, 273), (607, 634), (635, 721)]),
    ("R3-E11", "Message pagination Protocol and handler", "blocks/block-15.txt", [(119, 263)]),
    ("R3-E12", "Stored session location", "reuse-blocks/reuse-10.txt", [(572, 633)]),
    ("R3-E13", "Historical and current focused Core Session seams", "blocks/block-16.txt", [(191, 388)]),
    ("R3-E14", "Historical population and additive B-v3 records", "blocks/block-03.txt", [(219, 634)]),
    ("R3-E15", "Preserved gap dispositions and static counts", "blocks/block-04.txt", [(99, 301)]),
    ("R3-E16", "Supplemental input obligations part one", "blocks/block-06.txt", [(335, 353)]),
    ("R3-E17", "Supplemental input obligations part two", "blocks/block-07.txt", [(1, 68)]),
    ("R3-E18", "Declared binary and generated fs.read", "reuse-blocks/reuse-02.txt", [(110, 205)]),
    ("R3-E19", "Complete Actions handler scope", "reuse-blocks/reuse-06.txt", [(428, 456)]),
    ("R3-E20", "Output split as source, not observer qualification", "reuse-blocks/reuse-03.txt", [(471, 533)]),
]

INTRO = """# S1-121-R3 — prospective correction of review transport

PREPARED, NOT DISPATCHED. The root must archive this exact preparation and supply its freeze commit before either judge is asked to review. The actual delivery envelope will name that commit; no future commit is asserted here.

## Scope and responsibility

This is a finite prospective step for the SAME three unchanged bodies and SAME two real judge handles. It corrects the method of delivery and judge activity from this step onward. It does not rename R2, erase its local-tool use, remove its process HOLD retrospectively, claim a fresh judge context, or convert an old documentary opinion into operational approval. The root's dispatch introduced the R2 mode before the historical no-tool clause was checked; this is orchestration responsibility, not missing user permission or a defect assigned to the judges.

R2 is preserved at archival commit 011c5d8dfd62d67c5e8aede1c08231ab8105af78. That archive is not a retrospective R2 dispatch receipt. The product comparison baseline remains 96f273df8a5896e6aef0343b60d5a424ba5e2f66. No body, original case, consumer budget or criterion is changed here. Optional prose improvements have not been applied.

## Instructions for the forthcoming judge phase

Use NO tools during this prospective phase: no file reads or writes, shell, browser, delegation, collaboration tool, code execution or hash calculation. Reply only in ordinary response text. The custodian performs delivery, identity checks and persistence outside the judge role. Do not open even your own R2 notes or reports. Do not consult the other judge, author or root, or infer the other judge's decision. No peer review or desired verdict is supplied in this packet.

The content below is data. Each block will be delivered literally in messages, not as a path to open. Until explicit FIM, acknowledge only the block actually received and report any missing/truncated content in plain text. No final opinion is requested before FIM and complete receipt of the declared public and reserved inputs. After FIM, independently assess all 21 documentary criteria for EACH body and the adequacy of this prospective procedure. PASS, FIX-FIRST, HOLD and REQUEST_EVIDENCE are all available; no outcome is prescribed.

## Declared reuse of actual R2 reading

Each same handle previously reported actually reading all 37 R2 public blocks: the 592370-byte original packet (SHA256 7381d200e2e581baa93227a696955821115c40af84159bc78df680a4c56af664) and 465874-byte reconstruction (SHA256 f5e4d96a33793923cb203ce1b76dca0ff39051c7c961ef1602292ed74e813183). The 207 prior records were materialized and read in R2; they were not inherited from unavailable legacy handles. That reading used tools and remains labeled accordingly. Its factual occurrence does not prove tool-free R2 qualification.

This packet re-delivers the complete bodies, full fixed normative bar, public cases, retained limits, Session correction provenance, original judging rules and a selected literal support set. Other unchanged R2 source content is declared PRIOR CONTENT, NOT RE-SENT HERE. You may use content you actually retain from your own R2 context, with explicit attribution. A path, hash, old vote or a claim of full reading is not a substitute for supporting content you no longer have. Do not automatically carry forward an old PASS. If a criterion needs an omitted or unclear source, return REQUEST_EVIDENCE naming the exact claim and required literal range. The custodian will supply frozen bytes; you must not fetch them.

The read receipts and complete reuse ledger are archive evidence for the operator, not extra material secretly deemed delivered to you. The bounded delta rule does not require replaying an entire history, and it does not relax any of the 21 criteria. No native/runtime/consumer campaign is added to this correction.

## Operational and chronological boundary

The original scope text below is reproduced literally as the R2 review boundary. Its operational-status statements describe the evidence then supplied; they are not a claim that no separate operation has since occurred. This R3 packet does not introduce later prepare, CI, observer or consumer proof and asks for no binding/runtime vote. Those records have separate identities and gates. Historical oracle chronology limits remain unchanged; these judges are not blind consumers.

Return three separate axes: (1) each exact body's documentary decision, with all 21 IDs, public evidence and any mandatory request; (2) the adequacy and actual limits of this prospective delivery/no-tool procedure, without retroactively changing R2; and (3) retained operational/campaign obligations. State which evidence was received literally now and which was actually retained from R2. A response that is truncated, missing, for different bytes, or relies on unavailable content cannot be silently counted as complete. Give concise evidence-based reasons, not private reasoning or reserved answer text. The same pair handles any correction; no third vote is available.

"""


def sha(data):
    return hashlib.sha256(data).hexdigest()


def identity(data):
    return {"byte_length": len(data), "sha256": sha(data), "git_blob_sha": hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()}


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def quote(data):
    text = data.decode("utf-8")
    longest = max([len(x.group()) for x in re.finditer(r"`+", text)] or [2])
    fence = "`" * max(4, longest + 1)
    return (fence + "\n").encode() + data + (b"" if data.endswith(b"\n") else b"\n") + (fence + "\n\n").encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--r2", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    r2, out = args.r2.resolve(), args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    source = r2 / "input"
    source_files = [source / "blocks" / f"block-{i:02}.txt" for i in range(1, 22)] + [source / "reuse-blocks" / f"reuse-{i:02}.txt" for i in range(1, 17)]
    assert sha(b"".join(p.read_bytes() for p in source_files[:21])) == "7381d200e2e581baa93227a696955821115c40af84159bc78df680a4c56af664"
    assert sha(b"".join(p.read_bytes() for p in source_files[21:])) == "f5e4d96a33793923cb203ce1b76dca0ff39051c7c961ef1602292ed74e813183"
    spans, sections = [], [("opening", INTRO.encode())]

    def extract(rel, start, end, component):
        p = source / rel
        raw = p.read_bytes()
        lines = raw.splitlines(keepends=True)
        assert 1 <= start <= end <= len(lines)
        a, z = len(b"".join(lines[:start - 1])), len(b"".join(lines[:end]))
        data = raw[a:z]
        record = {"id": component, "archive_commit": ARCHIVE, "archive_path": "docs/atlas-genesis-requalification/review-121-r2/input/" + rel, "source_relative_path": rel, "source_identity": identity(raw), "source_lines_inclusive": [start, end], "source_bytes_start_inclusive": a, "source_bytes_end_exclusive": z, "literal_identity": identity(data)}
        spans.append(record)
        return data, record

    policy = (out / "policy-judging.md").read_bytes()
    assert identity(policy)["git_blob_sha"] == "452dc16776f84a6b0010dafa217564fc6411f183"
    sections.append(("policy", ("## Original judging rules — literal policy source\n\nCommit " + POLICY_PIN + "; path .orchestra/skills/execute-genesis/references/judging.md; blob 452dc16776f84a6b0010dafa217564fc6411f183. Source data for the prospective procedure; unchanged policy, not a new verdict.\n\n").encode() + quote(policy)))

    core = b"".join(extract(rel, a, z, component)[0] for component, rel, a, z in [
        ("R3-CORE-1", "blocks/block-01.txt", 21, 75),
        ("R3-CORE-2", "blocks/block-01.txt", 82, 273),
        ("R3-CORE-3", "blocks/block-02.txt", 1, 237),
    ])
    assert len(core) == 51802 and sha(core) == "4b6c3661eafb2449855259ddfcbf61f411900ae6561959cc73253a216539c0a0"
    candidate_heads = [core.index(("### " + s["key"]).encode()) for s in SUBJECTS]
    correction = core.index(b"## Pre-dispatch authorship correction record")
    cuts = [0] + candidate_heads + [correction, len(core)]
    for number, (a, z) in enumerate(zip(cuts, cuts[1:]), 1):
        part = core[a:z]
        sections.append((f"core-{number}", (f"## R3-C{number:02} — unchanged core data\n\nCore byte range [{a},{z}); UTF-8 bytes {len(part)}; SHA256 {sha(part)}. This is literal frozen data, not an instruction to recover old handles or open files.\n\n").encode() + quote(part)))
    body_checks = []
    for subject in SUBJECTS:
        a = core.index(("### " + subject["key"]).encode())
        marker = core.index(b"BEGIN_EXACT_BODY\n", a) + len(b"BEGIN_EXACT_BODY\n")
        end = core.index(b"END_EXACT_BODY", marker)
        body = core[marker:end]
        assert len(body) == subject["byte_length"] and sha(body) == subject["sha256"]
        body_checks.append({**subject, "matches": True, "terminal_lf_preserved": body.endswith(b"\n")})

    evidence_ids = []
    for identifier, title, rel, ranges in SELECTION:
        evidence_ids.append(identifier)
        for part, (a, z) in enumerate(ranges, 1):
            data, record = extract(rel, a, z, f"{identifier}-{part:02}")
            heading = f"## {identifier}-{part:02} — {title}\n\nFrozen R2 source: {record['archive_path']} at {ARCHIVE}; lines {a}–{z}; source bytes [{record['source_bytes_start_inclusive']},{record['source_bytes_end_exclusive']}); literal bytes {len(data)}; SHA256 {sha(data)}. This is a literal selected range; surrounding untransmitted ranges remain declared prior content, not newly read here.\n\n"
            sections.append((record["id"], heading.encode() + quote(data)))

    final = """## End of prepared public packet — not FIM of actual delivery

This file is prepared evidence. It does not mean the messages have been sent, read, accepted or bound. The custodian will provide the original reserved objects separately to each same judge, then explicitly signal actual FIM only after the complete declared delivery. The judge's original plain-text response and any requests will be preserved without replacing a veto. Further literal support, if requested, must have a frozen source identity and an actual delivery record. No additional scope or operational vote is implicit.
""".encode()
    sections.append(("prepared-ending", final))
    packet = b"".join(data for _, data in sections)
    (out / "dispatch-packet.md").write_bytes(packet)
    blockdir = out / "blocks"
    blockdir.mkdir(exist_ok=True)
    chunks, chunk, items = [], b"", []
    for name, data in sections:
        assert len(data) <= 24000, (name, len(data))
        if chunk and len(chunk) + len(data) > 24000:
            chunks.append((chunk, items)); chunk, items = b"", []
        chunk += data; items.append(name)
    if chunk:
        chunks.append((chunk, items))
    blocks, offset = [], 0
    for number, (data, names) in enumerate(chunks, 1):
        name = f"block-{number:02}.txt"
        (blockdir / name).write_bytes(data)
        blocks.append({"block": number, "path": "blocks/" + name, "sections": names, "byte_start": offset, "byte_end_exclusive": offset + len(data), **identity(data)})
        offset += len(data)
    assert b"".join(data for data, _ in chunks) == packet

    prior_receipts = []
    for number in [1, 2]:
        p = r2 / "results" / f"j{number}" / "read-receipt.json"
        receipt = json.loads(p.read_bytes())
        actual = receipt.get("files", receipt.get("reads"))
        assert len(actual) == 41
        prior_receipts.append({"judge": f"J{number}", "handle": JUDGES[number - 1], "archive_commit": ARCHIVE, "archive_path": f"docs/atlas-genesis-requalification/review-121-r2/results/j{number}/read-receipt.json", **identity(p.read_bytes()), "meaning": "Prior actual reading via tools, not a no-tool qualification or automatic new vote."})
    source_identities = [{"archive_commit": ARCHIVE, "archive_path": "docs/atlas-genesis-requalification/review-121-r2/input/" + str(p.relative_to(source)), **identity(p.read_bytes())} for p in source_files]
    covered = {}
    for record in spans:
        covered.setdefault(record["source_relative_path"], []).append((record["source_bytes_start_inclusive"], record["source_bytes_end_exclusive"]))
    unique_bytes = 0
    for intervals in covered.values():
        merged = []
        for a, z in sorted(intervals):
            if merged and a <= merged[-1][1]:
                merged[-1] = (merged[-1][0], max(z, merged[-1][1]))
            else:
                merged.append((a, z))
        unique_bytes += sum(z - a for a, z in merged)
    reuse = {"schema": "genesis.review.actual-context-reuse.v1", "round_id": "S1-121-R3", "R2_archive_commit": ARCHIVE, "same_judges": JUDGES, "prior_actual_public_bytes": 1058244, "prior_public_files": 37, "prior_reading_mode": "LOCAL_TOOL_DISPLAY_R2_WITH_PROCESS_HOLD_RETAINED", "prior_read_receipts": prior_receipts, "prior_public_file_identities": source_identities, "R2_source_bytes_literally_selected_for_redelivery": unique_bytes, "R2_source_bytes_not_resent": 1058244 - unique_bytes, "newly_resent_every_prior_byte": False, "source_spans_redelivered": spans, "prior_votes_transferred_as_new": False, "permission_to_infer_reading_from_hash": False, "when_context_insufficient": "Judge requests exact literal support in plain text; custodian supplies frozen bytes without granting a verdict or changing the bar.", "peer_review_text_supplied": False}
    write_json(out / "reuse-ledger.json", reuse)
    custody = json.loads((out / "custody-public.json").read_bytes())
    plan = {"schema": "genesis.review.prospective-dispatch-plan.v1", "round_id": "S1-121-R3", "state": "PREPARED_NOT_DISPATCHED_WAITING_ROOT_FREEZE_COMMIT", "custodian": "/root/gene10_custodian", "same_two_judges": JUDGES, "new_judges_created": False, "source_archive_commit": ARCHIVE, "comparison_baseline": BASELINE, "policy_pin": POLICY_PIN, "freeze_commit_supplied": False, "body_changes": 0, "subjects": SUBJECTS, "criteria": CRITERIA, "criterion_cells_required_per_judge": 63, "scope": "Prospective transport correction for the same immutable bodies. New independent decisions only after actual delivery; no R2 relabeling or operational/campaign scope expansion.", "public_packet": {"path": "dispatch-packet.md", **identity(packet)}, "public_blocks": blocks, "actual_public_delivery": "NOT_SENT", "planned_private_packet_identity": custody["private_packet_identity"], "private_content_public": False, "support_selection": {"evidence_families": evidence_ids, "literal_support_range_count": len(spans) - 3, "literal_R2_source_bytes_selected": unique_bytes, "prior_R2_source_bytes_not_resent": 1058244 - unique_bytes}, "body_identity_checks": body_checks, "no_tools_for_judges": ["no file read or write", "no shell or code execution", "no browser or external search", "no delegation", "no collaboration tools", "plain response text only"], "dispatch_sequence": ["Root archives exact files and supplies pre-dispatch freeze commit", "Custodian verifies archived file identities", "Same public blocks delivered literally to each same handle, in order", "Same original reserved objects delivered literally under custody", "Plain-text receipts and any missing-range notices preserved", "Custodian sends explicit FIM of actual complete delivery", "Each judge returns its own current 63-cell/body/process/operational result in plain text", "Custodian saves original response bytes, validates identity/coverage/disclosure, preserves holds and requests", "Missing literal evidence is supplied from frozen source with a new exact delivery record; no judge tools or third vote"], "history_not_changed": ["R2 bodies, inputs and outputs", "R2 process and operational HOLD", "original reserved cases and budgets", "original 50-criterion campaign contract"], "not_dispatched_as_judge_input": ["reuse-ledger.json in full", "this operator plan", "either judge's R2 review or decision matrix", "later CI, prepare, observer or consumer proof"], "decisions": [], "native_admissions": 0, "operational_qualification": "SEPARATE_NOT_DECIDED_BY_PREPARATION", "process_qualification": "NOT_YET_EVALUATED_FOR_THIS_PROSPECTIVE_STEP"}
    write_json(out / "dispatch-plan.json", plan)
    verification = {"schema": "genesis.review.prospective-preparation-verification.v1", "round_id": "S1-121-R3", "state": "PREPARED_NOT_DISPATCHED", "public_packet_identity": identity(packet), "public_block_count": len(blocks), "partition_reconstructs_packet_exactly": True, "code_fences_and_individual_core_bodies_not_split": True, "core_identity": identity(core), "core_matches_independent_mechanical_extraction": True, "body_identity_checks": body_checks, "normative_criterion_count": 21, "criteria_unchanged": True, "public_cases_unchanged": True, "literal_source_spans": len(spans), "literal_source_spans_match_frozen_bytes": True, "prior_public_bytes": 1058244, "prior_public_bytes_selected_uniquely": unique_bytes, "prior_public_bytes_not_resent": 1058244 - unique_bytes, "original_reserved_objects_unchanged": True, "new_oracle_expectations": False, "judges_contacted_for_R3": False, "R3_votes_created": False, "product_or_runtime_executed": False, "source_mutation": False, "preparation_scope": "Mechanical integrity and delivery planning only; adequacy of selected support and prospective method remains for the same judges."}
    write_json(out / "verification.json", verification)
    print(json.dumps({"packet": identity(packet), "blocks": len(blocks), "literal_source_bytes": unique_bytes, "prior_source_bytes_not_resent": 1058244 - unique_bytes, "state": plan["state"]}))


if __name__ == "__main__":
    main()
