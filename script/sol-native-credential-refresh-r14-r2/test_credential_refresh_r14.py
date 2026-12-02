"""Synthetic data/storage qualification only; never invokes a live credential or provider."""
import copy
from contextlib import contextmanager
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest import mock

import credential_refresh_r14 as refresh
import refresh_receipt_r14 as validator

SOURCE = Path(__file__).resolve().parent
MANIFEST_SHA = refresh.sha((SOURCE / "source-manifest.json").read_bytes())
FILES, BASE, VALIDATOR, FULL_BOUNDARY = refresh.bootstrap(SOURCE, MANIFEST_SHA)

def boundary_fixture(host=None):
    """Synthetic thirteen-session history. No actual private boundary bytes are embedded."""
    host = copy.deepcopy(host) if host is not None else {
        "runID": 101, "jobID": 202, "attempt": 1, "workflowSource": "a" * 40, "branch": "sol-v10-transport"}
    heads = [(refresh.SID, 7574, 7596), *[(sid, head, head) for sid, head in FULL_BOUNDARY.DISPATCH_HEADS.items()]]
    heads += [("ses_lucy_review_" + format(index + 1, "064x"), 2, 5 + index) for index in range(9)]
    pairs = []; all_rows = {}
    for identity, old_head, current_head in heads:
        rows = []
        for seq in range(current_head + 1):
            kind = "session.next.step.ended.2" if seq == current_head else "synthetic.event"
            data = '{"finish":"stop"}' if seq == current_head else '{"synthetic":true}'
            event_id = "evt_synthetic_" + refresh.sha((identity + ":" + str(seq)).encode())
            seal = refresh.sha(("synthetic-seal:" + identity + ":" + str(seq)).encode())
            rows.append((event_id, seq, kind, data, seal))
        old = FULL_BOUNDARY.describe(identity, rows[:old_head + 1])
        current = FULL_BOUNDARY.describe(identity, rows)
        pairs.append({"original": old, "current": current, "originalPrefixPreserved": True,
                      "appendedEventCount": current["eventCount"] - old["eventCount"]})
        all_rows[identity] = rows
    value = {"schema": "sol-refresh-observed-full-boundary-r14", "executionHost": host,
             "originalBindingSHA256": FULL_BOUNDARY.BINDING_SHA256, "originalSessionCount": 13,
             "allOriginalPrefixesPreserved": True, "credentialAPIInvoked": False, "databaseWritten": False,
             "nativeInputSubmitted": False, "enabledScheduledTasks": 0, "pendingNativeInputs": 0,
             "observedAtUTC": "2023-11-14T22:12:30+00:00", "sessions": pairs}
    binding = {"boundary": {"sessions": [copy.deepcopy(pair["original"]) for pair in pairs]}}
    return FULL_BOUNDARY.encoded(value), binding, host, all_rows

@contextmanager
def synthetic_boundary_pin(raw):
    """Only fixture bytes get a temporary pin; production constants remain unchanged."""
    with mock.patch.object(FULL_BOUNDARY, "BOUNDARY_SHA256", refresh.sha(raw)), \
         mock.patch.object(FULL_BOUNDARY, "BOUNDARY_BYTES", len(raw)):
        yield

def credential_rows():
    rows = [{"id": BASE.CID, "integration_id": "xai", "label": BASE.LABEL,
             "connector_id": None, "method_id": None, "active": None, "time_updated": 100,
             "valueClass": "sealed", "valueSHA256": "1" * 64}]
    for index in range(8):
        rows.append({"id": "cred_synthetic_" + str(index), "integration_id": None, "label": "Synthetic placeholder",
                     "connector_id": None, "method_id": None, "active": None, "time_updated": 100,
                     "valueClass": "sealed", "valueSHA256": str(index + 2) * 64})
    return sorted(rows, key=lambda row: row["id"])

