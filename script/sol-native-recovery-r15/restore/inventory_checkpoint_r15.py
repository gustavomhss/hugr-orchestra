#!/usr/bin/env python3
"""Data-only inventory of an exact d327-restored pair; no provider, migration or native input."""
import argparse
import ast
import contextlib
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import types

DRIVER_SHA256 = "0573956493444e4cc1a8fe1cce396d3043b2912be9d10ab64a02f5f6086bbdd4"
SOURCE_HOST = {"runID": 46952562052, "jobID": 143717983196, "attempt": 1,
    "workflowSource": "fbc3bee464dea4ff0d4fe027de49174882a92262", "branch": "sol-v10-transport"}
SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
VALIDATION_PREPARATION_SHA256 = "559d54e39bbc1896068600403be8dda06d82e9b9a64470cf4db562771de6005c"
VALIDATION_ID = "evt_maestro_validation_73af7daa0ab540b6aca9bd1fa405dd28484610878701a1c9b68211b04c3d324b"

def need(value, message):
    if not value:
        raise ValueError(message)

def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def descriptor(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "Physical absolute source required")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid(),
             "Owner regular source required")
        digest = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
        after = os.fstat(stream.fileno())
    keys = ("st_dev", "st_ino", "st_size", "st_mode", "st_mtime_ns", "st_ctime_ns")
    need(all(getattr(before, k) == getattr(after, k) for k in keys), "Source changed while hashing")
    return {"path": str(path), "bytes": before.st_size, "sha256": digest.hexdigest(),
            "mode": stat.S_IMODE(before.st_mode), "device": before.st_dev, "inode": before.st_ino,
            "mtimeNS": before.st_mtime_ns, "ctimeNS": before.st_ctime_ns}

def algorithms(driver):
    raw = Path(driver).read_bytes()
    need(sha(raw) == DRIVER_SHA256, "Exact qualified R2 digest source required")
    text = raw.decode(); lines = text.splitlines(keepends=True)
    nodes = {node.name: node for node in ast.parse(text).body
             if isinstance(node, ast.FunctionDef) and node.name in ("canonical", "table_digest")}
    need(set(nodes) == {"canonical", "table_digest"}, "Exact digest definitions required")
    source = "".join("".join(lines[nodes[name].lineno - 1:nodes[name].end_lineno]) + "\n"
                     for name in ("canonical", "table_digest"))
    namespace = {"hashlib": hashlib, "json": json}
    exec(compile(source, "<qualified-r2-readonly-digest-functions>", "exec"), namespace)
    return types.SimpleNamespace(**namespace)

def connect(path):
    need(not any(os.path.lexists(str(path) + suffix) for suffix in ("-wal", "-shm", "-journal")),
         "Restored standalone image must not have a sidecar")
    db = sqlite3.connect(Path(path).as_uri() + "?mode=ro&immutable=1", uri=True)
    db.execute("PRAGMA query_only=ON")
    need(db.execute("PRAGMA quick_check").fetchall() == [("ok",)]
         and db.execute("PRAGMA journal_mode").fetchone() == ("delete",), "SQLite restored image differs")
    return db

