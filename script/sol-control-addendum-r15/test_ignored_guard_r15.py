"""Linux integration tests: real Git, inotify, Unix sockets and read-only mounts."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest

import workflow_addendum_r15 as workflow

HERE = Path(__file__).resolve().parent


def digest(data):
    return hashlib.sha256(data).hexdigest()


@unittest.skipUnless(sys.platform.startswith('linux'), 'Linux inotify and bubblewrap required')
class GuardIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.case = self.root / 'case'
        self.case.mkdir()
        self.git('init', '-q')
        (self.case / '.gitignore').write_text('cache/\n')
        (self.case / 'tracked.txt').write_text('tracked\n')
        self.git('add', '.gitignore', 'tracked.txt')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture')
        self.dep = self.case / 'cache'
        self.dep.mkdir()
        (self.dep / 'item').write_bytes(b'fixture dependency')
        self.owner = self.root / 'owner'
        self.owner.mkdir()
        self.source = self.owner / 'source'
        self.source.mkdir()
        rows = []
        for name in ('ignored_guard_r15.py', 'ignored_snapshot_r15.py', 'ignored_watch_r15.py', 'coercion_addendum_r15.py', 'public_install_r15.py'):
            data = (HERE / name).read_bytes()
            (self.source / name).write_bytes(data)
            (self.source / name).chmod(0o400)
            rows.append({'path': name, 'bytes': len(data), 'sha256': digest(data)})
        manifest = {'schema': 'sol-control-addendum-source-r15', 'entrypoint': 'coercion_addendum_r15.py',
                    'guardEntrypoint': 'ignored_guard_r15.py', 'files': rows}
        manifest_bytes = json.dumps(manifest, sort_keys=True, separators=(',', ':')).encode()
        self.manifest = self.source / 'source-manifest.json'
        self.manifest.write_bytes(manifest_bytes)
        self.manifest.chmod(0o400)
        self.manifest_sha = digest(manifest_bytes)
        self.state = self.owner / 'watch.json'
        self.sock = self.owner / 'watch.sock'
        self.baseline = self.owner / 'baseline.json'
        self.cohort = self.owner / 'cohort.json'
        self.cohort.write_text(json.dumps({'cache': str(self.dep)}))
        self.nonce = 'c' * 64
        self.started = int(time.time()) - 1
        self.deadline = self.started + 600
        self.host = {'runID': 11, 'jobID': 12, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'fixture'}
        st = self.case.stat()
        self.identity = {'path': str(self.case), 'device': st.st_dev, 'inode': st.st_ino}
        self.binding = {'executionHost': self.host, 'taskIntentSHA256': 'd' * 64, 'caseCommit': 'b' * 40,
                        'caseIdentity': self.identity, 'sourceManifestSHA256': self.manifest_sha,
                        'hostJobStartedAtEpoch': self.started, 'deadlineEpoch': self.deadline}
        self.binding_file = self.owner / 'binding.json'
        self.binding_file.write_text(json.dumps(self.binding))
        args = [sys.executable, '-B', str(self.source / 'ignored_watch_r15.py'), '--worktree', str(self.case),
                '--cohort', str(self.cohort), '--baseline', str(self.baseline), '--state', str(self.state),
                '--socket', str(self.sock), '--nonce', self.nonce, '--source-manifest-sha256', self.manifest_sha,
                '--job-start', str(self.started), '--deadline', str(self.deadline)]
        self.process = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.addCleanup(self.stop)
        self.wait_for(lambda: self.state.exists() and self.sock.exists())
        captured = subprocess.run(self.guard_args('capture') + ['--binding', str(self.binding_file), '--cohort', str(self.cohort)],
                                  capture_output=True, text=True, timeout=60)
        self.assertEqual(captured.returncode, 0, captured.stderr)
        result = json.loads(captured.stdout)
        self.baseline_sha = result['sha256']
        self.baseline_bytes = result['bytes']

    def git(self, *args):
        subprocess.run(['git', '-C', str(self.case), *args], check=True, capture_output=True, timeout=20)

    def wait_for(self, condition):
        end = time.monotonic() + 15
        while time.monotonic() < end:
            if condition(): return
            if self.process.poll() is not None:
                self.fail('watcher exited: ' + self.process.stderr.read().decode(errors='replace'))
            time.sleep(0.02)
        self.fail('watcher did not become ready')

    def stop(self):
        if self.process.poll() is None:
            self.process.send_signal(signal.SIGCONT)
            self.process.terminate()
            try: self.process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5)
        self.process.stdout.close()
        self.process.stderr.close()

    def guard_args(self, mode='verify'):
        return [sys.executable, '-B', str(self.source / 'ignored_guard_r15.py'), mode,
                '--source-directory', str(self.source), '--source-manifest-sha256', self.manifest_sha,
                '--baseline', str(self.baseline), '--watch-state', str(self.state), '--worktree', str(self.case)]

    def verify_args(self, phase='wp0'):
        return self.guard_args() + ['--baseline-sha256', self.baseline_sha,
            '--baseline-bytes', str(self.baseline_bytes), '--phase', phase]

    def verify(self, phase='wp0'):
        return subprocess.run(self.verify_args(phase), capture_output=True, text=True, timeout=90)

    def request(self, value):
        with socket.socket(socket.AF_UNIX) as client:
            client.settimeout(30)
            client.connect(str(self.sock))
            client.sendall((json.dumps(value) + '\n').encode())
            data = b''
            while not data.endswith(b'\n'):
                part = client.recv(4096)
                if not part: break
                data += part
        return json.loads(data) if data else None

    def test_read_only_verification_requires_new_drained_progress(self):
        before = json.loads(self.state.read_text())
        started = time.monotonic_ns()
        first = self.verify('wp0')
        self.assertEqual(first.returncode, 0, first.stderr)
        after = json.loads(self.state.read_text())
        self.assertGreater(after['sequence'], before['sequence'])
        self.assertGreater(after['drainedMonotonicNS'], started)
        self.assertEqual(after['nonce'], self.nonce)
        self.assertEqual(after['baselineSHA256'], self.baseline_sha)
        later = self.verify('wp2-after')
        self.assertEqual(later.returncode, 0, later.stderr)
        self.assertGreater(json.loads(self.state.read_text())['sequence'], after['sequence'])

    def test_baseline_rebind_is_irreversible_hold(self):
        self.request({'operation': 'bind', 'nonce': self.nonce, 'baselineSHA256': self.baseline_sha,
                      'requestID': '3' * 64})
        self.process.wait(timeout=10)
        self.assertTrue(json.loads(self.state.read_text())['dirty'])
        self.assertNotEqual(self.verify().returncode, 0)

    def test_wrong_nonce_causes_hold(self):
        self.request({'nonce': 'wrong', 'baselineSHA256': self.baseline_sha, 'phase': 'wp0', 'requestID': '4' * 64})
        self.process.wait(timeout=10)
        self.assertTrue(json.loads(self.state.read_text())['dirty'])
        self.assertNotEqual(self.verify().returncode, 0)

    def test_transient_ignored_write_and_restore_still_holds(self):
        target = self.dep / 'item'
        original = target.read_bytes()
        target.write_bytes(b'transient')
        target.write_bytes(original)
        self.process.wait(timeout=10)
        self.assertTrue(json.loads(self.state.read_text())['dirty'])
        self.assertNotEqual(self.verify('wp2-before').returncode, 0)

    def test_stopped_watcher_and_stale_state_hold(self):
        self.process.send_signal(signal.SIGSTOP)
        state = json.loads(self.state.read_text())
        state['updatedAt'] = time.time() - 20
        self.state.write_text(json.dumps(state))
        self.assertNotEqual(self.verify().returncode, 0)
        self.process.send_signal(signal.SIGCONT)
        self.process.terminate()
        self.process.wait(timeout=10)
        self.assertNotEqual(self.verify().returncode, 0)

    def test_readonly_mount_bootstrap_and_negative_pins(self):
        bwrap = shutil.which('bwrap')
        self.assertIsNotNone(bwrap, 'bubblewrap is required on this qualification lane')
        wrap = [bwrap, '--unshare-all', '--unshare-user', '--disable-userns', '--die-with-parent',
                '--new-session', '--cap-drop', 'ALL', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
                '--perms', '1777', '--tmpfs', '/dev/shm', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
                '--setenv', 'TMPDIR', '/dev/shm', '--chdir', '/dev/shm', '--', '/usr/bin/python3', '-I', '-c']
        probe = "import os,sys;\nfor p in sys.argv[1:]:\n try: f=os.open(p,os.O_WRONLY);os.close(f);raise SystemExit(1)\n except OSError: pass"
        denied = subprocess.run(wrap + [probe, str(self.baseline), str(self.source / 'ignored_guard_r15.py')],
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(denied.returncode, 0, denied.stderr)
        selected = {k: self.binding[k] for k in ('executionHost', 'taskIntentSHA256', 'caseCommit',
                                                 'caseIdentity', 'sourceManifestSHA256')}
        entry = str(self.source / 'ignored_guard_r15.py')
        bootstrap_args = [str(self.source), self.manifest_sha, str(self.baseline), self.baseline_sha,
                          str(self.baseline_bytes), json.dumps(selected), entry] + self.verify_args()[3:]
        checked = subprocess.run(wrap + [workflow.BOOTSTRAP] + bootstrap_args, capture_output=True, text=True, timeout=90)
        self.assertEqual(checked.returncode, 0, checked.stderr)
        bootstrap_args[1] = '0' * 64
        bad = subprocess.run(wrap + [workflow.BOOTSTRAP] + bootstrap_args, capture_output=True, text=True, timeout=30)
        self.assertNotEqual(bad.returncode, 0)
        self.assertIn('source manifest mismatch', bad.stderr)


if __name__ == '__main__': unittest.main()
