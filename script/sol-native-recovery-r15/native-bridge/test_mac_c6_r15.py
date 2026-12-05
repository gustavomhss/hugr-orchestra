"""Source-only tests; fixture execution is restricted to hosted Linux."""
import copy
import importlib.util
from pathlib import Path
import unittest

import c6_control_addendum_r15 as legacy
import bridge_common_r15 as common
import bridge_control_addendum_r15 as control
import mac_c6_r15 as mac


class MacC6AdapterTests(unittest.TestCase):
    def setUp(self):
        fixture = Path(__file__).parents[2] / 'sol-v11-transport-materializer-r13' / 'qualified'
        self.originals = {name: (fixture / name).read_bytes() for name in legacy.SOURCE_PINS}
        document = '5f9a2c3e-1b7d-4a8c-9e0f-123456789abc'
        version = '7a1c3e5f-2b8d-4c9e-a0f1-23456789abcd'
        self.proof = {'documentID': document, 'publishedVersionID': version,
                      'publication': {'documentID': document, 'activeVersionID': version,
                          'livePublicationChecksum': '1' * 64, 'immutableVersionBodyChecksum': '2' * 64},
                      'planRevisionID': 'evt_plan', 'contextRecordID': 'evt_context',
                      'revisionHash': 'a' * 64, 'contextHash': 'b' * 64,
                      'sourceManifestSHA256': 'c' * 64, 'proofSHA256': 'd' * 64,
                      'authoredSprintSHA256': '3' * 64,
                      'materialization': {'schemaIdentifier': 'RelaySprint.Sprint', 'digest': '4' * 64,
                                          'byteLength': 25389}}

    def test_originals_roundtrip_with_real_mac_parameter(self):
        result = mac.derive(self.originals, self.proof, '/Users/owner/actual-case', 'a' * 40)
        self.assertEqual(mac.reverse(result), self.originals)
        verifier = result['files']['verify-sol-materialization.ts']
        self.assertIn(b'SOL_WORKTREE: "/Users/owner/actual-case"', verifier)
        self.assertIn(b'const worktree = "/home/runner/work/hugr-orchestra/hugr-orchestra"', verifier)

    def test_rejects_source_and_binding_tampering(self):
        result = mac.derive(self.originals, self.proof, '/Users/owner/actual-case', 'a' * 40)
        tampered = copy.deepcopy(result)
        tampered['files']['verify-sol-workflow-catalog.ts'] += b'\n'
        with self.assertRaises(ValueError):
            mac.reverse(tampered)
        tampered = copy.deepcopy(result)
        tampered['metadata']['schema'] = 'unrelated-schema'
        with self.assertRaises(ValueError):
            mac.reverse(tampered)
        with self.assertRaises(ValueError):
            mac.derive(self.originals, self.proof, '/tmp/pretend-mac', 'a' * 40)
        with self.assertRaises(ValueError):
            mac.derive(self.originals, self.proof, '/Users/owner/../different-case', 'a' * 40)
        with self.assertRaises(ValueError):
            mac.derive(self.originals, self.proof, '/Users/owner/actual-case', 'not-a-commit')
        changed = copy.deepcopy(self.proof)
        changed['publication']['activeVersionID'] = '00000000-0000-0000-0000-000000000000'
        with self.assertRaises(ValueError):
            mac.derive(self.originals, changed, '/Users/owner/actual-case', 'a' * 40)


