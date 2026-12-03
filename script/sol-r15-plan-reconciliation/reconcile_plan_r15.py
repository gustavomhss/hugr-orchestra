#!/usr/bin/env python3
"""Reconcile the one archived R15 plan input. Emits offline evidence only."""
import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import sys


HOST = {
    "runID": 47037069403, "jobID": 144015895933, "attempt": 1,
    "workflowSource": "6a3a5dad5f08d86f5e8cdc3df70fce67182f8b09", "branch": "sol-v10-transport",
}
PLAN = "evt_maestro_plan_revision_9e517a747f62e12068ed112c1c2557c50f6a764489e761ab145d2f05192e2be9"
CONTEXT = "evt_maestro_context_463750744ba7486475415539200ba85cd03b7eceab1adaf301257f3f01b60051"
CALL = "evt_23a49f379001CgVl5zodtZWUNc"
TERMINAL = "evt_23a4a8bea001pDxmUd0tNgclcf"
CORE = "d4d4fd6b169009676d5e790d45503bd00360941634ebdfd1c8c457d322817a0d"
BINDER = "619593f3e9db486be27eba99a47415b9a23835696f763de388f7f79371686e11"
ATTEMPT = "af854a6ccd149854b06eb70ba87efc4e61baae58a0e097f292cd7503bc7c2fa9"
REQUEST = "ecddabcf37c9ee2b5eb5aea5fb7db00d898eb082d456481ce4459bfe7db22b46"
EXPECTED = "32d561d3b66c4339ba71714a065a3b857d6b2a64e8614a0806b5b8c304235c58"
ACTUAL = "7d686ebf3279326a436e1ee0418297ddc94bf571aa47ce1abb962a60114c58f5"
EXPECTED_CONSTRAINT = "3212605200d42504d02ad6642f745b4b67295366ede7047fa94016cbd3d74886"
ACTUAL_CONSTRAINT = "d7ea3fc48a1a835eb371e9368c7711a954a1b628b951ceb481b214f680484c9f"
DELTA = b" --- |"
OFFSET = 5001
ASSETS = {
    "preparation": ("plan-preparation.private.json", "740042ab370d048e14807120a2b619ec26722a05b4a59bd05e500caf8f2e5ea1"),
    "admission": ("plan-admission.private.json", "8ad8615c56181ccbed2e4ad624e9b1aa4ac7d749761bc5c50fef00ac87b29f8b"),
    "prefix": ("plan-observation-07.private.json", "6dfbc24ea544f04c0e65ddea939bf021cc8f080f206161de351919e3194fdb22"),
    "terminal": ("plan-terminal-diagnostic.private.json", "cc2591ec7601d23a3324e7d0d4d6a0edbb69dd4cb4d9816dc4cbf25b205d23c6"),
    "refusal": ("plan-observation-08.private.json.stderr", "1b258125182048845e418a4936132b7b631415aca676b4644bb85d14d45466d8"),
}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + "\n").encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def verify_delta(expected, actual, pins, constraint_pins):
    """Require both full inputs, both constraints and the sole six-byte insertion."""
    need((sha(encoded(expected)), sha(encoded(actual))) == pins, "Exact expected and actual input pins required")
    left, right = expected["constraints"], actual["constraints"]
    need(len(left) == len(right) == 16, "Exact R15 constraint roster required")
    before, after = left[10], right[10]
    need(set(before) == set(after) == {"source", "value"} and before["source"] == after["source"] == "stakeholder",
         "Exact stakeholder constraint metadata required")
    wanted, observed = before["value"].encode(), after["value"].encode()
    need((sha(wanted), sha(observed)) == constraint_pins, "Exact constraint pins required")
    need(len(wanted) == 7218 and len(observed) == 7224
         and observed == wanted[:OFFSET] + DELTA + wanted[OFFSET:], "Only the six pinned divider bytes may differ")
    projection = copy.deepcopy(actual)
    projection["constraints"][10]["value"] = before["value"]
    need(projection == expected, "Another native input field differs")


