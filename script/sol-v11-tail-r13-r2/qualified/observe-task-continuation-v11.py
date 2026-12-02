#!/usr/bin/env python3
"""Observe native same-Task settlement and judge evidence without injecting input."""
import json
from native_post_v11_common import parser, prepare_args, remote, save, save_exact, sha
from task_continuation_v11 import completion_record, load_prepared, remote_payload, remote_source


def main():
    args = prepare_args(parser(__doc__).parse_args())
    state, held, publication, code, value, preparation, files = load_prepared(args)
    extra = remote_payload(state, held, publication, code, value, preparation)
    extra["requestSHA256"] = sha(files["task-continuation-request.json"])
    source = remote_source(held, publication, admission=False) + "continuation_observe()\n"
    observation = remote(args, source, extra, label="task-continuation-observation", timeout=180)
    save(args, "task-continuation-observation.json", observation)
    if observation["completeObserved"]:
        save_exact(args, "native-task-continuation-complete.json", completion_record(observation))
    summary = {key: observation[key] for key in (
        "schema", "observedAt", "runID", "jobID", "attempt", "runtimeRevision", "taskID",
        "executionSessionID", "status", "completeObserved", "parentHead", "childHead", "pendingInputs",
        "retryBudget", "snapshotStable", "originalReplyPreserved", "sameExecutionSessionReturned", "candidateUnchanged")}
    summary.update(active=list(observation["active"]), taskCalls=len(observation["taskCalls"]),
                   taskOutcomes=[{"id": item["id"], "seq": item["seq"], "type": item["type"]}
                                 for item in observation["taskOutcomes"]],
                   parentTerminalEvents=[{"id": item["id"], "seq": item["seq"], "type": item["type"]}
                                         for item in observation["parentTerminalEvents"]],
                   newWorkerTurns=len(observation["newWorkerTurns"]),
                   currentView={key: observation["current"]["view"].get(key)
                                for key in ("state", "wp", "position", "attempt", "ledgerSeq")},
                   terminalControls=[{key: item.get(key) for key in ("seq", "item", "verdict", "graded_by", "oracle", "event_id")}
                                     for item in observation["terminalControls"]],
                   packageProofIDs=[item["id"] for item in observation["packageVerificationRecords"]])
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == "__main__":
    main()
