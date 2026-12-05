"""Synthetic receipt tests; no host, credential, or runtime evidence is read."""
import copy
import unittest

import continuation_credential_r15 as c


class ContinuationReceiptTests(unittest.TestCase):
    def setUp(self):
        self.auth = b'{"synthetic":true}\n'
        self.host = {'runID': 9, 'jobID': 8, 'attempt': 2,
                     'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
        self.cold = {'executionHost': self.host, 'gateSHA256': c.GATE_SHA,
                     'receiptSHA256': 'b' * 64, 'transportPins': {'bindingSHA256': 'c' * 64},
                     'credentials': self.rows(10)}
        self.current_before = self.snapshot(self.rows(10))
        self.current_after = self.snapshot(self.rows(11))
        self.receipt = {'schema': c.SCHEMA, 'state': c.STATE,
            'sourceManifestSHA256': 'd' * 64, 'executionHost': self.host,
            'originalColdGateSHA256': c.GATE_SHA, 'authorizationSHA256': c.sha(self.auth),
            'baselineSHA256': c.BASE_SHA, 'credentialID': c.CID,
            'changedCredentialColumns': ['value', 'time_updated'],
            'nativeInputSubmitted': False, 'providerTurnSubmitted': False, 'runtimeRestarted': False,
            'nativeInspection': {'mode': 'inspect'}, 'nativeUpdate': {'mode': 'apply'},
            'nativeVerify': {'mode': 'verify', 'candidateExpiresAtEpoch': c.MIN_EXPIRY + 1000},
            'beforeCurrent': self.current_before, 'afterCurrent': self.current_after,
            'boundaryBefore': {'database': {'event': 'unchanged'}, 'authoring': {'tables': 'unchanged'}},
            'boundaryAfter': {'database': {'event': 'unchanged'}, 'authoring': {'tables': 'unchanged'}},
            'providerProbe': {'url': 'https://api.x.ai/v1/models', 'httpStatus': 200,
                              'model': 'grok-4.7', 'modelPresent': True},
            'candidateExpiresAtEpoch': c.MIN_EXPIRY + 1000}
        for field, mode in (('nativeInspection', 'inspect'), ('nativeUpdate', 'apply'), ('nativeVerify', 'verify')):
            self.receipt[field] = {'schema': 'sol-native-continuation-credential-api-r15', 'mode': mode,
                'credentialID': c.CID, 'providerID': 'xai', 'label': c.LABEL,
                'metadataSHA256': 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1',
                'rawCredentialCount': 9, 'otherEncryptedPlaceholderCount': 8,
                'targetBeforeDecodedKey': True, 'targetAfterDecodedKey': True,
                'otherCredentialCiphertextsUnchanged': True, 'identityPreserved': True,
                'storedKeyMatchesCandidate': mode != 'inspect', 'nativeUpdateCount': int(mode == 'apply')}
            if mode != 'inspect':
                self.receipt[field]['candidateExpiresAtEpoch'] = self.receipt['candidateExpiresAtEpoch']
        boundary = {'current': {key: self.current_before.get(key) for key in c.STABLE_CURRENT},
                    'database': {'pendingInputs': 0, 'enabledSchedules': 0, 'runningScheduledTasks': 0,
                                 'preservedPrefixes': {'synthetic': True}, 'aggregateHeads': [{'sequence': 7}],
                                 'schemaSHA256': 'a' * 64, 'nonCredentialTables': {'event': 'b' * 64}},
                    'authoring': {'schemaSHA256': 'c' * 64, 'tables': {'workflow': 'd' * 64}},
                    'protectedCohortSHA256': 'e' * 64}
        self.receipt['boundaryBefore'] = copy.deepcopy(boundary)
        self.receipt['boundaryAfter'] = copy.deepcopy(boundary)

    @staticmethod
    def rows(updated):
        rows = [{'id': f'cred-{index}', 'valueClass': 'sealed', 'valueSHA256': str(index) * 64,
                 'time_updated': 10, 'integration_id': None, 'label': f'other-{index}',
                 'connector_id': None, 'method_id': None, 'active': None} for index in range(8)]
        rows.append({'id': c.CID, 'valueClass': 'sealed', 'valueSHA256': ('e' if updated == 10 else 'd') * 64,
                     'time_updated': updated, 'integration_id': 'xai', 'label': c.LABEL,
                     'connector_id': None, 'method_id': None, 'active': None})
        return sorted(rows, key=lambda row: row['id'])

    def snapshot(self, rows):
        return {'executionHost': self.host, 'gateSHA256': c.GATE_SHA,
            'receiptSHA256': self.cold['receiptSHA256'], 'transportPins': self.cold['transportPins'],
            'runtime': {'commit': 'fixture'}, 'process': {'pid': 1}, 'cipherFile': {'inode': 2},
            'nativeBinary': {'sha256': 'f' * 64}, 'baselineArtifact': {'fixture': True},
            'hostedReview': {'fixture': True}, 'configurationSHA256': 'a' * 64,
            'semantic': {'sourceSessions': [{'id': 'synthetic'}], 'parentPrefix': {'seq': 7}},
            'credentials': rows}

    def test_exact_synthetic_receipt_is_accepted(self):
        self.assertEqual(c.check_receipt(self.receipt, self.auth, 'd' * 64, self.cold), c.MIN_EXPIRY + 1000)

    def test_rejects_other_credential_or_process_changes(self):
        bad = copy.deepcopy(self.receipt)
        bad['afterCurrent']['credentials'][0]['valueSHA256'] = 'f' * 64
        with self.assertRaises(ValueError):
            c.check_receipt(bad, self.auth, 'd' * 64, self.cold)
        bad = copy.deepcopy(self.receipt)
        bad['afterCurrent']['process']['pid'] = 2
        with self.assertRaises(ValueError):
            c.check_receipt(bad, self.auth, 'd' * 64, self.cold)

    def test_rejects_wrong_authorization_source_and_short_expiry(self):
        with self.assertRaises(ValueError):
            c.check_receipt(self.receipt, b'other', 'd' * 64, self.cold)
        bad = copy.deepcopy(self.receipt)
        bad['candidateExpiresAtEpoch'] = c.MIN_EXPIRY - 1
        with self.assertRaises(ValueError):
            c.check_receipt(bad, self.auth, 'd' * 64, self.cold)

    def test_rejects_extra_updated_row_or_changed_native_phase(self):
        bad = copy.deepcopy(self.receipt)
        bad['afterCurrent']['credentials'][1]['time_updated'] += 1
        with self.assertRaises(ValueError):
            c.check_receipt(bad, self.auth, 'd' * 64, self.cold)
        bad = copy.deepcopy(self.receipt)
        bad['nativeUpdate']['mode'] = 'inspect'
        with self.assertRaises(ValueError):
            c.check_receipt(bad, self.auth, 'd' * 64, self.cold)


if __name__ == '__main__':
    unittest.main()
