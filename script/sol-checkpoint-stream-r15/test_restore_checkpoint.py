#!/usr/bin/env python3
"""Hosted encrypted fixtures for streamed d327 recovery."""
import argparse
from contextlib import closing
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import unittest
import uuid
import zipfile

import restore_checkpoint as streaming


class StreamingCheckpointTests(unittest.TestCase):
    def setUp(self):
        self.private = tempfile.TemporaryDirectory()
        self.addCleanup(self.private.cleanup)
        self.root = Path(self.private.name).resolve()
        self.original = streaming.exact_d327(ORIGINAL)
        self.identity = self.root / 'fixture.agekey'
        subprocess.run(['age-keygen', '-o', str(self.identity)], capture_output=True, check=True, timeout=15)
        self.recipient = subprocess.check_output(['age-keygen', '-y', str(self.identity)], timeout=15).decode().strip()
        self.native = self.root / 'live-orchestra.sqlite'
        self.authoring = self.root / 'live-authoring.sqlite3'
        self.output = self.root / 'restored'
        self.output.mkdir(mode=0o700)
        with closing(sqlite3.connect(self.native)) as db:
            db.executescript("""
                CREATE TABLE session(id TEXT PRIMARY KEY);
                CREATE TABLE event(id TEXT PRIMARY KEY, aggregate_id TEXT, seq INTEGER, type TEXT, data TEXT);
                CREATE TABLE event_sequence(aggregate_id TEXT PRIMARY KEY, seq INTEGER);
                CREATE TABLE session_input(id TEXT, promoted_seq INTEGER);
                CREATE TABLE credential(id TEXT PRIMARY KEY, value TEXT);
                CREATE TABLE account(id TEXT, access_token TEXT, refresh_token TEXT, token_expiry INTEGER);
                INSERT INTO session VALUES('fixture-session');
                INSERT INTO event VALUES('fixture-event', 'fixture-session', 1, 'fixture.valid', '{"fixture":true}');
                INSERT INTO event_sequence VALUES('fixture-session', 1);
                INSERT INTO credential VALUES('fixture-credential', 'SYNTHETIC-CREDENTIAL-SENTINEL');
                INSERT INTO account VALUES('fixture-account', 'SYNTHETIC-ACCESS', 'SYNTHETIC-REFRESH', 72);
            """)
            db.commit()
        with closing(sqlite3.connect(self.authoring)) as db:
            db.executescript("""
                CREATE TABLE documents(id TEXT, content TEXT);
                CREATE TABLE versions(id TEXT, content TEXT);
                CREATE TABLE scopes(id TEXT, content TEXT);
                INSERT INTO documents VALUES('fixture-document', 'document bytes');
                INSERT INTO versions VALUES('fixture-version', 'version bytes');
                INSERT INTO scopes VALUES('fixture-scope', 'scope bytes');
            """)
            db.commit()
        self.receipt = self.original.save(self.native, self.authoring, self.root, self.recipient,
                                          'fixture-session', 'interrupted')
        self.checkpoint = self.root / self.receipt['checkpointFile']
        self.receipt_path = self.checkpoint.with_suffix('.receipt.json')

    def run_restore(self, *, operation='restore', checkpoint=None, receipt=None, identity=None):
        command = ['python3', str(Path(streaming.__file__).resolve()), operation,
                   '--original-operator', str(ORIGINAL), '--work-directory', str(self.output),
                   '--checkpoint', str(checkpoint or self.checkpoint), '--receipt', str(receipt or self.receipt_path),
                   '--identity-file', str(identity or self.identity),
                   '--provenance-output', str(self.output / 'provenance.json')]
        if operation == 'restore':
            command.extend(('--output', str(self.output / 'orchestra.sqlite'),
                            '--authoring-output', str(self.output / 'authoring.sqlite3')))
        return subprocess.run(command, capture_output=True, timeout=45)

    def assert_refused(self, result):
        self.assertEqual(result.returncode, 2)
        self.assertFalse(result.stdout)
        self.assertFalse(json.loads(result.stderr)['ok'])
        self.assertNotIn(b'SYNTHETIC-', result.stderr)
        self.assertFalse((self.output / 'orchestra.sqlite').exists())
        self.assertFalse((self.output / 'authoring.sqlite3').exists())
        self.assertFalse((self.output / 'provenance.json').exists())
        self.assertFalse(list(self.output.glob('.stream-checkpoint-*')))

    def modified_checkpoint(self, change):
        plaintext = self.original.age(['--decrypt', '--identity', str(self.identity)], self.checkpoint.read_bytes())
        with zipfile.ZipFile(io.BytesIO(plaintext)) as archive:
            entries = {name: archive.read(name) for name in archive.namelist()}
        change(entries)
        new = io.BytesIO()
        with zipfile.ZipFile(new, 'w', compression=zipfile.ZIP_STORED) as archive:
            for name, data in entries.items():
                archive.writestr(name, data)
        raw = self.original.age(['--encrypt', '--recipient', self.recipient], new.getvalue())
        checkpoint_id = uuid.uuid4().hex
        checkpoint = self.root / f'checkpoint-{checkpoint_id}.age'
        receipt = checkpoint.with_suffix('.receipt.json')
        self.original.write_new(checkpoint, raw)
        self.original.write_new(receipt, self.original.encode(dict(self.receipt, checkpointID=checkpoint_id,
            checkpointFile=checkpoint.name, ciphertextBytes=len(raw), ciphertextSHA256=self.original.digest(raw))) + b'\n')
        return checkpoint, receipt

    def test_streaming_verify_matches_qualified_original(self):
        baseline = self.original.verify(self.checkpoint, self.receipt_path, self.identity)
        result = self.run_restore(operation='verify')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {'ok': True, **baseline})
        provenance = json.loads((self.output / 'provenance.json').read_bytes())
        self.assertEqual(provenance['originalOperatorSHA256'], streaming.D327_SOURCE_SHA256)
        self.assertEqual(provenance['originalAgeTimeoutSeconds'], 120)
        self.assertEqual(provenance['operation'], 'verify')
        self.assertTrue(provenance['databaseOpenedReadOnly'])
        self.assertEqual(list(self.output.iterdir()), [self.output / 'provenance.json'])

    def test_streaming_restore_matches_original_pair_byte_for_byte(self):
        expected_native = self.root / 'expected-orchestra.sqlite'
        expected_authoring = self.root / 'expected-authoring.sqlite3'
        baseline = self.original.restore(self.checkpoint, self.receipt_path, self.identity, expected_native, expected_authoring)
        result = self.run_restore()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {'ok': True, **baseline})
        for target, expected in (('orchestra.sqlite', expected_native), ('authoring.sqlite3', expected_authoring)):
            self.assertEqual((self.output / target).read_bytes(), expected.read_bytes())
            self.assertEqual((self.output / target).stat().st_mode & 0o777, 0o600)
        with closing(sqlite3.connect((self.output / 'orchestra.sqlite').as_uri() + '?mode=ro', uri=True)) as db:
            self.assertEqual(db.execute('SELECT * FROM credential').fetchall(), [('fixture-credential', '{}')])
            self.assertEqual(db.execute('SELECT seq FROM event_sequence').fetchone(), (1,))

    def test_modified_ciphertext_refused_before_plaintext_publication(self):
        raw = self.checkpoint.read_bytes()
        self.checkpoint.write_bytes(bytes([raw[0] ^ 1]) + raw[1:])
        self.assert_refused(self.run_restore())

    def test_wrong_age_identity_refused(self):
        another = self.root / 'other.agekey'
        subprocess.run(['age-keygen', '-o', str(another)], capture_output=True, check=True, timeout=15)
        self.assert_refused(self.run_restore(identity=another))
        another.chmod(0o644)
        self.assert_refused(self.run_restore(identity=another))

    def test_encrypted_manifest_cannot_create_native_verdict(self):
        def modify(entries):
            manifest = json.loads(entries['manifest.json'])
            manifest['nativeVerdict'] = 'APPROVE'
            entries['manifest.json'] = self.original.encode(manifest)
        checkpoint, receipt = self.modified_checkpoint(modify)
        self.assert_refused(self.run_restore(checkpoint=checkpoint, receipt=receipt))

    def test_encrypted_credential_or_native_history_tampering_refused(self):
        for statement in ("UPDATE credential SET value='SYNTHETIC-UNREDACTED'", "UPDATE event SET data='{\"changed\":true}'"):
            with self.subTest(statement=statement):
                def modify(entries):
                    image = self.root / 'tampered.sqlite'
                    image.write_bytes(entries['orchestra.sqlite'])
                    with closing(sqlite3.connect(image)) as db:
                        db.execute(statement)
                        db.commit()
                    raw = image.read_bytes()
                    manifest = json.loads(entries['manifest.json'])
                    manifest.update(sqliteSHA256=self.original.digest(raw), sqliteBytes=len(raw))
                    entries.update({'orchestra.sqlite': raw, 'manifest.json': self.original.encode(manifest)})
                checkpoint, receipt = self.modified_checkpoint(modify)
                self.assert_refused(self.run_restore(checkpoint=checkpoint, receipt=receipt))

    def test_existing_pair_destination_is_preserved(self):
        retained = self.output / 'authoring.sqlite3'
        retained.write_bytes(b'private existing target')
        result = self.run_restore()
        self.assertEqual(result.returncode, 2)
        self.assertEqual(retained.read_bytes(), b'private existing target')
        self.assertFalse((self.output / 'orchestra.sqlite').exists())
        self.assertFalse((self.output / 'provenance.json').exists())


