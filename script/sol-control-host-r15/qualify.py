"""Hosted-only supervisor for the actual Relay -> bwrap -> guard qualification."""
import importlib.util
import json
import os
from pathlib import Path
import shlex
import subprocess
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
    def onerror(error): raise error
    for parent, directories, files in os.walk(dependencies, followlinks=False, onerror=onerror):
        for name in directories + files:
            relative = (Path(parent) / name).relative_to(runtime).as_posix()
            if SECRET.search(relative):
                count += 1
                if len(hits) < 10: hits.append(relative)
    print(json.dumps({'schema': 'sol-control-host-ignored-name-audit-r15',
                      'matches': count, 'firstRelativePaths': hits}, sort_keys=True), flush=True)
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
