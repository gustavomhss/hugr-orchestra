#!/usr/bin/env python3
"""Prepare a private, byte-checked V11 supplement. Never touches a live host or native DB."""
import argparse
import base64
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import zipfile

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
MAX_FILE = 16 * 1024 * 1024
MAX_TOTAL = 64 * 1024 * 1024
HEX = re.compile(r"[a-f0-9]{64}")
VOLATILE = {"operator/actions-job-id", "operator/execution-source.json",
            "runtime-ready", "checkpoint-ack.json"}
WRITES = ("packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts")
CASE_FILES = {WRITES[0], WRITES[1], "packages/tui/src/util/record.ts"}


class Refusal(ValueError):
    pass


def need(ok, message):
    if not ok:
        raise Refusal(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value, *, sort_keys=False):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False,
                       indent=2, sort_keys=sort_keys) + "\n").encode()


def parse(raw):
    def unique(pairs):
        value = {}
        for key, item in pairs:
            need(key not in value, "Duplicate JSON member")
            value[key] = item
        return value
    return json.loads(raw, object_pairs_hook=unique,
                      parse_constant=lambda value: (_ for _ in ()).throw(Refusal("Non-finite JSON")))


def relative(value):
    need(isinstance(value, str) and value and not any(ord(c) < 32 for c in value), "Unsafe relative path")
    path = PurePosixPath(value)
    need(not path.is_absolute() and ".." not in path.parts and "." not in path.parts
         and str(path) == value and "\\" not in value, "Noncanonical relative path")
    return value


def absolute(value):
    need(isinstance(value, (str, Path)), "Missing explicit absolute path")
    path = Path(value)
    need(path.is_absolute() and not any(ord(c) < 32 for c in str(path)), "Absolute path required")
    need(path.resolve(strict=True) == path, "Symlink or noncanonical path")
    return path


def read(path, oracle=None, max_bytes=MAX_FILE):
    path = absolute(path)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1
             and before.st_uid == os.getuid() and not stat.S_IMODE(before.st_mode) & 0o022,
             "Source is not an owned regular non-writable-by-others file")
        need(before.st_size <= max_bytes, "Source exceeds bounded size")
        raw = stream.read(max_bytes + 1)
        after = os.fstat(stream.fileno())
    current = path.lstat()
    for attr in ("st_dev", "st_ino", "st_mtime_ns", "st_ctime_ns", "st_size", "st_mode", "st_nlink"):
        need(getattr(before, attr) == getattr(after, attr) == getattr(current, attr),
             "Source changed during read")
    need(len(raw) == before.st_size <= max_bytes, "Incomplete source read")
    if oracle is not None:
        need(isinstance(oracle, dict) and HEX.fullmatch(oracle.get("sha256", "")), "Invalid byte oracle")
        need(sha(raw) == oracle["sha256"], "Source hash differs")
        if "bytes" in oracle:
            need(len(raw) == oracle["bytes"], "Source length differs")
    return raw, {"path": str(path), "bytes": len(raw), "sha256": sha(raw),
                 "mode": stat.S_IMODE(before.st_mode)}


def in_directory(directory, name, oracle=None):
    directory = absolute(directory)
    need(directory.is_dir(), "Expected source directory")
    path = directory / relative(name)
    need(path.resolve(strict=True) == path, "Symlink or noncanonical path")
    need(path.is_relative_to(directory), "Source escaped directory")
    return read(path, oracle)


def checked_module(path, digest, name):
    raw, _ = read(path, {"sha256": digest})
    module_spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(module_spec)
    exec(compile(raw, str(path), "exec"), module.__dict__)
    need(sha(read(path)[0]) == sha(raw), "Qualified source changed while importing")
    return module


def event(value, event_id, event_type, sid):
    need(isinstance(value, dict) and value.get("id") == event_id
         and value.get("type") == event_type and type(value.get("seq")) is int,
         "Observed native record wrapper differs")
    data = value.get("data")
    need(isinstance(data, dict) and data.get("sessionID") == sid, "Native record Session differs")
    return data


def provenance(name, descriptor, kind="retained-source-copy"):
    return {"kind": kind, "source": name, "sourceFile": descriptor}


def new_collector():
    return {"entries": [], "payloads": {}, "destinations": set(), "total": 0}


