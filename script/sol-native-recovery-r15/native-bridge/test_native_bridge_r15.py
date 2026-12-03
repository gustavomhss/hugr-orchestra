"""New R15 interfaces and single-attempt controls; all evidence and infrastructure are synthetic."""
import contextlib
import copy
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import types
import unittest
from unittest import mock

import native_bridge_r15 as source_entry
from synthetic_bridge_r15 import bootstrap_for_tests, BridgeFixture

class NativeBridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.env = bootstrap_for_tests()
        cls.f = BridgeFixture(cls.env)
        cls.b, cls.p, cls.c = cls.f.b, cls.f.p, cls.f.c
        cls.g, cls.r = cls.env['guard'], cls.env['runtime']

    @classmethod
    def tearDownClass(cls):
        cls.f.close()

    def tearDown(self):
        self.env['campaign'] = self.f.campaign

    def rejected(self, action):
        with self.assertRaises(Exception):
            action()

    def test_real_restore_cold_native_composition(self):
        layouts = (('nativeR6', 26, 'native_c2_round_r14.py', 'path'),
                   ('historicalHandoff', 47, 'handoff_r13.py', 'path'),
                   ('handoff', 46, 'handoff_r14.py', 'path'),
                   ('legacyRestorer', 42, 'driver_r13.py', 'file'))
        for name, count, entrypoint, spelling in layouts:
            raw, manifest, files = self.env['external'][name]
            pin_key = 'handoffR14' if name == 'handoff' else name
            pin = self.env['dependencyPins'][pin_key]
            with self.subTest(source=name):
                original = copy.deepcopy(manifest)
                self.assertEqual(source_entry.sha(raw), pin)
                self.assertEqual(source_entry.member_key(manifest, pin), spelling)
                self.assertEqual(manifest['expectedTestCount' if spelling == 'file' else 'testCount'], count)
                self.assertEqual(set(files), {row[spelling] for row in manifest['files']})
                self.assertIn(entrypoint, files)
                self.assertEqual(manifest, original)
        legacy_raw, legacy, files = self.env['external']['legacyRestorer']
        legacy_pin = self.env['dependencyPins']['legacyRestorer']
        for change in ('schema', 'revision', 'count', 'entry-alias', 'test-alias', 'path-alias'):
            value = copy.deepcopy(legacy)
            if change == 'schema': value['schema'] += '-unrecognized'
            elif change == 'revision': value['revision'] = True
            elif change == 'count': value['expectedTestCount'] = 41
            elif change == 'entry-alias': value['entrypoint'] = 'driver_r13.py'
            elif change == 'test-alias': value['testCount'] = 42
            else: value['files'][0]['path'] = value['files'][0].pop('file')
            with self.subTest(legacy_change=change):
                self.rejected(lambda: source_entry.member_key(value, legacy_pin))
        self.rejected(lambda: source_entry.member_key(legacy, '0' * 64))
        current = copy.deepcopy(self.env['manifest'])
        current['expectedTestCount'] = current.pop('testCount')
        self.rejected(lambda: source_entry.member_key(current, self.f.manifest))
        proof = self.env['restore'].validate_bundle(self.f.restoration_bundle)
        self.assertEqual(proof, self.f.restoration_proof)
        cold = self.env['credentials'].validate_bundle(self.f.cold_bundle, proof,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier'])
        self.assertEqual(cold, self.f.cold_proof)
        self.assertEqual(self.p.check_authority(self.f.authority, self.f.manifest, self.env), self.f.authority)
        self.assertTrue(self.f.authority['readyForPresentation'])
        self.assertEqual(self.f.validation['state']['hostRun'], proof['executionHost']['runID'])
        self.assertNotEqual(proof['executionHost'], self.b.SOURCE_HOST)
        self.assertFalse(self.f.authority['historicalR14PlanC6ValidationReusedAsCurrent'])

    def test_plan_preserves_fifteen_constraints_and_exact_scope(self):
        expected = json.loads(self.f.actual_plan_raw)
        actual = copy.deepcopy(self.f.plan['input'])
        amendment = actual['constraints'].pop()
        actual['methodVersion'] = expected['methodVersion']
        self.assertEqual(actual, expected)
        self.assertEqual(amendment['source'], 'maestro')
        for fragment in ('first24 bytes', 'UID,GID,size,mode,OID,flags', 'at least3600',
                         'Fresh source-pinned C6', 'C4 is OPEN/P2'):
            self.assertIn(fragment, amendment['value'])
        self.assertEqual(self.f.plan['expectedSequence'], 7704)
        self.assertFalse(self.f.plan['executionAuthorityCreated'])

    def test_refused_expected_plan_is_not_current_input(self):
        value = copy.deepcopy(self.f.campaign_bundle)
        old = self.b.unpack(self.f.historical.reconciliation_bundle['expectedInput'])
        value['actualPlanInput'] = self.b.asset(old)
        self.rejected(lambda: self.p.prepare_plan(self.b.encoded(value), self.f.manifest, self.env))

    def test_history_current_host_relabel_is_rejected(self):
        value = copy.deepcopy(self.f.history_bundle)
        prepared = self.b.parsed(self.b.unpack(value['validationPreparation']))
        prepared['executionHost'] = self.f.plan['executionHost']
        value['validationPreparation'] = self.b.asset(self.b.encoded(prepared))
        self.rejected(lambda: self.p.historical(value, self.env))

    def test_campaign_digest_and_raw_assets_are_exact(self):
        for field, changed in (('bytes', True), ('sha256', '0' * 64), ('dataB64', '!!!!')):
            with self.subTest(field=field):
                asset = self.b.asset(b'synthetic'); asset[field] = changed
                self.rejected(lambda: self.b.unpack(asset))
        value = copy.deepcopy(self.f.plan); value['campaign']['sha256'] = 'f' * 64
        self.rejected(lambda: self.p.validate_preparation(self.f.campaign_raw, value, self.f.manifest, self.env))

    def test_preparation_current_source_host_and_flags_are_rebuilt(self):
        mutations = [
            lambda v: v['executionHost'].update(runID=v['executionHost']['runID'] + 1),
            lambda v: v.update(sourceManifestSHA256='0' * 64),
            lambda v: v['transportPins'].update(coldGateSHA256='0' * 64),
            lambda v: v.update(ownerConsentCreated=True),
            lambda v: v['input']['workflow']['writePaths'].append('outside-authorized-scope')]
        for mutate in mutations:
            value = copy.deepcopy(self.f.plan); mutate(value)
            self.rejected(lambda: self.p.validate_preparation(self.f.campaign_raw, value, self.f.manifest, self.env))

    def test_plan_catalog_and_grounded_current_are_real_bound_records(self):
        bound = self.c.bind_plan(self.f.plan, self.f.plan_observation)
        self.assertGreater(bound['nativePlanSequence'], 7704)
        for change in ('input', 'catalog', 'context'):
            observed = copy.deepcopy(self.f.plan_observation)
            if change == 'input':
                observed['events'][2]['data']['input']['goal']['value'] += ' changed'
            elif change == 'catalog':
                observed['events'][1]['type'] = 'session.next.tool.failed.1'
            else:
                observed['events'][4]['data']['headSHA'] = '0' * 40
            self.rejected(lambda: self.c.bind_plan(self.f.plan, observed))

    def test_validation_uses_actual_outer_identity_without_data_id(self):
        bound = self.c.bind_validation(self.f.validation, self.f.validation_observation,
                                       self.env['nativeModules']['generate_native_finish_v11'].CHECKS)
        self.assertEqual(bound['record']['id'], self.f.review['input']['validationRecordID'])
        self.assertEqual(len(bound['record']['data']), 18)
        self.assertNotIn('id', bound['record']['data'])
        for change in ('inner-id', 'old-id', 'tool-output'):
            observed = copy.deepcopy(self.f.validation_observation)
            if change == 'inner-id':
                observed['events'][1]['data']['id'] = observed['events'][1]['id']
            elif change == 'old-id':
                observed['events'][1]['id'] = self.b.VALIDATION_RECORD_ID
            else:
                observed['events'][2]['data']['content'][0]['text'] += ' changed'
            self.rejected(lambda: self.c.bind_validation(self.f.validation, observed,
                          self.env['nativeModules']['generate_native_finish_v11'].CHECKS))

    def test_review_disposition_is_not_synthesized(self):
        for verdict, state in (('FIX_FIRST', 'actual-fix_first'), ('REJECT', 'actual-reject')):
            observed = copy.deepcopy(self.f.review_observation)
            observed['events'][1]['data']['verdict'] = verdict
            authority = self.p.authority(self.f.campaign_raw, self.b.encoded(self.f.review),
                                        self.b.encoded(observed), self.f.manifest, self.env)
            self.assertEqual(authority['result']['state'], state)
            self.assertFalse(authority['readyForPresentation'])
        observed = copy.deepcopy(self.f.review_observation)
        observed['events'][1]['data']['workCardHash'] = self.b.WORK_CARD_SHA256
        self.rejected(lambda: self.c.bind_review(self.f.review, observed))

    def test_historical_c6_cannot_satisfy_current_host(self):
        report = copy.deepcopy(self.f.c6)
        report['executionHost'] = dict(self.b.SOURCE_HOST)
        self.rejected(lambda: self.p.check_c6(report, self.f.plan, self.f.plan_observation,
                                            self.env['nativeModules'], self.env))
        self.rejected(lambda: self.p.prepare_validation(self.f.campaign_raw, self.b.encoded(self.f.plan),
            self.b.encoded(self.f.plan_observation), self.f.historical.f.validation['sources']['c6']
            and self.b.unpack(self.f.historical.f.validation['sources']['c6']), self.f.manifest, self.env))

    def test_current_c6_launch_binds_both_process_observations(self):
        self.p.check_launch(self.f.c6, self.f.plan, self.env)
        for side in ('before', 'after'):
            report = copy.deepcopy(self.f.c6)
            report[side]['credentialCurrent']['process']['startTimeTicks'] += 1
            self.rejected(lambda: self.p.check_launch(report, self.f.plan, self.env))
        report = copy.deepcopy(self.f.c6)
        report['before']['credentialCurrent']['process']['startTimeTicks'] = '9002'
        self.rejected(lambda: self.p.check_launch(report, self.f.plan, self.env))

    def test_observation_requires_new_provenance_and_complete_prefix(self):
        for change in ('provenance', 'prefix', 'request', 'guard'):
            observed = copy.deepcopy(self.f.plan_observation)
            if change == 'provenance':
                observed['r15Provenance']['executionHost'] = dict(self.b.SOURCE_HOST)
            elif change == 'prefix':
                observed['eventPrefix']['eventCount'] -= 1
            elif change == 'request':
                observed['requestSHA256'] = '0' * 64
            else:
                observed['guard']['credentialCurrent']['gateSHA256'] = '0' * 64
            self.rejected(lambda: self.p.checked_observation(self.f.plan, observed, self.env))

    def test_no_execution_during_planning_or_validation(self):
        for phase, prepared, source in (('plan', self.f.plan, self.f.plan_observation),
                                       ('validation', self.f.validation, self.f.validation_observation)):
            observed = copy.deepcopy(source)
            observed['events'][0]['data'].update(tool='Task')
            self.rejected(lambda: self.c.observation_events(prepared, observed))

    def test_credential_current_uses_legacy_restorer_and_same_actual_proof(self):
        current = self.f.cold_fixture.current()
        context = {'restorationProof': self.f.restoration_proof}
        with mock.patch.object(self.env['credentialsEntry'], 'context_from_bundle', return_value=context) as loader, \
             mock.patch.object(self.env['credentialRuntime'], 'capture_current', return_value=current), \
             mock.patch.object(self.g.time, 'time', return_value=current['observedAtEpoch']):
            actual, proof = self.g.current_credential(self.f.campaign, self.env, require_valid=True)
        self.assertEqual(loader.call_args.args[-1], self.env['directories']['legacyRestorer'])
        self.assertEqual(actual, current)
        self.assertEqual(proof['executionHost'], self.f.plan['executionHost'])

    def test_cold_wrong_rows_or_expiry_blocks_admission(self):
        current = self.f.cold_fixture.current()
        changed = copy.deepcopy(current); changed['credentials'][0]['valueSHA256'] = '0' * 64
        self.rejected(lambda: self.env['credentials'].verify_current(self.f.cold_bundle, self.f.restoration_proof,
            changed, now=current['observedAtEpoch'], require_valid=True,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier']))
        self.rejected(lambda: self.env['credentials'].verify_current(self.f.cold_bundle, self.f.restoration_proof,
            current, now=self.f.cold_fixture.receipt['candidateExpiresAtEpoch'], require_valid=True,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier']))

    def packet(self, mode):
        return {'schema': self.b.PACKET_SCHEMA, 'mode': mode, 'campaign': self.b.asset(self.f.campaign_raw),
                'preparation': self.b.asset(self.b.encoded(self.f.plan))}

    @contextlib.contextmanager
    def engine_context(self):
        with tempfile.TemporaryDirectory() as directory, contextlib.ExitStack() as stack:
            target = Path(directory) / 'current-round'
            stack.enter_context(mock.patch.object(self.g, 'ROUND', target))
            stack.enter_context(mock.patch.object(self.g, 'database', return_value=contextlib.nullcontext(object())))
            stack.enter_context(mock.patch.object(self.g, 'events_after', return_value=[]))
            guard = stack.enter_context(mock.patch.object(self.g, 'guard',
                return_value=self.f.guard_value(self.f.plan)))
            stack.enter_context(mock.patch.object(self.env['engine'], 'c2_delivery', return_value={}))
            post = stack.enter_context(mock.patch.object(self.env['engine'], 'post', return_value={'httpStatus': 202}))
            yield target, guard, post, stack

    def test_inspection_never_writes_or_posts(self):
        with self.engine_context() as (folder, guard, post, stack):
            result = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            self.assertEqual(result['state'], 'inspected')
            self.assertFalse(folder.exists()); post.assert_not_called()

    def test_single_attempt_is_durable_before_one_post(self):
        with self.engine_context() as (folder, guard, post, stack):
            inspection = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            packet = self.packet('admit'); packet['inspection'] = self.b.asset(self.b.encoded(inspection))
            def response(raw, io):
                self.assertTrue((folder / 'plan/attempt.json').is_file())
                marker = self.b.parsed((folder / 'plan/attempt.json').read_bytes())
                self.assertEqual(marker['requestSHA256'], self.b.sha(raw))
                return {'httpStatus': 202}
            post.side_effect = response
            result = self.r.execute(packet, {}, self.env, self.f.manifest)
            self.assertEqual(result['state'], 'admitted'); self.assertEqual(post.call_count, 1)
            self.rejected(lambda: self.r.execute(packet, {}, self.env, self.f.manifest))
            self.assertEqual(post.call_count, 1)

    def test_uncertain_post_is_retained_without_retry(self):
        with self.engine_context() as (folder, guard, post, stack):
            inspection = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            packet = self.packet('admit'); packet['inspection'] = self.b.asset(self.b.encoded(inspection))
            post.side_effect = TimeoutError('synthetic transport uncertainty')
            result = self.r.execute(packet, {}, self.env, self.f.manifest)
            self.assertEqual(result['state'], 'response-uncertain')
            self.assertTrue((folder / 'plan/response.json').is_file())
            self.rejected(lambda: self.r.execute(packet, {}, self.env, self.f.manifest))
            self.assertEqual(post.call_count, 1)

    def test_final_guard_failure_prevents_attempt_and_post(self):
        with self.engine_context() as (folder, guard, post, stack):
            inspection = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            packet = self.packet('admit'); packet['inspection'] = self.b.asset(self.b.encoded(inspection))
            guard.side_effect = [self.f.guard_value(self.f.plan), ValueError('synthetic changed current context')]
            self.rejected(lambda: self.r.execute(packet, {}, self.env, self.f.manifest))
            self.assertFalse((folder / 'plan/attempt.json').exists()); post.assert_not_called()

    def test_c6_first_environment_check_precedes_outputs(self):
        packet = self.packet('c6')
        packet.update(observation=self.b.asset(self.b.encoded(self.f.plan_observation)),
                      launchEnvironment=self.f.c6['launchEnvironment'])
        space = self.env['engine'].namespace
        with mock.patch.object(self.g, 'guard', return_value=self.f.guard_value(self.f.plan)), \
             mock.patch.object(self.g, 'c6_environment', side_effect=ValueError('synthetic wrong launch')), \
             mock.patch.object(self.env['io'], 'regular', return_value=self.b.encoded(self.f.plan)), \
             mock.patch.dict(space, {'directory': mock.Mock(side_effect=AssertionError('premature output')),
                                    'exclusive': mock.Mock(side_effect=AssertionError('premature marker'))}), \
             mock.patch.object(space['subprocess'], 'run', side_effect=AssertionError('unexpected process')):
            self.rejected(lambda: self.env['engine'].run_c6(packet, self.b.encoded(self.f.plan),
                                                           self.f.plan, {}, self.env))
            space['directory'].assert_not_called(); space['exclusive'].assert_not_called()

    def test_c6_second_environment_check_precedes_marker(self):
        packet = self.packet('c6')
        packet.update(observation=self.b.asset(self.b.encoded(self.f.plan_observation)),
                      launchEnvironment=self.f.c6['launchEnvironment'])
        space = self.env['engine'].namespace
        launch = self.b.parsed(self.b.unpack(self.f.c6['launchEnvironment']))
        def regular(path):
            return self.b.encoded(self.f.plan) if str(path).endswith('/plan/prepared.json') else self.env['files']['run_c6_r15.sh']
        with tempfile.TemporaryDirectory() as directory, \
             mock.patch.object(self.g, 'ROUND', Path(directory) / 'new-round'), \
             mock.patch.object(self.g, 'guard', return_value=self.f.guard_value(self.f.plan)), \
             mock.patch.object(self.g, 'c6_environment', side_effect=[launch, ValueError('synthetic drift')]) as checked, \
             mock.patch.object(self.env['io'], 'regular', side_effect=regular), \
             mock.patch.object(self.env['io'], 'output', return_value=None), \
             mock.patch.dict(space, {'directory': mock.Mock(), 'exclusive': mock.Mock()}), \
             mock.patch.object(space['subprocess'], 'run', side_effect=AssertionError('unexpected process')) as process:
            self.rejected(lambda: self.env['engine'].run_c6(packet, self.b.encoded(self.f.plan),
                                                           self.f.plan, {}, self.env))
            self.assertEqual(checked.call_count, 2)
            space['exclusive'].assert_not_called(); process.assert_not_called()

    def test_actual_process_projection_is_explicit_for_c6(self):
        packet = self.packet('c6')
        packet['launchEnvironment'] = self.f.c6['launchEnvironment']
        launch = self.b.parsed(self.b.unpack(packet['launchEnvironment']))
        with mock.patch.object(self.env['launch'], 'validate', return_value=launch['environment']) as validate:
            actual = self.g.c6_environment(packet, self.f.plan, self.f.guard_value(self.f.plan), self.env)
        self.assertEqual(actual, launch)
        self.assertIsInstance(validate.call_args.args[1]['startTimeTicks'], str)
        self.assertIsInstance(self.f.current_credential['process']['startTimeTicks'], int)

    def test_private_phase_outputs_are_exclusive_and_byte_exact(self):
        with self.engine_context() as (folder, guard, post, stack):
            self.env['engine'].directory(folder)
            self.r.output(self.env, folder, 'evidence.json', b'first')
            self.r.output(self.env, folder, 'evidence.json', b'first')
            self.rejected(lambda: self.r.output(self.env, folder, 'evidence.json', b'changed'))
            self.assertEqual((folder / 'evidence.json').read_bytes(), b'first')
            self.assertEqual((folder / 'evidence.json').stat().st_mode & 0o777, 0o600)

    def test_observer_composes_real_event_binding_without_post(self):
        prepared = self.f.plan; source = self.f.plan_observation
        class DB:
            def execute(inner, query, args=()):
                result = source['parentHead'] if 'max(seq)' in query else 0
                return types.SimpleNamespace(fetchone=lambda: (result,))
        attempt = self.b.unpack(self.f.attempts['plan'])
        q = self.env['nativeModules']['continuation_r11']
        with mock.patch.object(self.g, 'guard', return_value=self.f.guard_value(prepared)), \
             mock.patch.object(self.g, 'database', return_value=contextlib.nullcontext(DB())), \
             mock.patch.object(self.g, 'events_after', return_value=copy.deepcopy(source['events'])), \
             mock.patch.object(self.g, 'prefix', return_value=copy.deepcopy(source['eventPrefix'])), \
             mock.patch.object(self.env['io'], 'regular', return_value=attempt), \
             mock.patch.object(q, 'get_data', return_value={}), \
             mock.patch.object(self.env['engine'], 'post', side_effect=AssertionError('observer posted')) as post:
            result = self.r.observe(self.b.encoded(prepared), prepared, {}, self.env)
        self.p.checked_observation(prepared, result, self.env)
        self.assertEqual(result['phaseBindings'], self.c.bind_plan(prepared, source))
        post.assert_not_called()

    def test_native_database_reader_is_query_only(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'synthetic.sqlite'
            with sqlite3.connect(path) as db:
                db.execute('CREATE TABLE event (id TEXT)')
            with mock.patch.object(self.g, 'DB', path), self.g.database() as db:
                self.assertEqual(db.execute('PRAGMA query_only').fetchone(), (1,))
                with self.assertRaises(sqlite3.OperationalError):
                    db.execute("INSERT INTO event VALUES ('forbidden')")

if __name__ == '__main__':
    unittest.main()
