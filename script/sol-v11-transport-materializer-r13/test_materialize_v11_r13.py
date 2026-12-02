"""Synthetic Linux-only guards; no product tests, native services, network or real payloads."""
import base64
import copy
import importlib.util
import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
import zipfile

import materialize_v11_r13 as M

HERE = Path(__file__).resolve().parent


def module(name):
    path = HERE / "qualified" / name
    spec = importlib.util.spec_from_file_location("test_" + name.replace(".", "_"), path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


class Fixture:
    def __init__(self, root):
        self.root = root
        root.mkdir(mode=0o700)
        self.inputs, self.revision, self.capture, self.extra, self.public = [
            root / name for name in ("native", "revision", "capture", "additional", "public")]
        for path in (self.inputs, self.revision, self.capture, self.extra, self.public):
            path.mkdir(mode=0o700)
        self.host = {"runID": 101, "jobID": 202, "attempt": 1}
        self.delta_host = {"runID": 91, "jobID": 92, "attempt": 1}
        self.sid, self.pid = "session-synthetic", "project-synthetic"
        self.root_remote, self.case_remote = "/synthetic/recovery", "/synthetic/case"
        self.card = b"Synthetic card. Preserve all historical evidence.\n"
        self.intent, self.frozen, self.index = b"Synthetic intent\n", b"N" * 1995, b"CURRENT-NATIVE-INDEX\n"
        self.pointer = {"validationRecordID": "valid-synthetic", "workCardID": "card-synthetic",
                        "workCardHash": M.sha(self.card), "runtimeRevision": "runtime-synthetic",
                        "sourceWorkCardHash": "1" * 64}
        pointer_raw = json.dumps(self.pointer, separators=(",", ":")).encode()
        self.pointer_raw = pointer_raw + b" " * (409 - len(pointer_raw)) + b"\n"
        self.old_pointer, self.public_key = b'{"historic":true}\n', b"SYNTHETIC-PUBLIC-KEY\n"
        self.write(self.public / "hosted-review-public-key", self.public_key)
        identity = {
            "planID": "plan-synthetic", "contextID": "context-synthetic",
            "contextHash": "2" * 64, "validationID": "valid-synthetic",
            "workCardID": "card-synthetic", "workCardHash": M.sha(self.card),
            "intentSHA256": M.sha(self.intent), "intentBytes": len(self.intent),
            "indexSHA256": M.sha(self.index), "indexBytes": len(self.index), "refsSHA256": "3" * 64,
            "reviewLeadID": "lead-synthetic",
            "reviewCall": {"id": "review-call-synthetic", "seq": 20, "type": "session.next.tool.called.1",
                          "rawDataSHA256": "4" * 64, "tool": "maestro_request_review",
                          "callID": "call-synthetic", "assistantMessageID": "message-synthetic"},
            "activePointerSHA256": M.sha(self.pointer_raw),
            "historicalPointerSHA256": M.sha(self.old_pointer),
            "publicKeySHA256": M.sha(self.public_key), "publicKeyBytes": len(self.public_key),
        }
        self.state = {
            "hostRun": 101, "hostJob": 202, "hostAttempt": 1,
            "runtimeRevision": "runtime-synthetic", "caseHead": "case-head", "caseTree": "case-tree",
            "sessionID": self.sid, "projectID": self.pid, "planRevisionID": identity["planID"],
            "contextRecordID": identity["contextID"], "contextHash": identity["contextHash"],
            "workCardID": identity["workCardID"], "workCardHash": identity["workCardHash"],
            "intentSHA256": identity["intentSHA256"], "frozenTestSHA256": M.sha(self.frozen),
            "historicalRuntimeDeltaBindingsBase64": base64.b64encode(M.encoded(
                {"hostRun": 91, "hostJob": 92, "hostAttempt": 1})).decode(),
        }
        self.historical_maps = {"transport-map.json": b'{"historical":"delta-host"}\n',
                                "historical-transport-map-v9.json": b'{"historical":"older-host"}\n'}
        self.state["v11HistoricalMaps"] = {name: base64.b64encode(raw).decode()
                                          for name, raw in self.historical_maps.items()}
        self.permission = b'{"synthetic":"permission-preparation"}\n'
        identity["permissionPreparationSHA256"] = M.sha(self.permission)
        self.state["v11Guard"] = {"preparationSHA256": M.sha(self.permission)}
        self.permission_path = root / "permission-preparation.json"
        self.write(self.permission_path, self.permission)
        self.permission_source = root / "permissions.py"
        self.write(self.permission_source, b"# Synthetic inert operator source\n")
        self.spec = {
            "sourceHost": self.host, "historicalDeltaHost": self.delta_host,
            "sessionID": self.sid, "projectID": self.pid, "runtime": "runtime-synthetic",
            "caseHead": "case-head", "caseTree": "case-tree", "root": self.root_remote, "case": self.case_remote,
            "finalArtifact": {"id": 303, "zipBytes": 1234, "zipSHA256": "5" * 64, "checkpointID": "6" * 32},
            "identity": identity, "anchors": {}, "planFiles": [],
            "historicalMaps": {name: {"bytes": len(raw), "sha256": M.sha(raw)}
                               for name, raw in self.historical_maps.items()},
            "sourcePackagePins": {"permissionsSourceSHA256": M.sha(self.permission_source.read_bytes())},
        }
        self.sources = {
            "schema": "sol-v11-materialization-sources-r13", "anchors": {},
            "directories": {"nativeInputs": str(self.inputs), "nativeRevision": str(self.revision),
                            "capturedFiles": str(self.capture), "additionalFiles": str(self.extra),
                            "publicBootstrap": str(self.public)},
            "files": {"permissionPreparation": str(self.permission_path)},
        }
        native = {key: self.state[key] for key in
                  ("planRevisionID", "contextRecordID", "contextHash", "workCardID", "workCardHash")}
        native.update(sessionID=self.sid, outcome="VALID", workCard=self.card.decode(), reviewBaseSHA="base-synthetic")
        self.validation_input = {k: v for k, v in native.items() if k not in ("sessionID", "outcome", "workCardHash", "reviewBaseSHA")}
        validation_call = {
            "id": "validation-call", "seq": 15, "type": "session.next.tool.called.1",
            "data": {"sessionID": self.sid, "tool": "maestro_record_validation", "callID": "vc",
                     "input": self.validation_input},
        }
        self.bindings = {"validationRecordID": identity["validationID"], "validationHash": "7" * 64,
                         "policyHash": "8" * 64, "workCardHash": identity["workCardHash"], "reviewBaseSHA": "base-synthetic"}
        validation_success = {"id": "validation-success", "seq": 17, "type": "session.next.tool.success.1",
            "data": {"sessionID": self.sid, "callID": "vc",
                     "structured": {"value": "VALID: valid-synthetic\n\nBindings: " + json.dumps(self.bindings)}}}
        self.review_input = {"validationRecordID": identity["validationID"], "workCard": self.card.decode(),
                             "reviewMethodVersion": "review-v1", "stage": "plan", "profile": "plan", "tier": "standard"}
        validation_admission = self.phase("validation", self.validation_input)
        review_admission = self.phase("review", self.review_input)
        self.spec["validationAdmissionObserved"] = validation_admission
        self.final = {
            "schema": "sol-v11-final-checkpoint-readonly-observation", "sourceHost": self.host,
            "checkpointID": "6" * 32, "providerExecutionStarted": False,
            "databaseOpenedReadOnly": True, "nativeHistoryChanged": False,
            "reviewReceipts": [], "reviewCallOutcomes": [], "taskCallsAfter7494": 0,
            "reviewCall": identity["reviewCall"], "parentHead": 22, "credentialCount": 9,
            "globalPendingInputs": 0,
            "sessions": [{"id": self.sid, "head": 22, "pendingInputs": 0,
                          "latestStepEnd": {"seq": 18, "type": "session.next.step.ended.2"}},
                         {"id": "lead-synthetic", "head": 9, "pendingInputs": 0}],
            "recordsVerified": [{"id": identity[k], "exact": True}
                                for k in ("planID", "contextID", "validationID")],
        }
        self.inventory = {
            "schemaVersion": "1.0.0", "kind": "sol-r13-read-only-final-checkpoint-inventory",
            "databaseOpenedReadOnly": True, "immutableRead": True, "providerExecutionStarted": False,
            "sourceHost": self.host, "checkpointID": "6" * 32,
            "digestAlgorithmSourceSHA256": "9" * 64, "journalMode": "delete", "quickCheck": ["ok"],
            "schemaSHA256": "a" * 64, "migrationJournalSHA256": "b" * 64,
            "nonCredentialTables": {
                "event": {"columns": ["id", "data"], "count": 30, "sha256": "c" * 64},
                "session": {"columns": ["id", "metadata"], "count": 3, "sha256": "d" * 64}},
            "allSessionIDs": [self.sid, "lead-synthetic", "unrelated-retained-session"],
            "sessionPrefixes": {self.sid: {"id": self.sid, "head": 22},
                                "lead-synthetic": {"id": "lead-synthetic", "head": 9},
                                "unrelated-retained-session": {"id": "unrelated-retained-session", "head": 88}},
            "allAggregateHeads": [{"aggregateID": name, "head": head} for name, head in
                                 ((self.sid, 22), ("lead-synthetic", 9), ("unrelated-retained-session", 88), ("project", 1))],
            "pendingInputs": 0, "enabledScheduledTasks": 0, "runningScheduledTasks": 0,
            "credentials": [{"id": "synthetic-credential-" + str(i), "valueClass": "placeholder",
                             "valueSHA256": M.sha(b"{}")} for i in range(9)],
            "database": {"bytes": 1234, "sha256": "e" * 64},
            "authoringDatabase": {"bytes": 456, "sha256": "f" * 64},
        }
        self.spec["inventoryExpected"] = {
            "digestAlgorithmSourceSHA256": "9" * 64, "nonCredentialTables": 2, "sessions": 3, "aggregates": 4,
            "database": self.inventory["database"], "authoringDatabase": self.inventory["authoringDatabase"]}
        self.anchor("database_inventory", self.inventory)
        self.anchor("final_observation", self.final)
        self.anchor("preparation", self.state)
        self.anchor("validation", {"id": identity["validationID"], "seq": 16,
            "type": "maestro.validation.recorded.3", "data": native})
        self.anchor("plan", {"id": identity["planID"], "seq": 11,
            "type": "maestro.plan_revision.recorded.3", "data": {"sessionID": self.sid}})
        self.anchor("context", {"id": identity["contextID"], "seq": 13,
            "type": "maestro.context.recorded.2",
            "data": {"sessionID": self.sid, "status": "CURRENT", "mode": "GROUNDED"}})
        self.anchor("validation_call", validation_call)
        self.anchor("validation_success", validation_success)
        self.anchor("validation_bindings", self.bindings)
        self.anchor("review_admission", review_admission)
        self.anchor("permission_result", {"state": "synthetic-observation"})
        self.anchor("pointer_stage", {"result": {"activeReviewGuard": {
            "expectedValue": self.pointer, "current": {"sha256": M.sha(self.pointer_raw)},
            "validationID": identity["validationID"]}}})
        custody_files = []
        for relative, raw, mode in (
            ("operator/active-review.json", self.old_pointer, 0o400),
            ("operator/credential-rehydration-v10/native-update-attempt.json", b"old-credential-marker\n", 0o600),
            ("operator/actions-job-id", b"202\n", 0o600),
            ("runtime-ready", b"old-ready\n", 0o600),
            ("checkpoint-ack.json", b'{"old":true}\n', 0o600),
        ):
            custody_files.append({"relativePath": relative, "bytes": len(raw), "sha256": M.sha(raw),
                                  "mode": mode, "base64": base64.b64encode(raw).decode()})
        self.anchor("operator_custody", {"credentialsRead": False, "ledgerKeyRead": False,
            "nativeInputSubmitted": False, "files": custody_files})
        captured = []
        for name, remote, raw in [
            ("case-index.raw", self.case_remote + "/.git/index", self.index),
            *[("case-files/" + name, self.case_remote + "/" + name, ("unchanged " + name).encode())
              for name in sorted(M.CASE_FILES)],
            ("relay-arm/state", self.root_remote + "/data/orchestra/relay/" + self.pid + "/arms/old-token/state",
             b"awaiting-human"),
        ]:
            self.write(self.capture / name, raw)
            captured.append({"relativePath": name, "sourcePath": remote, "bytes": len(raw),
                             "sha256": M.sha(raw), "mode": 0o600})
        self.capture_record = {
            "executionHost": self.host,
            "case": {"indexSHA256": identity["indexSHA256"], "refsSHA256": identity["refsSHA256"],
                     "head": "case-head", "tree": "case-tree", "fullPatchBytes": 0, "untrackedBytes": 0},
            "files": captured,
        }
        self.anchor("capture", self.capture_record)
        extra_raw = b"old-ledger"
        self.write(self.extra / "ledger.jsonl", extra_raw)
        self.anchor("additional_capture", {"previousFilesUnchanged": True,
            "allObservedArmFilesNowCaptured": True, "files": [{
                "relativePath": "ledger.jsonl",
                "sourcePath": self.root_remote + "/data/orchestra/relay/" + self.pid + "/arms/old-token/ledger.jsonl",
                "bytes": len(extra_raw), "sha256": M.sha(extra_raw), "mode": 0o600}]})
        for name, raw in (("preparation-state.json", M.encoded(self.state)), ("work-card.txt", self.card),
                          ("execution-intent.txt", self.intent), ("frozen-test.ts", self.frozen),
                          ("active-review.json", self.pointer_raw)):
            self.write(self.inputs / name, raw)
        plan_raw = b'{"synthetic":"plan-file"}\n'
        self.write(self.revision / "plan-input.json", plan_raw)
        self.spec["planFiles"] = [{"file": "plan-input.json", "bytes": len(plan_raw), "sha256": M.sha(plan_raw)}]
        self.qualified = {"c6Evidence": module("c6_evidence_v5.py"), "c6Readable": module("c6_readable_v11.py"),
                          "permissionsSource": self.permission_source, "fixtures": {}}
        self.c6()

    def write(self, path, raw):
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        path.write_bytes(raw); path.chmod(0o600)
        return path

    def anchor(self, name, value):
        raw = M.encoded(value)
        path = self.write(self.root / "anchors" / (name + ".json"), raw)
        self.sources["anchors"][name] = str(path)
        self.spec["anchors"][name] = {"sha256": M.sha(raw), "bytes": len(raw)}

    def phase(self, phase, value):
        raw = M.encoded(value)
        prompt = ("Synthetic exact " + phase + "\n").encode() + raw
        request = M.encoded({"prompt": {"text": prompt.decode()}, "delivery": "queue", "resume": True})
        for suffix, data in (("-input.json", raw), ("-prompt-inline.txt", prompt), ("-request-inline.json", request)):
            self.write(self.inputs / (phase + suffix), data)
        return {"requestSHA256": M.sha(request), "promptSHA256": M.sha(prompt)}

    def c6(self):
        raw = M.encoded({"result": "PASS", "synthetic": ["a\nb", "ç", {"preserve": "all fields"}]})
        self.anchor("c6_readback", json.loads(raw))
        attempt = {"state": "passed", "startedAt": "synthetic-start", "endedAt": "synthetic-end"}
        self.anchor("c6_result", {"ok": True, "result": {"result": "PASS"}, "attempt": attempt})
        output = self.root_remote + "/data/orchestra/tool-output/"
        prefix = "sol-c6-101-202-1-synthetic"
        items = []
        for name, data in (("readback.json", raw), ("attempt.json", (json.dumps(attempt) + "\n").encode()),
                           ("verify-sol-materialization-case.sh", b"# synthetic source\n")):
            if name.endswith(".sh"):
                path = self.write(self.root / "qualified-fixtures" / name, data)
                self.qualified["fixtures"][name] = path
            items.append({"file": prefix + "." + name, "path": output + prefix + "." + name,
                          "bytes": len(data), "sha256": M.sha(data), "mode": "0400"})
        manifest = {"hostRun": 101, "hostJob": 202, "hostAttempt": 1,
                    "planRevisionID": self.spec["identity"]["planID"],
                    "contextRecordID": self.spec["identity"]["contextID"],
                    "readbackSHA256": M.sha(raw), "files": items}
        manifest_raw = self.qualified["c6Evidence"].encoded(manifest)
        self.anchor("c6_stage", {"manifest": manifest, "manifestFile": {
            "path": output + prefix + ".manifest.json", "bytes": len(manifest_raw), "sha256": M.sha(manifest_raw)}})
        derivatives = self.qualified["c6Readable"].derive(raw)
        self.anchor("c6_readable_stage", {"files": [
            {"path": output + prefix + suffix, "bytes": len(data), "sha256": M.sha(data)}
            for suffix, data in zip((".readable.json", ".fields.txt"), derivatives)]})

    def build(self):
        return M.build(self.sources, self.spec, self.qualified)


class MaterializerGuards(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.f = Fixture(self.root / "retained")

    def tearDown(self):
        self.temp.cleanup()

    def test_end_to_end_archive_preserves_originals_and_three_provenances(self):
        before = {str(p): M.sha(p.read_bytes()) for p in self.f.root.rglob("*") if p.is_file()}
        manifest, payloads = self.f.build()
        result = M.materialize(self.root / "new-output", manifest, payloads)
        after = {str(p): M.sha(p.read_bytes()) for p in self.f.root.rglob("*") if p.is_file()}
        self.assertEqual(before, after)
        self.assertEqual(manifest["sourceHost"], self.f.host)
        self.assertEqual(manifest["historicalDeltaHost"], self.f.delta_host)
        self.assertIsNone(manifest["executionHost"])
        self.assertFalse(manifest["nativeRecoveryInputSubmitted"])
        with zipfile.ZipFile(self.root / "new-output/supplement.private.zip") as archive:
            self.assertEqual(archive.read("case-relative/.git/index"), self.f.index)
            self.assertEqual(archive.read("root-relative/operator/native-inputs-v11/work-card.txt"), self.f.card)
            for name, raw in self.f.historical_maps.items():
                self.assertEqual(archive.read("root-relative/operator/native-v11-historical/" + name), raw)
            self.assertEqual(json.loads(archive.read("root-relative/operator/transport-r13/database-inventory.json")),
                             self.f.inventory)
            self.assertTrue(all(item.compress_type == zipfile.ZIP_STORED for item in archive.infolist()))
        self.assertEqual(result["members"], len(manifest["entries"]))
        self.assertFalse(result["encrypted"])

    def test_credential_attempt_is_remapped_without_recreating_active_namespace(self):
        manifest, payloads = self.f.build()
        current = "root-relative/operator/credential-rehydration-v10/native-update-attempt.json"
        historical = "root-relative/operator/history-r13/source-101/operator/credential-rehydration-v10/native-update-attempt.json"
        self.assertNotIn(current, payloads)
        self.assertEqual(payloads[historical], b"old-credential-marker\n")
        self.assertNotIn("root-relative/runtime-ready", payloads)
        self.assertNotIn("root-relative/checkpoint-ack.json", payloads)

    def test_current_and_historical_pointer_bytes_are_both_preserved(self):
        _, payloads = self.f.build()
        self.assertEqual(payloads["root-relative/operator/active-review.json"], self.f.pointer_raw)
        self.assertEqual(payloads["root-relative/operator/active-review-v10-before-v11.json"], self.f.old_pointer)

    def test_old_step_end_is_not_reclassified_as_current_terminal(self):
        manifest, _ = self.f.build()
        boundary = manifest["sourceBoundary"]
        self.assertEqual(boundary["parentHead"], 22)
        self.assertEqual(boundary["sessions"][0]["latestStepEnd"]["seq"], 18)
        self.assertFalse(boundary["nativeReviewTerminal"])

    def test_final_observation_hash_change_refused(self):
        path = Path(self.f.sources["anchors"]["final_observation"])
        path.write_bytes(path.read_bytes() + b" ")
        with self.assertRaisesRegex(M.Refusal, "hash differs"):
            self.f.build()

    def test_native_receipt_is_not_inferred_or_accepted_in_interrupted_recipe(self):
        self.f.final["reviewReceipts"] = [{"verdict": "APPROVE"}]
        self.f.anchor("final_observation", self.f.final)
        with self.assertRaisesRegex(M.Refusal, "frontier differs"):
            self.f.build()

    def test_nonzero_pending_is_preserved_without_being_promoted_or_deleted(self):
        self.f.final["globalPendingInputs"] = 2
        self.f.final["sessions"][0]["pendingInputs"] = 2
        self.f.inventory["pendingInputs"] = 2
        self.f.anchor("database_inventory", self.f.inventory)
        self.f.anchor("final_observation", self.f.final)
        manifest, _ = self.f.build()
        self.assertEqual(manifest["sourceBoundary"]["globalPendingInputs"], 2)

    def test_relabelled_v11_source_host_refused(self):
        self.f.state["hostRun"] = 999
        self.f.anchor("preparation", self.f.state)
        with self.assertRaisesRegex(M.Refusal, "source host was relabeled"):
            self.f.build()

    def test_relabelled_historical_delta_refused(self):
        self.f.state["historicalRuntimeDeltaBindingsBase64"] = base64.b64encode(M.encoded(
            {"hostRun": 101, "hostJob": 202, "hostAttempt": 1})).decode()
        self.f.anchor("preparation", self.f.state)
        with self.assertRaisesRegex(M.Refusal, "delta was relabeled"):
            self.f.build()

    def test_missing_captured_index_is_refused(self):
        self.f.capture_record["files"] = [v for v in self.f.capture_record["files"] if v["relativePath"] != "case-index.raw"]
        self.f.anchor("capture", self.f.capture_record)
        with self.assertRaisesRegex(M.Refusal, "index or case files are missing"):
            self.f.build()

    def test_stale_bootstrap_index_is_refused(self):
        (self.f.capture / "case-index.raw").write_bytes(b"stale bootstrap index")
        with self.assertRaisesRegex(M.Refusal, "hash differs"):
            self.f.build()

    def test_captured_traversal_is_refused(self):
        self.f.capture_record["files"][0]["relativePath"] = "../outside"
        self.f.anchor("capture", self.f.capture_record)
        with self.assertRaisesRegex(M.Refusal, "relative path"):
            self.f.build()

    def test_symlink_input_is_refused_without_following_it(self):
        original = self.f.capture / "case-index.raw"
        target = self.f.root / "same-bytes"
        target.write_bytes(original.read_bytes()); target.chmod(0o600)
        original.unlink(); original.symlink_to(target)
        with self.assertRaisesRegex(M.Refusal, "Symlink"):
            self.f.build()

    def test_hardlinked_input_is_refused(self):
        original = self.f.capture / "case-index.raw"
        os.link(original, self.f.root / "alias")
        with self.assertRaisesRegex(M.Refusal, "owned regular"):
            self.f.build()

    def test_changed_review_prompt_refused(self):
        path = self.f.inputs / "review-prompt-inline.txt"
        path.write_bytes(path.read_bytes() + b"\nextra authority")
        with self.assertRaisesRegex(M.Refusal, "hash differs"):
            self.f.build()

    def test_changed_frozen_intent_refused(self):
        (self.f.inputs / "execution-intent.txt").write_bytes(b"new unreviewed intent")
        with self.assertRaisesRegex(M.Refusal, "hash differs"):
            self.f.build()

    def test_changed_native_bindings_refused(self):
        bindings = dict(self.f.bindings, policyHash="f" * 64)
        self.f.anchor("validation_bindings", bindings)
        with self.assertRaisesRegex(M.Refusal, "Tool.Success"):
            self.f.build()

    def test_changed_qualified_c6_fixture_refused(self):
        next(iter(self.f.qualified["fixtures"].values())).write_bytes(b"changed source\n")
        with self.assertRaisesRegex(M.Refusal, "hash differs"):
            self.f.build()

    def test_c6_derivatives_use_observed_oracles_and_original_host(self):
        manifest, payloads = self.f.build()
        entries = [v for v in manifest["entries"] if v["role"] == "historical-v11-c6-readable"]
        self.assertEqual(len(entries), 2)
        self.assertTrue(all("101-202-1" in v["destinationRelative"] for v in entries))
        transcript = payloads[next(v["name"] for v in entries if v["name"].endswith(".fields.txt"))]
        self.assertIn(b"Complete C6 field transcript", transcript)
        self.assertIn(b"POINTER \"/synthetic/2/preserve\"", transcript)
        self.assertTrue(all(v["source"]["kind"] == "deterministic-byte-recovery" for v in entries))

    def test_duplicate_destination_is_refused(self):
        collected = M.new_collector()
        M.add(collected, "root-relative", "operator/same", b"x", 0o400, {}, "synthetic")
        with self.assertRaisesRegex(M.Refusal, "Duplicate destination"):
            M.add(collected, "root-relative", "operator/same", b"x", 0o400, {}, "synthetic")

    def test_output_reuse_is_refused_and_original_archive_is_unchanged(self):
        manifest, payloads = self.f.build()
        out = self.root / "output-once"
        M.materialize(out, manifest, payloads)
        before = (out / "supplement.private.zip").read_bytes()
        with self.assertRaisesRegex(M.Refusal, "Fresh canonical output"):
            M.materialize(out, manifest, payloads)
        self.assertEqual((out / "supplement.private.zip").read_bytes(), before)

    def test_whole_snapshot_inventory_keeps_unrelated_sessions_and_tables(self):
        manifest, _ = self.f.build()
        inventory = manifest["sourceDatabaseInventory"]
        self.assertIn("unrelated-retained-session", inventory["allSessionIDs"])
        self.assertEqual(inventory["nonCredentialTables"], self.f.inventory["nonCredentialTables"])
        self.assertEqual(manifest["sourceDatabaseInventorySHA256"],
                         self.f.spec["anchors"]["database_inventory"]["sha256"])

    def test_incomplete_whole_snapshot_roster_refused(self):
        self.f.inventory["allSessionIDs"].remove("unrelated-retained-session")
        self.f.anchor("database_inventory", self.f.inventory)
        with self.assertRaisesRegex(M.Refusal, "Whole Session inventory"):
            self.f.build()

    def test_review_base_mismatch_refused(self):
        self.f.bindings["reviewBaseSHA"] = "changed-base"
        self.f.anchor("validation_bindings", self.f.bindings)
        success = json.loads(Path(self.f.sources["anchors"]["validation_success"]).read_bytes())
        success["data"]["structured"]["value"] = "VALID: valid-synthetic\n\nBindings: " + json.dumps(self.f.bindings)
        self.f.anchor("validation_success", success)
        with self.assertRaisesRegex(M.Refusal, "Native validation/card/base binding differs"):
            self.f.build()

    def test_historical_map_tamper_is_refused(self):
        self.f.state["v11HistoricalMaps"]["transport-map.json"] = base64.b64encode(b"changed historical map\n").decode()
        self.f.anchor("preparation", self.f.state)
        with self.assertRaisesRegex(M.Refusal, "Historical map bytes differ"):
            self.f.build()

    def test_historical_map_roster_is_required(self):
        del self.f.state["v11HistoricalMaps"]["historical-transport-map-v9.json"]
        self.f.anchor("preparation", self.f.state)
        with self.assertRaisesRegex(M.Refusal, "Historical map roster differs"):
            self.f.build()

    def test_duplicate_json_keys_are_refused(self):
        with self.assertRaisesRegex(M.Refusal, "Duplicate JSON"):
            M.parse(b'{"scope":"a","scope":"b"}')

    def test_public_key_change_refused(self):
        (self.f.public / "hosted-review-public-key").write_bytes(b"new key")
        with self.assertRaisesRegex(M.Refusal, "hash differs"):
            self.f.build()

    def test_permission_preparation_change_refused(self):
        self.f.permission_path.write_bytes(b'{"different":true}\n')
        with self.assertRaisesRegex(M.Refusal, "hash differs"):
            self.f.build()


if __name__ == "__main__":
    unittest.main()