def add(collected, destination_class, destination_relative, raw, mode, origin, role):
    relative(destination_relative)
    need(destination_class in ("root-relative", "case-relative"), "Unknown destination class")
    need(type(mode) is int and mode in (0o400, 0o600, 0o644, 0o755), "Unsupported destination mode")
    need(isinstance(raw, bytes) and len(raw) <= MAX_FILE, "Invalid materialized bytes")
    identity = (destination_class, destination_relative)
    need(identity not in collected["destinations"], "Duplicate destination")
    name = destination_class + "/" + destination_relative
    need(name not in collected["payloads"], "Duplicate archive member")
    collected["total"] += len(raw)
    need(collected["total"] <= MAX_TOTAL, "Supplement exceeds bounded total size")
    collected["destinations"].add(identity)
    collected["payloads"][name] = raw
    collected["entries"].append({
        "name": name, "destinationClass": destination_class, "destinationRelative": destination_relative,
        "bytes": len(raw), "sha256": sha(raw), "mode": mode, "role": role, "source": origin,
    })


def root_relative(spec, value):
    root = PurePosixPath(spec["root"])
    path = PurePosixPath(value)
    need(path.is_absolute() and path.is_relative_to(root), "Destination is outside recovery ROOT")
    return relative(path.relative_to(root).as_posix())


def historical_path(spec, value):
    return "operator/history-r13/source-" + str(spec["sourceHost"]["runID"]) + "/" + relative(value)


def validate_boundary(final, spec):
    need(final.get("schema") == "sol-v11-final-checkpoint-readonly-observation",
         "Actual final checkpoint observation is required")
    need(final.get("sourceHost") == spec["sourceHost"]
         and final.get("checkpointID") == spec["finalArtifact"]["checkpointID"], "Final source identity differs")
    need(final.get("providerExecutionStarted") is False and final.get("databaseOpenedReadOnly") is True
         and final.get("nativeHistoryChanged") is False, "Observation is not a readonly stopped-host readback")
    need(final.get("reviewReceipts") == [] and final.get("reviewCallOutcomes") == []
         and final.get("taskCallsAfter7494") == 0, "Interrupted pre-dispatch frontier differs")
    need(final.get("reviewCall") == spec["identity"]["reviewCall"], "Interrupted review call differs")
    rows = final.get("sessions")
    need(isinstance(rows, list) and rows and len({v["id"] for v in rows}) == len(rows),
         "Final Session roster is missing or duplicated")
    parents = [v for v in rows if v["id"] == spec["sessionID"]]
    need(len(parents) == 1 and type(final.get("parentHead")) is int
         and parents[0]["head"] == final["parentHead"], "Final parent head is not observed consistently")
    need(all(type(v.get("head")) is int and v["head"] >= 0
             and type(v.get("pendingInputs")) is int and v["pendingInputs"] >= 0 for v in rows),
         "Invalid final Session frontier")
    need(type(final.get("globalPendingInputs")) is int and final["globalPendingInputs"] >= 0,
         "Actual global pending count is missing")
    need(final.get("credentialCount") == 9, "Existing credential identity roster differs")
    expected = {spec["identity"][k] for k in ("planID", "contextID", "validationID")}
    records = final.get("recordsVerified", [])
    need({v["id"] for v in records if v.get("exact") is True} == expected, "Final native records were not verified")
    # latestStepEnd can precede the interrupted Tool.Call. It is deliberately not used as a terminal.
    return {"checkpointID": final["checkpointID"], "parentHead": final["parentHead"],
            "sessions": rows, "globalPendingInputs": final["globalPendingInputs"],
            "reviewCall": final["reviewCall"], "reviewReceipts": final["reviewReceipts"],
            "reviewCallOutcomes": final["reviewCallOutcomes"], "nativeReviewTerminal": False}


