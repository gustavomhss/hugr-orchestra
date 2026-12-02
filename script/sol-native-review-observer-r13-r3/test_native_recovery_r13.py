"""Synthetic Linux-only regression tests; no real native input or private payload."""
import base64
from contextlib import ExitStack
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest import mock

import native_recovery_contract_r13 as c
import native_recovery_remote_r13 as r
import native_recovery_r13 as client

HOST = {'runID': 999111, 'jobID': 999222, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
STATE = {'hostRun': 46870857460, 'hostJob': 143434617692, 'hostAttempt': 2}
CARD = 'Synthetic work card for regression tests only.'
REVIEW = {'validationRecordID': c.VALIDATION, 'stage': 'plan', 'profile': 'plan', 'tier': 'standard', 'workCard': CARD}

def data(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))

def database():
    db = sqlite3.connect(':memory:')
    db.executescript('CREATE TABLE event(id TEXT,aggregate_id TEXT,seq INTEGER,type TEXT,data TEXT,seal_hash TEXT);'
                     'CREATE TABLE session_input(id TEXT,session_id TEXT,promoted_seq INTEGER);'
                     'CREATE TABLE session(id TEXT,permission TEXT);')
    return db

def insert(db, seq, kind, value, *, sid=c.SID, eid=None):
    raw = data(value)
    identity = eid or sid + ':' + str(seq)
    db.execute('INSERT INTO event VALUES (?,?,?,?,?,?)',
               (identity, sid, seq, kind, raw, hashlib.sha256((identity + raw).encode()).hexdigest()))
    return raw

class RequestTests(unittest.TestCase):
    def setUp(self):
        self.patch = mock.patch.object(c, 'CARD_SHA', c.sha(CARD.encode()))
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.raw = (json.dumps(REVIEW, indent=2) + '\n').encode()

    def test_request_has_only_normal_prompt_fields(self):
        body = c.recovery_request(self.raw)
        self.assertEqual(set(body), {'prompt', 'delivery', 'resume'})
        self.assertEqual(body['delivery'], 'queue')
        self.assertIs(body['resume'], True)
        self.assertEqual(set(body['prompt']), {'text'})
        self.assertTrue(body['prompt']['text'].endswith(self.raw.decode()))

    def test_changed_work_card_refused(self):
        bad = dict(REVIEW, workCard='changed')
        with self.assertRaises(ValueError):
            c.recovery_request(c.encoded(bad))

    def test_wrong_validation_refused(self):
        with self.assertRaises(ValueError):
            c.recovery_request(c.encoded(dict(REVIEW, validationRecordID='invented')))

    def test_nonstandard_review_refused(self):
        for key, value in (('stage', 'code'), ('profile', 'release'), ('tier', 'deep')):
            with self.subTest(key=key), self.assertRaises(ValueError):
                c.recovery_request(c.encoded(dict(REVIEW, **{key: value})))

    def test_added_native_authority_fields_refused(self):
        body = c.recovery_request(self.raw)
        body['prompt']['agent'] = 'backend'
        with self.assertRaises(ValueError):
            c.validate_request(body, self.raw)

    def test_changed_recovery_instruction_refused(self):
        body = c.recovery_request(self.raw)
        body['prompt']['text'] += '\naprovo'
        with self.assertRaises(ValueError):
            c.validate_request(body, self.raw)

    def test_three_provenances_remain_separate(self):
        value = c.check_three_provenances(HOST, STATE)
        self.assertEqual(value['executionHost'], HOST)
        self.assertEqual(value['v11SourceHost'], c.SOURCE_HOST)
        self.assertEqual(value['runtimeDeltaSourceHost'], c.DELTA_SOURCE_HOST)
        self.assertFalse(value['historicalEvidenceRelabeled'])

    def test_retired_host_refused(self):
        for run in (46773168140, 46811122274, 46860061545, 46870857460):
            with self.subTest(run=run), self.assertRaises(ValueError):
                c.check_three_provenances(dict(HOST, runID=run), STATE)

    def test_source_host_relabel_refused(self):
        with self.assertRaises(ValueError):
            c.check_three_provenances(HOST, dict(STATE, hostRun=HOST['runID']))

    def test_composition_uses_actual_host_without_rewriting_historical_source(self):
        state = dict(STATE, runtimeDeltaEvidence={'historical': True}, readableEvidence={'retained': True})
        source = c.compose_evidence('COMMON', lambda x: 'ADAPTED(' + x + ')', 'ORIGINAL',
                                    lambda x: 'READABLE', 'C6', HOST, state)
        self.assertIn('_r11_execution_host = ' + repr(HOST), source)
        self.assertIn('_r11_source_host = ' + repr(c.DELTA_SOURCE_HOST), source)
        self.assertIn('ADAPTED(ORIGINAL)', source)
        self.assertEqual(state['hostRun'], c.SOURCE_HOST['runID'])

