"""Synthetic request, report, attempt, and artifact checks; no GitHub calls."""
import io
import json
import stat
import unittest
import zipfile

import package_driver as d


class PackageDriverTests(unittest.TestCase):
    def setUp(self):
        value = {'schema': d.SCHEMA, 'repository': d.REPOSITORY, 'repositoryID': d.REPOSITORY_ID,
            'workflowSource': 'a' * 40, 'workflowRef': d.REF, 'workflowPath': d.WORKFLOW,
            'snapshotCommit': 'b' * 40, 'candidateTree': 'c' * 40, 'baseHead': d.CASE_HEAD,
            'sourceBlobs': {d.WRITE_PATHS[0]: 'd' * 40, d.WRITE_PATHS[1]: 'e' * 40},
            'writePaths': list(d.WRITE_PATHS),
            'expectedCases': [{'file': d.WRITE_PATHS[1], 'name': 'one accepted case'}],
            'identity': {'executionSessionID': 'ses_ABCDEFGHIJKLMNOPQRSTuvwx', 'assistantMessageID': 'evt_synthetic',
                'tokenSHA256': 'f' * 64, 'expected': {'position': 'native', 'attempt': 1, 'ledgerSeq': 8},
                'reviewID': 'evt_review_synthetic', 'hostedChecksDigest': '1' * 64,
                'holdChallenge': '2' * 32}}
        value['requestID'] = d.sha(d.canonical(value))
        self.request = value

    def test_accepts_exact_two_path_request(self):
        self.assertIs(d.validate_request(self.request), self.request)

    def test_execution_session_is_bound_by_request_digest_not_parent_session_constant(self):
        self.assertNotEqual(self.request['identity']['executionSessionID'], d.SESSION)
        self.assertIs(d.validate_request(self.request), self.request)
        changed = json.loads(json.dumps(self.request))
        changed['identity']['executionSessionID'] = 'session-not-a-native-id'
        unsigned = dict(changed); unsigned.pop('requestID')
        changed['requestID'] = d.sha(d.canonical(unsigned))
        with self.assertRaises(ValueError): d.validate_request(changed)

    def test_stable_task_slot_rejects_new_review_or_snapshot_request_at_same_position(self):
        original = d.slot_record(self.request)
        self.assertIs(d.validate_slot(original, self.request), original)
        changed = json.loads(json.dumps(self.request))
        changed['identity']['reviewID'] = 'evt_new_review_synthetic'
        unsigned = dict(changed); unsigned.pop('requestID')
        changed['requestID'] = d.sha(d.canonical(unsigned))
        self.assertIs(d.validate_request(changed), changed)
        self.assertEqual(d.slot_record(changed)['slotID'], original['slotID'])
        with self.assertRaises(ValueError): d.validate_slot(original, changed)
        changed = json.loads(json.dumps(self.request))
        changed['candidateTree'] = '0' * 40
        unsigned = dict(changed); unsigned.pop('requestID')
        changed['requestID'] = d.sha(d.canonical(unsigned))
        self.assertEqual(d.slot_record(changed)['slotID'], original['slotID'])
        with self.assertRaises(ValueError): d.validate_slot(original, changed)

    def test_rejects_changed_digest_scope_extra_field_and_duplicate_case(self):
        changed = dict(self.request); changed['requestID'] = '0' * 64
        with self.assertRaises(ValueError): d.validate_request(changed)
        changed = dict(self.request); changed['writePaths'] = list(reversed(d.WRITE_PATHS))
        with self.assertRaises(ValueError): d.validate_request(changed)
        changed = dict(self.request); changed['unexpected'] = True
        with self.assertRaises(ValueError): d.validate_request(changed)
        changed = dict(self.request); changed['expectedCases'] = self.request['expectedCases'] * 2
        with self.assertRaises(ValueError): d.validate_request(changed)

    def test_accepts_exact_passing_report_and_rejects_failure_skip_or_counter_drift(self):
        report = (b'<testsuites tests="1" assertions="1" failures="0" errors="0" skipped="0">'
                  b'<testsuite name="error.test.ts" tests="1" assertions="1" failures="0" errors="0" skipped="0">'
                  b'<testcase classname="error" name="one accepted case" file="/runner/tree/packages/tui/test/util/error.test.ts" assertions="1"/>'
                  b'</testsuite></testsuites>')
        self.assertEqual(d.parse_report(report, self.request['expectedCases'], runner_cwd='/runner/tree/packages/tui',
            runner_worktree='/runner/tree'), self.request['expectedCases'])
        for bad in (report.replace(b'failures="0"', b'failures="1"', 1),
                    report.replace(b'assertions="1"/>', b'assertions="1"><skipped/></testcase>', 1),
                    report.replace(b'tests="1"', b'tests="2"', 1),
                    report.replace(b'/runner/tree/packages/tui/test/util/error.test.ts',
                                   b'/runner/escape/error.test.ts')):
            with self.assertRaises((ValueError, Exception)):
                d.parse_report(bad, self.request['expectedCases'], runner_cwd='/runner/tree/packages/tui',
                    runner_worktree='/runner/tree')

    def test_attempt_reconciliation_rejects_other_request_and_unknown_actor(self):
        raw = d.encoded(self.request)
        marker = {'schema': 'sol-native-package-attempt-v1', 'requestID': self.request['requestID'],
            'requestSHA256': d.sha(raw), 'createdAtEpoch': 1800000000.0, 'repository': d.REPOSITORY,
            'workflowSource': self.request['workflowSource'], 'workflowRef': d.REF,
            'dispatchMayHaveOccurred': True, 'actor': 'owner', 'snapshotTree': '9' * 40, 'workflowID': 17}
        self.assertEqual(d.validate_attempt(marker, raw, self.request['requestID']), marker)
        with self.assertRaises(ValueError): d.validate_attempt(marker, raw + b' ', self.request['requestID'])
        changed = dict(marker); changed['actor'] = ''
        with self.assertRaises(ValueError): d.validate_attempt(changed, raw, self.request['requestID'])

    def test_observe_only_requires_original_marker_and_never_authorizes_a_new_dispatch(self):
        d.require_operation_state(False, False, False)
        d.require_operation_state(True, True, False)
        d.require_operation_state(True, True, True)
        with self.assertRaises(ValueError): d.require_operation_state(True, False, False)
        with self.assertRaises(ValueError): d.require_operation_state(False, False, True)

    def test_matching_workflow_run_waits_while_pending_and_rejects_terminal(self):
        for status in ('queued', 'requested', 'waiting', 'pending'):
            with self.subTest(status=status):
                self.assertTrue(d.run_is_pending(status))
        self.assertFalse(d.run_is_pending('in_progress'))
        for status in ('completed', 'cancelled', 'failure', None):
            with self.subTest(status=status), self.assertRaises(ValueError):
                d.run_is_pending(status)

    def test_archive_requires_exact_three_regular_entries_and_proof_binds_run(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            for name in ('request.json', 'proof.json', 'package-report.xml'):
                archive.writestr(name, b'x')
        self.assertEqual(set(d.archive_payload(buffer.getvalue())), {'request.json', 'proof.json', 'package-report.xml'})
        bad_archive = io.BytesIO(buffer.getvalue())
        with zipfile.ZipFile(bad_archive, 'a') as archive:
            archive.writestr('../escape', b'x')
        with self.assertRaises(ValueError): d.archive_payload(bad_archive.getvalue())
        special = io.BytesIO()
        with zipfile.ZipFile(special, 'w') as archive:
            info = zipfile.ZipInfo('request.json')
            info.external_attr = (stat.S_IFIFO | 0o600) << 16
            archive.writestr(info, b'x')
            archive.writestr('proof.json', b'x')
            archive.writestr('package-report.xml', b'x')
        with self.assertRaises(ValueError): d.archive_payload(special.getvalue())
        proof = {'schema': 'sol-native-package-worker-v1', 'requestID': self.request['requestID'],
            'repository': d.REPOSITORY, 'repositoryID': d.REPOSITORY_ID,
            'workflowSource': self.request['workflowSource'], 'snapshotCommit': self.request['snapshotCommit'],
            'snapshotTree': '9' * 40, 'candidateTree': self.request['candidateTree'], 'baseHead': self.request['baseHead'],
            'sourceBlobs': self.request['sourceBlobs'], 'writePaths': self.request['writePaths'],
            'runnerWorktree': '/runner/tree', 'runnerCwd': '/runner/tree/packages/tui',
            'testFiles': [d.WRITE_PATHS[1]], 'platform': 'linux', 'githubActions': True, 'ci': True,
            'runnerOS': 'Linux', 'runnerName': 'hosted-1', 'runID': '7', 'runAttempt': '1',
            'leaseExpiresAt': 9999999999999, 'reportSHA256': '8' * 64,
            'testCases': self.request['expectedCases'], 'outcome': {'status': 'pass', 'exitCode': 0},
            'omniEnabled': True, 'authorizedCommand': 'cd /runner/tree/packages/tui && bun test'}
        self.assertIs(d.validate_proof(proof, self.request, repository_id=d.REPOSITORY_ID,
            workflow_source=self.request['workflowSource'], snapshot_tree='9' * 40, run_id=7, attempt=1), proof)
        mismatches = [
            ('runAttempt', '2'), ('workflowSource', '0' * 40), ('omniEnabled', False),
            ('runnerOS', 'Darwin'), ('candidateTree', '0' * 40), ('authorizedCommand', ''),
            ('testFiles', []), ('leaseExpiresAt', 1), ('unexpected', True),
        ]
        for key, value in mismatches:
            changed = dict(proof); changed[key] = value
            with self.subTest(field=key), self.assertRaises(ValueError):
                d.validate_proof(changed, self.request, repository_id=d.REPOSITORY_ID,
                    workflow_source=self.request['workflowSource'], snapshot_tree='9' * 40, run_id=7, attempt=1)
        with self.assertRaises(ValueError):
            d.validate_proof(proof, self.request, repository_id=d.REPOSITORY_ID,
                workflow_source=self.request['workflowSource'], snapshot_tree='9' * 40, run_id=7, attempt=2)


if __name__ == '__main__':
    unittest.main()
