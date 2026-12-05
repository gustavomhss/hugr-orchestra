"""Hosted checks for exact authorization and immutable continuation assets."""
import base64
import hashlib
import json
import unittest

import continuation_window_r15 as continuation


def asset(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
            'dataB64': base64.b64encode(raw).decode()}


class ContinuationAuthorizationTests(unittest.TestCase):
    def test_accepts_exact_owner_authorization_and_stops_at_approved_deadline(self):
        host = {'runID': 47351166105, 'jobID': 145364465956, 'attempt': 2,
                'workflowSource': '399b56172775c0a398b03f839b0acf14c15ca2e8', 'branch': 'sol-v10-transport'}
        terminal = {'schema': 'sol-ignored-watch-r15', 'dirty': True, 'reason': 'deadline',
                    'events': 0, 'pid': 12668, 'baselineSHA256': continuation.BASE_SHA,
                    'jobStart': continuation.START, 'sourceManifestSHA256': continuation.SOURCE}
        value = {'schema': 'sol-continuation-window-authorization-r15', 'executionHost': host,
                 'baseline': {'path': str(continuation.BASELINE), 'sha256': continuation.BASE_SHA,
                              'bytes': continuation.BASE_BYTES},
                 'originalWatchTerminal': asset(json.dumps(terminal).encode()),
                 'originalNativePrefix': asset(json.dumps({'throughSequence': 7926,
                                                          'rawEventsSHA256': 'a' * 64}).encode()),
                 'deadlineEpoch': continuation.DEADLINE, 'credentialBufferSeconds': 240,
                 'ownerVerbatim': continuation.OWNER, 'originalC6': continuation.C6,
                 'approvalSource': {'kind': 'direct-user-message', 'answer': continuation.OWNER}}
        raw = json.dumps(value).encode()
        self.assertTrue(continuation.owner_authorization(raw, host, continuation.DEADLINE - 1)['ownerAuthorized'])
        with self.assertRaises(ValueError):
            continuation.owner_authorization(raw, host, continuation.DEADLINE)

    def test_rejects_tampered_or_extra_asset_data(self):
        value = asset(b'actual terminal')
        self.assertEqual(continuation.unpack(value), b'actual terminal')
        with self.assertRaises(ValueError):
            continuation.unpack(dict(value, sha256='0' * 64))
        with self.assertRaises(ValueError):
            continuation.unpack(dict(value, bytes=value['bytes'] + 1))
        with self.assertRaises(ValueError):
            continuation.unpack(dict(value, extra=True))

    def test_requires_exact_direct_owner_text_and_exact_roster(self):
        with self.assertRaises(ValueError):
            continuation.authorization(b'{}', b'', b'', {}, continuation.START + 1)
        value = {'schema': 'sol-continuation-window-authorization-r15', 'executionHost': {},
                 'baseline': {'path': str(continuation.BASELINE), 'sha256': continuation.BASE_SHA, 'bytes': continuation.BASE_BYTES},
                 'originalWatchTerminal': asset(b'{}'), 'originalNativePrefix': asset(b'{}'),
                 'deadlineEpoch': continuation.DEADLINE, 'credentialBufferSeconds': 240,
                 'ownerVerbatim': continuation.OWNER,
                 'originalC6': continuation.C6,
                 'approvalSource': {'kind': 'direct-user-message', 'answer': continuation.OWNER}}
        for field, replacement in [('ownerVerbatim', 'aprovo'), ('deadlineEpoch', continuation.DEADLINE + 1),
                                   ('credentialBufferSeconds', 0), ('originalC6', {})]:
            changed = dict(value, **{field: replacement})
            with self.subTest(field=field), self.assertRaises(ValueError):
                continuation.authorization(json.dumps(changed).encode(), b'', b'', {}, continuation.START + 1)
        with self.assertRaises(ValueError):
            continuation.authorization(json.dumps(value).encode(), b'', b'', {}, continuation.DEADLINE)


if __name__ == '__main__':
    unittest.main()
