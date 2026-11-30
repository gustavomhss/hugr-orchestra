"""Run on Linux GitHub Actions with Python 3.11+ and age installed."""

import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).with_name("sol-native-checkpoint.py")
SPEC = importlib.util.spec_from_file_location("sol_native_checkpoint", SCRIPT)
CHECKPOINT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECKPOINT)


@unittest.skipUnless(os.environ.get("GITHUB_ACTIONS") == "true", "repository tests run on GitHub Actions only")
class CheckpointTest(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(shutil.which("age"), "install age in the Actions job")
        self.assertIsNotNone(shutil.which("age-keygen"), "install age-keygen in the Actions job")
        self.temp = None if hasattr(self, "fixture_root") else tempfile.TemporaryDirectory()
        self.root = CHECKPOINT.existing_directory(self.fixture_root, private=True) if self.temp is None else Path(self.temp.name)
        self.destination = self.root / "encrypted"
        self.destination.mkdir(mode=0o700)
        self.identity = self.root / "fixture.agekey"
        subprocess.run(["age-keygen", "-o", str(self.identity)], capture_output=True, check=True)
        self.identity.chmod(0o600)
        self.recipient = subprocess.run(["age-keygen", "-y", str(self.identity)], capture_output=True, check=True).stdout.decode().strip()
        self.database = self.root / "source.sqlite"
        self.source = sqlite3.connect(self.database)
        self.source.execute("PRAGMA journal_mode=WAL")
        self.source.execute("PRAGMA wal_autocheckpoint=0")
        # Use the real pinned schema for identity, credentials and native evidence, not a second schema model.
        schema = (SCRIPT.parent.parent / "packages/core/src/database/schema.gen.ts").read_text()
        for table in ("project", "session", "event_sequence", "event", "credential", "account", "control_account", "account_state", "session_share"):
            statement = re.search(r"CREATE TABLE \\`" + re.escape(table) + r"\\` \(.*?\n        \);", schema, re.DOTALL)
            self.assertIsNotNone(statement, f"missing real schema table: {table}")
            self.source.execute(statement.group(0).replace("\\`", "`"))
        self.source.executescript("""
            CREATE TABLE required_credential_link(id TEXT PRIMARY KEY, credential_id TEXT NOT NULL REFERENCES credential(id));
            INSERT INTO project(id, worktree, time_created, time_updated, sandboxes) VALUES ('project_fixture', '/private/worktree', 1, 1, '[]');
            INSERT INTO session(id, project_id, slug, directory, title, version, time_created, time_updated) VALUES ('ses_fixture', 'project_fixture', 'fixture', '/private/worktree', 'Private session', '1', 1, 1);
            INSERT INTO event_sequence VALUES ('ses_fixture', 2, 'old-executor');
            INSERT INTO event VALUES ('evt_one', 'ses_fixture', 1, 'session.created', '{"private":"PRIVATE_CARD_SENTINEL"}', NULL, NULL, NULL);
            INSERT INTO event VALUES ('evt_two', 'ses_fixture', 2, 'maestro.validation.recorded', '{"outcome":"VALID","workCard":"unaltered card bytes"}', NULL, NULL, NULL);
            INSERT INTO credential(id, integration_id, label, value, time_created, time_updated) VALUES ('cred_fixture', 'xai', 'Retained label', 'CREDENTIAL_SENTINEL', 1, 1);
            INSERT INTO account(id, email, url, access_token, refresh_token, token_expiry, time_created, time_updated) VALUES ('account_fixture', 'fixture@example.invalid', 'https://example.invalid', 'ACCESS_SENTINEL', 'REFRESH_SENTINEL', 100, 1, 1);
            INSERT INTO control_account(email, url, access_token, refresh_token, token_expiry, active, time_created, time_updated) VALUES ('fixture@example.invalid', 'https://example.invalid', 'CONTROL_SENTINEL', 'CONTROL_REFRESH_SENTINEL', 100, 1, 1, 1);
            INSERT INTO account_state(id, active_account_id, active_org_id) VALUES (1, 'account_fixture', 'org_fixture');
            INSERT INTO session_share(session_id, id, secret, url, time_created, time_updated) VALUES ('ses_fixture', 'share_fixture', 'SHARE_SENTINEL', 'https://example.invalid/shared', 1, 1);
            INSERT INTO required_credential_link VALUES ('link_fixture', 'cred_fixture');
        """)
        self.source.commit()
        self.authoring_database = self.root / "authoring.sqlite3"
        self.authoring = sqlite3.connect(self.authoring_database)
        self.authoring.execute("PRAGMA journal_mode=WAL")
        self.authoring.execute("PRAGMA wal_autocheckpoint=0")
        self.authoring.executescript("""
            CREATE TABLE documents(workspace TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(workspace,id));
            CREATE TABLE versions(workspace TEXT, document_id TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(workspace,id));
            CREATE TABLE scopes(workspace TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(workspace,id));
            INSERT INTO documents VALUES ('workspace_fixture', 'document_fixture', '{"active":true,"activeVersionId":"version_fixture"}');
            INSERT INTO versions VALUES ('workspace_fixture', 'document_fixture', 'version_fixture', '{"workflowId":"document_fixture","private":"PRIVATE_RELAY_SENTINEL"}');
            INSERT INTO scopes VALUES ('workspace_fixture', 'scope_fixture', '{"name":"native qualification"}');
        """)
        self.authoring.commit()

    def tearDown(self):
        self.source.close()
        self.authoring.close()
        if self.temp is not None:
            self.temp.cleanup()

    def save(self):
        receipt = CHECKPOINT.save(self.database, self.authoring_database, self.destination, self.recipient, "ses_fixture", "interrupted")
        checkpoint = self.destination / receipt["checkpointFile"]
        receipt_path = checkpoint.with_suffix(".receipt.json")
        return receipt, checkpoint, receipt_path

    def test_roundtrip_preserves_both_databases_and_identity_with_credentials_removed(self):
        original_events = list(self.source.execute("SELECT * FROM event ORDER BY seq"))
        receipt, checkpoint, receipt_path = self.save()
        verified = CHECKPOINT.verify(checkpoint, receipt_path, self.identity)
        self.assertTrue(verified["decryptedReadback"])
        self.assertFalse(verified["qualificationReceipt"])
        self.assertNotIn("ses_fixture", receipt_path.read_text())
        self.assertNotIn("PRIVATE_CARD_SENTINEL", receipt_path.read_text())
        self.assertNotIn(b"PRIVATE_CARD_SENTINEL", checkpoint.read_bytes())
        self.assertNotIn(b"PRIVATE_RELAY_SENTINEL", checkpoint.read_bytes())
        self.assertEqual({path.suffix for path in self.destination.iterdir()}, {".age", ".json"})
        output = self.root / "restored.sqlite"
        authoring_output = self.root / "restored-authoring.sqlite3"
        restored = CHECKPOINT.restore(checkpoint, receipt_path, self.identity, output, authoring_output)
        self.assertFalse(restored["providerExecutionStarted"])
        with sqlite3.connect(output) as connection:
            self.assertEqual(list(connection.execute("SELECT * FROM event ORDER BY seq")), original_events)
            self.assertEqual(connection.execute("SELECT seq, owner_id FROM event_sequence").fetchone(), (2, "old-executor"))
            self.assertEqual(connection.execute("SELECT id, integration_id, label, value FROM credential").fetchone(), ("cred_fixture", "xai", "Retained label", "{}"))
            self.assertEqual(connection.execute("SELECT id, credential_id FROM required_credential_link").fetchone(), ("link_fixture", "cred_fixture"))
            self.assertEqual(connection.execute("SELECT active_account_id, active_org_id FROM account_state").fetchone(), ("account_fixture", "org_fixture"))
            self.assertEqual(connection.execute("SELECT id, email, access_token, refresh_token, token_expiry FROM account").fetchone(), ("account_fixture", "fixture@example.invalid", "", "", 0))
            self.assertEqual(connection.execute("SELECT secret FROM session_share").fetchone(), ("",))
            self.assertFalse(list(connection.execute("PRAGMA foreign_key_check")))
        with sqlite3.connect(authoring_output) as connection:
            for table in ("documents", "versions", "scopes"):
                self.assertEqual(list(connection.execute(f'SELECT * FROM "{table}" ORDER BY rowid')), list(self.authoring.execute(f'SELECT * FROM "{table}" ORDER BY rowid')))
        self.assertEqual(self.source.execute("SELECT value FROM credential").fetchone()[0], "CREDENTIAL_SENTINEL")
        self.assertEqual(list(self.source.execute("SELECT * FROM event ORDER BY seq")), original_events)
        self.assertEqual(output.stat().st_mode & 0o777, 0o600)
        self.assertEqual(authoring_output.stat().st_mode & 0o777, 0o600)
        self.assertEqual(output.read_bytes()[18:20], b"\x01\x01")
        self.assertEqual(authoring_output.read_bytes()[18:20], b"\x01\x01")

    def test_backup_contains_committed_wal_and_excludes_uncommitted_transaction(self):
        self.source.execute("BEGIN IMMEDIATE")
        self.source.execute("INSERT INTO event VALUES ('evt_uncommitted', 'ses_fixture', 3, 'test.pending', '{}', NULL, NULL, NULL)")
        self.source.execute("UPDATE event_sequence SET seq = 3")
        _receipt, checkpoint, receipt_path = self.save()
        _public, manifest, image, _authoring = CHECKPOINT.readback(checkpoint, receipt_path, self.identity)
        self.assertEqual(manifest["lastSequence"], 2)
        self.assertEqual(image[18:20], b"\x01\x01")
        with sqlite3.connect(":memory:") as connection:
            connection.deserialize(image)
            self.assertEqual(connection.execute("SELECT count(*) FROM event").fetchone()[0], 2)
        self.source.rollback()

    def test_source_commits_during_copy_processing_preserve_the_acquired_pair(self):
        original_events = list(self.source.execute("SELECT * FROM event ORDER BY seq"))
        original_scopes = list(self.authoring.execute("SELECT * FROM scopes ORDER BY rowid"))
        original_hash = CHECKPOINT.table_hash
        committed = False

        def commit_after_acquisition(connection, table):
            nonlocal committed
            if not committed:
                committed = True
                self.source.execute("INSERT INTO event VALUES ('evt_after_acquisition', 'ses_fixture', 3, 'test.later', '{}', NULL, NULL, NULL)")
                self.source.execute("UPDATE event_sequence SET seq = 3")
                self.source.commit()
                self.authoring.execute("UPDATE scopes SET body = ?", ('{"name":"later source state"}',))
                self.authoring.commit()
            return original_hash(connection, table)

        # Coordinate real source commits at the first expensive processing step;
        # the actual SQLite backup, age encryption and restore remain in use.
        with patch.object(CHECKPOINT, "table_hash", side_effect=commit_after_acquisition):
            _receipt, checkpoint, receipt_path = self.save()
        self.assertTrue(committed)
        _public, manifest, image, authoring = CHECKPOINT.readback(checkpoint, receipt_path, self.identity)
        self.assertEqual(manifest["pairedAcquisition"], "no-committed-source-change-during-acquisition")
        self.assertEqual(manifest["lastSequence"], 2)
        with sqlite3.connect(":memory:") as connection:
            connection.deserialize(image)
            self.assertEqual(list(connection.execute("SELECT * FROM event ORDER BY seq")), original_events)
        with sqlite3.connect(":memory:") as connection:
            connection.deserialize(authoring)
            self.assertEqual(list(connection.execute("SELECT * FROM scopes ORDER BY rowid")), original_scopes)
        self.assertEqual(self.source.execute("SELECT seq FROM event_sequence").fetchone()[0], 3)
        self.assertEqual(self.source.execute("SELECT value FROM credential").fetchone()[0], "CREDENTIAL_SENTINEL")
        self.assertEqual(self.authoring.execute("SELECT body FROM scopes").fetchone()[0], '{"name":"later source state"}')

    def assert_committed_source_change_during_acquisition_is_refused(self, changed):
        original_copy = CHECKPOINT.copy_database
        acquired = []

        def commit_between_copies(database):
            copy = original_copy(database)
            acquired.append(copy)
            if len(acquired) == 1:
                if changed == "native":
                    self.source.execute("INSERT INTO event VALUES ('evt_during_acquisition', 'ses_fixture', 3, 'test.concurrent', '{}', NULL, NULL, NULL)")
                    self.source.execute("UPDATE event_sequence SET seq = 3")
                    self.source.commit()
                else:
                    self.authoring.execute("UPDATE scopes SET body = ?", ('{"name":"concurrent source state"}',))
                    self.authoring.commit()
            return copy

        with patch.object(CHECKPOINT, "copy_database", side_effect=commit_between_copies):
            with self.assertRaisesRegex(CHECKPOINT.CheckpointError, "database changed during paired acquisition"):
                self.save()
        self.assertEqual(len(acquired), 2)
        for copy in acquired:
            with self.assertRaises(sqlite3.ProgrammingError):
                copy.execute("SELECT 1")
        self.assertFalse(list(self.destination.iterdir()))

    def test_native_commit_between_database_copies_refuses_checkpoint(self):
        self.assert_committed_source_change_during_acquisition_is_refused("native")
        self.assertEqual(self.source.execute("SELECT seq FROM event_sequence").fetchone()[0], 3)

    def test_authoring_commit_between_database_copies_refuses_checkpoint(self):
        self.assert_committed_source_change_during_acquisition_is_refused("authoring")
        self.assertEqual(self.authoring.execute("SELECT body FROM scopes").fetchone()[0], '{"name":"concurrent source state"}')

    def test_modified_ciphertext_with_recomputed_public_hash_is_rejected(self):
        receipt, checkpoint, receipt_path = self.save()
        content = bytearray(checkpoint.read_bytes())
        content[-1] ^= 1
        checkpoint.write_bytes(content)
        receipt["ciphertextSHA256"] = CHECKPOINT.digest(content)
        receipt_path.write_text(json.dumps(receipt))
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.verify(checkpoint, receipt_path, self.identity)

    def test_wrong_identity_is_rejected(self):
        _receipt, checkpoint, receipt_path = self.save()
        wrong = self.root / "wrong.agekey"
        subprocess.run(["age-keygen", "-o", str(wrong)], capture_output=True, check=True)
        wrong.chmod(0o600)
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.verify(checkpoint, receipt_path, wrong)

    def test_no_export_without_existing_destination_and_recipient(self):
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.save(self.database, self.authoring_database, self.root / "absent", self.recipient, "ses_fixture", "running")
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.save(self.database, self.authoring_database, self.destination, "", "ses_fixture", "running")
        self.assertFalse(list(self.destination.iterdir()))

    def test_missing_session_does_not_create_a_substitute(self):
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.save(self.database, self.authoring_database, self.destination, self.recipient, "ses_missing", "running")
        self.assertEqual(self.source.execute("SELECT count(*) FROM session").fetchone()[0], 1)
        self.assertFalse(list(self.destination.iterdir()))

    def test_missing_authoring_database_refuses_incomplete_recovery(self):
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.save(self.database, self.root / "missing.sqlite3", self.destination, self.recipient, "ses_fixture", "running")
        self.assertFalse(list(self.destination.iterdir()))

    def test_existing_output_and_public_restore_directory_are_refused(self):
        _receipt, checkpoint, receipt_path = self.save()
        output = self.root / "existing.sqlite"
        output.write_bytes(b"do not replace")
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.restore(checkpoint, receipt_path, self.identity, output, self.root / "restored-authoring.sqlite3")
        self.assertEqual(output.read_bytes(), b"do not replace")
        public = self.root / "public"
        public.mkdir(mode=0o755)
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.restore(checkpoint, receipt_path, self.identity, public / "restored.sqlite", public / "restored-authoring.sqlite3")

    def test_unexpected_receipt_payload_is_not_printed(self):
        receipt, checkpoint, receipt_path = self.save()
        receipt["privatePayload"] = "DO_NOT_PRINT_SENTINEL"
        receipt_path.write_text(json.dumps(receipt))
        result = subprocess.run([shutil.which("python3"), str(SCRIPT), "verify", "--checkpoint", str(checkpoint), "--receipt", str(receipt_path), "--identity-file", str(self.identity)], capture_output=True, check=False)
        self.assertEqual(result.returncode, 2)
        self.assertNotIn(b"DO_NOT_PRINT_SENTINEL", result.stdout + result.stderr)

    def test_known_receipt_flags_cannot_carry_private_output(self):
        receipt, checkpoint, receipt_path = self.save()
        for field in ("ciphertextReadback", "decryptedReadback"):
            with self.subTest(field=field):
                receipt_path.write_text(json.dumps({**receipt, field: "KNOWN_FIELD_PRIVATE_SENTINEL"}))
                result = subprocess.run([shutil.which("python3"), str(SCRIPT), "verify", "--checkpoint", str(checkpoint), "--receipt", str(receipt_path), "--identity-file", str(self.identity)], capture_output=True, check=False)
                self.assertEqual(result.returncode, 2)
                self.assertNotIn(b"KNOWN_FIELD_PRIVATE_SENTINEL", result.stdout + result.stderr)

    def test_ancestor_symlink_cannot_restore_plaintext_inside_git(self):
        _receipt, checkpoint, receipt_path = self.save()
        repository = self.root / "checkout"
        repository.mkdir(mode=0o700)
        (repository / ".git").mkdir(mode=0o700)
        nested = repository / "private"
        nested.mkdir(mode=0o700)
        (nested / "child").mkdir(mode=0o700)
        alias = self.root / "outside-alias"
        alias.symlink_to(nested, target_is_directory=True)
        output = alias / "child" / "restored.sqlite"
        with self.assertRaises(CHECKPOINT.CheckpointError):
            CHECKPOINT.restore(checkpoint, receipt_path, self.identity, output, self.root / "restored-authoring.sqlite3")
        self.assertFalse(output.exists())
        self.assertFalse((self.root / "restored-authoring.sqlite3").exists())


def write_fixture(directory):
    """Create only synthetic CI inputs; the ephemeral identity stays in the supplied private directory."""
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise RuntimeError("fixture identities may be generated only in GitHub Actions")
    fixture = CheckpointTest("test_roundtrip_preserves_both_databases_and_identity_with_credentials_removed")
    fixture.fixture_root = Path(directory)
    fixture.setUp()
    try:
        return {
            "database": str(fixture.database),
            "authoringDatabase": str(fixture.authoring_database),
            "destination": str(fixture.destination),
            "identityFile": str(fixture.identity),
            "recipient": fixture.recipient,
            "sessionID": "ses_fixture",
        }
    finally:
        fixture.source.close()
        fixture.authoring.close()


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--write-fixture":
        print(json.dumps(write_fixture(sys.argv[2]), separators=(",", ":")))
    else:
        unittest.main()
