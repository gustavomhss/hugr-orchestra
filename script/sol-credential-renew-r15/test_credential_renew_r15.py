"""Synthetic checks of the renewal writer and consumer, with no live credentials."""
import copy
from datetime import datetime, timezone
from pathlib import Path
import tempfile
import unittest

import credential_renew_r15 as operation
import renewal_evidence as e


class RenewalTests(unittest.TestCase):
    def setUp(self):
        self.now = e.COLD_EXPIRY + 1
        rows = [{'id': e.CID, 'integration_id': 'xai', 'label': e.LABEL, 'connector_id': None,
                 'method_id': None, 'active': None, 'time_updated': 100, 'valueClass': 'sealed',
                 'valueSHA256': 'a' * 64}]
        rows.extend({'id': f'synthetic-{i}', 'valueClass': 'sealed', 'valueSHA256': 'b' * 64}
                    for i in range(8))
        after_rows = copy.deepcopy(rows)
        after_rows[0].update(time_updated=200, valueSHA256='c' * 64)
        self.cold = {'executionHost': e.HOST, 'gateSHA256': e.GATE_SHA, 'receiptSHA256': e.COLD_RECEIPT_SHA,
                     'transportPins': {'bindingSHA256': 'd' * 64}, 'credentials': rows,
                     'candidateExpiresAtEpoch': e.COLD_EXPIRY}
        initial = {key: 'synthetic' for key in e.LIVE_STABLE}
        initial.update({key: self.cold[key] for key in ('executionHost', 'gateSHA256', 'receiptSHA256',
                                                        'transportPins', 'credentials')})
        self.current = {**initial, 'credentials': after_rows}
        semantic = {'parentPrefix': e.PREFIX, 'sourceSessions': list(range(13)), 'tables': 'synthetic'}
        protected = {'currentState': '1' * 64, 'filesystem': '2' * 64, 'nativeBoundary': '3' * 64}
        self.receipt = {'schema': e.SCHEMA, 'state': 'refreshed-existing-id', 'executionHost': e.HOST,
            'sourceManifestSHA256': 'e' * 64, 'originalColdGateSHA256': e.GATE_SHA,
            'originalColdReceiptSHA256': e.COLD_RECEIPT_SHA, 'priorReviewEvidenceSHA256': e.ARCHIVED_ASSETS,
            'parentPrefix': e.PREFIX, 'credentialID': e.CID, 'providerID': 'xai', 'label': e.LABEL,
            'metadataSHA256': e.META_SHA, 'nativeSourceSHA256': e.NATIVE_SHA,
            'changedCredentialColumns': ['value', 'time_updated'], 'nativeInputSubmitted': False,
            'providerTurnSubmitted': False, 'runtimeRestarted': False, 'coldReceiptRewritten': False,
            'automaticRetryPermitted': False, 'providerProbe': e.PROBE, 'inspectionSHA256': '4' * 64,
            'applyAttemptSHA256': '5' * 64, 'nativeUpdateAttemptSHA256': '6' * 64, 'qualificationSHA256': '7' * 64,
            'before': {'live': initial, 'semantic': semantic, 'protected': protected},
            'after': {'live': copy.deepcopy(self.current), 'semantic': copy.deepcopy(semantic),
                      'protected': copy.deepcopy(protected)},
            'candidateExpiresAtEpoch': self.now + e.MIN_VALIDITY,
            'previousCandidateExpiresAtEpoch': e.COLD_EXPIRY,
            'completedAt': datetime.fromtimestamp(self.now, timezone.utc).isoformat()}
        for field, mode in (('nativeInspectionReadback', 'inspect'), ('nativeUpdateReadback', 'apply'),
                            ('freshProcessReadback', 'verify')):
            self.receipt[field] = {'schema': 'sol-native-credential-refresh-api-r14', 'mode': mode,
                'credentialID': e.CID, 'providerID': 'xai', 'label': e.LABEL, 'metadataSHA256': e.META_SHA,
                'rawCredentialCount': 9, 'otherEncryptedPlaceholderCount': 8, 'targetBeforeDecodedKey': True,
                'targetAfterDecodedKey': True, 'otherCredentialCiphertextsUnchanged': True, 'identityPreserved': True,
                'storedKeyMatchesCandidate': mode != 'inspect', 'nativeUpdateCount': int(mode == 'apply')}

    def checked(self, **overrides):
        fixture = self

        class ColdContract:
            def validate_bundle(self, *args, **kwargs):
                return fixture.cold

            def verify_current(self, _bundle, _restoration, live, **kwargs):
                fixture.assertEqual(live['credentials'], fixture.cold['credentials'])
                fixture.assertFalse(kwargs['require_valid'])
                return {**fixture.cold, 'current': live, 'fullNativeDatabaseEqualityRequired': False}

            def credentials(self, live_rows, *, sealed):
                fixture.assertTrue(sealed)
                fixture.assertEqual(live_rows, fixture.current['credentials'])

        raw = e.encoded(self.receipt)
        inputs = {'receipt_sha256': e.sha(raw), 'renewal_manifest_sha256': 'e' * 64,
                  'cold_manifest_sha256': e.COLD_MANIFEST, 'qualifier': object(), 'now': self.now,
                  'require_valid': True}
        return e.verify_current(ColdContract(), {}, {}, self.current, raw, **(inputs | overrides))

    def test_live_rows_and_ttl_follow_separate_receipt(self):
        payload = self.checked()
        self.assertEqual(payload['candidateExpiresAtEpoch'], self.now + e.MIN_VALIDITY)
        self.assertEqual(payload['originalCandidateExpiresAtEpoch'], self.cold['candidateExpiresAtEpoch'])
        self.assertEqual(payload['gateSHA256'], self.cold['gateSHA256'])
        self.assertEqual(payload['credentials'], self.current['credentials'])
        self.assertFalse(payload['fullNativeDatabaseEqualityRequired'])

    def test_actual_renewal_bytes_and_original_cold_are_pinned(self):
        with self.assertRaisesRegex(ValueError, 'Exact installed renewal'):
            self.checked(receipt_sha256='0' * 64)
        self.receipt['originalColdGateSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'original host, COLD'):
            self.checked()

    def test_renewal_rejects_changes_to_another_identity(self):
        self.receipt['after']['live']['credentials'][1]['valueSHA256'] = 'd' * 64
        with self.assertRaisesRegex(ValueError, 'unrelated credential'):
            self.checked()

    def test_current_process_and_rows_must_match_fresh_evidence(self):
        self.current['process'] = 'changed'
        with self.assertRaisesRegex(ValueError, 'process or cipher differ'):
            self.checked()
        self.current['process'] = self.receipt['after']['live']['process']
        self.current['credentials'] = self.cold['credentials']
        with self.assertRaisesRegex(ValueError, 'enrolled rows'):
            self.checked()

    def test_renewal_no_write_boundary_and_artifacts(self):
        self.receipt['after']['semantic']['tables'] = 'changed'
        with self.assertRaisesRegex(ValueError, 'protected files'):
            self.checked()
        self.receipt['after']['semantic']['tables'] = self.receipt['before']['semantic']['tables']
        self.receipt['after']['protected']['filesystem'] = 'changed'
        with self.assertRaisesRegex(ValueError, 'protected files'):
            self.checked()

    def test_cutoff_is_admission_only_and_cannot_declare_renewal_early(self):
        with self.assertRaisesRegex(ValueError, 'validity insufficient'):
            self.checked(now=self.now + 1)
        self.assertEqual(self.checked(now=self.now + 8000, require_valid=False)['requiredValiditySeconds'], 0)
        with self.assertRaisesRegex(ValueError, 'Actual enrolled rows'):
            self.checked(now=self.now - 1)

    def test_review_refusal_and_probe_are_explicitly_bound(self):
        self.receipt['priorReviewEvidenceSHA256'] = {**e.ARCHIVED_ASSETS, 'refusal': 'f' * 64}
        with self.assertRaisesRegex(ValueError, 'plan review'):
            self.checked()
        self.receipt['priorReviewEvidenceSHA256'] = e.ARCHIVED_ASSETS
        self.receipt['providerProbe'] = {**e.PROBE, 'httpStatus': 401}
        with self.assertRaisesRegex(ValueError, 'Actual provider'):
            self.checked()

    def test_exclusive_attempt_and_secret_free_packet(self):
        packet = {'schema': e.SCHEMA, 'phase': 'inspect', 'sourceManifestSHA256': 'e' * 64,
                  'qualificationSHA256': 'd' * 64, 'executionHost': e.HOST}
        self.assertEqual(operation.packet_from(e.encoded(packet), 'e' * 64), packet)
        with self.assertRaisesRegex(ValueError, 'Exact authorized renewal'):
            operation.packet_from(e.encoded({**packet, 'key': 'synthetic'}), 'e' * 64)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'attempt.json'
            operation.exclusive(path, packet)
            with self.assertRaises(FileExistsError):
                operation.exclusive(path, {**packet, 'changed': True})
            self.assertEqual(path.read_bytes(), e.encoded(packet))

    def test_native_apply_requires_one_update_and_fresh_verify_requires_zero(self):
        e.api_readback(self.receipt['nativeUpdateReadback'], 'apply')
        e.api_readback(self.receipt['freshProcessReadback'], 'verify')
        self.receipt['freshProcessReadback']['nativeUpdateCount'] = 1
        with self.assertRaisesRegex(ValueError, 'same-ID update readback'):
            self.checked()


if __name__ == '__main__':
    unittest.main()
