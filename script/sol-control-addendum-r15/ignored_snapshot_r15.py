"""Fail-closed inventory of the approved ignored dependency cohort."""
import hashlib
import json
import os
import re
import stat
import subprocess
from pathlib import Path


class Hold(ValueError):
    pass


MAX_ENTRIES = 200_000
MAX_FILE = 256 * 1024 * 1024
MAX_TOTAL = 8 * 1024 * 1024 * 1024
SCHEMA = 'sol-ignored-snapshot-r15'
SECRET = re.compile(r'(^|[./_-])(\.env|auth|credentials?|secrets?|tokens?|private[_-]?keys?)([./_-]|$)', re.I)


def _identity(info):
    return {key: getattr(info, attr) for key, attr in (
        ('device', 'st_dev'), ('inode', 'st_ino'), ('mode', 'st_mode'), ('uid', 'st_uid'),
        ('gid', 'st_gid'), ('nlink', 'st_nlink'), ('size', 'st_size'),
        ('mtime_ns', 'st_mtime_ns'), ('ctime_ns', 'st_ctime_ns'))}


def _relative(name, allow_public=False):
    if not isinstance(name, str) or not name or name.startswith('/') or '\x00' in name:
        raise Hold('invalid relative path')
    parts = name.split('/')
    if any(part in ('', '.', '..', '.git') for part in parts) or (not allow_public and SECRET.search(name)):
        raise Hold('unsafe or credential-shaped path')
    return name


def snapshot(worktree: Path, cohort: dict[str, str], public_receipt=None) -> dict:
    try:
        return _snapshot(worktree, cohort, public_receipt)
    except Hold:
        raise
    except (OSError, UnicodeError, subprocess.SubprocessError, ValueError) as error:
        raise Hold('inventory unavailable') from error


