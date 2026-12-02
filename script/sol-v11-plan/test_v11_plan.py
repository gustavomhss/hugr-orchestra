"""Synthetic operator contracts. Run only in the authorized Linux Actions job."""
import ast
import base64
import copy
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import types
import unittest
from unittest.mock import patch

import v11_plan_support as support

HERE = Path(__file__).resolve().parent


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value)
    return value


prepare = load('prepare_plan_v11_test', 'prepare-plan-v11.py')
binder = load('bind_plan_v11_test', 'bind-plan-v11.py')
cas = load('stage_review_v11_test', 'stage-active-review-v11.py')


def current():
    return {'sessionID': support.SID, 'projectID': support.PROJECT,
            'hostRun': support.HOST['runID'], 'hostJob': support.HOST['jobID'], 'hostAttempt': support.HOST['attempt'],
            'runtimeRevision': support.RUNTIME, 'caseHead': support.CASE_HEAD, 'caseTree': support.CASE_TREE,
            'transportMapSHA256': support.MAP_SHA, 'v11Transport': support.transport_binding(),
            'v11Guard': {'sourceSHA256': 'a' * 64, 'preparationSHA256': 'b' * 64}, 'catalogAfterSeq': 7494}


def permission(reconciled=False):
    value = {'schema': 'sol-v11-permission-operation', 'state': 'permissions-confirmed', 'postAttempted': True,
             'executionHost': dict(support.HOST), 'sessionID': support.SID,
             'ownerApprovalSHA256': 'fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6',
             'operatorSourceSHA256': 'a' * 64, 'preparationSHA256': 'b' * 64,
             'requestSHA256': '0beec4e5844cc8255b8c2c723a3c4c40247651742d522c80343f3633ae1dcecc',
             'permissionEvent': {'id': 'evt_synthetic_permission', 'seq': 7494},
             'after': {'head': 7494, 'currentPlan': support.OLD_PLAN}}
    if reconciled:
        value.update(schema='sol-v11-permission-reconciliation', state='exact-update-observed', postAttempted=False,
                     automaticRetryPermitted=False, originalAttempt={'sha256': 'c' * 64},
                     reconciledAt='2026-12-02T00:00:00Z')
    return value


