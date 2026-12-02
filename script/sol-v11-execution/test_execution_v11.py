"""Synthetic tests for actual Actions Linux only; no native host or private fixtures."""
import ast
import base64
import contextlib
import copy
import hashlib
import io
import json
import datetime
import os
from pathlib import Path
import sqlite3
import tempfile
import types
import re
import subprocess
import time
import urllib.request
import unittest
from unittest.mock import patch

import execution_support_v11 as S
import first_task_v11 as F
import owner_reply_v11 as O


HERE = Path(__file__).resolve().parent
SYNTHETIC_PROMPT = 'SYNTHETIC PUBLIC TEST INPUT; never submit to a native runtime.'


def need(ok, message):
    if not ok:
        raise ValueError(message)


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def pure_namespace():
    values = {key: getattr(S, key) for key in ('SID', 'PROJECT', 'HOST', 'INTENT_SHA', 'INTENT_HASH', 'INTENT_BYTES',
                                             'OWNER_SHA', 'TOKEN', 'LABEL', 'PARAMETERS', 'WRITE_PATHS', 'CASE_DIR', 'OLD_GRANT')}
    values.update(hashlib=hashlib, json=json, base64=base64, need=need, sid=S.SID,
                  ARM_INPUT=S.arm_input(), sys=types.SimpleNamespace(platform='linux'),
                  observed_at=lambda: 'synthetic-observation-time')
    exec(compile((HERE / 'execution_remote_v11.py').read_text(), '<qualified-test-definitions>', 'exec'), values)
    return values


def event(identity, sequence, kind, data):
    return {'id': identity, 'seq': sequence, 'type': kind, 'data': data,
            'rawDataSHA256': S.sha(json.dumps(data).encode())}