class OriginalCallTests(unittest.TestCase):
    def setUp(self):
        self.db = database()
        self.addCleanup(self.db.close)
        self.card = mock.patch.object(c, 'CARD_SHA', c.sha(CARD.encode()))
        self.card.start(); self.addCleanup(self.card.stop)
        self.call = {'tool': 'maestro_request_review', 'callID': c.CALL_ID,
                     'assistantMessageID': c.ASSISTANT_MESSAGE, 'input': REVIEW}
        raw = insert(self.db, 7572, 'session.next.tool.called.1', self.call, eid=c.CALL_EVENT)
        self.pin = mock.patch.object(c, 'CALL_DATA_SHA', c.sha(raw.encode()))
        self.pin.start(); self.addCleanup(self.pin.stop)
        insert(self.db, 7563, 'session.next.step.ended.1', {'finish': 'stop'})
        insert(self.db, 7574, 'session.next.tool.progress.1', {'callID': c.CALL_ID})

    def check(self, exact=True):
        return c.verify_original_call(self.db, REVIEW, require_source_head=exact)

    def test_open_call_is_valid_recovery_boundary_without_terminal_step(self):
        result = self.check()
        self.assertEqual(result['parentHead'], 7574)
        self.assertEqual(result['originalCallOutcomes'], [])
        self.assertEqual(result['reviewReceipts'], [])

    def test_same_provider_call_id_from_other_assistant_is_not_old_outcome(self):
        insert(self.db, 7573, 'session.next.tool.failed.1',
               {'callID': c.CALL_ID, 'assistantMessageID': 'different-turn'})
        self.assertEqual(self.check()['originalCallOutcomes'], [])

    def test_actual_old_call_outcome_refuses_another_recovery_input(self):
        insert(self.db, 7573, 'session.next.tool.failed.1',
               {'callID': c.CALL_ID, 'assistantMessageID': c.ASSISTANT_MESSAGE})
        with self.assertRaises(ValueError):
            self.check()

    def test_lowercase_native_task_blocks_recovery(self):
        insert(self.db, 7573, 'session.next.tool.called.1', {'tool': 'task', 'callID': 'synthetic-task'})
        with self.assertRaises(ValueError):
            self.check()

    def test_pending_input_blocks_recovery(self):
        self.db.execute('INSERT INTO session_input VALUES (?,?,NULL)', ('synthetic', c.SID))
        with self.assertRaises(ValueError):
            self.check()

    def test_existing_review_receipt_blocks_recovery(self):
        insert(self.db, 7573, 'maestro.review.received.1', {'validationRecordID': c.VALIDATION, 'verdict': 'FIX_FIRST'})
        with self.assertRaises(ValueError):
            self.check()

    def test_advanced_parent_is_refused_for_admission(self):
        insert(self.db, 7575, 'session.next.tool.failed.1',
               {'callID': c.CALL_ID, 'assistantMessageID': c.ASSISTANT_MESSAGE, 'error': 'Tool execution interrupted'})
        with self.assertRaises(ValueError):
            self.check()

    def test_observer_accepts_actual_interrupted_tool_outcome_after_source_prefix(self):
        insert(self.db, 7575, 'session.next.tool.failed.1',
               {'callID': c.CALL_ID, 'assistantMessageID': c.ASSISTANT_MESSAGE, 'error': 'Tool execution interrupted'})
        result = self.check(False)
        self.assertEqual(result['parentHead'], 7575)
        self.assertEqual(len(result['originalCallOutcomes']), 1)

    def test_changed_original_call_bytes_refused(self):
        self.db.execute('UPDATE event SET data=? WHERE id=?', (data(dict(self.call, assistantMessageID='other')), c.CALL_EVENT))
        with self.assertRaises(ValueError):
            self.check()

