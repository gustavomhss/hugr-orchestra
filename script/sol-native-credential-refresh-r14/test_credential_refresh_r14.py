"""Synthetic data/storage qualification only; never invokes a live credential or provider."""
import copy
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

import credential_refresh_r14 as refresh
import refresh_receipt_r14 as validator

SOURCE = Path(__file__).resolve().parent
MANIFEST_SHA = refresh.sha((SOURCE / "source-manifest.json").read_bytes())
FILES, BASE, VALIDATOR = refresh.bootstrap(SOURCE, MANIFEST_SHA)

def credential_rows():
    rows = [{"id": BASE.CID, "integration_id": "xai", "label": BASE.LABEL,
             "connector_id": None, "method_id": None, "active": None, "time_updated": 100,
             "valueClass": "sealed", "valueSHA256": "1" * 64}]
    for index in range(8):
        rows.append({"id": "cred_synthetic_" + str(index), "integration_id": None, "label": "Synthetic placeholder",
                     "connector_id": None, "method_id": None, "active": None, "time_updated": 100,
                     "valueClass": "sealed", "valueSHA256": str(index + 2) * 64})
    return sorted(rows, key=lambda row: row["id"])

def receipt_fixture():
    now = 1700000000.0
    host = {"runID": 101, "jobID": 202, "attempt": 1, "workflowSource": "a" * 40, "branch": "sol-v10-transport"}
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
             "runtime": {"process": copy.deepcopy(process), "custody": custody}}
    db = {"journalMode": "wal", "schemaSHA256": "b" * 64, "migrationJournalSHA256": "c" * 64,
          "nonCredentialTables": {"event": {"columns": ["id"], "count": 1, "sha256": "d" * 64}},
          "credentials": rows, "pendingInputs": 0,
          "sessionHeads": {identity: (7596 if identity == refresh.SID else head)
                           for identity, head in BASE.SESSION_HEADS.items()},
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
            sessions = []
            for index, (identity, historical) in enumerate(BASE.SESSION_HEADS.items()):
                head = 7596 if identity == refresh.SID else historical
                db.execute("INSERT INTO event VALUES(?,?,?,?,?,?)",
                           ("synthetic-event-" + str(index), identity, head, "synthetic.event", "{}", "a" * 64))
                sessions.append({"id": identity, "head": historical})
        return path, {"boundary": {"sessions": sessions}}

    def test_current_snapshot_derives_7596_and_preserves_original_binding(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding = self.storage(directory)
            retained = copy.deepcopy(binding)
            current = refresh.observed_binding(path, binding, 7596)
            observed = refresh.current_snapshot(BASE, path, {"migrationIDs": []}, current)
            self.assertEqual(binding, retained)
            self.assertEqual(observed["sessionHeads"][refresh.SID], 7596)
            self.assertNotIn("parentHead", observed)
            self.assertEqual(len(observed["credentials"]), 9)
            self.assertTrue(all(row["valueClass"] == "sealed" for row in observed["credentials"]))
            self.assertEqual(observed["databaseIdentity"]["inode"], path.stat().st_ino)

    def test_current_snapshot_refuses_a_different_parent_head(self):
        with tempfile.TemporaryDirectory() as directory:
            path, binding = self.storage(directory)
            with sqlite3.connect(path) as db:
                db.execute("UPDATE event SET seq=7597 WHERE aggregate_id=?", (refresh.SID,))
            with self.assertRaises(ValueError):
                refresh.observed_binding(path, binding, 7596)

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
