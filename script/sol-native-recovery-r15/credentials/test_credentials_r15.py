"""New R15 qualification tests. All authority, credentials, hosts and provider responses below are synthetic."""
import copy
import json
import os
import shlex
import sqlite3
from pathlib import Path
import tempfile
import types
import unittest
from unittest import mock

import credentials_r15 as c
import credential_cold_r15 as entry
import custody_common_r11 as custody
import custody_receive_r15
import custody_scheduler_r15
import launch_custody_r15 as launcher
from synthetic_credentials_r15 import CredentialFixture, HOST, NOW, raw_asset

class CustodyReceiveTests(unittest.TestCase):
    def setUp(self):
        source = Path(__file__).resolve().parents[2] / 'sol-native-checkpoint-watch.py'
        raw = source.read_bytes()
        self.assertEqual(c.sha(raw), custody.QUALIFIED_SHA)
        self.qualified = types.ModuleType('synthetic_transport_qualified_watcher')
        exec(compile(raw, str(source), 'exec'), self.qualified.__dict__)
        self.qualified.helper = self.transport
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.args = types.SimpleNamespace(directory=Path(directory.name).resolve(), remote_root='/synthetic')
        self.payload = b'synthetic ciphertext fixture'
        self.transmit = self.payload
        identifier = 'a' * 32
        self.receipt = {'checkpointID': identifier, 'checkpointFile': f'checkpoint-{identifier}.age',
                        'ciphertextBytes': len(self.payload), 'ciphertextSHA256': c.sha(self.payload),
                        'format': self.qualified.FORMAT, 'ciphertextReadback': True,
                        'decryptedReadback': False, 'qualificationReceipt': False}
        self.cipher = self.args.directory / self.receipt['checkpointFile']
        self.commands = []

    def transport(self, _args, command, output=None):
        argv = shlex.split(command)
        if argv[:2] == ['cat', '--']:
            if output is None:
                self.commands.append('receipt')
                return self.qualified.encode(self.receipt)
            self.commands.append('ciphertext')
            output.write(self.transmit)
            return None
        self.commands.append('ack')
        self.assertEqual(argv[:4], ['python3', '-c', self.qualified.REMOTE_ACK, self.args.remote_root])
        ack = json.loads(argv[4])
        local_ack = self.args.directory / f'checkpoint-{ack["checkpointID"]}.local-ack.json'
        self.assertEqual(json.loads(local_ack.read_bytes()), ack)
        self.assertEqual(ack['ciphertextSHA256'], self.receipt['ciphertextSHA256'])
        self.assertTrue(ack['operatorFilesDurable'])
        return self.qualified.encode({'ok': True, 'checkpointID': ack['checkpointID']})

    def receive(self, timings):
        return custody_receive_r15.receive(self.qualified, self.args, self.receipt, timings)

    def test_durable_receive_reads_once_and_reports_stages_before_ack(self):
        timings = []
        with mock.patch.object(custody_receive_r15, 'measure', wraps=custody_receive_r15.measure) as measure:
            self.receive(timings.append)
            self.assertEqual(measure.call_count, 1)
        self.assertEqual(self.commands, ['receipt', 'ciphertext', 'ack'])
        self.assertEqual(self.cipher.read_bytes(), self.payload)
        self.assertEqual(self.cipher.stat().st_nlink, 1)
        self.assertEqual(self.cipher.stat().st_mode & 0o777, 0o600)
        self.assertEqual(list(self.args.directory.glob('.checkpoint-*')), [])
        timing, = timings
        self.assertEqual(timing['verifiedCiphertextPasses'], 1)
        self.assertFalse(timing['reusedCiphertext'])
        self.assertEqual(set(timing['stageMilliseconds']), {'receiptTransport', 'ciphertextTransport',
                         'ciphertextFullSync', 'ciphertextReadback', 'ciphertextPublication',
                         'ciphertextDirectorySync', 'localReceiptAndAck'})
        self.assertTrue(all(type(ms) is int and ms >= 0 for ms in timing['stageMilliseconds'].values()))

    def test_existing_ciphertext_is_fully_reverified_without_retransmission(self):
        self.qualified.write_new(self.cipher, self.payload)
        timings = []
        self.receive(timings.append)
        self.assertEqual(self.commands, ['receipt', 'ack'])
        timing, = timings
        self.assertTrue(timing['reusedCiphertext'])
        self.assertEqual(timing['verifiedCiphertextPasses'], 1)
        self.commands.clear()
        self.cipher.write_bytes(b'x' * len(self.payload))
        with self.assertRaisesRegex(self.qualified.OperatorError, 'ciphertext_rejected'):
            self.receive(timings.append)
        self.assertEqual(self.commands, ['receipt'])
        self.assertEqual(len(timings), 1)

    def test_wrong_ciphertext_removes_only_provisional_name_and_never_acks(self):
        self.transmit = b'x' * len(self.payload)
        with self.assertRaisesRegex(self.qualified.OperatorError, 'ciphertext_rejected'):
            self.receive(lambda _: self.fail('Bad ciphertext cannot produce pre-ACK timings'))
        self.assertEqual(self.commands, ['receipt', 'ciphertext'])
        self.assertEqual(list(self.args.directory.iterdir()), [])

    def test_rewrite_during_link_cannot_hide_behind_restored_mtime(self):
        link = os.link

        def rewrite_before_link(source, target, **kwargs):
            if target == self.cipher.name:
                directory_fd = kwargs['src_dir_fd']
                before = os.stat(source, dir_fd=directory_fd, follow_symlinks=False)
                fd = os.open(source, os.O_WRONLY | os.O_NOFOLLOW, dir_fd=directory_fd)
                with os.fdopen(fd, 'wb') as output:
                    output.write(b'x' * len(self.payload))
                    output.flush()
                    os.utime(output.fileno(), ns=(before.st_atime_ns, before.st_mtime_ns))
            return link(source, target, **kwargs)

        with mock.patch.object(custody_receive_r15.os, 'link', side_effect=rewrite_before_link):
            with self.assertRaisesRegex(self.qualified.OperatorError, 'ciphertext_rejected'):
                self.receive(lambda _: self.fail('Rewritten ciphertext cannot produce pre-ACK timings'))
        self.assertEqual(self.commands, ['receipt', 'ciphertext'])
        self.assertEqual(list(self.args.directory.iterdir()), [])

    def test_post_publication_mutation_refuses_remote_ack(self):
        def mutate(_timings):
            os.link(self.cipher, self.args.directory / 'unexpected-hard-link')
        with self.assertRaisesRegex(self.qualified.OperatorError, 'local_file_refused'):
            self.receive(mutate)
        self.assertEqual(self.commands, ['receipt', 'ciphertext'])

    def test_exclusive_publication_preserves_concurrent_destination(self):
        link = os.link

        def collision(source, target, **kwargs):
            if target == self.cipher.name:
                self.cipher.write_bytes(b'concurrent owner bytes')
            return link(source, target, **kwargs)

        with mock.patch.object(custody_receive_r15.os, 'link', side_effect=collision), self.assertRaises(FileExistsError):
            self.receive(lambda _: self.fail('Collision cannot produce pre-ACK timings'))
        self.assertEqual(self.cipher.read_bytes(), b'concurrent owner bytes')
        self.assertEqual(self.commands, ['receipt', 'ciphertext'])
        self.assertEqual(list(self.args.directory.glob('.checkpoint-*')), [])


