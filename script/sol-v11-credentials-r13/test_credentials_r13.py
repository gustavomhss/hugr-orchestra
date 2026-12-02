"""Synthetic Linux tests. No private snapshot, auth key, provider or live host is used."""
import copy
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import time
import types
import unittest
from unittest import mock

import credential_cold_remote_r13 as cold
import credential_cold_owner_r13 as owner
import custody_common_r11 as custody
import launch_custody_r13 as launch
import next_host_preflight_r13 as prestart
import qualified_credential_r12 as q
import transport_contract_r13 as t


def H(value):
    return hashlib.sha256(value.encode() if isinstance(value, str) else value).hexdigest()


def contexts():
    """Synthetic proof-shaped objects; their hashes are fixture oracles, not real evidence."""
    host = {'runID': 900000000001, 'jobID': 900000000002, 'attempt': 1,
            'workflowSource': '1' * 40, 'branch': 'sol-v10-transport'}
    rows = []
    heads = {t.SESSION: 8000, **t.HISTORICAL_CHILDREN,
             **{'ses_synthetic_review_' + str(index): 0 for index in range(9)}}
    for sid, head in heads.items():
        rows.append({'id': sid, 'head': head, 'eventCount': head + 1, 'headEventID': 'synthetic-' + sid,
                     'rawEventsSHA256': H(sid), 'encoding': 'canonical-json-array-id-seq-type-raw-data-lf',
                     'sealHash': H('seal-' + sid), 'headRawDataSHA256': H('data-' + sid),
                     'headType': 'session.next.tool.progress.1' if sid == t.SESSION else 'session.next.created.1'})
    descriptor = lambda path: {'path': path, 'bytes': 10, 'sha256': '2' * 64, 'mode': 0o600}
    hosted = {'required': True, 'worktree': t.CASE, 'receiptDirectory': str(t.ROOT / 'hosted-review-receipts'),
              'publicKey': descriptor(str(t.ROOT / 'operator/hosted-review-public-key')),
              'envelopes': [descriptor(str(t.ROOT / 'hosted-review-receipts/synthetic.json'))],
              'env': {'ORCHESTRA_REVIEW_CI_REQUIRED': '1', 'ORCHESTRA_REVIEW_CI_WORKTREE': t.CASE,
                      'ORCHESTRA_REVIEW_CI_DIRECTORY': str(t.ROOT / 'hosted-review-receipts'),
                      'ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE': '/dev/null',
                      'ORCHESTRA_REVIEW_CI_GUARD_BASE': 'd9785b747627c52e97b7647e94872973fb840c80'}}
    cp = {'checkpointID': '3' * 32, 'ciphertextSHA256': '4' * 64, 'ciphertextBytes': 500,
          'receiptSHA256': '5' * 64, 'artifactZIP': {'artifactID': 9001, 'bytes': 600, 'sha256': '6' * 64},
          'pairedFiles': {'orchestra.sqlite': {'bytes': 100, 'sha256': '7' * 64},
                          'authoring.sqlite3': {'bytes': 100, 'sha256': '8' * 64}}}
    binding = {'schema': 'sol-transport-recovery-binding-r13', 'sourceHost': copy.deepcopy(t.SOURCE_HOST),
               'parentSessionID': t.SESSION, 'projectID': t.PROJECT, 'runtime': copy.deepcopy(t.RUNTIME),
               'boundary': {'sessions': rows, 'nativeInputsPending': 0},
               'currentPolicy': {'event': copy.deepcopy(t.PERMISSION_EVENT),
                                 'rules': [{'permission': 'edit', 'pattern': 'synthetic-' + str(i), 'action': 'allow'} for i in range(13)]},
               'nativeEvidence': [{'sessionID': t.SESSION, 'id': 'synthetic-evidence', 'seq': 8000,
                                   'type': 'session.next.tool.progress.1', 'rawDataSHA256': '9' * 64}],
               'hostedReview': hosted, 'sourceDatabaseInventorySHA256': t.SOURCE_INVENTORY_SHA256,
               'pairedCheckpoint': cp, 'configuration': {'sha256': 'a' * 64}}
    hashes = {'bindingSHA256': 'b' * 64, 'transportMapSHA256': 'c' * 64, 'restorationReadbackSHA256': 'd' * 64}
    mapping = {**copy.deepcopy(binding), 'schema': 'sol-transport-recovery-map-r13',
               'executionHost': host, 'bindingSHA256': hashes['bindingSHA256'], 'helperSHA256': 'e' * 64,
               'hostRoot': str(t.ROOT), 'caseDirectory': t.CASE,
               'nativeBinary': {'path': '/usr/local/bin/synthetic-bun', 'bytes': 20, 'sha256': 'f' * 64, 'mode': 0o755},
               'nativeInputsCreated': False, 'nativeVerdictCreated': False, 'qualificationComplete': False}
    restored = {**copy.deepcopy(mapping), 'schema': 'sol-current-state-restoration-r13',
                'transportMapSHA256': hashes['transportMapSHA256'], 'nativeInputsPending': 0,
                'runtimeProcessPresent': False,
                'restoredCredentials': {'count': 9, 'nonPlaceholderValues': 0, 'activeCredentialID': q.CID},
                'preservation': {'syntheticFiles': True}}
    return host, binding, mapping, restored, hashes


