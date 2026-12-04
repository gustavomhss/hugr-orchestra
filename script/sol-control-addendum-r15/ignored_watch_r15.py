"""Owner-only Linux inotify monitor; all ambiguity permanently dirties the run."""
import argparse
import ctypes
import hashlib
import json
import os
import select
import socket
import struct
import sys
import time
from pathlib import Path

from ignored_snapshot_r15 import Hold, _relative

MASK = 0x00000FC6 | 0x00000400 | 0x00000800 | 0x00002000 | 0x00004000 | 0x00008000
OVERFLOW = 0x00004000
IGNORED = 0x00008000
ISDIR = 0x40000000
APPROVED = frozenset(('packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'))
SCHEMA = 'sol-ignored-watch-r15'


def ticks(pid):
    data = Path(f'/proc/{pid}/stat').read_text()
    return int(data[data.rfind(')') + 2:].split()[19])


def atomic(path, value):
    path = Path(path)
    tmp = path.with_name(path.name + '.tmp.' + str(os.getpid()))
    data = (json.dumps(value, sort_keys=True, separators=(',', ':')) + '\n').encode()
    fd = os.open(tmp, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(tmp, path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(directory)
        finally: os.close(directory)
    finally:
        if tmp.exists(): tmp.unlink()


def run(args):
    if sys.platform != 'linux' or not (args.job_start > 0 and args.deadline <= args.job_start + 16200 and args.deadline > time.time()):
        raise Hold('unsupported host or deadline')
    root = os.path.realpath(args.worktree, strict=True)
    if root != args.worktree or os.path.commonpath((root, os.path.realpath(args.state))) == root:
        raise Hold('invalid worktree or state location')
    cohort = json.loads(Path(args.cohort).read_bytes())
    if not isinstance(cohort, dict): raise Hold('invalid cohort')
    roots = [(root, '')]
    for name, target in cohort.items():
        _relative(name)
        if os.path.realpath(os.path.join(root, name), strict=True) != target:
            raise Hold('cohort mismatch')
        if os.path.commonpath((root, target)) != root:
            roots.append((target, name))
    libc = ctypes.CDLL(None, use_errno=True)
    fd = libc.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC)
    if fd < 0: raise Hold('inotify unavailable')
    add = libc.inotify_add_watch
    add.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
    add.restype = ctypes.c_int
    watches = {}
    if not os.path.isabs(args.socket) or os.path.commonpath((root, os.path.realpath(args.socket))) == root: raise Hold('invalid socket location')
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    if os.path.exists(args.socket): raise Hold('existing socket')
    listener.bind(args.socket)
    os.chmod(args.socket, 0o600)
    listener.listen(8)
    sockstat = os.stat(args.socket, follow_symlinks=False)
    state = {'schema': SCHEMA, 'worktree': root, 'worktreeDevice': os.stat(root).st_dev,
             'worktreeInode': os.stat(root).st_ino, 'nonce': args.nonce, 'pid': os.getpid(),
             'startTicks': ticks(os.getpid()), 'jobStart': args.job_start, 'deadline': args.deadline,
             'baselineSHA256': None, 'sourceManifestSHA256': args.source_manifest_sha256,
             'socketPath': args.socket, 'socketIdentity': {'device': sockstat.st_dev, 'inode': sockstat.st_ino},
             'sequence': 0, 'events': 0, 'dirty': False, 'reason': None, 'updatedAt': time.time(),
             'drainedMonotonicNS': 0}
    if len(args.nonce) < 32 or len(args.source_manifest_sha256) != 64 or os.path.exists(args.state):
        raise Hold('invalid watcher identity or existing state')

    def watch_tree(path, prefix):
        for directory, dirs, _ in os.walk(path, topdown=True, followlinks=False):
            dirs[:] = [d for d in dirs if not (directory == root and d == '.git') and not os.path.islink(os.path.join(directory, d))]
            relative = os.path.relpath(directory, path)
            name = prefix if relative == '.' else '/'.join(x for x in (prefix, relative) if x)
            wd = add(fd, os.fsencode(directory), MASK)
            if wd < 0: raise Hold('inotify watch failed')
            if wd in watches and watches[wd] != name: raise Hold('ambiguous watch alias')
            watches[wd] = name
            if len(watches) > 200_000: raise Hold('watch limit')

    def read_baseline():
        descriptor = os.open(args.baseline, os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
        try:
            before = os.fstat(descriptor)
            if not 0 <= before.st_size <= 128 * 1024 * 1024: raise Hold('baseline size')
            digest = hashlib.sha256()
            size = 0
            while True:
                part = os.read(descriptor, 1024 * 1024)
                if not part: break
                size += len(part)
                if size > before.st_size: raise Hold('baseline grew')
                digest.update(part)
            after = os.fstat(descriptor)
            if size != before.st_size or (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns):
                raise Hold('baseline changed')
            return digest.hexdigest()
        finally: os.close(descriptor)

    def publish():
        if time.time() >= args.deadline: raise Hold('deadline')
        current = os.stat(root, follow_symlinks=False)
        if (current.st_dev, current.st_ino) != (state['worktreeDevice'], state['worktreeInode']): raise Hold('worktree identity lost')
        if state['baselineSHA256'] is not None and read_baseline() != state['baselineSHA256']:
            raise Hold('baseline changed')
        # Sample BEFORE draining: a published timestamp later than a reader's
        # snapshot completion guarantees the EAGAIN drain happened afterwards.
        drained_after = time.monotonic_ns()
        drain()
        state['drainedMonotonicNS'] = drained_after
        state['sequence'] += 1
        state['updatedAt'] = time.time()
        atomic(args.state, state)

    def drain(strict=False):
        count = 0
        while True:
            try: data = os.read(fd, 1024 * 1024)
            except BlockingIOError: break
            if not data: raise Hold('inotify eof')
            pos = 0
            while pos < len(data):
                if pos + 16 > len(data): raise Hold('truncated event')
                wd, mask, cookie, size = struct.unpack_from('iIII', data, pos)
                pos += 16
                if pos + size > len(data): raise Hold('truncated event name')
                raw = data[pos:pos + size].split(b'\0', 1)[0]
                pos += size
                if mask & (OVERFLOW | IGNORED) or wd not in watches: raise Hold('watch loss or overflow')
                name = '/'.join(x for x in (watches[wd], os.fsdecode(raw)) if x)
                state['events'] += 1
                count += 1
                if strict or name not in APPROVED or mask & ISDIR:
                    raise Hold('unexpected filesystem event: ' + name + ' mask=' + hex(mask))
        return count

    def serve(connection):
        connection.settimeout(600)
        data = b''
        while not data.endswith(b'\n'):
            part = connection.recv(4096)
            if not part or len(data) + len(part) > 16384: raise Hold('invalid request')
            data += part
        request = json.loads(data)
        if not isinstance(request, dict) or request.get('nonce') != args.nonce:
            raise Hold('request identity')
        drain()
        if set(request) != {'operation', 'nonce', 'baselineSHA256', 'requestID'} or request.get('operation') != 'bind' or state['baselineSHA256'] is not None:
            raise Hold('baseline rebind or unsupported request')
        digest = read_baseline()
        if digest != request['baselineSHA256']: raise Hold('baseline mismatch')
        state['baselineSHA256'] = digest
        if time.time() >= args.deadline: raise Hold('deadline')
        publish()
        response = {'nonce': args.nonce, 'baselineSHA256': state['baselineSHA256'],
                    'requestID': request['requestID'], 'sequence': state['sequence'], 'ok': True}
        connection.sendall((json.dumps(response, sort_keys=True, separators=(',', ':')) + '\n').encode())

    try:
        for location, prefix in roots: watch_tree(location, prefix)
        publish()
        while not state['dirty']:
            if time.time() >= args.deadline: raise Hold('deadline')
            current = os.stat(root, follow_symlinks=False)
            if (current.st_dev, current.st_ino) != (state['worktreeDevice'], state['worktreeInode']): raise Hold('worktree identity lost')
            ready, _, _ = select.select([fd, listener], [], [], min(2, max(0, args.deadline - time.time())))
            if fd in ready: drain()
            if listener in ready:
                connection, _ = listener.accept()
                try: serve(connection)
                finally: connection.close()
            publish()
    except BaseException as error:
        state['dirty'] = True
        state['reason'] = str(error)[:200]
        try:
            state['sequence'] += 1
            state['updatedAt'] = time.time()
            atomic(args.state, state)
        finally:
            listener.close()
            os.close(fd)
        if isinstance(error, (KeyboardInterrupt, SystemExit)): raise
        raise Hold('watcher stopped dirty') from error


def main():
    parser = argparse.ArgumentParser()
    for key in ('worktree', 'cohort', 'baseline', 'state', 'nonce', 'source-manifest-sha256', 'socket'):
        parser.add_argument('--' + key, required=True)
    parser.add_argument('--job-start', required=True, type=float)
    parser.add_argument('--deadline', required=True, type=float)
    run(parser.parse_args())


if __name__ == '__main__': main()
