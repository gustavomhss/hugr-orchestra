"""Pure/fake regressions, to run only in an actual GitHub Actions Linux job.

There is no native runtime, SSH, real credential or real case checkout here.
Synthetic owner/event/file data never establishes live authorization.
"""
import base64
import contextlib
import copy
import importlib.util
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import Mock, patch

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('permissions_v11', HERE / 'permissions_v11.py')
V = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(V)
Q = V.load_qualified(HERE / 'qualified/continuation_r11.py')


def request_bytes():
    # Generated solely from the public patterns; REQUEST_SHA is an external byte oracle.
    # The actual owner/API request file is a private preparation input, not a CI fixture.
    return Q.encode({'permission': V.rules(Q, True)})


def synthetic_approval():
    return {'schema': 'sol-v11-owner-scope-authorization', 'userText': 'synthetic test owner reply',
            'permissionRequest': {'sha256': V.REQUEST_SHA}, 'intent': {'sha256': V.INTENT_SHA},
            'proposedArmToken': V.TOKEN, 'permissionRulesBefore': 10, 'permissionRulesAfter': 13,
            'productWritePaths': list(Q.WRITE_PATHS), 'nativeDecisionCreatedByThisRecord': False,
            'nativeGrantCreatedByThisRecord': False, 'nativeInputSubmitted': False}


def boundary():
    approval = synthetic_approval()
    events = [{'sessionID': sid, 'id': 'synthetic-' + sid + '-' + str(seq), 'seq': seq,
               'type': 'synthetic-test-event', 'rawDataSHA256': 'a' * 64}
              for sid, numbers in ((V.SID, range(7448, 7494)), (V.CHILD, range(21))) for seq in numbers]
    files = [{'path': str(V.ARM / n), 'bytes': 1, 'sha256': 'b' * 64, 'mode': 0o600} for n in V.ARM_NAMES]
    files.append({'path': str(Q.COMPLETION / (V.OLD_TOKEN + '.json')), 'bytes': 1,
                  'sha256': 'c' * 64, 'mode': 0o600})
    fixed = {
        'state': (14, '2417e6348bca33e28447db3df47f7691c425ea9a6746d79a9991657238e5361f'),
        'position': (17, 'f48a49df4a778229d0780c2d2c0b4c3b01791b00b6d8df114a28a70f538116dd'),
        'ledger.jsonl': (18795, 'b3770ae8f366530c832498a2171588aa0f86676c9fd8d30601c1d3d591d85397'),
    }
    for item in files:
        if Path(item['path']).name in fixed:
            item['bytes'], item['sha256'] = fixed[Path(item['path']).name]
    return {'schema': 'sol-v11-permission-preparation', 'host': dict(V.HOST),
            'qualifiedSourceSHA256': V.QUALIFIED_SHA, 'oldBundleSHA256': V.OLD_BUNDLE_SHA,
            'operatorSourceSHA256': 'd' * 64, 'progressSHA256': V.PROGRESS_SHA,
            'fileManifestSHA256': V.FILE_MANIFEST_SHA, 'ownerApprovalSHA256': V.OWNER_APPROVAL_SHA,
            'ownerApproval': approval, 'permissionRequestBase64': base64.b64encode(request_bytes()).decode(),
            'permissionRequestSHA256': V.REQUEST_SHA, 'eventPins': events, 'v10Files': files,
            'nativeInputSubmitted': False, 'qualificationReceipt': False}


class Cursor:
    def __init__(self, rows): self.rows = rows
    def __iter__(self): return iter(self.rows)
    def fetchone(self): return self.rows[0] if self.rows else None


class PermissionDB:
    def __init__(self, rows=None):
        self.rows = rows if rows is not None else [('synthetic-permission-event', 7494,
            'session.next.permission.changed.1', Q.canonical({'permission': V.rules(Q, True)}).decode())]

    def execute(self, sql, parameters):
        if sql.startswith('SELECT id,seq,type,data FROM event') and parameters == (V.SID, 7493):
            return Cursor(self.rows)
        raise AssertionError('Unexpected synthetic SQL query')