def load_evidence(directory):
    raw = {}
    for name, (filename, pin) in ASSETS.items():
        path = directory / filename
        need(path.resolve(strict=True) == path and path.is_file(), "Physical evidence path required")
        data = path.read_bytes()
        need(sha(data) == pin, "Retained R15 evidence bytes differ: " + name)
        raw[name] = data
    return raw


def terminal_events(raw, no_execution):
    """Verify the archived terminal event window and bind it to the retained live prefix."""
    prepared = json.loads(raw["preparation"])
    admission = json.loads(raw["admission"])
    prefix = json.loads(raw["prefix"])
    terminal = json.loads(raw["terminal"])
    need(all(obj["executionHost"] == HOST for obj in (prepared, admission, prefix, terminal)),
         "This reconciliation belongs to exactly one archived host")
    need(prepared["sourceManifestSHA256"] == admission["sourceManifestSHA256"] == prefix["sourceManifestSHA256"] == CORE
         and prepared["phase"] == admission["phase"] == prefix["phase"] == "plan"
         and prepared["expectedSequence"] == admission["beforeSequence"] == terminal["afterSequence"] == 7704,
         "Original source, phase or before-sequence differs")
    need(admission["preparationSHA256"] == prefix["preparationSHA256"] == sha(raw["preparation"])
         and admission["requestSHA256"] == prefix["requestSHA256"] == prepared["request"]["sha256"] == REQUEST
         and admission["inputSHA256"] == EXPECTED and prefix["attemptSHA256"] == ATTEMPT
         and admission["state"] == "admitted" and admission["nativeInputSubmitted"] is True
         and admission["httpStatus"] == 200 and admission["automaticRetryAllowed"] is False,
         "Original one-shot admission or request link differs")
    marker = dict(admission, state="attempted")
    for name in ("evidence", "c2Delivery", "httpStatus", "nativeInputSubmitted", "response"):
        del marker[name]
    need(sha(encoded(marker)) == ATTEMPT, "Admission fields do not reproduce the observed attempt digest")
    need(b"ValueError: Complete native plan input differs" in raw["refusal"]
         and b"r15-qualified-composition:phase_observe" in raw["refusal"], "Original observer refusal required")
    need(terminal["schema"] == "sol-r15-readonly-attempt-diagnostic-v1" and terminal["readOnly"] is True
         and terminal["nativeInputSubmittedByReadback"] is False, "Archived read-only event export required")
    rows = terminal["events"]
    need(terminal["parentHead"] == 7756 and [e["seq"] for e in rows] == list(range(7705, 7757))
         and len({e["id"] for e in rows}) == len(rows), "Complete unique R15 terminal sequence required")
    events = [dict(id=e["id"], seq=e["seq"], type=e["type"], data=json.loads(e["rawData"])) for e in rows]
    need(prefix["parentHead"] == 7746 and prefix["events"] == events[:42], "Earlier qualified live prefix differs")
    last = events[-1]
    need(last["id"] == TERMINAL and last["type"] == "session.next.step.ended.2" and last["data"]["finish"] == "stop",
         "Exact observed terminal stop required")
    native_ids = {e["seq"]: e["id"] for e in events}
    need((native_ids[7731], native_ids[7734], native_ids[7747]) == (CALL, PLAN, CONTEXT),
         "Pinned native plan call, plan and context must be retained")
    no_execution(events)
    return prepared, terminal, events