class PrefixTests(unittest.TestCase):
    def setUp(self):
        self.db = database(); self.addCleanup(self.db.close)
        self.rules = [{'action': 'read', 'resource': '/synthetic/*', 'effect': 'allow'}]
        self.db.execute('INSERT INTO session VALUES (?,?)', (c.SID, data(self.rules)))
        self.historical = {
            'ses_maestro_dispatch_14d96c8159328216204d35704bd7a4622ddecefe3bb16c0cbb80eff8fedc0e78': 20,
            'ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f': 38,
            'ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744': 125}
        for sid, head in {c.SID: 1, **self.historical}.items():
            for seq in range(head + 1):
                if sid == c.SID and seq == 1:
                    insert(self.db, seq, 'session.next.permission.changed.1', {'permission': self.rules}, sid=sid)
                else:
                    insert(self.db, seq, 'synthetic.fixture.event.1', {'synthetic': True}, sid=sid)
        sessions = []
        for sid, head in {c.SID: 1, **self.historical}.items():
            rows = self.db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq', (sid,)).fetchall()
            h = hashlib.sha256()
            for row in rows:
                h.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
            sessions.append({'id': sid, 'head': head, 'eventCount': len(rows), 'headEventID': rows[-1][0],
                             'sealHash': rows[-1][4], 'rawEventsSHA256': h.hexdigest()})
        pin = self.db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq=1', (c.SID,)).fetchone()
        self.binding = {'boundary': {'sessions': sessions}, 'currentPolicy': {'rules': self.rules,
            'event': {'id': pin[0], 'seq': pin[1], 'type': pin[2], 'rawDataSHA256': c.sha(pin[3].encode())}}}

    def test_new_parent_events_preserve_original_prefix(self):
        insert(self.db, 2, 'session.next.tool.progress.1', {'new': True})
        self.assertEqual(len(c.verify_preserved_prefixes(self.db, self.binding)), 4)

    def test_new_child_does_not_require_total_session_count_to_stay_thirteen(self):
        self.db.execute('INSERT INTO session VALUES (?,?)', ('new-native-child', '[]'))
        insert(self.db, 0, 'session.created.1', {'new': True}, sid='new-native-child')
        c.verify_preserved_prefixes(self.db, self.binding)

    def test_changed_historical_prefix_refused(self):
        self.db.execute('UPDATE event SET data=? WHERE aggregate_id=? AND seq=0', ('{"changed":true}', c.SID))
        with self.assertRaises(ValueError):
            c.verify_preserved_prefixes(self.db, self.binding)

    def test_historical_dispatch_child_must_not_advance(self):
        sid, head = next(iter(self.historical.items()))
        insert(self.db, head + 1, 'session.next.step.started.1', {}, sid=sid)
        with self.assertRaises(ValueError):
            c.verify_preserved_prefixes(self.db, self.binding)

    def test_changed_policy_projection_refused(self):
        self.db.execute('UPDATE session SET permission=? WHERE id=?', ('[]', c.SID))
        with self.assertRaises(ValueError):
            c.verify_preserved_prefixes(self.db, self.binding)

