"""Offline bindings for one continuation of the already held logical Task.

Imports perform no host access. All original input values are retained; only
task_id is set to the logical Task ID recorded by the native Task binding.
"""
import argparse
import copy
import json
from pathlib import Path

import held_candidate_v11 as held_reader
from native_post_v11_common import RUNTIME, SID, require, sha
from code_review_v11 import (
    PREPARED_NAMES as CODE_NAMES, PUBLIC_CONFIG, encoded, load_prepared as load_code,
    matching_code_receipt, read_regular, remote_candidate_preflight, write_exact,
)
from task_continuation_remote_v11 import REMOTE

SCHEMA = "sol-task-continuation-preparation-v1"
RUNTIME_REVISION = "541ca9da4779a96a11eb6e0df36ec3c9aaf14127"
MARKER = "recovery-v11-task-continuation-admission.json"
ARTIFACT_SUBDIRECTORY = "native-task-continuation-v11"
MANIFEST = "task-continuation-preparation.json"
COPY_NAMES = CODE_NAMES + ("code-review-preparation.json",)
EXTRA_NAMES = (
    "code-review-observation.json", "approved-code-review.json",
    "original-task-input.json", "task-continuation-input.json",
    "task-continuation-prompt.txt", "task-continuation-request.json",
)


def host_of(state):
    return {"runID": int(state["hostRun"]), "jobID": int(state["hostJob"]),
            "attempt": int(state["hostAttempt"]), "runtimeRevision": state["runtimeRevision"]}


def same_host(observation, state):
    return all(str(observation.get(key)) == str(value) for key, value in host_of(state).items())


def source_args(args, directory):
    result = argparse.Namespace(**vars(args))
    result.out = Path(directory)
    return result


def checked_code(raw, state, held, publication):
    observation = json.loads(raw)
    require(observation.get("schema") == "sol-code-review-observation-v1"
            and same_host(observation, state), "Actual code observation belongs to another host/runtime")
    require(observation.get("active") == {} and observation.get("pendingInputs") == 0,
            "Observe the terminal idle code round before preparing continuation")
    require(type(observation.get("parentHead")) is int, "Actual parent sequence is absent")
    observed_held = observation.get("heldCandidate", {})
    for key in held_reader.STABLE_FIELDS:
        require(observed_held.get(key) == held.get(key), "Code observation changed held evidence: " + key)
    expected_capture = {
        "digest": publication["payloadDigest"], "receipt": publication["capture"]["receipt"],
        "envelopePath": publication["envelopePath"], "envelopeSHA256": publication["envelopeSHA256"],
    }
    require(observation.get("currentCapture") == expected_capture, "Code observation changed authenticated C")
    related = [event for event in observation.get("events", [])
               if event.get("type", "").startswith("maestro.review.received.")
               and event.get("data", {}).get("stage") == "code"
               and event["data"].get("validationRecordID") == state["validationRecordID"]]
    require(len(related) == 1, "Exactly one actual code receipt must be observed")
    receipt = related[0]
    require(matching_code_receipt(receipt, state, held, publication)
            and receipt["data"].get("verdict") == "APPROVE"
            and receipt["data"].get("hostRound", {}).get("executionTier") == "standard",
            "The actual Standard code APPROVE does not bind this held result and C")
    require(held["hold"]["seq"] < receipt["seq"] <= observation["parentHead"],
            "The observed code receipt does not follow the original hold")
    return observation, receipt


def continuation_input(held):
    require(RUNTIME == RUNTIME_REVISION, "Use the v9 common for the qualified 541ca runtime")
    call = held["taskCall"]["data"]
    require(call.get("tool") == "task" and isinstance(call.get("input"), dict),
            "The original native Task call/input is missing")
    original = copy.deepcopy(call["input"])
    task_id = held["taskID"]
    require(task_id == held["taskBound"]["data"]["taskId"]
            == held["workflowBound"]["data"]["binding"]["logicalTaskID"]
            and task_id != held["executionSessionID"], "Logical Task identity differs")
    require(original.get("task_id") in (None, task_id, held["executionSessionID"]),
            "The original call names an unrelated Task")
    require(original.get("authorizationID") == held["authorization"]["id"],
            "Original input does not carry its observed native grant")
    require(original.get("worktree") is not True, "The frozen input would create another worktree on resume")
    require(isinstance(original.get("subagent_type"), str) and isinstance(original.get("prompt"), str)
            and (original.get("model") is None or isinstance(original["model"], str)),
            "Original authorized intent fields are unavailable")
    intent = "\0".join((original["subagent_type"], original["prompt"], original.get("model") or ""))
    require(sha(intent.encode()) == held["authorization"]["data"]["taskIntentHash"],
            "Original prompt/seat/model bytes do not match the native authorization")
    value = copy.deepcopy(original)
    value["task_id"] = task_id
    require({key: item for key, item in value.items() if key != "task_id"}
            == {key: item for key, item in original.items() if key != "task_id"},
            "The continuation altered original input values")
    return original, value