class NativeFixture:
    """A new committed SQLite fixture per test; no rollback can erase its setup."""
    def __init__(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.path = self.root / 'orchestra.sqlite'
        self.db = sqlite3.connect(self.path)
        self.db.executescript("""
            CREATE TABLE credential(id TEXT PRIMARY KEY,integration_id TEXT,label TEXT,connector_id TEXT,
                                    method_id TEXT,active INTEGER,time_created INTEGER,time_updated INTEGER,value TEXT);
            CREATE TABLE event(id TEXT PRIMARY KEY,aggregate_id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT);
            CREATE TABLE event_sequence(aggregate_id TEXT PRIMARY KEY,seq INTEGER);
            CREATE TABLE session(id TEXT PRIMARY KEY,permission TEXT,metadata TEXT);
            CREATE TABLE session_input(id TEXT PRIMARY KEY,promoted_seq INTEGER);
            CREATE TABLE scheduled_task(id TEXT PRIMARY KEY,enabled INTEGER);
            CREATE TABLE scheduled_task_run(id TEXT PRIMARY KEY,state TEXT);
            CREATE TABLE migration(id TEXT PRIMARY KEY,time_completed INTEGER);
            CREATE TABLE unrelated_authority(id TEXT PRIMARY KEY,data BLOB);
        """)
        self.db.execute('INSERT INTO migration VALUES (?,?)', ('synthetic_migration', 1))
        self.db.execute('INSERT INTO unrelated_authority VALUES (?,?)', ('extra', b'\x00synthetic'))
        for index in range(9):
            identity = q.CID if index == 0 else 'cred_synthetic_' + str(index)
            label = q.LABEL if index == 0 else 'synthetic-label-' + str(index)
            self.db.execute('INSERT INTO credential VALUES (?,?,?,?,?,?,?,?,?)',
                            (identity, 'xai', label, None, None, None, 1, 1, '{}'))
        rules = [{'permission': 'edit', 'pattern': 'synthetic-rule-' + str(i), 'action': 'allow'} for i in range(13)]
        ids = [t.SESSION, *t.HISTORICAL_CHILDREN, *['ses_synthetic_review_' + str(i) for i in range(9)]]
        self.policy = None
        for sid in ids:
            self.db.execute('INSERT INTO session VALUES (?,?,?)', (sid, json.dumps(rules), '{"scope":"synthetic"}'))
            count = 3 if sid == t.SESSION else 1
            for seq in range(count):
                event_id = sid + '-event-' + str(seq)
                event_type = 'session.next.permission.changed.1' if sid == t.SESSION and seq == 1 else (
                    'session.next.tool.progress.1' if sid == t.SESSION and seq == 2 else 'session.next.created.1')
                data = json.dumps({'permission': rules} if seq == 1 else {'fixture': event_id}, separators=(',', ':'))
                self.db.execute('INSERT INTO event VALUES (?,?,?,?,?,?)',
                                (event_id, sid, seq, event_type, data, H('seal-' + event_id)))
                if seq == 1:
                    self.policy = {'rules': rules, 'event': {'id': event_id, 'seq': seq, 'type': event_type,
                                                           'rawDataSHA256': H(data)}}
            self.db.execute('INSERT INTO event_sequence VALUES (?,?)', (sid, count - 1))
        self.db.commit()
        self.binding = {'boundary': {'sessions': [self.fingerprint(sid) for sid in ids], 'nativeInputsPending': 0},
                        'currentPolicy': self.policy, 'nativeEvidence': []}
        last = self.db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 1', (t.SESSION,)).fetchone()
        self.binding['nativeEvidence'] = [{'sessionID': t.SESSION, 'id': last[0], 'seq': last[1],
                                          'type': last[2], 'rawDataSHA256': H(last[3])}]
        self.proof = {'migrationIDs': ['synthetic_migration']}

    def fingerprint(self, sid):
        rows = self.db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq', (sid,)).fetchall()
        raw = b''.join(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n' for row in rows)
        last = rows[-1]
        return {'id': sid, 'head': last[1], 'eventCount': len(rows), 'headEventID': last[0],
                'rawEventsSHA256': H(raw), 'encoding': 'canonical-json-array-id-seq-type-raw-data-lf',
                'sealHash': last[4], 'headRawDataSHA256': H(last[3]), 'headType': last[2]}

    def snap(self):
        return cold.snapshot(self.path, self.proof, self.binding)

    def seal(self):
        self.db.execute('PRAGMA journal_mode=WAL')
        for index, (identity,) in enumerate(self.db.execute('SELECT id FROM credential ORDER BY id').fetchall()):
            self.db.execute('UPDATE credential SET value=?,time_updated=2 WHERE id=?', ('enc:v1:synthetic-' + str(index), identity))
        self.db.commit()

    def update(self):
        self.db.execute('UPDATE credential SET value=?,time_updated=3 WHERE id=?', ('enc:v1:synthetic-replacement', q.CID))
        self.db.commit()

    def close(self):
        self.db.close(); self.temp.cleanup()


def state(database, cipher):
    return {'database': copy.deepcopy(database), 'filesystem': {'case': 'synthetic'}, 'cohort': {'files': 3},
            'authoringDatabase': {'path': '/synthetic/authoring', 'bytes': 1, 'sha256': '1' * 64, 'mode': 0o600},
            'cipherFile': copy.deepcopy(cipher), 'nativeBinary': {'path': '/synthetic/bun', 'bytes': 1, 'sha256': '2' * 64, 'mode': 0o755},
            'baselineArtifact': {'artifactID': '9001', 'artifactDigest': '3' * 64, 'qualificationReceipt': False},
            'hostedReview': {'required': True}, 'custody': {'ageSeconds': 1},
            'processAbsence': {'serverProcessAbsent': True, 'nativeTerminalityClaimed': False}}


class ContractTests(unittest.TestCase):
    def test_dynamic_thirteen_sessions_preserve_interrupted_and_zero_heads(self):
        host, binding, mapping, restored, hashes = contexts()
        t.validate_binding(binding)
        t.validate_restoration(host, mapping, restored, binding, hashes['transportMapSHA256'], hashes['bindingSHA256'])
        self.assertEqual(len(binding['boundary']['sessions']), 13)
        self.assertEqual(binding['boundary']['sessions'][0]['headType'], 'session.next.tool.progress.1')
        self.assertEqual(binding['boundary']['sessions'][-1]['head'], 0)

    def test_source_host_cannot_be_reset_or_reused(self):
        host, *_ = contexts()
        for run in t.RETIRED_RUNS:
            with self.subTest(run=run), self.assertRaises(ValueError):
                t.validate_host({**host, 'runID': run})

    def test_restoration_cannot_mix_hosts_or_policy(self):
        host, binding, mapping, restored, hashes = contexts()
        for change in ('executionHost', 'currentPolicy'):
            bad = copy.deepcopy(restored)
            if change == 'executionHost':
                bad[change]['jobID'] += 1
            else:
                bad[change]['rules'][0]['pattern'] = 'unexpected'
            with self.subTest(change=change), self.assertRaises(ValueError):
                t.validate_restoration(host, mapping, bad, binding, hashes['transportMapSHA256'], hashes['bindingSHA256'])

    def test_hosted_required_and_public_key_text_are_preserved(self):
        host, binding, *_ = contexts()
        with mock.patch.object(t, 'hosted_files', return_value=b'synthetic-base64-with-space \n\n'):
            env = cold.native_environment(binding, host)
        self.assertEqual(env['ORCHESTRA_REVIEW_CI_PUBLIC_KEY'], 'synthetic-base64-with-space ')
        self.assertEqual(env['ORCHESTRA_REVIEW_CI_REQUIRED'], '1')
        self.assertEqual(env['ORCHESTRA_REVIEW_CI_JOB_ID'], str(host['jobID']))
        self.assertNotIn('DBUS_SESSION_BUS_ADDRESS', env)
        binding['hostedReview']['env']['ORCHESTRA_REVIEW_CI_REQUIRED'] = '0'
        with self.assertRaises(ValueError):
            t.validate_binding(binding)

    def test_complete_inventory_pin_and_session_fingerprints_are_required(self):
        _, binding, *_ = contexts()
        for key in ('encoding', 'headRawDataSHA256'):
            bad = copy.deepcopy(binding); del bad['boundary']['sessions'][0][key]
            with self.subTest(key=key), self.assertRaises(ValueError):
                t.validate_binding(bad)
        binding['sourceDatabaseInventorySHA256'] = '0' * 64
        with self.assertRaises(ValueError):
            t.validate_binding(binding)


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.fixture = NativeFixture()
        self.addCleanup(self.fixture.close)

    def test_all_tables_and_extra_authority_are_in_snapshot(self):
        value = self.fixture.snap()
        self.assertIn('unrelated_authority', value['nonCredentialTables'])
        self.assertEqual(len(value['sessions']), 13)
        self.assertNotIn('value', value['credentials'][0])
        self.assertEqual(value['nonCredentialTables']['session']['count'], 13)

    def test_nine_sealing_then_one_existing_id_delta_is_accepted(self):
        before = self.fixture.snap(); self.fixture.seal(); sealed = self.fixture.snap()
        delta = q.initialization_delta(before, sealed)
        self.assertEqual(delta['credentialRowsChangedByObservedInitialization'], 9)
        self.fixture.update(); updated = self.fixture.snap()
        self.assertEqual(q.same_id_delta(sealed, updated), ['value', 'time_updated'])

    def test_noncredential_change_is_rejected_during_initialization(self):
        before = self.fixture.snap()
        self.fixture.db.execute('UPDATE unrelated_authority SET data=?', (b'tampered',)); self.fixture.db.commit()
        self.fixture.seal(); after = self.fixture.snap()
        with self.assertRaises(q.Refused):
            q.initialization_delta(before, after)

    def test_other_identity_metadata_change_is_rejected(self):
        self.fixture.seal(); before = self.fixture.snap(); self.fixture.update()
        self.fixture.db.execute("UPDATE credential SET label='tampered' WHERE id='cred_synthetic_1'"); self.fixture.db.commit()
        with self.assertRaises(q.Refused):
            q.same_id_delta(before, self.fixture.snap())

    def test_pending_input_is_not_hidden_by_process_absence(self):
        self.fixture.db.execute('INSERT INTO session_input VALUES (?,NULL)', ('synthetic-pending',)); self.fixture.db.commit()
        with self.assertRaises(ValueError):
            self.fixture.snap()

    def test_native_sequence_counter_or_raw_event_drift_is_rejected(self):
        self.fixture.db.execute('UPDATE event_sequence SET seq=seq+1 WHERE aggregate_id=?', (t.SESSION,))
        self.fixture.db.commit()
        with self.assertRaises(ValueError):
            self.fixture.snap()
        self.fixture.db.execute('UPDATE event_sequence SET seq=seq-1 WHERE aggregate_id=?', (t.SESSION,))
        self.fixture.db.execute('UPDATE event SET data=? WHERE aggregate_id=? AND seq=0', ('{"changed":true}', t.SESSION))
        self.fixture.db.commit()
        with self.assertRaises(ValueError):
            self.fixture.snap()

    def test_digest_is_order_independent_and_schema_sensitive(self):
        connection = self.fixture.db
        connection.execute('CREATE TABLE fixture_digest(value TEXT, raw BLOB)')
        connection.executemany('INSERT INTO fixture_digest VALUES (?,?)', [('b', b'\x00'), ('a', b'\xff')])
        connection.commit(); first = q.table_digest(connection, 'fixture_digest')
        connection.execute('DELETE FROM fixture_digest')
        connection.executemany('INSERT INTO fixture_digest VALUES (?,?)', [('a', b'\xff'), ('b', b'\x00')])
        connection.commit(); self.assertEqual(first, q.table_digest(connection, 'fixture_digest'))
        connection.execute('ALTER TABLE fixture_digest ADD COLUMN extra TEXT'); connection.commit()
        self.assertNotEqual(first, q.table_digest(connection, 'fixture_digest'))


class PhaseFixture(unittest.TestCase):
    def setUp(self):
        self.fixture = NativeFixture(); self.addCleanup(self.fixture.close)
        self.initial = state(self.fixture.snap(), {'present': False})
        self.fixture.seal()
        cipher = {'present': True, 'bytes': 32, 'sha256': '4' * 64, 'inode': 1, 'device': 1, 'mode': 0o600}
        self.sealed = state(self.fixture.snap(), cipher)
        self.fixture.update(); self.updated = state(self.fixture.snap(), cipher)
        self.host, self.binding, self.mapping, self.restored, self.hashes = contexts()
        self.manifest_sha = '5' * 64
        self.payload = {'sourceManifestSHA256': self.manifest_sha, 'remoteSourceSHA256': '6' * 64,
                        'key': 'synthetic-candidate-not-a-real-key', 'expiresAtEpoch': time.time() + 10000}
        self.base = {'schema': cold.SCHEMA, 'sourceHost': copy.deepcopy(t.SOURCE_HOST), 'executionHost': self.host,
                     'runtimeRevision': q.REV, 'credentialID': q.CID, **self.hashes,
                     'sourcePins': cold.source_pins(self.payload),
                     'finalCheckpointReceiptSHA256': self.binding['pairedCheckpoint']['receiptSHA256'],
                     'sourceDatabaseInventorySHA256': t.SOURCE_INVENTORY_SHA256,
                     'nativeInputsCreated': False, 'nativeVerdictCreated': False, 'nativeTerminalityClaimed': False}
        self.out = self.fixture.root / 'native-out'; self.out.mkdir(mode=0o700)
        self.gate = self.fixture.root / 'gate'
        self.addCleanup(mock.patch.stopall)
        mock.patch.object(cold, 'OUT', self.out).start()
        mock.patch.object(cold, 'GATE', self.gate).start()
        mock.patch.object(cold, 'GATE_FILE', self.gate / 'cold-bootstrap-complete-r13.json').start()
        self.preflight = mock.patch.object(cold, 'preflight').start()
        self.native = mock.patch.object(q, 'native').start()
        self.probe = mock.patch.object(q, 'probe', return_value={'modelPresent': True}).start()
        self.inventory = mock.patch.object(cold, 'inventory', return_value={'fixture': True}).start()
        self.verify_source = mock.patch.object(cold, 'verify_source_snapshot').start()
        self.init = mock.patch.object(cold, 'initialize', return_value={'fixture': 'initialized'}).start()

    def phases(self, *values):
        self.preflight.side_effect = [(copy.deepcopy(value), '/synthetic/bun', {}) for value in values]

    def run_phase(self, mode):
        return cold.run_phase(mode, self.base, self.payload, self.binding, self.mapping, self.fixture.proof,
                              object(), b'synthetic-native-source', b'synthetic-initializer')

    def save_inspection(self):
        delta = cold.check_initialization(self.initial, self.sealed)
        inspection = {**self.base, 'state': 'cold-inspected-not-applied', 'nativeUpdateCount': 0,
                      'before': self.initial, 'after': self.sealed, 'nativeInitializationDelta': delta}
        raw = q.save(self.out / 'cold-inspection-readback-r13.json', inspection)
        self.payload['inspectionSHA256'] = H(raw)
        return inspection


class PhaseTests(PhaseFixture):
    def test_inspection_marks_before_native_initialization(self):
        self.phases(self.initial, self.initial, self.sealed, self.sealed)
        self.init.side_effect = lambda *args: self.assertTrue((self.out / 'cold-initialization-attempt-r13.json').is_file()) or {'fixture': 'initialized'}
        receipt = self.run_phase('inspect')
        self.assertEqual(receipt['state'], 'cold-inspected-not-applied')
        self.assertEqual(receipt['nativeUpdateCount'], 0)
        self.assertEqual(self.native.call_args.args[0], 'inspect')
        self.assertEqual(self.native.call_count, 1)

    def test_uncertain_initialization_is_never_repeated(self):
        self.phases(self.initial, self.initial)
        self.init.side_effect = TimeoutError('synthetic timeout')
        with self.assertRaises(TimeoutError):
            self.run_phase('inspect')
        self.phases(self.initial)
        with self.assertRaises(FileExistsError):
            self.run_phase('inspect')
        self.assertEqual(self.init.call_count, 1)
        self.native.assert_not_called()

    def test_drift_before_initialization_stops_without_native_call(self):
        drift = copy.deepcopy(self.initial); drift['database']['nonCredentialTables']['unrelated_authority']['sha256'] = '0' * 64
        self.phases(self.initial, drift)
        with self.assertRaises(q.Refused):
            self.run_phase('inspect')
        self.init.assert_not_called(); self.native.assert_not_called()
        self.assertTrue((self.out / 'cold-initialization-attempt-r13.json').exists())

    def test_apply_performs_one_update_and_one_fresh_verification(self):
        self.save_inspection(); self.phases(self.sealed, self.sealed, self.updated)
        self.native.side_effect = [{'mode': 'apply'}, {'mode': 'verify'}]
        receipt = self.run_phase('apply')
        self.assertEqual([call.args[0] for call in self.native.call_args_list], ['apply', 'verify'])
        self.assertEqual(receipt['changedCredentialColumns'], ['value', 'time_updated'])
        self.assertTrue(receipt['allNonCredentialTablesUnchanged'])

    def test_uncertain_apply_is_not_repeated_or_released(self):
        self.save_inspection(); self.phases(self.sealed, self.sealed)
        def failed_native(*args, **kwargs):
            q.save(self.out / 'native-update-attempt.json', {'fixture': 'native-wx-marker'})
            raise TimeoutError('synthetic timeout')
        self.native.side_effect = failed_native
        with self.assertRaises(TimeoutError):
            self.run_phase('apply')
        self.phases(self.sealed)
        with self.assertRaises(q.Refused):
            self.run_phase('apply')
        self.assertEqual(self.native.call_count, 1)
        self.assertFalse(self.gate.exists())

    def test_prior_native_attempt_blocks_probe_and_update(self):
        self.save_inspection()
        q.save(self.out / 'native-update-attempt.json', {'fixture': 'existing'})
        self.phases(self.sealed)
        with self.assertRaises(q.Refused):
            self.run_phase('apply')
        self.probe.assert_not_called(); self.native.assert_not_called()


class EvidenceTests(PhaseFixture):
    def complete(self):
        inspection = self.save_inspection()
        receipt = {**self.base, 'state': 'cold-rehydrated-existing-id', 'nativeUpdateCount': 1,
                   'inspectionSHA256': self.payload['inspectionSHA256'], 'before': self.sealed, 'after': self.updated,
                   'candidateExpiresAtEpoch': time.time() + 10000}
        raw = q.save(self.out / 'cold-rehydration-readback-r13.json', receipt)
        gate = {key: receipt[key] for key in ('sourceHost', 'executionHost', 'runtimeRevision', 'credentialID',
                     'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256', 'sourcePins',
                     'finalCheckpointReceiptSHA256', 'sourceDatabaseInventorySHA256')}
        gate.update(schema='sol-native-credential-cold-bootstrap-complete-r13',
                    inspectionSHA256=self.payload['inspectionSHA256'], rehydrationReadbackSHA256=H(raw),
                    postCredentialDatabaseSHA256=H(q.canonical(self.updated['database'])),
                    initializationCompleted=True, freshReadbackCompleted=True, allNonCredentialTablesUnchanged=True,
                    nativeInputsPreserved=True, serverProcessAbsent=True, nativeUpdateCount=1,
                    nativeInputsPending=0, nativeTerminalityClaimed=False, nativeInputsCreated=False, nativeVerdictCreated=False)
        self.gate.mkdir(mode=0o700); q.save(cold.GATE_FILE, gate)
        return inspection, receipt, gate

    def evidence(self):
        return cold.completed_evidence(self.binding, self.mapping, self.restored,
                                       source_manifest_sha=self.manifest_sha, hashes=self.hashes)

    def guard(self):
        return cold.guard_cold_completed(self.binding, self.mapping, self.restored, self.fixture.proof, object(),
                                         source_manifest_sha=self.manifest_sha, hashes=self.hashes)

    def current(self):
        return {key: value for key, value in self.updated.items() if key not in ('database', 'processAbsence')}

    def test_completed_guard_does_not_require_server_absence_after_boot(self):
        self.complete()
        with mock.patch.object(cold, 'transport_readback', return_value=self.current()), \
             mock.patch.object(cold, 'snapshot', return_value=self.updated['database']), \
             mock.patch.object(cold, 'process_absent', side_effect=AssertionError('must not run')):
            result = self.guard()
        self.assertFalse(result['nativeTerminalityClaimed'])

    def test_observer_provenance_survives_new_events_but_admission_baseline_rejects_them(self):
        self.complete()
        drift = copy.deepcopy(self.updated['database'])
        drift['nonCredentialTables']['event']['sha256'] = '0' * 64
        with mock.patch.object(cold, 'snapshot', side_effect=AssertionError('provenance must not inspect current DB')):
            self.assertEqual(self.evidence()['receipt']['nativeUpdateCount'], 1)
        with mock.patch.object(cold, 'transport_readback', return_value=self.current()), \
             mock.patch.object(cold, 'snapshot', return_value=drift), self.assertRaises(q.Refused):
            self.guard()

    def test_gate_cannot_change_source_host_or_readback_hash(self):
        _, _, gate = self.complete()
        for field, value in (('sourceHost', {**t.SOURCE_HOST, 'attempt': 99}), ('rehydrationReadbackSHA256', '0' * 64)):
            altered = {**gate, field: value}
            cold.GATE_FILE.write_bytes(q.encoded(altered))
            with self.subTest(field=field), self.assertRaises(q.Refused):
                self.evidence()
        cold.GATE_FILE.write_bytes(q.encoded(gate))
        self.evidence()

    def test_current_credential_validity_is_rechecked_before_recovery(self):
        _, receipt, _ = self.complete()
        with mock.patch.object(cold, 'transport_readback', return_value=self.current()), \
             mock.patch.object(cold, 'snapshot', return_value=self.updated['database']), \
             mock.patch.object(cold.time, 'time', return_value=receipt['candidateExpiresAtEpoch'] - 100), \
             self.assertRaises(q.Refused):
            self.guard()


class CustodyTests(unittest.TestCase):
    def test_first_watcher_keeps_all_limits_and_has_no_once(self):
        host, *_ = contexts()
        binding = {'executionHost': host, 'checkpointDirectory': '/synthetic/checkpoints'}
        args = launch.watcher_argv(custody, binding, Path('/synthetic/binding.json'), '1' * 64, '2' * 64, 'synthetic-recipient')
        self.assertEqual(args[args.index('--interval-seconds') + 1], '180')
        self.assertEqual(args[args.index('--max-runtime-seconds') + 1], '18000')
        self.assertEqual(args[args.index('--max-consecutive-failures') + 1], '3')
        self.assertNotIn('--once', args)
        self.assertEqual((custody.INTERVAL, custody.LIFETIME, custody.MAX_FAILURES), (180, 18000, 3))

    def test_prestart_accepts_raw_placeholders_and_rejects_already_sealed_credentials(self):
        fixture = NativeFixture()
        try:
            value = prestart.database_readback(fixture.path, fixture.binding)
            self.assertEqual(len(value['sessions']), 13)
            fixture.seal()
            with self.assertRaises(q.Refused):
                prestart.database_readback(fixture.path, fixture.binding)
        finally:
            fixture.close()

    def test_native_wrapper_sources_stay_byte_exact(self):
        base = Path(__file__).resolve().parent
        pins = {'custody_watch_r11.py': '5629438f542b46a670fc20d1b42f6c361fb767dfca212e76c343372514401431',
                'custody_ssh_r11.py': '29e30904151abf812179a159f8eb9fa499601fde6e21fd529cfea9a003ffe7d5',
                'qualified_credential_r12.py': cold.QUALIFIED_SHA, 'credential-native-v10.ts': q.NATIVE_SHA,
                'initialize-credential-cold-r13.ts': cold.INITIALIZATION_SHA}
        for name, expected in pins.items():
            with self.subTest(name=name):
                self.assertEqual(H((base / name).read_bytes()), expected)

    def test_packet_loaders_pin_modules_and_do_not_embed_owner_candidate_in_command(self):
        base = Path(__file__).resolve().parent
        names = ['qualified_credential_r12.py', 'transport_contract_r13.py', 'credential_cold_remote_r13.py',
                 'next_host_preflight_r13.py', 'source-proof-v9.json']
        sources = {name: (base / name).read_bytes() for name in names}
        payload = {'remoteSourceSHA256': H(sources['credential_cold_remote_r13.py']), 'key': 'synthetic-secret-only-in-stdin'}
        code, packet = owner.remote_packet(sources, payload)
        self.assertNotIn(payload['key'], code)
        self.assertIn(payload['key'].encode(), packet)
        self.assertIn(H(sources['qualified_credential_r12.py']), code)
        host, binding, mapping, restored, hashes = contexts()
        boot, raw = launch.preflight_packet(sources, mapping, hashes)
        self.assertIn(H(sources['next_host_preflight_r13.py']), boot)
        self.assertEqual(json.loads(raw)['hashes'], hashes)

    def test_launcher_rejects_non_cold_restoration(self):
        host, binding, mapping, restored, hashes = contexts()
        launch.validate_local_proofs(custody, host, mapping, binding, restored, hashes)
        restored['restoredCredentials']['nonPlaceholderValues'] = 9
        with self.assertRaises(ValueError):
            launch.validate_local_proofs(custody, host, mapping, binding, restored, hashes)

    def test_custody_binding_rejects_lifetime_or_freshness_changes(self):
        host, binding, mapping, restored, hashes = contexts()
        out = custody.CUSTODY_ROOT / ('tutubom-custody-r13-' + str(host['runID']))
        baseline = {'artifactID': '9001', 'artifactDigest': '1' * 64, 'qualificationReceipt': False}
        value = {'schema': 'sol-custody-binding-r13', 'sourceManifestSHA256': '2' * 64, 'executionHost': host,
                 'mappingPath': '/synthetic/map', 'mappingSHA256': hashes['transportMapSHA256'],
                 'sourceCheckpoint': mapping['pairedCheckpoint'], 'outputDirectory': str(out),
                 'checkpointDirectory': str(out / ('checkpoints-' + str(host['runID']))),
                 'diagnosticDirectory': str(out / 'transport-diagnostics'),
                 'qualifiedWatcherPath': str(custody.CUSTODY_ROOT / 'sol-native-checkpoint-watch-d32765ac.py'),
                 'newHostBaselineArtifact': baseline, 'baselineMetadataPath': '/synthetic/metadata',
                 'baselineMetadataSHA256': '3' * 64, 'prestartReadbackPath': '/synthetic/prestart',
                 'prestartReadbackSHA256': '4' * 64,
                 'intervalSeconds': 180, 'maxRuntimeSeconds': 18000, 'maxConsecutiveFailures': 3, 'nativeAckMaxAgeSeconds': 900}
        metadata = {'id': 9001, 'digest': 'sha256:' + baseline['artifactDigest'], 'expired': False,
                    'name': 'sol-native-resume-' + str(host['runID']) + '-1-baseline',
                    'workflow_run': {'id': host['runID'], 'head_sha': host['workflowSource']}}
        pre = {'schema': 'sol-custody-baseline-preflight-r13', 'executionHost': host, 'baseline': baseline,
               'sourceCheckpoint': value['sourceCheckpoint'],
               'flags': {'restore-verified': True, 'baseline-accepted.json': True, 'runtime-ready': False},
               'credentialsRedacted': True, 'pendingInputs': 0, 'enabledSchedules': 0, 'runningScheduledTasks': 0,
               'nativeTerminalityClaimed': False, 'sessions': mapping['boundary']['sessions']}
        path = out / 'custody-binding-r13.json'
        def read(path_value, *args):
            return {str(path): value, '/synthetic/map': mapping, '/synthetic/metadata': metadata, '/synthetic/prestart': pre}[str(path_value)]
        with mock.patch.object(custody, 'verify_package'), mock.patch.object(custody, 'verified_json', side_effect=read), \
             mock.patch.object(custody, 'private_directory', side_effect=Path), \
             mock.patch.object(custody, 'digest', return_value=custody.QUALIFIED_SHA), mock.patch.object(custody, 'route'):
            custody.load_binding(path, '5' * 64, '2' * 64)
            for field, changed in (('maxRuntimeSeconds', 18001), ('nativeAckMaxAgeSeconds', 901), ('maxConsecutiveFailures', 4)):
                original = value[field]; value[field] = changed
                with self.subTest(field=field), self.assertRaises(ValueError):
                    custody.load_binding(path, '5' * 64, '2' * 64)
                value[field] = original


if __name__ == '__main__':
    unittest.main()