@contextlib.contextmanager
def fake_database(db=None):
    yield db if db is not None else PermissionDB()


class ConstructionTests(unittest.TestCase):
    def setUp(self):
        approval_sha = Q.sha(Q.canonical(synthetic_approval()) + b'\n')
        self.p = patch.object(V, 'OWNER_APPROVAL_SHA', approval_sha)
        self.p.start(); self.addCleanup(self.p.stop)

    def test_exact_ten_to_thirteen_request_keeps_order_and_scope(self):
        before, after = V.rules(Q, False), V.rules(Q, True)
        self.assertEqual(len(before), 10); self.assertEqual(len(after), 13)
        self.assertEqual(after[:10], before)
        self.assertEqual(Q.sha(request_bytes()), V.REQUEST_SHA)
        self.assertEqual(Q.parse(request_bytes()), {'permission': after})
        self.assertEqual([x['pattern'] for x in after[10:]], [str(Q.COMPLETION / n) for n in
            (V.TOKEN + '.json', V.TOKEN + '.json.lock', '.' + V.TOKEN + '-*.tmp')])
        V.validate_preparation(Q, boundary())

    def test_reordered_or_broadened_request_fails_before_any_native_call(self):
        for transform in (lambda x: list(reversed(x)), lambda x: x + [{'permission': '*', 'pattern': '*', 'action': 'allow'}]):
            b = boundary(); raw = Q.encode({'permission': transform(V.rules(Q, True))})
            b['permissionRequestBase64'] = base64.b64encode(raw).decode()
            with self.assertRaises(Q.Hold): V.validate_preparation(Q, b)

    def test_missing_duplicate_or_unrelated_native_event_pin_fails(self):
        for change in ('missing', 'duplicate', 'unrelated'):
            b = boundary()
            if change == 'missing': b['eventPins'].pop()
            elif change == 'duplicate': b['eventPins'][-1] = copy.deepcopy(b['eventPins'][0])
            else: b['eventPins'][-1]['sessionID'] = 'unrelated'
            with self.subTest(change=change), self.assertRaises(Q.Hold): V.validate_preparation(Q, b)

    def test_missing_file_added_secret_path_or_changed_parked_state_fails(self):
        for change in ('missing', 'secret', 'state'):
            b = boundary()
            if change == 'missing': b['v10Files'].pop()
            elif change == 'secret': b['v10Files'][0]['path'] = str(V.ROOT / 'server-password')
            else:
                next(f for f in b['v10Files'] if Path(f['path']).name == 'state')['sha256'] = '0' * 64
            with self.subTest(change=change), self.assertRaises(Q.Hold): V.validate_preparation(Q, b)

    def test_mutated_owner_record_cannot_keep_the_old_hash(self):
        b = boundary(); b['ownerApproval']['userText'] = 'different synthetic instruction'
        with self.assertRaises(Q.Hold): V.validate_preparation(Q, b)
        b = boundary(); b['ownerApproval']['nativeGrantCreatedByThisRecord'] = True
        with self.assertRaises(Q.Hold): V.validate_preparation(Q, b)

    def test_host_repin_or_unbound_extra_fields_fail(self):
        for field in ('host', 'extra'):
            b = boundary()
            if field == 'host': b['host']['attempt'] = 99
            else: b['newAuthority'] = 'synthetic'
            with self.subTest(field=field), self.assertRaises(Q.Hold): V.validate_preparation(Q, b)

    def test_qualified_source_refuses_changed_bytes(self):
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp).resolve() / 'changed.py'; p.write_bytes(b'raise AssertionError("must not import")\n')
            with self.assertRaises(RuntimeError): V.load_qualified(p)


class PhaseTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.op = Path(temp.name).resolve()
        self.p = patch.object(V, 'OP', self.op); self.p.start(); self.addCleanup(self.p.stop)
        self.q = types.SimpleNamespace(**{name: getattr(Q, name) for name in dir(Q) if not name.startswith('__')})
        self.q.custody = Mock(return_value={'synthetic': True})
        self.q.database = fake_database
        response = Q.encode({'data': V.rules(Q, True)})
        self.q.api = Mock(return_value=(200, response, Q.parse(response)))
        self.b = boundary()
        self.pre = patch.object(V, 'preflight', side_effect=lambda q, bundle, boundary, head, include, plan: {'head': head})
        self.mock_pre = self.pre.start(); self.addCleanup(self.pre.stop)

    def test_success_uses_one_post_and_reports_actual_single_event(self):
        result = V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.assertEqual(result['state'], 'permissions-confirmed')
        self.assertEqual(result['permissionEvent']['seq'], 7494)
        self.q.api.assert_called_once_with('/api/session/' + V.SID + '/permission-rules', request_bytes())
        self.assertEqual([c.args[3] for c in self.mock_pre.call_args_list], [7493, 7493, 7494])
        with self.assertRaises(Q.Hold): V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.assertEqual(self.q.api.call_count, 1)

    def test_first_read_failure_creates_no_attempt_and_no_post(self):
        self.mock_pre.side_effect = Q.Hold('synthetic changed head')
        with self.assertRaises(Q.Hold): V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.q.api.assert_not_called()
        self.assertFalse((self.op / 'permissions-attempt.json').exists())

    def test_change_after_marker_prevents_post_but_preserves_attempt(self):
        self.mock_pre.side_effect = [{'head': 7493}, Q.Hold('synthetic race')]
        result = V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.assertFalse(result['postAttempted']); self.assertEqual(result['state'], 'response-uncertain')
        self.assertTrue((self.op / 'permissions-attempt.json').is_file())
        self.q.api.assert_not_called()

    def test_timeout_is_uncertain_and_never_reposted(self):
        self.q.api.side_effect = TimeoutError('synthetic network timeout')
        result = V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.assertTrue(result['postAttempted']); self.assertEqual(result['state'], 'response-uncertain')
        with self.assertRaises(Q.Hold): V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.assertEqual(self.q.api.call_count, 1)

    def test_timeout_can_be_reconciled_read_only_from_exact_event(self):
        self.q.api.side_effect = TimeoutError('synthetic network timeout')
        V.apply_once(self.q, {}, self.b, 'e' * 64)
        original = (self.op / 'permissions-result.json').read_bytes()
        result = V.reconcile(self.q, {}, self.b, 'e' * 64)
        self.assertEqual(result['state'], 'exact-update-observed'); self.assertFalse(result['postAttempted'])
        self.assertEqual(self.q.api.call_count, 1)
        self.assertEqual(result['requestSHA256'], V.REQUEST_SHA)
        self.assertEqual(result['operatorSourceSHA256'], self.b['operatorSourceSHA256'])
        self.assertEqual(result['executionHost'], V.HOST); self.assertEqual(result['sessionID'], V.SID)
        self.assertEqual(result['ownerApprovalSHA256'], self.b['ownerApprovalSHA256'])
        self.assertEqual(result['originalResult']['sha256'], Q.sha(original))
        self.assertEqual((self.op / 'permissions-result.json').read_bytes(), original)

    def test_unexpected_response_never_becomes_confirmed(self):
        self.q.api.return_value = (200, b'{"data":[]}', {'data': []})
        result = V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.assertEqual(result['state'], 'response-uncertain'); self.assertEqual(self.q.api.call_count, 1)

    def test_extra_native_event_or_wrong_rule_order_prevents_reconciliation(self):
        good = PermissionDB().rows
        wrong = [('synthetic-event', 7494, 'session.next.permission.changed.1',
                  Q.canonical({'permission': list(reversed(V.rules(Q, True)))}).decode())]
        for rows in (good + [('other', 7495, 'synthetic', '{}')], wrong, []):
            with self.subTest(rows=len(rows)), self.assertRaises(Q.Hold): V.matching_permission_event(Q, PermissionDB(rows))

    def test_dangling_attempt_symlink_blocks_new_post(self):
        (self.op / 'permissions-attempt.json').symlink_to(self.op / 'missing')
        with self.assertRaises(Q.Hold): V.apply_once(self.q, {}, self.b, 'e' * 64)
        self.q.api.assert_not_called()