class CustodySchedulerTests(unittest.TestCase):
    def setUp(self):
        self.reset_scheduler()

    def reset_scheduler(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.args = types.SimpleNamespace(directory=Path(directory.name).resolve(), once=False,
                                          interval_seconds=180, max_runtime_seconds=18000,
                                          max_consecutive_failures=3)
        self.now = 0.0
        self.events = []
        self.operations = []
        self.capture_count = 0
        self.module = types.SimpleNamespace(STOP_NAME='stop', OperatorError=type('OperatorError', (Exception,), {}))
        self.module.private_file = self.private_file
        self.module.capture = self.capture
        self.module.emit = lambda *event: self.events.append((self.now, *event))

    def private_file(self, path):
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def capture(self, _args):
        self.capture_count += 1
        pending = {'capture': self.capture_count}
        self.operations.append((self.now, 'capture', pending))
        return pending

    def run_scheduler(self, receive, prune):
        def sleep(seconds):
            self.operations.append((self.now, 'sleep', seconds))
            self.now += seconds

        with mock.patch.object(custody_scheduler_r15.time, 'monotonic', side_effect=lambda: self.now), \
             mock.patch.object(custody_scheduler_r15.time, 'sleep', side_effect=sleep):
            return custody_scheduler_r15.run(self.module, self.args, receive, prune)

    def test_successful_prune_keeps_next_capture_on_receive_cadence(self):
        for prune_duration in (0, 10, 200):
            with self.subTest(pruneDuration=prune_duration):
                self.reset_scheduler()
                pending_ids = []

                def receive(_args, pending):
                    self.operations.append((self.now, 'receive', pending))
                    pending_ids.append(pending)
                    self.now += 5
                    self.operations.append((self.now, 'receive-complete', pending))

                def prune(_args):
                    self.operations.append((self.now, 'prune-start', self.capture_count))
                    self.now += prune_duration
                    self.operations.append((self.now, 'prune-end', self.capture_count))
                    if self.capture_count == 2:
                        (self.args.directory / self.module.STOP_NAME).touch()

                self.assertEqual(self.run_scheduler(receive, prune), 0)
                captures = [operation[0] for operation in self.operations if operation[1] == 'capture']
                self.assertEqual(captures, [0.0, max(185.0, 5.0 + float(prune_duration))])
                self.assertEqual(self.capture_count, 2)
                self.assertEqual(pending_ids, [{'capture': 1}, {'capture': 2}])
                first_receive_complete = next(op for op in self.operations if op[1] == 'receive-complete')
                first_prune_end = next(op for op in self.operations if op[1] == 'prune-end')
                second_capture = [op for op in self.operations if op[1] == 'capture'][1]
                self.assertGreaterEqual(second_capture[0], first_receive_complete[0] + 180)
                self.assertLessEqual(first_prune_end[0], second_capture[0])

    def test_prune_failure_preserves_pending_and_prior_failures_then_retries_after_failure(self):
        receive_count = 0
        prune_count = 0

        def receive(_args, pending):
            nonlocal receive_count
            receive_count += 1
            self.operations.append((self.now, 'receive', pending))
            if receive_count == 1:
                self.now += 2
                raise self.module.OperatorError('receive_failed')
            self.now += 3

        def prune(_args):
            nonlocal prune_count
            prune_count += 1
            self.operations.append((self.now, 'prune', prune_count))
            if prune_count == 1:
                self.now += 4
                raise self.module.OperatorError('prune_failed')
            (self.args.directory / self.module.STOP_NAME).touch()

        self.assertEqual(self.run_scheduler(receive, prune), 0)
        receives = [op for op in self.operations if op[1] == 'receive']
        self.assertEqual([op[0] for op in receives], [0.0, 32.0, 69.0])
        self.assertEqual([op[2] for op in receives], [{'capture': 1}] * 3)
        self.assertEqual(self.capture_count, 1)
        self.assertIn((39.0, 'prune_failed', {'capture': 1}), self.events)
        self.assertIn((39.0, 'sleep', 1), self.operations)
        self.assertIn((69.0, 'durable_acknowledged', {'capture': 1}), self.events)

    def test_third_consecutive_failure_in_prune_stops_with_same_pending(self):
        self.args.max_consecutive_failures = 3
        receive_count = 0
        pending_ids = []

        def receive(_args, pending):
            nonlocal receive_count
            receive_count += 1
            pending_ids.append(pending)
            if receive_count < 3:
                self.now += 2
                raise self.module.OperatorError('receive_failed')
            self.now += 3

        def prune(_args):
            self.now += 4
            raise self.module.OperatorError('prune_failed')

        self.assertEqual(self.run_scheduler(receive, prune), 2)
        self.assertEqual(receive_count, 3)
        self.assertEqual(self.capture_count, 1)
        self.assertEqual(pending_ids, [{'capture': 1}] * 3)
        self.assertTrue(all(pending is pending_ids[0] for pending in pending_ids))
        self.assertIn((71.0, 'technical_stop_consecutive_failures', {'capture': 1}), self.events)

    def test_once_waits_for_prune_before_acknowledgment_and_return(self):
        self.args.once = True
        order = []

        def receive(_args, pending):
            order.append(('receive', pending))

        def prune(_args):
            order.append(('prune-start', self.now))
            self.now += 250
            order.append(('prune-end', self.now))

        self.assertEqual(self.run_scheduler(receive, prune), 0)
        self.assertEqual(order, [('receive', {'capture': 1}), ('prune-start', 0.0), ('prune-end', 250.0)])
        self.assertEqual([event[1] for event in self.events], ['started', 'captured', 'durable_acknowledged'])
        self.assertEqual(self.capture_count, 1)

    def test_runtime_limit_prevents_new_capture_after_overlong_prune(self):
        self.args.max_runtime_seconds = 10
        receives = []
        prunes = []

        def receive(_args, pending):
            receives.append(pending)
            self.now += 1

        def prune(_args):
            prunes.append(self.now)
            self.now += 15

        self.assertEqual(self.run_scheduler(receive, prune), 2)
        self.assertEqual(receives, [{'capture': 1}])
        self.assertEqual(prunes, [1.0])
        self.assertEqual(self.capture_count, 1)
        self.assertEqual([event[1] for event in self.events],
                         ['started', 'captured', 'durable_acknowledged', 'technical_stop_runtime_limit'])


class CredentialEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.f = CredentialFixture()
        self.addCleanup(self.f.close)

    def test_complete_new_bootstrap_and_real_source_qualifier(self):
        value = self.f.check()
        self.assertEqual(value['executionHost'], HOST)
        self.assertEqual(value['checkpointSourceHost'], c.SOURCE_HOST)
        self.assertEqual(value['nativeUpdateCount'], 1)
        self.assertFalse(value['historicalColdReplayed'])
        self.assertFalse(value['historicalRefreshRelabeled'])
        self.assertEqual(value['qualification']['testsRun'], self.f.manifest['testCount'])
        self.assertEqual(len(value['credentials']), 9)

    def test_old_receipts_remain_separate_history(self):
        self.f.bundle['history']['refreshReceipt'] = raw_asset({'schema': 'forged-current-proof'})
        with self.assertRaisesRegex(ValueError, 'historical credential receipt'):
            self.f.check()

    def test_source_execution_host_cannot_be_reused(self):
        for retired in (46952562052, 47037069403, 47108146458):
            with self.subTest(runID=retired):
                self.f.proof['executionHost'] = dict(c.SOURCE_HOST, runID=retired)
                with self.assertRaisesRegex(ValueError, 'distinct actual execution host'):
                    self.f.check()

    def test_inventory_is_bound_to_restoration(self):
        self.f.bundle['inventory'] = raw_asset({**self.f.inventory, 'pendingInputs': 1})
        with self.assertRaisesRegex(ValueError, 'source inventory bytes'):
            self.f.check()

    def test_checkpoint_and_native_proof_hosts_cannot_be_relabelled(self):
        self.f.proof['nativeProofHost'] = dict(HOST)
        with self.assertRaisesRegex(ValueError, 'native proof hosts'):
            self.f.check()
        self.f.proof['nativeProofHost'] = dict(c.SOURCE_HOST)
        archive = self.f.proof['historicalExecutionCheckpoint']
        archive['checkpointSourceHost'] = dict(c.SOURCE_HOST)
        with self.assertRaisesRegex(ValueError, 'closed sibling execution'):
            self.f.check()
        archive['checkpointSourceHost'] = dict(c.HISTORICAL_EXECUTION_HOST)
        self.f.proof['historicalAuthorityPortable'] = True
        with self.assertRaisesRegex(ValueError, 'closed sibling execution'):
            self.f.check()

    def test_initializer_cannot_reuse_existing_cipher(self):
        self.f.inspection['before']['cipherFile'] = copy.deepcopy(self.f.inspection['after']['cipherFile'])
        self.f.sync()
        with self.assertRaisesRegex(ValueError, 'fresh native cipher'):
            self.f.check()

    def test_initializer_preserves_all_nine_ids(self):
        self.f.inspection['after']['database']['credentials'][0]['id'] = 'cred_wrong'
        self.f.receipt['before'] = copy.deepcopy(self.f.inspection['after'])
        self.f.sync()
        with self.assertRaises(ValueError):
            self.f.check()

    def test_initializer_cannot_change_noncredential_table(self):
        self.f.inspection['after']['database']['nonCredentialTables']['event']['sha256'] = '0' * 64
        self.f.receipt['before'] = copy.deepcopy(self.f.inspection['after'])
        self.f.sync()
        with self.assertRaisesRegex(Exception, 'unrelated storage|unrelated-storage'):
            self.f.check()

    def test_update_cannot_change_another_credential(self):
        other = next(row for row in self.f.receipt['after']['database']['credentials'] if row['id'] != c.CID)
        other['valueSHA256'] = '0' * 64
        self.f.sync()
        with self.assertRaisesRegex(Exception, 'other-credential-row'):
            self.f.check()

    def test_update_cannot_change_target_identity(self):
        target = next(row for row in self.f.receipt['after']['database']['credentials'] if row['id'] == c.CID)
        target['label'] = 'different'
        self.f.sync()
        with self.assertRaisesRegex(ValueError, 'existing credential identity'):
            self.f.check()

    def test_native_update_and_fresh_verify_are_distinct(self):
        self.f.receipt['freshProcessReadback'] = copy.deepcopy(self.f.receipt['nativeUpdateReadback'])
        self.f.sync()
        with self.assertRaisesRegex(ValueError, 'native primitive readback'):
            self.f.check()

    def test_probe_and_expiry_are_actual_new_bootstrap_requirements(self):
        for change in ('probe', 'expiry'):
            with self.subTest(change=change):
                receipt = copy.deepcopy(self.f.receipt)
                if change == 'probe':
                    self.f.receipt['providerProbe']['httpStatus'] = 401
                else:
                    self.f.receipt['candidateExpiresAtEpoch'] = NOW + 3600
                self.f.sync()
                with self.assertRaises(ValueError):
                    self.f.check()
                self.f.receipt = receipt
                self.f.sync()

    def test_noncanonical_receipt_cannot_be_relabelled_by_hash(self):
        self.f.bundle['receipt'] = c.asset(json.dumps(self.f.receipt).encode())
        with self.assertRaisesRegex(ValueError, 'canonical exclusive'):
            self.f.check()

    def test_qualification_rejects_wrong_job_workflow_and_count(self):
        original = copy.deepcopy(self.f.bundle['evidence'])
        for kind in ('workflow', 'linux', 'count'):
            with self.subTest(kind=kind):
                self.f.bundle['evidence'] = copy.deepcopy(original)
                name = {'workflow': 'run', 'linux': 'jobs', 'count': 'results'}[kind]
                value = c.decode(c.unpack(self.f.bundle['evidence'][name]))
                if kind == 'workflow':
                    value['path'] = '.github/workflows/sol-v11-credentials-r13.yml'
                elif kind == 'linux':
                    value['jobs'][0]['labels'] = ['macos-14']
                else:
                    value['testsRun'] -= 1
                self.f.bundle['evidence'][name] = raw_asset(value)
                with self.assertRaises(ValueError):
                    self.f.check()
        self.f.bundle['evidence'] = original

    def test_pure_checker_does_not_read_files_processes_or_provider(self):
        self.f.check()
        with mock.patch('builtins.open', side_effect=AssertionError('filesystem read')), \
             mock.patch('pathlib.Path.read_bytes', side_effect=AssertionError('filesystem read')), \
             mock.patch('subprocess.run', side_effect=AssertionError('process')), \
             mock.patch('sqlite3.connect', side_effect=AssertionError('database')), \
             mock.patch('urllib.request.OpenerDirector.open', side_effect=AssertionError('provider')):
            self.assertTrue(self.f.check()['validationPerformedNoIO'])

    def test_current_readback_allows_native_progress_without_full_database_comparison(self):
        value = self.f.verify()
        self.assertFalse(value['fullNativeDatabaseEqualityRequired'])
        self.assertTrue(value['currentProcessBoundSeparatelyFromCold'])
        self.assertEqual(value['current']['process']['pid'], 9001)
        self.assertNotIn('database', value['current'])

    def test_current_nine_rows_cannot_differ_from_new_gate(self):
        current = self.f.current()
        current['credentials'][0]['valueSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'current nine sealed'):
            self.f.verify(current)

    def test_admission_requires_ttl_while_observation_retains_expired_history(self):
        current = self.f.current()
        now = NOW + 14500
        current['observedAtEpoch'] = now
        current['custody']['receivedAt'] = now - 1
        with self.assertRaisesRegex(ValueError, 'validity insufficient'):
            self.f.verify(current, now=now, require_valid=True)
        self.assertLess(self.f.verify(current, now=now, require_valid=False)['remainingValiditySeconds'], 0)

    def test_current_custody_freshness_and_gate_are_bound(self):
        for kind in ('ack', 'gate', 'cipher', 'cipherWrite', 'process'):
            with self.subTest(kind=kind):
                current = self.f.current()
                if kind == 'ack':
                    current['custody']['receivedAt'] = NOW - 901
                elif kind == 'gate':
                    current['gateSHA256'] = '0' * 64
                elif kind == 'cipher':
                    current['cipherFile']['inode'] += 1
                elif kind == 'cipherWrite':
                    current['cipherFile']['ctimeNS'] += 1
                else:
                    current['process']['executableSHA256'] = '0' * 64
                with self.assertRaises(ValueError):
                    self.f.verify(current)

    def test_current_readback_cannot_claim_provider_or_key_access(self):
        for key in ('credentialKeyContentsRead', 'providerProbePerformed', 'nativeInputSubmitted', 'sessionServiceConstructed'):
            with self.subTest(key=key):
                current = self.f.current(); current[key] = True
                with self.assertRaisesRegex(ValueError, 'current check must remain'):
                    self.f.verify(current)

    def test_native_derivation_changes_exactly_one_output_namespace(self):
        original = self.f.files['historical/credential-native-v10.ts']
        derived = self.f.files['native_credential_r15.ts']
        self.assertEqual(derived, c.native_source(original))
        self.assertEqual(derived.replace(b'const OUT = ROOT + "/operator/credential-cold-r15"',
                                        b'const OUT = ROOT + "/operator/credential-rehydration-v10"', 1), original)
        self.assertNotIn(b'"/operator/credential-rehydration-v10"', derived)
        self.assertIn(b'credentials.update(id, { value })', derived)

    def test_actual_capture_uses_no_key_contents_or_provider(self):
        runtime = self.f.runtime
        current = self.f.current()
        q = self.f.q
        readable = {name: c.unpack(self.f.bundle[key]) for key, name in
                    (('gate', 'cold-bootstrap-complete-r15.json'),
                     ('receipt', 'cold-rehydration-readback-r15.json'),
                     ('inspection', 'cold-inspection-readback-r15.json'))}
        context = {'sourceManifestSHA256': self.f.manifest_sha, 'qualifier': self.f.qualifier,
                   'restorationProof': self.f.proof, 'q': q}
        with mock.patch.object(runtime, 'installed_identity'), \
             mock.patch.object(q, 'regular', side_effect=lambda path, *a, **k: (readable[path.name], None)), \
             mock.patch.object(runtime, 'credential_rows', return_value=current['credentials']), \
             mock.patch.object(runtime, 'runtime_readback', return_value=self.f.binary), \
             mock.patch.object(runtime, 'hosted', return_value=(current['hostedReview'], current['configurationSHA256'])), \
             mock.patch.object(runtime, 'process_readback', return_value=current['process']), \
             mock.patch.object(runtime, 'cipher_stat', return_value=current['cipherFile']), \
             mock.patch.object(runtime, 'custody', return_value=current['custody']), \
             mock.patch.object(runtime, 'baseline', return_value=current['baselineArtifact']), \
             mock.patch.object(q, 'native', side_effect=AssertionError('native')), \
             mock.patch.object(q, 'probe', side_effect=AssertionError('provider')), \
             mock.patch.object(runtime.time, 'time', return_value=NOW + 10):
            captured = runtime.capture_current(self.f.bundle, self.f.proof, context)
        self.assertFalse(captured['credentialKeyContentsRead'])
        self.assertEqual(captured, current)

class RuntimeBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.f = CredentialFixture()
        self.addCleanup(self.f.close)

    def test_projected_checkpoint_facts_feed_the_frozen_sqlite_snapshot(self):
        """The real restored-row formatter must satisfy the unchanged cold verifier."""
        restore = entry.load_restorer(Path(__file__).resolve().parent.parent / 'restore',
                  self.f.manifest['externalDependencies']['restorer']['manifestSHA256'],
                  Path(__file__).resolve().parent.parent / 'shared/restorer-r13')
        cold = self.f.modules['cold']; session = cold.t.SESSION
        rules = [{'syntheticPermission': index} for index in range(13)]
        permission_data = json.dumps({'permission': rules}, ensure_ascii=False, separators=(',', ':'))
        events = [('evt_synthetic_0', 0, 'session.created', '{}', '1' * 64),
                  ('evt_synthetic_permission', 1, 'session.next.permission.changed.1', permission_data, '2' * 64),
                  ('evt_synthetic_2', 2, 'step.ended', '{}', '3' * 64)]
        fingerprint = c.sha(b''.join(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n'
                                    for row in events))
        row = {'id': session, 'head': 2, 'headEventID': events[-1][0], 'eventCount': 3,
               'rawEventsSHA256': fingerprint, 'sealHash': events[-1][4], 'headRawDataSHA256': c.sha(b'{}'),
               'headType': 'step.ended', 'headEventType': 'step.ended'}
        facts = {'boundary': {'sessions': [row], 'nativeInputsPending': 0}}
        original = copy.deepcopy(facts)
        boundary = restore.project_boundary(facts)
        self.assertEqual(facts, original)
        self.assertNotIn('headEventType', boundary['sessions'][0])
        self.assertEqual(boundary['sessions'][0]['encoding'], 'canonical-json-array-id-seq-type-raw-data-lf')
        pin = {'id': events[1][0], 'seq': 1, 'type': events[1][2], 'rawDataSHA256': c.sha(permission_data.encode())}
        binding = {'boundary': boundary, 'currentPolicy': {'rules': rules, 'event': pin},
                   'nativeEvidence': [{'sessionID': session, **pin}]}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'orchestra.sqlite'
            with sqlite3.connect(path) as db:
                db.executescript("""
                    CREATE TABLE credential(id TEXT PRIMARY KEY,integration_id TEXT,label TEXT,
                        connector_id TEXT,method_id TEXT,active INTEGER,time_created INTEGER,time_updated INTEGER,value TEXT);
                    CREATE TABLE event(id TEXT,aggregate_id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT);
                    CREATE TABLE event_sequence(aggregate_id TEXT,seq INTEGER);
                    CREATE TABLE session(id TEXT,permission TEXT);
                    CREATE TABLE session_input(promoted_seq INTEGER);
                    CREATE TABLE scheduled_task(enabled INTEGER);
                    CREATE TABLE scheduled_task_run(state TEXT);
                    CREATE TABLE migration(id TEXT,time_completed INTEGER);
                """)
                db.executemany('INSERT INTO credential VALUES(?,?,?,?,?,?,?,?,?)',
                    [(item['id'], item['integration_id'], item['label'], None, None, None,
                      item['time_created'], item['time_updated'], '{}') for item in self.f.rows])
                db.executemany('INSERT INTO event VALUES(?,?,?,?,?,?)',
                    [(identity, session, seq, kind, data, seal) for identity, seq, kind, data, seal in events])
                db.execute('INSERT INTO event_sequence VALUES(?,?)', (session, 2))
                db.execute('INSERT INTO session VALUES(?,?)', (session, json.dumps(rules)))
                db.execute('INSERT INTO migration VALUES(?,?)', ('synthetic_migration', 1))
            with mock.patch('subprocess.run', side_effect=AssertionError('no process')):
                observed = cold.snapshot(path, {'migrationIDs': ['synthetic_migration']}, binding)
            self.assertEqual(observed['sessions'], boundary['sessions'])
            self.assertEqual(observed['credentials'], self.f.rows)
            self.assertEqual(observed['pendingInputs'], 0)
            wrong = copy.deepcopy(binding)
            wrong['boundary'] = original['boundary']
            with self.assertRaises(Exception):
                cold.snapshot(path, {'migrationIDs': ['synthetic_migration']}, wrong)
        wrong_facts = copy.deepcopy(facts)
        wrong_facts['boundary']['sessions'][0]['headEventType'] = 'different'
        with self.assertRaises(Exception):
            restore.project_boundary(wrong_facts)

    def test_key_current_check_uses_stat_only(self):
        runtime = self.f.runtime
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); path = root / 'data/orchestra/credential.key'
            path.parent.mkdir(parents=True); path.write_bytes(b'synthetic-not-a-real-key'); path.chmod(0o600)
            with mock.patch.object(runtime, 'ROOT', root), \
                 mock.patch('pathlib.Path.read_bytes', side_effect=AssertionError('key read')), \
                 mock.patch('builtins.open', side_effect=AssertionError('key open')), \
                 mock.patch('os.open', side_effect=AssertionError('key open')):
                observed = runtime.cipher_stat()
            self.assertEqual(observed['bytes'], len(b'synthetic-not-a-real-key'))
            self.assertEqual(observed['mode'], 0o600)
            self.assertNotIn('sha256', observed)

    def test_inspection_attempt_prevents_automatic_reexecution(self):
        runtime = self.f.runtime
        context = {'files': self.f.files, 'q': self.f.q, 'cold': types.SimpleNamespace(process_absent=mock.Mock()),
                   'sourceManifestSHA256': self.f.manifest_sha, 'restorationProof': self.f.proof}
        payload = {'mode': 'inspect', 'sourceManifestSHA256': self.f.manifest_sha}
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory) / 'credential-cold-r15'
            with mock.patch.object(runtime, 'OUT', out), mock.patch.object(runtime, 'GATE_FILE', out / 'gate.json'), \
                 mock.patch.object(runtime, 'installed_identity'), \
                 mock.patch.object(runtime, 'phase', side_effect=ValueError('synthetic-stop')) as operation:
                with self.assertRaisesRegex(ValueError, 'reconcile without retry'):
                    runtime.run(payload, context)
                self.assertTrue((out / 'inspect-attempt-r15.json').exists())
                self.assertTrue((out / 'inspect-failure-r15.json').exists())
                with self.assertRaises(FileExistsError):
                    runtime.run(payload, context)
                self.assertEqual(operation.call_count, 1)

    def test_unknown_phase_is_rejected_before_context_or_native_access(self):
        with mock.patch.object(self.f.runtime, 'installed_identity', side_effect=AssertionError('host access')):
            with self.assertRaisesRegex(ValueError, 'only cold inspect/apply'):
                self.f.runtime.run({'mode': 'review'}, {})

    def test_apply_existing_native_marker_prevents_probe_and_update(self):
        runtime = self.f.runtime; q = self.f.q
        before = copy.deepcopy(self.f.receipt['before'])
        common = {key: value for key, value in self.f.receipt.items()
                  if key not in ('before', 'after', 'providerProbe')}
        payload = {'sourceManifestSHA256': self.f.manifest_sha,
                   'inspectionSHA256': c.sha(c.encoded(self.f.inspection)), 'key': 'synthetic-candidate',
                   'expiresAtEpoch': NOW + 14400}
        context = {'q': q, 'cold': self.f.modules['cold'], 'files': self.f.files}
        with mock.patch.object(runtime, 'cold_preflight', return_value=(before, '/synthetic/bun', {})), \
             mock.patch.object(runtime, 'base', return_value=common), \
             mock.patch.object(q, 'regular', return_value=(c.encoded(self.f.inspection), None)), \
             mock.patch.object(runtime.os.path, 'lexists', return_value=True), \
             mock.patch.object(q, 'probe', side_effect=AssertionError('probe')), \
             mock.patch.object(q, 'native', side_effect=AssertionError('native')):
            with self.assertRaisesRegex(ValueError, 'already attempted'):
                runtime.phase('apply', payload, context)

    def test_inspect_composes_one_initialization_then_readonly_native_inspection(self):
        runtime = self.f.runtime; q = self.f.q; cold = self.f.modules['cold']
        before = self.f.inspection['before']; after = self.f.inspection['after']
        context = {'files': self.f.files, 'q': q, 'cold': cold, 'restorationProof': self.f.proof}
        payload = {'sourceManifestSHA256': self.f.manifest_sha}
        order = []
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            def initialize(*args):
                self.assertTrue((out / 'initialization-attempt-r15.json').exists())
                self.assertEqual(args[0], self.f.files['historical/initialize-credential-cold-r13.ts'])
                order.append('initialize')
                return self.f.inspection['nativeInitializationReadback']
            def inspect(mode, source, *args):
                self.assertEqual(mode, 'inspect')
                self.assertEqual(source, self.f.files['native_credential_r15.ts'])
                order.append('inspect')
                return self.f.native('inspect')
            with mock.patch.object(runtime, 'OUT', out), \
                 mock.patch.object(runtime, 'cold_preflight', side_effect=[
                     (before, '/synthetic/bun', {}), (before, '/synthetic/bun', {}),
                     (after, '/synthetic/bun', {}), (after, '/synthetic/bun', {})]), \
                 mock.patch.object(runtime, 'source_baseline') as baseline, \
                 mock.patch.object(cold, 'initialize', side_effect=initialize), \
                 mock.patch.object(q, 'native', side_effect=inspect):
                result = runtime.phase('inspect', payload, context)
            baseline.assert_called_once_with(context, before)
        self.assertEqual(order, ['initialize', 'inspect'])
        self.assertEqual(result['nativeUpdateCount'], 0)
        self.assertEqual(result['nativeInitializationDelta'], self.f.inspection['nativeInitializationDelta'])

    def test_apply_composes_probe_single_update_and_fresh_verify_under_same_boundary(self):
        runtime = self.f.runtime; q = self.f.q
        before = self.f.receipt['before']; after = self.f.receipt['after']
        context = {'files': self.f.files, 'q': q, 'cold': self.f.modules['cold'], 'restorationProof': self.f.proof}
        payload = {'sourceManifestSHA256': self.f.manifest_sha,
                   'inspectionSHA256': c.sha(c.encoded(self.f.inspection)),
                   'key': 'synthetic-candidate', 'expiresAtEpoch': NOW + 14400}
        order = []
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            q.save(out / 'cold-inspection-readback-r15.json', self.f.inspection)
            def probe(key, expiry):
                self.assertEqual(key, 'synthetic-candidate'); order.append('probe')
                return self.f.receipt['providerProbe']
            def native(mode, source, binary, env, inspection_sha=None, key=None):
                self.assertEqual(source, self.f.files['native_credential_r15.ts'])
                self.assertEqual(key, 'synthetic-candidate')
                if mode == 'apply':
                    self.assertEqual(inspection_sha, payload['inspectionSHA256'])
                    q.save(out / 'native-update-attempt.json', {'synthetic': True})
                else:
                    self.assertEqual(mode, 'verify')
                    self.assertTrue((out / 'native-update-attempt.json').exists())
                order.append(mode)
                return self.f.native(mode)
            with mock.patch.object(runtime, 'OUT', out), mock.patch.object(runtime, 'GATE_FILE', out / 'gate.json'), \
                 mock.patch.object(runtime, 'cold_preflight', side_effect=[
                     (before, '/synthetic/bun', {}), (before, '/synthetic/bun', {}), (after, '/synthetic/bun', {})]), \
                 mock.patch.object(q, 'probe', side_effect=probe), mock.patch.object(q, 'native', side_effect=native), \
                 mock.patch.object(runtime.time, 'time', return_value=NOW + 5):
                result = runtime.phase('apply', payload, context)
        self.assertEqual(order, ['probe', 'apply', 'verify'])
        self.assertEqual(result['nativeUpdateCount'], 1)
        self.assertEqual(result['changedCredentialColumns'], ['value', 'time_updated'])
        self.assertFalse(result['sessionServiceConstructed'])

    def test_owner_inspect_never_opens_auth(self):
        self.owner_case('inspect')

    def test_owner_apply_sends_candidate_only_through_stdin(self):
        self.owner_case('apply')

    def owner_case(self, mode):
        receipt = self.f.inspection if mode == 'inspect' else self.f.receipt
        packet = {'mode': mode, 'executionHost': HOST, 'sourceManifestSHA256': self.f.manifest_sha,
                  'restorationProof': self.f.proof}
        answer = {'state': receipt['state'], 'receipt': receipt, 'receiptSHA256': c.sha(c.encoded(receipt))}
        candidate = mock.Mock(return_value=('SYNTHETIC_PRIVATE_CANDIDATE', NOW + 14400))
        if mode == 'inspect':
            candidate.side_effect = AssertionError('inspect auth')
        owner = types.SimpleNamespace(candidate=candidate)
        sent = []
        def run(argv, **kwargs):
            self.assertNotIn('SYNTHETIC_PRIVATE_CANDIDATE', repr(argv))
            sent.append(c.decode(kwargs['input']))
            return types.SimpleNamespace(returncode=0, stdout=c.encoded(answer))
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory) / 'owner-operation'
            with mock.patch.object(entry, 'load_primitives', return_value={'owner': owner}), \
                 mock.patch.object(entry.subprocess, 'run', side_effect=run):
                entry.owner_run(packet, self.f.files, '/synthetic/credentials', '/synthetic/restore',
                                '/synthetic/historical-r2', out)
            written = b''.join(path.read_bytes() for path in out.iterdir() if path.is_file())
            self.assertNotIn(b'SYNTHETIC_PRIVATE_CANDIDATE', written)
        if mode == 'apply':
            self.assertEqual(candidate.call_count, 1)
            self.assertEqual(sent[0]['key'], 'SYNTHETIC_PRIVATE_CANDIDATE')
        else:
            candidate.assert_not_called()
            self.assertNotIn('key', sent[0])

    def test_custody_qualified_wrappers_and_cadence_remain_exact(self):
        for name in ('custody_watch_r11.py', 'custody_ssh_r11.py'):
            self.assertEqual(c.sha(self.f.files[name]), c.PINS[name])
        binding = {'executionHost': HOST, 'checkpointDirectory': '/synthetic/checkpoints'}
        argv = launcher.watcher_argv(binding, Path('/synthetic/binding'), 'a' * 64,
                                     self.f.manifest_sha, 'age1synthetic')
        for option, expected in (('--interval-seconds', '180'), ('--max-runtime-seconds', '18000'),
                                 ('--max-consecutive-failures', '3')):
            self.assertEqual(argv[argv.index(option) + 1], expected)
        self.assertEqual(c.POLICY['nativeAckMaxAgeSeconds'], 900)
        self.assertNotIn('--once', argv)
        self.assertEqual(custody.verify_package(self.f.manifest_sha)['qualifiedWatcherSHA256'],
                         custody.QUALIFIED_SHA)
        for field, message in (
            ('qualifiedWatcherSHA256', 'qualified watcher projection differs'),
            ('predecessorColdEvidence', 'historical COLD lineage differs'),
        ):
            with self.subTest(field=field):
                changed = c.encoded({**self.f.manifest, field: None})
                files = {**self.f.files, 'source-manifest.json': changed}
                with self.assertRaisesRegex(ValueError, message):
                    c.package(files, c.sha(changed))
        with self.assertRaises(ValueError):
            custody.validate_host(dict(c.SOURCE_HOST))

    def test_current_verify_does_not_call_probe_even_when_validity_is_required(self):
        with mock.patch.object(self.f.q, 'probe', side_effect=AssertionError('provider')), \
             mock.patch.object(self.f.q, 'native', side_effect=AssertionError('native')):
            self.assertEqual(self.f.verify()['requiredValiditySeconds'], 3600)

if __name__ == '__main__':
    unittest.main()