def validate_inventory(inventory, final, spec):
    need(inventory.get("kind") == "sol-r13-read-only-final-checkpoint-inventory"
         and inventory.get("schemaVersion") == "1.0.0", "Whole checkpoint inventory is required")
    need(inventory.get("databaseOpenedReadOnly") is True and inventory.get("immutableRead") is True
         and inventory.get("providerExecutionStarted") is False, "Inventory was not read cold")
    need(all(inventory["sourceHost"].get(k) == spec["sourceHost"][k] for k in ("runID", "jobID", "attempt"))
         and inventory["checkpointID"] == spec["finalArtifact"]["checkpointID"], "Inventory source differs")
    need(inventory["digestAlgorithmSourceSHA256"] == spec["inventoryExpected"]["digestAlgorithmSourceSHA256"],
         "Inventory digest algorithm differs")
    need(inventory.get("journalMode") == "delete" and inventory.get("quickCheck") == ["ok"],
         "Final database format/integrity differs")
    tables = inventory["nonCredentialTables"]
    need(isinstance(tables, dict) and "credential" not in tables
         and len(tables) == spec["inventoryExpected"]["nonCredentialTables"], "Whole table roster differs")
    for name, value in tables.items():
        need(isinstance(name, str) and isinstance(value.get("columns"), list)
             and type(value.get("count")) is int and value["count"] >= 0
             and HEX.fullmatch(value.get("sha256", "")), "Whole-table fingerprint is incomplete")
    ids, prefixes = inventory["allSessionIDs"], inventory["sessionPrefixes"]
    need(len(ids) == len(set(ids)) == len(prefixes) == spec["inventoryExpected"]["sessions"]
         and set(ids) == set(prefixes), "Whole Session inventory differs")
    need(len(inventory["allAggregateHeads"]) == spec["inventoryExpected"]["aggregates"],
         "Whole aggregate roster differs")
    for row in final["sessions"]:
        need(prefixes[row["id"]]["head"] == row["head"], "Final Session/inventory head differs")
    need(inventory["pendingInputs"] == final["globalPendingInputs"]
         and inventory["enabledScheduledTasks"] == 0 and inventory["runningScheduledTasks"] == 0,
         "Pending/scheduler inventory differs")
    need(len(inventory["credentials"]) == 9
         and all(row["valueClass"] == "placeholder" and row["valueSHA256"] == sha(b"{}")
                 for row in inventory["credentials"]), "Credential placeholders differ")
    for key in ("database", "authoringDatabase"):
        wanted, actual = spec["inventoryExpected"][key], inventory[key]
        need(actual["bytes"] == wanted["bytes"] and actual["sha256"] == wanted["sha256"],
             "Actual paired database bytes differ")
    need(HEX.fullmatch(inventory["schemaSHA256"]) and HEX.fullmatch(inventory["migrationJournalSHA256"]),
         "Schema/migration identity is missing")
    # Keep the full inventory, including unrelated sessions and all non-credential tables.
    return inventory


def validate_native(anchors, spec):
    identity, sid = spec["identity"], spec["sessionID"]
    state = anchors["preparation"]
    need(tuple(state.get(k) for k in ("hostRun", "hostJob", "hostAttempt")) ==
         tuple(spec["sourceHost"][k] for k in ("runID", "jobID", "attempt")), "V11 source host was relabeled")
    need(state.get("runtimeRevision") == spec["runtime"] and state.get("caseHead") == spec["caseHead"]
         and state.get("caseTree") == spec["caseTree"] and state.get("sessionID") == sid
         and state.get("projectID") == spec["projectID"], "Prepared identity differs")
    plan = event(anchors["plan"], identity["planID"], "maestro.plan_revision.recorded.3", sid)
    context = event(anchors["context"], identity["contextID"], "maestro.context.recorded.2", sid)
    valid = event(anchors["validation"], identity["validationID"], "maestro.validation.recorded.3", sid)
    need(valid.get("outcome") == "VALID" and context.get("status") == "CURRENT"
         and context.get("mode") == "GROUNDED", "Preserved native validation/context differs")
    for key in ("planRevisionID", "contextRecordID", "contextHash", "workCardID", "workCardHash"):
        need(valid.get(key) == state.get(key), "VALID/preparation binding differs")
    need(state.get("workCardHash") == identity["workCardHash"]
         and state.get("intentSHA256") == identity["intentSHA256"]
         and state.get("workCardID") == identity["workCardID"], "V11 card/intent differs")
    need(sha(valid["workCard"].encode()) == identity["workCardHash"], "Native card bytes differ")
    call = anchors["validation_call"]
    need(call.get("type") == "session.next.tool.called.1"
         and call["data"]["tool"] == "maestro_record_validation"
         and call["data"]["input"]["workCard"] == valid["workCard"], "Actual validation call differs")
    success = anchors["validation_success"]
    need(success.get("type") == "session.next.tool.success.1"
         and success["data"]["callID"] == call["data"]["callID"], "Validation success is not bound to call")
    text = success["data"]["structured"]["value"]
    need(isinstance(text, str) and text.count("\n\nBindings: ") == 1, "Native validation bindings are missing")
    bindings = parse(text.split("\n\nBindings: ", 1)[1].encode())
    local = anchors["validation_bindings"]
    need(set(local) == {"validationRecordID", "validationHash", "policyHash", "workCardHash", "reviewBaseSHA"}
         and all(local[k] == bindings[k] for k in local), "Retained bindings differ from actual Tool.Success")
    need(local["validationRecordID"] == identity["validationID"]
         and local["workCardHash"] == identity["workCardHash"]
         and local["reviewBaseSHA"] == valid.get("reviewBaseSHA"), "Native validation/card/base binding differs")
    # The old delta remains attributed to468111. It is not reissued on468708 or the future host.
    historical = parse(base64.b64decode(state["historicalRuntimeDeltaBindingsBase64"], validate=True))
    need(tuple(historical[k] for k in ("hostRun", "hostJob", "hostAttempt")) ==
         tuple(spec["historicalDeltaHost"][k] for k in ("runID", "jobID", "attempt")),
         "Historical runtime delta was relabeled")
    return state, valid, context, plan


