"""Behavioral tests for the fail-closed ignored dependency snapshot."""
import copy
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import ignored_snapshot_r15 as snapshots


class IgnoredSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.worktree = Path(self.temporary.name) / 'case'
        self.worktree.mkdir()
        self.git('init', '-q')
        (self.worktree / '.gitignore').write_text('vendor-cache/\n*.rogue\n')
        (self.worktree / 'tracked.txt').write_text('tracked fixture\n')
        self.git('add', '.gitignore', 'tracked.txt')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture')
        self.dependency = self.worktree / 'vendor-cache'
        self.dependency.mkdir()
        (self.dependency / 'payload.bin').write_bytes(b'approved ignored dependency bytes')
        self.cohort = {'vendor-cache': str(self.dependency.resolve(strict=True))}

    def git(self, *args):
        return subprocess.run(
            ['git', '-C', str(self.worktree), *args], check=True,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=15,
            env={'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
                 'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0', 'LC_ALL': 'C'})

    def capture(self):
        return snapshots.snapshot(self.worktree, self.cohort)

    def assert_drift_holds(self, mutate):
        baseline = self.capture()
        mutate()
        with self.assertRaises(snapshots.Hold):
            snapshots.compare(baseline, self.capture())

    def test_unchanged_approved_ignored_dependency_cohort_compares(self):
        baseline = self.capture()
        self.assertEqual(baseline['schema'], 'sol-ignored-snapshot-r15')
        self.assertEqual(baseline['cohort'], self.cohort)
        self.assertEqual([entry['path'] for entry in baseline['entries']],
                         ['vendor-cache', 'vendor-cache/payload.bin'])
        snapshots.compare(baseline, self.capture())

    def test_empty_cohort_allows_no_ignored_paths(self):
        (self.dependency / 'payload.bin').unlink()
        self.dependency.rmdir()
        (self.worktree / '.gitignore').write_text('')
        self.git('add', '.gitignore')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'clear ignore rule')
        snapshot = snapshots.snapshot(self.worktree, {})
        self.assertEqual(snapshot['cohort'], {})
        self.assertEqual(snapshot['entries'], [])

    def test_empty_cohort_holds_when_any_ignored_path_exists(self):
        with self.assertRaisesRegex(snapshots.Hold, 'unknown ignored path'):
            snapshots.snapshot(self.worktree, {})

    def test_unknown_ignored_path_holds_before_cohort_capture(self):
        rogue = self.worktree / 'unapproved.rogue'
        rogue.write_bytes(b'fixture content must not be admitted')
        with self.assertRaisesRegex(snapshots.Hold, 'unknown ignored path'):
            snapshots.snapshot(self.worktree, self.cohort)

    def test_ignored_create_is_detected(self):
        self.assert_drift_holds(lambda: (self.dependency / 'new.bin').write_bytes(b'new'))

    def test_ignored_modify_is_detected(self):
        self.assert_drift_holds(lambda: (self.dependency / 'payload.bin').write_bytes(b'changed'))

    def test_ignored_delete_is_detected(self):
        self.assert_drift_holds(lambda: (self.dependency / 'payload.bin').unlink())

    def test_ignored_rename_is_detected(self):
        self.assert_drift_holds(lambda: (self.dependency / 'payload.bin').rename(self.dependency / 'renamed.bin'))

    def test_ignored_mode_change_is_detected(self):
        self.assert_drift_holds(lambda: (self.dependency / 'payload.bin').chmod(0o600))

    def test_same_bytes_with_replaced_inode_are_detected(self):
        def replace_same_bytes():
            original = self.dependency / 'payload.bin'
            replacement = self.dependency / 'replacement.bin'
            replacement.write_bytes(original.read_bytes())
            replacement.replace(original)
        self.assert_drift_holds(replace_same_bytes)

    def test_changed_bytes_restored_with_original_mtime_still_hold(self):
        payload = self.dependency / 'payload.bin'
        original_bytes = payload.read_bytes()
        original = payload.stat()
        baseline = self.capture()
        payload.write_bytes(b'temporary changed bytes')
        payload.write_bytes(original_bytes)
        os.utime(payload, ns=(original.st_atime_ns, original.st_mtime_ns))
        with self.assertRaises(snapshots.Hold):
            snapshots.compare(baseline, self.capture())

    def test_git_enumeration_failure_holds_incomplete_visibility(self):
        (self.worktree / '.git').rename(self.worktree / 'git-disabled')
        with self.assertRaises(snapshots.Hold):
            self.capture()

    def test_symlink_escape_from_approved_cohort_holds(self):
        outside = Path(self.temporary.name) / 'outside'
        outside.mkdir()
        (outside / 'outside.bin').write_bytes(b'outside')
        (self.dependency / 'escape').symlink_to(outside, target_is_directory=True)
        with self.assertRaises(snapshots.Hold):
            self.capture()

    def test_special_file_holds(self):
        os.mkfifo(self.dependency / 'pipe')
        with self.assertRaises(snapshots.Hold):
            self.capture()

    def test_secret_shaped_path_holds(self):
        (self.dependency / '.env').write_text('synthetic=fixture\n')
        with self.assertRaisesRegex(snapshots.Hold, 'unsafe or credential-shaped path'):
            self.capture()

    def test_overlapping_duplicate_cohort_roots_hold(self):
        nested = self.dependency / 'nested'
        nested.mkdir()
        cohort = dict(self.cohort, **{'vendor-cache/nested': str(nested.resolve(strict=True))})
        with self.assertRaisesRegex(snapshots.Hold, 'overlapping cohort roots'):
            snapshots.snapshot(self.worktree, cohort)

    def test_compare_rejects_unsafe_and_duplicate_entry_rosters(self):
        baseline = self.capture()
        unsafe = copy.deepcopy(baseline)
        unsafe['entries'][0]['path'] = '../outside'
        with self.assertRaises(snapshots.Hold):
            snapshots.compare(baseline, unsafe)
        duplicate = copy.deepcopy(baseline)
        duplicate['entries'].append(copy.deepcopy(duplicate['entries'][-1]))
        with self.assertRaises(snapshots.Hold):
            snapshots.compare(baseline, duplicate)

    def test_compare_rejects_malformed_snapshot_schema(self):
        baseline = self.capture()
        malformed = copy.deepcopy(baseline)
        malformed['unexpected'] = True
        with self.assertRaises(snapshots.Hold):
            snapshots.compare(baseline, malformed)


    def test_unknown_empty_ignored_directory_holds(self):
        (self.worktree / '.gitignore').write_text('vendor-cache/\nempty-dependency/\n*.rogue\n')
        empty = self.worktree / 'empty-dependency'
        empty.mkdir()
        with self.assertRaisesRegex(snapshots.Hold, 'unknown ignored (?:path|directory)'):
            self.capture()

    def test_approved_node_modules_symlink_to_declared_physical_cohort_compares(self):
        physical = Path(self.temporary.name) / 'approved-packages'
        physical.mkdir()
        (physical / 'package.bin').write_bytes(b'approved package fixture')
        (self.worktree / '.gitignore').write_text('vendor-cache/\nnode_modules\n*.rogue\n')
        self.git('add', '.gitignore')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'declare node modules ignore')
        link = self.worktree / 'node_modules'
        link.symlink_to(physical, target_is_directory=True)
        cohort = dict(self.cohort, node_modules=str(physical.resolve(strict=True)))
        baseline = snapshots.snapshot(self.worktree, cohort)
        self.assertEqual(baseline['cohort']['node_modules'], str(physical.resolve(strict=True)))
        self.assertEqual([entry['path'] for entry in baseline['entries'] if entry['path'].startswith('node_modules')],
                         ['node_modules', 'node_modules/package.bin'])
        snapshots.compare(baseline, snapshots.snapshot(self.worktree, cohort))


if __name__ == '__main__':
    unittest.main()
