"""Capture public install provenance before credential custody; never read cohort file contents."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

from ignored_snapshot_r15 import Hold, SECRET, _identity, _workspace_alias

SCHEMA = 'sol-public-install-r15'
HOST_ROOT = '/home/runner/work/_temp/sol-native-recovery'
OUTPUT = HOST_ROOT + '/operator/control-addendum-r15/public-install-receipt.json'
CASE = '/home/runner/work/hugr-orchestra/hugr-orchestra'
CASE_COMMIT = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_LOCK_SHA256 = '1bc72336a288b1f28dbe6c6e2ba5cc291ad8bca50563c44dfcb12141945bf4fa'
MAX_ENTRIES = 200_000


def _path(name):
    if not isinstance(name, str) or not name or name.startswith('/') or '\0' in name or any(p in ('', '.', '..', '.git') for p in name.split('/')):
        raise Hold('invalid relative path')
    return name


def capture(worktree, cohort, host_root, host, case_commit, lock_sha256, output):
    try:
        return _capture(worktree, cohort, host_root, host, case_commit, lock_sha256, output)
    except Hold:
        raise
    except (OSError, ValueError, UnicodeError, subprocess.SubprocessError) as error:
        raise Hold('public installation capture unavailable') from error


def _capture(worktree, cohort, host_root, host, case_commit, lock_sha256, output):
    root = os.path.realpath(worktree, strict=True)
    if str(worktree) != root or not isinstance(cohort, dict) or not cohort:
        raise Hold('invalid case or cohort')
    if not isinstance(host, dict) or set(host) != {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'}:
        raise Hold('invalid host identity')
    if any(type(host[k]) is not int or host[k] <= 0 for k in ('runID', 'jobID', 'attempt')) or not re.fullmatch(r'[0-9a-f]{40}', host['workflowSource']) or not isinstance(host['branch'], str) or not host['branch']:
        raise Hold('invalid host identity')
    if not re.fullmatch(r'[0-9a-f]{40}', case_commit) or not re.fullmatch(r'[0-9a-f]{64}', lock_sha256):
        raise Hold('invalid pinned case or lockfile')
    if str(output) != os.path.abspath(output) or os.path.realpath(os.path.dirname(output), strict=True) != os.path.dirname(output) or os.path.commonpath((root, str(output))) == root:
        raise Hold('invalid receipt location')
    def pre_cold():
        for name in ('operator/credential-cold-r15', 'runtime-ready', 'orchestra.pid'):
            if os.path.lexists(os.path.join(host_root, name)): raise Hold('credential or runtime already started')
    pre_cold()
    proc = subprocess.run(['git', '--no-replace-objects', '-C', root, 'rev-parse', '--verify', 'HEAD^{commit}'],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30,
        env={'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
             'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0'})
    if proc.stdout.decode('ascii').strip() != case_commit: raise Hold('case commit mismatch')
    lock_path = os.path.join(root, 'bun.lock')
    fd = os.open(lock_path, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, 'O_NOATIME', 0))
    try:
        before = os.fstat(fd)
        if not stat.S_ISREG(before.st_mode) or before.st_size > 128 * 1024 * 1024: raise Hold('invalid lockfile')
        hash_lock = hashlib.sha256()
        while True:
            part = os.read(fd, 1024 * 1024)
            if not part: break
            hash_lock.update(part)
        if _identity(os.fstat(fd)) != _identity(before) or hash_lock.hexdigest() != lock_sha256: raise Hold('lockfile mismatch')
    finally: os.close(fd)
    root_stat = os.stat(root, follow_symlinks=False)
    census = {}
    sensitive = set()
    normalized = {}
    workspace_cache = {}
    def visit(path, name, allowed, root_link=False):
        _path(name)
        if len(census) >= MAX_ENTRIES: raise Hold('public cohort entry limit')
        info = os.lstat(path)
        resolved = os.path.realpath(path, strict=True)
        if root_link:
            if resolved != allowed: raise Hold('cohort root mismatch')
        elif not any(os.path.commonpath((resolved, target)) == target for target in normalized.values()):
            if not stat.S_ISLNK(info.st_mode) or not _workspace_alias(root, name, resolved, case_commit, workspace_cache):
                raise Hold('cohort escape: relative=' + json.dumps(name) + ' resolved=' + json.dumps(resolved))
            sensitive.add(name)
        census[name] = {'physicalPath': resolved, 'identity': _identity(info),
                        'physicalIdentity': _identity(os.stat(resolved, follow_symlinks=False))}
        if SECRET.search(name) or SECRET.search(resolved) or (stat.S_ISLNK(info.st_mode) and SECRET.search(os.readlink(path))):
            sensitive.add(name)
        if stat.S_ISLNK(info.st_mode):
            if root_link: walk(resolved, name, allowed)
        elif stat.S_ISDIR(info.st_mode):
            walk(path, name, allowed)
            if _identity(os.lstat(path)) != _identity(info): raise Hold('directory raced')
        elif not stat.S_ISREG(info.st_mode): raise Hold('unsupported cohort member')
    def walk(path, prefix, allowed):
        with os.scandir(path) as children: names = sorted(child.name for child in children)
        for child in names: visit(os.path.join(path, child), prefix + '/' + child, allowed)
    for name, target in sorted(cohort.items()):
        _path(name)
        if not isinstance(target, str) or target == '/' or not os.path.isabs(target) or os.path.realpath(target, strict=True) != target or not os.path.isdir(target): raise Hold('invalid cohort')
        if any(name == old or name.startswith(old + '/') or old.startswith(name + '/') for old in normalized): raise Hold('overlapping cohort')
        if os.path.realpath(os.path.join(root, name), strict=True) != target: raise Hold('cohort root mismatch')
        normalized[name] = target
    for name, target in normalized.items():
        visit(os.path.join(root, name), name, target, True)
    keep = set()
    for name in sensitive:
        key = next((key for key in normalized if name == key or name.startswith(key + '/')), None)
        if key is None: raise Hold('sensitive path outside cohort')
        current = name
        while True:
            keep.add(current)
            if current == key: break
            current = current.rsplit('/', 1)[0]
    records = {name: census[name] for name in sorted(keep)}
    for name, info in records.items():
        path = os.path.join(root, name)
        if _identity(os.lstat(path)) != info['identity'] or os.path.realpath(path, strict=True) != info['physicalPath'] or _identity(os.stat(info['physicalPath'], follow_symlinks=False)) != info['physicalIdentity']:
            raise Hold('public metadata raced')
    if _identity(os.stat(root, follow_symlinks=False)) != _identity(root_stat): raise Hold('case raced')
    pre_cold()
    receipt = {'schema': SCHEMA, 'worktree': {'path': root, 'device': root_stat.st_dev, 'inode': root_stat.st_ino},
               'cohort': normalized, 'executionHost': host, 'caseCommit': case_commit,
               'lockfile': {'path': 'bun.lock', 'sha256': lock_sha256}, 'preCold': True, 'records': records}
    raw = (json.dumps(receipt, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode()
    if len(raw) > 128 * 1024 * 1024: raise Hold('receipt size limit')
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        directory = os.open(os.path.dirname(output), os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(directory)
        finally: os.close(directory)
    except BaseException:
        os.unlink(output)
        raise
    return {'path': str(output), 'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw)}


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--cohort', required=True); p.add_argument('--host', required=True); p.add_argument('--lockfile-sha256', required=True)
    args = p.parse_args()
    try:
        if args.lockfile_sha256 != CASE_LOCK_SHA256: raise Hold('frozen case lockfile mismatch')
        host = json.loads(Path(args.host).read_bytes())
        if not sys.platform.startswith('linux') or os.environ.get('GITHUB_ACTIONS') != 'true': raise Hold('hosted Linux required')
        if (str(host.get('runID')) != os.environ.get('GITHUB_RUN_ID') or
            str(host.get('attempt')) != os.environ.get('GITHUB_RUN_ATTEMPT') or
            host.get('workflowSource') != os.environ.get('GITHUB_SHA') or
            host.get('branch') != os.environ.get('GITHUB_REF_NAME')):
            raise Hold('host workflow identity mismatch')
        receipt = capture(Path(CASE), json.loads(Path(args.cohort).read_bytes()), Path(HOST_ROOT),
                          host, CASE_COMMIT, args.lockfile_sha256, Path(OUTPUT))
        print(json.dumps(receipt, sort_keys=True))
    except (Hold, OSError, ValueError) as error:
        print('HOLD: ' + str(error), file=sys.stderr); return 1
    return 0


if __name__ == '__main__': sys.exit(main())