def native_prompt(value, held, code):
    text = (
        f"Continue the already authorized logical Task {held['taskID']} in original Session {SID}. "
        f"Its execution Session is {held['executionSessionID']}; its original held reply is "
        f"{held['hold']['data']['assistantMessageID']}. The authenticated candidate C and native Standard "
        f"code APPROVE {code['id']} now bind the unchanged held result. "
        "Call the actual task tool once with the exact JSON object below. The task_id is the observed logical "
        "Task ID; every other field and every prompt, seat and model string is retained from the original call. "
        "Let the installed native resumeHeld path revalidate and settle that original reply through the published "
        "checks and blocking judge. Preserve the existing retry_budget of 0. Return the actual tool result "
        "and native completion or HOLD evidence, then end this turn. If the tool refuses or fails, preserve "
        "that result and end the turn without another call. Do not change the plan, card, authorization, "
        "candidate, Task, worker prompt or retry budget; do not call a second worker, review or owner approval.\n\n"
        "Call task with this exact JSON object:\n"
    )
    return text.encode() + encoded(value)


def identities(state, held, publication, code):
    return {
        "validationRecordID": state["validationRecordID"], "workCardHash": state["workCardHash"],
        "taskID": held["taskID"], "executionSessionID": held["executionSessionID"],
        "holdEventID": held["hold"]["id"], "holdChallenge": held["hold"]["data"]["challenge"],
        "heldReplyID": held["hold"]["data"]["assistantMessageID"],
        "authorizationID": held["authorization"]["id"], "reservationID": held["reservation"]["id"],
        "codeReviewID": code["id"], "resultTree": held["artifact"]["resultTree"],
        "payloadDigest": publication["payloadDigest"], "envelopeSHA256": publication["envelopeSHA256"],
    }


def prepare(args):
    directory = Path(args.code_dir)
    require(directory.is_absolute() and directory.resolve(strict=True) == directory,
            "Use the canonical actual code preparation directory")
    require(args.out.resolve() == args.out and args.out != directory, "Use a separate canonical continuation directory")
    state, held, publication, _, code_preparation, code_files = load_code(source_args(args, directory))
    files = {**code_files, "code-review-preparation.json": read_regular(directory / "code-review-preparation.json")}
    require(json.loads(files["code-review-preparation.json"]) == code_preparation,
            "Code preparation changed while its files were copied")
    observation_raw = read_regular(args.code_observation)
    observation, code = checked_code(observation_raw, state, held, publication)
    original, value = continuation_input(held)
    prompt = native_prompt(value, held, code)
    files.update({
        "code-review-observation.json": observation_raw, "approved-code-review.json": encoded(code),
        "original-task-input.json": encoded(original), "task-continuation-input.json": encoded(value),
        "task-continuation-prompt.txt": prompt,
        "task-continuation-request.json": encoded({"prompt": {"text": prompt.decode()}, "delivery": "queue", "resume": True}),
    })
    require(set(files) == set(COPY_NAMES + EXTRA_NAMES), "Continuation file roster differs")
    manifest = {
        "schema": SCHEMA, "host": host_of(state), "codeSourceDirectory": str(directory),
        "nativeArtifactDirectory": args.host_root + "/operator/" + ARTIFACT_SUBDIRECTORY,
        "codeObservationParentHead": observation["parentHead"], **identities(state, held, publication, code),
        "inputRule": "Only task_id selects the observed logical Task; all other original values are unchanged",
        "authorizedIntentHash": held["authorization"]["data"]["taskIntentHash"], "retryBudget": 0,
        "files": {name: {"bytes": len(raw), "sha256": sha(raw)} for name, raw in files.items()},
        "preparationOnly": True, "nativeInputSubmitted": False,
    }
    for name, raw in files.items():
        write_exact(args.out, name, raw)
    write_exact(args.out, MANIFEST, encoded(manifest))
    return manifest


