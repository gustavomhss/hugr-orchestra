"""Pure transport tests. Run only in a real, separate GitHub Actions Linux job.

Synthetic dictionaries below are unit fixtures, never native evidence. No SSH,
native runtime, API, server-password, hosted signing key or product test is used.
"""
import ast
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import re
from types import SimpleNamespace
import unittest

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('r11_review_task_under_test', HERE / 'review_task_r11.py')
subject = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(subject)
OLD = {'runID': 46811122274, 'jobID': 143221740085, 'attempt': 1, 'runtimeRevision': 'unit-runtime'}
CURRENT = {'runID': 90000000001, 'jobID': 90000000002, 'attempt': 2, 'runtimeRevision': 'unit-runtime'}


def qualified_function(filename, name, namespace):
    raw = (HERE / 'qualified-source' / filename).read_bytes()
    if subject.sha(raw) != subject.PINS[filename]:
        raise AssertionError('Qualified source changed')
    tree = ast.parse(raw)
    function = next(item for item in tree.body if isinstance(item, ast.FunctionDef) and item.name == name)
    values = {**namespace}
    exec(compile(ast.Module(body=[function], type_ignores=[]), '<qualified-pure-unit-function>', 'exec'), values)
    return values[name]


class TransportGuards(unittest.TestCase):
    def test_manifest_and_qualified_sources_have_not_changed(self):
        raw = (HERE / 'source-manifest.json').read_bytes()
        manifest = subject.validate_package(subject.sha(raw))
        self.assertEqual(manifest['sharedPackageSHA256'], subject.SHARED_SHA)
        self.assertEqual(len(manifest['files']), 9)

    def test_prepared_bytes_reject_hash_and_path_tampering(self):
        rows = subject.packed({'request.json': b'{"prompt":"fixture"}\n'})
        self.assertEqual(subject.unpacked(rows)['request.json'], b'{"prompt":"fixture"}\n')
        changed = copy.deepcopy(rows)
        changed['request.json']['sha256'] = '0' * 64
        with self.assertRaises(ValueError):
            subject.unpacked(changed)
        with self.assertRaises(ValueError):
            subject.unpacked({'../request.json': rows['request.json']})
        with self.assertRaises(ValueError):
            subject.parsed(b'{"a":1,"a":2}')

    def test_code_transport_changes_only_marker_and_artifact_path(self):
        guards, admit = subject.code_admission_sources()
        original_guards = subject.source_constant('admit-code-review-v10.py', 'REMOTE_GUARDS')
        original_admit = subject.source_constant('admit-code-review-v10.py', 'REMOTE_ADMIT')
        self.assertEqual(guards.replace(subject.CODE_MARKER, 'recovery-v10-code-review-admission.json'), original_guards)
        self.assertEqual(admit.replace("root/'operator/native-code-review-r11'", "root/'operator/native-code-review-v10'"), original_admit)
        self.assertEqual(admit.count("method='POST'"), 1)
        self.assertLess(admit.index("with marker.open('x')"), admit.index('urllib.request.urlopen'))
        self.assertIn('reconcile without resubmitting', guards)

    def test_task_transport_preserves_all_native_guard_and_observer_bodies(self):
        source = subject.task_remote_source()
        restored = source.replace(subject.TASK_MARKER, 'recovery-v10-task-continuation-admission.json')
        restored = restored.replace("operator/'native-task-continuation-r11'", "operator/'native-task-continuation-v10'")
        original = subject.source_constant('task_continuation_remote_v10.py', 'REMOTE')
        self.assertEqual(restored, original)
        self.assertEqual(source.count("method='POST'"), 1)
        self.assertEqual(source.count(subject.TASK_MARKER), 2)
        self.assertIn("sprint.get('retry_budget') == 0", source)
        self.assertIn("actual['data']['verdict'] == 'APPROVE'", source)
        self.assertIn("current['view']['state'] == 'complete'", source)

    def test_post_settlement_drops_only_the_active_hold_acquisition(self):
        original = 'payload = json.load(sys.stdin)\ndef held_candidate_readback():\n    return active_only()\nheld_candidate_observation = held_candidate_readback()\n'
        calls = []
        def prefix(ctx, held, *, require_no_code_review):
            calls.append((ctx, held, require_no_code_review))
            return original
        context = SimpleNamespace(bridge=SimpleNamespace(remote_prefix=prefix), ctx='unit-context')
        held = {'unit': 'held'}
        source = subject.after_settlement_prefix(context, held)
        self.assertEqual(calls, [('unit-context', held, False)])
        tree = ast.parse(source)
        self.assertFalse(any(isinstance(item, ast.Assign) and isinstance(item.value, ast.Call)
                             and isinstance(item.value.func, ast.Name) and item.value.func.id == 'held_candidate_readback'
                             for item in tree.body))
        self.assertIn('def held_candidate_readback():', source)
        self.assertEqual(source.count('payload = json.load(sys.stdin)'), 1)

    def test_missing_or_duplicate_source_anchor_fails_closed(self):
        with self.assertRaises(ValueError):
            subject.replace_once('different', 'required', 'new', 'fixture')
        with self.assertRaises(ValueError):
            subject.replace_once('required required', 'required', 'new', 'fixture')

    def test_publication_host_uses_current_transport_without_relabeling_history(self):
        config = {'receiptDirectory': '/unit/receipts'}
        names = {'repo:bun run test:ci', 'repo:bun run lint', 'repo:bun run typecheck'}
        function = qualified_function('code_review_v10.py', 'checked_publication', {
            'json': json, 're': re, 'require': subject.need, 'sha': subject.sha, 'HOST': OLD,
            'PUBLIC_CONFIG': config, 'PUBLICATION_SCHEMA': 'sol-candidate-c-publication-v1', 'REQUIRED_C_CHECKS': names})
        context = SimpleNamespace(code=SimpleNamespace(checked_publication=function),
                                  ctx=SimpleNamespace(host=CURRENT, state={'validationRecordID': 'unit-valid'}))
        artifact = {'resultTree': 'a' * 40, 'headSHA': 'a' * 40, 'worktree': '/unit/case', 'baseSHA': 'b' * 40}
        held = {'hold': {'id': 'unit-hold', 'data': {'challenge': 'c' * 32}}, 'artifact': artifact}
        held_raw = b'unit-held-fixture'
        cases = [{'name': str(index)} for index in range(5)]
        rows = [{'id': name, 'status': 'pass', 'run': 1, 'job': 2, 'attempt': 1,
                 'snapshot': 'd' * 40, **({'testCases': cases} if name == 'repo:bun run test:ci' else {})} for name in sorted(names)]
        receipt = {'version': 1, 'platform': 'linux', 'worktree': '/unit/case', 'base': 'b' * 40,
                   'head': 'a' * 40, 'tree': 'a' * 40, 'holdChallenge': 'c' * 32, 'checks': rows, 'expectedPackageCases': cases}
        publication = {'schema': 'sol-candidate-c-publication-v1', 'installed': True, 'host': CURRENT,
            'holdEventID': 'unit-hold', 'holdChallenge': 'c' * 32, 'validationRecordID': 'unit-valid',
            'resultTree': 'a' * 40, 'worktree': '/unit/case', 'baseSHA': 'b' * 40,
            'heldObservationSHA256': subject.sha(held_raw), 'envelopePath': '/unit/receipts/' + 'a' * 40 + '.json',
            'envelopeSHA256': 'e' * 64, 'payloadDigest': 'f' * 64, 'capture': {'digest': 'f' * 64, 'receipt': receipt}}
        self.assertEqual(subject.publication_checked(context, subject.encoded(publication), held, held_raw), publication)
        self.assertEqual(function.__globals__['HOST'], OLD)
        publication['host'] = OLD
        with self.assertRaises(ValueError):
            subject.publication_checked(context, subject.encoded(publication), held, held_raw)

    def test_code_guard_preserves_approve_standard_and_actual_transport(self):
        function = qualified_function('task_continuation_v10.py', 'checked_code', {
            'json': json, 'require': subject.need, 'same_host': lambda *_: False,
            'held_reader': SimpleNamespace(STABLE_FIELDS=['hold']), 'matching_code_receipt': lambda *_: True})
        provenance = {'unit': 'current-transport'}
        state = {'validationRecordID': 'unit-valid', 'hostRun': OLD['runID']}
        context = SimpleNamespace(task=SimpleNamespace(checked_code=function),
            bridge=SimpleNamespace(provenance=lambda _: provenance), ctx=SimpleNamespace(host=CURRENT, state=state))
        held = {'hold': {'seq': 10}}
        publication = {'payloadDigest': 'a' * 64, 'capture': {'receipt': {'unit': 'receipt'}},
                       'envelopePath': '/unit/c.json', 'envelopeSHA256': 'b' * 64}
        receipt = {'id': 'unit-review', 'seq': 11, 'type': 'maestro.review.received.2',
                   'data': {'stage': 'code', 'validationRecordID': 'unit-valid', 'verdict': 'APPROVE',
                            'hostRound': {'executionTier': 'standard'}}}
        observation = {'schema': 'sol-code-review-observation-v1', **CURRENT, 'r11Transport': provenance,
                       'active': {}, 'pendingInputs': 0, 'parentHead': 12, 'heldCandidate': held,
                       'currentCapture': subject.expected_capture(publication), 'events': [receipt]}
        _, accepted = subject.code_checked(context, subject.encoded(observation), held, publication)
        self.assertEqual(accepted, receipt)
        self.assertEqual(state['hostRun'], OLD['runID'])
        for field, value in [('verdict', 'FIX_FIRST'), ('verdict', 'REJECT'), ('hostRound', {'executionTier': 'large'})]:
            changed = copy.deepcopy(observation)
            changed['events'][0]['data'][field] = value
            with self.assertRaises(ValueError):
                subject.code_checked(context, subject.encoded(changed), held, publication)
        for change in ({'r11Transport': {}}, {'runID': OLD['runID']}, {'pendingInputs': 1}):
            with self.assertRaises(ValueError):
                subject.code_checked(context, subject.encoded({**observation, **change}), held, publication)

    def test_same_task_adds_only_task_id_and_binds_exact_first_request(self):
        runtime = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
        function = qualified_function('task_continuation_v10.py', 'continuation_input', {
            'copy': copy, 'require': subject.need, 'sha': subject.sha, 'RUNTIME': runtime, 'RUNTIME_REVISION': runtime})
        original = {'description': 'unit', 'prompt': 'unit\nintent\n', 'subagent_type': 'unit-seat',
                    'authorizationID': 'unit-grant', 'workflow': {'token': 'unit-token'}, 'writePaths': ['unit/a', 'unit/b']}
        held = {'taskCall': {'data': {'tool': 'task', 'input': original}}, 'taskID': 'unit-logical-task',
                'taskBound': {'data': {'taskId': 'unit-logical-task'}},
                'workflowBound': {'data': {'binding': {'logicalTaskID': 'unit-logical-task'}}},
                'executionSessionID': 'unit-child', 'authorization': {'id': 'unit-grant',
                    'data': {'taskIntentHash': subject.sha(('unit-seat\0unit\nintent\n\0').encode())}}}
        context = SimpleNamespace(task=SimpleNamespace(continuation_input=function),
                                  ctx=SimpleNamespace(bundle={'task': copy.deepcopy(original)}))
        prior = copy.deepcopy(held)
        _, value = subject.bound_continuation_input(context, held)
        self.assertEqual(value, {**original, 'task_id': 'unit-logical-task'})
        self.assertEqual(held, prior)
        context.ctx.bundle['task']['description'] = 'changed request'
        with self.assertRaises(ValueError):
            subject.bound_continuation_input(context, held)

    def test_native_admission_contract_verifies_actual_queue_response(self):
        request = subject.encoded({'prompt': {'text': 'unit bounded prompt'}, 'delivery': 'queue', 'resume': True})
        for status in (200, 202):
            observed = {'state': 'admitted', 'httpStatus': status, 'response': {'data': {
                'id': 'unit-input', 'sessionID': 'unit-session', 'prompt': {'text': 'unit bounded prompt'},
                'delivery': 'queue', 'admittedSeq': 42}}}
            original = copy.deepcopy(observed)
            result = subject.admission_result(observed, request, 'unit-session', 41)
            self.assertTrue(result['nativeInputSubmitted'])
            self.assertTrue(result['nativeResponseContractVerified'])
            self.assertEqual(observed, original)

    def test_uncertain_or_mismatched_admission_never_claims_not_submitted(self):
        request = subject.encoded({'prompt': {'text': 'unit'}, 'delivery': 'queue', 'resume': True})
        base = {'state': 'admitted', 'httpStatus': 200, 'response': {'data': {
            'id': 'unit', 'sessionID': 'unit-session', 'prompt': {'text': 'unit'}, 'delivery': 'queue', 'admittedSeq': 42}}}
        cases = [{'state': 'response-uncertain'}, {'state': 'admitted', 'httpStatus': 200, 'response': {}}]
        for key, value in (('id', ''), ('sessionID', 'different'), ('prompt', {'text': 'changed'}),
                           ('delivery', 'interrupt'), ('admittedSeq', 41), ('admittedSeq', True)):
            changed = copy.deepcopy(base)
            changed['response']['data'][key] = value
            cases.append(changed)
        for observed in cases:
            result = subject.admission_result(observed, request, 'unit-session', 41)
            self.assertIsNone(result['nativeInputSubmitted'])
            self.assertFalse(result['automaticRetryPermitted'])
            self.assertEqual(result['state'], 'response-uncertain')

    def test_host_and_proof_arguments_have_no_fallback_defaults(self):
        options = {action.dest: action for action in subject.parser()._actions}
        for name in ('run', 'job', 'attempt', 'workflow_source', 'branch', 'mapping', 'mapping_sha256',
                     'first_bundle', 'first_bundle_sha256', 'shared_source', 'shared_manifest_sha256',
                     'native_state', 'active_review', 'package_manifest_sha256'):
            self.assertTrue(options[name].required)
            self.assertIsNone(options[name].default)


if __name__ == '__main__':
    unittest.main()
