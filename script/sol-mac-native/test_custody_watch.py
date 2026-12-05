import json
import os
from pathlib import Path
import stat
import tempfile
import unittest

import custody_watch

class AtomicReceiptTests(unittest.TestCase):
    def test_refresh_replaces_complete_private_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'lease.json'
            custody_watch.atomic(path, {'sequence': 1, 'nonce': 'a' * 32})
            custody_watch.atomic(path, {'sequence': 2, 'nonce': 'a' * 32})
            self.assertEqual(json.loads(path.read_bytes()), {'sequence': 2, 'nonce': 'a' * 32})
            self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
            self.assertEqual(list(Path(directory).iterdir()), [path])

    def test_refuses_existing_symlink(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'lease.json'
            target = Path(directory) / 'target'
            target.write_text('unchanged')
            path.symlink_to(target)
            with self.assertRaises(ValueError): custody_watch.atomic(path, {'sequence': 1})
            self.assertEqual(target.read_text(), 'unchanged')

    def test_refuses_nonprivate_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            os.chmod(directory, 0o755)
            with self.assertRaises(ValueError): custody_watch.atomic(Path(directory) / 'lease', {'sequence': 1})

    def test_refresh_sequence_keeps_nonce_and_renews_expiry(self):
        binding = {'executionHost': {'hostID':'host','runtimePID':42,'runtimeStartedAt':'runtime'}, 'custodian': {'pid':43,'startedAt':'watcher'}}
        first = custody_watch.lease_value(binding, 'a'*32, 1, 1000, 'f'*64)
        second = custody_watch.lease_value(binding, 'a'*32, 2, 1005, 'f'*64)
        self.assertEqual(first['nonce'], second['nonce'])
        self.assertEqual((first['sequence'], second['sequence']), (1,2))
        self.assertEqual((first['validUntilEpoch'], second['validUntilEpoch']), (1060,1065))
        with self.assertRaises(ValueError): custody_watch.lease_value(binding, 'a'*32, 0, 1005, 'f'*64)