def plan_fixture():
    prepared = {'admissionMessageID': 'msg_synthetic', 'methodVersion': 'sol-recovery-20261202-v11',
                'goal': {'value': 'synthetic contract test', 'source': 'upstream'}, 'acceptance': [], 'scope': [],
                'constraints': [], 'reviewRequirement': {}, 'assumptions': [], 'risks': [], 'units': ['synthetic-unit'],
                'upstream': {'parentMessageID': 'msg_synthetic_parent', 'parentCallID': 'call_synthetic',
                             'authorSessionID': 'ses_synthetic_author', 'authorMessageID': 'msg_synthetic_author',
                             'logicalTaskID': 'tsk_synthetic'},
                'workflow': {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1', 'parameters': {},
                             'writePaths': ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']}}
    pid = 'evt_maestro_plan_revision_' + '1' * 64
    cid = 'evt_maestro_context_' + '2' * 64
    data = {k: copy.deepcopy(v) for k, v in prepared.items() if k not in ('units', 'upstream', 'workflow')}
    data.update(id=pid, sessionID=support.SID, revisionHash='1' * 64, grounding={'units': prepared['units']},
                upstreamAttribution={**prepared['upstream'], 'schema': 'maestro-upstream-attribution-v1',
                                     'projectID': support.PROJECT, 'memberID': 'archie', 'profile': 'upstream',
                                     'parentSessionID': support.SID}, workflowBinding={'publication': {
                    'projectID': support.PROJECT, 'documentID': prepared['workflow']['documentID'],
                    'activeVersionID': 'ccb17349-52dd-41a1-ab0b-a87e673b80c4'},
                    'parameters': {}, 'writePaths': prepared['workflow']['writePaths']})
    context = {'id': cid, 'sessionID': support.SID, 'projectID': support.PROJECT, 'planRevisionID': pid,
               'planRevisionHash': '1' * 64, 'status': 'CURRENT', 'mode': 'GROUNDED',
               'headSHA': support.CASE_HEAD, 'directory': '/home/runner/work/hugr-orchestra/hugr-orchestra',
               'contextHash': '3' * 64}
    values = [('evt_synthetic_catalog', 'session.next.tool.called.1', {'tool': 'maestro_workflows', 'callID': 'catalog',
               'input': {'workflow': prepared['workflow']['documentID']}}),
              ('evt_synthetic_catalog_result', 'session.next.tool.success.1', {'callID': 'catalog'}),
              ('evt_synthetic_plan_call', 'session.next.tool.called.1', {'tool': 'maestro_record_plan_revision',
                'callID': 'plan', 'input': copy.deepcopy(prepared)}),
              (pid, 'maestro.plan_revision.recorded.3', data), (cid, 'maestro.context.recorded.2', context)]
    events = [{'id': identity, 'seq': 7495 + i, 'type': kind, 'data': data}
              for i, (identity, kind, data) in enumerate(values)]
    observed = {'runID': support.HOST['runID'], 'jobID': support.HOST['jobID'], 'attempt': 2,
                'runtimeRevision': support.RUNTIME, 'active': {}, 'pendingInputs': 0, 'parentHead': 7499, 'events': events}
    return current(), prepared, observed


def review_fixture():
    state = current()
    state.update(planRevisionID='evt_maestro_plan_revision_' + '1' * 64,
                 contextRecordID='evt_maestro_context_' + '2' * 64, contextHash='3' * 64,
                 workCardID='sol-native-scope-recovery-v11', workCardHash=support.sha(b'synthetic card'))
    pointer = {'validationRecordID': 'evt_maestro_validation_' + '4' * 64, 'workCardID': state['workCardID'],
               'workCardHash': state['workCardHash'], 'sourceWorkCardHash': support.SOURCE_CARD_SHA,
               'runtimeRevision': support.RUNTIME}
    return state, pointer, (json.dumps(pointer, indent=2) + '\n').encode()


class EvidenceContracts(unittest.TestCase):
    def test_exact_intent_and_unchanged_prefix(self):
        raw = b'p' * 5681 + b'new inline evidence'
        with patch.multiple(support, INTENT_BYTES=len(raw), INTENT_SHA=support.sha(raw),
                            V10_INTENT_SHA=support.sha(raw[:5681])):
            self.assertEqual(support.checked_intent(raw), raw)
            with self.assertRaises(ValueError): support.checked_intent(raw + b'\n')
        with patch.multiple(support, INTENT_BYTES=len(raw), INTENT_SHA=support.sha(raw), V10_INTENT_SHA='0' * 64):
            with self.assertRaises(ValueError): support.checked_intent(raw)

    def test_refuses_historical_host_as_current(self):
        b = current(); b['hostRun'] = support.SOURCE_HOST['runID']
        with self.assertRaises(ValueError): support.checked_current_bindings(b)

    def test_refuses_relabeling_flag(self):
        b = current(); b['v11Transport']['historicalEvidenceRelabeled'] = True
        with self.assertRaises(ValueError): support.checked_current_bindings(b)

    def test_historical_checker_receives_original_placement(self):
        b = current(); historical = copy.deepcopy(b)
        historical.update(hostRun=support.SOURCE_HOST['runID'], hostJob=support.SOURCE_HOST['jobID'], hostAttempt=1)
        old = json.dumps(historical).encode(); stage = b'synthetic retained stage'
        b['historicalRuntimeDeltaBindingsBase64'] = base64.b64encode(old).decode()
        evidence = {'historicalHost': support.SOURCE_HOST}
        with patch.multiple(support, HISTORICAL_BINDINGS_SHA=support.sha(old), HISTORICAL_STAGE_SHA=support.sha(stage)), \
             patch.object(support.historical, 'checked_delta', return_value=(evidence, 'Verbatim actual old host')) as checked:
            result, text = support.checked_delta(stage, b)
            checked.assert_called_once_with(stage, historical)
            self.assertIs(result, evidence)
            self.assertIn('46811122274/143221740085 attempt 1', text)
            self.assertIn('46870857460/143434617692 attempt 2', text)
            self.assertTrue(text.endswith('Verbatim actual old host'))

    def test_permission_apply_and_readonly_reconcile(self):
        for reconciled in (False, True):
            value = permission(reconciled)
            actual, event = prepare.checked_permission(json.dumps(value).encode())
            self.assertEqual(actual, value); self.assertEqual(event['seq'], 7494)
            self.assertEqual(actual['postAttempted'], not reconciled)

    def test_permission_uncertain_does_not_prepare(self):
        value = permission(); value['state'] = 'response-uncertain'
        with self.assertRaises(ValueError): prepare.checked_permission(json.dumps(value).encode())

    def test_permission_requires_actual_postcondition(self):
        value = permission(True); value['after']['head'] = 7493
        with self.assertRaises(ValueError): prepare.checked_permission(json.dumps(value).encode())

    def test_reconcile_cannot_claim_new_post(self):
        value = permission(True); value['postAttempted'] = True
        with self.assertRaises(ValueError): prepare.checked_permission(json.dumps(value).encode())

    def test_permission_owner_scope_required(self):
        value = permission(); value['ownerApprovalSHA256'] = '0' * 64
        with self.assertRaises(ValueError): prepare.checked_permission(json.dumps(value).encode())


class NativeBindingContracts(unittest.TestCase):
    def test_actual_catalog_plan_current_binding(self):
        before, prepared, observed = plan_fixture(); original = copy.deepcopy(before)
        result = binder.bind_values(before, prepared, observed)
        self.assertEqual(before, original)
        self.assertEqual(result['catalogCallEventID'], observed['events'][0]['id'])
        self.assertEqual(result['planRevisionID'], observed['events'][3]['id'])
        self.assertEqual(result['contextRecordID'], observed['events'][4]['id'])
        self.assertEqual(result['observedPlanTurnHead'], 7499)

    def test_rejects_changed_native_plan_input(self):
        before, prepared, observed = plan_fixture(); observed['events'][2]['data']['input']['constraints'].append('changed')
        with self.assertRaises(ValueError): binder.bind_values(before, prepared, observed)

    def test_rejects_missing_native_event(self):
        before, prepared, observed = plan_fixture(); del observed['events'][1]
        with self.assertRaises(ValueError): binder.bind_values(before, prepared, observed)

    def test_rejects_context_from_previous_plan(self):
        before, prepared, observed = plan_fixture(); observed['events'][4]['data']['planRevisionID'] = support.OLD_PLAN
        with self.assertRaises(ValueError): binder.bind_values(before, prepared, observed)

    def test_rejects_noncurrent_context(self):
        before, prepared, observed = plan_fixture(); observed['events'][4]['data']['status'] = 'STALE'
        with self.assertRaises(ValueError): binder.bind_values(before, prepared, observed)

    def test_rejects_failed_catalog(self):
        before, prepared, observed = plan_fixture(); observed['events'][1]['type'] = 'session.next.tool.failed.1'
        with self.assertRaises(ValueError): binder.bind_values(before, prepared, observed)

    def test_review_pointer_exact_scope(self):
        state, pointer, raw = review_fixture(); guard = support.review_guard(state, raw)
        self.assertEqual(guard['expectedValue'], pointer)
        self.assertEqual(guard['current']['sha256'], support.sha(raw))
        self.assertEqual(guard['current']['mode'], 0o400)
        pointer['grant'] = 'not allowed'
        with self.assertRaises(ValueError): support.review_guard(state, json.dumps(pointer).encode())

    def test_review_pointer_cannot_reuse_v10_card(self):
        state, pointer, raw = review_fixture(); pointer['workCardID'] = 'sol-native-scope-recovery-v10'
        with self.assertRaises(ValueError): support.review_guard(state, json.dumps(pointer).encode())


class PointerCASContracts(unittest.TestCase):
    def execute_fixture(self, *, wrong_valid=False, wrong_old=False):
        temporary = tempfile.TemporaryDirectory(); self.addCleanup(temporary.cleanup)
        root = Path(temporary.name); (root / 'operator').mkdir()
        state, pointer, raw = review_fixture()
        binding = support.review_guard(state, raw)
        binding['current']['path'] = str(root / 'operator/active-review.json')
        binding['historicalBackupPath'] = str(root / 'operator/active-review-v10-before-v11.json')
        old = b'{"synthetic":"historical pointer"}' + b' ' * (410 - len(b'{"synthetic":"historical pointer"}'))
        target = root / 'operator/active-review.json'; target.write_bytes(old); target.chmod(0o400)
        dbfile = root / 'orchestra.sqlite'
        with sqlite3.connect(dbfile) as db:
            db.execute('CREATE TABLE event (id TEXT, aggregate_id TEXT, type TEXT, seq INTEGER, data TEXT)')
            valid = {'sessionID': support.SID, 'outcome': 'VALID',
                     **{k: state[k] for k in ('planRevisionID', 'contextRecordID', 'contextHash', 'workCardID', 'workCardHash')},
                     'workCard': 'synthetic card'}
            if wrong_valid: valid['contextHash'] = '0' * 64
            db.execute('INSERT INTO event VALUES (?,?,?,?,?)',
                       (pointer['validationRecordID'], support.SID, 'maestro.validation.recorded.3', 7500, json.dumps(valid)))
        def need(ok, msg):
            if not ok: raise ValueError(msg)
        def regular(path):
            need(path.is_file() and not path.is_symlink(), 'not a regular file')
            return path.read_bytes(), {}
        checks = []
        def preflight(active_review=None):
            checks.append(active_review)
            if active_review:
                self.assertEqual(target.read_bytes(), raw)
                self.assertEqual(Path(binding['historicalBackupPath']).read_bytes(), old)
            else:
                self.assertEqual(target.read_bytes(), old)
            return {'head': 7500}
        def database():
            db = sqlite3.connect(dbfile.as_uri() + '?mode=ro', uri=True); db.execute('PRAGMA query_only=ON'); return db
        payload = {'state': state, 'newReviewGuard': binding, 'pointerBase64': base64.b64encode(raw).decode(),
                   'expectedSequence': 7500}
        env = {'payload': payload, 'root': root, 'sid': support.SID, 'base64': base64, 'json': json,
               'hashlib': __import__('hashlib'), 'os': os, 'need': need, 'database': database,
               '_v11_q': types.SimpleNamespace(regular=regular), 'v11_preflight': preflight,
               'report_readback': lambda s: None, 'print': lambda *a: None}
        # Only the immutable historical file digest is replaced for a public synthetic fixture.
        program = cas.REMOTE.replace(support.OLD_REVIEW_SHA, '0' * 64 if wrong_old else support.sha(old))
        return env, program, root, old, raw, checks

    def test_cas_preserves_backup_and_rejects_repeat(self):
        env, program, root, old, raw, checks = self.execute_fixture()
        exec(compile(program, '<synthetic-cas>', 'exec'), env)
        self.assertEqual((root / 'operator/active-review.json').read_bytes(), raw)
        self.assertEqual((root / 'operator/active-review-v10-before-v11.json').read_bytes(), old)
        self.assertEqual((root / 'operator/active-review.json').stat().st_mode & 0o777, 0o400)
        self.assertEqual(len(checks), 3)
        with self.assertRaises(ValueError): exec(compile(program, '<synthetic-cas-repeat>', 'exec'), env)

    def test_cas_wrong_valid_preserves_old(self):
        env, program, root, old, raw, checks = self.execute_fixture(wrong_valid=True)
        with self.assertRaises(ValueError): exec(compile(program, '<synthetic-cas>', 'exec'), env)
        self.assertEqual((root / 'operator/active-review.json').read_bytes(), old)
        self.assertFalse((root / 'operator/active-review-v10-before-v11.json').exists())

    def test_cas_wrong_old_hash_preserves_old(self):
        env, program, root, old, raw, checks = self.execute_fixture(wrong_old=True)
        with self.assertRaises(ValueError): exec(compile(program, '<synthetic-cas>', 'exec'), env)
        self.assertEqual((root / 'operator/active-review.json').read_bytes(), old)


class SourceCompositionContracts(unittest.TestCase):
    def test_remote_source_compiles_and_has_no_sql_mutation(self):
        import native_v11_common as common
        admit = load('admit_v11_test', 'admit-native-phase-v11.py')
        for source in (support.REMOTE_GUARD, support.REMOTE_RUNTIME_DELTA, common.REMOTE_COMMON, admit.REMOTE, cas.REMOTE):
            compile(source, '<operator-source>', 'exec')
        self.assertNotIn('UPDATE event', cas.REMOTE)
        self.assertNotIn('INSERT INTO event', cas.REMOTE)
        self.assertNotIn('urllib.request', cas.REMOTE)
        self.assertEqual(admit.REMOTE.count("method='POST'"), 1)
        self.assertGreaterEqual(admit.REMOTE.count('v11_preflight()'), 2)

    def test_c6_wrapper_and_manifest_are_byte_pinned(self):
        tree = ast.parse((HERE / 'run-c6-v11.py').read_text())
        dictionaries = [node for node in ast.walk(tree) if isinstance(node, ast.Dict)]
        roster = next(ast.literal_eval(node) for node in dictionaries
                      if all(isinstance(k, ast.Constant) and isinstance(k.value, str) for k in node.keys)
                      and any(k.value == 'run-c6-binding-v11.sh' for k in node.keys))
        for name, digest in roster.items(): self.assertEqual(support.sha((HERE / name).read_bytes()), digest)


if __name__ == '__main__':
    if os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('RUNNER_OS') != 'Linux':
        raise SystemExit('Run this qualification only in GitHub Actions Linux')
    unittest.main(verbosity=2)
