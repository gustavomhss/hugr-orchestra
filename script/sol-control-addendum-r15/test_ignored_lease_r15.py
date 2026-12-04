"""Linux kernel lease adversarial proof, using genuine separate writer processes."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

import ignored_snapshot_r15 as snapshot


@unittest.skipUnless(sys.platform.startswith('linux'), 'Linux read leases required')
class PublicReadLeaseTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.file = Path(self.temporary.name) / 'auth.fixture'
        self.file.write_bytes(b'public synthetic bytes')

    def test_existing_writer_prevents_lease_before_authorization_or_read(self):
        writer = os.open(self.file, os.O_WRONLY)
        reader = os.open(self.file, os.O_RDONLY | os.O_NOATIME)
        self.addCleanup(os.close, reader)
        self.addCleanup(os.close, writer)
        before = os.fstat(reader)
        authorized = []
        with self.assertRaisesRegex(snapshot.Hold, 'read lease'):
            snapshot._public_hash_with_lease(reader, before, lambda: authorized.append(True))
        self.assertEqual(authorized, [])
        self.assertEqual(self.file.read_bytes(), b'public synthetic bytes')

    def test_new_writer_is_blocked_and_break_causes_hold(self):
        reader = os.open(self.file, os.O_RDONLY | os.O_NOATIME)
        self.addCleanup(os.close, reader)
        before = os.fstat(reader)
        child = []
        program = ("import os,sys;print('OPENING',flush=True);"
                   "f=os.open(sys.argv[1],os.O_WRONLY|os.O_TRUNC);os.write(f,b'after lease');"
                   "os.close(f);print('WROTE',flush=True)")
        def authorize():
            process = subprocess.Popen([sys.executable, '-c', program, str(self.file)],
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            child.append(process)
            self.assertEqual(process.stdout.readline().strip(), 'OPENING')
            # A kernel break signal must interrupt the protected interval; the
            # competing open cannot complete until the lease has been released.
            time.sleep(5)
        try:
            with self.assertRaisesRegex(snapshot.Hold, 'lease'):
                snapshot._public_hash_with_lease(reader, before, authorize)
        finally:
            if child:
                try: stdout, stderr = child[0].communicate(timeout=10)
                except subprocess.TimeoutExpired:
                    child[0].kill(); stdout, stderr = child[0].communicate(timeout=5)
                    self.fail('writer remained blocked after lease release')
                self.assertEqual(child[0].returncode, 0, stderr)
                self.assertIn('WROTE', stdout)
        self.assertEqual(self.file.read_bytes(), b'after lease')


class CaseLockLineageTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.git('init', '-q')
        (self.root / 'bun.lock').write_bytes(b'synthetic locked dependency tree\n')
        (self.root / 'candidate.ts').write_text('before\n')
        self.git('add', 'bun.lock', 'candidate.ts')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'case')
        self.commit = self.git('rev-parse', '--verify', 'HEAD^{commit}').decode().strip()
        self.lock = hashlib.sha256((self.root / 'bun.lock').read_bytes()).hexdigest()
        self.receipt = {'caseCommit': self.commit, 'lockfile': {'path': 'bun.lock', 'sha256': self.lock}}

    def git(self, *args):
        env = {'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
               'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0'}
        return subprocess.run(['git', '-C', str(self.root), *args], check=True, capture_output=True, env=env).stdout

    def test_legitimate_candidate_head_does_not_change_frozen_lock_lineage(self):
        (self.root / 'candidate.ts').write_text('after\n')
        self.git('add', 'candidate.ts')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'candidate')
        self.assertNotEqual(self.git('rev-parse', 'HEAD').decode().strip(), self.commit)
        snapshot._verify_case_lock(str(self.root), self.receipt, self.commit, self.lock)

    def test_lockfile_drift_and_receipt_lineage_mismatch_hold(self):
        (self.root / 'bun.lock').write_bytes(b'changed synthetic dependency tree\n')
        with self.assertRaisesRegex(snapshot.Hold, 'lockfile drift'):
            snapshot._verify_case_lock(str(self.root), self.receipt, self.commit, self.lock)
        (self.root / 'bun.lock').write_bytes(b'synthetic locked dependency tree\n')
        with self.assertRaisesRegex(snapshot.Hold, 'binding mismatch'):
            snapshot._verify_case_lock(str(self.root), self.receipt, 'f' * 40, self.lock)
        with self.assertRaisesRegex(snapshot.Hold, 'binding mismatch'):
            snapshot._verify_case_lock(str(self.root), self.receipt, self.commit, '0' * 64)


if __name__ == '__main__': unittest.main()
