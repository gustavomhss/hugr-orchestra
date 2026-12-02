"""Pure bindings and source composition for the first held v5b code review.

Importing this module performs no host access and creates no native record.
The operator must supply actual held and published-C observations later.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat

from native_post_v11_common import (
    CARD_ID, HEAD, HOSTED_DIGEST, INTENT_SHA, METHOD, PROJECT, RUNTIME, SID,
    load_state, require, sha,
)
from candidate_c_v11 import PUBLIC_CONFIG, REMOTE_CAPTURE
from held_candidate_v11 import checked_held, remote_held_preflight

PREPARATION_SCHEMA = "sol-code-review-preparation-v1"
PUBLICATION_SCHEMA = "sol-candidate-c-publication-v1"
HOST = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2, 'runtimeRevision': '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'}
CODE_METHOD = "review-v2/code/standard"
CODE_DIRECTORY = PUBLIC_CONFIG["hostRoot"] + "/operator/native-code-review-v11"
MARKER_FILE = "recovery-v11-code-review-admission.json"
SOURCE_NAMES = ("preparation-state.json", "work-card.txt", "execution-intent.txt",
                "frozen-test.ts", "active-review.json")
REQUIRED_C_CHECKS = frozenset(("repo:bun run test:ci", "repo:bun run lint",
                             "repo:bun run typecheck"))
PREPARED_NAMES = SOURCE_NAMES + (
    "held-candidate-observation.json", "candidate-c-publication-readback.json",
    "code-review-input.json", "code-review-prompt-inline.txt",
    "code-review-request-inline.json",
)


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def read_regular(path, limit=16 * 1024 * 1024):
    path = Path(path)
    require(path.is_absolute() and path.resolve(strict=True) == path,
            "Use a canonical existing absolute file: " + str(path))
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as source:
        info = os.fstat(source.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_size <= limit,
                "Expected bounded regular file: " + str(path))
        raw = source.read(limit + 1)
    require(len(raw) == info.st_size and len(raw) <= limit, "File changed while read: " + str(path))
    return raw


def write_exact(directory, name, raw):
    require("/" not in name and name not in (".", ".."), "Use a flat artifact name")
    target = Path(directory) / name
    if target.exists() or target.is_symlink():
        require(read_regular(target) == raw, "Refusing to replace different preparation: " + name)
        return
    with target.open("xb") as output:
        output.write(raw)
        output.flush()
        os.fsync(output.fileno())


def require_host(args):
    require((args.run, args.job, args.attempt) ==
            (HOST["runID"], HOST["jobID"], HOST["attempt"]), "Different v5b host coordinates")
    require(args.host_root == PUBLIC_CONFIG["hostRoot"] and
            args.case_directory == PUBLIC_CONFIG["worktree"], "Different v5b host paths")


def native_inputs(args, directory):
    directory = Path(directory)
    require(directory.is_absolute() and directory.resolve(strict=True) == directory,
            "Native input directory is not canonical")
    source_args = argparse.Namespace(**vars(args))
    source_args.out = directory
    state = load_state(source_args)
    files = {name: read_regular(directory / name) for name in SOURCE_NAMES}
    require(json.loads(files["preparation-state.json"]) == state, "Native state changed while read")
    require(sha(files["execution-intent.txt"]) == state["intentSHA256"] == INTENT_SHA,
            "Frozen execution intent differs")
    require(sha(files["frozen-test.ts"]) == state["frozenTestSHA256"], "Frozen test differs")
    pointer = json.loads(files["active-review.json"])
    for key in ("workCardID", "workCardHash", "runtimeRevision"):
        require(pointer.get(key) == state[key], "Original active review pointer differs: " + key)
    validation_id = pointer.get("validationRecordID")
    require(isinstance(validation_id, str) and validation_id.startswith("evt_"),
            "Actual VALID event ID is absent from the original active-review pointer")
    if "validationRecordID" in state:
        require(state["validationRecordID"] == validation_id, "Native state VALID pointer differs")
    return {**state, "validationRecordID": validation_id}, files


def checked_plan(held, state):
    record = held["planReview"]
    require(isinstance(record, dict) and isinstance(record.get("id"), str)
            and type(record.get("seq")) is int
            and record.get("type", "").startswith("maestro.review.received."),
            "Actual plan review event wrapper is absent")
    plan = record["data"]
    require(plan.get("verdict") == "APPROVE" and plan.get("stage") == "plan"
            and plan.get("reviewMethodVersion") == "review-v2/plan/standard",
            "Matching actual Standard plan APPROVE is required")
    require(plan.get("sessionID") == SID and plan.get("projectID") == PROJECT
            and plan.get("validationRecordID") == state["validationRecordID"]
            and plan.get("workCardHash") == state["workCardHash"], "Plan review binding differs")
    artifact = plan["artifact"]
    require(artifact.get("headSHA") == HEAD and artifact.get("workCardHash") == state["workCardHash"]
            and plan.get("hostedChecksDigest") == HOSTED_DIGEST, "Plan approved head/card/proof differs")
    require(held["artifact"]["baseSHA"] == artifact["headSHA"], "Code base is not the actual approved plan head")
    return record


def checked_publication(raw, held, held_raw, state):
    value = json.loads(raw)
    require(value.get("schema") == PUBLICATION_SCHEMA and value.get("installed") is True,
            "Actual installed C publication observation is required")
    for key, expected in HOST.items():
        require(str(value.get("host", {}).get(key)) == str(expected), "C publication host differs: " + key)
    artifact = held["artifact"]
    target = held["hold"]["data"]
    checks = {
        "holdEventID": held["hold"]["id"], "holdChallenge": target["challenge"],
        "validationRecordID": state["validationRecordID"], "resultTree": artifact["resultTree"],
        "worktree": artifact["worktree"], "baseSHA": artifact["baseSHA"],
        "heldObservationSHA256": sha(held_raw),
        "envelopePath": PUBLIC_CONFIG["receiptDirectory"] + "/" + artifact["headSHA"] + ".json",
    }
    for key, expected in checks.items():
        require(value.get(key) == expected, "C publication differs: " + key)
    for key in ("envelopeSHA256", "payloadDigest"):
        require(isinstance(value.get(key), str) and re.fullmatch(r"[a-f0-9]{64}", value[key]),
                "C publication has no actual " + key)
    capture = value.get("capture")
    require(isinstance(capture, dict) and capture.get("digest") == value["payloadDigest"],
            "C publication has no matching authenticated capture digest")
    receipt = capture.get("receipt")
    require(isinstance(receipt, dict) and receipt.get("version") == 1 and receipt.get("platform") == "linux",
            "C capture has no Linux receipt")
    expected_receipt = {"worktree": artifact["worktree"], "base": artifact["baseSHA"],
                        "head": artifact["headSHA"], "tree": artifact["resultTree"],
                        "holdChallenge": target["challenge"]}
    for key, expected in expected_receipt.items():
        require(receipt.get(key) == expected, "C receipt differs from the actual held candidate: " + key)
    rows = receipt.get("checks")
    require(isinstance(rows, list) and len(rows) == len({row.get("id") for row in rows})
            and {row.get("id") for row in rows} == REQUIRED_C_CHECKS,
            "C must contain the three current repository gates declared by the approved base")
    for row in rows:
        require(row.get("status") == "pass" and all(type(row.get(key)) is int and row[key] > 0
                for key in ("run", "job", "attempt")), "C gate lacks an actual passing hosted run/job/attempt")
        require(isinstance(row.get("snapshot"), str) and re.fullmatch(r"[a-f0-9]{40}", row["snapshot"]),
                "C gate lacks its actual source snapshot")
    expected_cases = receipt.get("expectedPackageCases")
    require(isinstance(expected_cases, list) and len(expected_cases) == 5,
            "C lacks the five bound package cases")
    case_key = lambda item: json.dumps(item, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    expected_set = {case_key(item) for item in expected_cases}
    test_row = next(row for row in rows if row["id"] == "repo:bun run test:ci")
    require(len(expected_set) == 5 and isinstance(test_row.get("testCases"), list)
            and len(test_row["testCases"]) == 5
            and {case_key(item) for item in test_row["testCases"]} == expected_set,
            "Current C test cases do not match the bound five cases")
    return value


def native_input(state, card):
    return {"validationRecordID": state["validationRecordID"], "workCard": card.decode("utf-8"),
            "reviewMethodVersion": "review-v1", "stage": "code", "profile": "code", "tier": "standard"}


def native_prompt(value):
    instructions = (
        f"Continue only the bounded code-review phase in original Session {SID}, using the existing xai/grok-4.7 model. "
        "The real owner reply, native authorization and first held worker result have already occurred and were observed. "
        "Call the actual native review request once for that current held result and let its independent Standard code round finish. "
        "Return the actual tool result, durable native receipt ID and verdict, then end this turn. "
        "If the native tool returns a technical failure, preserve its exact refusal and end the turn. "
        "Keep the original validation, work card, plan and execution intent unchanged. "
        "Do not dispatch another worker, repeat hosted checks, synthesize an owner reply, resume the held workflow, "
        "record a substitute review or retry the request in this turn.\n\n"
        "Call maestro_request_review with this exact JSON object unchanged:\n"
    )
    return instructions.encode() + encoded(value)


def load_prepared(args):
    require_host(args)
    preparation_raw = read_regular(args.out / "code-review-preparation.json")
    preparation = json.loads(preparation_raw)
    require(preparation.get("schema") == PREPARATION_SCHEMA and preparation.get("host") == HOST,
            "Wrong code-review preparation")
    require(preparation.get("nativeArtifactDirectory") == CODE_DIRECTORY
            and preparation.get("nativeReviewMethod") == CODE_METHOD, "Code review route/path differs")
    files = {name: read_regular(args.out / name) for name in PREPARED_NAMES}
    require(set(preparation.get("files", {})) == set(files), "Prepared file roster differs")
    for name, raw in files.items():
        require(preparation["files"][name] == {"bytes": len(raw), "sha256": sha(raw)},
                "Prepared file bytes differ: " + name)
    state, copied = native_inputs(args, args.out)
    require(all(copied[name] == files[name] for name in SOURCE_NAMES), "Native copied inputs changed")
    held = checked_held(files["held-candidate-observation.json"], state)
    plan = checked_plan(held, state)
    publication = checked_publication(files["candidate-c-publication-readback.json"], held,
                                      files["held-candidate-observation.json"], state)
    value = native_input(state, files["work-card.txt"])
    require(files["code-review-input.json"] == encoded(value), "Prepared native code input differs")
    prompt = native_prompt(value)
    require(files["code-review-prompt-inline.txt"] == prompt, "Prepared code prompt differs")
    request = {"prompt": {"text": prompt.decode()}, "delivery": "queue", "resume": True}
    require(files["code-review-request-inline.json"] == encoded(request), "Prepared code request differs")
    expected = {"validationRecordID": state["validationRecordID"], "workCardHash": state["workCardHash"],
                "planReviewEventID": plan["id"], "holdEventID": held["hold"]["id"],
                "holdChallenge": held["hold"]["data"]["challenge"],
                "resultTree": held["artifact"]["resultTree"], "payloadDigest": publication["payloadDigest"]}
    require(all(preparation.get(key) == val for key, val in expected.items()), "Prepared native/C identities differ")
    return state, held, publication, value, preparation, files


def code_lead_query_key(state, held, publication):
    # This is only the c88 query formula. A lead exists only if its native DB row is observed.
    identity = "\0".join((SID, state["validationRecordID"], "code",
                           held["artifact"]["headSHA"] + ":actions:" + publication["payloadDigest"]))
    return "ses_lucy_review_" + sha(identity.encode())


def remote_candidate_preflight(held, publication, *, require_no_code_review):
    expected = {"digest": publication["payloadDigest"], "receipt": publication["capture"]["receipt"],
                "envelopePath": publication["envelopePath"], "envelopeSHA256": publication["envelopeSHA256"]}
    return ("os.environ['PATH'] = '/home/runner/.bun/bin:' + os.environ.get('PATH', '')\n"
            + remote_held_preflight(held, require_no_code_review=require_no_code_review)
            + "\n" + REMOTE_CAPTURE + "\n"
            + "current_c_capture = capture_current(" + repr(PUBLIC_CONFIG)
            + ", held_candidate_observation['artifact'])\n"
            + "need(current_c_capture == " + repr(expected)
            + ", 'Current authenticated C envelope/capture differs from the prepared publication')\n")


def matching_code_receipt(event, state, held, publication):
    if not event.get("type", "").startswith("maestro.review.received."):
        return False
    data = event.get("data", {})
    artifact = data.get("artifact", {})
    return (data.get("stage") == "code" and data.get("validationRecordID") == state["validationRecordID"]
            and data.get("sessionID") == SID and data.get("projectID") == PROJECT
            and data.get("workCardHash") == state["workCardHash"]
            and data.get("reviewMethodVersion") == CODE_METHOD
            and data.get("hostedChecksDigest") == publication["payloadDigest"]
            and artifact.get("worktree") == held["artifact"]["worktree"]
            and artifact.get("baseSHA") == held["artifact"]["baseSHA"]
            and artifact.get("headSHA") == held["artifact"]["headSHA"]
            and artifact.get("workCardHash") == state["workCardHash"]
            and artifact.get("sha256") == held["artifact"]["diffSHA256"]
            and artifact.get("changedPaths") == held["artifact"]["changedPaths"])
