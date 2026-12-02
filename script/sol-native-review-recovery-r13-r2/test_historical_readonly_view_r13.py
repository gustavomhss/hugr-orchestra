"""Linux synthetic guards for the separate historical readonly view; no native calls."""
from contextlib import ExitStack
import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
from unittest import mock

import historical_readonly_view_r13 as view

HOST = {'runID': 999111, 'jobID': 999222, 'attempt': 1, 'workflowSource': 'a' * 40,
        'branch': 'sol-v10-transport'}
MANIFEST = 'b' * 64

class HistoricalViewTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.source = self.root / view.SOURCE_RELATIVE
        self.source.mkdir(parents=True, mode=0o700)
        self.target = self.root / view.VIEW_RELATIVE
        self.raw = {'transport-map.json': b'{"synthetic":"transport"}\n',
                    'historical-transport-map-v9.json': b'{"synthetic":"historical"}\n'}
        for name, raw in self.raw.items():
            path = self.source / name
            path.write_bytes(raw)
            path.chmod(0o600)
        job = self.root / 'operator/actions-job-id'
        job.write_text(str(HOST['jobID']) + '\n')
        job.chmod(0o600)
        self.context = {'mapping': {'executionHost': dict(HOST)},
                        'hashes': {'bindingSHA256': 'c' * 64, 'transportMapSHA256': 'd' * 64,
                                   'restorationReadbackSHA256': 'e' * 64}}
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.stack.enter_context(mock.patch.object(view, 'ROOT', self.root))
        self.stack.enter_context(mock.patch.object(view, 'MAPS',
             {name: (len(raw), view.sha(raw)) for name, raw in self.raw.items()}))
        self.stack.enter_context(mock.patch.dict(os.environ, GITHUB_RUN_ID=str(HOST['runID']),
                                               GITHUB_RUN_ATTEMPT=str(HOST['attempt'])))

    def stage(self):
        return view.ensure_view(self.context, MANIFEST, create=True)

    def test_copies_are_0400_and_originals_keep_bytes_and_metadata(self):
        before = view.sources()
        result = self.stage()
        self.assertEqual(view.sources(), before)
        self.assertEqual(stat.S_IMODE(self.target.stat().st_mode), 0o700)
        self.assertEqual({p.name for p in self.target.iterdir()}, set(self.raw) | {'readback.json'})
        self.assertFalse(result['receipt']['nativeInputSubmitted'])
        self.assertTrue(result['receipt']['originalsUnchanged'])
        self.assertEqual(result['readbackSHA256'], view.sha((self.target / 'readback.json').read_bytes()))
        for row in result['receipt']['files']:
            self.assertEqual(row['source']['mode'], 0o600)
            self.assertEqual(row['view']['mode'], 0o400)
            self.assertEqual(row['source']['sha256'], row['view']['sha256'])
            self.assertNotEqual((row['source']['device'], row['source']['inode']),
                                (row['view']['device'], row['view']['inode']))

    def test_complete_view_reuse_is_readonly_and_wrong_manifest_is_refused(self):
        first = self.stage()
        before = {p.name: view.metadata(p, p.stat()) for p in self.target.iterdir()}
        self.assertEqual(view.ensure_view(self.context, MANIFEST), first)
        self.assertEqual(view.ensure_view(self.context, MANIFEST, create=True), first)
        self.assertEqual({p.name: view.metadata(p, p.stat()) for p in self.target.iterdir()}, before)
        with self.assertRaises(ValueError):
            view.ensure_view(self.context, 'f' * 64)

    def test_absent_view_requires_inspection_before_admission_or_observation(self):
        with self.assertRaises(ValueError):
            view.ensure_view(self.context, MANIFEST)
        self.assertFalse(self.target.exists())

    def test_preexisting_partial_directory_fails_closed_without_completing_it(self):
        self.target.mkdir(mode=0o700)
        (self.target / 'transport-map.json').write_bytes(self.raw['transport-map.json'])
        before = list(self.target.iterdir())
        with self.assertRaises(ValueError):
            self.stage()
        self.assertEqual(list(self.target.iterdir()), before)
        self.assertFalse((self.target / 'readback.json').exists())

    def test_changed_source_bytes_refused_before_view_creation(self):
        (self.source / 'transport-map.json').write_bytes(b'changed')
        with self.assertRaises(ValueError):
            self.stage()
        self.assertFalse(self.target.exists())

    def test_wrong_source_mode_refused_without_chmod_or_view_creation(self):
        path = self.source / 'transport-map.json'
        path.chmod(0o400)
        with self.assertRaises(ValueError):
            self.stage()
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o400)
        self.assertFalse(self.target.exists())

    def test_source_symlink_refused_before_view_creation(self):
        path = self.source / 'transport-map.json'
        elsewhere = self.root / 'retained-source'
        path.rename(elsewhere)
        path.symlink_to(elsewhere)
        with self.assertRaises(ValueError):
            self.stage()
        self.assertFalse(self.target.exists())

    def test_source_hardlink_refused_before_view_creation(self):
        os.link(self.source / 'transport-map.json', self.root / 'extra-link')
        with self.assertRaises(ValueError):
            self.stage()
        self.assertFalse(self.target.exists())

    def test_wrong_actual_host_refused_before_view_creation(self):
        with mock.patch.dict(os.environ, GITHUB_RUN_ID='1'):
            with self.assertRaises(ValueError):
                self.stage()
        self.assertFalse(self.target.exists())

    def test_changed_view_after_staging_is_refused(self):
        self.stage()
        path = self.target / 'transport-map.json'
        path.chmod(0o600)
        path.write_bytes(b'changed')
        path.chmod(0o400)
        with self.assertRaises(ValueError):
            view.ensure_view(self.context, MANIFEST)

    def test_changed_original_metadata_after_staging_is_refused(self):
        self.stage()
        path = self.source / 'transport-map.json'
        before = path.stat()
        os.utime(path, ns=(before.st_atime_ns, before.st_mtime_ns + 1_000_000_000))
        with self.assertRaises(ValueError):
            view.ensure_view(self.context, MANIFEST)

    def test_composition_only_redirects_one_exact_anchor_and_keeps_legacy_guard(self):
        original = "common\n" + view.ANCHOR + "need(mode == 0o400, 'legacy readonly guard')\n"
        adapted = view.adapt_composition(original)
        self.assertEqual(adapted, original.replace(view.ANCHOR, view.REPLACEMENT, 1))
        self.assertEqual(adapted.replace(view.REPLACEMENT, view.ANCHOR, 1), original)
        self.assertIn("need(mode == 0o400, 'legacy readonly guard')", adapted)
        for invalid in ('no anchor', original + view.ANCHOR, adapted):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                view.adapt_composition(invalid)

if __name__ == '__main__':
    unittest.main()