def load_prepared(args):
    raw = read_regular(args.out / MANIFEST)
    manifest = json.loads(raw)
    require(manifest.get("schema") == SCHEMA, "Wrong continuation preparation")
    require(set(manifest.get("files", {})) == set(COPY_NAMES + EXTRA_NAMES), "Continuation file roster differs")
    files = {name: read_regular(args.out / name) for name in manifest["files"]}
    for name, content in files.items():
        require(manifest["files"][name] == {"bytes": len(content), "sha256": sha(content)},
                "Prepared continuation bytes differ: " + name)
    state, held, publication, _, _, _ = load_code(args)
    observation, code = checked_code(files["code-review-observation.json"], state, held, publication)
    original, value = continuation_input(held)
    prompt = native_prompt(value, held, code)
    require(files["approved-code-review.json"] == encoded(code)
            and files["original-task-input.json"] == encoded(original)
            and files["task-continuation-input.json"] == encoded(value)
            and files["task-continuation-prompt.txt"] == prompt
            and files["task-continuation-request.json"] == encoded({"prompt": {"text": prompt.decode()}, "delivery": "queue", "resume": True}),
            "Continuation request no longer matches the original call and actual code APPROVE")
    require(manifest.get("host") == host_of(state) and manifest.get("retryBudget") == 0
            and manifest.get("codeObservationParentHead") == observation["parentHead"]
            and manifest.get("nativeArtifactDirectory") == args.host_root + "/operator/" + ARTIFACT_SUBDIRECTORY,
            "Prepared continuation host/boundary/path differs")
    require(all(manifest.get(key) == val for key, val in identities(state, held, publication, code).items()),
            "Prepared continuation identity differs")
    files[MANIFEST] = raw
    return state, held, publication, code, value, manifest, files


def remote_source(held, publication, *, admission):
    if admission:
        support = remote_candidate_preflight(held, publication, require_no_code_review=False)
    else:
        # Reuse only read-only definitions. The held preflight itself intentionally
        # rejects a moved/settled arm and must not be called by a post-resume observer.
        support = ("os.environ['PATH'] = '/home/runner/.bun/bin:' + os.environ.get('PATH', '')\n"
                   + held_reader._remote_constants() + held_reader.REMOTE)
    return support + "\n" + REMOTE + "\n"


def remote_payload(state, held, publication, code, value, manifest):
    return {"state": state, "held": held, "publication": publication, "codeReceipt": code,
            "input": value, "preparation": manifest, "publicConfig": PUBLIC_CONFIG,
            "markerFile": MARKER, "nativeReader": held_reader.NATIVE_READER}


def completion_record(observation):
    """Retain native completion facts without the changing observation timestamp."""
    require(observation.get("completeObserved") is True, "Native completion has not been observed")
    held = observation["immutableNativeRecords"]
    return {
        "schema": "sol-task-continuation-complete-v1",
        "host": {key: observation[key] for key in ("runID", "jobID", "attempt", "runtimeRevision")},
        "sessionID": observation["sessionID"], "taskID": observation["taskID"],
        "executionSessionID": observation["executionSessionID"],
        "hold": held["hold"], "authorization": held["authorization"], "reservation": held["reservation"],
        "codeReview": held["codeReview"], "originalReply": held["originalReply"],
        "taskCall": observation["taskCalls"][0], "taskOutcome": observation["taskOutcomes"][0],
        "current": observation["current"], "disposition": observation["dispositions"][0],
        "terminalControls": observation["terminalControls"],
        "packageVerification": observation["packageVerificationRecords"][0],
        "judgeEvidence": observation["judgeEvidence"],
        "retryBudget": 0, "originalReplyPreserved": True, "newWorkerTurns": [],
        "candidateUnchangedAtObservation": True,
        "admissionRequestSHA256": observation["admission"]["requestSHA256"],
        "cEnvelopeSHA256": observation["cEnvelopeFile"]["sha256"],
        "ledgerCryptographicVerification": observation["ledgerCryptographicVerification"],
    }
