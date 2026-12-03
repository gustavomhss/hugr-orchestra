#!/usr/bin/env python3
"""New-host r13 restoration driver and bounded documentary host control."""
import argparse
import base64
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import time
import traceback
import types
import urllib.request

HERE = Path(__file__).resolve().parent

# Diagnostics contain only fixed phase labels, hashes, counts and qualified source
# locations. Exception arguments, subprocess output and native payloads are omitted.
DIAGNOSTIC_PHASES = {
    "source-package", "binding-readback", "source-and-host", "job-readback", "incoming-boundary",
    "source-facts", "source-inventory", "source-checkpoint-metadata", "source-archives",
    "source-paired-images", "restore-attempt", "filesystem-dispatch", "filesystem-source-and-host",
    "filesystem-case", "filesystem-supplement", "filesystem-legacy-binding", "filesystem-base-archive",
    "filesystem-compose-roster", "filesystem-preflight-targets", "filesystem-attempt",
    "filesystem-install-files", "filesystem-restore-git", "filesystem-install-index",
    "filesystem-config", "filesystem-state-readback", "filesystem-cohort-readback",
    "filesystem-receipt", "paired-images-install", "native-authoring-install", "native-baseline",
    "paired-images-readback", "native-binary", "paired-installation-receipt", "transport-documents",
    "custody-recipient-preflight", "custody-recipient-install", "custody-recipient", "restore-markers", "actions-outputs",
}
KNOWN_FAILURES = {
    "Preexisting target conflicts with preserved bytes": "preserved-target-conflict",
    "Unexpected conflicting restoration destination": "restoration-roster-conflict",
    "Source path alias": "source-path-alias",
    "Source member differs": "qualified-source-member-differs",
    "Actual qualified source manifest differs": "qualified-source-manifest-differs",
    "Cold source installation boundary is occupied": "cold-boundary-occupied",
    "Initial isolated case is not the original clean case": "initial-case-differs",
    "Actual Actions environment differs": "actions-environment-differs",
    "Actual new-host markers differ": "new-host-markers-differ",
    "Runtime differs": "runtime-differs",
    "Current captured index is missing": "captured-index-absent",
    "Current native index must be unique": "captured-index-ambiguous",
    "Whole incoming database image differs": "incoming-pair-differs",
    "Complete noncredential table baseline differs": "native-table-baseline-differs",
    "Complete Session event prefixes differ": "native-event-prefixes-differ",
    "Complete aggregate frontier differs": "native-aggregate-frontier-differs",
    "Preserved Git object absent": "preserved-git-object-absent",
    "Captured current index installation differs": "captured-index-readback-differs",
    "Historical private refs differ": "historical-git-refs-differ",
    "Original nine credential metadata identities differ": "credential-metadata-differs",
    "The original raw credential placeholder is required before first custody": "credential-placeholder-differs",
    "Original permission projection differs": "permission-projection-differs",
    "Preserved filesystem member changed": "preserved-member-readback-differs",
    "Original public custody recipient pin differs": "custody-recipient-pin-differs",
    "Uploaded public custody recipient differs": "custody-recipient-upload-differs",
    "Canonical public custody recipient is already present": "custody-recipient-destination-occupied",
}
_ACTIVE_TRACE = None
_DIAGNOSTIC_PHASE = "argument-parsing"


