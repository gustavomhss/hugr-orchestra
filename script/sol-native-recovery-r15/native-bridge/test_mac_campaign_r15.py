"""Adversarial source-only checks for Mac campaign receipt binding."""
import copy
import hashlib
import json
import types
import unittest

import bridge_common_r15 as b
import mac_campaign_r15 as campaign
import mac_host_r15


class MacCampaignTests(unittest.TestCase):
    def setUp(self):
        self.host = {'kind': 'mac-local', 'bootID': 'a7dd9a95-3340-4680-8210-b12f73ea3391',
            'hostname': 'owner-mac', 'operatorUID': 501, 'runtimePID': 42,
            'runtimeStartedAt': 'Wed Dec  2 00:00:00 2026', 'runtimeRoot': '/private/runtime',
            'profileRoot': '/private/profile', 'caseWorktree': '/private/case',
            'runtimeCommit': 'a' * 40, 'runtimeTree': 'b' * 40}
        self.host['hostID'] = hashlib.sha256(json.dumps(self.host, sort_keys=True,
            separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()
        self.env = {'macHost': mac_host_r15,
            'credentials': types.SimpleNamespace(HISTORY={})}
        self.retained = {name: b.asset((name + '-historical').encode())
            for name in ('coldReceipt', 'coldGate', 'refreshReceipt')}
        self.env['credentials'].HISTORY = {name + 'SHA256': b.sha(b.unpack(asset))
            for name, asset in self.retained.items()}
        self.binding = {'schema': 'sol-mac-binding-r15-v1', 'executionHost': self.host,
            'credentialID': 'credential-id', 'credentialGateSHA256': 'c' * 64,
            'credentialReaderSourceSHA256': 'd' * 64}
        self.credential = {'credentialID': 'credential-id', 'gateSHA256': 'c' * 64,
            'equalityVerified': True, 'hostID': self.host['hostID']}
        self.execution = {'schema': campaign.EXECUTION_SCHEMA,
            'binding': b.asset(b.encoded(self.binding)),
            'observation': b.asset(b.encoded({'executionHost': self.host})),
            'credential': b.asset(b.encoded(self.credential)),
            'lease': b.asset(b.encoded({'hostID': self.host['hostID']})),
            'pathMap': b.asset(b.encoded({'executionHost': self.host})),
            'runtimeLineage': b.asset(b.encoded({'sourceManifestSHA256': 'e' * 64}))}

    def cold_bundle(self):
        gate = {'executionHost': self.host, 'sourceManifestSHA256': 'f' * 64,
            'readerSourceSHA256': 'd' * 64, 'credentialID': 'credential-id',
            'readMode': 'native-credential-table-readonly', 'equalityVerified': True,
            'noPlaintextCredentialEmitted': True}
        gate_raw = b.encoded(gate); gate_sha = b.sha(gate_raw)
        self.binding['credentialGateSHA256'] = gate_sha
        self.execution['binding'] = b.asset(b.encoded(self.binding))
        self.credential['gateSHA256'] = gate_sha
        self.execution['credential'] = b.asset(b.encoded(self.credential))
        inspected = {'schema': 'mac-reader-check', 'executionHost': self.host,
            'gateSHA256': gate_sha, 'readMode': 'native-credential-table-readonly',
            'nativeUpdatePerformed': False}
        history = {name: asset for name, asset in self.retained.items()}
        return {'schema': campaign.COLD_SCHEMA, 'executionHost': self.host,
            'gateSHA256': gate_sha, 'gate': b.asset(gate_raw),
            'inspection': b.asset(b.encoded(inspected)), 'receipt': b.asset(b.encoded(inspected)),
            'history': b.asset(b.encoded(history))}

    def test_execution_assets_reject_host_and_source_tampering(self):
        self.assertEqual(campaign.check_execution_state(self.execution, self.host, 'e' * 64), self.execution)
        altered = copy.deepcopy(self.execution)
        altered['lease'] = b.asset(b.encoded({'hostID': '0' * 64}))
        with self.assertRaises(ValueError):
            campaign.check_execution_state(altered, self.host, 'e' * 64)
        with self.assertRaises(ValueError):
            campaign.check_execution_state(self.execution, self.host, '0' * 64)

    def test_cold_evidence_binds_native_credential_and_original_history(self):
        bundle = self.cold_bundle()
        checked = campaign.cold(bundle, {'executionHost': self.host}, self.execution, self.env)
        self.assertEqual(checked['gateSHA256'], bundle['gateSHA256'])
        altered = copy.deepcopy(bundle)
        gate = json.loads(b.unpack(altered['gate'])); gate['credentialID'] = 'other'
        altered['gate'] = b.asset(b.encoded(gate))
        with self.assertRaises(ValueError):
            campaign.cold(altered, {'executionHost': self.host}, self.execution, self.env)

    def test_cold_evidence_rejects_native_update_or_history_replacement(self):
        bundle = self.cold_bundle()
        altered = copy.deepcopy(bundle)
        receipt = json.loads(b.unpack(altered['receipt'])); receipt['nativeUpdatePerformed'] = True
        altered['receipt'] = b.asset(b.encoded(receipt))
        with self.assertRaises(ValueError):
            campaign.cold(altered, {'executionHost': self.host}, self.execution, self.env)
        altered = self.cold_bundle()
        altered['history'] = b.asset(b.encoded({'coldReceipt': self.retained['coldReceipt'],
            'coldGate': self.retained['coldGate'], 'refreshReceipt': b.asset(b'changed')}))
        with self.assertRaises(ValueError):
            campaign.cold(altered, {'executionHost': self.host}, self.execution, self.env)

    def test_cold_evidence_rejects_execution_binding_host_mismatch(self):
        bundle = self.cold_bundle()
        altered = copy.deepcopy(self.execution)
        binding = json.loads(b.unpack(altered['binding']))
        binding['executionHost'] = dict(self.host, hostID='0' * 64)
        altered['binding'] = b.asset(b.encoded(binding))
        with self.assertRaises(ValueError):
            campaign.cold(bundle, {'executionHost': self.host}, altered, self.env)


if __name__ == '__main__':
    unittest.main()