def collect_phase(collected, directory, phase, oracle, expected_input, spec):
    input_raw, input_desc = in_directory(directory, phase + "-input.json")
    need(input_raw == encoded(expected_input), "Prepared native input is not byte-exact canonical source input")
    prompt, prompt_desc = in_directory(directory, phase + "-prompt-inline.txt",
                                      {"sha256": oracle["promptSHA256"]})
    request, request_desc = in_directory(directory, phase + "-request-inline.json",
                                        {"sha256": oracle["requestSHA256"]})
    value = parse(request)
    need(set(value) == {"prompt", "delivery", "resume"}
         and value["delivery"] == "queue" and value["resume"] is True
         and value["prompt"] == {"text": prompt.decode()}
         and prompt.endswith(input_raw), "Original request/prompt/input linkage differs")
    for name, raw, descriptor in ((phase+"-input.json", input_raw, input_desc),
                                  (phase+"-prompt-inline.txt", prompt, prompt_desc),
                                  (phase+"-request-inline.json", request, request_desc)):
        add(collected, "root-relative", "operator/native-inputs-v11/" + name, raw, 0o600,
            provenance(phase + "-admission", descriptor, "exact-admitted-input-copy"), "native-input-source")


def collect_capture(collected, capture, directory, spec, additional=False):
    root, case = PurePosixPath(spec["root"]), PurePosixPath(spec["case"])
    rows = capture.get("files")
    need(isinstance(rows, list) and rows, "Missing captured file inventory")
    seen = set()
    case_targets = set()
    for row in rows:
        name = relative(row["relativePath"])
        need(name not in seen, "Duplicate capture source"); seen.add(name)
        source = PurePosixPath(row["sourcePath"])
        if source.is_relative_to(root):
            destination_class, destination = "root-relative", relative(source.relative_to(root).as_posix())
            need(destination.startswith("data/orchestra/relay/" + spec["projectID"] + "/arms/")
                 or destination.startswith("data/orchestra/maestro-arsenal/"), "Capture exceeds retained arm scope")
            need(not destination.endswith("/ledger.key"), "Ledger key is not part of this supplement")
        elif source.is_relative_to(case):
            destination_class, destination = "case-relative", relative(source.relative_to(case).as_posix())
            case_targets.add(destination)
            need(not additional and (destination == ".git/index" or destination in CASE_FILES),
                 "Capture exceeds exact case/index roster")
            if destination == ".git/index":
                need(row["sha256"] == spec["identity"]["indexSHA256"]
                     and row["bytes"] == spec["identity"]["indexBytes"], "Current native-pinned index differs")
        else:
            raise Refusal("Captured source is outside approved roots")
        raw, descriptor = in_directory(directory, name, row)
        add(collected, destination_class, destination, raw, row["mode"],
            provenance("additional-capture" if additional else "capture", descriptor, "captured-source-bytes"),
            "captured-index" if destination == ".git/index" else "captured-state")
    if not additional:
        need(case_targets == CASE_FILES | {".git/index"}, "Captured current index or case files are missing")


