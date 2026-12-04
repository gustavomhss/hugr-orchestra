"""Source-pinned owner capture and fail-closed native verification."""
import argparse
import errno
import hashlib
import types
import json
import os
import re
import secrets
import socket
import struct
import stat
import sys
import time
from pathlib import Path


def need(value, reason):
    if not value: raise ValueError(reason)


def read_file(path, limit):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, 'O_CLOEXEC', 0))
    try:
        before = os.fstat(fd)
        need(stat.S_ISREG(before.st_mode) and before.st_size <= limit, 'invalid file')
        chunks, size = [], 0
        while True:
            data = os.read(fd, 1024 * 1024)
            if not data: break
            size += len(data)
            need(size <= limit, 'file too large')
            chunks.append(data)
        after = os.fstat(fd)
        need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
             (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'file changed')
        return b''.join(chunks), before
    finally: os.close(fd)


def canonical(path):
    need(os.path.isabs(path) and os.path.realpath(path, strict=True) == path, 'noncanonical path')
    return path


def load_source(directory, expected):
    canonical(directory)
    need(re.fullmatch(r'[0-9a-f]{64}', expected) is not None, 'invalid manifest digest')
    raw, _ = read_file(os.path.join(directory, 'source-manifest.json'), 8 * 1024 * 1024)
    need(hashlib.sha256(raw).hexdigest() == expected, 'source manifest mismatch')
    manifest = json.loads(raw)
    need(manifest.get('schema') == 'sol-control-addendum-source-r15' and
         manifest.get('entrypoint') == 'coercion_addendum_r15.py' and
         manifest.get('guardEntrypoint') == 'ignored_guard_r15.py', 'invalid source manifest')
    roster = manifest.get('files')
    need(isinstance(roster, list) and roster, 'invalid roster')
    seen = set()
    verified = {}
    for row in roster:
        need(isinstance(row, dict) and set(row) == {'path', 'bytes', 'sha256'}, 'invalid roster entry')
        name = row['path']
        need(isinstance(name, str) and name and not name.startswith('/') and
             all(part not in ('', '.', '..') for part in name.split('/')) and name not in seen, 'invalid roster path')
        seen.add(name)
        path = os.path.join(directory, name)
        canonical(path)
        data, _ = read_file(path, 256 * 1024 * 1024)
        need(type(row['bytes']) is int and len(data) == row['bytes'] and
             hashlib.sha256(data).hexdigest() == row['sha256'], 'source roster mismatch')
        verified[name] = data
    need({'ignored_guard_r15.py', 'ignored_snapshot_r15.py', 'ignored_watch_r15.py', 'coercion_addendum_r15.py', 'public_install_r15.py'} <= seen, 'missing source')
    actual = set()
    for folder, dirs, files in os.walk(directory, followlinks=False):
        need(all(not os.path.islink(os.path.join(folder, name)) for name in dirs + files), 'source symlink')
        actual.update(os.path.relpath(os.path.join(folder, name), directory) for name in files)
    need(actual == seen | {'source-manifest.json'}, 'source roster incomplete')
    need(os.path.realpath(__file__) == os.path.join(directory, 'ignored_guard_r15.py'), 'entrypoint mismatch')
    module = types.ModuleType('ignored_snapshot_r15')
    module.__file__ = os.path.join(directory, 'ignored_snapshot_r15.py')
    module.__verified_source_sha256__ = hashlib.sha256(verified['ignored_snapshot_r15.py']).hexdigest()
    exec(compile(verified['ignored_snapshot_r15.py'], module.__file__, 'exec'), module.__dict__)
    previous = sys.modules.get('ignored_snapshot_r15')
    sys.modules['ignored_snapshot_r15'] = module
    try:
        public = types.ModuleType('public_install_r15')
        public.__file__ = os.path.join(directory, 'public_install_r15.py')
        exec(compile(verified['public_install_r15.py'], public.__file__, 'exec'), public.__dict__)
    finally:
        if previous is None: sys.modules.pop('ignored_snapshot_r15', None)
        else: sys.modules['ignored_snapshot_r15'] = previous
    return module


