"""Hosted-only supervisor for the actual Relay -> bwrap -> guard qualification."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shlex
import subprocess
import tempfile
import sys


def main():
    if not sys.platform.startswith('linux') or os.environ.get('CI') != 'true':
        raise RuntimeError('Linux hosted CI required')
    control = Path(os.environ['CONTROL_DIRECTORY']).resolve(strict=True)
    runtime = Path(os.environ['RUNTIME_CHECKOUT']).resolve(strict=True)
    host_source = Path(os.environ['CONTROL_HOST_SOURCE']).resolve(strict=True)
    case_script = control / 'test_ignored_guard_r15.py'
    sys.path.insert(0, str(control))
    from ignored_snapshot_r15 import SECRET
    dependencies = runtime / 'node_modules'
    if not dependencies.is_dir(): raise RuntimeError('runtime node_modules missing')
    hits = []
    count = 0
    external_count = 0
    external_links = []
    cohort_root = os.path.realpath(dependencies, strict=True)
    def onerror(error): raise error
    for parent, directories, files in os.walk(dependencies, followlinks=False, onerror=onerror):
        for name in directories + files:
            relative = (Path(parent) / name).relative_to(runtime).as_posix()
            if SECRET.search(relative):
                count += 1
                if len(hits) < 10: hits.append(relative)
            candidate = Path(parent) / name
            if candidate.is_symlink():
                try: target = os.path.realpath(candidate, strict=True)
                except OSError: target = '<unavailable>'
                if target == '<unavailable>' or os.path.commonpath((cohort_root, target)) != cohort_root:
                    external_count += 1
                    if len(external_links) < 10: external_links.append({'relative': relative, 'resolved': target})
    print(json.dumps({'schema': 'sol-control-host-ignored-name-audit-r15',
                      'matches': count, 'firstRelativePaths': hits, 'outsideLinks': external_count,
                      'firstOutsideLinks': external_links}, sort_keys=True), flush=True)
    # CI-only qualification in the actual pinned 541 checkout. No native Task;
    # the temporary owner root has no credential or runtime start markers.
    import public_install_r15
    import ignored_snapshot_r15
    git_env = {'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
               'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0'}
    def git(*args):
        return subprocess.run(['git', '--no-replace-objects', '-C', str(runtime), *args], check=True, env=git_env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30).stdout
    commit = git('rev-parse', '--verify', 'HEAD^{commit}').decode('ascii').strip()
    if commit != '541ca9da4779a96a11eb6e0df36ec3c9aaf14127': raise RuntimeError('runtime checkout pin mismatch')
    lock = hashlib.sha256((runtime / 'bun.lock').read_bytes()).hexdigest()
    root_manifest = json.loads((runtime / 'package.json').read_bytes())
    scripts = root_manifest.get('scripts', {})
    dev_dependencies = root_manifest.get('devDependencies', {})
    if not isinstance(scripts, dict) or scripts.get('prepare') != 'husky' or not isinstance(dev_dependencies, dict) or dev_dependencies.get('husky') != '9.1.7':
        raise RuntimeError('frozen Husky hook seed metadata mismatch')
    patterns = root_manifest.get('workspaces', {}).get('packages', [])
    if not isinstance(patterns, list) or not all(isinstance(p, str) for p in patterns):
        raise RuntimeError('runtime workspaces unavailable')
    tracked = git('ls-files', '-z', '--', '**/package.json').split(b'\0')
    # The pinned package.json runs Husky 9.1.7 from prepare; this public hook seed is created during install.
    candidates = {'node_modules', 'native/omni/target', '.husky'}
    for raw in tracked:
        if not raw: continue
        package = Path(os.fsdecode(raw)).parent
        if any(package.match(pattern) for pattern in patterns):
            candidates.add((package / 'node_modules').as_posix())
    cohort = {}
    for name in sorted(candidates):
        candidate = runtime / name
        if candidate.exists():
            cohort[name] = os.path.realpath(candidate, strict=True)
    if 'node_modules' not in cohort: raise RuntimeError('runtime node_modules unavailable')
    ignored = git('ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z')
    if len(ignored) > 64 * 1024 * 1024 or (ignored and not ignored.endswith(b'\0')):
        raise RuntimeError('ignored path enumeration incomplete')
    ignored_paths = [os.fsdecode(item).rstrip('/') for item in ignored.split(b'\0') if item]
    unknown_ignored = [name for name in ignored_paths
                       if not any(name == key or name.startswith(key + '/') for key in cohort)]
    print(json.dumps({'schema': 'sol-control-host-ignored-cohort-audit-r15',
                      'ignoredPaths': len(ignored_paths), 'cohortRoots': sorted(cohort),
                      'unknownCount': len(unknown_ignored), 'unknownRelativePaths': unknown_ignored[:100]},
                     sort_keys=True), flush=True)
    if unknown_ignored: raise RuntimeError('unknown ignored paths outside generated cohort')
    with tempfile.TemporaryDirectory(prefix='sol-real-public-cohort-') as temporary:
        base = Path(temporary).resolve()
        operator = base / 'operator' / 'control-addendum-r15'; operator.mkdir(parents=True)
        host = {'runID': 1, 'jobID': 1, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'synthetic'}
        descriptor = public_install_r15.capture(runtime, cohort, base, host, commit, lock, operator / 'receipt.json')
        snap = ignored_snapshot_r15.snapshot(runtime, cohort, descriptor, case_commit=commit, case_lock_sha256=lock)
        ignored_snapshot_r15.compare(snap, ignored_snapshot_r15.snapshot(runtime, cohort, descriptor,
                                                case_commit=commit, case_lock_sha256=lock))
        print(json.dumps({'schema': 'sol-control-host-real-public-cohort-r15', 'entries': len(snap['entries']),
                          'result': 'pass', 'authority': 'synthetic-ci-only'}, sort_keys=True), flush=True)
    spec = importlib.util.spec_from_file_location('qualified_guard_fixture', case_script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    fixture = module.GuardIntegrationTests('test_read_only_verification_requires_new_drained_progress')
    try:
        fixture.setUp()
        binding = {key: fixture.binding[key] for key in ('executionHost', 'taskIntentSHA256', 'caseCommit',
                    'caseIdentity', 'sourceManifestSHA256')}
        entry = str(fixture.source / 'ignored_guard_r15.py')
        argv = ['/usr/bin/bwrap', '--unshare-all', '--unshare-user', '--disable-userns', '--die-with-parent',
                '--new-session', '--cap-drop', 'ALL', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
                '--perms', '1777', '--tmpfs', '/dev/shm', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
                '--setenv', 'TMPDIR', '/dev/shm', '--chdir', '/dev/shm', '--', '/usr/bin/python3', '-I', '-c',
                module.workflow.BOOTSTRAP, str(fixture.source), fixture.manifest_sha, str(fixture.baseline),
                fixture.baseline_sha, str(fixture.baseline_bytes), json.dumps(binding), entry,
                *fixture.verify_args()[3:]]
        config = {'worktree': str(fixture.case), 'owner': str(fixture.owner), 'baseline': str(fixture.baseline),
                  'state': str(fixture.state), 'driftPath': str(fixture.dep / 'item'), 'command': shlex.join(argv),
                  'writePaths': [str(fixture.case / 'tracked.txt'), str(fixture.case / '.gitignore')]}
        env = {**os.environ, 'SOL_GATE_FIXTURE': json.dumps(config, sort_keys=True, separators=(',', ':'))}
        executable = runtime / 'script' / 'sol-control-host-r15' / 'gate.ts'
        if executable.read_bytes() != (host_source / 'gate.ts').read_bytes():
            raise RuntimeError('runtime gate source differs from qualified source')
        gate_node_modules = runtime / 'script' / 'sol-control-host-r15' / 'node_modules'
        gate_dependencies = runtime / 'packages' / 'core' / 'node_modules'
        if os.path.lexists(gate_node_modules) or not gate_dependencies.is_dir():
            raise RuntimeError('qualification-only gate dependency link unavailable')
        gate_node_modules.symlink_to(gate_dependencies, target_is_directory=True)
        try:
            result = subprocess.run(['bun', 'run', str(executable)], cwd=runtime, env=env, timeout=240)
            return result.returncode
        finally:
            gate_node_modules.unlink()
    finally:
        fixture.doCleanups()


if __name__ == '__main__':
    sys.exit(main())
