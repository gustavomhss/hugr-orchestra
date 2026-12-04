"""Adversarial pure-policy checks for the separately pinned review retry."""
import copy
import json
from types import SimpleNamespace
import unittest
from unittest import mock

import bridge_common_r15 as b
import bridge_retry_contract_r15 as retry


class ReviewRetryPolicyTests(unittest.TestCase):
    def setUp(self):
        self.host = {'runID': 47229369213, 'jobID': 144684828110, 'attempt': 1,
                     'workflowSource': '6465a0241d1ea7c1fba6343dac84466c52cc6a37',
                     'branch': 'sol-review-retry'}
        self.new_source = '1' * 64
        self.prefix = {'throughSequence': 7798, 'sha256': '2' * 64, 'count': 7798}
        self.input = {'validationRecordID': retry.VALID, 'workCard': 'review the exact scoped change'}
        self.request = {'sha256': '3' * 64}
        self.source_upgrade_raw = b.encoded({'schema': 'sol-native-operator-upgrade-r15',
                                             'fixture': 'synthetic qualification boundary'})
        self.source_upgrade_sha = b.sha(self.source_upgrade_raw)
        self.campaign_asset = b.asset(b.encoded({'schema': 'synthetic-retry-campaign'}))
        self.prior_qualification_asset = b.asset(b.encoded({'schema': 'synthetic-prior-qualification'}))
        self.env = {
            'sourceUpgradeRaw': self.source_upgrade_raw,
            'sourceUpgradeSHA256': self.source_upgrade_sha,
            'upgradeContract': SimpleNamespace(check_upgrade=mock.Mock()),
        }
        self.previous_attempt_raw = b.encoded({'state': 'attempted', 'sourceManifestSHA256': retry.POLICY})
        self.previous_response_raw = b.encoded({'state': 'admitted', 'httpStatus': 200,
            'nativeInputSubmitted': True, 'sourceManifestSHA256': retry.POLICY})
        self.capacity_message = 'HTTP 429 resource-exhausted: model is currently at capacity'
        self.capacity_raw = b.encoded({'error': {'message': self.capacity_message}, 'timestamp': 105}).decode()
        self.interrupted_raw = b.encoded({'error': {'message': 'Provider turn interrupted'}}).decode()
        self.family = ['ses_lucy_review_' + str(i) for i in range(9)]
        self.family[1] = 'ses_lucy_review_1beed28e3034c52115805c623852f04b1f3f33b6715268918d5463ca96b2b111'
        self.child_heads = {identity: 10 for identity in self.family}
        self.call = {'seq': 7780, 'type': 'session.next.tool.called.1', 'data': {
            'callID': 'call_original_review', 'tool': 'maestro_request_review',
            'input': self.input, 'timestamp': 100}}
        self.failed = {'seq': 7781, 'type': 'session.next.tool.failed.1', 'data': {
            'callID': self.call['data']['callID'],
            'error': {'message': 'Child failure: ' + self.capacity_message}, 'timestamp': 110}}
        self.terminal_raw = b.encoded({'eventPrefix': self.prefix,
            'phaseBindings': {'call': self.call, 'failed': self.failed, 'childHeads': self.child_heads},
            'events': [self.call, self.failed], 'childHeads': self.child_heads})
        self.failure = {
            'terminalPrefix': self.prefix,
            'originalMarkerSHA256': b.sha(self.previous_attempt_raw),
            'originalResponseSHA256': b.sha(self.previous_response_raw),
            'family': self.family,
            'childHeads': self.child_heads,
            'reviewCallID': self.call['data']['callID'],
            'reviewLeadSessionID': self.family[0],
            'childFailures': [
                {'sessionID': self.family[1], 'seq': 5, 'type': 'session.next.step.failed.2',
                 'data': self.capacity_raw, 'classification': 'capacity'},
                {'sessionID': self.family[2], 'seq': 6, 'type': 'session.next.step.failed.2',
                 'data': self.interrupted_raw, 'classification': 'interrupted'},
            ],
        }
        self.failure['guard'] = self.guard()
        self.prepared = {
            'executionHost': self.host,
            'sourceManifestSHA256': self.new_source,
            'policySourceManifestSHA256': retry.POLICY,
            'retryOrdinal': 1,
            'sourceUpgradeSHA256': self.source_upgrade_sha,
            'campaign': self.campaign_asset,
            'priorQualification': self.prior_qualification_asset,
            'request': self.request,
            'input': self.input,
            'previousResponse': b.asset(self.previous_response_raw),
            'originalMarkerSHA256': b.sha(self.previous_attempt_raw),
            'terminalObservation': b.asset(self.terminal_raw),
            'policyPreparation': {'sharedSealedAncestor': self.prefix},
            'expectedSequence': 7798,
        }
        inspection = {
            'schema': 'sol-native-review-retry-inspection-r15', 'state': 'inspected',
            'executionHost': self.host, 'sourceManifestSHA256': self.new_source,
            'policySourceManifestSHA256': retry.POLICY, 'retryOrdinal': 1,
            'preparationSHA256': b.sha(b.encoded(self.prepared)),
            'requestSHA256': self.request['sha256'], 'originalMarkerSHA256': self.prepared['originalMarkerSHA256'],
            'previousResponseSHA256': self.prepared['previousResponse']['sha256'],
            'sourceUpgrade': b.asset(self.source_upgrade_raw),
            'nativeInputSubmitted': False, 'firstFailure': self.failure,
        }
        inspection_raw = b.encoded(inspection)
        self.marker_raw = b.encoded({
            'schema': 'sol-native-review-retry-attempt-r15', 'state': 'attempted',
            'executionHost': self.host, 'sourceManifestSHA256': self.new_source,
            'policySourceManifestSHA256': retry.POLICY, 'retryOrdinal': 1,
            'sourceUpgradeSHA256': self.source_upgrade_sha,
            'preparationSHA256': b.sha(b.encoded(self.prepared)),
            'requestSHA256': self.request['sha256'],
            'originalMarkerSHA256': self.prepared['originalMarkerSHA256'],
            'beforeSequence': 7798, 'inputSHA256': b.sha(b.encoded(self.input)),
            'inspectionSHA256': b.sha(inspection_raw), 'automaticRetryAllowed': False,
            'firstFailure': self.failure,
        })
        view = self.view()
        self.observed = {
            'schema': retry.OBSERVATION_SCHEMA, 'executionHost': self.host,
            'sourceManifestSHA256': self.new_source, 'policySourceManifestSHA256': retry.POLICY,
            'retryOrdinal': 1, 'preparationSHA256': b.sha(b.encoded(self.prepared)),
            'requestSHA256': self.request['sha256'], 'attemptSHA256': b.sha(self.marker_raw),
            'inspection': b.asset(inspection_raw), 'attempt': b.asset(self.marker_raw),
            **{key: view[key] for key in
               ('events', 'parentHead', 'eventPrefix', 'active', 'pendingInputs')},
            'policyObservation': view,
        }

    def guard(self):
        return {'executionHost': self.host, 'parentHead': 7798,
                'baselinePrefix': self.prefix, 'active': {}, 'pendingInputs': 0}

    def view(self):
        return {'events': [], 'parentHead': 7798, 'eventPrefix': self.prefix,
                'active': {}, 'pendingInputs': 0, 'requestSHA256': self.request['sha256'],
                'attemptSHA256': b.sha(self.marker_raw) if hasattr(self, 'marker_raw') else '4' * 64}

    def validate(self, prepared=None, observed=None):
        with mock.patch.object(retry, 'policy', return_value={'policyOnly': True}):
            return retry.validate_retry_observation(prepared or self.prepared,
                                                    observed or self.observed, self.env)

    def test_valid_retry_keeps_new_executor_and_original_policy_attributions_distinct(self):
        self.assertEqual(self.validate(), self.observed)
        self.assertEqual(self.observed['sourceManifestSHA256'], self.new_source)
        self.assertEqual(self.observed['policySourceManifestSHA256'], retry.POLICY)
        self.assertEqual(self.observed['retryOrdinal'], 1)

    def test_rejects_original_source_passed_as_new_executor_pin(self):
        for field, wrong in (('sourceManifestSHA256', retry.POLICY),
                             ('policySourceManifestSHA256', self.new_source)):
            observed = copy.deepcopy(self.observed)
            observed[field] = wrong
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.validate(observed=observed)

    def test_rejects_wrong_host_and_retry_or_request_hash(self):
        for change in ('host', 'preparation', 'request', 'attempt'):
            observed = copy.deepcopy(self.observed)
            if change == 'host':
                observed['executionHost'] = dict(self.host, runID=self.host['runID'] + 1)
            elif change == 'preparation':
                observed['preparationSHA256'] = '0' * 64
            elif change == 'request':
                observed['requestSHA256'] = '0' * 64
            else:
                observed['attemptSHA256'] = '0' * 64
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.validate(observed=observed)

    def test_rejects_changed_terminal_prefix_even_when_retry_view_agrees(self):
        prepared = copy.deepcopy(self.prepared)
        observed = copy.deepcopy(self.observed)
        changed = dict(self.prefix, sha256='9' * 64)
        observed['policyObservation']['eventPrefix'] = changed
        observed['policyObservation']['parentHead'] = 7798
        with self.assertRaises(ValueError):
            self.validate(prepared, observed)

    def test_original_attempt_marker_is_immutable_and_only_retry_ordinal_one_is_valid(self):
        observed = copy.deepcopy(self.observed)
        marker = json.loads(b.unpack(observed['attempt']))
        marker['originalMarkerSHA256'] = '0' * 64
        marker_raw = b.encoded(marker)
        observed['attempt'] = b.asset(marker_raw)
        observed['attemptSHA256'] = b.sha(marker_raw)
        observed['policyObservation']['attemptSHA256'] = b.sha(marker_raw)
        with self.assertRaises(ValueError):
            self.validate(observed=observed)
        for value in (0, 2, '1'):
            observed = copy.deepcopy(self.observed)
            observed['retryOrdinal'] = value
            with self.subTest(ordinal=value), self.assertRaises(ValueError):
                self.validate(observed=observed)

    def test_capacity_classification_must_match_raw_native_failure_event(self):
        observed = copy.deepcopy(self.observed)
        inspection = json.loads(b.unpack(observed['inspection']))
        failure = inspection['firstFailure']
        failure['childFailures'][0]['data'] = b.encoded({'error': {'message': 'supplied HTTP 429 capacity'}}).decode()
        marker = json.loads(b.unpack(observed['attempt']))
        marker['firstFailure'] = failure
        marker_raw = b.encoded(marker)
        inspection['firstFailure'] = failure
        inspection_raw = b.encoded(inspection)
        marker['inspectionSHA256'] = b.sha(inspection_raw)
        marker_raw = b.encoded(marker)
        observed['inspection'] = b.asset(inspection_raw)
        observed['attempt'] = b.asset(marker_raw)
        observed['attemptSHA256'] = b.sha(marker_raw)
        observed['policyObservation']['attemptSHA256'] = b.sha(marker_raw)
        with self.assertRaises(ValueError):
            self.validate(observed=observed)

    def test_retry_marker_cannot_enable_automatic_second_retry(self):
        observed = copy.deepcopy(self.observed)
        marker = json.loads(b.unpack(observed['attempt']))
        marker['automaticRetryAllowed'] = True
        marker_raw = b.encoded(marker)
        observed['attempt'] = b.asset(marker_raw)
        observed['attemptSHA256'] = b.sha(marker_raw)
        observed['policyObservation']['attemptSHA256'] = b.sha(marker_raw)
        with self.assertRaises(ValueError):
            self.validate(observed=observed)


if __name__ == '__main__':
    unittest.main()
