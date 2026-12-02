#!/usr/bin/env python3
"""Read original Session events and retain real v5 plan/context/VALID records."""
import json

from native_v11_common import brief, parser, prepare_args, read_json, remote, save, save_exact, watcher_tail

REMOTE = r'''
with database() as db:
    events = events_after(db, sid, payload['afterSequence'])
    head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
    pending = db.execute('SELECT COUNT(*) FROM session_input WHERE session_id=? AND promoted_seq IS NULL', (sid,)).fetchone()[0]
print(json.dumps({'observedAt': observed_at(), **host_identity(), 'parentHead': head,
    'events': events, 'pendingInputs': pending, 'active': active_sessions()}, ensure_ascii=False))
'''


def main():
    cli = parser(__doc__)
    cli.add_argument("--plan-input", help="Actual local prepared plan; optional before it exists")
    args = prepare_args(cli.parse_args())
    value = remote(args, REMOTE, label="native-observation")
    save(args, "observation.json", value)
    prepared = read_json(args.plan_input) if args.plan_input else None
    summary = {k: value[k] for k in ("observedAt", "runID", "jobID", "attempt", "runtimeRevision", "parentHead", "pendingInputs", "active")}
    summary["records"] = []
    saved = {}
    for event in value["events"]:
        data = event["data"]
        names = (("evt_maestro_plan_revision_", "native-plan.json"),
                 ("evt_maestro_context_", "native-context.json"),
                 ("evt_maestro_validation_", "native-validation.json"))
        filename = next((name for prefix, name in names if event["id"].startswith(prefix)), None)
        if filename:
            # Keep every observed immutable record; never silently pick a later competing record.
            save_exact(args, event["id"] + ".json", event)
            saved.setdefault(filename, []).append(event)
        if filename or event["type"].startswith("maestro.review.received."):
            summary["records"].append({"id": event["id"], "seq": event["seq"], "type": event["type"],
                "keys": list(data), "bindings": {k: data[k] for k in
                    ("revisionHash", "contextHash", "mode", "freshness", "outcome", "verdict", "planRevisionID", "validationRecordID", "workCardID", "workCardHash") if k in data}})
    summary["competingRecordKinds"] = []
    for filename, records in saved.items():
        if len(records) == 1:
            save_exact(args, filename, records[0])
        else:
            summary["competingRecordKinds"].append({"file": filename, "count": len(records)})
    summary["recent"] = [brief(event) for event in value["events"][-15:]]
    summary["catalogWindow"] = {"afterSequence": args.after_seq, "calls": []}
    for event in value["events"]:
        if event["type"] != "session.next.tool.called.1" or event["data"].get("tool") != "maestro_workflows":
            continue
        call_id = event["data"].get("callID")
        outcomes = [{"id": outcome["id"], "seq": outcome["seq"], "type": outcome["type"]}
            for outcome in value["events"] if outcome["data"].get("callID") == call_id and
            outcome["type"] in ("session.next.tool.success.1", "session.next.tool.failed.1", "session.next.tool.failure.1")]
        summary["catalogWindow"]["calls"].append({"id": event["id"], "seq": event["seq"], "input": event["data"].get("input"), "outcomes": outcomes})
    if prepared is not None:
        summary["preparedPlanCalls"] = [{"id": event["id"], "seq": event["seq"], "exactPreparedInput": event["data"].get("input") == prepared}
            for event in value["events"] if event["type"] == "session.next.tool.called.1" and event["data"].get("tool") == "maestro_record_plan_revision"]
    summary["presentationBoundaryObserved"] = any(event["type"] == "maestro.approval.presented.1" for event in value["events"])
    summary["watcherTail"] = watcher_tail(args)
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == "__main__":
    main()
