"""Synthetic post-dispatch contracts; qualification runs only in Linux Actions."""
import ast
import base64
import copy
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import types
import unittest
from unittest.mock import patch

import v11_post_support as support
import held_candidate_v11 as held_reader
import native_v11_common as common
import task_continuation_v11 as continuation
import native_post_v11_common as post_common
import v11_plan_support as plan_support

HERE = Path(__file__).resolve().parent


def state_fixture():
    from v11_plan_support import CASE_HEAD, CASE_TREE, MAP_SHA, transport_binding
    return {'sessionID': support.SID, 'projectID': support.PROJECT, 'hostRun': support.HOST['runID'],
            'hostJob': support.HOST['jobID'], 'hostAttempt': support.HOST['attempt'], 'runtimeRevision': support.RUNTIME,
            'caseHead': CASE_HEAD, 'caseTree': CASE_TREE, 'transportMapSHA256': MAP_SHA,
            'v11Transport': transport_binding(), 'v11Guard': {'sourceSHA256': 'a' * 64, 'preparationSHA256': 'b' * 64},
            'planRevisionID': 'evt_maestro_plan_revision_' + '1' * 64,
            'contextRecordID': 'evt_maestro_context_' + '2' * 64, 'contextHash': '3' * 64,
            'validationRecordID': 'evt_maestro_validation_' + '4' * 64,
            'workCardID': support.CARD, 'workCardHash': support.sha(b'synthetic card'),
            'intentSHA256': support.INTENT_SHA, 'frozenTestSHA256': support.sha(b'synthetic frozen N')}


def dispatch_fixture(state):
    grant = 'evt_maestro_authorization_synthetic'
    suffix = support.sha(grant.encode())
    result = {'schema': 'sol-v11-first-dispatch-observation', 'executionHost': dict(support.HOST),
              'sessionID': support.SID, **{k: state[k] for k in ('planRevisionID', 'contextRecordID', 'validationRecordID', 'workCardHash')},
              'intentSHA256': support.INTENT_SHA, 'taskIntentHash': support.TASK_INTENT_HASH,
              'authorizationID': grant, 'executionSessionID': 'ses_maestro_dispatch_' + suffix,
              'reservationID': 'evt_maestro_dispatch_' + suffix, 'taskCallEventID': 'evt_synthetic_task_call',
              'token': support.TOKEN, 'parentHead': 7500, 'operatorSourceSHA256': 'a' * 64,
              'preparationSHA256': 'b' * 64}
    result['evidence'] = [{'id': result[key], 'seq': 7498 + i,
                           'type': ['maestro.authorization.granted.1', 'maestro.dispatch.reserved.2', 'session.next.tool.called.1'][i],
                           'rawDataSHA256': support.sha(b'{}')}
                          for i, key in enumerate(('authorizationID', 'reservationID', 'taskCallEventID'))]
    return result


