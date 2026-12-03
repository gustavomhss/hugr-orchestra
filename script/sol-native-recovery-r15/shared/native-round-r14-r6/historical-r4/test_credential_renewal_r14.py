"""Synthetic composition tests for actual qualified refresh source and the new R14 consumer."""
import copy
import json
import os
from pathlib import Path
import socket
import sqlite3
import subprocess
import sys
from types import SimpleNamespace
import unittest
from unittest import mock

import credential_renewal_evidence_r14 as renewal
import native_c2_round_r14 as entry
import qualified_handoff_loader_r13 as loader
import qualified_qualification_r13 as qualifier
import round_contract_r14 as c
import round_guard_r14 as guard
import round_prepare_r14 as prep
from synthetic_round_fixture import Fixture, HOST, MANIFEST, PINS

HERE = Path(__file__).resolve().parent

class RenewalCompositionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = Path(os.environ['R14_REFRESH_SOURCE']).resolve()
        raw = (source / 'source-manifest.json').read_bytes()
        if c.sha(raw) != renewal.REFRESH_MANIFEST:
            raise ValueError('Test composition requires the exact frozen refresh source')
        cls.refresh_manifest = json.loads(raw)
        cls.refresh_files = {'source-manifest.json': raw}
        cls.refresh_files.update({row['path']: (source / row['path']).read_bytes()
                                  for row in cls.refresh_manifest['files']})
        with mock.patch.dict(sys.modules):
            entry.load('refresh_receipt_r14', cls.refresh_files['refresh_receipt_r14.py'],
                       source / 'refresh_receipt_r14.py')
            entry.load('credential_refresh_r14', cls.refresh_files['credential_refresh_r14.py'],
                       source / 'credential_refresh_r14.py')
            cls.fixture_module = entry.load('r14r2_qualified_refresh_fixture',
                cls.refresh_files['test_credential_refresh_r14.py'], source / 'test_credential_refresh_r14.py')
        directory = Path(os.environ['R14_HANDOFF_SOURCE']).resolve()
        files, h = loader.bootstrap(directory, c.DEPENDENCIES['handoff'])
        cls.modules = h['handoff_source_r13'].load_qualified(files, directory)

    def setUp(self):
        self.receipt, self.cold, _, self.now = self.fixture_module.receipt_fixture(HOST)
        self.host = copy.deepcopy(HOST)
        self.receipt['executionHost'] = copy.deepcopy(self.host)
        self.cold['executionHost'] = copy.deepcopy(self.host)
        self.receipt['originalColdGateSHA256'] = PINS['coldGateSHA256']
        self.actual_values = {}
        for boundary in ('before', 'after'):
            self.receipt[boundary]['guard']['executionHost'] = copy.deepcopy(self.host)
            self.receipt[boundary]['guard']['coldGateSHA256'] = PINS['coldGateSHA256']
            for row in self.receipt[boundary]['database']['credentials']:
                tag = 'after' if boundary == 'after' and row['id'] == self.receipt['credentialID'] else 'before'
                value = 'enc:v1:synthetic-' + tag + '-' + row['id']
                row['valueSHA256'] = c.sha(value.encode())
                if boundary == 'after':
                    self.actual_values[row['id']] = value
        self.cold['after']['database']['credentials'] = copy.deepcopy(self.receipt['before']['database']['credentials'])
        self.receipt['oldColdReceiptSHA256'] = c.sha(c.encoded(self.cold))
        self.cold_evidence = {'receipt': self.cold, 'gateSHA256': PINS['coldGateSHA256']}
        self.actual_rows = copy.deepcopy(self.receipt['after']['database']['credentials'])
        count = self.refresh_manifest['testCount']
        # These run/job IDs and test logs are synthetic fixtures, never actual qualification claims.
        run = {'id': 91001, 'run_attempt': 1, 'head_sha': 'c' * 40, 'status': 'completed', 'conclusion': 'success',
               'path': renewal.REFRESH_WORKFLOW, 'head_branch': 'sol-v11-operators',
               'repository': {'full_name': 'gustavomhss/hugr-orchestra'}}
        jobs = {'jobs': [{'id': 91002, 'run_id': run['id'], 'run_attempt': 1, 'head_sha': run['head_sha'],
                         'status': 'completed', 'conclusion': 'success', 'labels': ['ubuntu-24.04']}]}
        metadata = {'schema': 'sol-github-qualification-context-r13', 'runID': run['id'], 'attempt': 1,
                    'headSHA': run['head_sha'], 'workflow': renewal.REFRESH_WORKFLOW}
        roster = {'schema': 'sol-r13-source-roster', 'sourceManifestSHA256': renewal.REFRESH_MANIFEST,
                  'files': self.refresh_manifest['files'], 'status': 'PASS'}
        results = {'schema': 'sol-r13-unittest-results', 'expectedTests': count, 'discoveredTests': count,
                   'testsRun': count, 'successful': True, 'failures': [], 'errors': [], 'skipped': [],
                   'expectedFailures': [], 'unexpectedSuccesses': []}
        self.bundle = {'files': {name: c.asset(raw) for name, raw in self.refresh_files.items()},
                       'evidence': {name: c.asset(c.encoded(value)) for name, value in
                           {'run': run, 'jobs': jobs, 'runMetadata': metadata, 'roster': roster, 'results': results}.items()},
                       'jobID': 91002, 'receipt': c.asset(c.encoded(self.receipt)),
                       'originalColdReceipt': c.asset(c.encoded(self.cold))}
        self.bundle['evidence']['log'] = c.asset(('Ran ' + str(count) + ' tests in 0.001s\n\nOK\n').encode())
        boundary_raw, _, _, _ = self.fixture_module.boundary_fixture(self.host)
        self.bundle['observedBoundary'] = c.asset(boundary_raw)
        self.production_boundary_loader = renewal.boundary_checker
        fixture_sha = c.sha(boundary_raw); fixture_bytes = len(boundary_raw)
        def fixture_boundary_loader(files):
            module = self.production_boundary_loader(files)
            # Test-only raw pin: no private actual7ce proof is published in synthetic CI.
            module.BOUNDARY_SHA256 = fixture_sha
            module.BOUNDARY_BYTES = fixture_bytes
            return module
        patch = mock.patch.object(renewal, 'boundary_checker', side_effect=fixture_boundary_loader)
        patch.start(); self.addCleanup(patch.stop)
        pins = mock.patch.dict(PINS, {'bindingSHA256': self.fixture_module.FULL_BOUNDARY.BINDING_SHA256})
        pins.start(); self.addCleanup(pins.stop)


    def check(self, bundle=None):
        return renewal.validate_bundle(bundle or self.bundle, self.host, qualifier, now=self.now, require_valid=True)

    def current(self, *, evidence=None, raw=None, rows=None, now=None, require_valid=True):
        return renewal.current(self.bundle, self.host, qualifier, evidence or self.cold_evidence,
            raw if raw is not None else c.unpack(self.bundle['receipt']),
            rows if rows is not None else self.actual_rows,
            self.now if now is None else now, require_valid)

    def edit_evidence(self, name, edit):
        value = json.loads(c.unpack(self.bundle['evidence'][name]))
        edit(value)
        self.bundle['evidence'][name] = c.asset(c.encoded(value))

    def test_full_compound_proof_uses_only_pure_validation(self):
        original = c.encoded(self.cold)
        with mock.patch.object(os, 'open', side_effect=AssertionError('I/O forbidden')), \
             mock.patch.object(sqlite3, 'connect', side_effect=AssertionError('DB forbidden')), \
             mock.patch.object(subprocess, 'run', side_effect=AssertionError('Process forbidden')), \
             mock.patch.object(subprocess, 'Popen', side_effect=AssertionError('Process forbidden')), \
             mock.patch.object(socket, 'create_connection', side_effect=AssertionError('Network forbidden')):
            value = self.current()
        self.assertEqual(value['receipt']['credentials'], self.actual_rows)
        self.assertEqual(value['qualification']['sourceManifestSHA256'], renewal.REFRESH_MANIFEST)
        self.assertEqual(value['originalColdReceiptSHA256'], c.sha(original))
        self.assertEqual(c.encoded(self.cold), original)
        self.assertFalse(value['historicalColdRelabeled'])

    def test_changed_qualified_validator_bytes_are_rejected(self):
        self.bundle['files']['refresh_receipt_r14.py'] = c.asset(b'raise AssertionError("unqualified")\n')
        with self.assertRaisesRegex(ValueError, 'source bytes changed'):
            self.check()

    def test_missing_source_member_is_rejected(self):
        del self.bundle['files']['native-source-derivation.json']
        with self.assertRaisesRegex(ValueError, 'source roster'):
            self.check()

    def test_wrong_workflow_or_nonlinux_qualification_is_rejected(self):
        saved = copy.deepcopy(self.bundle)
        for name, edit in (
            ('run', lambda value: value.update(path='.github/workflows/old-cold.yml')),
            ('jobs', lambda value: value['jobs'][0].update(labels=['macos-14'])),
            ('runMetadata', lambda value: value.update(headSHA='d' * 40))):
            self.bundle = copy.deepcopy(saved)
            self.edit_evidence(name, edit)
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.check()

    def test_failed_results_or_log_are_rejected(self):
        saved = copy.deepcopy(self.bundle)
        self.edit_evidence('results', lambda value: value.update(errors=[{'id': 'synthetic.failure'}]))
        with self.assertRaises(ValueError):
            self.check()
        self.bundle = saved
        self.bundle['evidence']['log'] = c.asset(b'FAILED (errors=1)\n')
        with self.assertRaises(ValueError):
            self.check()

    def test_actual_remote_receipt_must_match_exact_bytes(self):
        with self.assertRaisesRegex(ValueError, 'remote exclusive refresh receipt differs'):
            self.current(raw=c.unpack(self.bundle['receipt']) + b'\n')

    def test_current_nine_rows_must_match_proved_after(self):
        rows = copy.deepcopy(self.actual_rows)
        rows[-1]['valueSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'current nine sealed rows'):
            self.current(rows=rows)

    def test_actual_old_cold_receipt_is_not_replaced_by_renewal(self):
        evidence = copy.deepcopy(self.cold_evidence)
        evidence['receipt']['candidateExpiresAtEpoch'] += 1
        with self.assertRaisesRegex(ValueError, 'actual immutable COLD receipt/gate'):
            self.current(evidence=evidence)

    def test_actual_cold_gate_is_independently_bound(self):
        evidence = copy.deepcopy(self.cold_evidence); evidence['gateSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'actual immutable COLD receipt/gate'):
            self.current(evidence=evidence)

    def test_another_execution_host_is_rejected(self):
        self.host['jobID'] += 1
        with self.assertRaisesRegex(ValueError, 'identity or historical raw link'):
            self.check()

    def test_renewed_validity_uses_actual_current_time_and_readonly_observe(self):
        threshold = self.receipt['candidateExpiresAtEpoch'] - 3600
        self.assertEqual(self.current(now=threshold)['receipt']['remainingValiditySeconds'], 3600)
        with self.assertRaisesRegex(ValueError, 'insufficient current admission validity'):
            self.current(now=threshold + 1)
        observed = self.current(now=self.receipt['candidateExpiresAtEpoch'] + 1, require_valid=False)
        self.assertFalse(observed['receipt']['validityRequired'])
        self.assertFalse(observed['nativeInputSubmittedByConsumer'])

    def test_noncanonical_or_relabelled_raw_receipt_is_rejected(self):
        self.bundle['receipt'] = c.asset(json.dumps(self.receipt).encode())
        with self.assertRaisesRegex(ValueError, 'raw canonical bytes differ'):
            self.check()

    def test_new_plan_preserves_original_fourteen_constraints_and_binds_renewal(self):
        fixture = Fixture(self.modules, qualifier); self.addCleanup(fixture.close)
        plan = c.prepare_plan(fixture.raws, fixture.c2_bundle, HOST, PINS, MANIFEST,
            fixture.modules['native_recovery_contract_r13'], qualifier, self.bundle)
        original = json.loads(fixture.raws['originalPlan'])
        self.assertEqual(plan['input']['constraints'][:-1], original['constraints'])
        self.assertEqual(c.unpack(plan['sources']['originalIntent']), fixture.raws['originalIntent'])
        self.assertEqual(c.unpack(plan['sources']['credentialRenewal']), c.encoded(self.bundle))
        self.assertEqual(plan['credentialRenewalEvidence']['refreshReceiptSHA256'], c.sha(c.encoded(self.receipt)))
        self.assertEqual(prep.validate_preparation(plan, MANIFEST, fixture.modules, qualifier), plan)
        altered = copy.deepcopy(plan)
        altered['credentialRenewalEvidence']['refreshReceiptSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'deterministic actual evidence'):
            prep.validate_preparation(altered, MANIFEST, fixture.modules, qualifier)

    def test_fresh_validation_review_and_authority_retain_renewal_separately(self):
        fixture = Fixture(self.modules, qualifier); self.addCleanup(fixture.close)
        fixture.plan = c.prepare_plan(fixture.raws, fixture.c2_bundle, HOST, PINS, MANIFEST,
            fixture.modules['native_recovery_contract_r13'], qualifier, self.bundle)
        fixture.plan_observation = fixture.make_plan_observation()
        fixture.c6 = fixture.make_c6()
        fixture.validation = prep.prepare_validation(c.encoded(fixture.plan), c.encoded(fixture.plan_observation),
            c.encoded(fixture.c6), MANIFEST, fixture.modules, qualifier)
        fixture.validation_observation = fixture.make_validation_observation()
        fixture.review = prep.prepare_review(c.encoded(fixture.validation), c.encoded(fixture.validation_observation),
            MANIFEST, fixture.modules, qualifier)
        authority = prep.authority(c.encoded(fixture.review), c.encoded(fixture.make_review_observation()),
            MANIFEST, fixture.modules, qualifier)
        self.assertEqual(authority['credentialRenewalEvidence'], fixture.plan['credentialRenewalEvidence'])
        self.assertEqual(authority['state']['credentialRenewalEvidence'], authority['credentialRenewalEvidence'])
        self.assertIn(c.sha(c.encoded(self.receipt)), fixture.validation['input']['workCard'])
        self.assertFalse(authority['ownerConsentCreated'])
        self.assertFalse(authority['taskCreated'])

    def test_live_credential_seam_reads_new_rows_and_actual_receipt_without_rehydration(self):
        columns = [name for name in self.actual_rows[0] if name not in ('valueClass', 'valueSHA256')] + ['value']
        values = [tuple(self.actual_values[row['id']] if name == 'value' else row[name] for name in columns)
                  for row in self.actual_rows]
        cursor = mock.MagicMock(); cursor.description = [(name,) for name in columns]
        cursor.__iter__ = mock.Mock(return_value=iter(values))
        db = mock.Mock(); db.execute.return_value = cursor
        cold = SimpleNamespace(q=SimpleNamespace(MIN_VALIDITY=3600, CID=self.receipt['credentialID']))
        reader = mock.Mock(return_value=c.unpack(self.bundle['receipt']))
        with mock.patch.object(guard.time, 'time', return_value=self.now):
            value = guard.credential(db, self.cold_evidence, cold, True, renewal_bundle=self.bundle,
                host=self.host, qualifier=qualifier, reader=reader)
        reader.assert_called_once_with(Path(renewal.RECEIPT_PATH))
        self.assertEqual(value['expiresAtEpoch'], self.receipt['candidateExpiresAtEpoch'])
        self.assertTrue(value['refreshClaimed'])
        self.assertFalse(value['valueDisclosed'])

    def test_original_53_tests_and_native_phase_engine_are_preserved_byte_exact(self):
        raw = (HERE / 'historical-round-r14-source-manifest.json').read_bytes()
        self.assertEqual(c.sha(raw), renewal.BASE_ROUND_MANIFEST)
        old = {row['path']: row for row in json.loads(raw)['files']}
        for name in ('test_native_c2_round_r14.py', 'synthetic_round_fixture.py', 'round_runtime_r14.py',
                     'run_c6_r14.sh', 'qualified_handoff_loader_r13.py', 'qualified_qualification_r13.py'):
            content = (HERE / name).read_bytes()
            self.assertEqual(len(content), old[name]['bytes'])
            self.assertEqual(c.sha(content), old[name]['sha256'])

    def test_production_full_boundary_pin_rejects_synthetic_raw_even_with_claimed_receipt(self):
        with mock.patch.object(renewal, 'boundary_checker', self.production_boundary_loader):
            with self.assertRaisesRegex(ValueError, 'actual-pinned-full-boundary'):
                self.check()

    def test_boundary_projection_and_all_thirteen_receipt_heads_are_required(self):
        saved = copy.deepcopy(self.receipt)
        for mode in ('projection', 'missing-head'):
            value = copy.deepcopy(saved)
            if mode == 'projection':
                value['observedBoundary']['currentDescriptorsSHA256'] = '0' * 64
            else:
                sid = next(iter(self.fixture_module.FULL_BOUNDARY.DISPATCH_HEADS))
                for phase in ('before', 'after'):
                    del value[phase]['database']['sessionHeads'][sid]
            self.bundle['receipt'] = c.asset(c.encoded(value))
            with self.subTest(mode=mode), self.assertRaisesRegex(ValueError, 'receipt-.*boundary|receipt-current-thirteen'):
                self.check()

    def test_previous_round_69_test_manifest_remains_a_separate_frozen_source(self):
        raw = (HERE / 'historical-round-r14-r2-source-manifest.json').read_bytes()
        self.assertEqual(c.sha(raw), '4d5f23de9c83d5df75b1dd56de211f457d7ad2d41b4328b766b61a51558badf7')
        previous = json.loads(raw)
        self.assertEqual(previous['testCount'], 69)
        self.assertEqual(previous['externalDependencies']['credentialRefreshSourceManifestSHA256'],
                         '76313c1d55c58cc23c90c970b11c203d93e48e60bd6d7c59ce52ee88c4fa8afd')