class CollisionTests(unittest.TestCase):
    def test_any_new_arm_file_or_dangling_symlink_blocks(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve(); completion = root / 'completion'; completion.mkdir()
            q = types.SimpleNamespace(COMPLETION=completion, need=Q.need)
            with patch.object(V, 'ROOT', root):
                V.new_arm_absent(q)
                for name in (V.TOKEN + '.json', V.TOKEN + '.json.lock', '.' + V.TOKEN + '-synthetic.tmp'):
                    target = completion / name; target.symlink_to(root / 'missing')
                    with self.subTest(name=name), self.assertRaises(Q.Hold): V.new_arm_absent(q)
                    target.unlink()


class GuardDB:
    def __init__(self, head=7493, permission=None, plan=None, pending=0):
        self.head, self.permission = head, permission if permission is not None else V.rules(Q, False)
        self.plan, self.pending = plan or Q.PLAN, pending

    def execute(self, sql, parameters=()):
        if sql.startswith('SELECT COUNT(*),MIN(seq),MAX(seq) FROM event'):
            return Cursor([(self.head + 1, 0, self.head)])
        if sql.startswith('SELECT seq FROM event_sequence'): return Cursor([(self.head,)])
        if sql.startswith('SELECT COUNT(*) FROM session_input'): return Cursor([(self.pending,)])
        if sql.startswith('SELECT COUNT(*) FROM scheduled_task'): return Cursor([(0,)])
        if sql.startswith('SELECT id FROM event'): return Cursor([(self.plan,)])
        if sql.startswith('SELECT permission FROM session'): return Cursor([(Q.canonical(self.permission).decode(),)])
        if sql.startswith('SELECT id,seq,data FROM event'):
            data = Q.canonical({'permission': self.permission}).decode()
            return Cursor([('synthetic-current-permission', 7494, data)])
        raise AssertionError('Unexpected synthetic guard query')


class GuardTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup)
        self.case = Path(temp.name).resolve()
        self.q = types.SimpleNamespace(**{n: getattr(Q, n) for n in dir(Q) if not n.startswith('__')})
        self.q.CASE = self.case; self.q.check_host = Mock(); self.q.custody = Mock(return_value={'synthetic': True})
        self.q.unused = Mock(side_effect=AssertionError('V10 child exists; old unused guard is forbidden'))
        self.q.check_immutable = Mock(side_effect=AssertionError('Old bootstrap-index guard is forbidden'))
        self.q.preflight = Mock(side_effect=AssertionError('Old preflight is forbidden'))
        self.index = b'i' * 2149336; self.q.regular = Mock(return_value=(self.index, 0o600))
        self.refs = b'synthetic refs\n'; self.q.CASE_REFS_SHA = Q.sha(self.refs)
        index_patch = patch.object(V, 'INDEX_SHA', Q.sha(self.index)); index_patch.start(); self.addCleanup(index_patch.stop)
        for name in ('preserved_files', 'new_arm_absent', 'preserved_records'):
            p = patch.object(V, name); p.start(); self.addCleanup(p.stop)
        def git(directory, *args):
            self.assertEqual(directory, self.case)
            if args == ('rev-parse', 'HEAD'): return (Q.CASE_HEAD + '\n').encode()
            if args == ('rev-parse', 'HEAD^{tree}'): return (Q.CASE_TREE + '\n').encode()
            if args == ('rev-parse', '--abbrev-ref', 'HEAD'): return b'HEAD\n'
            if args == ('show-ref', '--head'): return self.refs
            if args in (('-c', 'diff.autoRefreshIndex=false', 'diff', '--binary', 'HEAD', '--'),
                        ('ls-files', '--others', '--exclude-standard')): return b''
            raise AssertionError('Unexpected or index-refreshing Git operation')
        self.q.git = Mock(side_effect=git)
        self.wanted = V.rules(Q, True)
        def get(path):
            if path == '/api/session/active': return {}
            if path.endswith('/permission-rules'): return self.wanted
            if path == '/api/session/' + V.SID:
                return {'id': V.SID, 'projectID': V.PROJECT, 'agent': 'maestro', 'parentID': None}
            raise AssertionError('Unexpected native GET')
        self.q.get_data = Mock(side_effect=get)
        self.plan = 'evt_maestro_plan_revision_synthetic_new'
        self.db = GuardDB(7530, self.wanted, self.plan)
        self.q.database = lambda: fake_database(self.db)
        self.bundle = {'inventory': {'files': [None] * 251}}

    def call_guard(self):
        return V.preflight(self.q, self.bundle, boundary(), 7530, True, self.plan)

    def test_shared_guard_accepts_explicit_current_plan_and_native_index(self):
        result = self.call_guard()
        self.assertEqual(result['head'], 7530); self.assertEqual(result['currentPlan'], self.plan)
        self.assertEqual(result['caseIndex']['sha256'], Q.sha(self.index))
        self.q.git.assert_any_call(self.case, '-c', 'diff.autoRefreshIndex=false', 'diff', '--binary', 'HEAD', '--')

    def test_current_head_plan_or_pending_drift_holds(self):
        for field, value in (('head', 7531), ('plan', Q.PLAN), ('pending', 1)):
            old = getattr(self.db, field); setattr(self.db, field, value)
            with self.subTest(field=field), self.assertRaises(Q.Hold): self.call_guard()
            setattr(self.db, field, old)

    def test_index_change_or_old_index_cannot_be_accepted(self):
        for sequence in ([(b'wrong index', 0o600)], [(self.index, 0o600), (b'changed after Git', 0o600)]):
            self.q.regular.side_effect = list(sequence)
            with self.subTest(sequence=len(sequence)), self.assertRaises(Q.Hold): self.call_guard()

    def test_rule_order_drift_at_end_of_guard_holds(self):
        original = self.q.get_data.side_effect; calls = 0
        def get(path):
            nonlocal calls
            if path.endswith('/permission-rules'):
                calls += 1
                if calls == 2: return list(reversed(self.wanted))
            return original(path)
        self.q.get_data.side_effect = get
        with self.assertRaises(Q.Hold): self.call_guard()