def receipt_fixture(host=None):
    now = 1700000000.0
    boundary_raw, _, host, _ = boundary_fixture(host)
    boundary = json.loads(boundary_raw)
    rows = credential_rows()
    cold = {"schema": validator.COLD_SCHEMA, "state": "cold-rehydrated-existing-id",
            "sourcePins": {"sourceManifestSHA256": refresh.COLD_MANIFEST}, "executionHost": host,
            "credentialID": BASE.CID, "nativeUpdateCount": 1, "candidateExpiresAtEpoch": now + 600,
            "after": {"database": {"credentials": copy.deepcopy(rows)}}}
    process = {"pid": 12345, "startTimeTicks": "123", "executableSHA256": "b" * 64,
               "selectedEnvironmentSHA256": "c" * 64, "cipherFile": {"sha256": "d" * 64}}
    custody = {"operatorFilesDurable": True, "receivedAt": now - 30, "checkpointID": "e" * 32,
               "ciphertextSHA256": "f" * 64, "ciphertextBytes": 1234}
    guard = {"schema": "sol-v11-handoff-r13-phase-readback", "executionHost": host, "parentHead": 7596,
             "sourceStateSHA256": validator.STATE_SHA256, "postTask": False, "idleRequired": True,
             "terminalRequired": True, "nativeAuthorityCreated": False, "coldGateSHA256": "a" * 64,
             "runtime": {"process": copy.deepcopy(process), "custody": custody},
             "contextHashes": {"bindingSHA256": FULL_BOUNDARY.BINDING_SHA256}}
    db = {"journalMode": "wal", "schemaSHA256": "b" * 64, "migrationJournalSHA256": "c" * 64,
          "nonCredentialTables": {"event": {"columns": ["id"], "count": 1, "sha256": "d" * 64}},
          "credentials": rows, "pendingInputs": 0,
          "sessionHeads": {pair["current"]["id"]: pair["current"]["head"] for pair in boundary["sessions"]},
          "databaseIdentity": {"path": "/synthetic/orchestra.sqlite", "device": 1, "inode": 2,
                               "mode": "0600", "uid": 1001, "gid": 1001, "nlink": 1}}
    before = {"guard": guard, "process": process, "database": db}
    after = copy.deepcopy(before)
    target = next(row for row in after["database"]["credentials"] if row["id"] == BASE.CID)
    target.update(time_updated=int((now - 1) * 1000), valueSHA256="f" * 64)
    def api(mode, count):
        return {"schema": validator.API_SCHEMA, "mode": mode, "credentialID": BASE.CID,
                "providerID": "xai", "label": BASE.LABEL, "metadataSHA256": BASE.META_SHA,
                "rawCredentialCount": 9, "otherEncryptedPlaceholderCount": 8, "nativeUpdateCount": count,
                "targetBeforeDecodedKey": True, "targetAfterDecodedKey": True,
                "otherCredentialCiphertextsUnchanged": True, "identityPreserved": True,
                "storedKeyMatchesCandidate": True}
    receipt = {"schema": validator.SCHEMA, "state": "refreshed-existing-id",
               "sourceManifestSHA256": MANIFEST_SHA, "executionHost": host,
               "oldColdReceiptSHA256": validator.sha(validator.encoded(cold)),
               "originalColdGateSHA256": "a" * 64, "sourcePins": dict(validator.SOURCE_PINS),
               "credentialID": BASE.CID, "providerID": "xai", "label": BASE.LABEL,
               "metadataSHA256": BASE.META_SHA, "expectedParentHead": 7596,
               "before": before, "after": after,
               "providerProbe": {"url": "https://api.x.ai/v1/models", "httpStatus": 200,
                                 "model": "grok-4.7", "modelPresent": True},
               "nativeUpdateReadback": api("apply", 1), "freshProcessReadback": api("verify", 0),
               "candidateExpiresAtEpoch": now + 7200, "previousCandidateExpiresAtEpoch": now + 600,
               "minimumRemainingValiditySeconds": 3600, "changedCredentialColumns": ["value", "time_updated"],
               "nativeUpdateCount": 1, "otherCredentialRowsUnchanged": True, "unrelatedDatabaseTablesUnchanged": True,
               "nativeHistoryUnchanged": True, "nativeInputSubmitted": False, "providerTurnSubmitted": False,
               "runtimeRestarted": False, "coldReceiptRewritten": False,
               "completedAt": "2023-11-14T22:13:19+00:00"}
    receipt["boundarySHA256"] = refresh.sha(boundary_raw)
    receipt["observedBoundary"] = dict(FULL_BOUNDARY.projection(boundary),
                                        rawSHA256=refresh.sha(boundary_raw), bytes=len(boundary_raw))
    return receipt, cold, host, now

class SourceAndSnapshotTests(unittest.TestCase):
    def test_exact_native_derivation_keeps_one_update_and_new_marker_only(self):
        original = FILES["qualified/credential-native-v10.ts"].decode()
        derivation = json.loads(FILES["native-source-derivation.json"])
        value = original
        for change in derivation["exactReplacements"]:
            self.assertEqual(value.count(change["old"]), 1)
            value = value.replace(change["old"], change["replacement"])
        self.assertEqual(value.encode(), FILES["native_refresh_r14.ts"])
        self.assertEqual(value.count("yield* credentials.update(id, { value })"), 1)
        self.assertIn('/operator/credential-refresh-r14"', value)
        self.assertNotIn('/operator/credential-rehydration-v10"', value)
        self.assertIn('before.value.key !== input.key', value)

    def storage(self, directory):
        path = Path(directory) / "orchestra.sqlite"
        raw, binding, host, all_rows = boundary_fixture()
        with sqlite3.connect(path) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