class ProjectionChecks(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).parents[2] / 'sol-mac-native/c6_worker.py'
        spec = importlib.util.spec_from_file_location('qualified_mac_c6_worker', path)
        self.worker = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.worker)
        host = {'kind': 'mac-local', 'caseWorktree': '/Users/owner/case'}
        host['hostID'] = self.worker.sha(self.worker.canonical(host))
        receipt = {'executionHost': host, 'readOnly': True, 'nativeEventsCreated': False,
                   'planID': 'plan', 'contextID': 'context'}
        self.value = {'schema': 'sol-mac-c6-projection-r15-v1', 'executionHost': host,
            'planID': 'plan', 'contextID': 'context', 'sessionID': self.worker.SESSION,
            'comparisonSessionID': 'other', 'currentCatalogCallID': 'call', 'afterSeq': 10,
            'nativeSchema': {}, 'nativeRows': {}, 'authoringSchema': {}, 'authoringRows': {},
            'sourceReceipt': receipt, 'caseManifest': {}, 'publication': {},
            'ownerAgeRecipient': 'age1' + 'a' * 58}
        names = ('nativeSchema', 'nativeRows', 'authoringSchema', 'authoringRows')
        receipt['projectionHashes'] = {name: self.worker.sha(self.worker.canonical(self.value[name])) for name in names}
        self.value['requestID'] = self.worker.sha(self.worker.canonical(self.value))

    def test_projection_rejects_changed_host_and_unknown_fields(self):
        valid = self.value
        self.assertEqual(self.worker.validate_projection(valid, valid['requestID']), valid)
        for mutate in ('host', 'schema', 'namespace', 'receipt'):
            changed = copy.deepcopy(valid)
            if mutate == 'host':
                changed['executionHost']['caseWorktree'] = '/Users/other/case'
            if mutate == 'schema':
                changed['schema'] = 'unexpected'
            if mutate == 'namespace':
                changed['credential'] = 'must never be transported'
            if mutate == 'receipt':
                changed['sourceReceipt']['nativeEventsCreated'] = True
            changed['requestID'] = self.worker.sha(self.worker.canonical({k: v for k, v in changed.items() if k != 'requestID'}))
            with self.subTest(mutate=mutate), self.assertRaises(ValueError):
                self.worker.validate_projection(changed, changed['requestID'])

    def test_projection_refuses_relabelled_request(self):
        with self.assertRaises(ValueError):
            self.worker.validate_projection(self.value, 'a' * 64)

    def test_host_and_result_mismatch_are_rejected_before_observation(self):
        binding = {'executionHost': {'hostID': 'different-host'}}
        with self.assertRaises(ValueError):
            mac.check_result(binding, self.value, {}, {}, {}, expected_sequence=10,
                             workflow_source='a' * 40, live_before={}, live_after={})
        binding = {'executionHost': self.value['executionHost']}
        with self.assertRaises(ValueError):
            mac.check_result(binding, self.value, {'planID': 'different-plan'}, {}, {}, expected_sequence=10,
                             workflow_source='a' * 40, live_before={}, live_after={})

    def test_hosted_job_requires_exact_success_source_and_job(self):
        result = {'runID': '123', 'jobID': '456', 'attempt': '1'}
        run = {'id': 123, 'run_attempt': 1, 'head_sha': 'a' * 40, 'event': 'workflow_dispatch',
               'head_branch': 'sol-mac-native', 'path': '.github/workflows/sol-mac-c6.yml',
               'repository': {'id': 1405035578}, 'status': 'completed', 'conclusion': 'success'}
        job = {'id': 456, 'run_id': 123, 'run_attempt': 1, 'name': 'Mac C6', 'runner_name': 'actual-linux',
               'labels': ['ubuntu-24.04'], 'status': 'completed', 'conclusion': 'success'}
        mac.check_hosted_job(result, run, job, 'a' * 40)
        for changed_run, changed_job in ((dict(run, head_sha='b' * 40), job),
                                         (run, dict(job, id=789)), (run, dict(job, conclusion='failure'))):
            with self.assertRaises(ValueError):
                mac.check_hosted_job(result, changed_run, changed_job, 'a' * 40)


class MacPlanIdentityTests(unittest.TestCase):
    def test_mac_plan_has_no_invented_actions_host_and_requires_real_fixture(self):
        host = {'kind': 'mac-local', 'bootID': '00000000-0000-0000-0000-000000000001',
                'hostname': 'mac', 'operatorUID': 501, 'runtimePID': 123, 'runtimeStartedAt': 'actual-ps-value',
                'runtimeRoot': '/Users/owner/runtime', 'profileRoot': '/Users/owner/profile',
                'caseWorktree': '/Users/owner/case', 'runtimeCommit': 'a' * 40, 'runtimeTree': 'b' * 40}
        host['hostID'] = mac.sha(mac.canonical(host))
        checked = {'executionHost': host, 'planRevisionID': 'plan', 'contextRecordID': 'context',
                   'revisionHash': 'c' * 64, 'contextHash': 'd' * 64, 'catalogAfterSeq': 11}
        catalog = {'call': {'id': 'call'}, 'success': {'id': 'success'}}
        proof_raw = common.encoded({'catalog': common.asset(common.encoded(catalog))})
        plan = {'sources': {'controlProof': common.asset(proof_raw)}}
        env = {'checkControlAddendumProof': lambda raw: checked}
        value = control.bind_control_plan(plan, common.parsed(proof_raw), env)
        self.assertEqual(value['executionHost'], host)
        self.assertTrue({'hostRun', 'hostJob', 'hostAttempt'}.isdisjoint(value))
        with self.assertRaises(ValueError):
            control.bind_c6_readback(b'{}', proof_raw, {}, {}, env)


if __name__ == '__main__':
    unittest.main()