class ExistingChildTests(unittest.TestCase):
    def test_preserved_records_accepts_existing_child20_and_rejects_advance(self):
        b = boundary(); raw = '{"synthetic":true}'
        for pin in b['eventPins']: pin['rawDataSHA256'] = Q.sha(raw.encode())
        pins = {pin['id']: pin for pin in b['eventPins']}
        q = types.SimpleNamespace(**{n: getattr(Q, n) for n in dir(Q) if not n.startswith('__')})
        q.PREFIXES = (); q.RECORDS = ()  # Old fixed-prefix behavior belongs to the separately qualified source.
        class DB:
            child_head = 20
            def execute(self, sql, parameters=()):
                if sql.startswith('SELECT aggregate_id,seq,type,data FROM event'):
                    p = pins[parameters[0]]
                    return Cursor([(p['sessionID'], p['seq'], p['type'], raw)])
                if sql.startswith('SELECT COUNT(*),MIN(seq),MAX(seq) FROM event'):
                    return Cursor([(self.child_head + 1, 0, self.child_head)])
                if sql.startswith('SELECT seq FROM event_sequence'): return Cursor([(self.child_head,)])
                if sql.startswith('SELECT COUNT(*) FROM event'): return Cursor([(1,)])
                if sql.startswith('SELECT project_id,workspace_id,parent_id,directory,agent FROM session'):
                    return Cursor([(V.PROJECT, None, None, str(q.CASE), 'maestro')])
                raise AssertionError('Unexpected synthetic preserved-record query')
        db = DB()
        V.preserved_records(q, db, b)
        db.child_head = 21
        with self.assertRaises(Q.Hold): V.preserved_records(q, db, b)


