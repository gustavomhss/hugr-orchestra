"""Synthetic source qualification. No live host, native POST, SSH or product tests."""
import copy
import json
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest import mock

import round_contract_r14 as c
import round_prepare_r14 as p
import round_guard_r14 as g
import round_runtime_r14 as r
import qualified_handoff_loader_r13 as loader
import qualified_qualification_r13 as qualifier
from synthetic_round_fixture import Fixture, HOST, MANIFEST, PINS, event

HERE = Path(__file__).resolve().parent

class RoundTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = Path(os.environ['R14_HANDOFF_SOURCE']).resolve()
        cls.files, h = loader.bootstrap(directory, c.DEPENDENCIES['handoff'])
        cls.modules = h['handoff_source_r13'].load_qualified(cls.files, directory)

    def setUp(self):
        self.f = Fixture(self.modules, qualifier)
        self.addCleanup(self.f.close)

    def altered(self, value):
        return copy.deepcopy(value)

    def test_full_chain_exports_actual_fresh_authority_without_execution(self):
        with mock.patch('subprocess.run', side_effect=AssertionError('process forbidden')), \
             mock.patch('urllib.request.urlopen', side_effect=AssertionError('network forbidden')), \
             mock.patch('sqlite3.connect', side_effect=AssertionError('native DB forbidden')):
            got = p.authority(c.encoded(self.f.review), c.encoded(self.f.review_observation),
                              MANIFEST, self.f.modules, qualifier)
        self.assertTrue(got['readyForPresentation'])
        self.assertEqual(got['bindings']['planRevisionID'], 'evt_maestro_plan_revision_' + '1' * 64)
        self.assertFalse(got['ownerConsentCreated'])
        self.assertFalse(got['executionAuthorityCreated'])
        self.assertFalse(got['taskCreated'])

    def test_all_original_plan_fields_and_fourteen_constraints_are_preserved(self):
        old = json.loads(self.f.raws['originalPlan']); new = self.f.plan['input']
        self.assertEqual(new['constraints'][:-1], old['constraints'])
        for key in set(old) - {'constraints', 'methodVersion'}:
            self.assertEqual(new[key], old[key])
        self.assertEqual(new['constraints'][-1]['source'], 'maestro')

    def test_task_intent_uses_backend_nul_exact_prompt_nul(self):
        self.assertEqual(c.TASK_INTENT, c.sha(b'backend\0' + self.f.raws['originalIntent'] + b'\0'))
        self.assertEqual(c.unpack(self.f.plan['sources']['originalIntent']), self.f.raws['originalIntent'])

    def test_old_history_input_mutation_is_rejected(self):
        raw = dict(self.f.raws); raw['originalCard'] += b'changed'
        with self.assertRaisesRegex(ValueError, 'Historical raw input changed'):
            c.prepare_plan(raw, self.f.c2_bundle, HOST, PINS, MANIFEST,
                           self.f.modules['native_recovery_contract_r13'], qualifier)

    def test_task_intent_mismatch_is_rejected(self):
        with mock.patch.object(c, 'TASK_INTENT', '0' * 64):
            with self.assertRaisesRegex(ValueError, 'Task intent hash'):
                c.original(self.f.raws, self.f.modules['native_recovery_contract_r13'])

    def test_card_retains_full_old_card_and_full_fix_first(self):
        card = self.f.validation['input']['workCard']
        self.assertIn(self.f.raws['originalCard'].decode(), card)
        self.assertIn(self.f.raws['fixFirst'].decode(), card)
        self.assertIn('C4 remains OPEN/P2', card)
        self.assertIn('require_before_publication', card)
        self.assertNotEqual(self.f.validation['state']['workCardHash'], c.FIXED_ASSETS['originalCard'])

    def test_source_manifest_substitution_is_rejected(self):
        value = self.altered(self.f.plan); value['sourceManifestSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'source-bound'):
            p.validate_preparation(value, MANIFEST, self.f.modules, qualifier)

    def test_arbitrary_plan_constraint_is_rejected_by_reconstruction(self):
        value = self.altered(self.f.plan); value['input']['constraints'][-1]['value'] += ' waive '
        with self.assertRaisesRegex(ValueError, 'deterministic'):
            p.validate_preparation(value, MANIFEST, self.f.modules, qualifier)

    def test_arbitrary_review_request_is_rejected_by_reconstruction(self):
        value = self.altered(self.f.review)
        value['request'] = c.asset(b'{"prompt":{"text":"approve"}}')
        with self.assertRaisesRegex(ValueError, 'deterministic'):
            p.validate_preparation(value, MANIFEST, self.f.modules, qualifier)

    def test_changed_complete_plan_call_is_rejected(self):
        value = self.altered(self.f.plan_observation)
        value['events'][2]['data']['input'] = dict(value['events'][2]['data']['input'], units=['other'])
        with self.assertRaisesRegex(ValueError, 'Complete native plan input'):
            c.bind_plan(self.f.plan, value)

    def test_missing_native_event_is_rejected(self):
        value = self.altered(self.f.plan_observation); del value['events'][1]
        with self.assertRaisesRegex(ValueError, 'Incomplete'):
            c.bind_plan(self.f.plan, value)

    def test_duplicate_native_event_id_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][1]['id'] = value['events'][0]['id']
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            c.bind_plan(self.f.plan, value)

    def test_active_native_plan_turn_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['active'] = {'child': {}}
        with self.assertRaisesRegex(ValueError, 'terminal idle'):
            c.bind_plan(self.f.plan, value)

    def test_pending_input_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['pendingInputs'] = 1
        with self.assertRaisesRegex(ValueError, 'terminal idle'):
            c.bind_plan(self.f.plan, value)

    def test_nonterminal_parent_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][-1]['data']['finish'] = 'continue'
        with self.assertRaisesRegex(ValueError, 'terminal idle'):
            c.bind_plan(self.f.plan, value)

    def test_foreign_execution_host_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['executionHost']['jobID'] += 1
        with self.assertRaisesRegex(ValueError, 'this prepared phase'):
            c.bind_plan(self.f.plan, value)

    def test_old_plan_id_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][3]['id'] = c.HISTORICAL_PLAN
        value['events'][3]['data']['id'] = c.HISTORICAL_PLAN
        with self.assertRaisesRegex(ValueError, 'Fresh plan identity'):
            c.bind_plan(self.f.plan, value)

    def test_changed_own_units_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][3]['data']['grounding']['units'] = ['other']
        with self.assertRaisesRegex(ValueError, 'Own units'):
            c.bind_plan(self.f.plan, value)

    def test_changed_upstream_attribution_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][3]['data']['upstreamAttribution']['memberID'] = 'other'
        with self.assertRaisesRegex(ValueError, 'Archie'):
            c.bind_plan(self.f.plan, value)

    def test_changed_workflow_write_scope_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][3]['data']['workflowBinding']['writePaths'] = [*value['events'][3]['data']['workflowBinding']['writePaths'], 'extra.ts']
        with self.assertRaisesRegex(ValueError, 'workflow publication'):
            c.bind_plan(self.f.plan, value)

    def test_stale_context_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][4]['data']['status'] = 'STALE'
        with self.assertRaisesRegex(ValueError, 'CURRENT grounding'):
            c.bind_plan(self.f.plan, value)

    def test_failed_catalog_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][1]['type'] = 'session.next.tool.failed.1'
        with self.assertRaisesRegex(ValueError, 'ordering'):
            c.bind_plan(self.f.plan, value)

    def test_reversed_catalog_order_is_rejected(self):
        value = self.altered(self.f.plan_observation)
        value['events'][0]['seq'], value['events'][1]['seq'] = 7598, 7597
        value['events'].sort(key=lambda e: e['seq'])
        with self.assertRaisesRegex(ValueError, 'ordering'):
            c.bind_plan(self.f.plan, value)

    def test_presentation_during_planning_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][1]['type'] = 'maestro.approval.presented.1'
        with self.assertRaisesRegex(ValueError, 'execution authority'):
            c.bind_plan(self.f.plan, value)

    def test_task_call_during_planning_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][1] = event(7598, 'session.next.tool.called.1', {'tool': 'task'})
        with self.assertRaisesRegex(ValueError, 'Task call'):
            c.bind_plan(self.f.plan, value)

    def test_validation_before_separate_c6_is_rejected(self):
        value = self.altered(self.f.plan_observation); value['events'][1]['type'] = 'maestro.validation.recorded.3'
        with self.assertRaises(ValueError):
            c.bind_plan(self.f.plan, value)

    def test_historical_c6_cannot_replace_new_c6(self):
        report = self.altered(self.f.c6); report['planPreparationSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'new bound C6'):
            p.check_c6(report, self.f.plan, self.f.plan_observation, self.f.modules)

    def test_c6_other_catalog_window_is_rejected(self):
        report = self.altered(self.f.c6); raw = json.loads(c.unpack(report['readback']))
        raw['nativeCatalogDiscovery']['afterSeq'] = 7494
        report['readback'] = c.asset(c.encoded(raw))
        with self.assertRaises(ValueError):
            p.check_c6(report, self.f.plan, self.f.plan_observation, self.f.modules)

    def test_c6_missing_substitution_control_is_rejected(self):
        report = self.altered(self.f.c6); raw = json.loads(c.unpack(report['readback']))
        raw['negativeControls'] = raw['negativeControls'][:-1]
        report['readback'] = c.asset(c.encoded(raw))
        with self.assertRaises(ValueError):
            p.check_c6(report, self.f.plan, self.f.plan_observation, self.f.modules)

    def test_c6_wrong_host_attempt_is_rejected(self):
        report = self.altered(self.f.c6); attempt = json.loads(c.unpack(report['attempt']))
        attempt['attempt'] += 1; report['attempt'] = c.asset(c.encoded(attempt))
        with self.assertRaisesRegex(ValueError, 'execution metadata'):
            p.check_c6(report, self.f.plan, self.f.plan_observation, self.f.modules)

    def test_c6_mutated_readable_derivative_is_rejected(self):
        report = self.altered(self.f.c6); readable = json.loads(c.unpack(report['readable']))
        readable['files'][0]['sha256'] = '0' * 64
        report['readable'] = c.asset(self.f.modules['c6_readable_v11'].encoded(readable))
        report['bindings']['c6ReadableStageReadbackSHA256'] = report['readable']['sha256']
        with self.assertRaisesRegex(ValueError, 'derivative'):
            p.check_c6(report, self.f.plan, self.f.plan_observation, self.f.modules)

    def test_valid_with_old_card_is_rejected(self):
        value = self.altered(self.f.validation_observation); value['events'][1]['data']['workCardHash'] = c.FIXED_ASSETS['originalCard']
        with self.assertRaisesRegex(ValueError, 'VALID binding'):
            c.bind_validation(self.f.validation, value, self.modules['generate_native_finish_v11'].CHECKS)

    def test_valid_with_changed_checks_is_rejected(self):
        value = self.altered(self.f.validation_observation); value['events'][1]['data']['checks'] = []
        with self.assertRaisesRegex(ValueError, 'card/checks/base'):
            c.bind_validation(self.f.validation, value, self.modules['generate_native_finish_v11'].CHECKS)

    def test_valid_with_forged_returned_binding_is_rejected(self):
        value = self.altered(self.f.validation_observation)
        text = value['events'][2]['data']['structured']['value'].replace('"policyHash":"' + '5' * 64, '"policyHash":"' + '9' * 64)
        value['events'][2]['data']['structured']['value'] = text
        value['events'][2]['data']['content'][0]['text'] = text
        with self.assertRaisesRegex(ValueError, 'returned validation bindings'):
            c.bind_validation(self.f.validation, value, self.modules['generate_native_finish_v11'].CHECKS)

    def test_valid_structured_and_visible_text_must_agree(self):
        value = self.altered(self.f.validation_observation); value['events'][2]['data']['content'][0]['text'] += 'extra'
        with self.assertRaisesRegex(ValueError, 'visible result'):
            c.bind_validation(self.f.validation, value, self.modules['generate_native_finish_v11'].CHECKS)

    def test_old_review_receipt_cannot_be_reused(self):
        value = self.altered(self.f.review_observation); value['events'][1]['id'] = c.FIX_FIRST_ID
        with self.assertRaisesRegex(ValueError, 'current VALID'):
            c.bind_review(self.f.review, value)

    def test_review_wrong_validation_is_rejected(self):
        value = self.altered(self.f.review_observation); value['events'][1]['data']['validationRecordID'] = c.HISTORICAL_VALID
        with self.assertRaisesRegex(ValueError, 'current VALID'):
            c.bind_review(self.f.review, value)

    def test_new_fix_first_remains_hold(self):
        value = self.altered(self.f.review_observation); value['events'][1]['data']['verdict'] = 'FIX_FIRST'
        result = p.authority(c.encoded(self.f.review), c.encoded(value), MANIFEST, self.f.modules, qualifier)
        self.assertFalse(result['readyForPresentation'])
        self.assertEqual(result['result']['state'], 'actual-fix_first')

    def test_terminal_without_review_is_not_approve(self):
        value = self.altered(self.f.review_observation); value['events'][1]['type'] = 'session.next.tool.failed.1'
        result = c.bind_review(self.f.review, value)
        self.assertEqual(result['state'], 'terminal-without-review-receipt')

    def test_competing_reviews_are_rejected(self):
        value = self.altered(self.f.review_observation)
        value['events'][-1] = dict(copy.deepcopy(value['events'][1]), id='evt_other', seq=7609)
        value['events'].append(event(7610, 'session.next.step.ended.2', {'finish': 'stop'})); value['parentHead'] = 7610
        with self.assertRaisesRegex(ValueError, 'Competing'):
            c.bind_review(self.f.review, value)

    def test_c6_wrapper_preserves_exact_qualified_old_driver_invocation(self):
        old = (HERE / 'historical-c6-wrapper-v11.sh').read_text()
        expected = old.replace('run-c6-binding-v11.sh', 'run_c6_r14.sh').replace(
            '[[ $c6_after -ge 7494 ]]', '[[ $c6_after -eq 7596 ]]').replace(
            '$c6_root/operator/c6-recovery-v11.XXXXXX', '$c6_root/operator/native-c2-round-r14/c6-output.XXXXXX').replace(
            '$c6_root/operator/c6-authoring-v11.XXXXXX', '$c6_root/operator/native-c2-round-r14/c6-authoring.XXXXXX').replace(
            '$c6_root/operator/c6-manifest-v11.json', '$c6_root/operator/native-c2-round-r14/c6/manifest.json')
        self.assertEqual((HERE / 'run_c6_r14.sh').read_text(), expected)

    def test_prefix_fingerprint_preserves_all_intermediate_seals(self):
        rows = [('one', 1, 'event', '{}', 'seal1'), ('two', 7596, 'event', '{}', 'last')]
        db = mock.Mock(); db.execute.return_value.fetchall.return_value = rows
        first = g.prefix(db, 7596)
        rows[0] = (*rows[0][:4], 'changed')
        self.assertNotEqual(first['rawEventsSHA256'], g.prefix(db, 7596)['rawEventsSHA256'])

    def test_credential_expiry_threshold_is_exact_and_observe_is_readonly(self):
        cursor = mock.MagicMock(); cursor.description = [('id',), ('value',)]
        cursor.__iter__ = mock.Mock(return_value=iter([('fixture', 'enc:v1:opaque')]))
        db = mock.Mock(); db.execute.return_value = cursor
        rows = [{'id': 'fixture', 'valueClass': 'sealed', 'valueSHA256': c.sha(b'enc:v1:opaque')}]
        proof = {'receipt': {'candidateExpiresAtEpoch': 4600, 'after': {'database': {'credentials': rows}}}}
        cold = SimpleNamespace(q=SimpleNamespace(MIN_VALIDITY=3600, CID='fixture'))
        with mock.patch.object(g.time, 'time', return_value=1000):
            self.assertEqual(g.credential(db, proof, cold, True)['remainingValiditySeconds'], 3600)
        cursor.__iter__ = mock.Mock(return_value=iter([('fixture', 'enc:v1:opaque')]))
        with mock.patch.object(g.time, 'time', return_value=1001):
            with self.assertRaisesRegex(ValueError, '3600s'):
                g.credential(db, proof, cold, True)
        cursor.__iter__ = mock.Mock(return_value=iter([('fixture', 'enc:v1:opaque')]))
        with mock.patch.object(g.time, 'time', return_value=5000):
            self.assertFalse(g.credential(db, proof, cold, False)['validityRequired'])

    def test_unqualified_credential_rotation_is_rejected(self):
        cursor = mock.MagicMock(); cursor.description = [('id',), ('value',)]
        cursor.__iter__ = mock.Mock(return_value=iter([('fixture', 'enc:v1:changed')]))
        db = mock.Mock(); db.execute.return_value = cursor
        proof = {'receipt': {'after': {'database': {'credentials': []}}}}
        with self.assertRaisesRegex(ValueError, 'qualified refresh'):
            g.credential(db, proof, SimpleNamespace(), False)

    def engine(self, mode='admit', error=None):
        prepared = self.f.plan; raw = c.encoded(prepared)
        before = {'baselinePrefix': {'throughSequence': 7596, 'rawEventsSHA256': 'f' * 64}}
        inspected = {'schema': 'sol-native-c2-round-inspection-r14', 'state': 'inspected', 'phase': 'plan',
            'executionHost': HOST, 'sourceManifestSHA256': MANIFEST, 'preparationSHA256': c.sha(raw),
            'requestSHA256': prepared['request']['sha256'], 'beforeSequence': 7596,
            'nativeInputSubmitted': False, 'before': before}
        packet = {'schema': 'sol-native-c2-round-operation-r14', 'mode': mode, 'preparation': c.asset(raw)}
        if mode == 'admit':
            packet['inspection'] = c.asset(c.encoded(inspected))
        env = {'io': mock.Mock(), 'modules': self.f.modules}
        log = []
        patches = [
            mock.patch.object(r, 'packet_preparation', return_value=(raw, prepared)),
            mock.patch.object(g, 'guard', return_value=before),
            mock.patch.object(g, 'historical_evidence', return_value={}),
            mock.patch.object(g, 'database', return_value=mock.MagicMock()),
            mock.patch.object(g, 'events_after', return_value=[]),
            mock.patch.object(r.os.path, 'lexists', return_value=False),
            mock.patch.object(r, 'directory'),
            mock.patch.object(r, 'c2_delivery', return_value={}),
            mock.patch.object(r, 'exclusive', side_effect=lambda path, data: log.append(('save', Path(path).name))),
            mock.patch.object(r, 'post', side_effect=error or (lambda *_: log.append(('post', 'once')) or {'httpStatus': 200, 'response': None}))]
        handles = [patch.start() for patch in patches]
        for patch in patches:
            self.addCleanup(patch.stop)
        return packet, env, log, handles

    def test_admission_is_single_post_after_durable_exclusive_attempt(self):
        packet, env, log, _ = self.engine()
        value = r.execute(packet, {}, env, MANIFEST)
        self.assertEqual(log, [('save', 'attempt.json'), ('post', 'once'), ('save', 'response.json')])
        self.assertEqual(value['state'], 'admitted')

    def test_uncertain_post_keeps_attempt_and_has_no_retry(self):
        packet, env, log, handles = self.engine(error=TimeoutError('synthetic'))
        value = r.execute(packet, {}, env, MANIFEST)
        self.assertEqual(log, [('save', 'attempt.json'), ('save', 'response.json')])
        self.assertEqual(handles[-1].call_count, 1)
        self.assertEqual(value['state'], 'response-uncertain')
        self.assertFalse(value['automaticRetryAllowed'])

    def test_existing_attempt_prevents_another_post(self):
        packet, env, log, handles = self.engine()
        handles[5].return_value = True
        with self.assertRaisesRegex(ValueError, 'already attempted'):
            r.execute(packet, {}, env, MANIFEST)
        self.assertEqual(log, [])
        handles[-1].assert_not_called()

    def test_inspection_never_stages_or_posts(self):
        packet, env, log, handles = self.engine(mode='inspect')
        value = r.execute(packet, {}, env, MANIFEST)
        self.assertEqual(value['state'], 'inspected')
        self.assertEqual(log, [])
        handles[7].assert_not_called()
        handles[-1].assert_not_called()

    def test_wrong_inspection_hash_binding_prevents_post(self):
        packet, env, log, handles = self.engine()
        inspected = json.loads(c.unpack(packet['inspection'])); inspected['requestSHA256'] = '0' * 64
        packet['inspection'] = c.asset(c.encoded(inspected))
        with self.assertRaisesRegex(ValueError, 'readonly phase inspection'):
            r.execute(packet, {}, env, MANIFEST)
        self.assertEqual(log, [])
        handles[-1].assert_not_called()

    def test_guard_is_reread_after_staging_before_attempt(self):
        packet, env, log, handles = self.engine()
        handles[1].side_effect = [{'baselinePrefix': {'throughSequence': 7596, 'rawEventsSHA256': 'f' * 64}},
                                 ValueError('fresh custody changed')]
        with self.assertRaisesRegex(ValueError, 'fresh custody'):
            r.execute(packet, {}, env, MANIFEST)
        self.assertEqual(log, [])
        handles[-1].assert_not_called()

    def test_observer_dispatch_cannot_call_admission(self):
        packet, env, log, handles = self.engine(mode='observe')
        with mock.patch.object(r, 'phase_observe', return_value={'observed': True}) as observed:
            self.assertEqual(r.execute(packet, {}, env, MANIFEST), {'observed': True})
        observed.assert_called_once()
        handles[-1].assert_not_called()

    def test_marker_collision_prevents_post(self):
        packet, env, log, handles = self.engine()
        handles[8].side_effect = FileExistsError('exclusive marker')
        with self.assertRaises(FileExistsError):
            r.execute(packet, {}, env, MANIFEST)
        handles[-1].assert_not_called()

    def test_wrong_c2_manifest_refuses_before_descriptor_code(self):
        self.f.patches[-1].stop()
        bundle = {'files': {'source-manifest.json': c.asset(b'{}\n')}, 'evidence': {}, 'jobID': 1,
                  'qualificationDescriptor': c.asset(b'{}\n')}
        with self.assertRaisesRegex(ValueError, 'Frozen C2 supplement'):
            c.qualification(bundle, qualifier)

if __name__ == '__main__':
    unittest.main(verbosity=2)
