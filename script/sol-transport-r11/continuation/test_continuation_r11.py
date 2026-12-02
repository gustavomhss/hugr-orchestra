"""Pure/fake regression tests. Run only in the actual GitHub Actions Linux job.

No real runtime, SSH, credential, native API or case checkout is accessed.
The synthetic execution host is test data and cannot qualify a live host.
"""
import base64
import contextlib
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import Mock, patch

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('continuation_r11', HERE / 'continuation_r11.py')
C = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(C)


def fixture(name):
    return (HERE / 'fixtures' / name).read_bytes()


def construction():
    binding = C.parse(fixture('restoration-binding.json'))
    host = {'runID': 90000000123, 'jobID': 90000000456, 'attempt': 1,
            'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
    binding_raw = C.encode(binding)
    helper_raw = b'# synthetic helper bytes for pure tests only\n'
    shared = {key: copy.deepcopy(binding[key]) for key in (
        'sourceHost', 'runtime', 'case', 'parentSessionID', 'projectID', 'boundary', 'nativeEvidence',
        'currentCase', 'cohort', 'supplement', 'configuration')}
    proof = {**copy.deepcopy(shared), 'schema': 'sol-current-state-restoration-r11',
             'executionHost': host, 'bindingSHA256': C.sha(binding_raw),
             'nativeInputsCreated': False, 'nativeVerdictCreated': False, 'nativeInputsPending': 0,
             'fullSourceFilesystemCaptureClaimed': False, 'finalHostIndexByteIdentityClaimed': False,
             'preservation': {key: True for key in (
                 'nativeEventsUnchanged', 'nativeV10AuthorityUnchanged', 'historicalCohortManifestUnchanged',
                 'recoveredIndexBytesUnchanged', 'refsUnchanged', 'approvedCleanCaseRestored',
                 'historicalHeldOverlayBytesPreserved', 'parkedArmPreserved', 'failedV9ArmPreserved', 'absentV10ArmPreserved')}}
    proof_raw = C.encode(proof)
    mapping = {**copy.deepcopy(shared), 'schema': 'sol-transport-recovery-map-r11',
               'executionHost': host, 'bindingSHA256': C.sha(binding_raw),
               'nativeInputsCreated': False, 'nativeVerdictCreated': False,
               'hostRoot': str(C.ROOT), 'caseDirectory': str(C.CASE),
               'bootstrapControllerReadbackSHA256': C.sha(proof_raw), 'helperSHA256': C.sha(helper_raw)}
    mapping_raw = C.encode(mapping)
    inventory = C.parse((HERE / 'immutable-inventory.template.json').read_bytes())
    inventory['mappingSHA256'], inventory['bootstrapProofSHA256'] = C.sha(mapping_raw), C.sha(proof_raw)
    sources = {
        'mapping': {'path': str(C.ROOT / 'operator/transport-map-r11.json'), 'raw': mapping_raw},
        'proof': {'path': str(C.ROOT / 'operator/current-state-restoration-bootstrap-r11.json'), 'raw': proof_raw},
        'binding': {'path': str(C.ROOT / 'operator/rehost-binding-r11.json'), 'raw': binding_raw},
        'helper': {'path': str(C.ROOT / 'operator/sol-native-transport-recovery-r11.py'), 'raw': helper_raw},
    }
    return sources, host, fixture('execution-intent.txt'), fixture('permissions-before.json'), \
        fixture('permissions-request.json'), C.encode(inventory), C.sha((HERE / 'continuation_r11.py').read_bytes())


class Cursor:
    def __init__(self, rows):
        self.rows = rows

    def __iter__(self):
        return iter(self.rows)

    def fetchone(self):
        return self.rows[0] if self.rows else None


class PermissionDB:
    def __init__(self, rows=None):
        self.rows = rows if rows is not None else [
            ('synthetic-permission-event', 7448, 'session.next.permission.changed.1',
             C.canonical({'sessionID': C.SID, 'permission': C.expected_permissions(True)}).decode())]

    def execute(self, query, parameters=()):
        if query.startswith('SELECT id,seq,type,data FROM event') and parameters == (C.SID, 7447):
            return Cursor(self.rows)
        raise AssertionError('Unexpected fake database query: ' + query)


@contextlib.contextmanager
def fake_database(db=None):
    yield db if db is not None else PermissionDB()


class ConstructionTests(unittest.TestCase):
    def test_frozen_six_field_task_and_exact_arm(self):
        task = C.task_input(fixture('execution-intent.txt'))
        self.assertEqual(set(task), {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'})
        self.assertEqual(task['authorizationID'], C.GRANT)
        self.assertEqual(task['writePaths'], ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'])
        self.assertEqual(C.sha(task['prompt'].encode()), C.INTENT_SHA)
        self.assertEqual(C.sha(('backend\0' + task['prompt'] + '\0').encode()), C.INTENT_HASH)
        self.assertEqual(C.arm_input(), {'name': 'relay-arm', 'arguments': {'action': 'arm', 'contract': {
            'sessionID': C.SID, 'label': C.LABEL, 'retryBudget': 3}}})
        request = C.prompt_request(task)
        self.assertEqual({k: request[k] for k in ('delivery', 'resume')}, {'delivery': 'queue', 'resume': True})
        self.assertIn(C.TOKEN, request['prompt']['text'])
        self.assertIn(C.NEW_CHILD, request['prompt']['text'])
        self.assertNotIn(str(C.SOURCE_HOST['runID']), task['prompt'])

    def test_offline_build_revalidates_every_byte_without_network(self):
        with patch.object(C, 'api', side_effect=AssertionError('No API during prepare')), \
             patch.object(C, 'git', side_effect=AssertionError('No Git during prepare')):
            bundle = C.build_bundle(*construction())
            self.assertEqual(C.validate_bundle(bundle), bundle)
        self.assertFalse(bundle['nativeInputSubmitted'])
        self.assertFalse(bundle['qualificationReceipt'])

    def test_intent_lf_and_single_byte_changes_fail(self):
        intent = fixture('execution-intent.txt')
        for changed in (intent.rstrip(b'\n'), intent.replace(b'\n', b'\r\n'), b'X' + intent[1:]):
            with self.subTest(length=len(changed)), self.assertRaises(C.Hold):
                C.task_input(changed)

    def test_edited_bundle_or_extra_task_field_fails(self):
        for field, value in (('model', {'providerID': 'xai', 'modelID': 'grok-4.7'}), ('armToken', C.TOKEN)):
            bundle = C.build_bundle(*construction())
            bundle['task'][field] = value
            with self.subTest(field=field), self.assertRaises(C.Hold):
                C.validate_bundle(bundle)
        bundle = C.build_bundle(*construction())
        bundle['requestSHA256'] = '0' * 64
        with self.assertRaises(C.Hold):
            C.validate_bundle(bundle)

    def test_seven_rule_order_and_exact_authorized_request_are_required(self):
        self.assertEqual(C.sha(fixture('permissions-request.json')), C.PERMISSION_REQUEST_SHA)
        args = list(construction())
        old = C.parse(args[3])
        old['permission'].reverse()
        args[3] = C.encode(old)
        with self.assertRaises(C.Hold):
            C.build_bundle(*args)
        args = list(construction())
        new = C.parse(args[4])
        new['permission'].append({'permission': '*', 'pattern': '*', 'action': 'allow'})
        args[4] = C.encode(new)
        with self.assertRaises(C.Hold):
            C.build_bundle(*args)

    def test_unknown_and_ended_host_have_no_fallback(self):
        for replacement in ({}, {**construction()[1], 'runID': C.SOURCE_HOST['runID']},
                            {**construction()[1], 'jobID': 0}, {**construction()[1], 'branch': 'main'}):
            with self.subTest(host=replacement), self.assertRaises(C.Hold):
                C.validate_host(replacement)

    def test_actual_tuple_mismatch_or_changed_helper_fails(self):
        args = list(construction())
        args[1] = {**args[1], 'jobID': args[1]['jobID'] + 1}
        with self.assertRaises(C.Hold):
            C.build_bundle(*args)
        args = list(construction())
        args[0]['helper']['raw'] += b'changed\n'
        with self.assertRaises(C.Hold):
            C.build_bundle(*args)

    def test_every_historical_file_and_index_row_is_pinned(self):
        args = list(construction())
        inventory = C.parse(args[5])
        for name in ('files', 'oldArms', 'currentCaseIndex'):
            changed = copy.deepcopy(inventory)
            if name == 'files':
                changed[name].pop()
            elif name == 'oldArms':
                changed[name][0]['files'][0]['sha256'] = '0' * 64
            else:
                changed[name]['sha256'] = '0' * 64
            with self.subTest(name=name), self.assertRaises(C.Hold):
                C.validate_inventory(changed, inventory['mappingSHA256'], inventory['bootstrapProofSHA256'])

    def test_optional_headtype_does_not_weaken_prefix_pins(self):
        args = list(construction())
        sources, host = args[:2]
        mapping, proof, binding = (C.parse(sources[k]['raw']) for k in ('mapping', 'proof', 'binding'))
        binding['boundary']['sessions'][0]['headType'] = 'session.next.step.ended.2'
        C.validate_sources(mapping, proof, binding, host, C.sha(sources['mapping']['raw']), C.sha(sources['proof']['raw']),
                           C.sha(sources['binding']['raw']), C.sha(sources['helper']['raw']))
        binding['boundary']['sessions'][0]['rawEventsSHA256'] = '0' * 64
        with self.assertRaises(C.Hold):
            C.validate_sources(mapping, proof, binding, host, C.sha(sources['mapping']['raw']), C.sha(sources['proof']['raw']),
                               C.sha(sources['binding']['raw']), C.sha(sources['helper']['raw']))

    def test_duplicate_json_and_nonfinite_values_fail(self):
        for raw in (b'{"a":1,"a":2}', b'{"a":NaN}', b'{"a":Infinity}'):
            with self.subTest(raw=raw), self.assertRaises(C.Hold):
                C.parse(raw)


class PhaseTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.operator = Path(self.temporary.name).resolve()
        self.addCleanup(patch.stopall)
        patch.object(C, 'OP', self.operator).start()
        self.bundle = C.build_bundle(*construction())
        self.bundle_sha = C.sha(C.encode(self.bundle))
        self.preflight = patch.object(C, 'preflight', side_effect=lambda bundle, head, changed: {'head': head}).start()
        self.custody = patch.object(C, 'custody', return_value={'fresh': True}).start()
        patch.object(C, 'database', side_effect=lambda: fake_database()).start()
        patch.object(C, 'get_data', return_value=C.expected_permissions(True)).start()

    def permission_marker(self):
        C.write_once(self.operator / 'permissions-attempt.json', C.encode({
            **C.identity_meta(self.bundle, self.bundle_sha), 'requestSHA256': C.PERMISSION_REQUEST_SHA,
            'before': {'head': 7447}}))

    def test_permission_posts_once_after_durable_marker_and_reads_back_new_head(self):
        def posted(path, raw):
            self.assertTrue((self.operator / 'permissions-attempt.json').is_file())
            self.assertEqual(stat.S_IMODE((self.operator / 'permissions-attempt.json').stat().st_mode), 0o600)
            self.assertEqual(path, '/api/session/' + C.SID + '/permission-rules')
            self.assertEqual(C.sha(raw), C.PERMISSION_REQUEST_SHA)
            data = {'data': C.expected_permissions(True)}
            return 200, C.encode(data), data
        with patch.object(C, 'api', side_effect=posted) as call:
            result = C.permission_phase(self.bundle, self.bundle_sha, 7447)
            self.assertEqual(result['state'], 'permissions-confirmed')
            self.assertEqual(result['permissionEvent']['seq'], 7448)
            with self.assertRaises(C.Hold):
                C.permission_phase(self.bundle, self.bundle_sha, 7447)
            self.assertEqual(call.call_count, 1)
        self.assertEqual([v.args[1:] for v in self.preflight.call_args_list], [(7447, False), (7447, False), (7448, True)])

    def test_permission_timeout_is_not_retried(self):
        with patch.object(C, 'api', side_effect=TimeoutError) as call:
            result = C.permission_phase(self.bundle, self.bundle_sha, 7447)
            self.assertEqual(result['state'], 'response-uncertain')
            self.assertTrue(result['postAttempted'])
            with self.assertRaises(C.Hold):
                C.permission_phase(self.bundle, self.bundle_sha, 7447)
            self.assertEqual(call.call_count, 1)

    def test_preflight_race_after_marker_prevents_post_and_keeps_marker(self):
        self.preflight.side_effect = [{'head': 7447}, C.Hold('Concurrent event')]
        with patch.object(C, 'api') as call:
            result = C.permission_phase(self.bundle, self.bundle_sha, 7447)
            self.assertFalse(result['postAttempted'])
            self.assertTrue((self.operator / 'permissions-attempt.json').exists())
            call.assert_not_called()

    def test_stale_custody_immediately_before_post_prevents_mutation(self):
        self.custody.side_effect = C.Hold('Stale ACK')
        with patch.object(C, 'api') as call:
            result = C.permission_phase(self.bundle, self.bundle_sha, 7447)
            self.assertFalse(result['postAttempted'])
            call.assert_not_called()

    def test_dispatch_requires_observed_postpermission_head(self):
        self.permission_marker()
        with patch.object(C, 'api') as call, self.assertRaises(C.Hold):
            C.dispatch_phase(self.bundle, self.bundle_sha, 7447)
        call.assert_not_called()
        self.assertFalse((self.operator / 'dispatch-attempt.json').exists())

    def test_dispatch_can_reconcile_permission_timeout_from_native_event(self):
        self.permission_marker()  # No permissions-result file: outcome must come from actual readback.
        def posted(path, raw):
            self.assertTrue((self.operator / 'dispatch-attempt.json').is_file())
            self.assertEqual(path, '/api/session/' + C.SID + '/prompt')
            self.assertEqual(C.sha(raw), self.bundle['requestSHA256'])
            request = C.parse(raw)
            value = {'data': {'id': 'synthetic-input', 'sessionID': C.SID, 'prompt': request['prompt'],
                              'delivery': 'queue', 'admittedSeq': 7449}}
            return 200, C.encode(value), value
        with patch.object(C, 'api', side_effect=posted) as call:
            result = C.dispatch_phase(self.bundle, self.bundle_sha, 7448)
            self.assertEqual(result['state'], 'native-input-admitted')
            self.assertEqual(result['before']['head'], 7448)
            self.assertTrue(result['permissionReconciledByActualReadback'])
            with self.assertRaises(C.Hold):
                C.dispatch_phase(self.bundle, self.bundle_sha, 7448)
            self.assertEqual(call.call_count, 1)

    def test_dispatch_uncertainty_never_requeues(self):
        self.permission_marker()
        with patch.object(C, 'api', side_effect=TimeoutError) as call:
            result = C.dispatch_phase(self.bundle, self.bundle_sha, 7448)
            self.assertEqual(result['state'], 'response-uncertain')
            self.assertIsNone(result['nativeInputSubmitted'])
            with self.assertRaises(C.Hold):
                C.dispatch_phase(self.bundle, self.bundle_sha, 7448)
            self.assertEqual(call.call_count, 1)

    def test_permission_absent_duplicate_or_intervening_event_fails_reconciliation(self):
        expected = PermissionDB().rows
        for rows in ([], expected + expected, [('unexpected', 7448, 'session.next.prompt.admitted.1', '{}')]):
            with self.subTest(rows=rows), self.assertRaises(C.Hold):
                C.matching_permission_event(PermissionDB(rows), 7447)

    def test_marker_bytes_cannot_be_overwritten(self):
        path = self.operator / 'exclusive.json'
        C.write_once(path, b'original')
        with self.assertRaises(FileExistsError):
            C.write_once(path, b'replacement')
        self.assertEqual(path.read_bytes(), b'original')

    def test_read_guards_reject_symlink_and_hardlink_aliases(self):
        original = self.operator / 'original.json'
        original.write_bytes(b'original')
        link = self.operator / 'alias.json'
        link.symlink_to(original)
        with self.assertRaises(C.Hold):
            C.regular(link)
        link.unlink()
        link.hardlink_to(original)
        with self.assertRaises(C.Hold):
            C.regular(original)


class CustodyTests(unittest.TestCase):
    def test_ack_boundary_future_and_missing_durable_custody(self):
        ack = {'operatorFilesDurable': True, 'checkpointID': 'a' * 32, 'ciphertextSHA256': 'b' * 64,
               'ciphertextBytes': 10, 'receivedAt': 1000}
        baseline = {'artifactID': '123', 'artifactDigest': 'c' * 64}
        C.custody_values(ack, baseline, 1900)
        for now in (1900.00001, 999):
            with self.subTest(now=now), self.assertRaises(C.Hold):
                C.custody_values(ack, baseline, now)
        with self.assertRaises(C.Hold):
            C.custody_values({**ack, 'operatorFilesDurable': False}, baseline, 1100)

    def test_redirects_never_forward_native_credentials(self):
        with self.assertRaises(C.Hold):
            C.NoRedirect().redirect_request(None, None, 307, None, None, 'https://example.invalid')


if __name__ == '__main__':
    unittest.main()