def watcher(path, baseline, worktree, manifest, expected=None):
    canonical(path)
    raw, _ = read_file(path, 1024 * 1024)
    state = json.loads(raw)
    need(state.get('schema') == 'sol-ignored-watch-r15' and state.get('dirty') is False, 'watcher dirty')
    need(state.get('worktree') == worktree and state.get('sourceManifestSHA256') == manifest, 'watcher binding mismatch')
    need(state.get('baselineSHA256') == baseline, 'watcher baseline mismatch')
    now = time.time()
    need(type(state.get('updatedAt')) in (int, float) and 0 <= now - state['updatedAt'] <= 10, 'watcher stale')
    need(type(state.get('jobStart')) in (int, float) and type(state.get('deadline')) in (int, float) and
         state['jobStart'] <= now < state['deadline'] <= state['jobStart'] + 16200, 'watch deadline')
    need(type(state.get('sequence')) is int and state['sequence'] > 0 and
         type(state.get('drainedMonotonicNS')) is int and state['drainedMonotonicNS'] > 0 and
         type(state.get('events')) is int and state['events'] >= 0, 'invalid watcher progress')
    pid = state.get('pid')
    need(type(pid) is int and pid > 1 and type(state.get('startTicks')) is int, 'watcher identity')
    st = os.stat(worktree, follow_symlinks=False)
    need((state.get('worktreeDevice'), state.get('worktreeInode')) == (st.st_dev, st.st_ino), 'case identity')
    if expected is not None:
        need(expected == {'nonce': state.get('nonce'), 'statePath': path, 'pid': pid,
                          'startTimeTicks': state['startTicks'], 'socketPath': state.get('socketPath'),
                          'socketIdentity': state.get('socketIdentity')}, 'baseline watcher identity')
    return state


