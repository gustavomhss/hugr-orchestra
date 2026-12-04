"""Real Git fixtures for declared dependency-root links; no external waiver."""
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import ignored_snapshot_r15 as snapshots
import public_install_r15 as public_install


class CrossCohortTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.case = self.root / 'case'; self.case.mkdir()
        self.git('init', '-q')
        (self.case / '.gitignore').write_text('dep-a/\ndep-b/\n')
        (self.case / 'bun.lock').write_bytes(b'synthetic dependency lock\n')
        self.git('add', '.gitignore', 'bun.lock')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'case')
        self.commit = self.git('rev-parse', '--verify', 'HEAD^{commit}').decode().strip()
        self.lock = hashlib.sha256((self.case / 'bun.lock').read_bytes()).hexdigest()
        self.a = self.case / 'dep-a'; self.a.mkdir()
        self.b = self.case / 'dep-b'; self.b.mkdir()
        (self.b / 'public.bin').write_bytes(b'approved fixture')
        self.c = self.root / 'undeclared'; self.c.mkdir()
        (self.c / 'outside.bin').write_bytes(b'outside fixture')
        self.cohort = {'dep-a': str(self.a), 'dep-b': str(self.b)}
        self.owner = self.root / 'owner'; self.owner.mkdir()
        self.output = self.owner / 'receipt.json'
        self.host = {'runID': 1, 'jobID': 2, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'fixture'}

    def git(self, *args):
        env = {'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
               'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0'}
        return subprocess.run(['git', '-C', str(self.case), *args], check=True, capture_output=True, env=env).stdout

    def receipt(self):
        return public_install.capture(self.case, self.cohort, self.owner, self.host, self.commit, self.lock, self.output)

    def test_link_into_other_declared_root_is_recorded_without_descending(self):
        (self.a / 'other').symlink_to(self.b, target_is_directory=True)
        receipt = self.receipt()
        result = snapshots.snapshot(self.case, self.cohort, receipt, case_commit=self.commit, case_lock_sha256=self.lock)
        rows = {entry['path']: entry for entry in result['entries']}
        self.assertEqual(rows['dep-a/other']['kind'], 'link')
        self.assertNotIn('dep-a/other/public.bin', rows)
        self.assertIn('dep-b/public.bin', rows)
        snapshots.compare(result, snapshots.snapshot(self.case, self.cohort, receipt,
                                                      case_commit=self.commit, case_lock_sha256=self.lock))

    def test_link_into_undeclared_root_holds_in_capture_and_snapshot(self):
        (self.a / 'outside').symlink_to(self.c, target_is_directory=True)
        with self.assertRaisesRegex(snapshots.Hold, 'cohort escape'):
            self.receipt()
        with self.assertRaisesRegex(snapshots.Hold, 'unapproved symbolic link'):
            snapshots.snapshot(self.case, self.cohort)


if __name__ == '__main__': unittest.main()