def held_fixture(state, dispatch, prompt='synthetic complete V11 prompt'):
    intent_hash = support.sha(('backend\0' + prompt + '\0').encode())
    original = {'description': 'synthetic repair', 'prompt': prompt, 'subagent_type': 'backend',
                'authorizationID': dispatch['authorizationID'],
                'workflow': {'planRevisionID': state['planRevisionID']},
                'writePaths': ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']}
    return {'workCardID': support.CARD, 'current': {'token': support.TOKEN},
            'authorization': {'id': dispatch['authorizationID'], 'data': {'taskIntentHash': intent_hash}},
            'reservation': {'id': dispatch['reservationID'], 'data': {'taskIntentHash': intent_hash}},
            'taskCall': {'id': dispatch['taskCallEventID'], 'data': {'tool': 'task', 'input': original}},
            'executionSessionID': dispatch['executionSessionID'],
            **{k: state[k] for k in ('planRevisionID', 'contextRecordID', 'validationRecordID')}}


def function_text(path, name):
    source = path.read_text(); tree = ast.parse(source)
    node = next(x for x in tree.body if isinstance(x, ast.FunctionDef) and x.name == name)
    return ast.get_source_segment(source, node)


class DispatchBindingTests(unittest.TestCase):
    def dispatch_args(self, state, expected_head):
        folder = tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        path = Path(folder.name) / 'dispatch.json'; raw = json.dumps(dispatch_fixture(state)).encode(); path.write_bytes(raw)
        return types.SimpleNamespace(dispatch_observation=str(path), dispatch_observation_sha256=support.sha(raw),
                                     expected_head=expected_head)

    def synthetic_historical_maps(self, state):
        # The composition tests do not publish private historical map contents.
        # Exercise the unchanged guard_payload with two byte-pinned synthetic copies.
        maps = {'transport-map.json': b'{"synthetic":"original V10 transport"}\n',
                'historical-transport-map-v9.json': b'{"synthetic":"retained V9 transport"}\n'}
        state['v11HistoricalMaps'] = {name: base64.b64encode(raw).decode() for name, raw in maps.items()}
        return patch.object(plan_support, 'HISTORICAL_MAPS', {name: support.sha(raw) for name, raw in maps.items()})

    def test_conflicting_expected_heads_refused_before_transport(self):
        state = state_fixture(); args = self.dispatch_args(state, 7501)
        with self.synthetic_historical_maps(state), patch.object(post_common.native, 'remote') as transport:
            with self.assertRaisesRegex(SystemExit, 'Conflicting'):
                post_common.remote(args, 'pass', {'state': state, 'expectedSequence': 7500}, label='code-review-admission')
            transport.assert_not_called()

    def test_matching_heads_keep_exact_admission_boundary(self):
        state = state_fixture(); args = self.dispatch_args(state, 7500)
        with self.synthetic_historical_maps(state), patch.object(post_common.native, 'remote', return_value={'synthetic': True}) as transport:
            post_common.remote(args, 'pass', {'state': state, 'expectedSequence': 7500}, label='code-review-admission')
            self.assertEqual(transport.call_args.args[2]['expectedSequence'], 7500)
            self.assertTrue(transport.call_args.args[2]['v11PostIdleRequired'])

    def test_real_receipt_binding_has_no_predetermined_grant(self):
        state = state_fixture(); receipt = dispatch_fixture(state); raw = json.dumps(receipt).encode()
        self.assertEqual(support.checked_dispatch_observation(raw, support.sha(raw), state), receipt)

    def test_wrong_receipt_source_bytes_refused(self):
        state = state_fixture(); raw = json.dumps(dispatch_fixture(state)).encode()
        with self.assertRaises(ValueError): support.checked_dispatch_observation(raw, '0' * 64, state)

    def test_old_plan_receipt_refused(self):
        state = state_fixture(); receipt = dispatch_fixture(state); receipt['planRevisionID'] = 'evt_old'
        raw = json.dumps(receipt).encode()
        with self.assertRaises(ValueError): support.checked_dispatch_observation(raw, support.sha(raw), state)

    def test_child_must_derive_from_actual_grant(self):
        state = state_fixture(); receipt = dispatch_fixture(state); receipt['executionSessionID'] += 'wrong'
        raw = json.dumps(receipt).encode()
        with self.assertRaises(ValueError): support.checked_dispatch_observation(raw, support.sha(raw), state)

    def test_missing_native_pin_refused(self):
        state = state_fixture(); receipt = dispatch_fixture(state); receipt['evidence'].pop()
        raw = json.dumps(receipt).encode()
        with self.assertRaises(ValueError): support.checked_dispatch_observation(raw, support.sha(raw), state)

    def test_full_intent_six_fields_and_observed_dispatch(self):
        state = state_fixture(); receipt = dispatch_fixture(state); held = held_fixture(state, receipt)
        prompt = held['taskCall']['data']['input']['prompt'].encode()
        native_hash = support.sha(b'backend\0' + prompt + b'\0')
        with patch.multiple(support, INTENT_BYTES=len(prompt), INTENT_SHA=support.sha(prompt), TASK_INTENT_HASH=native_hash):
            self.assertIs(support.checked_held_dispatch(held, state, receipt), held)
            held['taskCall']['data']['input']['model'] = None
            with self.assertRaises(ValueError): support.checked_held_dispatch(held, state, receipt)

    def test_prompt_change_refused_even_with_same_grant(self):
        state = state_fixture(); receipt = dispatch_fixture(state); held = held_fixture(state, receipt)
        prompt = held['taskCall']['data']['input']['prompt'].encode()
        with patch.multiple(support, INTENT_BYTES=len(prompt), INTENT_SHA=support.sha(prompt),
                            TASK_INTENT_HASH=support.sha(b'backend\0' + prompt + b'\0')):
            held['taskCall']['data']['input']['prompt'] += 'changed'
            with self.assertRaises(ValueError): support.checked_held_dispatch(held, state, receipt)

    def test_other_observed_grant_refused(self):
        state = state_fixture(); receipt = dispatch_fixture(state); held = held_fixture(state, receipt)
        prompt = held['taskCall']['data']['input']['prompt'].encode(); receipt['authorizationID'] += 'wrong'
        with patch.multiple(support, INTENT_BYTES=len(prompt), INTENT_SHA=support.sha(prompt),
                            TASK_INTENT_HASH=support.sha(b'backend\0' + prompt + b'\0')):
            with self.assertRaises(ValueError): support.checked_held_dispatch(held, state, receipt)


class PreservationGuardTests(unittest.TestCase):
    def guard_fixture(self, *, active=False, idle=True, changed_event=False, expected=7500):
        folder = tempfile.TemporaryDirectory(); self.addCleanup(folder.cleanup)
        root = Path(folder.name); native = root / 'operator/native-inputs-v11'; native.mkdir(parents=True)
        state = state_fixture(); receipt = dispatch_fixture(state)
        intent = b'synthetic frozen intent'
        state['intentSHA256'] = support.sha(intent)
        original = {k: v for k, v in state.items() if k != 'validationRecordID'}
        for name, raw in {'preparation-state.json': json.dumps(original).encode(), 'work-card.txt': b'synthetic card',
                          'execution-intent.txt': intent, 'frozen-test.ts': b'synthetic frozen N'}.items():
            (native / name).write_bytes(raw)
        # Different post-Task index deliberately remains owned by the actual H3 verifier.
        case = root / 'case'; (case / '.git').mkdir(parents=True); (case / '.git/index').write_bytes(b'new native Task index')
        database_path = root / 'orchestra.sqlite'
        with sqlite3.connect(database_path) as db:
            db.execute('CREATE TABLE event (id TEXT, aggregate_id TEXT, seq INTEGER, type TEXT, data TEXT)')
            db.execute('CREATE TABLE session_input (promoted_seq INTEGER)')
            db.execute('CREATE TABLE scheduled_task (enabled INTEGER)')
            db.execute('CREATE TABLE scheduled_task_run (state TEXT)')
            db.execute('INSERT INTO event VALUES (?,?,?,?,?)',
                       (state['planRevisionID'], support.SID, 7497, 'maestro.plan_revision.recorded.3', '{}'))
            for e in receipt['evidence']:
                data = '{"changed":true}' if changed_event and e['id'] == receipt['taskCallEventID'] else '{}'
                db.execute('INSERT INTO event VALUES (?,?,?,?,?)', (e['id'], support.SID, e['seq'], e['type'], data))
        calls = []
        def need(ok, message):
            if not ok: raise ValueError(message)
        def database():
            db = sqlite3.connect(database_path.as_uri() + '?mode=ro', uri=True)
            db.execute('PRAGMA query_only=ON'); return db
        def get_data(path):
            return ({'synthetic-active': {}} if active else {}) if path == '/api/session/active' else ['thirteen-rules-fixture']
        q = types.SimpleNamespace(check_host=lambda b: calls.append('host'), CASE=case,
            CASE_REFS_SHA=support.sha(b'stable refs'), sha=support.sha, git=lambda *a: b'stable refs',
            regular=lambda p: (p.read_bytes(), {}), parse=json.loads, get_data=get_data, database=database,
            permission_state=lambda *a: calls.append('permissions'), custody=lambda: calls.append('custody'))
        permissions = types.SimpleNamespace(preserved_files=lambda *a: calls.append('files'),
            preserved_records=lambda *a: calls.append('records'), verify_active_review_record=lambda *a: calls.append('VALID'),
            rules=lambda *a: ['thirteen-rules-fixture'])
        payload = {'v11DispatchObservation': receipt, 'activeReviewGuard': {'validationID': state['validationRecordID']},
                   'state': state, 'v11PostIdleRequired': idle, 'expectedSequence': expected}
        env = {'payload': payload, 'root': root, 'sid': support.SID, 'need': need, 'hashlib': hashlib,
               '_v11_q': q, '_v11_bundle': {}, '_v11_boundary': {}, '_v11_permissions': permissions,
               'report_readback': lambda s: calls.append('C6')}
        program = support.REMOTE_POST_GUARD.replace(support.INTENT_SHA, support.sha(intent)).replace('len(intent) == 23842', 'len(intent) == ' + str(len(intent)))
        return env, program, calls, case

    def test_post_guard_preserves_history_without_old_index_or_absence_gate(self):
        env, program, calls, case = self.guard_fixture()
        exec(compile(program, '<post-guard-synthetic>', 'exec'), env)
        self.assertEqual(calls, ['host', 'files', 'records', 'VALID', 'permissions', 'C6', 'custody'])
        self.assertEqual((case / '.git/index').read_bytes(), b'new native Task index')

    def test_idle_admission_refuses_active_runtime(self):
        env, program, calls, case = self.guard_fixture(active=True)
        with self.assertRaises(ValueError): exec(compile(program, '<post-guard-synthetic>', 'exec'), env)

    def test_readonly_observer_can_observe_active_review(self):
        env, program, calls, case = self.guard_fixture(active=True, idle=False)
        exec(compile(program, '<post-guard-synthetic>', 'exec'), env)
        self.assertIn('custody', calls)

    def test_dispatch_raw_event_change_refused(self):
        env, program, calls, case = self.guard_fixture(changed_event=True)
        with self.assertRaises(ValueError): exec(compile(program, '<post-guard-synthetic>', 'exec'), env)

    def test_stale_supplied_head_refused(self):
        env, program, calls, case = self.guard_fixture(expected=7499)
        with self.assertRaises(ValueError): exec(compile(program, '<post-guard-synthetic>', 'exec'), env)


class QualifiedSourceContracts(unittest.TestCase):
    def test_native_h3_body_and_private_index_remain_exact(self):
        old = (HERE / 'qualified-source/held_candidate_v10.py').read_text()
        tree = ast.parse(old)
        node = next(n for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'REMOTE' for t in n.targets))
        self.assertEqual(held_reader.REMOTE, ast.literal_eval(node.value))
        self.assertIn("index_pinned['data']['indexSHA256']", held_reader.REMOTE)
        self.assertIn('private_env', held_reader.REMOTE)

    def test_h3_wrapper_checks_before_and_after_native_acquisition(self):
        source = held_reader.remote_held_observer()
        node = next(n for n in ast.parse(source).body if isinstance(n, ast.FunctionDef) and n.name == 'held_candidate_readback')
        calls = []; expected = {'synthetic': True}
        env = {'payload': {'state': {}}, 'v11_postflight': lambda: calls.append('preserve'),
               '_hc_acquire': lambda *a: (calls.append('native-H3') or expected),
               'v11_held_dispatch_readback': lambda value: calls.append('exact-V11')}
        exec(compile(ast.get_source_segment(source, node), '<H3-wrapper>', 'exec'), env)
        self.assertIs(env['held_candidate_readback'](), expected)
        self.assertEqual(calls, ['preserve', 'native-H3', 'exact-V11', 'preserve'])

    def test_c_diagnostic_gates_publication_body_only_changes_namespace(self):
        original = (HERE / 'qualified-source/candidate_c_remote.py').read_text()
        self.assertEqual((HERE / 'candidate_c_remote.py').read_text(), original.replace('candidate-c-v10', 'candidate-c-v11'))
        for name in ('owner_token', 'sign_request'):
            self.assertEqual(function_text(HERE / 'candidate-c-v11.py', name),
                             function_text(HERE / 'qualified-source/candidate-c-v10.py', name))

    def test_continuation_changes_only_logical_task_id(self):
        state = state_fixture(); dispatch = dispatch_fixture(state); held = held_fixture(state, dispatch)
        held.update(taskID='tsk_synthetic_logical', taskBound={'data': {'taskId': 'tsk_synthetic_logical'}},
                    workflowBound={'data': {'binding': {'logicalTaskID': 'tsk_synthetic_logical'}}})
        original, result = continuation.continuation_input(held)
        self.assertEqual(result.pop('task_id'), 'tsk_synthetic_logical')
        self.assertEqual(result, original)
        self.assertEqual(function_text(HERE / 'task_continuation_v11.py', 'continuation_input'),
                         function_text(HERE / 'qualified-source/task_continuation_v10.py', 'continuation_input'))

    def test_continuation_rejects_wrong_native_intent_hash(self):
        state = state_fixture(); dispatch = dispatch_fixture(state); held = held_fixture(state, dispatch)
        held.update(taskID='tsk_synthetic_logical', taskBound={'data': {'taskId': 'tsk_synthetic_logical'}},
                    workflowBound={'data': {'binding': {'logicalTaskID': 'tsk_synthetic_logical'}}})
        held['authorization']['data']['taskIntentHash'] = '0' * 64
        with self.assertRaises(SystemExit): continuation.continuation_input(held)

    def test_post_settlement_source_does_not_reacquire_active_hold(self):
        source = continuation.remote_source({}, {}, admission=False)
        self.assertNotIn('held_candidate_observation = held_candidate_readback()', source)
        self.assertIn('def continuation_observe', source)
        compile(source, '<post-settlement-observer>', 'exec')

    def test_frozen_plan_dependencies_and_embedded_sources_compile(self):
        derivation = json.loads((HERE / 'source-derivation.json').read_text())
        for row in derivation['copiedDependencies']:
            name = row['from'].removeprefix('frozen-plan/')
            self.assertEqual(support.sha((HERE / name).read_bytes()), row['sha256'])
        for source in (common.REMOTE_COMMON, support.REMOTE_POST_GUARD, held_reader.remote_held_observer(),
                       held_reader.remote_held_preflight({'schema': 'sol-held-candidate-observation-v1'}, require_no_code_review=False)):
            compile(source, '<post-dispatch-source>', 'exec')


if __name__ == '__main__':
    if os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('RUNNER_OS') != 'Linux':
        raise SystemExit('Run this qualification only in GitHub Actions Linux')
    unittest.main(verbosity=2)
