"""Offline boundary checks; run only on hosted CI."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

ENTRY = Path(__file__).resolve().parents[2] / 'sol-mac-native' / 'historical_control.py'
spec = importlib.util.spec_from_file_location('historical_control_test', ENTRY)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class HistoricalBoundary(unittest.TestCase):
    def test_config_rejects_unqualified_manifest_before_loading_source(self):
        with self.assertRaises(ValueError):
            module.validate_config({'nativeManifestSHA256': '0' * 64})

    def test_reader_rejects_symlink_and_accepts_exact_regular_bytes(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'receipt.json'
            path.write_bytes(b'{"actual":true}')
            link = Path(temporary) / 'alias.json'
            link.symlink_to(path)
            self.assertEqual(module.read(path), b'{"actual":true}')
            with self.assertRaises((ValueError, OSError)):
                module.read(link)

    def test_historical_verifier_rejects_empty_proof(self):
        with self.assertRaises(ValueError):
            module.run_original({}, b'')


if __name__ == '__main__':
    unittest.main()