class ActiveReviewTests(unittest.TestCase):
    def setUp(self):
        self.card = 'synthetic V11 card for read-only binding test'
        self.plan = 'evt_maestro_plan_revision_synthetic_v11'
        self.value = {'validationRecordID': 'evt_maestro_validation_synthetic_v11',
                      'workCardID': 'sol-native-scope-recovery-v11', 'workCardHash': Q.sha(self.card.encode()),
                      'sourceWorkCardHash': V.SOURCE_CARD_SHA, 'runtimeRevision': Q.RUNTIME}
        self.raw = Q.encode(self.value)
        self.binding = {'historicalBackupPath': str(V.OLD_REVIEW_BACKUP),
                        'current': {'path': str(V.ACTIVE_REVIEW), 'bytes': len(self.raw), 'sha256': Q.sha(self.raw), 'mode': 0o400},
                        'expectedValue': self.value, 'validationID': self.value['validationRecordID'],
                        'contextRecordID': 'evt_maestro_context_synthetic_v11', 'contextHash': 'a' * 64}

    def test_only_known_pointer_moves_to_exact_preserved_backup(self):
        q = types.SimpleNamespace(**{n: getattr(Q, n) for n in dir(Q) if not n.startswith('__')})
        q.verify_file = Mock(side_effect=lambda item: self.raw if item['path'] == str(V.ACTIVE_REVIEW) else b'')
        old = {'path': str(V.ACTIVE_REVIEW), 'bytes': 410, 'sha256': V.OLD_REVIEW_SHA, 'mode': 0o400}
        other = {'path': str(V.ROOT / 'operator/unrelated-historical.json'), 'bytes': 1, 'sha256': 'b' * 64, 'mode': 0o400}
        V.verify_inventory_files(q, [old, other], self.binding)
        self.assertEqual([c.args[0]['path'] for c in q.verify_file.call_args_list],
                         [str(V.OLD_REVIEW_BACKUP), other['path'], str(V.ACTIVE_REVIEW)])
        self.assertEqual(old['path'], str(V.ACTIVE_REVIEW))
        for change in ('backup', 'current', 'missing-original'):
            binding = copy.deepcopy(self.binding)
            files = [old, other]
            if change == 'backup': binding['historicalBackupPath'] = other['path']
            elif change == 'current': binding['current']['path'] = other['path']
            else: files = [other]
            with self.subTest(change=change), self.assertRaises(Q.Hold): V.verify_inventory_files(q, files, binding)

    def test_pointer_requires_current_actual_VALID_card_plan_and_context(self):
        data = {'sessionID': V.SID, 'outcome': 'VALID', 'planRevisionID': self.plan,
                'contextRecordID': self.binding['contextRecordID'], 'contextHash': self.binding['contextHash'],
                'workCardID': self.value['workCardID'], 'workCardHash': self.value['workCardHash'], 'workCard': self.card}
        binding = self.binding
        class DB:
            stale = False
            def execute(self, sql, parameters):
                if sql.startswith('SELECT aggregate_id,type,data FROM event'):
                    return Cursor([(V.SID, 'maestro.validation.recorded.3', Q.canonical(data).decode())])
                if sql.startswith('SELECT id FROM event'):
                    value = binding['validationID'] if parameters[1].startswith('maestro.validation') else binding['contextRecordID']
                    return Cursor([('synthetic-superseding-record' if self.stale else value,)])
                raise AssertionError('Unexpected synthetic active-review SQL')
        db = DB(); V.verify_active_review_record(Q, db, binding, self.plan)
        for key, wrong in (('outcome', 'INVALID'), ('planRevisionID', Q.PLAN), ('contextHash', '0' * 64), ('workCard', 'changed')):
            old = data[key]; data[key] = wrong
            with self.subTest(key=key), self.assertRaises(Q.Hold): V.verify_active_review_record(Q, db, binding, self.plan)
            data[key] = old
        db.stale = True
        with self.assertRaises(Q.Hold): V.verify_active_review_record(Q, db, binding, self.plan)


if __name__ == '__main__':
    unittest.main()