def collect_operator_custody(collected, value, source_descriptor, spec):
    need(value.get("credentialsRead") is False and value.get("ledgerKeyRead") is False
         and value.get("nativeInputSubmitted") is False, "Operator custody scope differs")
    old_pointer = None
    for item in value["files"]:
        relative_path = relative(item["relativePath"])
        raw = base64.b64decode(item["base64"], validate=True)
        need(len(raw) == item["bytes"] and sha(raw) == item["sha256"], "Captured operator member differs")
        if relative_path == "operator/active-review.json":
            need(sha(raw) == spec["identity"]["historicalPointerSHA256"], "Historical active pointer differs")
            old_pointer = raw
            destination = "operator/active-review-v10-before-v11.json"
        elif relative_path in VOLATILE or relative_path.startswith("operator/credential-rehydration-v10/"):
            destination = historical_path(spec, relative_path)
        else:
            need(relative_path.startswith("operator/"), "Unapproved operator custody target")
            destination = relative_path
        add(collected, "root-relative", destination, raw, item["mode"],
            {"kind": "captured-operator-bytes", "source": source_descriptor,
             "capturedRelativePath": relative_path, "capturedSHA256": item["sha256"]}, "historical-operator-state")
    need(old_pointer is not None, "Historical pointer backup is missing")



def collect_historical_maps(collected, state, descriptor, spec):
    expected = spec["historicalMaps"]
    maps = state.get("v11HistoricalMaps")
    need(isinstance(maps, dict) and set(maps) == set(expected), "Historical map roster differs")
    for name, oracle in expected.items():
        raw = base64.b64decode(maps[name], validate=True)
        need(len(raw) == oracle["bytes"] and sha(raw) == oracle["sha256"],
             "Historical map bytes differ")
        add(collected, "root-relative", "operator/native-v11-historical/" + relative(name),
            raw, 0o600, provenance("preparation.v11HistoricalMaps", descriptor,
                                  "retained-base64-source-bytes"), "historical-transport-map")


def collect_c6(collected, objects, raw_sources, descriptors, spec, qualified):
    stage, readable, result = objects["c6_stage"], objects["c6_readable_stage"], objects["c6_result"]
    manifest = stage["manifest"]
    need(manifest["hostRun"] == spec["sourceHost"]["runID"]
         and manifest["hostJob"] == spec["sourceHost"]["jobID"]
         and manifest["hostAttempt"] == spec["sourceHost"]["attempt"], "C6 was relabeled")
    need(manifest["planRevisionID"] == spec["identity"]["planID"]
         and manifest["contextRecordID"] == spec["identity"]["contextID"]
         and manifest["readbackSHA256"] == sha(raw_sources["c6_readback"]), "Actual C6 linkage differs")
    need(result.get("ok") is True and result["result"]["result"] == "PASS"
         and result["attempt"]["state"] == "passed", "Actual C6 result is not PASS")
    raw_by_role = {
        "readback.json": raw_sources["c6_readback"],
        "attempt.json": (json.dumps(result["attempt"]) + "\n").encode(),
    }
    for entry in manifest["files"]:
        suffix = next((key for key in raw_by_role if entry["file"].endswith("." + key)), None)
        if suffix:
            raw = raw_by_role[suffix]
            origin = provenance("c6_readback" if suffix == "readback.json" else "c6_result",
                                descriptors["c6_readback" if suffix == "readback.json" else "c6_result"],
                                "retained-source-copy" if suffix == "readback.json" else "deterministic-byte-recovery")
        else:
            name = next((name for name in qualified["fixtures"] if entry["file"].endswith("." + name)), None)
            need(name is not None, "Unknown original C6 source member")
            raw, source_desc = read(qualified["fixtures"][name], entry)
            origin = provenance("qualified-runtime541-fixture", source_desc, "pinned-public-source-copy")
        need(sha(raw) == entry["sha256"] and len(raw) == entry["bytes"], "C6 recovered bytes do not meet real oracle")
        destination = root_relative(spec, entry["path"])
        need(destination.startswith("data/orchestra/tool-output/"), "C6 output location differs")
        add(collected, "root-relative", destination, raw, 0o400, origin, "historical-v11-c6-evidence")
    manifest_raw = qualified["c6Evidence"].encoded(manifest)
    oracle = stage["manifestFile"]
    need(sha(manifest_raw) == oracle["sha256"] and len(manifest_raw) == oracle["bytes"],
         "C6 original manifest bytes cannot be recovered exactly")
    add(collected, "root-relative", root_relative(spec, oracle["path"]), manifest_raw, 0o400,
        provenance("c6_stage", descriptors["c6_stage"], "deterministic-byte-recovery"), "historical-v11-c6-manifest")
    derived = qualified["c6Readable"].derive(raw_sources["c6_readback"])
    need(len(readable["files"]) == len(derived) == 2, "Readable C6 roster differs")
    for entry, raw in zip(readable["files"], derived):
        need(sha(raw) == entry["sha256"] and len(raw) == entry["bytes"], "Readable C6 bytes differ from real oracle")
        add(collected, "root-relative", root_relative(spec, entry["path"]), raw, 0o400,
            provenance("c6_readable_stage", descriptors["c6_readable_stage"], "deterministic-byte-recovery"),
            "historical-v11-c6-readable")


