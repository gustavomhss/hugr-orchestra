"""Behavioral tests for the fail-closed ignored dependency snapshot."""
import copy
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest

import ignored_snapshot_r15 as snapshots
import public_install_r15 as public_install


class IgnoredSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.worktree = Path(self.temporary.name) / 'case'
        self.worktree.mkdir()
        self.git('init', '-q')
        (self.worktree / '.gitignore').write_text('vendor-cache/\n*.rogue\n')
        (self.worktree / 'tracked.txt').write_text('tracked fixture\n')
        self.lock_bytes = b'{\"lockfileVersion\":1,\"packages\":{}}\n'
        (self.worktree / 'bun.lock').write_bytes(self.lock_bytes)
        self.lock_sha256 = hashlib.sha256(self.lock_bytes).hexdigest()
        self.host = {'runID': 123, 'jobID': 456, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'fixture'}
        self.git('add', '.gitignore', 'tracked.txt', 'bun.lock')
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

    def capture_public_receipt(self, cohort=None):
        host_root = Path(self.temporary.name) / 'host'
        host_root.mkdir(exist_ok=True)
        (host_root / 'operator').mkdir(exist_ok=True)
        output = host_root / 'operator' / 'control-addendum-r15' / 'public-install-receipt.json'
        output.parent.mkdir(parents=True, exist_ok=True)
        commit = self.git('rev-parse', '--verify', 'HEAD^{commit}').stdout.decode('ascii').strip()
        descriptor = public_install.capture(self.worktree, cohort or self.cohort, host_root,
                                            self.host, commit, self.lock_sha256, output)
        return descriptor, host_root, output

    def snapshot_public(self, descriptor, cohort=None):
        commit = self.git('rev-parse', '--verify', 'HEAD^{commit}').stdout.decode('ascii').strip()
        return snapshots.snapshot(self.worktree, cohort or self.cohort, descriptor,
                                  case_commit=commit, case_lock_sha256=self.lock_sha256)

    def add_workspace_aliases(self, bad_plugin_target=False):
        (self.dependency / 'payload.bin').unlink()
        self.dependency.rmdir()
        (self.worktree / '.gitignore').write_text('node_modules\n*.rogue\n')
        root_manifest = {'name': 'synthetic-workspaces', 'private': True,
                         'workspaces': {'packages': ['packages/*']}}
        packages = self.worktree / 'packages'
        plugin = packages / 'plugin'
        script = packages / 'script'
        plugin.mkdir(parents=True)
        script.mkdir(parents=True)
        (self.worktree / 'package.json').write_text(json.dumps(root_manifest, sort_keys=True))
        (plugin / 'package.json').write_text(json.dumps({'name': '@orchestra/plugin'}, sort_keys=True))
        (script / 'package.json').write_text(json.dumps({'name': '@orchestra/script'}, sort_keys=True))
        self.git('add', '.gitignore', 'package.json', 'packages/plugin/package.json', 'packages/script/package.json')
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'declare workspace packages')
        aliases = self.worktree / 'node_modules' / '@orchestra'
        aliases.mkdir(parents=True)
        (aliases / 'plugin').symlink_to('../../packages/script' if bad_plugin_target else '../../packages/plugin')
        (aliases / 'script').symlink_to('../../packages/script')
        node_modules = self.worktree / 'node_modules'
        return {'node_modules': str(node_modules.resolve(strict=True))}

    def add_nested_app_dock_alias(self, *, declared=True, import_name='app-dock', target_name='@orchestra/app-dock'):
        (self.dependency / 'payload.bin').unlink()
        self.dependency.rmdir()
        (self.worktree / '.gitignore').write_text('apps/cli/node_modules/\n*.rogue\n')
        package_parent = self.worktree / 'modules' if declared else self.worktree / 'modules' / 'nested'
        package = package_parent / 'app-dock'
        package.mkdir(parents=True)
        root_manifest = {'name': 'synthetic-workspaces', 'private': True,
                         'workspaces': {'packages': ['modules/*']}}
        (self.worktree / 'package.json').write_text(json.dumps(root_manifest, sort_keys=True))
        (package / 'package.json').write_text(json.dumps({'name': target_name}, sort_keys=True))
        cli = self.worktree / 'apps' / 'cli'
        cli.mkdir(parents=True)
        (cli / 'package.json').write_text(json.dumps({'name': 'synthetic-cli'}, sort_keys=True))
        alias_parent = cli / 'node_modules' / '@orchestra'
        alias_parent.mkdir(parents=True)
        link = alias_parent / import_name
        relative_target = os.path.relpath(package, alias_parent)
        link.symlink_to(relative_target, target_is_directory=True)
        self.git('add', '.gitignore', 'package.json', 'apps/cli/package.json', str(package.relative_to(self.worktree) / 'package.json'))
        self.git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'declare app dock workspace')
        node_modules = self.worktree / 'apps' / 'cli' / 'node_modules'
        return {'apps/cli/node_modules': str(node_modules.resolve(strict=True))}

    def add_sensitive_public_files(self):
        env_file = self.dependency / '.env'
        auth_file = self.dependency / 'auth.ts'
        env_file.write_bytes(b'SYNTHETIC public-install metadata fixture')
        auth_file.write_bytes(b'export const fixture = true\n')
        for path in (env_file, auth_file):
            os.utime(path, ns=(1_000_000_000, 1_000_000_000))
        return env_file, auth_file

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


    def test_sensitive_public_paths_hold_without_pre_cold_receipt(self):
        self.add_sensitive_public_files()
        with self.assertRaises(snapshots.Hold):
            self.capture()

    def test_pre_cold_receipt_authorizes_exact_public_auth_and_env_metadata(self):
        env_file, auth_file = self.add_sensitive_public_files()
        descriptor, host_root, output = self.capture_public_receipt()
        self.assertTrue(output.is_file())
        self.assertEqual(stat.S_IMODE(output.stat().st_mode), 0o400)
        self.assertFalse((host_root / 'operator/credential-cold-r15').exists())
        self.assertFalse((host_root / 'runtime-ready').exists())
        self.assertFalse((host_root / 'orchestra.pid').exists())
        self.assertEqual(env_file.stat().st_atime_ns, 1_000_000_000)
        self.assertEqual(auth_file.stat().st_atime_ns, 1_000_000_000)
        baseline = self.snapshot_public(descriptor)
        self.assertIn('vendor-cache/.env', [entry['path'] for entry in baseline['entries']])
        self.assertIn('vendor-cache/auth.ts', [entry['path'] for entry in baseline['entries']])
        snapshots.compare(baseline, self.snapshot_public(descriptor))

    def test_pre_cold_capture_holds_if_any_runtime_marker_already_exists(self):
        self.add_sensitive_public_files()
        commit = self.git('rev-parse', '--verify', 'HEAD^{commit}').stdout.decode('ascii').strip()
        for index, marker in enumerate(('operator/credential-cold-r15', 'runtime-ready', 'orchestra.pid')):
            with self.subTest(marker=marker):
                host_root = Path(self.temporary.name) / f'host-marker-{index}'
                marker_path = host_root / marker
                marker_path.parent.mkdir(parents=True)
                marker_path.write_text('synthetic marker')
                output = host_root / 'operator' / 'control-addendum-r15' / 'receipt.json'
                output.parent.mkdir(parents=True)
                with self.assertRaisesRegex(snapshots.Hold, 'credential or runtime already started'):
                    public_install.capture(self.worktree, self.cohort, host_root, self.host,
                                           commit, self.lock_sha256, output)
                self.assertFalse(output.exists())

    def test_changed_sensitive_path_is_refused_before_content_read(self):
        env_file, _ = self.add_sensitive_public_files()
        descriptor, _, _ = self.capture_public_receipt()
        env_file.write_bytes(b'changed synthetic content')
        os.utime(env_file, ns=(1_000_000_000, env_file.stat().st_mtime_ns))
        with self.assertRaisesRegex(snapshots.Hold, 'public provenance mismatch'):
            self.snapshot_public(descriptor)
        self.assertEqual(env_file.stat().st_atime_ns, 1_000_000_000)

    def test_new_sensitive_path_is_refused_before_content_read(self):
        self.add_sensitive_public_files()
        descriptor, _, _ = self.capture_public_receipt()
        new_file = self.dependency / 'credentials.js'
        new_file.write_bytes(b'new synthetic content')
        os.utime(new_file, ns=(1_000_000_000, 1_000_000_000))
        with self.assertRaises(snapshots.Hold):
            self.snapshot_public(descriptor)
        self.assertEqual(new_file.stat().st_atime_ns, 1_000_000_000)

    def test_replaced_sensitive_path_is_refused_before_content_read(self):
        env_file, _ = self.add_sensitive_public_files()
        descriptor, _, _ = self.capture_public_receipt()
        replacement = self.dependency / 'replacement.tmp'
        replacement.write_bytes(b'SYNTHETIC public-install metadata fixture')
        os.utime(replacement, ns=(1_000_000_000, 1_000_000_000))
        replacement.replace(env_file)
        os.utime(env_file, ns=(1_000_000_000, 1_000_000_000))
        with self.assertRaisesRegex(snapshots.Hold, 'public provenance mismatch'):
            self.snapshot_public(descriptor)
        self.assertEqual(env_file.stat().st_atime_ns, 1_000_000_000)

    def test_renamed_sensitive_path_is_refused_before_content_read(self):
        env_file, _ = self.add_sensitive_public_files()
        descriptor, _, _ = self.capture_public_receipt()
        renamed = self.dependency / '.env.backup'
        env_file.rename(renamed)
        os.utime(renamed, ns=(1_000_000_000, renamed.stat().st_mtime_ns))
        with self.assertRaises(snapshots.Hold):
            self.snapshot_public(descriptor)
        self.assertEqual(renamed.stat().st_atime_ns, 1_000_000_000)

    def test_sensitive_file_parent_drift_is_refused_before_content_read(self):
        env_file, _ = self.add_sensitive_public_files()
        descriptor, _, _ = self.capture_public_receipt()
        self.dependency.chmod(0o700)
        with self.assertRaisesRegex(snapshots.Hold, 'public provenance mismatch'):
            self.snapshot_public(descriptor)
        self.assertEqual(env_file.stat().st_atime_ns, 1_000_000_000)

    def test_secret_shaped_ignored_path_outside_cohort_is_refused(self):
        self.add_sensitive_public_files()
        descriptor, _, _ = self.capture_public_receipt()
        outside = self.worktree / 'outside-credentials.rogue'
        outside.write_bytes(b'outside synthetic content')
        os.utime(outside, ns=(1_000_000_000, 1_000_000_000))
        with self.assertRaisesRegex(snapshots.Hold, 'unknown ignored path'):
            self.snapshot_public(descriptor)
        self.assertEqual(outside.stat().st_atime_ns, 1_000_000_000)


    def test_exact_tracked_workspace_alias_symlinks_are_accepted(self):
        cohort = self.add_workspace_aliases()
        descriptor, _, _ = self.capture_public_receipt(cohort)
        baseline = self.snapshot_public(descriptor, cohort)
        alias_paths = [entry['path'] for entry in baseline['entries'] if entry['path'].startswith('node_modules/@orchestra/')]
        self.assertEqual(alias_paths, ['node_modules/@orchestra/plugin', 'node_modules/@orchestra/script'])
        snapshots.compare(baseline, self.snapshot_public(descriptor, cohort))

    def test_workspace_alias_to_wrong_tracked_package_is_refused(self):
        cohort = self.add_workspace_aliases(bad_plugin_target=True)
        with self.assertRaisesRegex(snapshots.Hold, 'workspace alias target mismatch'):
            self.capture_public_receipt(cohort)


    def test_nested_cli_app_dock_alias_to_declared_module_is_accepted(self):
        cohort = self.add_nested_app_dock_alias()
        descriptor, _, _ = self.capture_public_receipt(cohort)
        baseline = self.snapshot_public(descriptor, cohort)
        self.assertIn('apps/cli/node_modules/@orchestra/app-dock',
                      [entry['path'] for entry in baseline['entries']])
        self.assertNotIn('modules/app-dock/package.json',
                         [entry['path'] for entry in baseline['entries']])
        snapshots.compare(baseline, self.snapshot_public(descriptor, cohort))

    def test_nested_alias_to_tracked_but_undeclared_module_is_refused(self):
        cohort = self.add_nested_app_dock_alias(declared=False)
        self.git('ls-files', '--error-unmatch', '--', 'modules/nested/app-dock/package.json')
        with self.assertRaisesRegex(snapshots.Hold, 'cohort escape'):
            self.capture_public_receipt(cohort)

    def test_nested_alias_with_swapped_import_name_is_refused(self):
        cohort = self.add_nested_app_dock_alias(import_name='renamed-app-dock')
        with self.assertRaisesRegex(snapshots.Hold, 'cohort escape'):
            self.capture_public_receipt(cohort)

    def test_root_workspace_manifest_drift_after_receipt_is_refused(self):
        cohort = self.add_nested_app_dock_alias()
        descriptor, _, _ = self.capture_public_receipt(cohort)
        (self.worktree / 'package.json').write_text(json.dumps(
            {'name': 'synthetic-workspaces', 'private': True,
             'workspaces': {'packages': ['modules/different-*']}}, sort_keys=True))
        with self.assertRaisesRegex(snapshots.Hold, 'workspace manifest drift'):
            self.snapshot_public(descriptor, cohort)


if __name__ == '__main__':
    unittest.main()