CREATE TABLE credential(id TEXT PRIMARY KEY,integration_id TEXT,label TEXT,value TEXT,time_updated INTEGER,
                        connector_id TEXT,method_id TEXT,active INTEGER);
CREATE TABLE event(id TEXT,aggregate_id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT);
CREATE TABLE session_input(promoted_seq INTEGER);
CREATE TABLE scheduled_task(enabled INTEGER);
CREATE TABLE scheduled_task_run(state TEXT);
CREATE TABLE migration(id TEXT,time_completed INTEGER);
""")
            for row in credential_rows():
                db.execute("INSERT INTO credential VALUES(?,?,?,?,?,?,?,?)",
                           (row["id"], row["integration_id"], row["label"], "enc:v1:synthetic-" + row["id"],
                            row["time_updated"], None, None, None))
            for identity, rows in all_rows.items():
                db.executemany("INSERT INTO event VALUES(?,?,?,?,?,?)",
                               [(event_id, identity, seq, kind, data, seal) for event_id, seq, kind, data, seal in rows])
        return path, binding, raw, host

    def test_current_snapshot_derives_7596_and_preserves_original_binding(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding, raw, host = self.storage(directory)
            retained = copy.deepcopy(binding)
            with synthetic_boundary_pin(raw):
                current = refresh.observed_binding(path, binding, 7596, raw, host,
                                                   FULL_BOUNDARY.BINDING_SHA256, FULL_BOUNDARY)
                observed = refresh.current_snapshot(BASE, path, {"migrationIDs": []}, current)
            self.assertEqual(binding, retained)
            self.assertEqual(observed["sessionHeads"][refresh.SID], 7596)
            self.assertEqual(len(observed["sessionHeads"]), 13)
            self.assertNotIn("parentHead", observed)
            self.assertEqual(len(observed["credentials"]), 9)
            self.assertTrue(all(row["valueClass"] == "sealed" for row in observed["credentials"]))
            self.assertEqual(observed["databaseIdentity"]["inode"], path.stat().st_ino)

    def test_current_snapshot_refuses_a_different_parent_head(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding, raw, host = self.storage(directory)
            with sqlite3.connect(path) as db:
                db.execute("UPDATE event SET seq=7597 WHERE aggregate_id=? AND seq=7596", (refresh.SID,))
            with synthetic_boundary_pin(raw), self.assertRaises(ValueError):
                refresh.observed_binding(path, binding, 7596, raw, host,
                                         FULL_BOUNDARY.BINDING_SHA256, FULL_BOUNDARY)

    def test_same_id_delta_accepts_only_value_and_native_time(self):
        receipt, _, _, _ = receipt_fixture()
        self.assertEqual(BASE.same_id_delta(receipt["before"]["database"], receipt["after"]["database"]),
                         ["value", "time_updated"])

    def test_same_id_delta_refuses_other_credentials(self):
        receipt, _, _, _ = receipt_fixture()
        receipt["after"]["database"]["credentials"][-1]["time_updated"] += 1
        with self.assertRaises(BASE.Refused):
            BASE.same_id_delta(receipt["before"]["database"], receipt["after"]["database"])

    def test_same_id_delta_refuses_identity_or_plaintext_changes(self):
        for field, value in (("label", "changed"), ("valueClass", "placeholder")):
            receipt, _, _, _ = receipt_fixture()
            target = next(row for row in receipt["after"]["database"]["credentials"] if row["id"] == BASE.CID)
            target[field] = value
            with self.subTest(field=field), self.assertRaises(BASE.Refused):
                BASE.same_id_delta(receipt["before"]["database"], receipt["after"]["database"])

    def test_same_id_delta_refuses_unrelated_tables(self):
        receipt, _, _, _ = receipt_fixture()
        receipt["after"]["database"]["nonCredentialTables"]["event"]["count"] += 1
        with self.assertRaises(BASE.Refused):
            BASE.same_id_delta(receipt["before"]["database"], receipt["after"]["database"])

class ReceiptTests(unittest.TestCase):
    def setUp(self):
        self.value, self.cold, self.host, self.now = receipt_fixture()

    def check(self):
        return validator.validate_receipt(self.value, self.cold, MANIFEST_SHA, self.host, self.now)

    def test_exact_receipt_preserves_cold_and_returns_only_new_projection(self):
        raw_cold = validator.encoded(self.cold)
        result = validator.validate_receipt(validator.encoded(self.value), raw_cold, MANIFEST_SHA, self.host, self.now)
        self.assertEqual(result["credentials"], self.value["after"]["database"]["credentials"])
        self.assertEqual(validator.encoded(self.cold), raw_cold)
        self.assertFalse(result["credentialValueDisclosed"])
        self.assertTrue(result["originalColdReceiptPreserved"])

    def test_receipt_refuses_another_before_projection(self):
        self.value["before"]["database"]["credentials"][-1]["label"] = "changed"
        with self.assertRaises(ValueError):
            self.check()

    def test_receipt_refuses_extra_native_update(self):
        self.value["freshProcessReadback"]["nativeUpdateCount"] = 1
        with self.assertRaises(ValueError):
            self.check()

    def test_receipt_refuses_insufficient_current_validity(self):
        self.now += 4000
        with self.assertRaises(ValueError):
            self.check()

    def test_receipt_refuses_relabeling_old_expiry(self):
        self.value["candidateExpiresAtEpoch"] = self.cold["candidateExpiresAtEpoch"]
        with self.assertRaises(ValueError):
            self.check()

    def test_receipt_refuses_a_new_native_authority_head(self):
        self.value["after"]["guard"]["parentHead"] += 1
        with self.assertRaises(ValueError):
            self.check()

    def test_receipt_refuses_server_process_change(self):
        self.value["after"]["process"]["pid"] += 1
        with self.assertRaises(ValueError):
            self.check()

    def test_receipt_refuses_another_native_source_pin(self):
        self.value["sourcePins"]["nativeRefreshSourceSHA256"] = "0" * 64
        with self.assertRaises(ValueError):
            self.check()

    def test_receipt_refuses_another_original_cold_gate(self):
        self.value["originalColdGateSHA256"] = "0" * 64
        with self.assertRaises(ValueError):
            self.check()

class FullBoundaryTests(unittest.TestCase):
    storage = SourceAndSnapshotTests.storage

    def test_production_pin_rejects_synthetic_private_boundary_substitution(self):
        raw, _, host, _ = boundary_fixture()
        self.assertEqual(FULL_BOUNDARY.BOUNDARY_SHA256,
                         "7ce481db98db3b29f4225ec302f98a109d4ec3f4e37095b728a135e4c0b6780e")
        self.assertEqual(FULL_BOUNDARY.BOUNDARY_BYTES, 17953)
        with self.assertRaisesRegex(ValueError, "actual-pinned-full-boundary"):
            FULL_BOUNDARY.read_boundary(raw, host)

    def test_full_thirteen_accepts_appended_reviews_and_preserves_original_binding(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding, raw, host = self.storage(directory)
            prior = FULL_BOUNDARY.encoded(binding)
            with synthetic_boundary_pin(raw):
                current = FULL_BOUNDARY.observe(path, binding, raw, host, FULL_BOUNDARY.BINDING_SHA256)
            self.assertEqual(FULL_BOUNDARY.encoded(binding), prior)
            self.assertEqual(len(current["boundary"]["sessions"]), 13)
            old = {row["id"]: row for row in binding["boundary"]["sessions"]}
            new = {row["id"]: row for row in current["boundary"]["sessions"]}
            self.assertEqual(old[refresh.SID]["head"], 7574)
            self.assertEqual(new[refresh.SID]["head"], 7596)
            self.assertEqual(sum(new[sid]["head"] > old[sid]["head"] for sid in new), 10)
            for sid in FULL_BOUNDARY.DISPATCH_HEADS:
                self.assertEqual(old[sid], new[sid])

    def test_changed_historical_middle_event_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding, raw, host = self.storage(directory)
            with sqlite3.connect(path) as db:
                db.execute("UPDATE event SET data=? WHERE aggregate_id=? AND seq=1",
                           ('{"synthetic":"changed"}', refresh.SID))
            with synthetic_boundary_pin(raw), self.assertRaisesRegex(ValueError, "original-event-prefix-changed"):
                FULL_BOUNDARY.observe(path, binding, raw, host, FULL_BOUNDARY.BINDING_SHA256)

    def test_changed_appended_review_event_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding, raw, host = self.storage(directory)
            pair = next(pair for pair in json.loads(raw)["sessions"]
                        if pair["current"]["id"].startswith("ses_lucy_review_"))
            with sqlite3.connect(path) as db:
                db.execute("UPDATE event SET data=? WHERE aggregate_id=? AND seq=?",
                           ('{"finish":"changed"}', pair["current"]["id"], pair["current"]["head"]))
            with synthetic_boundary_pin(raw), self.assertRaisesRegex(ValueError, "pinned-current-event-boundary-changed"):
                FULL_BOUNDARY.observe(path, binding, raw, host, FULL_BOUNDARY.BINDING_SHA256)

    def test_historical_dispatch_advance_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding, raw, host = self.storage(directory)
            sid, head = next(iter(FULL_BOUNDARY.DISPATCH_HEADS.items()))
            with sqlite3.connect(path) as db:
                db.execute("INSERT INTO event VALUES(?,?,?,?,?,?)",
                           ("evt_synthetic_forbidden_advance", sid, head + 1, "synthetic.event", "{}", "a" * 64))
            with synthetic_boundary_pin(raw), self.assertRaisesRegex(ValueError, "pinned-current-event-boundary-changed"):
                FULL_BOUNDARY.observe(path, binding, raw, host, FULL_BOUNDARY.BINDING_SHA256)

    def test_three_session_or_duplicate_roster_is_rejected_even_with_fixture_pin(self):
        raw, _, host, _ = boundary_fixture()
        for mode in ("three", "duplicate"):
            value = json.loads(raw)
            if mode == "three":
                value["sessions"] = value["sessions"][:3]
            else:
                value["sessions"][-1] = copy.deepcopy(value["sessions"][-2])
            changed = FULL_BOUNDARY.encoded(value)
            with self.subTest(mode=mode), synthetic_boundary_pin(changed), self.assertRaises(ValueError):
                FULL_BOUNDARY.read_boundary(changed, host)

    def test_pending_input_or_scheduler_work_is_rejected(self):
        for sql in ("INSERT INTO session_input VALUES(NULL)",
                    "INSERT INTO scheduled_task VALUES(1)",
                    "INSERT INTO scheduled_task_run VALUES('running')"):
            with self.subTest(sql=sql), tempfile.TemporaryDirectory() as directory:
                path, binding, raw, host = self.storage(directory)
                with sqlite3.connect(path) as db:
                    db.execute(sql)
                with synthetic_boundary_pin(raw), self.assertRaisesRegex(ValueError, "native-or-scheduled-work-pending"):
                    FULL_BOUNDARY.observe(path, binding, raw, host, FULL_BOUNDARY.BINDING_SHA256)

    def test_full_boundary_receipt_binds_all_heads_and_raw_projection(self):
        receipt, _, host, _ = receipt_fixture()
        raw, _, _, _ = boundary_fixture(host)
        with synthetic_boundary_pin(raw):
            self.assertEqual(FULL_BOUNDARY.check_receipt(receipt, raw, host), receipt["observedBoundary"])
            wrong = copy.deepcopy(receipt)
            wrong["after"]["database"]["sessionHeads"].pop(next(iter(FULL_BOUNDARY.DISPATCH_HEADS)))
            with self.assertRaisesRegex(ValueError, "receipt-current-thirteen-session-snapshot"):
                FULL_BOUNDARY.check_receipt(wrong, raw, host)
            wrong = copy.deepcopy(receipt); wrong["observedBoundary"]["rawSHA256"] = "0" * 64
            with self.assertRaisesRegex(ValueError, "receipt-full-boundary-binding"):
                FULL_BOUNDARY.check_receipt(wrong, raw, host)

    def test_changed_original_binding_descriptor_or_hash_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding, raw, host = self.storage(directory)
            wrong = copy.deepcopy(binding); wrong["boundary"]["sessions"][0]["head"] -= 1
            with synthetic_boundary_pin(raw):
                with self.assertRaisesRegex(ValueError, "actual-original-thirteen-session-binding"):
                    FULL_BOUNDARY.observe(path, wrong, raw, host, FULL_BOUNDARY.BINDING_SHA256)
                with self.assertRaisesRegex(ValueError, "actual-original-thirteen-session-binding"):
                    FULL_BOUNDARY.observe(path, binding, raw, host, "0" * 64)

    def test_full_boundary_host_cannot_be_relabelled(self):
        raw, _, host, _ = boundary_fixture()
        other = dict(host, jobID=host["jobID"] + 1)
        with synthetic_boundary_pin(raw), self.assertRaisesRegex(ValueError, "full-boundary-readonly-provenance"):
            FULL_BOUNDARY.read_boundary(raw, other)
