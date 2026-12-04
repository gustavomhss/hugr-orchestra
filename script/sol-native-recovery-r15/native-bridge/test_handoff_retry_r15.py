"""Handoff provenance gates for original VALID and the separately admitted retry."""
import copy
import unittest

import bridge_common_r15 as b
import bridge_retry_contract_r15 as retry
import handoff_bridge_r15 as handoff
from synthetic_bridge_r15 import BridgeFixture, bootstrap_for_tests


class RetryHandoffTests(unittest.TestCase):
    def setUp(self):
        self.env = bootstrap_for_tests()
        self.fixture = BridgeFixture(self.env)
        self.addCleanup(self.fixture.close)
        self.addCleanup(self.reset_retry_authority)
        self.env.pop('verifiedRetryAuthority', None)
        self.manifest = self.env['manifestSHA256']

    def reset_retry_authority(self):
        self.env.pop('verifiedRetryAuthority', None)

    def successor_state(self):
        additive = self.env['prepare'].additive
        proof = self.fixture.restoration_proof
        state = copy.deepcopy(self.fixture.authority['state'])
        source_pin = 'a' * 64
        self.env['manifest']['additiveC2ManifestSHA256'] = source_pin
        state.update({
            'workCardID': additive.SUCCESSOR_CARD,
            'r15SourceManifestSHA256': retry.POLICY,
            'priorNativeRound': {
                'validationRecordID': additive.VALIDATION_ID,
                'validationSequence': additive.VALIDATION_SEQUENCE,
                'reviewTerminalSequence': additive.HEAD,
                'reviewOutcome': 'terminal-without-review-receipt',
                'recorderRefusalSHA256': additive.PINS['recorderRefusal'],
            },
            'additiveC2': {'qualification': {'sourceManifestSHA256': source_pin}},
            **b.checkpoint_lineage(proof),
            'closedExecutorRound': proof['closedExecutorRound'],
            'historicalExecutionCheckpoint': proof['historicalExecutionCheckpoint'],
        })
        state['nativeArtifactDirectory'] = str(
            handoff.phase_directory({'phase': 'validation', 'state': state}, self.env))
        return state

    def test_ordinary_current_valid_still_rejects_retry_policy_as_its_source(self):
        state = copy.deepcopy(self.fixture.authority['state'])
        state['r15SourceManifestSHA256'] = retry.POLICY
        with self.assertRaisesRegex(ValueError, 'original card must use its own qualified validation source'):
            handoff.checked_current_state(state, self.env, self.manifest)

    def test_original_valid_source_is_allowed_only_after_retry_authority_binding(self):
        state = self.successor_state()
        with self.assertRaisesRegex(ValueError, 'additive card must preserve its exact prior refusal'):
            handoff.checked_current_state(state, self.env, self.manifest)

        self.env['verifiedRetryAuthority'] = {
            'state': copy.deepcopy(state),
            'bindings': {'validationRecordID': self.env['prepare'].additive.VALIDATION_ID},
            'sourceManifestSHA256': self.manifest,
            'policySourceManifestSHA256': retry.POLICY,
            'originalValidationSourceManifestSHA256': retry.POLICY,
        }
        self.assertEqual(handoff.checked_current_state(state, self.env, self.manifest), state)

if __name__ == '__main__':
    unittest.main()