class SourceTests(unittest.TestCase):
    def test_manifest_rejects_changed_source(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); source = root / 'sample.py'; source.write_bytes(b'x=1\n')
            manifest = root / 'manifest.json'
            raw = c.encoded({'files': [{'file': 'sample.py', 'bytes': 4, 'sha256': c.sha(b'x=1\n')}]})
            manifest.write_bytes(raw); source.write_bytes(b'x=2\n')
            with self.assertRaises(ValueError):
                client.manifest_sources(manifest, c.sha(raw))

    def test_manifest_rejects_parent_path(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'manifest.json'
            raw = c.encoded({'files': [{'file': '../escape.py', 'bytes': 1, 'sha256': 'a' * 64}]})
            path.write_bytes(raw)
            with self.assertRaises(ValueError):
                client.manifest_sources(path, c.sha(raw))

    def test_qualified_loader_uses_verified_buffers_without_reopening_source(self):
        names = ('runtime_delta_v10', 'qualified_adapt_delta', 'v11_plan_support', 'historical_evidence_v9',
                 'c6_readable_v11', 'native_v11_common')
        sources = {name + '.py': b'VERIFIED_BUFFER = True\n' for name in names}
        try:
            with mock.patch.object(client, 'read', side_effect=AssertionError('must not reopen')):
                result = client.qualified_modules(Path('/synthetic/nonexistent'), sources)
            self.assertTrue(all(module.VERIFIED_BUFFER for module in result.values()))
        finally:
            for name in names:
                sys.modules.pop(name, None)

class RemoteSafetyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'operator').mkdir()
        (self.root / 'operator/actions-job-id').write_text(str(HOST['jobID']))
        (self.root / 'runtime-ready').write_text('ready')
        (self.root / 'server-password').write_text('synthetic-test-password')
        self.stack = ExitStack(); self.addCleanup(self.stack.close)
        self.stack.enter_context(mock.patch.object(c, 'CARD_SHA', c.sha(CARD.encode())))
        self.stack.enter_context(mock.patch.object(r, 'ROOT', self.root))
        self.operation = self.root / 'operator/native-recovery-r13'
        self.stack.enter_context(mock.patch.object(r, 'OPERATION', self.operation))
        self.stack.enter_context(mock.patch.dict(os.environ, GITHUB_RUN_ID=str(HOST['runID']), GITHUB_RUN_ATTEMPT='1'))
        self.raw = c.encoded(REVIEW)
        self.stack.enter_context(mock.patch.object(r, 'original_files', return_value=({'review-input.json': self.raw}, STATE, REVIEW)))
        self.stack.enter_context(mock.patch.object(r, 'opened_database', side_effect=lambda: mock.Mock()))
        self.stack.enter_context(mock.patch.object(c, 'verify_preserved_prefixes', return_value=[]))
        self.stack.enter_context(mock.patch.object(c, 'verify_original_call', return_value={'parentHead': 7574}))
        self.stack.enter_context(mock.patch.object(r, 'custody', return_value={'synthetic': True}))
        self.cold = mock.Mock()
        self.cold.completed_evidence.return_value = {'gateSHA256': 'd' * 64}
        self.cold.transport_readback.return_value = {'synthetic': True}
        self.context = {'mapping': {'executionHost': HOST}, 'binding': {'sourceDatabaseInventorySHA256': c.INVENTORY_SHA},
                        'restoration': {}, 'proof': {}, 'helper': object(), 'hashes': {}}
        request = c.encoded(c.recovery_request(self.raw))
        self.payload = {'phase': 'admit', 'executionHost': HOST, 'credentialManifestSHA256': 'e' * 64,
                        'nativeManifestSHA256': 'f' * 64, 'requestB64': base64.b64encode(request).decode(),
                        'requestSHA256': c.sha(request)}
        self.globals = {'active_sessions': lambda: {}, 'json': json}

    def execute(self):
        return r.execute(self.payload, self.context, self.cold, {}, self.globals,
                         "print(json.dumps({'events': [], 'children': [], 'active': {}}))")

    def test_uncertain_post_is_recorded_and_never_retried(self):
        with mock.patch.object(r.urllib.request, 'urlopen', side_effect=TimeoutError('synthetic timeout')) as post:
            result = self.execute()
            self.assertEqual(result['state'], 'response-uncertain')
            self.assertEqual(post.call_count, 1)
            with self.assertRaises(ValueError):
                self.execute()
            self.assertEqual(post.call_count, 1)
        marker = json.loads((self.operation / 'review-recovery-attempt.json').read_text())
        self.assertEqual(marker['nativeInputCreated'], 'unknown')

    def test_inspection_never_posts_or_creates_admission_marker(self):
        self.payload['phase'] = 'inspect'
        with mock.patch.object(r.urllib.request, 'urlopen') as post:
            result = self.execute()
        self.assertEqual(result['state'], 'inspected-not-admitted')
        self.assertFalse(result['nativeInputCreated'])
        self.assertFalse((self.operation / 'review-recovery-attempt.json').exists())
        post.assert_not_called()
        self.cold.guard_cold_completed.assert_called_once()

    def test_observer_does_not_require_full_post_credential_database_to_stay_frozen(self):
        self.payload['phase'] = 'observe'
        with mock.patch.object(r.urllib.request, 'urlopen') as post:
            result = self.execute()
        self.assertIn('r13Recovery', result)
        self.assertFalse(result['r13Recovery']['nativeTerminalityClaimed'])
        self.cold.guard_cold_completed.assert_not_called()
        self.cold.transport_readback.assert_called_once()
        post.assert_not_called()

if __name__ == '__main__':
    unittest.main()