def build(sources, spec, qualified):
    need(sources.get("schema") == "sol-v11-materialization-sources-r13", "Private source-map schema differs")
    need(set(sources["anchors"]) == set(spec["anchors"]), "Private anchor roster differs")
    raw_sources, objects, descriptors = {}, {}, {}
    for name, oracle in spec["anchors"].items():
        raw, desc = read(sources["anchors"][name], oracle)
        raw_sources[name], objects[name], descriptors[name] = raw, parse(raw), desc
    frontier = validate_boundary(objects["final_observation"], spec)
    inventory = validate_inventory(objects["database_inventory"], objects["final_observation"], spec)
    state, valid, context, plan = validate_native(objects, spec)
    collected = new_collector()
    for name, raw in raw_sources.items():
        add(collected, "root-relative", historical_path(spec, "evidence/" + name + ".json"),
            raw, 0o400, provenance(name, descriptors[name]), "retained-documentary-evidence")
    collect_operator_custody(collected, objects["operator_custody"], descriptors["operator_custody"], spec)
    collect_historical_maps(collected, state, descriptors["preparation"], spec)
    add(collected, "root-relative", "operator/transport-r13/database-inventory.json",
        raw_sources["database_inventory"], 0o400, provenance("database_inventory", descriptors["database_inventory"]),
        "whole-source-database-inventory")
    capture = objects["capture"]
    need(all(capture["executionHost"].get(k) == spec["sourceHost"][k] for k in ("runID", "jobID", "attempt"))
         and capture["case"]["indexSHA256"] == spec["identity"]["indexSHA256"]
         and capture["case"]["refsSHA256"] == spec["identity"]["refsSHA256"]
         and capture["case"]["head"] == spec["caseHead"] and capture["case"]["tree"] == spec["caseTree"]
         and capture["case"]["fullPatchBytes"] == 0 and capture["case"]["untrackedBytes"] == 0,
         "Captured clean case frontier differs")
    collect_capture(collected, capture, sources["directories"]["capturedFiles"], spec)
    need(objects["additional_capture"]["previousFilesUnchanged"] is True
         and objects["additional_capture"]["allObservedArmFilesNowCaptured"] is True,
         "Remaining V10 files were not captured consistently")
    collect_capture(collected, objects["additional_capture"], sources["directories"]["additionalFiles"], spec, True)
    native = sources["directories"]["nativeInputs"]
    identity = spec["identity"]
    critical = {
        "preparation-state.json": spec["anchors"]["preparation"],
        "work-card.txt": {"sha256": identity["workCardHash"]},
        "execution-intent.txt": {"sha256": identity["intentSHA256"], "bytes": identity["intentBytes"]},
        "frozen-test.ts": {"sha256": state["frozenTestSHA256"], "bytes": 1995},
        "active-review.json": {"sha256": identity["activePointerSHA256"], "bytes": 410},
    }
    for name, oracle in critical.items():
        raw, descriptor = in_directory(native, name, oracle)
        if name == "work-card.txt":
            need(raw == valid["workCard"].encode(), "Retained card differs from native VALID")
        if name == "active-review.json":
            guard = objects["pointer_stage"]["result"]["activeReviewGuard"]
            need(parse(raw) == guard["expectedValue"] and guard["current"]["sha256"] == sha(raw)
                 and guard["validationID"] == identity["validationID"], "Actual pointer transition differs")
            destination = "operator/active-review.json"
            mode = 0o400
        else:
            destination, mode = "operator/native-inputs-v11/" + name, 0o600
        add(collected, "root-relative", destination, raw, mode, provenance("native-preparation", descriptor),
            "current-pointer" if name == "active-review.json" else "frozen-v11-input")
    collect_phase(collected, native, "validation", spec["validationAdmissionObserved"],
                  objects["validation_call"]["data"]["input"], spec)
    expected_review = {"validationRecordID": identity["validationID"], "workCard": valid["workCard"],
                       "reviewMethodVersion": "review-v1", "stage": "plan", "profile": "plan", "tier": "standard"}
    collect_phase(collected, native, "review", objects["review_admission"], expected_review, spec)
    for item in spec["planFiles"]:
        raw, descriptor = in_directory(sources["directories"]["nativeRevision"], item["file"], item)
        add(collected, "root-relative", "operator/native-revision-v11/" + item["file"],
            raw, 0o600, provenance("actual-plan-preparation", descriptor), "frozen-v11-plan-source")
    for name, target in (("plan", "native-plan.json"), ("context", "native-context.json"),
                         ("validation", "native-validation.json"), ("validation_bindings", "validation-bindings.json"),
                         ("validation_call", "validation-tool-call.json"), ("validation_success", "validation-tool-success.json")):
        add(collected, "root-relative", "operator/native-inputs-v11/" + target, raw_sources[name], 0o600,
            provenance(name, descriptors[name], "retained-native-record-documentary-copy"), "native-record-copy")
    permission_raw, permission_desc = read(sources["files"]["permissionPreparation"],
                                          {"sha256": identity["permissionPreparationSHA256"]})
    need(sha(permission_raw) == state["v11Guard"]["preparationSHA256"], "V11 permission preparation linkage differs")
    add(collected, "root-relative", "operator/permissions-v11-preparation.json", permission_raw, 0o600,
        provenance("permission-preparation", permission_desc), "preserved-v11-permission-preparation")
    permission_source, permission_source_desc = read(qualified["permissionsSource"],
        {"sha256": spec["sourcePackagePins"]["permissionsSourceSHA256"]})
    add(collected, "root-relative", "operator/permissions_v11.py", permission_source, 0o600,
        provenance("qualified-permissions-source", permission_source_desc, "pinned-public-source-copy"), "historical-operator-source")
    public_key, public_desc = in_directory(sources["directories"]["publicBootstrap"], "hosted-review-public-key",
        {"sha256": identity["publicKeySHA256"], "bytes": identity["publicKeyBytes"]})
    add(collected, "root-relative", "operator/hosted-review-public-key", public_key, 0o400,
        provenance("retained-public-bootstrap", public_desc), "hosted-review-public-key")
    collect_c6(collected, objects, raw_sources, descriptors, spec, qualified)
    entries = sorted(collected["entries"], key=lambda value: value["name"])
    manifest = {
        "schema": "sol-v11-private-materialization-r13", "sourceHost": spec["sourceHost"],
        "historicalDeltaHost": spec["historicalDeltaHost"], "executionHost": None,
        "sessionID": spec["sessionID"], "projectID": spec["projectID"], "runtime": spec["runtime"],
        "caseHead": spec["caseHead"], "caseTree": spec["caseTree"],
        "finalArtifact": spec["finalArtifact"], "sourceBoundary": frontier,
        "sourceBoundaryObservation": descriptors["final_observation"],
        "sourceDatabaseInventory": inventory,
        "sourceDatabaseInventorySHA256": descriptors["database_inventory"]["sha256"],
        "preservedNativeIdentity": identity, "entries": entries,
        "containsLegacyBaseCohort": False, "baseCohortStillRequired": True,
        "nativeRecoveryInputSubmitted": False, "nativeEventsCreated": False,
        "credentialsRead": False, "ledgerKeyRead": False, "testsExecuted": False,
        "freshC6Claimed": False, "qualificationReceipt": False,
        "sourceAttributionChanged": False,
        "futureExecutionHostMustBeObservedSeparately": True,
    }
    return manifest, collected["payloads"]


