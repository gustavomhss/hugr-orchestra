#!/usr/bin/env python3
"""Prepare private native inputs; never contact Orchestra or admit a prompt.

Run prepare after real C6 PASS, review after real VALID, and present after the
matching native Standard APPROVE. Native tools remain the authority gates.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re

from c6_evidence_v5 import checked_stage
from historical_evidence_v9 import checked_historical_authority, checked_historical_readable
from v11_plan_support import checked_delta, checked_intent, checked_current_bindings, V10_INTENT_SHA
from c6_readable_v11 import checked_c6_readable

SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
HEAD = "3c199f8ba92a808da542b387ef869dacf73cf9a2"
TREE = "e31ac27d009ee9112a62ebce499f7f0b12225614"
BASE = "a20cdb9e3cdb60c1dba51cd525b1666c59d27a07"
ORIGINAL_SHA = "a61ec8b58049064be766ab3152c5c4abb346e20d46caa06d02825ba5932f58ac"
FROZEN_BLOB = "d5acaeaed47de9a5500bd62c9887c506f7180ba8"
HOSTED_DIGEST = "ee6907dbc7a64d4562443c5d571571a395ecf24fe58cb647cde121d2a40f8699"
CARD_ID = 'sol-native-scope-recovery-v11'
OPERATIONAL_METHOD = 'sol-recovery-20261202-v11'
METHOD = "owner-execution-sol-native-scope-v1"
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
ORIGINAL_INTENT_SHA = '8861c75a0005483c19c362cb9ab5da2c8ca43f48820cb0116cb33e5b9c001146'
INTENT_ADDENDUM_SHA = '7b8eddaaa42b23952640e263b3fb6a0185b83f0522b662281e2775255180bfb5'
C7_ADDENDUM = '\nC7 correction for this newly reviewed round:\nThe previous candidate tree 1597b52eefbd131ac840770edea43dd7d4ca7371 failed the qualified diagnostic because its guard inferred missing coercion from toString/valueOf and bypassed a valid Symbol.toPrimitive hook. Preserve every successful String(error) conversion, including a null-prototype record with Symbol.toPrimitive and no toString/valueOf. A successful conversion must run exactly once and keep its returned diagnostic; do not replace it with formatted JSON before attempting that conversion.\nIf the generic String(error) operation in errorMessage throws, handle that failure narrowly at that operation and continue to the existing errorFormat fallback. Preserve nonempty explicit and nested message precedence, native Error behavior, successful custom coercion, opaque/empty-object diagnostics, and all original cases. Do not wrap the whole formatter, errorMessage, or errorData in a broad catch and do not infer coercibility by checking named methods.\nThe production write scope remains only packages/tui/src/util/error.ts; the second and only other write remains the exact frozen packages/tui/test/util/error.test.ts blob d5acaeaed47de9a5500bd62c9887c506f7180ba8, 1995 bytes including terminal LF. Do not add or alter tests, the qualified diagnostic, caller code, configuration, dependencies, or APIs. C22 remains deferred. This addendum is part of a new intent for a new reviewed plan and fresh delegated approval; it does not modify or authorize resumption of the failed v9 held Task.\n'
QUALIFICATION_REPORT = "sol-qualification-write-edit-46543377598.md"
QUALIFICATION_REPORT_SHA = "292e036afefcb155ec705939417ecfe5008dd47edd1fadb854285b89fc58af34"
QUALIFICATION_FILES = {
    QUALIFICATION_REPORT: QUALIFICATION_REPORT_SHA,
    "sol-qualification-write-edit-46543377598.log": "4c9f55a8d0d87a1a1b3cf379f33bbb3a43da574d14b183c820594e6ecfc41f3c",
    "sol-qualification-write-edit-46543377598.result.json": "b2aaf2c4c0359bfef4b303c5782e3cae3ade4a69f3fcb5413d5458a847e6df89",
    "sol-qualification-write-edit-46543377598.source.ts": "9b6a207a9b71c300a958ef5b864cbd9df26e8c556672a4f4e35cc20ab0d57610",
    "sol-qualification-write-edit-46543377598.metadata.json": "8920d568f6420fc9a6dc8ab396a1d51e810b7987a9eab95187f0396f9704f1ae",
    "sol-qualification-write-edit-46543377598.parity.json": "87d085efa7738c8a08a0d9cc837dee86035195043337152f42b322e6cac6ee62",
}
HOST_COORDINATES = ('46870857460', '143434617692', '2')
FINAL_PARITY_FILE = 'qualification-final-runtime-parity.json'
FINAL_PARITY_SHA = '31ae4da69ca23dc23f53c7c9ba4dad66ffcd0b39a331bf1451512318fbfb89a0'
OLD_PLAN = "evt_maestro_plan_revision_24d1ec3cac24039b09a6800670a554e5261702777ed0ce6cfc0384f1f955e1eb"
OLD_CONTEXT = "evt_maestro_context_871336c271eb8641585a1be3f4142120af23c30bf7cc9d486d8bfcf40960a573"
OLD_RUNTIME = "cd9a06ce3aa7c568109cd57e5ce3b7ee39d47207"
OLD_C6 = "169c0b6f466141868dcff27386966514cd9b2cbf7c7ba1d490a744728943e2d1"
CHECKS = [
    {"id": "01-baseline-linux", "status": "PASS", "detail": "Exact official B, four source cases passed, 46443074564/141933042521 attempt 1"},
    {"id": "02-negative-linux", "status": "PASS", "detail": "Exact official N, four original passes and only expected unchanged String(error) failure, 46443076920/141933050905 attempt 1"},
    {"id": "03-typecheck-linux", "status": "PASS", "detail": "Whole case workspace, 31/31, 46443059253/141932998569 attempt 1"},
    {"id": "04-lint-focused-linux", "status": "PASS", "detail": "Exact scoped TUI and Session UI, 46443074905/141933043524 attempt 1"},
    {"id": "05-guards-linux", "status": "PASS", "detail": "Exact canonical case guard passed on Linux Actions 46416784414/141841408950 attempt 1."},
    {"id": "06-hosted-plan-payload", "status": "PASS", "detail": HOSTED_DIGEST},
]


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def read_json(path):
    return json.loads(Path(path).read_bytes())


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def save(out, name, raw):
    path = out / name
    if path.exists():
        require(path.read_bytes() == raw, "Refusing to replace different prepared content: " + str(path))
        return
    with path.open("xb") as target:
        os.chmod(path, 0o600)
        target.write(raw)


def replace_once(text, old, new):
    require(text.count(old) == 1, "Expected one original binding: " + old)
    return text.replace(old, new, 1)


def native_record(path):
    wrapper = read_json(path)
    data = wrapper.get("data", wrapper)
    require(isinstance(data, dict), "Native record data must be an object")
    return {**data, "id": wrapper.get("id", data.get("id"))}


def host_path(value, name):
    require(isinstance(value, str) and value and
            not any(ord(character) < 32 for character in value) and
            not any(token in value for token in ("`", "{{", "}}", "REPLACE_WITH_")),
            "Missing actual observed " + name)
    path = PurePosixPath(value)
    require(path.is_absolute() and str(path) == value and ".." not in path.parts,
            "Use the canonical absolute Linux path for " + name)
    return path


def regular_bytes(path, description):
    require(path.is_file() and not path.is_symlink(), description + " must be a regular file")
    return path.read_bytes()


BASELINE_RUNTIME = 'c88a2cab724a337e0327987816639622d3ad3b04'

def qualification_evidence(args, bindings):
    directory = Path(args.qualification_directory)
    require(directory.is_absolute() and directory.is_dir() and not directory.is_symlink(),
            "Use the absolute local qualification package directory")
    readable = host_path(bindings.get("reviewerReadableOutputDirectory"), "reviewerReadableOutputDirectory")
    report_path = host_path(bindings.get("qualificationReportPath"), "qualificationReportPath")
    require(readable.name == "tool-output", "Observed readable directory must be the actual TRUNCATION_DIR")
    require(report_path.parent == readable and report_path.name == QUALIFICATION_REPORT,
            "Qualification report must be a flat file in the observed reviewer-readable directory")
    require(not readable.is_relative_to(PurePosixPath("/home/runner/work/hugr-orchestra/hugr-orchestra")),
            "Qualification evidence must remain outside the case checkout")
    require(bindings.get("qualificationReportReadbackSHA256") == QUALIFICATION_REPORT_SHA,
            "Missing matching actual host qualification report readback hash")
    files = []
    for name, expected in QUALIFICATION_FILES.items():
        raw = regular_bytes(directory / name, "Qualification evidence " + name)
        require(sha(raw) == expected, "Qualification evidence bytes/hash differ: " + name)
        files.append({"file": name, "bytes": len(raw), "sha256": expected})
    final_parity_raw = regular_bytes(directory / FINAL_PARITY_FILE, "Final runtime source comparison")
    require(sha(final_parity_raw) == FINAL_PARITY_SHA and json.loads(final_parity_raw).get("runtime") == BASELINE_RUNTIME,
            "The final runtime source comparison changed or is absent")
    token = "{{QUALIFICATION_REPORT_ABSOLUTE_PATH}}"
    rendered = {}
    templates = {}
    for name in ("acceptance-copy.md", "workcard-supplement.md"):
        raw = regular_bytes(directory / name, "Qualification copy " + name)
        text = raw.decode()
        require(text.count(token) == 1 and QUALIFICATION_REPORT_SHA in text,
                "Qualification copy lacks its unique path token or fixed report hash: " + name)
        require("## Success Criteria" not in text, "Qualification copy must not duplicate Success Criteria")
        if name == "acceptance-copy.md":
            require("Finding disposition remains with the independent reviewer" in text and
                    "does not close C1" not in text,
                    "Use the independent reviewer disposition wording in the acceptance copy")
        text = text.replace(token, str(report_path), 1)
        require("{{" not in text and "}}" not in text and "REPLACE_WITH_" not in text,
                "Unresolved qualification copy placeholder: " + name)
        rendered[name] = text.strip()
        templates[name] = {"bytes": len(raw), "sha256": sha(raw), "renderedSHA256": sha(text.strip().encode())}
    provenance = {
        "kind": "operator-documentary-evidence",
        "historicalC88ComponentSourceParity": {"sha256": FINAL_PARITY_SHA, "runtime": BASELINE_RUNTIME, "count": 14},
        "reviewerReadableOutputDirectory": str(readable),
        "qualificationReportPath": str(report_path),
        "qualificationReportSHA256": QUALIFICATION_REPORT_SHA,
        "qualificationReportReadbackSHA256": bindings["qualificationReportReadbackSHA256"],
        "files": files, "templates": templates,
        "hostObservation": "directory and report path/hash supplied from actual operator readback; no host filesystem access by this generator",
    }
    historical_note = "Historical C1 component evidence through c88, retained verbatim below. Active runtime qualification and current C6 use the explicit v9 bindings in this card.\n\n"
    return provenance, historical_note + rendered["acceptance-copy.md"], historical_note + rendered["workcard-supplement.md"]


def analyzer_preflight(args, bindings):
    if not args.analyzer_preflight:
        require(bindings.get("analyzerPreflightSHA256") in (None, ""),
                "Provide the actual analyzer preflight file for its supplied hash")
        return None, None
    raw = regular_bytes(Path(args.analyzer_preflight), "Actual analyzer preflight")
    require(isinstance(bindings.get("analyzerPreflightSHA256"), str) and
            re.fullmatch("[a-f0-9]{64}", bindings["analyzerPreflightSHA256"]) and
            sha(raw) == bindings["analyzerPreflightSHA256"],
            "Actual analyzer preflight bytes/hash differ")
    result = json.loads(raw)
    require(isinstance(result, dict) and result.get("schema") == "sol-review-analyzer-preflight-v1" and
            result.get("runtimeRevision") == RUNTIME, "Analyzer preflight schema/runtime differs")
    toolkit = host_path(result.get("toolkitRoot"), "analyzer toolkitRoot")
    evidence = result.get("evidence")
    require(isinstance(evidence, list) and len(evidence) == 2 and
            all(isinstance(item, dict) for item in evidence), "Missing the two actual analyzer observations")
    versions = {"ast-grep": "0.45.3", "gitleaks": "8.30.1"}
    require({item.get("id") for item in evidence} == set(versions), "Analyzer roster differs")
    for item in evidence:
        name = item["id"]
        version = versions[name]
        directory = toolkit / "engines" / name / (version + "-linux-x64")
        require(item.get("version") == version and item.get("target") == "linux-x64" and
                item.get("status") == "ready" and item.get("nativeLocateMatches") is True,
                "Analyzer is not actually ready through its native locator: " + name)
        require(item.get("directory") == str(directory) and item.get("executable") == str(directory / name),
                "Analyzer path differs from the observed effective toolkit cache: " + name)
        require(isinstance(item.get("executableSHA256"), str) and
                re.fullmatch("[a-f0-9]{64}", item["executableSHA256"]), "Missing actual analyzer executable hash: " + name)
        require(isinstance(item.get("versionOutput"), str) and
                any(token in (version, "v" + version) for token in item["versionOutput"].split()),
                "Actual analyzer version readback differs: " + name)
    return {"sha256": sha(raw), "bytes": len(raw), "schema": result["schema"],
            "runtimeRevision": RUNTIME, "toolkitRoot": str(toolkit), "evidence": evidence}, raw


def prepare(args, out):
    b = read_json(args.bindings)
    checked_current_bindings(b)
    require(b.get("sessionID") == SID and b.get("projectID") == PROJECT, "Wrong recovery Session/project")
    for name, prefix in (("planRevisionID", "evt_maestro_plan_revision_"), ("contextRecordID", "evt_maestro_context_")):
        require(re.fullmatch(prefix + "[a-f0-9]{64}", b.get(name, "")), "Missing real " + name)
    for name in ("revisionHash", "contextHash", "c6ReadbackSHA256"):
        require(re.fullmatch("[a-f0-9]{64}", b.get(name, "")), "Missing real " + name)
    require(b.get("runtimeRevision") == RUNTIME, "Runtime binding differs from the qualified v5 runtime")
    require(all(re.fullmatch("[1-9][0-9]*", str(b.get(name, ""))) for name in ("hostRun", "hostJob"))
            and type(b.get("hostAttempt")) is int and b["hostAttempt"] >= 1, "Missing actual Actions coordinates")
    require(type(b.get("catalogAfterSeq")) is int and b["catalogAfterSeq"] >= 7494,
            "Missing actual pre-admission boundary for the v5 continuation")
    require(isinstance(b.get("catalogCallEventID"), str) and
            re.fullmatch("evt_[A-Za-z0-9_]+", b["catalogCallEventID"]), "Missing actual catalog call event ID")
    require(tuple(str(b[k]) for k in ("hostRun", "hostJob", "hostAttempt")) == HOST_COORDINATES,
            "Actual bindings differ from the host selected for this v5 package")
    source = Path(args.source_validation_text).read_bytes()
    require(source.count(b"BEGIN WORK CARD\n") == 1 and source.count(b"\nEND WORK CARD") == 1, "Ambiguous original card markers")
    card_bytes = source.split(b"BEGIN WORK CARD\n", 1)[1].split(b"\nEND WORK CARD", 1)[0]
    require(len(card_bytes) == 7128 and sha(card_bytes) == ORIGINAL_SHA, "Original card bytes/hash differ")
    original_checks = re.search(rb"Record these exact six checks:\n(\[[^\n]+\])\n", source)
    require(original_checks is not None and json.loads(original_checks[1]) == CHECKS, "Original six checks differ")
    marker = ("Frozen future test at Git blob " + FROZEN_BLOB + ":\n```typescript\n").encode()
    require(source.count(marker) == 1, "Missing unique original frozen test")
    frozen = source.split(marker, 1)[1].split(b"```", 1)[0]
    require(len(frozen) == 1995 and frozen.endswith(b"\n"), "Frozen test bytes/final LF differ")
    require(hashlib.sha1(b"blob " + str(len(frozen)).encode() + b"\0" + frozen).hexdigest() == FROZEN_BLOB, "Frozen Git blob differs")

    c6_raw = Path(args.c6_readback).read_bytes()
    require(sha(c6_raw) == b["c6ReadbackSHA256"], "C6 readback hash differs")
    c6 = json.loads(c6_raw)
    require((c6.get("result"), c6.get("nativePlanCompared"), c6.get("nativeSessionCompared")) ==
            ("PASS", b["planRevisionID"], SID), "C6 lacks matching native PASS")
    control = c6["manifestControl"]
    require(control["runtimeHead"] == RUNTIME and control["current"] == {"head": HEAD, "tree": TREE}, "C6 case/runtime differ")
    actions = control["actions"]
    require(tuple(str(actions[k]) for k in ("run", "job", "attempt")) ==
            tuple(str(b[k]) for k in ("hostRun", "hostJob", "hostAttempt")), "C6 Actions provenance differs")
    catalog = c6["nativeCatalogDiscovery"]
    require(catalog["afterSeq"] == b["catalogAfterSeq"] and catalog["callEventID"] == b["catalogCallEventID"],
            "C6 catalog window differs")
    require(catalog["afterSeq"] < catalog["call"]["seq"] < catalog["success"]["seq"] < catalog["plan"]["seq"], "Catalog does not precede plan")
    require(control["driverSHA256"] == "b77d34c80b4bbb77d56860ee8e7be9e0c253a86847908f00593c7b1abef44cca" and
            control["verifierSHA256"] == "b0e728628af58761ca6b4ac00f650384e1a1695bc8ebefe8265c94f271f27557" and
            control["catalogSHA256"] == "f00f47a5ee17eedebe074769c2d72841342f9cdf817efedb3fcbe47ba46d63bb" and
            control["handoffVerifierSHA256"] == "d8faae79aa2dc650de66dd09b2cc21cd27b70136f075e7c7c8c5410a70096883",
            "C6 source pins differ")

    authority_stage_raw = regular_bytes(Path(args.runtime_authority_stage_readback), "Actual runtime authority stage readback")
    runtime_authority, runtime_authority_supplement = checked_historical_authority(authority_stage_raw, b)
    delta_stage_raw = regular_bytes(Path(args.runtime_delta_stage_readback), "Actual runtime delta stage")
    runtime_delta, runtime_delta_supplement = checked_delta(delta_stage_raw, b)
    adoption_plan = read_json(args.plan_input)
    adoption_text = adoption_plan["constraints"][-1]["value"]
    require(adoption_plan["methodVersion"] == OPERATIONAL_METHOD and adoption_text.endswith(runtime_delta_supplement),
            "Actual V11 plan must adopt the exact current delta supplement")
    operational_adoption = adoption_text[:-len(runtime_delta_supplement)].rstrip()
    qualification, acceptance_copy, supplement = qualification_evidence(args, b)
    analyzer, analyzer_raw = analyzer_preflight(args, b)
    c6_stage_raw = regular_bytes(Path(args.c6_stage_readback), "Actual C6 delivery readback")
    require(sha(c6_stage_raw) == b.get("c6StageReadbackSHA256"), "Actual C6 delivery readback hash differs")
    c6_delivery, c6_supplement = checked_stage(json.loads(c6_stage_raw), c6_raw, b, HEAD, TREE)
    require(c6_delivery["manifest"]["readbackPath"] == b.get("c6ReviewerReadbackPath") and
            c6_delivery["manifestFile"]["path"] == b.get("c6StageManifestPath") and
            c6_delivery["manifestFile"]["sha256"] == b.get("c6StageManifestSHA256"),
            "Actual C6 reviewer-readable locators differ")

    readable_stage_raw = regular_bytes(Path(args.readable_evidence_stage_readback), "Actual readable evidence stage readback")
    readable_evidence, readable_supplement = checked_historical_readable(readable_stage_raw, b)
    c6_readable_raw = regular_bytes(Path(args.c6_readable_stage_readback), "Current C6 readable stage")
    c6_readable, c6_readable_supplement = checked_c6_readable(c6_readable_raw, b, c6_raw)
    card = card_bytes.decode()
    for old, new in ((OLD_PLAN, b["planRevisionID"]), (OLD_CONTEXT, b["contextRecordID"]), (OLD_RUNTIME, RUNTIME)):
        card = replace_once(card, old, new)
    old_sentence = f"C6 readback SHA-256 {OLD_C6} on Linux Actions 46416784414/141841408950 attempt 1 matched this plan, definition and Session."
    new_sentence = f"C6 readback SHA-256 {b['c6ReadbackSHA256']} on Linux Actions {b['hostRun']}/{b['hostJob']} attempt {b['hostAttempt']} matched this plan, definition and Session."
    card = replace_once(card, old_sentence, new_sentence)
    amendment = 'Historical v4 operational amendment, superseded only by the explicitly enumerated current v5 bindings below: Explicit recovery revision sol-recovery-20261130-v4 continues the same authorized campaign. The terminal v3 checkpoint preserves the original Session through sequence 6036, event evt_22f627a9e001KtET4s4CXJRHXk, finish stop, with active sessions empty. The actual v3 Standard APPROVE remains in native history at sequence 6027, event evt_maestro_review_b4f87bb822a5838ac61882f38bf95d28336661dd1df8f50d4f27a80218232ee0. That receipt is historical evidence only: the tests hunt returned malformed JSON, and the concurrency hunt returned schema-invalid source:null; both entire hunt results were discarded while the prior runtime still permitted APPROVE. It does not establish complete review coverage and must not be reused for validation, presentation or execution. No owner presentation occurred. Preserve that receipt and every earlier event unchanged. The new Linux Actions host is 46569272178/142376167526 attempt 1, with operator-selected final PR1787 runtime c88a2cab724a337e0327987816639622d3ad3b04. The correction gives a governed hunt one native format-only repair for invalid JSON/schema, on the same Session and scope; it does not reopen hunting or coerce returned fields. Persistent invalid output is notExamined and prevents APPROVE, while a confirmed negative remains subject to all existing recorder gates. If no legal verdict is available, the round ends technically without a receipt through the existing LUCY_NO_RECEIPT path. The full validated work card is delivered as data to hunts and verifiers, preserving the report path and hash without granting paths or authority. toolCalls:null, independent authority, all checks/probes and finite seven-control coverage remain unchanged. This is technical recovery, not a waiver or a substitute verdict. Every prior plan field and constraint is retained as historical provenance; this additive amendment supersedes only the current host/runtime/plan-review bindings it names. Read the actual pre-admission head, no earlier than 6036. Obtain a new real successful maestro_workflows call after that boundary and before a new native plan, then its new grounded context. Leave the Session idle. Fresh source-pinned C6 on that new Linux host must bind the actual new plan/catalog/original Session before new VALID and Standard review. Derive sol-native-scope-recovery-v4 only after the actual plan/context IDs and fresh C6 PASS. Never fabricate or replay plan, context, catalog, validation or reviewer IDs. Reuse the unchanged C1 documentary report only with the separate actual fourteen-blob comparison to this final runtime. The report and original qualification remain historical component evidence; no test rerun or whole-runtime qualification is claimed by that comparison. Retain the six historical case checks byte for byte with their original provenance; do not rerun baseline/negative CI or relabel those checks. Preserve original source card 7128 bytes at SHA-256 a61ec8b58049064be766ab3152c5c4abb346e20d46caa06d02825ba5932f58ac, future execution intent 8861c75a0005483c19c362cb9ab5da2c8ca43f48820cb0116cb33e5b9c001146, original Session/project/admission, case HEAD 3c199f8ba92a808da542b387ef869dacf73cf9a2, tree e31ac27d009ee9112a62ebce499f7f0b12225614, review base a20cdb9e3cdb60c1dba51cd525b1666c59d27a07, fourteen Own units, immutable Relay publication, six workflow parameters and ordered future write paths. C1/C6/C7/C10/C12/C20/C32 remain the finite review scope; C22 stays deferred. Recovery keeps xai/grok-4.7 through OpenAI Responses with no variant and output 32768, without changing provider policy. This plan/context turn creates no validation, review, owner presentation/reply, authorization or worker dispatch.\n\nExplicit additive recovery revision sol-recovery-20261201-v5 continues the same authorized campaign from the actual v4 terminal sequence 6120, event evt_22fee2d0f001GDVTUYO8cpTwkz. The durable v4 Standard verdict is FIX_FIRST at sequence 6111, receipt evt_maestro_review_1eeb7e34d141c4dd5429d0b29e096b9c2a89097b83330ceefe3bbbf4a263f655, with two P1 findings. Preserve that receipt and every earlier plan field, constraint and event unchanged as history. The earlier v3 APPROVE at 6027 remains unusable historical coverage; it supplies no approval or execution authority. The active host is Linux Actions 46582435680/142420163318 attempt 1 from host source c09f8a94d09854e51af511866c8b9521367380f0. Installed runtime remains c88a2cab724a337e0327987816639622d3ad3b04, tree 02a6ed77341a59838c6014127f698944cca65c16; immutable case remains HEAD 3c199f8ba92a808da542b387ef869dacf73cf9a2, tree e31ac27d009ee9112a62ebce499f7f0b12225614. The documentary amendment was published at commit 4d894f13441691e4c058cfc7cdd3d1249a3523bd in docs/handoffs/sol-native-review/operational-v5/ and integrated by PR1789 merge edc16b7c58e121b46cc091db0852c0adc2b6aaa6; that documentary merge is not a new installed runtime or case repin. This plan, its matching CURRENT grounded context and the later validated work card explicitly adopt the committed operational amendment at these actual permitted flat saved-output locations: /home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/sol-operational-runtime-authority-v5.json SHA-256 b263954b2ce87cdc6740a7e2ba5dcb17b9ad5e3f8278c9c36a5c80d853a3735a; /home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/runtime-lineage-evidence.json SHA-256 8cdd3349c6dd47b3017f6f982932d213f3c51103e85070a2d071013a713c87d2; /home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output/runtime-gate-runs.json SHA-256 1d67c6c6d604f854ce8dbd85bd5d150a81d90da1c666ff945495e54ec68e4992. Before plan admission the operator must reread all three exact files as canonical regular single-link owner files at mode 0400 and confirm their effective Lucy read and external_directory permissions; absent files or a hash-only reference cannot activate it. For precisely the five fields enumerated next, the amendment takes precedence for current execution identity and qualification attribution. Every original case/published-graph requirement and both conjunctive sets of operator and published graph gates remain required; historical cd9 references retain their original attribution. Explicit field bindings: [{"document":"runtime-authority.json","pointer":"/role","historicalValue":"Deployment qualification for the isolated Actions Linux campaign. The separate case checkout supplies the TUI baseline and published workflow. Native Orchestra executes from this pinned runtime checkout.","effectiveValue":"Deployment qualification for this isolated Actions continuation uses runtime c88a2cab724a337e0327987816639622d3ad3b04. The immutable case supplies the TUI source, published graph and unchanged requirements. Its cd9 runtime receipt describes the previous deployment only."},{"document":"runtime-authority.json","pointer":"/runtimeCommit","historicalValue":"cd9a06ce3aa7c568109cd57e5ce3b7ee39d47207","effectiveValue":"c88a2cab724a337e0327987816639622d3ad3b04"},{"document":"runtime-authority.json","pointer":"/runtimeTree","historicalValue":"4ad0fe6298a5c125c9b294a7907d23e8779ffdfb","effectiveValue":"02a6ed77341a59838c6014127f698944cca65c16"},{"document":"runtime-authority.json","pointer":"/currentRuntimeQualification","historicalValueRef":"https://github.com/gustavomhss/hugr-orchestra/blob/3c199f8ba92a808da542b387ef869dacf73cf9a2/docs/handoffs/sol-native-review/runtime-authority.json#/currentRuntimeQualification","effectiveValueRef":"#/qualification","resolution":"The immutable object remains the full historical cd9 qualification record. It is not the current c88 execution identity. The current qualification is the cumulative object in this amendment; every old subfield reference retains its historical source attribution."},{"document":"relay-workflow.json","pointer":"/nativeOperatorQualification/observedControl/ref","historicalValue":"runtime-authority.json#/currentRuntimeQualification","effectiveValueRef":"#/qualification","resolution":"The observed-control requirement is met through preserved historical controls plus the complete current-runtime delta and separately bound actual current receipts. No requirement is removed."}]. This resolves P1 runtime-authority drift through a versioned field-by-field amendment: historical 89 controls plus complete current production delta qualification and actual current receipts, not a relabeling of cd9 evidence or an unsupported whole-runtime claim from the fourteen-file C1 comparison. The original two case documents remain byte-identical. The second P1 is resolved only by fresh source-pinned C6 on this actual host after the new native catalog call, plan and CURRENT context. Before new VALID or review, stage the exact actual C6 raw readback, attempt provenance, four source-pinned control files and manifest as seven canonical mode-0400 files within the same already permitted tool-output directory; retain actual paths/hashes and all six named negative-control results/JSON pointers in the card, and reread those files before each admission. A preserved old C6 PASS or narrative summary cannot satisfy this gate. Read the actual pre-admission head, no earlier than 6120. Obtain a new real successful maestro_workflows call after that boundary and before the new native plan, then its matching CURRENT context; leave the Session idle. Derive sol-native-scope-recovery-v5 only from actual new plan/context IDs and fresh C6 PASS; never fabricate identifiers or native outcomes. Preserve the source card SHA-256 a61ec8b58049064be766ab3152c5c4abb346e20d46caa06d02825ba5932f58ac (7128 bytes), frozen test Git blob d5acaeaed47de9a5500bd62c9887c506f7180ba8 (1995 bytes with final LF), intent 8861c75a0005483c19c362cb9ab5da2c8ca43f48820cb0116cb33e5b9c001146 and owner execution method owner-execution-sol-native-scope-v1. Retain the six existing case checks and their original run/job/attempt provenance including hosted digest ee6907dbc7a64d4562443c5d571571a395ecf24fe58cb647cde121d2a40f8699, unchanged case HEAD/tree/base, fourteen Own units, immutable Relay publication, six exact workflow parameters, ordered two writes, original admission and upstream attribution. There is no SOL_PLAN_HEAD repin; any later actual repin still requires fresh exact B/N under the existing rule. Finite review scope remains C1, C6, C7, C10, C12, C20 and C32; C22 stays deferred, neither fixed nor waived. Recovery keeps xai/grok-4.7 through OpenAI Responses, no variant, output 32768, with existing analyzer and review policies. The independent native reviewer decides the new verdict. The plan/context turn creates no validation, review, presentation, owner reply, grant, authorization, worker dispatch or product completion. Execution still requires the later matching native Standard APPROVE, presentation, Gustavo\'s distinct first direct reply and native authorization. No historical APPROVE, this operator instruction or this amendment substitutes for them.'
    amendment += "\n\n" + 'Evidence-delivery revision v5b: sol-native-scope-recovery-v5b is the readability-only successor of the planned sol-native-scope-recovery-v5. The earlier card at SHA-256 6cb45a65117b1e33bcdb97eb982c8e62d9cec495a44927aee73f383f881e335a and VALID evt_maestro_validation_e4a84741a075bb36f9f2dfec163a86501d81543b37864eed83f968d468dcb940 remain immutable historical records. The previous review was technically interrupted: native tool failure at 6342, event evt_23046f3d2001a1pxxQL6esqWwR, and terminal step.failed at 6344, event evt_23046f4130016yhhT36wGg3sRx. The operator observed active sessions empty and pending inputs zero; no review receipt was produced for that validation. Preserve its partial findings and raw outputs as historical observations, not a final verdict or proof of approval. This revision does not change the plan, CURRENT context, case, runtime, C6 execution or its source bytes, six check rows, hosted digest, scope, source card, frozen test, future intent or owner execution method. The exact readable derivative files and committed-source snapshots below correct evidence delivery only. Their actual stage readback must match this card; the original source evidence remains available and authoritative. Read the complete pointed field transcripts and c88 source snapshots instead of inferring from the truncated one-line raw JSON or the older case source. The native independent review decides the result; no approval or authority is created by this revision.' + "\n\n" + readable_supplement
    if analyzer is not None:
        amendment += (
            f" Actual new-host analyzer preflight bytes at SHA-256 {analyzer['sha256']} report the installed runtime "
            f"{RUNTIME} and effective toolkit root {analyzer['toolkitRoot']}. The two observations report "
            "ast-grep 0.45.3 and gitleaks 8.30.1 ready for linux-x64, with matching native locators, "
            "version output and executable hashes; their exact preflight JSON is retained with this preparation."
        )
    amendment = "Historical operational record through v6; its active-runtime statements are resolved only by the explicit v11 field bindings below.\n\n" + amendment
    amendment += "\n\n## Current v11 operational binding\n\n" + operational_adoption
    card = replace_once(card, "\n\n## Quality Standards\n", "\n\n" + amendment + "\n\n## Quality Standards\n")
    require(card.splitlines().count("## Success Criteria") == 1, "Expected one original Success Criteria section")
    card = replace_once(card, "\n\n## Success Criteria\n", "\n\n## Success Criteria\n\n" + acceptance_copy + "\n\n")
    card = card.rstrip() + "\n\n" + supplement + "\n\n" + c6_supplement + "\n\n" + runtime_authority_supplement + "\n\n" + runtime_delta_supplement + "\n\n" + c6_readable_supplement + "\n"
    require(card.splitlines().count("## Success Criteria") == 1, "Supplement duplicated Success Criteria")
    require(card.splitlines().count("06-hosted-plan-payload: " + HOSTED_DIGEST) == 1, "Hosted pin line differs")
    require(C7_ADDENDUM.strip() in operational_adoption and INTENT_SHA in operational_adoption and ORIGINAL_INTENT_SHA in operational_adoption, "New card must explicitly bind the derived C7 intent")
    card_hash = sha(card.encode())

    sprint_raw = Path(args.source_sprint_json).read_bytes()
    require(len(sprint_raw) == 25388 and sha(sprint_raw) == "a4638baede7d8abd5e4831edd96478ac6f85d2982f97e4936b7476dcf9d3c634",
            "Published materialized Sprint bytes differ")
    sprint = json.loads(sprint_raw)
    packages = [item for item in sprint["work_packages"] if item["id"] == "candidate.prepare"]
    require(len(packages) == 1 and isinstance(packages[0].get("instructions"), str), "Missing unique immutable candidate instructions")
    instructions = packages[0]["instructions"]
    require(sha(instructions.encode()) == "fa7db86a609dc785e8b6ca32e12170abaa611b4b648c640f75b7499f504be02e",
            "Immutable candidate instructions differ")
    require("packages/tui/src/util/error.ts then packages/tui/test/util/error.test.ts" in instructions, "Candidate write order differs")
    intent = instructions + "\n\nFrozen authorized test input for packages/tui/test/util/error.test.ts, Git blob " + FROZEN_BLOB + ", 1995 bytes including terminal LF:\n```typescript\n" + frozen.decode() + "```\n"
    require(len(intent.encode()) == 4137 and sha(intent.encode()) == ORIGINAL_INTENT_SHA, "Original v9 execution intent differs")
    require(sha(C7_ADDENDUM.encode()) == INTENT_ADDENDUM_SHA and len(C7_ADDENDUM.encode()) == 1544, "Exact C7 appendix differs")
    intent += C7_ADDENDUM
    require(len(intent.encode()) == 5681 and sha(intent.encode()) == V10_INTENT_SHA, "Original V10 intent prefix differs")
    complete_intent = checked_intent(regular_bytes(Path(args.execution_intent_file), "Exact reviewed V11 intent"))
    require(complete_intent.startswith(intent.encode()), "The V11 intent changed its original prefix")
    intent = complete_intent.decode()
    plan = read_json(args.plan_input)
    require(plan == adoption_plan and plan["methodVersion"] == OPERATIONAL_METHOD and runtime_delta_supplement in plan["constraints"][-1]["value"],
            "Actual V11 plan must explicitly adopt this exact runtime delta")
    validation = {
        "planRevisionID": b["planRevisionID"], "contextRecordID": b["contextRecordID"], "contextHash": b["contextHash"],
        "projectID": PROJECT, "workCardID": CARD_ID, "workCard": card, "routedMemberID": "backend",
        "validatorVersion": OPERATIONAL_METHOD, "checks": CHECKS,
    }
    state = {**b, "workCardID": CARD_ID, "workCardHash": card_hash, "nativeArtifactDirectory": args.native_artifact_directory,
             "goal": plan["goal"]["value"], "admissionMessageID": plan["admissionMessageID"],
             "assumptions": [item["value"] for item in plan["assumptions"]],
             "sourceWorkCardHash": ORIGINAL_SHA, "runtimeRevision": RUNTIME, "methodVersion": OPERATIONAL_METHOD,
             "qualificationEvidence": qualification, "analyzerPreflight": analyzer, "c6EvidenceDelivery": c6_delivery, "runtimeAuthorityEvidence": runtime_authority, "readableEvidence": readable_evidence,
             "runtimeDeltaEvidence": runtime_delta, "c6ReadableEvidence": c6_readable,
             "intentProvenance": "exact owner-reviewed V11 intent, with immutable V10 prefix and inline historical B/N evidence; fresh native plan/C6/VALID/review/presentation/delegated consent/grant required",
              "v10IntentPrefixSHA256": V10_INTENT_SHA,
             "sourceIntentSHA256": ORIGINAL_INTENT_SHA, "intentAddendumSHA256": INTENT_ADDENDUM_SHA,
             "sprintSHA256": sha(sprint_raw), "candidateInstructionsSHA256": sha(instructions.encode()),
             "intentSHA256": sha(intent.encode()), "frozenTestSHA256": sha(frozen)}
    for name, raw in (("work-card.txt", card.encode()), ("original-work-card.txt", card_bytes), ("frozen-test.ts", frozen),
                      ("execution-intent.txt", intent.encode()), ("preparation-state.json", encoded(state)),
                      ("validation-input.json", encoded(validation)), ("qualification-provenance.json", encoded(qualification)),
                      ("runtime-delta-stage-readback.json", delta_stage_raw), ("runtime-delta-provenance.json", encoded(runtime_delta)),
                      ("c6-readable-stage-readback.json", c6_readable_raw),
                      ("readable-evidence-stage-readback.json", readable_stage_raw), ("readable-evidence-provenance.json", encoded(readable_evidence)),
                      ("runtime-authority-stage-readback.json", authority_stage_raw), ("runtime-authority-provenance.json", encoded(runtime_authority)),
                      ("c6-stage-readback.json", c6_stage_raw), ("c6-evidence-provenance.json", encoded(c6_delivery))):
        save(out, name, raw)
    if analyzer_raw is not None:
        save(out, "analyzer-preflight.json", analyzer_raw)
    make_prompts(out, state, "validation", "maestro_record_validation", validation,
        "Perform only this validation recording. The fresh C6 PASS and preserved six checks are already supplied. "
        "Return the actual tool output and Bindings, then end the turn. Do not rerun checks, request review, present approval, "
        "grant authority, arm or dispatch work. If the native tool refuses, return its exact refusal and stop this turn.")
    print(json.dumps({"phase": "prepared", "workCardID": CARD_ID, "workCardHash": card_hash,
                      "intentSHA256": state["intentSHA256"], "sourceWorkCardPreserved": True,
                      "qualificationReportSHA256": qualification["qualificationReportSHA256"],
                      "analyzerPreflightSHA256": analyzer["sha256"] if analyzer else None}))


def validate_existing(args, out):
    state = read_json(out / "preparation-state.json")
    require(state.get("runtimeRevision") == RUNTIME and state.get("workCardID") == CARD_ID and
            state.get("methodVersion") == OPERATIONAL_METHOD, "Prepared state is not the actual v5 binding")
    require(state.get("sourceWorkCardHash") == ORIGINAL_SHA and state.get("intentSHA256") == INTENT_SHA,
            "Prepared source card or frozen intent differs")
    require(state.get("qualificationEvidence", {}).get("qualificationReportSHA256") == QUALIFICATION_REPORT_SHA and
            state["qualificationEvidence"].get("qualificationReportReadbackSHA256") == QUALIFICATION_REPORT_SHA,
            "Prepared qualification report/readback binding differs")
    record = native_record(args.validation_record)
    bindings = read_json(args.validation_bindings)
    bindings = bindings.get("bindings", bindings)
    require(record["outcome"] == "VALID" and record["sessionID"] == SID, "No native VALID for original Session")
    require(record["id"] == bindings["validationRecordID"], "Validation ID mismatch")
    for key in ("planRevisionID", "contextRecordID", "contextHash", "workCardID", "workCardHash"):
        require(record[key] == state[key], "Validation binding differs: " + key)
    require(record["workCard"].encode() == (out / "work-card.txt").read_bytes(), "Validated card bytes differ")
    require(record["checks"] == CHECKS and record["reviewBaseSHA"] == BASE, "Validation checks/base differ")
    require(bindings["workCardHash"] == state["workCardHash"] and bindings["policyHash"] == record["reviewPolicyHash"], "Native tool bindings differ")
    require(re.fullmatch("[a-f0-9]{64}", bindings["validationHash"]), "Missing actual native validationHash")
    return state, record, bindings


def make_prompts(out, state, phase, tool, value, instructions):
    native_path = str(Path(state["nativeArtifactDirectory"]) / (phase + "-input.json"))
    raw = encoded(value)
    prefix = (f"Continue only this bounded phase in original Session {SID}, using the existing xai/grok-4.7 model. "
              f"This operator instruction is not an owner execution reply. {instructions}\n\n")
    reference = prefix + f"Read the exact JSON object from {native_path} (UTF-8 file SHA-256 {sha(raw)}) and call {tool} with that object unchanged. Do not summarize or reconstruct its strings.\n"
    inline = prefix + f"Call {tool} with this exact JSON object unchanged:\n" + raw.decode()
    save(out, phase + "-prompt.txt", reference.encode())
    save(out, phase + "-prompt-inline.txt", inline.encode())
    save(out, phase + "-request.json", encoded({"prompt": {"text": reference}, "delivery": "queue", "resume": True}))
    save(out, phase + "-request-inline.json", encoded({"prompt": {"text": inline}, "delivery": "queue", "resume": True}))


def review(args, out):
    state, record, bindings = validate_existing(args, out)
    value = {"validationRecordID": record["id"], "workCard": record["workCard"], "reviewMethodVersion": "review-v1",
             "stage": "plan", "profile": "plan", "tier": "standard"}
    save(out, "review-input.json", encoded(value))
    save(out, "active-review.json", encoded({"validationRecordID": record["id"], "workCardID": state["workCardID"],
         "workCardHash": state["workCardHash"], "sourceWorkCardHash": ORIGINAL_SHA, "runtimeRevision": RUNTIME}))
    make_prompts(out, state, "review", "maestro_request_review", value,
        "Call the actual native review request once and let its independent Standard plan round finish. The scope is "
        "C1, C6, C7, C10, C12, C20 and C32; C22 stays deferred. The turn ends with its real durable reviewer receipt or an actual technical failure without a receipt. "
        "Return the actual tool result, native receipt ID and verdict, then end this turn. Do not synthesize a verdict, "
        "directly run the reviewer, rerun the preserved six checks, present approval or execute a worker. "
        "If the tool returns a technical failure, preserve its exact refusal for the operator and end this turn.")
    print(json.dumps({"phase": "review-prepared", "validationRecordID": record["id"], "workCardHash": state["workCardHash"]}))


def present(args, out):
    state, validation, bindings = validate_existing(args, out)
    receipt = native_record(args.review_record)
    require(receipt["sessionID"] == SID and receipt["validationRecordID"] == validation["id"], "Review binding differs")
    require(receipt["verdict"] == "APPROVE" and receipt["stage"] == "plan" and
            receipt["reviewMethodVersion"] == "review-v2/plan/standard", "No actual Standard plan APPROVE")
    require(receipt["workCardHash"] == state["workCardHash"] and receipt["artifact"]["workCardHash"] == state["workCardHash"], "Approved card differs")
    require(receipt["hostedChecksDigest"] == HOSTED_DIGEST and receipt["artifact"]["headSHA"] == HEAD and
            receipt["artifact"]["baseSHA"] == BASE, "Approved evidence/case differs")
    intent = (out / "execution-intent.txt").read_bytes()
    require(sha(intent) == state["intentSHA256"] == INTENT_SHA, "Prepared future intent changed")
    value = {"planRevisionID": state["planRevisionID"], "validationRecordID": validation["id"],
             "revisionHash": state["revisionHash"], "validationHash": bindings["validationHash"],
             "contextRecordID": state["contextRecordID"], "contextHash": state["contextHash"],
             "policyHash": bindings["policyHash"], "intent": {"subagentType": "backend", "prompt": intent.decode()},
             "methodVersion": METHOD, "plan": state["goal"], "provenance": "admission " + state["admissionMessageID"],
             "assumptions": state["assumptions"], "validationLedger": "\n".join(f"{c['id']}: {c['status']} ({c['detail']})" for c in CHECKS),
             "contextState": "CURRENT"}
    save(out, "presentation-input.json", encoded(value))
    make_prompts(out, state, "presentation", "maestro_present_approval", value,
        "There is now a matching durable independent Standard APPROVE. Call native presentation once; its own fresh "
        "binding checks must succeed. If successful, reproduce the tool's complete rendered presentation verbatim as "
        "your final assistant message in this same turn and end immediately. Do not add a preface or rewrite the rendered "
        "text. If compaction hides the exact rendered tool result, use only context_recall to recover that result, then emit its exact final text. "
        "Do not record approval, grant authority, dispatch, arm, synthesize any owner reply or continue execution. "
        "These prohibitions apply to the current presentation turn only: reproduce its actual rendered final text verbatim and stop now. "
        "After Gustavo's first actual direct reply aprovo in this Session, follow the existing native approval contract in that reply's turn: "
        'maestro_record_approval, then maestro_grant_authorization with the actual returned bindings. Only after the new grant, call maestro_arsenal_execute with this exact ordered JSON: {"name":"relay-arm","arguments":{"action":"arm","contract":{"sessionID":"ses_ddcdd167effe1eV28PIu3oGtEJ","label":"SOL native TUI C7 correction v11 541ca9da","retryBudget":3}}}. Require the actual successful native arm and token before dispatch. Then call Task with exactly description, prompt, subagent_type, authorizationID, workflow and writePaths. Use the exact newly approved V11 intent, newly returned authorizationID, current planRevisionID from this presentation, and the unchanged published document, six workflow parameters and ordered two write paths from the approved plan. Omit model, governed and task_id. The configured backend default is xai/grok-4.7 without variant. Do not release or reset the prior arm and do not reuse the prior child or authorization. '
        "Do not ask for an intermediate operator continue. Do not act before that real reply, invent it, or treat this clarification as new authority. "
        "Wait for Gustavo's first actual direct reply in this Session. If presentation refuses, return its exact refusal "
        "and end the turn without any substitute presentation.")
    print(json.dumps({"phase": "presentation-prepared", "reviewRecordID": receipt["id"], "methodVersion": METHOD,
                      "intentSHA256": state["intentSHA256"]}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("prepare", "review", "present"))
    parser.add_argument("--out", required=True)
    parser.add_argument("--bindings")
    parser.add_argument("--execution-intent-file")
    parser.add_argument("--source-validation-text")
    parser.add_argument("--source-sprint-json")
    parser.add_argument("--plan-input")
    parser.add_argument("--c6-readback")
    parser.add_argument("--c6-stage-readback")
    parser.add_argument("--runtime-authority-stage-readback")
    parser.add_argument("--readable-evidence-stage-readback")
    parser.add_argument("--runtime-delta-stage-readback")
    parser.add_argument("--c6-readable-stage-readback")
    parser.add_argument("--qualification-directory")
    parser.add_argument("--analyzer-preflight")
    parser.add_argument("--native-artifact-directory", default="/home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v11")
    parser.add_argument("--validation-record")
    parser.add_argument("--validation-bindings")
    parser.add_argument("--review-record")
    args = parser.parse_args()
    os.umask(0o077)
    out = Path(args.out)
    require(out.is_absolute(), "Use an absolute private output directory")
    out.mkdir(parents=True, exist_ok=True, mode=0o700)
    required = {"prepare": ("bindings", "execution_intent_file", "source_validation_text", "source_sprint_json", "plan_input", "c6_readback", "c6_stage_readback", "runtime_authority_stage_readback", "readable_evidence_stage_readback", "runtime_delta_stage_readback", "c6_readable_stage_readback", "qualification_directory"),
                "review": ("validation_record", "validation_bindings"),
                "present": ("validation_record", "validation_bindings", "review_record")}[args.phase]
    for key in required:
        require(getattr(args, key), "Missing --" + key.replace("_", "-"))
    {"prepare": prepare, "review": review, "present": present}[args.phase](args, out)


if __name__ == "__main__":
    main()