def barrier(state, expected, baseline, phase, operation=None):
    path = canonical(expected['socketPath'])
    info = os.stat(path, follow_symlinks=False)
    need(stat.S_ISSOCK(info.st_mode) and stat.S_IMODE(info.st_mode) == 0o600 and
         expected['socketIdentity'] == {'device': info.st_dev, 'inode': info.st_ino}, 'socket identity')
    request_id = secrets.token_hex(32)
    request = {'nonce': expected['nonce'], 'baselineSHA256': baseline, 'requestID': request_id}
    if operation == 'bind': request['operation'] = 'bind'
    else: request['phase'] = phase
    client = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    client.settimeout(600)
    try:
        client.connect(path)
        need(hasattr(socket, 'SO_PEERCRED'), 'peer credentials unavailable')
        _, uid, _ = struct.unpack('3i', client.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
        need(uid == info.st_uid, 'watcher peer owner mismatch')
        client.sendall((json.dumps(request, sort_keys=True, separators=(',', ':')) + '\n').encode())
        reply = b''
        while not reply.endswith(b'\n'):
            part = client.recv(4096)
            need(bool(part) and len(reply) + len(part) <= 16384, 'watcher response unavailable')
            reply += part
        response = json.loads(reply)
        need(isinstance(response, dict) and set(response) == {'nonce', 'baselineSHA256', 'requestID', 'sequence', 'ok'} and
             response['nonce'] == expected['nonce'] and response['baselineSHA256'] == baseline and
             response['requestID'] == request_id and response['ok'] is True and
             type(response['sequence']) is int and response['sequence'] > state['sequence'], 'watcher acknowledgement')
        need(time.time() < state['deadline'], 'watch deadline')
        again = os.stat(path, follow_symlinks=False)
        need((again.st_dev, again.st_ino) == (info.st_dev, info.st_ino), 'socket replaced')
        return response['sequence']
    finally: client.close()


def envelope(value, manifest, worktree):
    need(isinstance(value, dict) and set(value) == {'schema', 'binding', 'snapshot', 'watcher'} and
         value['schema'] == 'sol-ignored-baseline-r15', 'baseline envelope')
    binding = value['binding']
    need(isinstance(binding, dict) and set(binding) == {'executionHost', 'taskIntentSHA256', 'caseCommit',
         'caseIdentity', 'sourceManifestSHA256', 'hostJobStartedAtEpoch', 'deadlineEpoch'}, 'baseline binding')
    host = binding['executionHost']
    need(isinstance(host, dict) and set(host) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'} and
         all(type(host[k]) is int and host[k] > 0 for k in ('runID', 'jobID', 'attempt')) and
         isinstance(host['branch'], str) and host['branch'] and
         re.fullmatch(r'[0-9a-f]{40}', host['workflowSource']) is not None, 'host identity')
    need(re.fullmatch(r'[0-9a-f]{64}', binding['taskIntentSHA256']) is not None and
         re.fullmatch(r'[0-9a-f]{40}', binding['caseCommit']) is not None and
         binding['sourceManifestSHA256'] == manifest, 'intent or source identity')
    st = os.stat(worktree, follow_symlinks=False)
    identity = {'path': worktree, 'device': st.st_dev, 'inode': st.st_ino}
    need(binding['caseIdentity'] == identity and value['snapshot']['worktree'] == identity, 'case mismatch')
    return binding


PUBLIC_RECEIPT = '/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/public-install-receipt.json'


def public_receipt(path, binding, require_readonly=False):
    need(path == PUBLIC_RECEIPT, 'public receipt path mismatch')
    canonical(path)
    if require_readonly:
        need(bool(os.statvfs(path).f_flag & os.ST_RDONLY), 'public receipt mount writable')
        try: fd = os.open(path, os.O_WRONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except OSError as error:
            need(error.errno in (errno.EROFS, errno.EACCES, errno.EPERM),
                 'public receipt write probe failed for an unexpected reason')
        else:
            os.close(fd)
            raise ValueError('public receipt write not denied')
    raw, info = read_file(path, 128 * 1024 * 1024)
    need(stat.S_IMODE(info.st_mode) == 0o400, 'public receipt mode')
    data = json.loads(raw)
    need(data.get('schema') == 'sol-public-install-r15' and data.get('preCold') is True and
         data.get('executionHost') == binding['executionHost'] and data.get('caseCommit') == binding['caseCommit'],
         'public receipt authority mismatch')
    lock = data.get('lockfile')
    need(isinstance(lock, dict) and set(lock) == {'path', 'sha256'} and lock['path'] == 'bun.lock' and
         lock['sha256'] == '1bc72336a288b1f28dbe6c6e2ba5cc291ad8bca50563c44dfcb12141945bf4fa', 'public lockfile')
    actual, _ = read_file(os.path.join(binding['caseIdentity']['path'], 'bun.lock'), 128 * 1024 * 1024)
    need(hashlib.sha256(actual).hexdigest() == lock['sha256'], 'public lockfile mismatch')
    return {'path': path, 'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw)}


def verify(args):
    source = load_source(args.source_directory, args.source_manifest_sha256)
    worktree = canonical(args.worktree)
    canonical(args.baseline)
    need(os.path.commonpath((worktree, args.baseline)) != worktree, 'baseline in worktree')
    raw, info = read_file(args.baseline, 128 * 1024 * 1024)
    need(stat.S_IMODE(info.st_mode) == 0o400 and len(raw) == args.baseline_bytes and
         hashlib.sha256(raw).hexdigest() == args.baseline_sha256, 'baseline mismatch')
    data = json.loads(raw)
    need(raw == (json.dumps(data, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode(),
         'baseline not canonical')
    binding = envelope(data, args.source_manifest_sha256, worktree)
    before = watcher(args.watch_state, args.baseline_sha256, worktree, args.source_manifest_sha256, data['watcher'])
    need((before['jobStart'], before['deadline']) == (binding['hostJobStartedAtEpoch'], binding['deadlineEpoch']), 'deadline mismatch')
    descriptor = data['snapshot'].get('publicReceipt')
    if descriptor is not None: need(public_receipt(descriptor['path'], binding, require_readonly=True) == descriptor, 'public receipt mismatch')
    current = source.snapshot(Path(worktree), data['snapshot']['cohort'], descriptor)
    source.compare(data['snapshot'], current)
    completed = time.monotonic_ns()
    deadline = time.monotonic() + 10
    while True:
        after = watcher(args.watch_state, args.baseline_sha256, worktree, args.source_manifest_sha256, data['watcher'])
        need(after['sequence'] >= before['sequence'] and after['events'] >= before['events'] and
             after['drainedMonotonicNS'] >= before['drainedMonotonicNS'], 'watch state rollback')
        if after['sequence'] > before['sequence'] and after['drainedMonotonicNS'] > completed:
            break
        need(time.monotonic() < deadline, 'watcher progress timeout')
        time.sleep(0.05)
    raw2, _ = read_file(args.baseline, 128 * 1024 * 1024)
    need(raw2 == raw, 'baseline changed')
    return {'before': before, 'after': after, 'snapshotCompletedMonotonicNS': completed}


def capture(args):
    source = load_source(args.source_directory, args.source_manifest_sha256)
    root = canonical(args.worktree)
    need(os.path.isabs(args.baseline) and os.path.commonpath((root, args.baseline)) != root, 'invalid baseline location')
    binding = json.loads(read_file(args.binding, 1024 * 1024)[0])
    state = watcher(args.watch_state, None, root, args.source_manifest_sha256)
    descriptor = public_receipt(args.public_receipt, binding) if args.public_receipt else None
    snap = source.snapshot(Path(root), json.loads(read_file(args.cohort, 1024 * 1024)[0]), descriptor)
    value = {'schema': 'sol-ignored-baseline-r15', 'binding': binding, 'snapshot': snap,
             'watcher': {'nonce': state['nonce'], 'statePath': args.watch_state,
                         'pid': state['pid'], 'startTimeTicks': state['startTicks'],
                         'socketPath': state['socketPath'], 'socketIdentity': state['socketIdentity']}}
    envelope(value, args.source_manifest_sha256, root)
    need((state['jobStart'], state['deadline']) == (binding['hostJobStartedAtEpoch'], binding['deadlineEpoch']), 'deadline mismatch')
    watcher(args.watch_state, None, root, args.source_manifest_sha256, value['watcher'])
    raw = (json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode()
    tmp = args.baseline + '.new.' + str(os.getpid())
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        os.link(tmp, args.baseline, follow_symlinks=False)
        parent = os.open(os.path.dirname(args.baseline), os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(parent)
        finally: os.close(parent)
    finally: os.unlink(tmp)
    digest = hashlib.sha256(raw).hexdigest()
    barrier(state, value['watcher'], digest, None, operation='bind')
    print(json.dumps({'sha256': digest, 'bytes': len(raw)}, sort_keys=True))


def main():
    parser = argparse.ArgumentParser()
    modes = parser.add_subparsers(dest='mode', required=True)
    for name in ('verify', 'capture'):
        p = modes.add_parser(name)
        for opt in ('source-directory', 'source-manifest-sha256', 'baseline', 'watch-state', 'worktree'):
            p.add_argument('--' + opt, required=True)
        if name == 'verify':
            p.add_argument('--baseline-sha256', required=True)
            p.add_argument('--baseline-bytes', required=True, type=int)
            p.add_argument('--phase', choices=('wp0', 'wp1', 'wp2-before', 'wp2-after'), required=True)
        else:
            p.add_argument('--binding', required=True)
            p.add_argument('--cohort', required=True)
            p.add_argument('--public-receipt')
    args = parser.parse_args()
    try:
        if args.mode == 'verify':
            print(json.dumps(verify(args), sort_keys=True, separators=(',', ':')))
        else:
            capture(args)
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
        print('HOLD: ' + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__': sys.exit(main())
