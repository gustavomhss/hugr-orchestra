"""Synthetic tests of the real native validation envelope; never a native VALID or owner input."""
import copy
from contextlib import ExitStack
from pathlib import Path
import json
from types import SimpleNamespace
import unittest
from unittest import mock

import round_contract_r14 as c
import round_prepare_r14 as prep
import validation_envelope_r14 as envelope
import round_runtime_r14 as runtime

VALIDATION_SOURCE = 'd6d5056d9e12031e196ad1894e0ebfb8d7a727afc3122e4372a535061e4b967b'
OBSERVER_SOURCE = 'f' * 64
HOST = {'runID': 99001, 'jobID': 99002, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
VALIDATION_ID = 'evt_maestro_validation_' + '3' * 64
DATA_KEYS = {'actor', 'checks', 'contextHash', 'contextRecordID', 'grantHash', 'outcome',
             'planRevisionID', 'projectID', 'reviewBaseSHA', 'reviewPolicyHash', 'rosterHash',
             'routedMemberID', 'sessionID', 'validatorID', 'validatorVersion',
             'workCard', 'workCardHash', 'workCardID'}

def validation_fixture():
    """Actual eighteen-field shape, synthetic values and complete7643..7704 event window."""
    card = 'SYNTHETIC R14 CARD; not an actual native validation or approval.\n'
    checks = [{'id': 'synthetic-check-' + str(i), 'status': 'PASS'} for i in range(6)]
    state = {'sessionID': c.SID, 'projectID': c.PROJECT, 'runtimeRevision': c.RUNTIME,
        'planRevisionID': 'evt_maestro_plan_revision_' + '1' * 64,
        'contextRecordID': 'evt_maestro_context_' + '2' * 64, 'contextHash': '4' * 64,
        'workCardID': c.CARD, 'workCardHash': c.sha(card.encode()), 'methodVersion': c.METHOD,
        'r14SourceManifestSHA256': VALIDATION_SOURCE}
    value = {key: state[key] for key in ('planRevisionID', 'contextRecordID', 'contextHash', 'projectID', 'workCardID')}
    value.update(workCard=card, routedMemberID='backend', validatorVersion=c.METHOD, checks=copy.deepcopy(checks))
    prepared = c.base_preparation('validation', value, HOST,
        dict(bindingSHA256='1' * 64, transportMapSHA256='2' * 64, restorationReadbackSHA256='3' * 64,
             coldGateSHA256='4' * 64), VALIDATION_SOURCE, 7642,
        {'planPreparation': c.asset(c.encoded({'syntheticOriginalPlan': True}))})
    prepared.update(state=state, c2Qualification={'syntheticOnly': True})
    data = {key: state[key] for key in ('sessionID', 'projectID', 'planRevisionID', 'contextRecordID',
                                       'contextHash', 'workCardID', 'workCardHash')}
    data.update(actor={'version': 'rfc8785-v1', 'bytes': '{}', 'sha256': c.sha(b'{}')},
        checks=copy.deepcopy(checks), grantHash='5' * 64, outcome='VALID', reviewBaseSHA=c.BASE,
        reviewPolicyHash='6' * 64, rosterHash='7' * 64, routedMemberID='backend',
        validatorID='maestro', validatorVersion=c.METHOD, workCard=card)
    assert set(data) == DATA_KEYS and 'id' not in data
    bindings = {'validationRecordID': VALIDATION_ID, 'validationHash': '8' * 64,
                'policyHash': data['reviewPolicyHash'], 'workCardHash': state['workCardHash'], 'reviewBaseSHA': c.BASE}
    text = 'VALID: ' + VALIDATION_ID + '\n\nBindings: ' + json.dumps(bindings, separators=(',', ':'))
    events = [{'id': 'evt_synthetic_validation_' + str(i), 'seq': i,
               'type': 'synthetic.readonly.event', 'data': {}} for i in range(7643, 7705)]
    def put(seq, kind, payload, identity=None):
        events[seq - 7643] = {'id': identity or 'evt_synthetic_validation_' + str(seq), 'seq': seq,
                              'type': kind, 'data': payload}
    put(7652, 'session.next.tool.called.1', {'tool': c.TOOLS['validation'],
        'callID': 'synthetic-validation-call', 'input': copy.deepcopy(value)})
    put(7655, 'maestro.validation.recorded.3', data, VALIDATION_ID)
    put(7657, 'session.next.tool.success.1', {'callID': 'synthetic-validation-call',
        'structured': {'value': text}, 'content': [{'type': 'text', 'text': text}]})
    put(7667, 'session.next.tool.called.1', {'tool': 'context_recall',
        'callID': 'synthetic-readonly-recall', 'input': {'syntheticOnly': True}})
    put(7668, 'session.next.tool.success.1', {'callID': 'synthetic-readonly-recall'})
    put(7704, 'session.next.step.ended.2', {'finish': 'stop'})
    observed = {'schema': 'sol-native-c2-round-observation-r14', 'phase': 'validation',
        'executionHost': HOST, 'sourceManifestSHA256': VALIDATION_SOURCE,
        'preparationSHA256': c.sha(c.encoded(prepared)), 'requestSHA256': prepared['request']['sha256'],
        'parentHead': 7704, 'events': events, 'active': {}, 'pendingInputs': 0,
        'nativeInputSubmitted': False, 'executionAuthorityCreated': False}
    return prepared, observed, checks

def record(observed):
    return next(e for e in observed['events'] if e['type'] == 'maestro.validation.recorded.3')

def success(observed):
    return next(e for e in observed['events'] if e['seq'] == 7657)

def change_returned_bindings(observed, change):
    outcome = success(observed)
    text = outcome['data']['structured']['value']
    prefix, payload = text.split('\n\nBindings: ')
    value = json.loads(payload); change(value)
    text = prefix + '\n\nBindings: ' + json.dumps(value, separators=(',', ':'))
    outcome['data']['structured']['value'] = text
    outcome['data']['content'] = [{'type': 'text', 'text': text}]

class ValidationEnvelopeBindingTests(unittest.TestCase):
    def setUp(self):
        self.prepared, self.observed, self.checks = validation_fixture()

    def reject(self):
        with self.assertRaises((ValueError, KeyError)):
            c.bind_validation(self.prepared, self.observed, self.checks)

    def test_actual_eighteen_field_shape_uses_external_event_id_without_mutation(self):
        before = copy.deepcopy((self.prepared, self.observed, self.checks))
        bound = c.bind_validation(self.prepared, self.observed, self.checks)
        self.assertEqual(set(bound['record']['data']), DATA_KEYS)
        self.assertNotIn('id', bound['record']['data'])
        self.assertEqual(bound['record']['id'], VALIDATION_ID)
        self.assertEqual(bound['bindings']['validationRecordID'], VALIDATION_ID)
        self.assertEqual((self.prepared, self.observed, self.checks), before)

    def test_readonly_recall_after_valid_does_not_create_execution_authority(self):
        bound = c.bind_validation(self.prepared, self.observed, self.checks)
        self.assertEqual(bound['toolSuccess']['seq'], 7657)
        self.assertEqual(self.observed['parentHead'], 7704)
        self.assertFalse(self.observed['executionAuthorityCreated'])

    def test_payload_id_cannot_spoof_the_external_envelope(self):
        record(self.observed)['data']['id'] = 'evt_maestro_validation_' + '9' * 64
        self.reject()

    def test_historical_validation_id_cannot_supply_current_valid(self):
        record(self.observed)['id'] = c.HISTORICAL_VALID
        self.reject()

    def test_external_id_must_match_returned_native_binding(self):
        record(self.observed)['id'] = 'evt_maestro_validation_' + '9' * 64
        self.reject()

    def test_external_id_requires_native_validation_namespace(self):
        record(self.observed)['id'] = 'evt_synthetic_wrong_namespace'
        self.reject()

    def test_current_plan_context_card_bindings_are_preserved(self):
        for key in ('planRevisionID', 'contextRecordID', 'contextHash', 'workCardID', 'workCardHash'):
            with self.subTest(key=key):
                self.prepared, self.observed, self.checks = validation_fixture()
                record(self.observed)['data'][key] += 'changed'
                self.reject()

    def test_exact_native_validation_call_input_is_required(self):
        call = next(e for e in self.observed['events'] if e['seq'] == 7652)
        call['data']['input']['routedMemberID'] = 'foreign'
        self.reject()

    def test_actual_card_text_and_hash_are_bound(self):
        record(self.observed)['data']['workCard'] += 'changed'
        self.reject()

    def test_all_six_prepared_and_actual_checks_remain_equal(self):
        record(self.observed)['data']['checks'][0]['status'] = 'FAIL'
        self.reject()
        self.prepared, self.observed, self.checks = validation_fixture()
        self.checks[1]['status'] = 'FAIL'
        self.reject()

    def test_original_review_base_is_preserved(self):
        record(self.observed)['data']['reviewBaseSHA'] = '9' * 40
        self.reject()

    def test_returned_policy_hash_is_not_replaced_by_an_unbound_value(self):
        change_returned_bindings(self.observed, lambda v: v.update(policyHash='9' * 64))
        self.reject()

    def test_returned_validation_hash_must_be_a_digest(self):
        change_returned_bindings(self.observed, lambda v: v.update(validationHash='not-a-digest'))
        self.reject()

    def test_visible_and_structured_native_result_must_match(self):
        success(self.observed)['data']['content'][0]['text'] += ' changed'
        self.reject()

    def test_native_validation_result_order_is_preserved(self):
        left, right = self.observed['events'][7655 - 7643], self.observed['events'][7657 - 7643]
        self.observed['events'][7655 - 7643] = dict(right, seq=7655)
        self.observed['events'][7657 - 7643] = dict(left, seq=7657)
        self.reject()

    def test_unique_actual_validation_record_is_required(self):
        duplicate = copy.deepcopy(record(self.observed)); duplicate.update(id='evt_maestro_validation_' + '9' * 64, seq=7658)
        self.observed['events'][7658 - 7643] = duplicate
        self.reject()

    def test_competing_plan_context_or_review_is_refused(self):
        for kind in ('maestro.plan_revision.recorded.3', 'maestro.context.recorded.2', 'maestro.review.received.2'):
            with self.subTest(kind=kind):
                self.prepared, self.observed, self.checks = validation_fixture()
                self.observed['events'][7660 - 7643]['type'] = kind
                self.reject()

    def test_terminal_idle_complete_window_and_admission_source_remain_required(self):
        for key, value in (('active', {'synthetic': True}), ('pendingInputs', 1),
                           ('sourceManifestSHA256', OBSERVER_SOURCE), ('preparationSHA256', '9' * 64)):
            with self.subTest(key=key):
                self.prepared, self.observed, self.checks = validation_fixture()
                self.observed[key] = value
                self.reject()
        self.prepared, self.observed, self.checks = validation_fixture()
        self.observed['events'].pop(0)
        self.reject()


class RetainedValidationEnvelopeTests(unittest.TestCase):
    def setUp(self):
        self.prepared, self.original, self.checks = validation_fixture()
        self.manifest_raw = (Path(__file__).resolve().parent / 'historical-r5' / 'source-manifest.json').read_bytes()
        self.assertEqual(c.sha(self.manifest_raw), VALIDATION_SOURCE)
        self.modules = {'generate_native_finish_v11': SimpleNamespace(CHECKS=self.checks),
                        'r14ValidationManifest': self.manifest_raw}
        self.baseline = {'head': 7596, 'eventCount': 7597, 'sha256': 'a' * 64, 'sealHash': 'b' * 64}
        self.attempt = {'schema': 'sol-native-c2-round-attempt-r14', 'phase': 'validation',
            'state': 'attempted', 'sourceManifestSHA256': VALIDATION_SOURCE, 'executionHost': HOST,
            'preparationSHA256': c.sha(c.encoded(self.prepared)),
            'requestSHA256': self.prepared['request']['sha256'],
            'inputSHA256': c.sha(c.encoded(self.prepared['input'])),
            'beforeSequence': self.prepared['expectedSequence'], 'automaticRetryAllowed': False,
            'baselinePrefix': self.baseline}
        self.original.update(attemptSHA256=c.sha(c.encoded(self.attempt)),
            guard={'baselinePrefix': self.baseline, 'operationSourceManifestSHA256': VALIDATION_SOURCE})
        failure = b"SYNTHETIC retained observer refusal\nKeyError: 'id'\n"
        self.bundle = {'schema': envelope.SCHEMA,
            'preparation': {'bytes': len(c.encoded(self.prepared)), 'sha256': c.sha(c.encoded(self.prepared))},
            'observation': c.asset(c.encoded(self.original)), 'attempt': c.asset(c.encoded(self.attempt)),
            'failedObserver': c.asset(failure),
            'qualification': {'jobID': 99103, 'evidence': {
                name: c.asset(c.encoded({'syntheticOnly': True, 'name': name}))
                for name in ('run', 'jobs', 'roster', 'runMetadata', 'results', 'log')}}}
        self.qualification_summary = {'sourceManifestSHA256': VALIDATION_SOURCE, 'testsRun': 22,
            'workflow': '.github/workflows/sol-native-c2-round-r14-r5.yml', 'syntheticOnly': True}
        self.q = SimpleNamespace(check=mock.Mock(return_value=self.qualification_summary))
        self.old_preparation = SimpleNamespace(validate_preparation=mock.Mock(return_value=self.prepared))
        self.stack = ExitStack(); self.addCleanup(self.stack.close)
        # Only raw identity pins are synthetic here. Production source and actual22 qualification policy remain exact.
        for name, value in {
            'PREPARATION_SHA256': c.sha(c.encoded(self.prepared)),
            'OBSERVATION_SHA256': self.bundle['observation']['sha256'],
            'ATTEMPT_SHA256': self.bundle['attempt']['sha256'],
            'FAILED_OBSERVER_SHA256': self.bundle['failedObserver']['sha256'],
            'VALIDATION_ID': VALIDATION_ID,
            'REQUEST_SHA256': self.prepared['request']['sha256'],
            'INPUT_SHA256': c.sha(c.encoded(self.prepared['input'])),
            'WORK_CARD_SHA256': self.prepared['state']['workCardHash'],
        }.items():
            self.stack.enter_context(mock.patch.object(envelope, name, value))

    def validate(self):
        return envelope.validate_bundle(self.bundle, self.modules, self.q, self.old_preparation,
                                        self.manifest_raw, prepared=self.prepared)

    def current_observation(self):
        value = copy.deepcopy(self.original)
        value['guard']['operationSourceManifestSHA256'] = OBSERVER_SOURCE
        value['r14ValidationEnvelope'] = envelope.observer_wrapper(self.prepared, value, self.bundle,
            self.modules, self.q, self.old_preparation, self.manifest_raw, OBSERVER_SOURCE)
        return value

    def test_retained_bundle_binds_r5_preparation_marker_failure_and_external_record(self):
        before = copy.deepcopy((self.prepared, self.original, self.bundle))
        proof = self.validate()
        self.assertEqual(proof['originalValidationSourceManifestSHA256'], VALIDATION_SOURCE)
        self.assertEqual(proof['c6SourceManifestSHA256'], VALIDATION_SOURCE)
        self.assertEqual(proof['validationRecordID'], VALIDATION_ID)
        self.assertEqual(proof['validationSequence'], 7655)
        self.assertEqual(proof['terminalSequence'], 7704)
        self.assertEqual(proof['recordSHA256'], c.sha(c.encoded(record(self.original))))
        self.assertEqual(proof['originalR5ObserverOutcome'], 'refused-KeyError-data-id')
        self.assertFalse(proof['eventPayloadModified'])
        self.assertFalse(proof['validationResubmitted'])
        self.assertFalse(proof['c6Reexecuted'])
        self.assertEqual((self.prepared, self.original, self.bundle), before)
        self.old_preparation.validate_preparation.assert_called_once_with(
            self.prepared, VALIDATION_SOURCE, self.modules, self.q)

    def test_bundle_refuses_descriptor_raw_substitution_and_missing_retained_failure(self):
        initial = copy.deepcopy(self.bundle)
        for name in ('preparation', 'observation', 'attempt', 'failedObserver'):
            with self.subTest(asset=name):
                self.bundle = copy.deepcopy(initial)
                if name == 'preparation':
                    self.bundle[name]['bytes'] += 1
                else:
                    self.bundle[name] = c.asset(c.unpack(self.bundle[name]) + b' ')
                with self.assertRaises(ValueError):
                    self.validate()
        self.bundle = copy.deepcopy(initial); del self.bundle['failedObserver']
        with self.assertRaises(ValueError):
            self.validate()

    def test_attempt_origin_and_sole_admission_remain_checked_beyond_raw_hashes(self):
        initial_bundle, initial_observed = copy.deepcopy((self.bundle, self.original))
        for key, value in (('sourceManifestSHA256', OBSERVER_SOURCE), ('automaticRetryAllowed', True),
                           ('beforeSequence', 7641), ('baselinePrefix', {'changed': True})):
            with self.subTest(field=key):
                changed = copy.deepcopy(self.attempt); changed[key] = value
                self.bundle = copy.deepcopy(initial_bundle)
                self.bundle['attempt'] = c.asset(c.encoded(changed))
                observed = copy.deepcopy(initial_observed)
                observed['attemptSHA256'] = self.bundle['attempt']['sha256']
                self.bundle['observation'] = c.asset(c.encoded(observed))
                with mock.patch.object(envelope, 'ATTEMPT_SHA256', self.bundle['attempt']['sha256']), \
                     mock.patch.object(envelope, 'OBSERVATION_SHA256', self.bundle['observation']['sha256']):
                    with self.assertRaisesRegex(ValueError, 'sole R5 validation attempt'):
                        self.validate()

    def test_original_qualification_uses_real_manifest_and_exact22_workflow_policy(self):
        self.validate()
        args = self.q.check.call_args.args
        policy = args[3]
        self.assertEqual(policy['manifest'], VALIDATION_SOURCE)
        self.assertEqual(policy['tests'], 22)
        self.assertEqual(policy['workflow'], '.github/workflows/sol-native-c2-round-r14-r5.yml')
        self.assertEqual(policy['format'], 'r13-handoff-results')
        self.assertEqual(args[2].raw['manifest'], self.manifest_raw)
        self.assertEqual(set(args[2].raw), {'manifest', 'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'})
        self.q.check.reset_mock()
        with self.assertRaisesRegex(ValueError, 'manifest changed'):
            envelope.qualification(self.bundle['qualification'], self.q, self.manifest_raw + b' ')
        self.q.check.assert_not_called()
        bad = copy.deepcopy(self.bundle['qualification']); del bad['evidence']['log']
        with self.assertRaisesRegex(ValueError, 'roster'):
            envelope.qualification(bad, self.q, self.manifest_raw)
        self.q.check.assert_not_called()

    def test_current_readonly_observer_preserves_admission_source_and_raw_event(self):
        current = self.current_observation()
        proof = envelope.validate_observation(self.prepared, current, self.bundle, self.modules, self.q,
            self.old_preparation, self.manifest_raw, OBSERVER_SOURCE)
        self.assertEqual(current['sourceManifestSHA256'], VALIDATION_SOURCE)
        self.assertEqual(current['r14ValidationEnvelope']['observerSourceManifestSHA256'], OBSERVER_SOURCE)
        self.assertEqual(current['events'], self.original['events'])
        self.assertEqual(proof, current['r14ValidationEnvelope']['proof'])
        changed = copy.deepcopy(current); changed['guard']['operationSourceManifestSHA256'] = VALIDATION_SOURCE
        with self.assertRaisesRegex(ValueError, 'readonly guard attribution'):
            envelope.validate_observation(self.prepared, changed, self.bundle, self.modules, self.q,
                self.old_preparation, self.manifest_raw, OBSERVER_SOURCE)
        changed = copy.deepcopy(current); changed['r14ValidationEnvelope']['proof']['eventPayloadModified'] = True
        with self.assertRaisesRegex(ValueError, 'wrapper differs'):
            envelope.validate_observation(self.prepared, changed, self.bundle, self.modules, self.q,
                self.old_preparation, self.manifest_raw, OBSERVER_SOURCE)

    def test_review_preparation_uses_external_id_with_original_state_and_new_operation(self):
        current = self.current_observation()
        before = copy.deepcopy((self.prepared, current))
        with mock.patch.object(prep, 'validate_preparation', return_value=self.prepared) as old_boundary:
            review = prep.prepare_review(c.encoded(self.prepared), c.encoded(current),
                                          OBSERVER_SOURCE, self.modules, self.q)
        self.assertEqual(review['input']['validationRecordID'], VALIDATION_ID)
        self.assertEqual(review['activeReview']['validationRecordID'], VALIDATION_ID)
        self.assertEqual(review['sourceManifestSHA256'], OBSERVER_SOURCE)
        self.assertEqual(review['activeReview']['sourceManifestSHA256'], OBSERVER_SOURCE)
        self.assertEqual(review['validationAdmissionSourceManifestSHA256'], VALIDATION_SOURCE)
        self.assertEqual(review['state'], self.prepared['state'])
        self.assertEqual(review['state']['r14SourceManifestSHA256'], VALIDATION_SOURCE)
        self.assertEqual(review['validationEnvelope'], current['r14ValidationEnvelope']['proof'])
        self.assertEqual(review['expectedSequence'], 7704)
        self.assertEqual(c.unpack(review['sources']['validationPreparation']), c.encoded(self.prepared))
        self.assertEqual(c.unpack(review['sources']['validationObservation']), c.encoded(current))
        self.assertEqual((self.prepared, current), before)
        self.assertNotIn('id', record(current)['data'])
        self.assertEqual(old_boundary.call_args_list[0].args[1], OBSERVER_SOURCE)
        self.assertEqual(old_boundary.call_args_list[-1].args[1], VALIDATION_SOURCE)

class PriorPhaseExecutionRefusalTests(unittest.TestCase):
    def refuse_without_effects(self, packet, prepared):
        env = {'modules': {}, 'qualifier': object()}
        with mock.patch.object(prep, 'validate_preparation', return_value=prepared), \
             mock.patch.object(runtime.g, 'guard') as guard, \
             mock.patch.object(runtime, 'directory') as directory, \
             mock.patch.object(runtime, 'exclusive') as exclusive, \
             mock.patch.object(runtime, 'post') as post, \
             mock.patch.object(runtime.subprocess, 'run') as process:
            with self.assertRaises(ValueError):
                runtime.execute(packet, {}, env, OBSERVER_SOURCE)
            for effect in (guard, directory, exclusive, post, process):
                effect.assert_not_called()

    def test_c6_operation_is_rejected_before_any_guard_write_process_or_post(self):
        prepared, _, _ = validation_fixture()
        self.refuse_without_effects({'schema': 'sol-native-c2-round-operation-r14-r6', 'mode': 'c6',
                                    'preparation': c.asset(c.encoded(prepared))}, prepared)

    def test_validation_cannot_be_inspected_or_admitted_again(self):
        prepared, _, _ = validation_fixture()
        for mode in ('inspect', 'admit'):
            with self.subTest(mode=mode):
                self.refuse_without_effects({'schema': 'sol-native-c2-round-operation-r14-r6',
                    'mode': mode, 'preparation': c.asset(c.encoded(prepared))}, prepared)

if __name__ == '__main__':
    unittest.main()