class RecordOutcomes(unittest.TextTestResult):
    def startTest(self, case):
        super().startTest(case)
        self.outcomes[case.id()] = 'PASS'

    def addFailure(self, case, error):
        self.outcomes[case.id()] = 'FAIL'
        super().addFailure(case, error)

    def addError(self, case, error):
        self.outcomes[case.id()] = 'ERROR'
        super().addError(case, error)

    def addSkip(self, case, reason):
        self.outcomes[case.id()] = 'SKIP'
        super().addSkip(case, reason)

    def addSubTest(self, case, subtest, error):
        if error is not None:
            self.outcomes[case.id()] = 'FAIL' if issubclass(error[0], case.failureException) else 'ERROR'
        super().addSubTest(case, subtest, error)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--original', type=Path, required=True)
    cli.add_argument('--evidence', type=Path, required=True)
    cli.add_argument('--expected-tests', type=int, required=True)
    args = cli.parse_args()
    global ORIGINAL
    ORIGINAL = args.original
    tests = unittest.defaultTestLoader.loadTestsFromTestCase(StreamingCheckpointTests)
    discovered = tests.countTestCases()
    output = io.StringIO()
    outcomes = {}

    def record(*result_args, **result_kwargs):
        result = RecordOutcomes(*result_args, **result_kwargs)
        result.outcomes = outcomes
        return result

    result = unittest.TextTestRunner(stream=output, resultclass=record, verbosity=2).run(tests)
    log = output.getvalue()
    ok = result.wasSuccessful() and discovered == result.testsRun == args.expected_tests and all(
        state == 'PASS' for state in outcomes.values())
    counts = {state: list(outcomes.values()).count(state) for state in sorted(set(outcomes.values()))}
    (args.evidence / 'tests.log').write_text(log)
    (args.evidence / 'test-results.json').write_text(json.dumps({'schema': 'sol-r13-unittest-results',
        'expectedTests': args.expected_tests, 'discoveredTests': discovered, 'testsRun': result.testsRun,
        'failures': [case.id() for case, _ in result.failures], 'errors': [case.id() for case, _ in result.errors],
        'skipped': [case.id() for case, _ in result.skipped],
        'expectedFailures': [case.id() for case, _ in result.expectedFailures],
        'unexpectedSuccesses': [case.id() for case in result.unexpectedSuccesses],
        'successful': ok}) + '\n')
    (args.evidence / 'test-outcomes.json').write_text(json.dumps({'schema': 'sol-checkpoint-stream-test-outcomes-r15',
        'counts': counts, 'tests': outcomes}, sort_keys=True) + '\n')
    print(log, end='')
    return 0 if ok else 1


if __name__ == '__main__':
    os.umask(0o077)
    raise SystemExit(main())