def sanitized_failure(error, phase):
    message = str(error) if isinstance(error, (ValueError, RuntimeError)) else ""
    kind = type(error).__name__
    if kind not in {"Refusal", "ValueError", "RuntimeError", "KeyError", "TypeError", "AssertionError",
                    "OSError", "FileNotFoundError", "FileExistsError", "PermissionError", "NotADirectoryError",
                    "IsADirectoryError", "CalledProcessError", "HTTPError", "URLError",
                    "OperationalError", "DatabaseError", "IntegrityError", "BadZipFile", "MemoryError"}:
        kind = "other-exception"
    frames = []
    allowed = {"driver_r13.py", "restore_helper_r13.py", "sol-native-rehost-v10-qualified.py",
               "sol-native-transport-recovery-r11.py"}
    for frame in traceback.extract_tb(error.__traceback__)[-12:]:
        name = Path(frame.filename).name
        if name in allowed:
            frames.append({"source": name, "function": frame.name if re.fullmatch(r"[A-Za-z0-9_<>]+", frame.name) else "unknown",
                           "line": frame.lineno})
    result = {"schema": "sol-r13-restoration-failure-diagnostic", "state": "stopped-reconcile-without-retry",
              "phase": phase, "exceptionClass": kind,
              "reasonCode": KNOWN_FAILURES.get(message, "see-qualified-source-frame"),
              "sourceFrames": frames, "nativeVerdictCreated": False, "nativeInputSubmitted": False,
              "automaticRetryPermitted": False, "privatePayloadIncluded": False, "diagnosticOnly": True}
    for attribute, key in (("errno", "osErrorNumber"), ("returncode", "subprocessReturnCode"),
                           ("code", "httpStatus"), ("sqlite_errorcode", "sqliteErrorCode")):
        value = getattr(error, attribute, None)
        if type(value) is int:
            result[key] = value
    filename = getattr(error, "filename", None)
    if isinstance(filename, (str, bytes)):
        raw = filename.encode() if isinstance(filename, str) else filename
        result["failedPathSHA256"] = hashlib.sha256(raw).hexdigest()
    return result


