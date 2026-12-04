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
    # Synthetic Case/host, actual installed runtime dependency cohort: capture
    # metadata pre-COLD, then exercise the full receipt-aware census.
    import public_install_r15
    import ignored_snapshot_r15
    with tempfile.TemporaryDirectory(prefix='sol-real-public-cohort-') as temporary:
        base = Path(temporary).resolve()
        case = base / 'case'; case.mkdir()
        operator = base / 'operator' / 'control-addendum-r15'; operator.mkdir(parents=True)
        (case / '.gitignore').write_text('node_modules\n')
        (case / 'bun.lock').write_bytes(b'synthetic qualification lock\n')
        git_env = {'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
                   'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0'}
        def git(*args):
            return subprocess.run(['git', '-C', str(case), *args], check=True, env=git_env,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30).stdout
        git('init', '-q'); git('add', '.gitignore', 'bun.lock')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'synthetic')
        commit = git('rev-parse', '--verify', 'HEAD^{commit}').decode('ascii').strip()
        physical = os.path.realpath(dependencies, strict=True)
        (case / 'node_modules').symlink_to(physical, target_is_directory=True)
        cohort = {'node_modules': physical}
        host = {'runID': 1, 'jobID': 1, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'synthetic'}
        lock = hashlib.sha256((case / 'bun.lock').read_bytes()).hexdigest()
        descriptor = public_install_r15.capture(case, cohort, base, host, commit, lock, operator / 'receipt.json')
        snapshot = ignored_snapshot_r15.snapshot(case, cohort, descriptor)
        ignored_snapshot_r15.compare(snapshot, ignored_snapshot_r15.snapshot(case, cohort, descriptor))
        print(json.dumps({'schema': 'sol-control-host-real-public-cohort-r15', 'entries': len(snapshot['entries']),
                          'result': 'pass', 'authority': 'synthetic-case-only'}, sort_keys=True), flush=True)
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
                  'state': str(fixture.state), 'driftPath': str(fixture.dep / 'item'), 'command': shlex.join(argv)}
        env = {**os.environ, 'SOL_GATE_FIXTURE': json.dumps(config, sort_keys=True, separators=(',', ':'))}
        executable = runtime / 'script' / 'sol-control-host-r15' / 'gate.ts'
        if executable.read_bytes() != (host_source / 'gate.ts').read_bytes():
            raise RuntimeError('runtime gate source differs from qualified source')
        result = subprocess.run(['bun', 'run', str(executable)], cwd=runtime, env=env, timeout=240)
        return result.returncode
    finally:
        fixture.doCleanups()


if __name__ == '__main__':
    sys.exit(main())