def _snapshot(worktree, cohort, public_receipt):
    if not isinstance(cohort, dict) or not isinstance(worktree, Path):
        raise Hold('invalid input')
    root = os.path.realpath(worktree, strict=True)
    if str(worktree) != root or not os.path.isdir(root):
        raise Hold('worktree must be canonical physical root')
    root_before = os.stat(root, follow_symlinks=False)
    receipt = None
    if public_receipt is not None:
        if not isinstance(public_receipt, dict) or set(public_receipt) != {'path', 'sha256', 'bytes'}:
            raise Hold('invalid public receipt descriptor')
        receipt_path = public_receipt['path']
        if not isinstance(receipt_path, str) or not os.path.isabs(receipt_path) or os.path.realpath(receipt_path, strict=True) != receipt_path:
            raise Hold('invalid public receipt path')
        fd = os.open(receipt_path, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, 'O_NOATIME', 0))
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o400 or info.st_size > 128 * 1024 * 1024 or info.st_size != public_receipt['bytes']:
                raise Hold('invalid public receipt')
            chunks = []
            remaining = info.st_size
            while remaining:
                data = os.read(fd, min(1024 * 1024, remaining))
                if not data: raise Hold('truncated public receipt')
                chunks.append(data); remaining -= len(data)
            if _identity(os.fstat(fd)) != _identity(info): raise Hold('public receipt raced')
            raw = b''.join(chunks)
        finally: os.close(fd)
        if hashlib.sha256(raw).hexdigest() != public_receipt['sha256']: raise Hold('public receipt digest mismatch')
        receipt = json.loads(raw)
        if not isinstance(receipt, dict) or set(receipt) != {'schema','worktree','cohort','executionHost','caseCommit','lockfile','preCold','records'} or receipt['schema'] != 'sol-public-install-r15' or receipt['preCold'] is not True:
            raise Hold('invalid public receipt schema')
        if receipt['worktree'] != {'path': root, 'device': root_before.st_dev, 'inode': root_before.st_ino} or receipt['cohort'] != cohort or not isinstance(receipt['records'], dict):
            raise Hold('public receipt identity mismatch')
    normalized = {}
    for name, destination in cohort.items():
        _relative(name, receipt is not None)
        if not isinstance(destination, str) or not os.path.isabs(destination):
            raise Hold('invalid cohort destination')
        physical = os.path.realpath(os.path.join(root, name), strict=True)
        if physical == '/' or (SECRET.search(physical) and receipt is None) or physical != destination or not os.path.isdir(physical):
            raise Hold('cohort destination mismatch')
        if any(name == other or name.startswith(other + '/') or other.startswith(name + '/') for other in normalized):
            raise Hold('overlapping cohort roots')
        normalized[name] = destination
    normalized = dict(sorted(normalized.items()))
    proc = subprocess.run(['git', '--no-replace-objects', '-C', root, 'ls-files', '--others', '--ignored',
                           '--exclude-standard', '--directory', '-z'], stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, timeout=120, check=True,
                          env={'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
                               'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0', 'LC_ALL': 'C'})
    if len(proc.stdout) > 64 * 1024 * 1024 or (proc.stdout and not proc.stdout.endswith(b'\0')):
        raise Hold('ignored enumeration incomplete')
    ignored = [os.fsdecode(x).rstrip('/') for x in proc.stdout.split(b'\0') if x]
    for name in ignored:
        if not any(name == key or name.startswith(key + '/') for key in normalized):
            raise Hold('unknown ignored path')
        _relative(name, receipt is not None)
    # Git's ignored-file listing is not an inventory of empty directories. Walk only
    # directories already proven non-ignored; classify each next layer before descent.
    confirmed = set(ignored)
    pending = [('', root)]
    seen_dirs = 0
    while pending:
        layer, pending = pending, []
        candidates = []
        for prefix, directory in layer:
            with os.scandir(directory) as children:
                for child in children:
                    if not prefix and child.name == '.git':
                        continue
                    if child.is_dir(follow_symlinks=False):
                        name = '/'.join(x for x in (prefix, child.name) if x)
                        candidates.append((name, child.path))
                        seen_dirs += 1
                        if seen_dirs > MAX_ENTRIES: raise Hold('directory census limit')
        for index in range(0, len(candidates), 1024):
            batch = candidates[index:index + 1024]
            paths = b''.join(os.fsencode(name) + b'/\0' for name, _ in batch)
            checked = subprocess.run(['git', '--no-replace-objects', '-C', root, 'check-ignore', '-z', '--stdin'],
                input=paths, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120,
                env={'PATH': os.defpath, 'HOME': '/nonexistent', 'GIT_CONFIG_NOSYSTEM': '1',
                     'GIT_CONFIG_GLOBAL': '/dev/null', 'GIT_OPTIONAL_LOCKS': '0', 'LC_ALL': 'C'})
            if checked.returncode not in (0, 1) or (checked.stdout and not checked.stdout.endswith(b'\0')):
                raise Hold('directory ignore classification unavailable')
            classified = {os.fsdecode(raw).rstrip('/') for raw in checked.stdout.split(b'\0') if raw}
            if not classified <= {name for name, _ in batch}: raise Hold('invalid ignore classification')
            confirmed.update(classified)
            for name, path in batch:
                if name in classified:
                    if not any(name == key or name.startswith(key + '/') for key in normalized):
                        raise Hold('unknown ignored directory')
                    _relative(name, receipt is not None)
                else:
                    pending.append((name, path))
    for key in normalized:
        if not any(key == name or key.startswith(name + '/') or name.startswith(key + '/') for name in confirmed):
            raise Hold('cohort not confirmed ignored')
    entries = []
    total = 0

    def authorized(name):
        if receipt is None: raise Hold('unsafe or credential-shaped path')
        key = next((key for key in normalized if name == key or name.startswith(key + '/')), None)
        if key is None: raise Hold('sensitive path outside cohort')
        current = name
        while True:
            path = os.path.join(root, current)
            record = receipt['records'].get(current)
            if not isinstance(record, dict) or set(record) != {'physicalPath', 'identity', 'physicalIdentity'} or record['identity'] != _identity(os.lstat(path)) or record['physicalPath'] != os.path.realpath(path, strict=True) or record['physicalIdentity'] != _identity(os.stat(record['physicalPath'], follow_symlinks=False)):
                raise Hold('public provenance mismatch')
            if current == key: break
            current = current.rsplit('/', 1)[0]

    def open_member(allowed, name):
        key = next((key for key in normalized if name == key or name.startswith(key + '/')), None)
        if key is None or name == key: raise Hold('invalid file member')
        components = allowed.lstrip('/').split('/') + name[len(key) + 1:].split('/')
        directory = os.open('/', os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            for part in components[:-1]:
                nxt = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory)
                os.close(directory)
                directory = nxt
            return os.open(components[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NOATIME | getattr(os, 'O_CLOEXEC', 0), dir_fd=directory)
        finally:
            os.close(directory)

    def add(path, name, allowed, root_link=False):
        nonlocal total
        _relative(name, receipt is not None)
        if len(entries) >= MAX_ENTRIES:
            raise Hold('entry limit')
        before = os.lstat(path)
        resolved_path = os.path.realpath(path, strict=True)
        sensitive = bool(SECRET.search(name) or SECRET.search(resolved_path))
        if stat.S_ISLNK(before.st_mode): sensitive = sensitive or bool(SECRET.search(os.readlink(path)))
        if sensitive: authorized(name)
        entry = {'path': name, **_identity(before)}
        if stat.S_ISLNK(before.st_mode):
            target = os.readlink(path)
            resolved = os.path.realpath(path, strict=True)
            if receipt is None and (SECRET.search(target) or SECRET.search(resolved)): raise Hold('credential-shaped link')
            if root_link:
                if resolved != normalized[name]: raise Hold('unapproved symbolic link')
            elif os.path.commonpath((resolved, allowed)) != allowed:
                raise Hold('unapproved symbolic link: relative=' + json.dumps(name) + ' resolved=' + json.dumps(resolved))
            entry.update(kind='link', target=target)
            entries.append(entry)
            if _identity(os.lstat(path)) != _identity(before):
                raise Hold('link changed')
            if root_link: walk(resolved, name, allowed)
            return
        if stat.S_ISDIR(before.st_mode):
            entry['kind'] = 'directory'
            entries.append(entry)
            walk(path, name, allowed)
            if _identity(os.lstat(path)) != _identity(before):
                raise Hold('directory changed')
            return
        if not stat.S_ISREG(before.st_mode) or before.st_size > MAX_FILE:
            raise Hold('unsupported or oversized entry')
        total += before.st_size
        if total > MAX_TOTAL:
            raise Hold('cohort size limit')
        if not hasattr(os, 'O_NOATIME') or not hasattr(os, 'O_NOFOLLOW'):
            raise Hold('safe no-atime reads unavailable')
        if sensitive: authorized(name)
        fd = open_member(allowed, name)
        try:
            if _identity(os.fstat(fd)) != _identity(before):
                raise Hold('file changed before read')
            if sensitive: authorized(name)
            digest = hashlib.sha256()
            read = 0
            while True:
                data = os.read(fd, 1024 * 1024)
                if not data:
                    break
                read += len(data)
                if read > before.st_size:
                    raise Hold('file grew')
                digest.update(data)
            if read != before.st_size or _identity(os.fstat(fd)) != _identity(before) or _identity(os.lstat(path)) != _identity(before):
                raise Hold('file changed during read')
        finally:
            os.close(fd)
        entry.update(kind='file', sha256=digest.hexdigest())
        entries.append(entry)

    def walk(path, prefix, allowed):
        with os.scandir(path) as children:
            names = sorted(child.name for child in children)
        for child in names:
            add(os.path.join(path, child), prefix + '/' + child, allowed)

    for name in normalized:
        add(os.path.join(root, name), name, normalized[name], True)
    if _identity(os.stat(root, follow_symlinks=False)) != _identity(root_before):
        raise Hold('worktree identity changed')
    result = {'schema': SCHEMA, 'worktree': {'path': root, 'device': root_before.st_dev, 'inode': root_before.st_ino},
              'cohort': normalized, 'entries': sorted(entries, key=lambda entry: entry['path'])}
    if public_receipt is not None: result['publicReceipt'] = dict(public_receipt)
    return result


def compare(baseline: dict, current: dict) -> None:
    if not isinstance(baseline, dict) or not isinstance(current, dict):
        raise Hold('invalid snapshot')
    for value in (baseline, current):
        if set(value) not in ({'schema', 'worktree', 'cohort', 'entries'}, {'schema', 'worktree', 'cohort', 'entries', 'publicReceipt'}) or value['schema'] != SCHEMA:
            raise Hold('invalid snapshot schema')
        if not isinstance(value['worktree'], dict) or set(value['worktree']) != {'path', 'device', 'inode'}:
            raise Hold('invalid worktree identity')
        if not isinstance(value['cohort'], dict) or not isinstance(value['entries'], list) or len(value['entries']) > MAX_ENTRIES:
            raise Hold('invalid snapshot contents')
        if 'publicReceipt' in value:
            desc = value['publicReceipt']
            if not isinstance(desc, dict) or set(desc) != {'path','sha256','bytes'} or not isinstance(desc['path'], str) or not os.path.isabs(desc['path']) or not isinstance(desc['sha256'], str) or not re.fullmatch(r'[0-9a-f]{64}', desc['sha256']) or type(desc['bytes']) is not int or not 0 <= desc['bytes'] <= 128 * 1024 * 1024:
                raise Hold('invalid public receipt descriptor')
        identity = value['worktree']
        if not isinstance(identity['path'], str) or not os.path.isabs(identity['path']) or any(type(identity[k]) is not int or identity[k] < 0 for k in ('device', 'inode')):
            raise Hold('invalid worktree identity')
        for key, dest in value['cohort'].items():
            _relative(key, 'publicReceipt' in value)
            if not isinstance(dest, str) or not os.path.isabs(dest): raise Hold('invalid cohort')
        previous = ''
        total = 0
        for item in value['entries']:
            if not isinstance(item, dict):
                raise Hold('invalid entry')
            name = _relative(item.get('path'), 'publicReceipt' in value)
            kind = item.get('kind')
            fields = {'path', 'kind', 'device', 'inode', 'mode', 'uid', 'gid', 'nlink', 'size', 'mtime_ns', 'ctime_ns'}
            if kind == 'file': fields.add('sha256')
            elif kind == 'link': fields.add('target')
            elif kind != 'directory': raise Hold('invalid kind')
            if set(item) != fields or name <= previous or not any(name == key or name.startswith(key + '/') for key in value['cohort']):
                raise Hold('invalid entry fields or order')
            if any(type(item[k]) is not int or item[k] < 0 for k in ('device', 'inode', 'mode', 'uid', 'gid', 'nlink', 'size', 'mtime_ns', 'ctime_ns')):
                raise Hold('invalid metadata')
            if kind == 'file':
                if not stat.S_ISREG(item['mode']) or item['size'] > MAX_FILE or not isinstance(item['sha256'], str) or not re.fullmatch(r'[0-9a-f]{64}', item['sha256']): raise Hold('invalid file')
                total += item['size']
                if total > MAX_TOTAL: raise Hold('cohort size limit')
            elif kind == 'directory' and not stat.S_ISDIR(item['mode']): raise Hold('invalid directory')
            elif kind == 'link' and (not stat.S_ISLNK(item['mode']) or not isinstance(item['target'], str)): raise Hold('invalid link')
            previous = name
    if baseline != current:
        raise Hold('ignored cohort drift')
