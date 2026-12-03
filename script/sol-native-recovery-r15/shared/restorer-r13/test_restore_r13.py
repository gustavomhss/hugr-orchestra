"""Synthetic Linux qualification; no private snapshot, provider or live host."""
import ast
import copy
import hashlib
import importlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

import restore_helper_r13 as H
import driver_r13 as D
import prepare_binding_r13 as P
import render_host_workflow_r13 as R

HERE = Path(__file__).resolve().parent
CREDENTIAL_MANIFEST_SHA = "c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523"


def peer_package():
    directory = HERE.parent / "sol-v11-credentials-r13"
    raw = (directory / "source-manifest.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != CREDENTIAL_MANIFEST_SHA:
        raise AssertionError("Exact qualified COLD package required for integration fixtures")
    for entry in json.loads(raw)["files"]:
        path = directory / entry["path"]
        if path.resolve(strict=True) != path:
            raise AssertionError("Noncanonical COLD fixture source")
        data = path.read_bytes()
        if len(data) != entry["bytes"] or hashlib.sha256(data).hexdigest() != entry["sha256"]:
            raise AssertionError("COLD fixture source differs")
    sys.path.insert(0, str(directory))
    return importlib.import_module("test_credentials_r13")


def descriptor(path, raw, origin="one", mode=0o400):
    return {"path": str(path), "bytes": len(raw), "sha256": H.sha(raw), "mode": mode,
            "role": "synthetic-preserved-file",
            "origins": [{"archive": "synthetic", "entry": origin, "originalTarget": str(path)}]}


class FilesystemTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()

    def test_exclusive_writer_preserves_0644_under_private_umask(self):
        path = self.root / "new" / "file"
        previous = os.umask(0o077)
        try:
            H.write_new(path, b"synthetic\n", 0o644, self.root)
        finally:
            os.umask(previous)
        self.assertEqual(H.hash_file(path)["mode"], 0o644)
        self.assertEqual(path.read_bytes(), b"synthetic\n")

    def test_exclusive_writer_never_overwrites_existing_bytes(self):
        path = self.root / "file"
        H.write_new(path, b"original", base=self.root)
        with self.assertRaises(FileExistsError):
            H.write_new(path, b"replacement", base=self.root)
        self.assertEqual(path.read_bytes(), b"original")

    def test_symlink_parent_is_refused_before_write(self):
        real = self.root / "real"; real.mkdir()
        (self.root / "alias").symlink_to(real, target_is_directory=True)
        with self.assertRaises(H.Refusal):
            H.write_new(self.root / "alias" / "file", b"bad", base=self.root)
        self.assertFalse((real / "file").exists())

    def test_hardlinked_source_is_refused(self):
        path = self.root / "source"; path.write_bytes(b"synthetic")
        os.link(path, self.root / "second")
        with self.assertRaises(H.Refusal):
            H.regular(path)

    def test_duplicate_destinations_keep_both_origins_only_when_exact(self):
        rows = H.merge_entries([descriptor(self.root / "a", b"same", "one"),
                                descriptor(self.root / "a", b"same", "two")])
        self.assertEqual(len(rows), 1)
        self.assertEqual([r["entry"] for r in rows[0]["origins"]], ["one", "two"])

    def test_conflicting_bytes_or_modes_are_refused(self):
        a = descriptor(self.root / "a", b"same")
        for b in (descriptor(self.root / "a", b"different"), {**a, "mode": 0o600}):
            with self.subTest(b=b), self.assertRaisesRegex(H.Refusal, "conflicting"):
                H.merge_entries([a, b])

    def test_old_index_has_an_explicit_historical_destination(self):
        legacy = types.SimpleNamespace(supplement_target=lambda entry, old: H.CASE / ".git/index")
        value = H.legacy_target({"role": "captured-case-index"}, "extra", legacy, {})
        self.assertEqual(value, H.ROOT / "operator/history-r13/source-46811122274/recovery-r11/captured-case-index.raw")

    def test_unrecognized_historical_active_pointer_is_refused(self):
        legacy = types.SimpleNamespace(base_target=lambda entry, old: H.ROOT / "operator/active-review.json")
        with self.assertRaisesRegex(H.Refusal, "historical active pointer"):
            H.legacy_target({"sha256": "0" * 64}, "base", legacy, {})

    def test_old_credential_namespace_cannot_be_restored_active(self):
        rel = "operator/credential-rehydration-v10/native-update-attempt.json"
        entry = {"destinationClass": "root-relative", "destinationRelative": rel, "name": "root-relative/" + rel}
        with self.assertRaisesRegex(H.Refusal, "volatile control"):
            H.supplement_target(entry)

    def test_case_roster_cannot_be_broadened(self):
        entry = {"destinationClass": "case-relative", "destinationRelative": "unapproved.ts",
                 "name": "case-relative/unapproved.ts"}
        with self.assertRaisesRegex(H.Refusal, "exact case roster"):
            H.supplement_target(entry)

    def test_preflight_conflict_does_not_create_an_earlier_target(self):
        first = self.root / "first"; occupied = self.root / "occupied"
        occupied.write_bytes(b"unexpected")
        rows = [descriptor(first, b"first", "first"), descriptor(occupied, b"expected", "occupied")]
        values = {"synthetic:first": b"first", "synthetic:occupied": b"expected"}
        with mock.patch.object(H, "ROOT", self.root), mock.patch.object(H, "CASE", self.root / "case"):
            with self.assertRaisesRegex(H.Refusal, "Preexisting target conflicts"):
                H.preflight_targets(rows, values)
        self.assertFalse(first.exists())
        self.assertEqual(occupied.read_bytes(), b"unexpected")

    def test_coalesced_origins_are_compared_as_complete_bytes(self):
        rows = H.merge_entries([descriptor(self.root / "a", b"same", "one"),
                                descriptor(self.root / "a", b"same", "two")])
        with self.assertRaisesRegex(H.Refusal, "byte-identical"):
            H.payload_for(rows[0], {"synthetic:one": b"same", "synthetic:two": b"wrong"})

    def test_complete_pair_copy_is_exclusive_and_exact(self):
        source = self.root / "source"; source.write_bytes(b"synthetic sqlite image\n" * 100)
        target = self.root / "private" / "copied"
        oracle = {"bytes": source.stat().st_size, "sha256": H.sha(source.read_bytes())}
        with mock.patch.object(H, "ROOT", self.root):
            got = D.copy_exact(H, source, target, oracle)
            with self.assertRaises(FileExistsError):
                D.copy_exact(H, source, target, oracle)
        self.assertEqual(got["sha256"], oracle["sha256"])
        self.assertEqual(got["mode"], 0o600)

    def test_changed_pair_is_refused_before_destination_creation(self):
        source = self.root / "source"; source.write_bytes(b"wrong")
        target = self.root / "copied"
        with mock.patch.object(H, "ROOT", self.root):
            with self.assertRaisesRegex(H.Refusal, "Paired source bytes differ"):
                D.copy_exact(H, source, target, {"bytes": 5, "sha256": "0" * 64})
        self.assertFalse(target.exists())


class LoaderAndWorkflowTests(unittest.TestCase):
    def test_exact_qualified_legacy_loader_executes_checked_buffers(self):
        legacy = H.load_legacy()
        self.assertEqual(legacy.B.REV, H.REV)
        self.assertTrue(callable(legacy.archive_payload))
        self.assertTrue(callable(legacy.verify_arms))

    def test_tampered_legacy_source_is_refused_before_compile(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            for name in ("sol-native-rehost-v10-qualified.py", "sol-native-transport-recovery-r11.py"):
                (root / name).write_bytes((HERE / "qualified" / name).read_bytes())
            (root / "sol-native-transport-recovery-r11.py").write_bytes(b"raise RuntimeError('must not execute')\n")
            with self.assertRaisesRegex(H.Refusal, "Pinned source bytes differ"):
                H.load_legacy(root)

    def test_binding_and_driver_compile_the_first_verified_helper_buffer(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            helper = root / "restore_helper_r13.py"
            source = b"VALUE = 'verified'\n"
            helper.write_bytes(source)
            manifest = {"schema": "sol-v11-transport-restore-source-r13",
                        "files": [{"file": helper.name, "bytes": len(source), "sha256": H.sha(source)}]}
            raw = H.encoded(manifest); (root / "source-manifest.json").write_bytes(raw)
            original = Path.read_bytes
            for module, function in ((P, P.checked_package), (D, D.load_helper)):
                calls = []
                def changing_read(path):
                    if path == helper:
                        calls.append(str(path))
                        return source if len(calls) == 1 else b"raise AssertionError('reopened after verification')\n"
                    return original(path)
                with self.subTest(module=module.__name__), mock.patch.object(module, "HERE", root), \
                        mock.patch.object(Path, "read_bytes", changing_read):
                    loaded = function(H.sha(raw))
                self.assertEqual(loaded.VALUE, "verified")
                self.assertEqual(len(calls), 1)

    def test_filesystem_readback_refuses_implicit_database_verification(self):
        with self.assertRaises(H.Refusal):
            H.state({}, True)

    def test_real_template_renders_only_explicit_qualified_source_pins(self):
        template = (HERE / "host_workflow_r13.template.yml").read_text()
        rendered = R.render(template, "a" * 40, "b" * 64)
        self.assertNotIn("__OPERATOR_SOURCE__", rendered)
        self.assertIn("for _ in $(seq 1 3240)", rendered)
        self.assertIn("timeout-minutes: 360", rendered)
        self.assertIn("sol-native-resume-${{ github.run_id }}-${{ github.run_attempt }}-baseline", rendered)
        self.assertNotIn("/prompt", rendered)

    def test_renderer_refuses_missing_placeholder_and_unobserved_source_shape(self):
        template = (HERE / "host_workflow_r13.template.yml").read_text()
        for candidate, commit, digest in ((template.replace("__OPERATOR_SOURCE__", "", 1), "a" * 40, "b" * 64),
                                           (template, "future", "b" * 64), (template, "a" * 40, "unknown")):
            with self.assertRaises(ValueError):
                R.render(candidate, commit, digest)

    def test_template_preserves_ack_before_cold_before_serve_and_manifest_shapes(self):
        text = (HERE / "host_workflow_r13.template.yml").read_text()
        ack = text.index("Require the first new-host watcher acknowledgment before COLD")
        cold = text.index("Wait for the operator's native COLD completion")
        serve = text.index("Start authenticated runtime541")
        self.assertLess(ack, cold); self.assertLess(cold, serve)
        self.assertEqual(text.count('name = member.get("file", member.get("path"))'), 2)
        self.assertIn("ORCHESTRA_REVIEW_CI_REQUIRED=1", text)
        self.assertIn("SetEnv GITHUB_RUN_ID=$GITHUB_RUN_ID GITHUB_RUN_ATTEMPT=$GITHUB_RUN_ATTEMPT", text)
        driver = (HERE / "driver_r13.py").read_text()
        self.assertIn('H.write_new(H.ROOT / "operator/actions-job-id"', driver)
        self.assertIn("Canonical job marker must be absent", driver)

    def test_rendered_bash_and_embedded_python_parse_without_execution(self):
        text = R.render((HERE / "host_workflow_r13.template.yml").read_text(), "a" * 40, "b" * 64)
        lines = text.splitlines(); blocks = []; index = 0
        while index < len(lines):
            if re.fullmatch(r"\s+run: \|", lines[index]):
                index += 1; body = []
                while index < len(lines) and (not lines[index].strip() or lines[index].startswith("          ")):
                    body.append(lines[index][10:] if lines[index].strip() else "")
                    index += 1
                blocks.append("\n".join(body) + "\n")
            else:
                index += 1
        self.assertGreater(len(blocks), 10)
        embedded = 0
        for number, block in enumerate(blocks):
            shell = re.sub(r"\$\{\{.*?\}\}", "SYNTHETIC_ACTION_VALUE", block)
            result = subprocess.run(["bash", "-n"], input=shell, text=True, capture_output=True)
            self.assertEqual(result.returncode, 0, "run block " + str(number) + ": " + result.stderr)
            code_lines = block.splitlines()
            for line_index, line in enumerate(code_lines):
                found = re.search(r"python3\b.*<<'([A-Z_]+)'", line)
                if found:
                    end = code_lines.index(found.group(1), line_index + 1)
                    ast.parse("\n".join(code_lines[line_index + 1:end]) + "\n")
                    embedded += 1
        self.assertGreaterEqual(embedded, 4)


class NativeAndCrossPackageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.peer = peer_package()

    def setUp(self):
        self.fixture = self.peer.NativeFixture()
        self.addCleanup(self.fixture.close)
        db = self.fixture.db
        sid = "ses_synthetic_unrelated"
        db.execute("INSERT INTO session VALUES (?,?,?)", (sid, "[]", "{}"))
        db.execute("INSERT INTO event VALUES (?,?,?,?,?,?)",
                   ("unrelated-event", sid, 0, "session.next.created.1", '{"unrelated":true}', "e" * 64))
        db.execute("INSERT INTO event_sequence VALUES (?,?)", (sid, 0))
        db.commit()
        snap = self.fixture.snap()
        self.inventory = {key: snap[key] for key in ("schemaSHA256", "migrationJournalSHA256",
                                                     "nonCredentialTables", "credentials", "pendingInputs",
                                                     "runningScheduledTasks")}
        self.inventory["enabledScheduledTasks"] = snap["enabledSchedules"]
        ids = [row[0] for row in db.execute("SELECT id FROM session ORDER BY id")]
        self.inventory["allSessionIDs"] = ids
        self.inventory["sessionPrefixes"] = {}
        for identity in ids:
            value = self.fixture.fingerprint(identity)
            self.inventory["sessionPrefixes"][identity] = {
                **{k: value[k] for k in ("id", "head", "eventCount", "headEventID", "sealHash", "rawEventsSHA256")},
                "headEventType": value["headType"]}
        counts = dict(db.execute("SELECT aggregate_id,count(*) FROM event GROUP BY aggregate_id"))
        self.inventory["allAggregateHeads"] = [
            {"aggregateID": identity, "head": head, "eventCount": counts[identity]}
            for identity, head in db.execute("SELECT aggregate_id,seq FROM event_sequence ORDER BY aggregate_id")]
        self.facts = copy.deepcopy(self.fixture.binding)

    def test_complete_baseline_preserves_unrelated_sessions_and_database_bytes(self):
        before = self.fixture.path.read_bytes()
        result = D.verify_native_baseline(H, self.fixture.path, self.inventory, self.facts)
        self.assertEqual(result["sessions"], 14)
        self.assertEqual(result["credentials"], 9)
        self.assertIs(result["nativeReviewTerminal"], False)
        self.assertEqual(self.fixture.path.read_bytes(), before)

    def test_unrelated_authority_table_change_is_rejected(self):
        self.fixture.db.execute("UPDATE unrelated_authority SET data=?", (b"changed",))
        self.fixture.db.commit()
        with self.assertRaisesRegex(H.Refusal, "Complete noncredential"):
            D.verify_native_baseline(H, self.fixture.path, self.inventory, self.facts)

    def test_session_roster_is_checked_independently_of_table_hashes(self):
        self.fixture.db.execute("INSERT INTO session VALUES (?,?,?)", ("ses_extra", "[]", "{}"))
        self.fixture.db.commit()
        inventory = copy.deepcopy(self.inventory)
        inventory["nonCredentialTables"]["session"] = self.peer.q.table_digest(self.fixture.db, "session")
        with self.assertRaisesRegex(H.Refusal, "Complete Session roster"):
            D.verify_native_baseline(H, self.fixture.path, inventory, self.facts)

    def test_credentials_must_still_be_original_raw_placeholders(self):
        self.fixture.db.execute("UPDATE credential SET value='enc:v1:synthetic' WHERE id=?", (self.peer.q.CID,))
        self.fixture.db.commit()
        with self.assertRaisesRegex(H.Refusal, "raw credential placeholder"):
            D.verify_native_baseline(H, self.fixture.path, self.inventory, self.facts)

    def test_table_digest_matches_independently_qualified_cold_oracle(self):
        for table in self.inventory["nonCredentialTables"]:
            with self.subTest(table=table):
                self.assertEqual(D.table_digest(self.fixture.db, table),
                                 self.peer.q.table_digest(self.fixture.db, table))

    def documents(self):
        host, binding, _, _, hashes = self.peer.contexts()
        binding.update({"historicalDeltaHost": H.DELTA_HOST, "executionHost": host,
                        "hostRoot": str(H.ROOT), "caseDirectory": str(H.CASE),
                        "case": {"head": H.CASE_HEAD, "tree": H.CASE_TREE},
                        "sourceBoundaryFactsSHA256": H.FACTS_SHA,
                        "materializedSupplement": {"manifestSHA256": "1" * 64},
                        "currentCase": {"head": H.CASE_HEAD}, "sourcePins": {"helperSHA256": "e" * 64},
                        "custodyRecipient": H.custody_recipient_expected()})
        binary = {"path": "/usr/local/bin/synthetic-bun", "bytes": 20, "sha256": "f" * 64, "mode": 0o755}
        mapping, raw, restored, restored_raw = D.transport_documents(
            H, binding, hashes["bindingSHA256"], binary, b"synthetic-observed-installation",
            {"synthetic-files-observed": True}, {"synthetic-native-baseline": True}, "e" * 64)
        hashes.update(transportMapSHA256=H.sha(raw), restorationReadbackSHA256=H.sha(restored_raw))
        return host, binding, mapping, restored, hashes, raw, restored_raw

    def test_actual_driver_documents_satisfy_frozen_cold_launcher(self):
        host, binding, mapping, restored, hashes, *_ = self.documents()
        self.peer.launch.validate_local_proofs(self.peer.custody, host, mapping, binding, restored, hashes)

    def test_map_readback_hash_link_has_no_self_reference(self):
        _, _, mapping, restored, hashes, raw, restored_raw = self.documents()
        self.assertNotIn("restorationReadbackSHA256", mapping)
        self.assertNotIn("transportMapSHA256", mapping)
        self.assertEqual(restored["transportMapSHA256"], H.sha(raw))
        self.assertEqual(hashes["restorationReadbackSHA256"], H.sha(restored_raw))
        self.assertIs(restored["nativeReviewTerminal"], False)

    def test_frozen_launcher_rejects_missing_root_or_nonplaceholder_boundary(self):
        host, binding, mapping, restored, hashes, *_ = self.documents()
        bad_map = copy.deepcopy(mapping); del bad_map["hostRoot"]
        with self.assertRaises(ValueError):
            self.peer.launch.validate_local_proofs(self.peer.custody, host, bad_map, binding, restored, hashes)
        bad_restored = copy.deepcopy(restored); bad_restored["restoredCredentials"]["nonPlaceholderValues"] = 1
        with self.assertRaises(ValueError):
            self.peer.launch.validate_local_proofs(self.peer.custody, host, mapping, binding, bad_restored, hashes)

    def test_historical_step_end_cannot_authorize_current_technical_stop(self):
        request = {"state": "interrupted", "expectedHead": 1, "eventID": "old-terminal",
                   "eventType": "session.next.step.ended.2", "rawDataSHA256": "1" * 64, "reason": "synthetic"}
        with mock.patch.object(H, "regular", return_value=(H.encoded(request), {})):
            with self.assertRaisesRegex(H.Refusal, "actual terminal"):
                D.stop(H, self.facts)



class DiagnosticTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()

    def trace(self):
        value = D.RestoreTrace(self.root / "diagnostic", "a" * 64)
        self.addCleanup(value.close)
        return value

    def test_real_collision_records_metadata_and_preserves_every_target(self):
        trace = self.trace()
        trace("filesystem-preflight-targets")
        first, occupied = self.root / "first", self.root / "PRIVATE-NAME"
        private = b"PRIVATE-CONTENT-MUST-NEVER-BE-LOGGED"
        occupied.write_bytes(private); occupied.chmod(0o600)
        rows = [descriptor(first, b"first", "first"),
                descriptor(occupied, b"expected", "second", 0o600)]
        values = {"synthetic:first": b"first", "synthetic:second": b"expected"}
        with mock.patch.object(H, "ROOT", self.root), mock.patch.object(H, "CASE", self.root / "case"):
            try:
                H.preflight_targets(rows, values, trace)
            except H.Refusal as error:
                report = trace.failure(error)
            else:
                self.fail("Actual conflicting target was accepted")
        self.assertEqual(report["reasonCode"], "preserved-target-conflict")
        self.assertEqual(report["phase"], "filesystem-preflight-targets")
        self.assertFalse(first.exists())
        self.assertEqual(occupied.read_bytes(), private)
        records = [json.loads(line) for line in trace.path.read_bytes().splitlines()]
        collision = next(row for row in records if row["status"] == "target-conflict")
        self.assertEqual(collision["metadata"]["targetPathSHA256"], H.sha(str(occupied).encode()))
        self.assertEqual(collision["metadata"]["actualSHA256"], H.sha(private))
        content = trace.path.read_bytes() + (trace.directory / "failure.json").read_bytes()
        self.assertNotIn(private, content)
        self.assertNotIn(str(occupied).encode(), content)

    def test_exceptions_never_publish_private_arguments_or_subprocess_output(self):
        secret = "PRIVATE-EXCEPTION-SENTINEL"
        errors = [
            ValueError(secret),
            subprocess.CalledProcessError(17, ["synthetic-command", secret], output=secret.encode(), stderr=secret.encode()),
            FileNotFoundError(2, secret, "/private/" + secret),
            KeyError(secret),
        ]
        for error in errors:
            with self.subTest(kind=type(error).__name__):
                result = D.sanitized_failure(error, "filesystem-install-files")
                self.assertNotIn(secret, json.dumps(result))
                self.assertFalse(result["automaticRetryPermitted"])
                self.assertFalse(result["nativeVerdictCreated"])
        result = D.sanitized_failure(errors[1], "filesystem-restore-git")
        self.assertEqual(result["subprocessReturnCode"], 17)
        self.assertEqual(D.sanitized_failure(errors[2], "source-facts")["osErrorNumber"], 2)

    def test_journal_and_failure_are_durable_and_private(self):
        calls = []
        fsync = os.fsync
        def tracked(fd):
            calls.append(os.fstat(fd).st_mode)
            return fsync(fd)
        import stat
        with mock.patch.object(os, "fsync", tracked):
            trace = self.trace()
            trace("native-baseline")
            trace.failure(ValueError("Complete noncredential table baseline differs"))
        self.assertTrue(any(stat.S_ISDIR(mode) for mode in calls))
        self.assertTrue(any(stat.S_ISREG(mode) for mode in calls))
        self.assertEqual(trace.directory.stat().st_mode & 0o777, 0o700)
        self.assertEqual(trace.path.stat().st_mode & 0o777, 0o600)
        report = json.loads((trace.directory / "failure.json").read_bytes())
        self.assertEqual(report["phase"], "native-baseline")
        self.assertEqual(report["reasonCode"], "native-table-baseline-differs")
        self.assertTrue(report["diagnosticOnly"])

    def test_existing_diagnostic_attempt_cannot_be_reopened_or_reset(self):
        trace = self.trace()
        trace("source-archives")
        original = trace.path.read_bytes()
        with self.assertRaises(FileExistsError):
            D.RestoreTrace(trace.directory, "a" * 64)
        self.assertEqual(trace.path.read_bytes(), original)

    def test_unknown_phase_or_detail_payload_is_refused_without_logging_it(self):
        trace = self.trace()
        original = trace.path.read_bytes()
        for phase, details in (("PRIVATE-PHASE", None),
                               ("target-conflict", {"payload": "PRIVATE-DATA"}),
                               ("source-facts", {"payload": "PRIVATE-DATA"})):
            with self.subTest(phase=phase), self.assertRaises(ValueError):
                trace(phase, details)
        self.assertEqual(trace.path.read_bytes(), original)

    def test_failure_artifact_is_retained_before_baseline_and_cleanup(self):
        template = (HERE / "host_workflow_r13.template.yml").read_text()
        capture = template.index("name: Retain redacted restoration diagnostics before cleanup")
        baseline = template.index("name: Persist the restored interrupted baseline")
        cleanup = template.index("name: Close the owner attachment")
        self.assertLess(capture, baseline)
        self.assertLess(capture, cleanup)
        section = template[capture:baseline]
        self.assertIn("if: always() && steps.restore.outcome == 'failure'", section)
        self.assertIn("failure-evidence-r2/", section)
        self.assertNotIn("orchestra.sqlite", section)
        self.assertNotIn("continue-on-error", section)

    def test_source_frame_points_to_qualified_guard_without_exception_text(self):
        namespace = {"__name__": "synthetic_qualified_failure"}
        code = compile("def call_guard():\n    raise ValueError('PRIVATE-GUARD-TEXT')\n",
                       "/synthetic/restore_helper_r13.py", "exec")
        exec(code, namespace)
        try:
            namespace["call_guard"]()
        except ValueError as error:
            result = D.sanitized_failure(error, "filesystem-cohort-readback")
        self.assertEqual(result["sourceFrames"][-1],
                         {"source": "restore_helper_r13.py", "function": "call_guard", "line": 2})
        self.assertNotIn("PRIVATE-GUARD-TEXT", json.dumps(result))


class RecipientTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.transport = self.root / "operator/transport-r13"
        self.transport.mkdir(parents=True, mode=0o700)
        self.recipient = b"age1" + b"q" * 58 + b"\n"
        self.source = self.transport / "recipient.agepub"
        self.source.write_bytes(self.recipient); self.source.chmod(0o400)
        self.addCleanup(mock.patch.stopall)
        mock.patch.multiple(H, ROOT=self.root, TRANSPORT=self.transport,
                            CUSTODY_RECIPIENT_BYTES=len(self.recipient),
                            CUSTODY_RECIPIENT_SHA=H.sha(self.recipient)).start()
        self.binding = {"custodyRecipient": H.custody_recipient_expected()}

    def test_exact_existing_public_recipient_is_read_before_any_destination_write(self):
        raw = D.read_custody_recipient(H, self.binding)
        self.assertEqual(raw, self.recipient)
        target = self.root / "operator/recipient.agepub"
        self.assertFalse(target.exists())
        H.write_new(target, raw, 0o400, self.root)
        self.assertEqual(H.verify_custody_recipient(self.binding), self.binding["custodyRecipient"])

    def test_missing_or_changed_public_input_is_refused_without_installation(self):
        self.source.unlink()
        with self.assertRaises(FileNotFoundError):
            D.read_custody_recipient(H, self.binding)
        self.source.write_bytes(b"PRIVATE-WRONG-RECIPIENT"); self.source.chmod(0o400)
        with self.assertRaises(H.Refusal):
            D.read_custody_recipient(H, self.binding)
        self.assertFalse((self.root / "operator/recipient.agepub").exists())
        self.assertFalse((self.transport / "restore-attempt.json").exists())

    def test_recipient_mode_pin_and_occupied_canonical_namespace_are_refused(self):
        self.source.chmod(0o600)
        with self.assertRaisesRegex(H.Refusal, "Uploaded public custody recipient"):
            D.read_custody_recipient(H, self.binding)
        self.source.chmod(0o400)
        target = self.root / "operator/recipient.agepub"; target.write_bytes(self.recipient); target.chmod(0o400)
        with self.assertRaisesRegex(H.Refusal, "already present"):
            D.read_custody_recipient(H, self.binding)
        self.assertEqual(target.read_bytes(), self.recipient)

    def test_public_recipient_cannot_be_replaced_by_a_new_well_formed_key(self):
        changed = b"age1" + b"p" * 58 + b"\n"
        self.source.chmod(0o600); self.source.write_bytes(changed); self.source.chmod(0o400)
        with self.assertRaisesRegex(H.Refusal, "Uploaded public custody recipient"):
            D.read_custody_recipient(H, self.binding)
        altered_binding = copy.deepcopy(self.binding)
        altered_binding["custodyRecipient"]["sha256"] = H.sha(changed)
        with self.assertRaisesRegex(H.Refusal, "Original public custody recipient pin"):
            D.read_custody_recipient(H, altered_binding)

if __name__ == "__main__":
    unittest.main(verbosity=2)