def source_environment(checkout):
    root = checkout / "script/sol-native-recovery-r15"
    shared = root / "shared"
    source = root / "native-bridge"
    manifest = (source / "source-manifest.json").read_bytes()
    need(sha(manifest) == CORE, "Qualified immutable R15 bridge required")
    entry, = (row for row in json.loads(manifest)["files"] if row["path"] == "native_bridge_r15.py")
    need(sha((source / entry["path"]).read_bytes()) == entry["sha256"], "Qualified bridge entry differs")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(source))
    import native_bridge_r15 as native
    return native.bootstrap(source, CORE, restorer_directory=root / "restore", credentials_directory=root / "credentials",
        native_directory=shared / "native-round-r14-r6", historical_handoff_directory=shared / "handoff-r13-r3",
        handoff_directory=shared / "handoff-r14-r5", legacy_directory=shared / "restorer-r13")


def bind_archived_plan(env, raw):
    contract = env["contract"]
    prepared, terminal, events = terminal_events(raw, contract.no_execution)
    import bridge_composition_r15 as composition

    source = env["nativeFiles"]["historical-r4/round_contract_r14.py"]
    need(sha(source) == BINDER, "Original strict plan binder bytes differ")

    def verify_approved_pair(expected, actual):
        verify_delta(expected, actual, (EXPECTED, ACTUAL), (EXPECTED_CONSTRAINT, ACTUAL_CONSTRAINT))

    def archived_event_window(checked_preparation, observation):
        need(checked_preparation is prepared and observation is terminal, "Only the acquired offline event window is allowed")
        return events

    namespace = dict(vars(contract), observation_events=archived_event_window,
                     verify_approved_pair=verify_approved_pair)
    binder, binder_sha = composition.compile_function(source, "bind_plan", namespace, (
        ("need(call['data'].get('input') == wanted, 'Complete native plan input differs')",
         "actual = call['data'].get('input')\n    verify_approved_pair(wanted, actual)", "the one input reconciliation"),
        ("need(p[key] == wanted[key], 'Fresh native plan field differs: ' + key)",
         "target = actual[key] if key == 'constraints' else wanted[key]\n"
         "        need(p[key] == target, 'Fresh native plan field differs: ' + key)", "retain actual plan constraint"),
    ))
    result = binder(prepared, terminal)
    need(result["planRevisionID"] == PLAN and result["contextRecordID"] == CONTEXT
         and result["nativePlanSequence"] == 7734 and result["nativeContextSequence"] == 7747
         and result["observedPlanTurnHead"] == 7756, "Archived binder produced another plan boundary")
    return result, binder_sha


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkout", type=Path, required=True)
    parser.add_argument("--evidence-directory", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    for path in (args.checkout, args.evidence_directory, args.out.parent):
        need(path.is_absolute() and path.resolve(strict=True) == path and path.is_dir(), "Physical directories required")
    bindings, binder_sha = bind_archived_plan(source_environment(args.checkout), load_evidence(args.evidence_directory))
    result = {
        "schema": "sol-r15-archived-plan-input-reconciliation-v1",
        "executionHost": HOST, "planBindings": bindings, "sourceManifestSHA256": CORE,
        "composedBinderSHA256": binder_sha, "originalObserverVerdict": "refused-complete-native-plan-input-differs",
        "evidenceSHA256": {name: pin for name, (_, pin) in ASSETS.items()},
        "originalExpectedInputSHA256": EXPECTED, "actualNativeInputSHA256": ACTUAL,
        "expectedConstraintSHA256": EXPECTED_CONSTRAINT, "actualConstraintSHA256": ACTUAL_CONSTRAINT,
        "field": "constraints[10].value", "insertedASCII": DELTA.decode(), "actualByteRange": [OFFSET, OFFSET + len(DELTA)],
        "disposition": "archived-plan-and-current-reconciled-for-evidence",
        "nativeRecordsRewritten": False, "nativeInputResubmitted": False, "currentExecutionAuthorityCreated": False,
    }
    raw = encoded(result)
    fd = os.open(args.out, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as output:
        output.write(raw)
        output.flush()
        os.fsync(output.fileno())
    print(json.dumps({"sha256": sha(raw), "plan": PLAN, "context": CONTEXT, "archivedOnly": True}))


if __name__ == "__main__":
    main()