def write_new(path, raw, mode=0o400):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "wb") as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    need(read(path, max_bytes=MAX_TOTAL + 8 * 1024 * 1024)[0] == raw, "New private output readback differs")


def materialize(out, manifest, payloads):
    out = Path(out)
    need(out.is_absolute() and out.parent.resolve(strict=True) == out.parent
         and not out.exists() and not out.is_symlink(), "Fresh canonical output directory required")
    # Refuse a target nested inside any retained source directory.
    for entry in manifest["entries"]:
        source = entry.get("source", {}).get("sourceFile", {}).get("path")
        if source:
            need(not out.is_relative_to(Path(source).parent), "Output overlaps retained inputs")
    out.mkdir(mode=0o700)
    write_new(out / "attempt.json", encoded({"schema": "sol-v11-private-materialization-attempt-r13",
        "sourceHost": manifest["sourceHost"], "checkpointID": manifest["finalArtifact"]["checkpointID"],
        "automaticRetryPermitted": False, "nativeEventsCreated": False}), 0o400)
    manifest_raw = encoded(manifest, sort_keys=True)
    archive_buffer = io.BytesIO()
    with zipfile.ZipFile(archive_buffer, "w", compression=zipfile.ZIP_STORED) as archive:
        for name, raw, mode in [("manifest.private.json", manifest_raw, 0o400)] + [
            (entry["name"], payloads[entry["name"]], entry["mode"]) for entry in manifest["entries"]
        ]:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_STORED
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | mode) << 16
            archive.writestr(info, raw)
    archive_raw = archive_buffer.getvalue()
    write_new(out / "manifest.private.json", manifest_raw)
    write_new(out / "supplement.private.zip", archive_raw)
    with zipfile.ZipFile(io.BytesIO(read(out / "supplement.private.zip", max_bytes=MAX_TOTAL + 8 * 1024 * 1024)[0])) as archive:
        names = archive.namelist()
        need(len(names) == len(set(names)) == len(manifest["entries"]) + 1, "Archive roster differs")
        need(archive.read("manifest.private.json") == manifest_raw, "Archive manifest differs")
        for entry in manifest["entries"]:
            raw = archive.read(entry["name"])
            need(raw == payloads[entry["name"]] and sha(raw) == entry["sha256"], "Archive member differs")
    result = {"schema": "sol-v11-private-materialization-readback-r13",
              "sourceHost": manifest["sourceHost"], "executionHost": None,
              "checkpointID": manifest["finalArtifact"]["checkpointID"],
              "manifest": {"file": "manifest.private.json", "bytes": len(manifest_raw), "sha256": sha(manifest_raw)},
              "archive": {"file": "supplement.private.zip", "bytes": len(archive_raw), "sha256": sha(archive_raw)},
              "members": len(manifest["entries"]), "encrypted": False,
              "nativeEventsCreated": False, "nativeRecoveryInputSubmitted": False,
              "qualificationReceipt": False, "automaticRetryPermitted": False}
    write_new(out / "materialization-readback.json", encoded(result))
    fd = os.open(out, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return result


def verify_package(directory, expected_manifest_sha):
    raw, _ = read(directory / "source-manifest.json", {"sha256": expected_manifest_sha})
    manifest = parse(raw)
    need(manifest.get("schema") == "sol-v11-transport-materializer-source-r13", "Source package differs")
    for entry in manifest["files"]:
        read(directory / relative(entry["file"]), entry)
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", required=True, type=Path)
    parser.add_argument("--sources-sha256", required=True)
    parser.add_argument("--source-manifest-sha256", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--captured-files-directory", required=True, type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    verify_package(HERE, args.source_manifest_sha256)
    sources_raw, _ = read(args.sources, {"sha256": args.sources_sha256})
    sources = parse(sources_raw)
    need(str(args.captured_files_directory) == sources["directories"]["capturedFiles"],
         "Explicit captured-files-directory differs from private source map")
    spec = parse(read(HERE / "source-oracles.json")[0])
    need(spec.get("schema") == "sol-v11-materialization-oracles-r13", "Oracle schema differs")
    qualified = {
        "c6Evidence": checked_module(HERE / "qualified/c6_evidence_v5.py",
            spec["sourcePackagePins"]["c6EvidenceSHA256"], "r13_qualified_c6_evidence"),
        "c6Readable": checked_module(HERE / "qualified/c6_readable_v11.py",
            spec["sourcePackagePins"]["c6ReadableSHA256"], "r13_qualified_c6_readable"),
        "permissionsSource": HERE / "qualified/permissions_v11.py",
        "fixtures": {name: HERE / "qualified" / name for name in (
            "verify-sol-materialization-case.sh", "verify-sol-materialization.ts",
            "verify-sol-workflow-catalog.ts", "verify-sol-materialization-artifact.py")},
    }
    manifest, payloads = build(sources, spec, qualified)
    manifest["privateSourceMapSHA256"] = sha(sources_raw)
    manifest["operatorSourceManifestSHA256"] = args.source_manifest_sha256
    manifest["sourceOraclesSHA256"] = sha(read(HERE / "source-oracles.json")[0])
    result = materialize(args.out, manifest, payloads)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile):
        raise SystemExit("R13 private materialization refused; originals unchanged. Preserve any attempted output and reconcile without retry.")
