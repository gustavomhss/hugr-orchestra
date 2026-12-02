"""Pinned thirteen-session credential-refresh boundary; no import-time I/O."""
import copy
import hashlib
import json
import re
import sqlite3

BOUNDARY_SHA256 = "7ce481db98db3b29f4225ec302f98a109d4ec3f4e37095b728a135e4c0b6780e"
BOUNDARY_BYTES = 17953
BINDING_SHA256 = "592d492c81befabb10343553276b067f7112c5ddb0974d130cefa1f8bf0fce6e"
SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"
EXPECTED_HEAD = 7596
DISPATCH_HEADS = {
    "ses_maestro_dispatch_14d96c8159328216204d35704bd7a4622ddecefe3bb16c0cbb80eff8fedc0e78": 20,
    "ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f": 38,
    "ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744": 125,
}
ENCODING = "canonical-json-array-id-seq-type-raw-data-lf"
DESCRIPTOR_KEYS = {"encoding", "eventCount", "head", "headEventID", "headRawDataSHA256",
                   "headType", "id", "rawEventsSHA256", "sealHash"}

def need(value, message):
    if not value:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode()

def descriptor_valid(value):
    need(type(value) is dict and set(value) == DESCRIPTOR_KEYS, "exact-event-descriptor-required")
    need(value["encoding"] == ENCODING and type(value["head"]) is int and value["head"] >= 0
         and type(value["eventCount"]) is int and value["eventCount"] == value["head"] + 1,
         "event-descriptor-sequence-differs")
    need(all(type(value[key]) is str and value[key] for key in ("id", "headEventID", "headType"))
         and all(type(value[key]) is str and re.fullmatch("[a-f0-9]{64}", value[key])
                 for key in ("headRawDataSHA256", "rawEventsSHA256", "sealHash")),
         "event-descriptor-fields-differ")

def read_boundary(raw, expected_host):
    need(type(raw) is bytes and len(raw) == BOUNDARY_BYTES and sha(raw) == BOUNDARY_SHA256,
         "actual-pinned-full-boundary-required")
    value = json.loads(raw)
    need(set(value) == {"allOriginalPrefixesPreserved", "credentialAPIInvoked", "databaseWritten",
                       "enabledScheduledTasks", "executionHost", "nativeInputSubmitted", "observedAtUTC",
                       "originalBindingSHA256", "originalSessionCount", "pendingNativeInputs", "schema", "sessions"}
         and value["schema"] == "sol-refresh-observed-full-boundary-r14"
         and value["executionHost"] == expected_host and value["originalBindingSHA256"] == BINDING_SHA256
         and type(value["originalSessionCount"]) is int and value["originalSessionCount"] == 13
         and value["allOriginalPrefixesPreserved"] is True
         and all(value[key] is False for key in ("credentialAPIInvoked", "databaseWritten", "nativeInputSubmitted"))
         and all(type(value[key]) is int and value[key] == 0
                 for key in ("enabledScheduledTasks", "pendingNativeInputs")),
         "full-boundary-readonly-provenance-differs")
    pairs = value["sessions"]
    need(type(pairs) is list and len(pairs) == 13, "full-thirteen-session-roster-required")
    identities = []
    for pair in pairs:
        need(type(pair) is dict and set(pair) == {"appendedEventCount", "current", "original", "originalPrefixPreserved"}
             and pair["originalPrefixPreserved"] is True, "original-prefix-evidence-required")
        old, current = pair["original"], pair["current"]
        descriptor_valid(old)
        descriptor_valid(current)
        need(old["id"] == current["id"] and current["head"] >= old["head"]
             and type(pair["appendedEventCount"]) is int
             and pair["appendedEventCount"] == current["eventCount"] - old["eventCount"],
             "full-boundary-prefix-accounting-differs")
        identity = old["id"]
        identities.append(identity)
        if identity == SID:
            need(old["head"] == 7574 and current["head"] == EXPECTED_HEAD
                 and current["headType"] == "session.next.step.ended.2", "actual-terminal-parent-required")
        elif identity in DISPATCH_HEADS:
            need(old == current and current["head"] == DISPATCH_HEADS[identity],
                 "historical-dispatch-descriptor-changed")
        else:
            need(identity.startswith("ses_lucy_review_") and current["headType"] == "session.next.step.ended.2",
                 "actual-ended-review-boundary-required")
    need(len(set(identities)) == 13 and SID in identities
         and set(DISPATCH_HEADS) <= set(identities)
         and sum(identity.startswith("ses_lucy_review_") for identity in identities) == 9,
         "exact-parent-dispatch-review-roster-required")
    return value

def describe(identity, rows):
    need(bool(rows), "current-native-session-missing")
    digest = hashlib.sha256()
    for row in rows:
        need(len(row) == 5 and type(row[1]) is int and type(row[3]) is str, "event-row-shape-differs")
        digest.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(",", ":")).encode() + b"\n")
    last = rows[-1]
    return {"encoding": ENCODING, "eventCount": len(rows), "head": last[1], "headEventID": last[0],
            "headRawDataSHA256": sha(last[3].encode()), "headType": last[2], "id": identity,
            "rawEventsSHA256": digest.hexdigest(), "sealHash": last[4]}

def observe(database, original_binding, raw, expected_host, binding_sha):
    value = read_boundary(raw, expected_host)
    need(binding_sha == BINDING_SHA256
         and original_binding["boundary"]["sessions"] == [pair["original"] for pair in value["sessions"]],
         "actual-original-thirteen-session-binding-required")
    result = copy.deepcopy(original_binding)
    with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        for pair in value["sessions"]:
            old, current = pair["original"], pair["current"]
            rows = db.execute("SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq",
                              (old["id"],)).fetchall()
            prefix = [row for row in rows if row[1] <= old["head"]]
            need(describe(old["id"], prefix) == old, "original-event-prefix-changed")
            need(describe(old["id"], rows) == current, "pinned-current-event-boundary-changed")
        need(db.execute("SELECT count(*) FROM session_input WHERE promoted_seq IS NULL").fetchone() == (0,)
             and db.execute("SELECT count(*) FROM scheduled_task WHERE enabled=1").fetchone() == (0,)
             and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,),
             "native-or-scheduled-work-pending")
    result["boundary"]["sessions"] = [copy.deepcopy(pair["current"]) for pair in value["sessions"]]
    return result

def projection(value):
    return {"schema": "sol-refresh-full-boundary-binding-r14-r2",
            "rawSHA256": BOUNDARY_SHA256, "bytes": BOUNDARY_BYTES,
            "originalBindingSHA256": BINDING_SHA256, "observedAtUTC": value["observedAtUTC"],
            "sessionCount": 13, "preservedPrefixCount": 13, "allOriginalPrefixesPreserved": True,
            "currentDescriptorsSHA256": sha(encoded([pair["current"] for pair in value["sessions"]]))}

def check_receipt(receipt, boundary_raw, expected_host):
    value = read_boundary(boundary_raw, expected_host)
    expected = projection(value)
    need(receipt.get("boundarySHA256") == BOUNDARY_SHA256 and receipt.get("observedBoundary") == expected,
         "receipt-full-boundary-binding-differs")
    heads = {pair["current"]["id"]: pair["current"]["head"] for pair in value["sessions"]}
    for phase in ("before", "after"):
        snapshot = receipt[phase]
        need(snapshot["database"].get("sessionHeads") == heads
             and snapshot["guard"]["contextHashes"]["bindingSHA256"] == BINDING_SHA256,
             "receipt-current-thirteen-session-snapshot-differs")
    return expected