def inventory(database, authoring, driver, historical_binding, validation):
    alg = algorithms(driver)
    before = {"database": descriptor(database), "authoringDatabase": descriptor(authoring)}
    with contextlib.closing(connect(database)) as db:
        names = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        tables = {name: alg.table_digest(db, name) for name in names if name != "credential"}
        schema = list(db.execute("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name"))
        migrations = list(db.execute("SELECT id,time_completed FROM migration ORDER BY id"))
        cursor = db.execute("SELECT * FROM credential ORDER BY id")
        columns = [row[0] for row in cursor.description]; credentials = []
        for values in cursor:
            row = dict(zip(columns, values)); value = row.pop("value")
            need(value == "{}", "d327 placeholder required; inventory refuses a live secret value")
            credentials.append(dict(row, valueClass="placeholder", valueSHA256=sha(b"{}")))
        need(len(credentials) == 9, "Exact nine credential identities required")
        ids = [row[0] for row in db.execute("SELECT id FROM session ORDER BY id")]
        prefixes = {}
        for sid in ids:
            rows = db.execute("SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq", (sid,)).fetchall()
            need(rows and [r[1] for r in rows] == list(range(rows[-1][1] + 1)), "Incomplete Session prefix")
            digest = hashlib.sha256()
            for row in rows:
                digest.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(",", ":")).encode() + b"\n")
            last = rows[-1]
            prefixes[sid] = {"id": sid, "head": last[1], "eventCount": len(rows), "headEventID": last[0],
                "headEventType": last[2], "sealHash": last[4], "rawEventsSHA256": digest.hexdigest()}
        counts = dict(db.execute("SELECT aggregate_id,count(*) FROM event GROUP BY aggregate_id"))
        heads = [{"aggregateID": sid, "head": head, "eventCount": counts.get(sid, 0)}
                 for sid, head in db.execute("SELECT aggregate_id,seq FROM event_sequence ORDER BY aggregate_id")]
        pending = db.execute("SELECT count(*) FROM session_input WHERE promoted_seq IS NULL").fetchone()[0]
        enabled = db.execute("SELECT count(*) FROM scheduled_task WHERE enabled=1").fetchone()[0]
        running = db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()[0]
        policy_raw = db.execute("SELECT permission FROM session WHERE id=?", (SID,)).fetchone()[0]
        policy = json.loads(policy_raw)
        need(policy == historical_binding["currentPolicy"]["rules"], "Original permission policy differs")
        relevant = []
        for old in historical_binding["boundary"]["sessions"]:
            value = dict(prefixes[old["id"]])
            kind, data = db.execute("SELECT type,data FROM event WHERE id=? AND aggregate_id=?",
                                   (value["headEventID"], value["id"])).fetchone()
            value.update(headType=kind, headRawDataSHA256=sha(data.encode()))
            relevant.append(value)
        wanted = list(historical_binding["nativeEvidence"])
        for identity in (validation["state"]["planRevisionID"], validation["state"]["contextRecordID"], VALIDATION_ID):
            aggregate, seq, kind, data = db.execute("SELECT aggregate_id,seq,type,data FROM event WHERE id=?", (identity,)).fetchone()
            if not any(row["id"] == identity for row in wanted):
                wanted.append({"sessionID": aggregate, "id": identity, "seq": seq, "type": kind,
                               "rawDataSHA256": sha(data.encode())})
        for row in wanted:
            actual = db.execute("SELECT seq,type,data FROM event WHERE id=? AND aggregate_id=?",
                                (row["id"], row["sessionID"])).fetchone()
            need(actual and actual[:2] == (row["seq"], row["type"]) and sha(actual[2].encode()) == row["rawDataSHA256"],
                 "Retained historical or R14 native record differs")
        vseq, vraw = db.execute("SELECT seq,data FROM event WHERE id=? AND aggregate_id=?", (VALIDATION_ID, SID)).fetchone()
        valid = json.loads(vraw)
        need("id" not in valid and valid["outcome"] == "VALID"
             and valid["workCard"] == validation["input"]["workCard"]
             and valid["checks"] == validation["input"]["checks"], "Actual external-envelope VALID differs")
        tail = [{"id": identity, "seq": seq, "type": kind, "data": json.loads(data)}
                for identity, seq, kind, data in db.execute(
                    "SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>? ORDER BY seq", (SID, vseq))]
        calls = [e for e in tail if e["type"] == "session.next.tool.called.1"
                 and e["data"].get("tool") == "maestro_request_review"]
        receipts = [e for e in tail if e["type"].startswith("maestro.review.received.")]
        parent = prefixes[SID]
        terminal = json.loads(db.execute("SELECT data FROM event WHERE id=?", (parent["headEventID"],)).fetchone()[0])
    with contextlib.closing(connect(authoring)) as db:
        authoring_tables = {name: alg.table_digest(db, name) for (name,) in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")}
    after = {"database": descriptor(database), "authoringDatabase": descriptor(authoring)}
    need(before == after, "Readonly inventory changed the restored pair")
    result = {"kind": "sol-r15-read-only-final-checkpoint-inventory",
        "checkpointSourceHost": SOURCE_HOST, "nativeProofHost": SOURCE_HOST, "executionHost": None,
        **before, "journalMode": "delete", "schemaSHA256": sha(alg.canonical(schema)),
        "migrationJournalSHA256": sha(alg.canonical(migrations)), "nonCredentialTables": tables,
        "credentials": credentials, "credentialColumns": columns, "allSessionIDs": ids,
        "sessionPrefixes": prefixes, "allAggregateHeads": heads, "authoringTables": authoring_tables,
        "relevantSessionPrefixes": {row["id"]: prefixes[row["id"]] for row in relevant},
        "pendingInputs": pending, "enabledScheduledTasks": enabled, "runningScheduledTasks": running,
        "databaseOpenedReadOnly": True, "providerExecutionStarted": False,
        "digestAlgorithmSourceSHA256": DRIVER_SHA256}
    facts = {"schema": "sol-native-boundary-facts-r15", "checkpointSourceHost": SOURCE_HOST,
        "nativeProofHost": SOURCE_HOST, "executionHost": None, "parentSessionID": SID, "projectID": PROJECT,
        "sourceDatabaseInventorySHA256": sha(encoded(result)),
        "boundary": {"sessions": relevant, "nativeInputsPending": pending},
        "currentPolicy": historical_binding["currentPolicy"], "nativeEvidence": wanted,
        "parentBoundary": dict(parent, finish=terminal.get("finish")),
        "validationRecordID": VALIDATION_ID, "validationSequence": vseq,
        "validationPreparationSHA256": VALIDATION_PREPARATION_SHA256,
        "validationAdmissionSourceManifestSHA256": validation["sourceManifestSHA256"],
        "workCardSHA256": sha(valid["workCard"].encode()),
        "reviewCallsAfterValidation": calls, "reviewReceiptsAfterValidation": receipts,
        "databaseOpenedReadOnly": True, "providerExecutionStarted": False,
        "nativeInputSubmitted": False}
    return result, facts

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for name in ("database", "authoring-database", "qualified-driver", "historical-binding", "validation-preparation", "out"):
        cli.add_argument("--" + name, type=Path, required=True)
    cli.add_argument("--historical-binding-sha256", required=True)
    args = cli.parse_args(); os.umask(0o077)
    binding_raw = args.historical_binding.read_bytes(); prepared_raw = args.validation_preparation.read_bytes()
    need(sha(binding_raw) == args.historical_binding_sha256, "Explicit original transport binding differs")
    need(sha(prepared_raw) == VALIDATION_PREPARATION_SHA256, "Exact R5 validation preparation required")
    result, facts = inventory(args.database, args.authoring_database, args.qualified_driver,
                              json.loads(binding_raw), json.loads(prepared_raw))
    need(args.out.is_absolute() and args.out.parent.resolve(strict=True) == args.out.parent
         and not os.path.lexists(args.out), "New exclusive private inventory directory required")
    args.out.mkdir(mode=0o700)
    descriptors = {}
    for name, value in (("inventory.json", result), ("boundary-facts.json", facts)):
        raw = encoded(value); fd = os.open(args.out / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
        with os.fdopen(fd, "wb") as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        descriptors[name] = {"bytes": len(raw), "sha256": sha(raw)}
    fd = os.open(args.out, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)
    print(json.dumps({"schema": "sol-r15-private-inventory-output", "files": descriptors,
        "parentHead": result["sessionPrefixes"][SID]["head"], "pendingInputs": result["pendingInputs"],
        "reviewCallsAfterValidation": len(facts["reviewCallsAfterValidation"]),
        "reviewReceiptsAfterValidation": len(facts["reviewReceiptsAfterValidation"]),
        "nativeInputSubmitted": False, "providerExecutionStarted": False}))

if __name__ == "__main__":
    main()
