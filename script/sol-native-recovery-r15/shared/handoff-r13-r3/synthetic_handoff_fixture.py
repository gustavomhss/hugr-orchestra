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


HERE = Path(__file__).resolve().parent / 'qualified'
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
        self.db.commit()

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
        self.db.commit()


class DispatchHarness(unittest.TestCase):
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

class OwnerHarness(unittest.TestCase):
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
        self.db.commit()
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