class RestoreTrace:
    """A new exclusive, fsynced diagnostic journal for one restoration attempt."""
    def __init__(self, directory, source_manifest_sha):
        self.directory = Path(directory)
        if (not self.directory.is_absolute() or self.directory.parent.resolve(strict=True) != self.directory.parent
                or not re.fullmatch(r"[a-f0-9]{64}", source_manifest_sha)):
            raise ValueError("Physical diagnostic namespace and source hash required")
        self.directory.mkdir(mode=0o700)
        self._sync_parent(self.directory)
        self.path = self.directory / "progress.jsonl"
        self.fd = os.open(self.path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        self._sync_parent(self.path)
        self.phase = "source-package"
        self.sequence = 0
        self.write({"schema": "sol-r13-restoration-progress", "status": "opened",
                    "sourceManifestSHA256": source_manifest_sha,
                    "runID": os.environ.get("GITHUB_RUN_ID", ""), "attempt": os.environ.get("GITHUB_RUN_ATTEMPT", ""),
                    "privatePayloadIncluded": False, "automaticRetryPermitted": False})

    @staticmethod
    def _sync_parent(path):
        fd = os.open(Path(path).parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)

    def write(self, value):
        self.sequence += 1
        raw = (json.dumps(dict(value, sequence=self.sequence, observedAtEpoch=time.time()),
                          ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n").encode()
        written = 0
        while written < len(raw):
            written += os.write(self.fd, raw[written:])
        os.fsync(self.fd)

    def __call__(self, phase, details=None):
        if phase == "target-conflict":
            allowed = {"targetPathSHA256", "expectedBytes", "expectedSHA256", "expectedMode",
                       "actualBytes", "actualSHA256", "actualMode"}
            if not isinstance(details, dict) or set(details) != allowed:
                raise ValueError("Diagnostic detail shape differs")
            for key, value in details.items():
                if key.endswith("SHA256"):
                    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{64}", value):
                        raise ValueError("Diagnostic detail hash differs")
                elif type(value) is not int or value < 0:
                    raise ValueError("Diagnostic detail count/mode differs")
            self.write({"status": "target-conflict", "phase": self.phase, "metadata": details})
            return
        if phase not in DIAGNOSTIC_PHASES or details is not None:
            raise ValueError("Unknown diagnostic phase")
        self.phase = phase
        self.write({"status": "entered", "phase": phase})

    def failure(self, error):
        value = sanitized_failure(error, self.phase)
        self.write({"status": "failed", "phase": self.phase, "failure": value})
        raw = (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()
        path = self.directory / "failure.json"
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "wb") as out:
            out.write(raw); out.flush(); os.fsync(out.fileno())
        self._sync_parent(path)
        return value

    def success(self):
        self.write({"status": "restoration-complete", "phase": self.phase,
                    "diagnosticOnly": True, "nativeVerdictCreated": False})

    def close(self):
        if self.fd is not None:
            os.close(self.fd)
            self.fd = None



def load_helper(manifest_sha):
    raw = (HERE / "source-manifest.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != manifest_sha:
        raise ValueError("Actual qualified source manifest differs")
    manifest = json.loads(raw)
    if manifest["schema"] != "sol-v11-transport-restore-source-r13":
        raise ValueError("Source schema differs")
    checked_sources = {}
    for row in manifest["files"]:
        path = HERE / row["file"]
        if path.resolve(strict=True) != path:
            raise ValueError("Source path alias")
        data = path.read_bytes()
        if len(data) != row["bytes"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError("Source member differs")
        checked_sources[row["file"]] = data
    path = HERE / "restore_helper_r13.py"
    raw = checked_sources["restore_helper_r13.py"]
    module = types.ModuleType("r13_checked_restore_helper")
    module.__file__ = str(path)
    exec(compile(raw, str(path), "exec"), module.__dict__)
    return module


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":"),
                      default=lambda x: {"binaryHex": bytes(x).hex()}).encode()


def table_digest(db, name):
    quoted = '"' + name.replace('"', '""') + '"'
    cursor = db.execute("SELECT * FROM " + quoted)
    columns = [row[0] for row in cursor.description]
    rows = sorted(hashlib.sha256(canonical(list(row))).digest() for row in cursor)
    return {"columns": columns, "count": len(rows),
            "sha256": hashlib.sha256(canonical(columns) + b"\n" + b"".join(rows)).hexdigest()}


def verify_native_baseline(H, database, inventory, facts):
    """All source tables and aggregates, read-only. No migration or provider construction."""
    H.need(not any(os.path.lexists(str(database) + suffix) for suffix in ("-wal", "-shm", "-journal")),
           "Source database has an unexpected sidecar")
    with contextlib.closing(sqlite3.connect(Path(database).as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        H.need(db.execute("PRAGMA quick_check").fetchall() == [("ok",)]
               and db.execute("PRAGMA journal_mode").fetchone() == ("delete",), "Restored SQLite format/integrity differs")
        names = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        actual_tables = {name: table_digest(db, name) for name in names if name != "credential"}
        H.need(actual_tables == inventory["nonCredentialTables"], "Complete noncredential table baseline differs")
        schema = list(db.execute("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name"))
        migrations = list(db.execute("SELECT id,time_completed FROM migration ORDER BY id"))
        H.need(H.sha(canonical(schema)) == inventory["schemaSHA256"]
               and H.sha(canonical(migrations)) == inventory["migrationJournalSHA256"],
               "Native schema or migration baseline differs")
        cursor = db.execute("SELECT * FROM credential ORDER BY id")
        columns = [row[0] for row in cursor.description]
        credentials = []
        for values in cursor:
            row = dict(zip(columns, values)); value = row.pop("value")
            H.need(value == "{}", "The original raw credential placeholder is required before first custody")
            credentials.append({**row, "valueClass": "placeholder", "valueSHA256": H.sha(value.encode())})
        H.need(credentials == inventory["credentials"] and len(credentials) == 9,
               "Original nine credential metadata identities differ")
        ids = [row[0] for row in db.execute("SELECT id FROM session ORDER BY id")]
        H.need(ids == inventory["allSessionIDs"], "Complete Session roster differs")
        prefixes = {}
        for sid in ids:
            rows = db.execute("SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq", (sid,)).fetchall()
            H.need(rows and [row[1] for row in rows] == list(range(rows[-1][1] + 1)), "Session event range differs")
            digest = hashlib.sha256()
            for row in rows:
                digest.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(",", ":")).encode() + b"\n")
            last = rows[-1]
            prefixes[sid] = {"id": sid, "head": last[1], "eventCount": len(rows), "headEventID": last[0],
                             "headEventType": last[2], "sealHash": last[4], "rawEventsSHA256": digest.hexdigest()}
        H.need(prefixes == inventory["sessionPrefixes"], "Complete Session event prefixes differ")
        counts = dict(db.execute("SELECT aggregate_id,count(*) FROM event GROUP BY aggregate_id"))
        heads = [{"aggregateID": sid, "head": head, "eventCount": counts.get(sid, 0)}
                 for sid, head in db.execute("SELECT aggregate_id,seq FROM event_sequence ORDER BY aggregate_id")]
        H.need(heads == inventory["allAggregateHeads"], "Complete aggregate frontier differs")
        pending = db.execute("SELECT count(*) FROM session_input WHERE promoted_seq IS NULL").fetchone()[0]
        enabled = db.execute("SELECT count(*) FROM scheduled_task WHERE enabled=1").fetchone()[0]
        running = db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()[0]
        H.need(pending == inventory["pendingInputs"] == facts["boundary"]["nativeInputsPending"]
               and enabled == inventory["enabledScheduledTasks"] == 0
               and running == inventory["runningScheduledTasks"] == 0, "Native pending/scheduling baseline differs")
        for expected in facts["boundary"]["sessions"]:
            actual = prefixes[expected["id"]]
            H.need(all(actual[key] == expected[key] for key in ("id", "head", "eventCount", "headEventID",
                                                                "sealHash", "rawEventsSHA256")),
                   "Relevant Session boundary differs")
            row = db.execute("SELECT type,data FROM event WHERE id=? AND aggregate_id=?",
                             (expected["headEventID"], expected["id"])).fetchone()
            H.need(row is not None and row[0] == expected["headType"]
                   and H.sha(row[1].encode()) == expected["headRawDataSHA256"], "Relevant head event differs")
        for pin in facts["nativeEvidence"]:
            row = db.execute("SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?",
                             (pin["sessionID"], pin["id"])).fetchone()
            H.need(row is not None and row[:2] == (pin["seq"], pin["type"])
                   and H.sha(row[2].encode()) == pin["rawDataSHA256"], "Retained native evidence differs")
        permission = db.execute("SELECT permission FROM session WHERE id=?", (H.SID,)).fetchone()
        H.need(permission is not None and json.loads(permission[0]) == facts["currentPolicy"]["rules"],
               "Original permission projection differs")
    return {"schema": "sol-r13-complete-native-baseline", "databaseOpenedReadOnly": True,
            "providerExecutionStarted": False, "nonCredentialTables": len(actual_tables),
            "sessions": len(ids), "aggregateHeads": len(heads), "credentials": len(credentials),
            "nativeInputsPending": pending, "enabledSchedules": enabled, "runningSchedules": running,
            "sourceDatabaseInventorySHA256": H.INVENTORY_SHA,
            "schemaSHA256": inventory["schemaSHA256"], "migrationJournalSHA256": inventory["migrationJournalSHA256"],
            "nativeReviewTerminal": False}


def copy_exact(H, source, target, oracle, mode=0o600):
    """Exclusive stream copy of a complete pinned source; no native/SQL write."""
    before = H.hash_file(source)
    H.need(all(before[k] == oracle[k] for k in ("bytes", "sha256")), "Paired source bytes differ")
    H.parent_directories(target, H.ROOT)
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "wb") as output, open(source, "rb") as original:
        os.fchmod(output.fileno(), mode)
        shutil.copyfileobj(original, output, length=1024 * 1024)
        output.flush(); os.fsync(output.fileno())
    parent_fd = os.open(Path(target).parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(parent_fd)
    finally:
        os.close(parent_fd)
    H.need(H.hash_file(source) == before, "Source pair changed during transport copy")
    actual = H.hash_file(target)
    H.need(all(actual[k] == oracle[k] for k in ("bytes", "sha256")) and actual["mode"] == mode,
           "Exclusive paired copy readback differs")
    return actual


def custody(H):
    value = H.parse(H.regular(H.ROOT / "checkpoint-ack.json", 16384)[0])
    age = time.time() - value.get("receivedAt", 0)
    H.need(value.get("operatorFilesDurable") is True and 0 <= age <= 900
           and re.fullmatch(r"[a-f0-9]{32}", value.get("checkpointID", ""))
           and re.fullmatch(r"[a-f0-9]{64}", value.get("ciphertextSHA256", ""))
           and type(value.get("ciphertextBytes")) is int and value["ciphertextBytes"] > 0,
           "Fresh exact durable owner custody is required")
    return {"checkpointID": value["checkpointID"], "receivedAt": value["receivedAt"], "ageSeconds": age}


def api(H, path):
    password = H.regular(H.ROOT / "server-password", 1000)[0].decode().strip()
    H.need(password, "Authenticated runtime unavailable")
    auth = base64.b64encode(("orchestra:" + password).encode()).decode()
    request = urllib.request.Request("http://127.0.0.1:1456/api" + path,
                                     headers={"Authorization": "Basic " + auth})
    with urllib.request.urlopen(request, timeout=10) as response:
        H.need(response.status == 200, "Read-only native inspection failed")
        value = json.load(response)
    return value.get("data", value) if isinstance(value, dict) else value


def record_baseline(H):
    artifact_id = os.environ.get("BASELINE_ARTIFACT_ID", "")
    artifact_sha = os.environ.get("BASELINE_ARTIFACT_DIGEST", "")
    H.need(re.fullmatch(r"[1-9][0-9]*", artifact_id) and H.HEX64.fullmatch(artifact_sha),
           "Actual accepted baseline artifact required")
    value = {"artifactID": artifact_id, "artifactDigest": artifact_sha, "qualificationReceipt": False}
    H.write_new(H.ROOT / "baseline-accepted.json", H.encoded(value), 0o400)
    return value


def transport_documents(H, b, binding_sha, binary, installed_raw, filesystem, baseline, helper_sha):
    """Construct the map-linked readback after the caller has observed its assertions."""
    shared = {key: b[key] for key in (
        "sourceHost", "historicalDeltaHost", "executionHost", "hostRoot", "caseDirectory", "runtime", "case",
        "parentSessionID", "projectID", "boundary", "currentPolicy", "nativeEvidence",
        "hostedReview", "custodyRecipient", "sourceDatabaseInventorySHA256", "sourceBoundaryFactsSHA256",
        "pairedCheckpoint", "materializedSupplement", "configuration", "currentCase", "sourcePins")}
    mapping = {**shared, "schema": "sol-transport-recovery-map-r13",
               "bindingSHA256": binding_sha, "helperSHA256": helper_sha, "nativeBinary": binary,
               "pairedInstallationSHA256": H.sha(installed_raw), "nativeInputsCreated": False,
               "nativeVerdictCreated": False, "nativeReviewTerminal": False, "qualificationComplete": False}
    map_raw = H.encoded(mapping)
    restored = {**shared, "schema": "sol-current-state-restoration-r13", "observedAt": H.now(),
                "bindingSHA256": binding_sha, "transportMapSHA256": H.sha(map_raw),
                "helperSHA256": helper_sha, "nativeBinary": binary,
                "pairedInstallationSHA256": H.sha(installed_raw),
                "filesystemInstallation": filesystem, "wholeNativeBaseline": baseline,
                "nativeInputsPending": b["boundary"]["nativeInputsPending"],
                "nativeInputsCreated": False, "nativeVerdictCreated": False, "nativeReviewTerminal": False,
                "runtimeStarted": False, "runtimeProcessPresent": False, "providerExecutionStarted": False,
                "qualificationComplete": False,
                "restoredCredentials": {"count": 9, "nonPlaceholderValues": 0,
                                        "activeCredentialID": "cred_2342217a90011cSCOUs58E33uJ"},
                "preservation": {"sourcePairBytesPreserved": True, "completeNativeTablesPreserved": True,
                                 "completeNativeEventPrefixesPreserved": True,
                                 "explicitHistoricalFilesPreserved": True, "caseIndexPreserved": True,
                                 "historicalHostedReviewPreserved": True},
                "automaticRetryPermitted": False}
    restored_raw = H.encoded(restored)
    return mapping, map_raw, restored, restored_raw



def read_custody_recipient(H, b):
    """Read the existing owner's exact public recipient before installation writes."""
    H.need(b.get("custodyRecipient") == H.custody_recipient_expected(), "Original public custody recipient pin differs")
    raw, actual = H.regular(H.TRANSPORT / "recipient.agepub", 1000)
    expected = b["custodyRecipient"]
    H.need(all(actual[key] == expected[key] for key in ("bytes", "sha256", "mode"))
           and re.fullmatch(rb"age1[a-z0-9]{58}\n", raw) is not None,
           "Uploaded public custody recipient differs")
    H.need(not os.path.lexists(H.ROOT / "operator/recipient.agepub"),
           "Canonical public custody recipient is already present")
    return raw


def restore(H, b, binding_sha, incoming, native_binary, diagnostic=None):
    mark = diagnostic if diagnostic is not None else lambda phase, details=None: None
    mark("source-and-host")
    H.validate_binding(b); H.host_readback(b); H.cold()
    mark("custody-recipient-preflight")
    recipient_raw = read_custody_recipient(H, b)
    mark("job-readback")
    token = os.environ.get("GH_TOKEN", "")
    H.need(token, "Actual Actions job inspection credential is required")
    request = urllib.request.Request(
        "https://api.github.com/repos/gustavomhss/hugr-orchestra/actions/jobs/" + str(b["executionHost"]["jobID"]),
        headers={"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        H.need(response.status == 200, "Actual job readback failed")
        job = json.load(response)
    H.need(job.get("run_id") == b["executionHost"]["runID"] and job.get("status") == "in_progress",
           "Supplied job is not active on the observed new run")
    mark("incoming-boundary")
    H.need(not os.path.lexists(H.ROOT / "operator/actions-job-id"),
           "Canonical job marker must be absent; preserve historical source marker")
    H.need(incoming == H.TRANSPORT / "incoming", "Private upload namespace differs")
    mark("source-facts")
    facts_raw = H.read_exact(H.TRANSPORT / "native-boundary-facts.json", {"bytes": 16340, "sha256": H.FACTS_SHA})
    facts = H.validate_facts(facts_raw, b)
    mark("source-inventory")
    inventory_raw = H.read_exact(H.TRANSPORT / "database-inventory.json", {"bytes": 412927, "sha256": H.INVENTORY_SHA})
    inventory = H.parse(inventory_raw)
    mark("source-checkpoint-metadata")
    receipt_raw = H.read_exact(H.TRANSPORT / "source-checkpoint-receipt.json",
                               {"bytes": 356, "sha256": H.CHECKPOINT_RECEIPT_SHA})
    source_restore_raw = H.read_exact(H.TRANSPORT / "source-checkpoint-restoration.json",
                                      {"bytes": 437, "sha256": H.CHECKPOINT_RESTORE_SHA})
    source_restored = H.parse(source_restore_raw)
    H.need(source_restored["restored"] is True and source_restored["providerExecutionStarted"] is False,
           "d327 source restoration was not observed")
    # Authenticate every incoming archive and both entire SQLite images before the first installation write.
    mark("source-archives")
    H.read_exact(incoming / "base.zip", b["legacy"]["archive"], H.MAX_ARCHIVE)
    H.read_exact(incoming / "supplement.zip", b["materializedSupplement"]["archive"], H.MAX_SUPPLEMENT)
    mark("source-paired-images")
    for name, oracle in H.PAIR.items():
        actual = H.hash_file(incoming / name)
        H.need(all(actual[k] == oracle[k] for k in ("bytes", "sha256")), "Whole incoming database image differs")
    mark("restore-attempt")
    H.need(not os.path.lexists(H.TRANSPORT / "restore-attempt.json"), "Preserve previous restore attempt")
    H.write_new(H.TRANSPORT / "restore-attempt.json", H.encoded({
        "schema": "sol-r13-paired-restore-attempt", "createdAt": H.now(), "executionHost": b["executionHost"],
        "sourceHost": H.SOURCE_HOST, "bindingSHA256": binding_sha, "automaticRetryPermitted": False,
        "nativeInputsCreated": False, "nativeVerdictCreated": False}))
    mark("custody-recipient-install")
    H.write_new(H.ROOT / "operator/recipient.agepub", recipient_raw, b["custodyRecipient"]["mode"])
    mark("filesystem-dispatch")
    filesystem = H.install(b, incoming / "base.zip", incoming / "supplement.zip", diagnostic=diagnostic)
    mark("paired-images-install")
    pair = {}
    for name, oracle in H.PAIR.items():
        pair[name] = copy_exact(H, incoming / name, H.ROOT / name, oracle)
    mark("native-authoring-install")
    native_authoring = H.ROOT / "data/orchestra/relay" / H.PROJECT / "authoring.sqlite3"
    native_authoring_desc = copy_exact(H, H.ROOT / "authoring.sqlite3", native_authoring, H.PAIR["authoring.sqlite3"])
    mark("native-baseline")
    baseline = verify_native_baseline(H, H.ROOT / "orchestra.sqlite", inventory, facts)
    mark("paired-images-readback")
    H.need(all(H.hash_file(H.ROOT / name)[k] == oracle[k] for name, oracle in H.PAIR.items()
               for k in ("bytes", "sha256")), "Readonly verification changed a source database")
    mark("native-binary")
    binary_path = Path(native_binary).resolve(strict=True)
    binary = H.hash_file(binary_path, 512 * 1024 * 1024)
    H.need(os.access(binary_path, os.X_OK), "Observed Bun executable is not executable")
    mark("paired-installation-receipt")
    installed = {"schema": "sol-r13-paired-source-installation", "observedAt": H.now(),
                 "sourceHost": H.SOURCE_HOST, "executionHost": b["executionHost"], "bindingSHA256": binding_sha,
                 "pairedFiles": pair, "nativeAuthoringDatabase": native_authoring_desc,
                 "sourceCheckpointReceiptSHA256": H.sha(receipt_raw),
                 "sourceDecryptionReadbackSHA256": H.sha(source_restore_raw),
                 "wholeNativeBaseline": baseline, "nativeInputsCreated": False,
                 "nativeVerdictCreated": False, "runtimeStarted": False}
    installed_raw = H.encoded(installed)
    H.write_new(H.TRANSPORT / "paired-source-installation.json", installed_raw)
    H.need(not os.path.lexists(H.ROOT / "orchestra.pid") and not os.path.lexists(H.ROOT / "runtime-ready"),
           "Runtime started before restoration was recorded")
    mark("transport-documents")
    helper_raw = H.regular(H.TRANSPORT / "restore_helper_r13.py")[0]
    H.need(H.sha(helper_raw) == b["sourcePins"]["helperSHA256"], "Actual installed helper source differs")
    mapping, map_raw, restored, restored_raw = transport_documents(
        H, b, binding_sha, binary, installed_raw, filesystem, baseline, H.sha(helper_raw))
    H.write_new(H.TRANSPORT / "map.json", map_raw)
    H.write_new(H.TRANSPORT / "restoration-readback.json", restored_raw)
    mark("custody-recipient")
    H.verify_custody_recipient(b)
    recipient = H.regular(H.ROOT / "operator/recipient.agepub", 1000)[0].decode().rstrip("\n")
    H.need(re.fullmatch(r"age1[a-z0-9]{58}", recipient), "Existing owner public custody recipient required")
    marker = {"schema": "sol-r13-restore-verified", "bindingSHA256": binding_sha,
              "transportMapSHA256": H.sha(map_raw), "restorationReadbackSHA256": H.sha(restored_raw),
              "nativeProviderStarted": False, "nativeReviewTerminal": False}
    mark("restore-markers")
    H.write_new(H.ROOT / "operator/actions-job-id",
                (str(b["executionHost"]["jobID"]) + "\n").encode(), 0o600)
    H.write_new(H.ROOT / "restore-verified", H.encoded(marker))
    mark("actions-outputs")
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a") as stream:
            stream.write("recipient=" + recipient + "\n")
            for name, value in (("binding-sha256", binding_sha), ("transport-map-sha256", H.sha(map_raw)),
                                ("restoration-readback-sha256", H.sha(restored_raw))):
                stream.write(name + "=" + value + "\n")
    return marker


def stop(H, b):
    """An explicit technical stop, only after a real current terminal and idle API."""
    path = H.TRANSPORT / "stop.json"
    request = H.parse(H.regular(path, 16384)[0])
    H.need(set(request) == {"state", "expectedHead", "eventID", "eventType", "rawDataSHA256", "reason"}
           and request["state"] == "interrupted" and type(request["expectedHead"]) is int
           and request["expectedHead"] > next(v["head"] for v in b["boundary"]["sessions"] if v["id"] == H.SID)
           and request["eventType"] in ("session.next.step.ended.2", "session.next.step.failed.2")
           and H.HEX64.fullmatch(request["rawDataSHA256"]) and isinstance(request["reason"], str)
           and 0 < len(request["reason"]) <= 2000, "Explicit actual terminal stop evidence required")
    custody(H)
    H.need(api(H, "/session/active") == {}, "Active native work prevents technical stop")
    with contextlib.closing(sqlite3.connect((H.ROOT / "orchestra.sqlite").as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("PRAGMA query_only=ON")
        H.need(db.execute("SELECT count(*) FROM session_input WHERE promoted_seq IS NULL").fetchone() == (0,),
               "Pending native input prevents technical stop")
        row = db.execute("SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 1",
                         (H.SID,)).fetchone()
        H.need(row and row[:3] == (request["eventID"], request["expectedHead"], request["eventType"])
               and H.sha(row[3].encode()) == request["rawDataSHA256"], "Current terminal readback differs")
    custody(H); H.need(api(H, "/session/active") == {}, "Native work resumed before technical stop")
    H.write_new(H.TRANSPORT / "stop-validated.json", H.encoded({
        **request, "observedAt": H.now(), "executionHost": b["executionHost"],
        "nativeVerdictCreated": False, "missionCompletionClaimed": False}))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
            stream.write("state=interrupted\n")
    return {"state": "interrupted", "nativeVerdictCreated": False, "missionCompletionClaimed": False}


def main():
    global _ACTIVE_TRACE, _DIAGNOSTIC_PHASE
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-manifest-sha256", required=True)
    parser.add_argument("--binding-sha256")
    sub = parser.add_subparsers(dest="phase", required=True)
    restore_args = sub.add_parser("restore")
    restore_args.add_argument("--incoming", type=Path, required=True)
    restore_args.add_argument("--native-binary", required=True)
    sub.add_parser("custody")
    sub.add_parser("record-baseline")
    sub.add_parser("stop")
    args = parser.parse_args()
    os.umask(0o077)
    _DIAGNOSTIC_PHASE = args.phase
    if args.phase == "restore":
        _DIAGNOSTIC_PHASE = "diagnostic-initialization"
        _ACTIVE_TRACE = RestoreTrace(Path("/home/runner/work/_temp/sol-native-recovery/operator/transport-r13/failure-evidence-r2"),
                                     args.source_manifest_sha256)
        _ACTIVE_TRACE("source-package")
    H = load_helper(args.source_manifest_sha256)
    if args.phase == "custody":
        result = custody(H)
    elif args.phase == "record-baseline":
        result = record_baseline(H)
    else:
        H.need(args.binding_sha256 and H.HEX64.fullmatch(args.binding_sha256), "Explicit binding hash required")
        if _ACTIVE_TRACE is not None:
            _ACTIVE_TRACE("binding-readback")
        binding = H.parse(H.read_exact(H.TRANSPORT / "binding.json", {"sha256": args.binding_sha256}))
        result = restore(H, binding, args.binding_sha256, args.incoming, args.native_binary, _ACTIVE_TRACE) if args.phase == "restore" else stop(H, binding)
        if _ACTIVE_TRACE is not None:
            _ACTIVE_TRACE.success()
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        diagnostic = sanitized_failure(error, _ACTIVE_TRACE.phase if _ACTIVE_TRACE else _DIAGNOSTIC_PHASE)
        if _ACTIVE_TRACE is not None:
            try:
                diagnostic = _ACTIVE_TRACE.failure(error)
            except Exception:
                diagnostic["diagnosticPersistenceFailed"] = True
        print(json.dumps(diagnostic, ensure_ascii=False), file=sys.stderr)
        raise SystemExit(2)
    finally:
        if _ACTIVE_TRACE is not None:
            _ACTIVE_TRACE.close()