class NativeFixture:
    """A synthetic SQLite projection, with the exact primary-source field names."""
    def __init__(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript('''
          CREATE TABLE event(id TEXT, seq INTEGER, type TEXT, data TEXT, aggregate_id TEXT);
          CREATE TABLE session_message(id TEXT, type TEXT, data TEXT, seq INTEGER, session_id TEXT);
          CREATE TABLE session_input(session_id TEXT, promoted_seq INTEGER);
          CREATE TABLE session(id TEXT, project_id TEXT, parent_id TEXT, directory TEXT);
        ''')
        self.sid = S.SID
        self.plan = 'evt_maestro_plan_revision_' + 'a' * 64
        self.valid = 'evt_maestro_validation_' + 'b' * 64
        self.card = 'c' * 64
        self.owner_message = 'synthetic-owner-message'
        method = 'owner-execution-sol-native-scope-v1'
        pd = {'id': 'apr_' + 'd' * 64, 'sessionID': S.SID, 'projectID': S.PROJECT,
              'assistantMessageID': 'synthetic-presentation-message', 'methodVersion': method,
              'planRevisionID': self.plan, 'validationRecordID': self.valid,
              'revisionHash': '1' * 64, 'validationHash': '2' * 64, 'contextHash': '3' * 64,
              'policyHash': '4' * 64, 'taskHash': '5' * 64}
        self.presentation = event('synthetic-presentation-event', 7500, 'maestro.approval.presented.1', pd)
        self.state = {'sessionID': S.SID, 'projectID': S.PROJECT, 'planRevisionID': self.plan,
                      'contextRecordID': 'synthetic-context', 'contextHash': '3' * 64,
                      'workCardHash': self.card, 'workCardID': 'sol-native-scope-recovery-v11', 'intentSHA256': S.INTENT_SHA}
        self.payload = {'executionState': self.state, 'records': {'native-presentation.json': self.presentation},
                        'validationRecordID': self.valid, 'ownerExpectedSequence': 7509,
                        'ownerPreparationSHA256': '6' * 64, 'operatorSourceSHA256': '7' * 64,
                        'ownerApprovalSHA256': S.OWNER_SHA, 'activeReviewGuard': {'synthetic': True},
                        'input': {'intent': {'prompt': SYNTHETIC_PROMPT}}}
        self.rows = []
        self.message('synthetic-presentation-message', 'assistant', {'content': []}, 7490)
        self.message(self.owner_message, 'user', {'text': 'aprovo', 'time': {'created': 1}}, 7511)
        self.add(event('synthetic-owner-admission', 7510, 'session.next.prompt.admitted.1',
                       {'messageID': self.owner_message, 'prompt': {'text': 'aprovo'}, 'delivery': 'queue'}))
        d = {k: pd[k] for k in ('planRevisionID', 'validationRecordID', 'revisionHash', 'validationHash',
                                'contextHash', 'policyHash', 'taskHash')}
        d.update(sessionID=S.SID, projectID=S.PROJECT, memberID='maestro', presentationID=pd['id'],
                 presentationMessageID=pd['assistantMessageID'], approvalMessageID=self.owner_message,
                 methodVersion=method, outcome='APPROVED', decisionTime=1)
        decision_id = 'evt_maestro_approval_decision_' + S.sha('\0'.join((S.SID, self.owner_message, method)).encode())
        self.add(event(decision_id, 7520, 'maestro.approval.decided.1', d))
        self.grant_id = 'evt_maestro_authorization_' + S.sha('\0'.join((S.SID, self.valid, self.owner_message)).encode())
        g = {'sessionID': S.SID, 'projectID': S.PROJECT, 'approvalMessageID': self.owner_message,
             'validationRecordID': self.valid, 'workCardHash': self.card, 'routedMemberID': 'backend',
             'reviewerID': 'lucy', 'taskIntentHash': S.INTENT_HASH, 'methodVersion': 'authorization-v1',
             'rosterHash': '8' * 64, 'grantHash': '9' * 64, 'reviewPolicyHash': '0' * 64,
             'actor': {'version': 'rfc8785-v1', 'bytes': '{}', 'sha256': S.sha(b'{}')}}
        self.add(event(self.grant_id, 7530, 'maestro.authorization.granted.1', g))
        self.child = 'ses_maestro_dispatch_' + S.sha(self.grant_id.encode())

    def message(self, identity, kind, data, seq):
        self.db.execute('INSERT INTO session_message VALUES(?,?,?,?,?)', (identity, kind, json.dumps(data), seq, S.SID))

    def add(self, e):
        self.rows.append(e)
        self.db.execute('INSERT INTO event VALUES(?,?,?,?,?)', (e['id'], e['seq'], e['type'], json.dumps(e['data']), S.SID))

    def namespace(self):
        ns = pure_namespace()
        ns.update(payload=self.payload, database=lambda: self.db, root=Path('/synthetic-absent-runtime'),
                  active_sessions=lambda: {}, execution_preservation=lambda: {'syntheticCustody': True},
                  v11_preflight=lambda: (_ for _ in ()).throw(AssertionError('pre-dispatch guard used by observer')),
                  _v11_q=types.SimpleNamespace(parse=json.loads))
        # Public fixture changes only the prompt oracle. Native authority is still
        # checked against the real V11 scope constants and real schema shapes.
        ns['expected_task'] = lambda grant: {'description': S.LABEL, 'prompt': SYNTHETIC_PROMPT,
            'subagent_type': 'backend', 'authorizationID': grant,
            'workflow': {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1',
                         'planRevisionID': self.plan, 'parameters': dict(S.PARAMETERS)}, 'writePaths': list(S.WRITE_PATHS)}
        return ns

    def dispatched(self):
        task = self.namespace()['expected_task'](self.grant_id)
        self.add(event('synthetic-arm-call', 7540, 'session.next.tool.called.1',
                       {'tool': 'maestro_arsenal_execute', 'callID': 'synthetic-arm', 'input': S.arm_input()}))
        self.add(event('synthetic-arm-fact', 7541, 'session.next.tool.progress.1',
                       {'callID': 'synthetic-arm', 'structured': {'nativeArsenal': {'kind': 'completion-arm',
                        'source': 'native-host', 'token': S.TOKEN, 'projectID': S.PROJECT, 'directory': S.CASE_DIR}}}))
        self.add(event('synthetic-arm-success', 7542, 'session.next.tool.success.1', {'callID': 'synthetic-arm'}))
        self.add(event('synthetic-task-call', 7543, 'session.next.tool.called.1',
                       {'callID': 'synthetic-task', 'tool': 'task', 'input': task}))
        self.add(event('evt_maestro_dispatch_' + S.sha(self.grant_id.encode()), 7544, 'maestro.dispatch.reserved.2',
                       {'sessionID': S.SID, 'projectID': S.PROJECT, 'authorizationID': self.grant_id,
                        'childSessionID': self.child, 'taskIntentHash': S.INTENT_HASH, 'routedMemberID': 'backend'}))
        self.db.execute('INSERT INTO session VALUES(?,?,?,?)', (self.child, S.PROJECT, S.SID, S.CASE_DIR))


class AuthorityTests(unittest.TestCase):
    def setUp(self):
        self.f = NativeFixture()
        self.addCleanup(self.f.db.close)

    def test_actual_schema_without_data_id_binds_grant_to_first_owner_reply(self):
        ns = self.f.namespace()
        got = ns['native_authority'](self.f.db, self.f.rows)
        self.assertEqual(got['authorization']['id'], self.f.grant_id)
        self.assertNotIn('id', got['decision']['data'])
        self.assertNotIn('presentationID', got['authorization']['data'])
        self.assertEqual(got['replyCount'], 1)

    def test_synthetic_message_before_approval_is_rejected(self):
        self.f.db.execute('UPDATE session_message SET seq=7512 WHERE id=?', (self.f.owner_message,))
        self.f.message('synthetic-interposed-message', 'synthetic', {'text': 'aprovo'}, 7511)
        with self.assertRaisesRegex(ValueError, 'First real reply'):
            self.f.namespace()['native_authority'](self.f.db, self.f.rows)

    def test_decision_uses_apr_identity_and_presentation_task_hash(self):
        for key, wrong in (('presentationID', self.f.presentation['id']), ('taskHash', S.INTENT_HASH)):
            with self.subTest(key=key):
                rows = copy.deepcopy(self.f.rows); rows[1]['data'][key] = wrong
                with self.assertRaises(ValueError):
                    self.f.namespace()['native_authority'](self.f.db, rows)

    def test_old_or_wrong_grant_and_duplicate_authority_are_rejected(self):
        for mutate in (lambda r: r[2].update(id=S.OLD_GRANT),
                       lambda r: r[2]['data'].update(taskIntentHash='0' * 64),
                       lambda r: r[2]['data'].update(approvalMessageID='other-user'),
                       lambda r: r.append(copy.deepcopy(r[2]))):
            rows = copy.deepcopy(self.f.rows); mutate(rows)
            with self.assertRaises(ValueError):
                self.f.namespace()['native_authority'](self.f.db, rows)

    def test_observer_accepts_native_autodispatch_without_pre_dispatch_guard(self):
        self.f.dispatched()
        actual = copy.deepcopy(self.f.rows[6]['data'])
        actual['input']['description'] = 'A native description not fixed by the authorization hash'
        self.f.db.execute('UPDATE event SET data=? WHERE id=?', (json.dumps(actual), 'synthetic-task-call'))
        got = self.f.namespace()['dispatch_observe']()
        self.assertEqual(got['schema'], 'sol-v11-first-dispatch-observation')
        self.assertEqual(got['executionSessionID'], self.f.child)
        self.assertEqual(got['taskCallEventID'], 'synthetic-task-call')
        self.assertFalse(got['postAttempted'])
        self.assertEqual(len(got['evidence']), 8)
        self.assertEqual(got['taskInput'], actual['input'])

    def test_observer_returns_unused_grant_without_fabricating_dispatch(self):
        got = self.f.namespace()['dispatch_observe']()
        self.assertEqual(got['state'], 'grant-idle-no-dispatch-observed')
        self.assertEqual(got['taskCalls'], [])
        self.assertNotIn('taskCallEventID', got)

    def test_failed_arm_without_fact_is_already_attempted_not_unused(self):
        self.f.add(event('synthetic-failed-arm-call', 7540, 'session.next.tool.called.1',
                         {'tool': 'maestro_arsenal_execute', 'callID': 'synthetic-failed-arm', 'input': S.arm_input()}))
        self.f.add(event('synthetic-failed-arm-result', 7541, 'session.next.tool.failed.1',
                         {'callID': 'synthetic-failed-arm', 'error': {'type': 'SyntheticFailure'}}))
        got = self.f.namespace()['dispatch_observe']()
        self.assertEqual(got['state'], 'partial-dispatch-requires-reconciliation')
        self.assertEqual(len(got['armCalls']), 1)
        self.assertEqual(got['armFacts'], [])

    def test_extra_task_field_or_wrong_arm_token_is_rejected(self):
        self.f.dispatched()
        for index, mutate in ((6, lambda d: d['input'].update(model='synthetic-model')),
                              (4, lambda d: d['structured']['nativeArsenal'].update(token='arm-wrong'))):
            row = self.f.rows[index]
            changed = copy.deepcopy(row['data']); mutate(changed)
            self.f.db.execute('UPDATE event SET data=? WHERE id=?', (json.dumps(changed), row['id']))
            # A failed read-only guard may roll back its read transaction. Commit
            # the synthetic native state first, as a separate writer would do.
            self.f.db.commit()
            with self.subTest(event=row['id']):
                with self.assertRaises(ValueError):
                    self.f.namespace()['dispatch_observe']()
            self.assertEqual(self.f.db.execute('SELECT count(*) FROM event').fetchone()[0], len(self.f.rows))
            self.f.db.execute('UPDATE event SET data=? WHERE id=?', (json.dumps(row['data']), row['id']))
            self.f.db.commit()

    def test_missing_success_never_emits_first_dispatch_receipt(self):
        self.f.dispatched()
        self.f.db.execute('DELETE FROM event WHERE id=?', ('synthetic-arm-success',))
        with self.assertRaisesRegex(ValueError, 'successful native arm'):
            self.f.namespace()['dispatch_observe']()


class BuilderTests(unittest.TestCase):
    def test_frozen_scope_constants_and_qualified_owner_source(self):
        self.assertEqual(S.INTENT_BYTES, 23842)
        self.assertEqual(S.INTENT_HASH, 'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26')
        self.assertEqual(S.sha((HERE / 'qualified/delegated_owner_reply_v10.py').read_bytes()), S.QUALIFIED_OWNER_SHA)

    def test_intent_drift_is_rejected(self):
        for raw in (b'', b'x' * 23842, b'x' * 23841):
            with self.assertRaises(ValueError):
                S.checked_intent(raw)

    def test_six_task_fields_and_no_model_override(self):
        grant = 'evt_maestro_authorization_' + 'e' * 64
        plan = 'evt_maestro_plan_revision_' + 'f' * 64
        raw = SYNTHETIC_PROMPT.encode()
        with patch.multiple(S, INTENT_BYTES=len(raw), INTENT_SHA=S.sha(raw),
                            INTENT_HASH=S.sha(('backend\0' + SYNTHETIC_PROMPT + '\0').encode())):
            task = S.task_input(raw, grant, plan)
            request = S.dispatch_request(task)
            self.assertEqual(set(task), {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'})
            self.assertEqual(task['writePaths'], S.WRITE_PATHS)
            self.assertEqual(task['workflow']['parameters'], S.PARAMETERS)
            self.assertIn(json.dumps(task, ensure_ascii=False, indent=2), request['prompt']['text'])
            self.assertEqual(S.arm_input()['arguments']['contract'], {'sessionID': S.SID, 'label': S.LABEL, 'retryBudget': 3})
            with self.assertRaises(ValueError):
                S.task_input(raw, S.OLD_GRANT, plan)
            with self.assertRaises(ValueError):
                S.dispatch_request(dict(task, model='synthetic-forbidden'))

    def test_observation_transport_does_not_evaluate_pre_dispatch_c6_prelude(self):
        f = NativeFixture(); self.addCleanup(f.db.close)
        owner = {'state': f.state, 'expectedSequence': 7509, 'validationRecordID': f.valid,
                 'activeReviewGuard': {'synthetic': True}, 'input': f.payload['input'], 'records': f.payload['records']}
        payload = F.observation_payload(owner, '6' * 64)
        self.assertNotIn('state', payload)
        self.assertEqual(payload['v11Bindings'], f.state)
        self.assertEqual(payload['executionState'], f.state)

    def test_owner_boundary_and_custody_checks_preserve_qualified_functions(self):
        old = S.remote_literal((HERE / 'qualified/delegated_owner_reply_v10.py').read_bytes()).encode()
        for name in ('boundary', 'custody', 'raw_regular'):
            self.assertEqual(S.source_function(old, name), S.source_function(O.REMOTE.encode(), name))
        placements = S.source_function(O.REMOTE.encode(), 'placements')
        self.assertIn('v11_preflight()', placements)
        self.assertNotIn('status', placements)


class OnceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name); (self.root / 'operator').mkdir()
        self.ns = pure_namespace()
        self.calls = []; self.boundaries = []
        request = {'prompt': {'text': 'SYNTHETIC PUBLIC DISPATCH REQUEST'}, 'delivery': 'queue', 'resume': True}
        raw = encoded(request)
        self.ns.update(root=self.root, report_readback=lambda state: None,
                       payload={'mode': 'apply', 'executionState': {}, 'expectedSequence': 7530,
                                'ownerPreparationSHA256': '1' * 64, 'preparationSHA256': '2' * 64,
                                'operatorSourceSHA256': '3' * 64, 'inspectionSHA256': '4' * 64,
                                'requestB64': base64.b64encode(raw).decode(), 'requestSHA256': S.sha(raw),
                                'dispatchRequest': request})
        def boundary():
            self.boundaries.append(True)
            return {'head': 7530}, {'authorizationID': 'synthetic-grant', 'executionSessionID': 'synthetic-child'}
        self.ns['dispatch_boundary'] = boundary
        def api(path, body):
            self.calls.append((path, body))
            value = {'data': {'sessionID': S.SID, 'id': 'synthetic-admitted-input', 'prompt': request['prompt'],
                              'delivery': 'queue', 'admittedSeq': 7531}}
            return 200, encoded(value), value
        self.ns['_v11_q'] = types.SimpleNamespace(api=api, write_once=S.write_once, encode=encoded, custody=lambda: {})

    def test_one_post_with_durable_attempt_and_matching_response(self):
        got = self.ns['dispatch_once']()
        self.assertEqual(got['state'], 'native-input-admitted')
        self.assertTrue(got['nativeInputSubmitted'])
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(len(self.boundaries), 3)
        marker = json.loads((self.root / 'operator/tutubom-first-task-v11-attempt.json').read_bytes())
        self.assertEqual(marker['state'], 'attempted')
        self.assertFalse(marker['postAttempted'])

    def test_timeout_is_uncertain_and_second_invocation_cannot_retry(self):
        def timeout(path, raw):
            self.calls.append((path, raw)); raise TimeoutError('synthetic timeout')
        self.ns['_v11_q'].api = timeout
        got = self.ns['dispatch_once']()
        self.assertEqual(got['state'], 'response-uncertain')
        self.assertTrue(got['postAttempted'])
        self.assertIsNone(got['nativeInputSubmitted'])
        before = (self.root / 'operator/tutubom-first-task-v11-result.json').read_bytes()
        with self.assertRaisesRegex(ValueError, 'already attempted'):
            self.ns['dispatch_once']()
        self.assertEqual(len(self.calls), 1)
        self.assertEqual((self.root / 'operator/tutubom-first-task-v11-result.json').read_bytes(), before)

    def test_last_boundary_drift_consumes_attempt_without_post(self):
        def changed():
            self.boundaries.append(True)
            if len(self.boundaries) == 3:
                raise ValueError('synthetic head advanced')
            return {'head': 7530}, {'authorizationID': 'synthetic-grant', 'executionSessionID': 'synthetic-child'}
        self.ns['dispatch_boundary'] = changed
        got = self.ns['dispatch_once']()
        self.assertFalse(got['postAttempted'])
        self.assertFalse(got['nativeInputSubmitted'])
        self.assertEqual(self.calls, [])
        self.assertTrue((self.root / 'operator/tutubom-first-task-v11-attempt.json').is_file())

    def test_inspection_never_posts_or_consumes_attempt(self):
        self.ns['payload']['mode'] = 'inspect'
        got = self.ns['dispatch_once']()
        self.assertEqual(got['state'], 'inspected')
        self.assertEqual(self.calls, [])
        self.assertEqual(list((self.root / 'operator').iterdir()), [])


class OwnerOnceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name); (self.path / 'operator').mkdir()
        (self.path / 'runtime-ready').write_text('synthetic-ready')
        # This is deliberately public synthetic data, never an actual credential.
        (self.path / 'server-password').write_text('SYNTHETIC-NON-CREDENTIAL')
        (self.path / 'checkpoint-ack.json').write_bytes(encoded({'operatorFilesDurable': True,
            'checkpointID': 'a' * 32, 'ciphertextSHA256': 'b' * 64, 'ciphertextBytes': 1, 'receivedAt': time.time()}))
        (self.path / 'baseline-accepted.json').write_bytes(encoded({'artifactID': '1', 'artifactDigest': 'c' * 64}))
        physical = self.path
        class Root:
            def __str__(self):
                return S.ROOT
            def __truediv__(self, part):
                return physical / part
        self.db = sqlite3.connect(':memory:'); self.addCleanup(self.db.close)
        self.db.executescript('''
          CREATE TABLE event(id TEXT, seq INTEGER, type TEXT, data TEXT, aggregate_id TEXT);
          CREATE TABLE event_sequence(aggregate_id TEXT, seq INTEGER);
          CREATE TABLE session_input(promoted_seq INTEGER);
          CREATE TABLE scheduled_task(enabled INTEGER);
          CREATE TABLE scheduled_task_run(state TEXT);
        ''')
        self.db.execute('INSERT INTO event_sequence VALUES(?,7509)', (S.SID,))
        validation = 'evt_maestro_validation_' + 'd' * 64
        records = {'native-review.json': {'id': 'synthetic-review', 'seq': 7499, 'type': 'maestro.review.received.2',
                                         'data': {'validationRecordID': validation}},
                   'native-presentation.json': {'id': 'synthetic-presentation', 'seq': 7500,
                         'type': 'maestro.approval.presented.1', 'data': {'validationRecordID': validation}}}
        for e in records.values():
            self.db.execute('INSERT INTO event VALUES(?,?,?,?,?)', (e['id'], e['seq'], e['type'], json.dumps(e['data']), S.SID))
        self.db.execute('INSERT INTO event VALUES(?,?,?,?,?)', ('synthetic-terminal', 7509, 'session.next.step.ended.2', '{}', S.SID))
        report = {'terminalSequence': 7509}
        request = b'{"prompt":{"text":"aprovo"},"delivery":"queue","resume":true}'
        payload = {'mode': 'apply', 'state': {'workCardHash': 'e' * 64, 'planRevisionID': 'synthetic-plan',
                         'v11Guard': {'preparationSHA256': 'f' * 64}}, 'expectedSequence': 7509,
                   'executionHost': S.HOST, 'records': records, 'rendered': 'SYNTHETIC PRESENTATION', 'handoff': report,
                   'afterSequence': 7494, 'validationRecordID': validation, 'activeReviewGuard': {'synthetic': True},
                   'requestB64': base64.b64encode(request).decode(), 'requestSHA256': S.sha(request),
                   'preparedSHA256': '1' * 64, 'inspectionSHA256': '2' * 64, 'ownerApprovalSHA256': S.OWNER_SHA,
                   'scriptSHA256': '3' * 64, 'delegation': {'ownerInstructionExact': 'faz voce pra mim ai',
                      'authorizedText': 'aprovo', 'userAuthorizedDelegatedSubmission': True, 'physicalUserTyping': False}}
        self.post_calls = []; self.preflight_calls = []
        self.ns = {'payload': payload, 'root': Root(), 'sid': S.SID, 'runtime': S.RUNTIME, 'job_checked': True,
                   'need': need, 'os': os, 'sys': types.SimpleNamespace(platform='linux'), 'pathlib': __import__('pathlib'),
                   'hashlib': hashlib, 'json': json, 'base64': base64, 'datetime': datetime, 're': re,
                   'subprocess': subprocess, 'database': lambda: self.db, 'active_sessions': lambda: {},
                   'v11_preflight': lambda: self.preflight_calls.append(True),
                   'verified_handoff': lambda: {'report': report, 'presentation': records['native-presentation.json'],
                                                'rendered': 'SYNTHETIC PRESENTATION'},
                   'events_after': lambda db, sid, after: [e for e in records.values() if e['seq'] > after],
                   'report_readback': lambda state: {'synthetic': True},
                   'host_identity': lambda: {'runID': S.HOST['runID'], 'jobID': S.HOST['jobID'], 'attempt': 2},
                   'observed_at': lambda: 'synthetic-observation-time',
                   '_v11_q': object(), '_v11_bundle': {}, '_v11_boundary': {'eventPins': []},
                   '_v11_permissions': types.SimpleNamespace(preserved_records=lambda *a: None,
                      verify_active_review_record=lambda *a: None, preserved_files=lambda *a: None)}
        admitted = {'data': {'id': 'synthetic-owner-input', 'sessionID': S.SID, 'prompt': {'text': 'aprovo'},
                             'delivery': 'queue', 'admittedSeq': 7510}}
        class Response:
            status = 200
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self):
                return encoded(admitted)
        def post(request, timeout):
            self.post_calls.append(request)
            return Response()
        self.ns['urllib'] = types.SimpleNamespace(request=types.SimpleNamespace(Request=urllib.request.Request, urlopen=post))

    def run_owner(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            exec(compile(O.REMOTE, '<qualified-owner-test>', 'exec'), self.ns)
        return json.loads(output.getvalue())

    def test_owner_one_post_after_repeated_guard_and_immutable_attempt(self):
        got = self.run_owner()
        self.assertEqual(got['state'], 'admitted')
        self.assertTrue(got['nativeInputSubmitted'])
        self.assertEqual(len(self.post_calls), 1)
        self.assertEqual(len(self.preflight_calls), 3)
        marker = json.loads((self.path / 'operator/tutubom-delegated-owner-v11-attempt.json').read_bytes())
        self.assertEqual(marker['state'], 'attempted')
        self.assertFalse(marker['nativeInputSubmitted'])
        with self.assertRaisesRegex(ValueError, 'already attempted'):
            self.run_owner()
        self.assertEqual(len(self.post_calls), 1)

    def test_owner_timeout_remains_uncertain_and_never_reposts(self):
        def timeout(request, timeout):
            self.post_calls.append(request); raise TimeoutError('synthetic timeout')
        self.ns['urllib'].request.urlopen = timeout
        got = self.run_owner()
        self.assertEqual(got['state'], 'response-uncertain')
        self.assertIsNone(got['nativeInputSubmitted'])
        with self.assertRaisesRegex(ValueError, 'already attempted'):
            self.run_owner()
        self.assertEqual(len(self.post_calls), 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
