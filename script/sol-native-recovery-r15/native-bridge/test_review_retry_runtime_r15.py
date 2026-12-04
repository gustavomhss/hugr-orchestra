"""Focused runtime coverage for the bounded R15 review retry boundary."""
import contextlib
import copy
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest import mock

import bridge_common_r15 as b
import bridge_guard_r15 as g
import bridge_retry_runtime_r15 as runtime
from synthetic_bridge_r15 import BridgeFixture, bootstrap_for_tests


class RetryRuntimeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base_env = bootstrap_for_tests()
        cls.fixture = BridgeFixture(cls.base_env)
        cls.env = cls.base_env

    @classmethod
    def tearDownClass(cls):
        cls.fixture.close()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / 'operator').mkdir(mode=0o700)
        self.original_dir = self.root / 'round' / 'review-c2-additive'
        self.original_dir.mkdir(parents=True)
        self.original_attempt = self.raw({
            'state': 'attempted', 'preparationSHA256': 'a' * 64,
            'requestSHA256': 'b' * 64, 'inputSHA256': 'c' * 64,
            'executionHost': {'runID': 991}, 'sourceManifestSHA256': 'd' * 64})
        self.original_response = self.raw({
            'state': 'admitted', 'httpStatus': 200, 'nativeInputSubmitted': True,
            'preparationSHA256': 'a' * 64, 'requestSHA256': 'b' * 64,
            'inputSHA256': 'c' * 64, 'executionHost': {'runID': 991},
            'sourceManifestSHA256': 'd' * 64})
        (self.original_dir / 'attempt.json').write_bytes(self.original_attempt)
        (self.original_dir / 'response.json').write_bytes(self.original_response)
        self.prepared_raw = self.raw({'retry': 'prepared'})
        request_raw = self.raw({'input': 'exact retry request'})
        self.campaign_raw = self.fixture.campaign_raw
        self.failed_child = 'ses_lucy_review_1beed28e3034c52115805c623852f04b1f3f33b6715268918d5463ca96b2b111'
        self.review_lead = 'ses_lucy_review_lead'
        self.failure_message = 'HTTP 429 resource-exhausted: model is currently at capacity'
        call = {'type': 'session.next.tool.called.1', 'data': {
            'tool': 'maestro_request_review', 'input': {'review': 'exact input'},
            'callID': 'call-review-1', 'timestamp': 100}}
        failed_call = {'type': 'session.next.tool.failed.1', 'data': {
            'callID': 'call-review-1', 'error': {'message': self.failure_message}, 'timestamp': 110}}
        self.terminal_observation = {'eventPrefix': {'throughSequence': 7798},
            'phaseBindings': {'call': call}, 'events': [call, failed_call]}
        self.prepared = {
            'campaign': b.asset(self.campaign_raw),
            'policyPreparation': {'phase': 'review', 'state': {'workCardID': b.CARD},
                                  'expectedSequence': 7798},
            'previousAttempt': b.asset(self.original_attempt),
            'previousResponse': b.asset(self.original_response),
            'terminalObservation': b.asset(self.raw(self.terminal_observation)),
            'executionHost': {'runID': 991}, 'sourceManifestSHA256': self.fixture.manifest,
            'sourceUpgradeSHA256': b.sha(b'qualified-upgrade-descriptor'),
            'policySourceManifestSHA256': 'e' * 64, 'retryOrdinal': 1,
            'request': b.asset(request_raw), 'input': {'review': 'exact input'},
            'originalMarkerSHA256': b.sha(self.original_attempt), 'expectedSequence': 7798,
            'retryDirectory': str(self.root / 'operator' / 'native-review-retry-r15'
                                   / b.sha(self.original_attempt) / 'attempt-1')}
        self.env = dict(self.base_env)
        self.env.update({'sourceManifestSHA256': self.fixture.manifest,
                         'campaign': self.fixture.campaign})
        self._install_readonly_source_graph()
        self.failure = {'guard': {'baselinePrefix': {'throughSequence': 7756}},
                        'family': [self.failed_child] +
                                  ['ses_lucy_review_synthetic_' + str(index) for index in range(8)],
                        'childHeads': {child: 1 for child in [self.failed_child] +
                                       ['ses_lucy_review_synthetic_' + str(index) for index in range(8)]},
                        'originalResponseSHA256': b.sha(self.original_response),
                        'originalMarkerSHA256': b.sha(self.original_attempt),
                        'childFailures': [], 'terminalPrefix': {'throughSequence': 7798}}
        self.failure.update(reviewLeadSessionID=self.review_lead, reviewCallID='call-review-1')

    def tearDown(self):
        self.temp.cleanup()

    @staticmethod
    def raw(value):
        return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()

    def _write_readonly_tree(self, folder, manifest_raw, files):
        folder.mkdir(parents=True)
        (folder / 'source-manifest.json').write_bytes(manifest_raw)
        (folder / 'source-manifest.json').chmod(0o400)
        for name, raw in files.items():
            target = folder / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
            target.chmod(0o400)

    def _install_readonly_source_graph(self):
        source = self.root / 'source'
        source_files = {'runtime.py': b'qualified retry runtime'}
        source_manifest = self.raw({'schema': 'test-source'})
        self._write_readonly_tree(source, source_manifest, source_files)
        prior = self.root / 'prior'
        prior_files = {'policy.py': b'qualified original policy'}
        prior_manifest = self.raw({'schema': 'test-prior'})
        self._write_readonly_tree(prior, prior_manifest, prior_files)
        self.env.update({'sourceDirectory': source, 'manifestRaw': source_manifest,
                         'files': source_files, 'external': {}, 'directories': {},
                         'priorPolicyDirectory': prior, 'priorPolicyManifestRaw': prior_manifest,
                         'priorPolicyFiles': prior_files, 'retryTransportDirectory': self.root / 'transport',
                         'sourceUpgradeRaw': b'qualified-upgrade-descriptor',
                         'sourceUpgradeSHA256': b.sha(b'qualified-upgrade-descriptor'),
                         'upgradeContract': types.SimpleNamespace(check_upgrade=mock.Mock())})
        self.env['retryTransportDirectory'].mkdir()

    def packet(self, mode, inspection=None):
        packet = {'schema': runtime.PACKET_SCHEMA, 'mode': mode,
                  'campaign': b.asset(self.campaign_raw), 'preparation': b.asset(self.prepared_raw)}
        if mode == 'admit':
            packet['inspection'] = b.asset(self.raw(inspection))
        return packet

    @contextlib.contextmanager
    def execute_context(self, first_failure=None):
        original_round = self.root / 'round'
        with mock.patch.object(b, 'ROOT', str(self.root)), \
             mock.patch.object(g, 'ROUND', original_round), \
             mock.patch.object(runtime.p, 'campaign', return_value=self.fixture.campaign), \
             mock.patch.object(runtime.retry, 'validate_retry_preparation',
                               return_value=self.prepared), \
             mock.patch.object(runtime.retry, 'prior_guard',
                               return_value=self.failure['guard']), \
             mock.patch.object(runtime.p, 'validation_of', return_value=self.fixture.validation), \
             mock.patch.object(runtime, 'first_failure',
                               side_effect=first_failure or
                               (lambda *args: copy.deepcopy(self.failure))) as failure, \
             mock.patch.object(self.env['engine'], 'post', return_value={'httpStatus': 200}) as post:
            yield failure, post

    def test_admission_fsync_marker_precedes_exactly_one_post_and_preserves_original(self):
        before_attempt = (self.original_dir / 'attempt.json').read_bytes()
        before_response = (self.original_dir / 'response.json').read_bytes()
        with self.execute_context() as (failure, post):
            inspection = runtime.execute(self.packet('inspect'), {}, self.env, self.fixture.manifest)
            packet = self.packet('admit', inspection)

            def post_once(request, io):
                retry_dir = Path(self.prepared['retryDirectory'])
                marker = retry_dir / 'attempt.json'
                self.assertTrue(marker.is_file())
                self.assertEqual(json.loads(marker.read_bytes())['state'], 'attempted')
                self.assertEqual((retry_dir / 'inspection.json').read_bytes(),
                                 b.unpack(packet['inspection']))
                self.assertEqual(request, b.unpack(self.prepared['request']))
                return {'httpStatus': 200}

            post.side_effect = post_once
            result = runtime.execute(packet, {}, self.env, self.fixture.manifest)
            self.assertEqual(result['state'], 'admitted')
            self.assertEqual(post.call_count, 1)
            self.assertEqual(failure.call_count, 3)
            self.assertEqual((self.original_dir / 'attempt.json').read_bytes(), before_attempt)
            self.assertEqual((self.original_dir / 'response.json').read_bytes(), before_response)
            saved = json.loads((Path(self.prepared['retryDirectory']) / 'response.json').read_bytes())
            self.assertEqual(saved, result)
            with self.assertRaises(Exception):
                runtime.execute(packet, {}, self.env, self.fixture.manifest)
            self.assertEqual(post.call_count, 1)

    def test_semantic_or_unknown_original_failures_are_rejected(self):
        for message in ('HTTP 429 without resource-exhausted',
                        'resource-exhausted without HTTP 429',
                        'HTTP 503 internal server error',
                        'unclassified provider failure'):
            with self.subTest(message=message):
                self._assert_first_failure_rejects(message)

    def _assert_first_failure_rejects(self, message):
        with self._first_failure_context(message), self.assertRaises(ValueError):
            runtime.first_failure(self.prepared, {}, self.env)

    @contextlib.contextmanager
    def _first_failure_context(self, message=None, event_rows=None):
        children = [(name,) for name in self.failure['family']]
        rows = event_rows or [(children[0][0], 1, 'session.next.step.failed.2',
                               self.raw({'error': {'message': message or self.failure_message},
                                         'timestamp': 105}).decode())]
        observation = copy.deepcopy(self.terminal_observation)
        observation['events'][1]['data']['error']['message'] = message or self.failure_message

        class Cursor:
            def execute(inner, query, args=()):
                inner.query = query
                inner.args = args
                return inner

            def fetchall(inner):
                if 'WITH RECURSIVE family' in inner.query:
                    return children
                if inner.query.startswith('SELECT id,seq,type,data'):
                    return [row for row in rows if row[0] == inner.args[0]]
                return rows

            def fetchone(inner):
                return (self.review_lead,) if inner.query.startswith('SELECT parent_id') else None

        class Database:
            def execute(inner, query, args=()):
                cursor = Cursor().execute(query, args)
                cursor.fetchone = lambda: ((b.SID,) if args == (self.review_lead,) else
                                           (self.review_lead,) if args == (self.failed_child,) else None)
                return cursor

        with mock.patch.object(b, 'ROOT', str(self.root)), \
             mock.patch.object(g, 'ROUND', self.root / 'round'), \
             mock.patch.object(g, 'regular', side_effect=lambda path, mode: Path(path).read_bytes()), \
             mock.patch.object(runtime.retry, 'prior_guard', return_value=self.failure['guard']), \
             mock.patch.object(g, 'database', return_value=contextlib.nullcontext(Database())), \
             mock.patch.object(g, 'check_observation_records'), \
             mock.patch.object(g, 'prefix', return_value={'throughSequence': 7798}), \
             mock.patch.object(g, 'events_after', return_value=[]), \
             mock.patch.object(runtime.p, 'validation_of', return_value=self.fixture.validation), \
             mock.patch.object(runtime.p.additive, 'stage_reviewer_files'):
            previous_observation = self.prepared['terminalObservation']
            self.prepared['terminalObservation'] = b.asset(self.raw(observation))
            try:
                yield
            finally:
                self.prepared['terminalObservation'] = previous_observation

    def test_exact_capacity_family_is_bound_to_nine_original_children(self):
        # The real collector must classify only the qualified 429 and known interruption.
        children = [(name,) for name in self.failure['family']]
        rows = []
        capacity = self.raw({'error': {'message':
            'HTTP 429 resource-exhausted: model is currently at capacity'}}).decode()
        interrupted = self.raw({'error': {'message': 'Provider turn interrupted'}}).decode()
        for index, (child,) in enumerate(children):
            rows.append((child, index + 1, 'session.next.step.failed.2',
                         capacity if index == 0 else interrupted))
        with self._first_failure_context(event_rows=rows):
            observed = runtime.first_failure(self.prepared, {}, self.env)
        self.assertEqual(observed['family'], [child for child, in children])
        self.assertEqual(observed['childHeads'], {child: index + 1
                                                  for index, (child,) in enumerate(children)})
        self.assertEqual(observed['originalMarkerSHA256'], b.sha(self.original_attempt))
        self.assertEqual(observed['originalResponseSHA256'], b.sha(self.original_response))
        self.assertEqual([row['classification'] for row in observed['childFailures']].count('capacity'), 1)

    def test_uncertain_retry_is_observe_only_and_source_mutation_blocks_admission(self):
        with self.execute_context() as (failure, post):
            inspection = runtime.execute(self.packet('inspect'), {}, self.env, self.fixture.manifest)
            packet = self.packet('admit', inspection)
            post.side_effect = TimeoutError('transport status unknown')
            result = runtime.execute(packet, {}, self.env, self.fixture.manifest)
            self.assertEqual(result['state'], 'response-uncertain')
            self.assertEqual(result['nativeInputSubmitted'], 'unknown')
            self.assertEqual(post.call_count, 1)
            with self.assertRaises(Exception):
                runtime.execute(packet, {}, self.env, self.fixture.manifest)
            self.assertEqual(post.call_count, 1)
            before = (Path(self.prepared['retryDirectory']) / 'attempt.json').read_bytes()
            with mock.patch.object(runtime, 'observe', return_value={'observed': True}) as observe:
                observed = runtime.execute(self.packet('observe'), {}, self.env, self.fixture.manifest)
            self.assertEqual(observed, {'observed': True})
            observe.assert_called_once()
            self.assertEqual((Path(self.prepared['retryDirectory']) / 'attempt.json').read_bytes(), before)

    def test_readonly_source_graph_mutation_blocks_admission_before_marker_or_post(self):
        source_member = self.env['sourceDirectory'] / 'runtime.py'
        source_member.chmod(0o600)
        source_member.write_bytes(b'changed after qualification')
        with self.execute_context() as (failure, post):
            inspection = runtime.execute(self.packet('inspect'), {}, self.env, self.fixture.manifest)
            packet = self.packet('admit', inspection)
            with self.assertRaises(ValueError):
                runtime.execute(packet, {}, self.env, self.fixture.manifest)
            self.assertEqual(post.call_count, 0)
            self.assertFalse((Path(self.prepared['retryDirectory']) / 'attempt.json').exists())


if __name__ == '__main__':
    unittest.main()
