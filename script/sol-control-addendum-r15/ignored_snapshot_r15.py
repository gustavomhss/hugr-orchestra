"""Fail-closed inventory of the approved ignored dependency cohort."""
import hashlib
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


def _relative(name):
    if not isinstance(name, str) or not name or name.startswith('/') or '\x00' in name:
        raise Hold('invalid relative path')
    parts = name.split('/')
    if any(part in ('', '.', '..', '.git') for part in parts) or SECRET.search(name):
        raise Hold('unsafe or credential-shaped path')
    return name


def snapshot(worktree: Path, cohort: dict[str, str]) -> dict:
    try:
        return _snapshot(worktree, cohort)
    except Hold:
        raise
    except (OSError, UnicodeError, subprocess.SubprocessError, ValueError) as error:
        raise Hold('inventory unavailable') from error


def _snapshot(worktree, cohort):
    if not isinstance(cohort, dict) or not isinstance(worktree, Path):
        raise Hold('invalid input')
    root = os.path.realpath(worktree, strict=True)
    if str(worktree) != root or not os.path.isdir(root):
        raise Hold('worktree must be canonical physical root')
    root_before = os.stat(root, follow_symlinks=False)
    normalized = {}
    for name, destination in cohort.items():
        _relative(name)
        if not isinstance(destination, str) or not os.path.isabs(destination):
            raise Hold('invalid cohort destination')
        physical = os.path.realpath(os.path.join(root, name), strict=True)
        if SECRET.search(physical) or physical != destination or not os.path.isdir(physical):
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
        _relative(name)
        if not any(name == key or name.startswith(key + '/') for key in normalized):
            raise Hold('unknown ignored path')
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
                    _relative(name)
                    if not any(name == key or name.startswith(key + '/') for key in normalized):
                        raise Hold('unknown ignored directory')
                else:
                    pending.append((name, path))
    for key in normalized:
        if not any(key == name or key.startswith(name + '/') or name.startswith(key + '/') for name in confirmed):
            raise Hold('cohort not confirmed ignored')
    entries = []
    total = 0

    def add(path, name, allowed, root_link=False):
        nonlocal total
        _relative(name)
        if len(entries) >= MAX_ENTRIES:
            raise Hold('entry limit')
        before = os.lstat(path)
        entry = {'path': name, **_identity(before)}
        if stat.S_ISLNK(before.st_mode):
            target = os.readlink(path)
            resolved = os.path.realpath(path, strict=True)
            if SECRET.search(target) or SECRET.search(resolved): raise Hold('credential-shaped link')
            if root_link:
                if resolved != normalized[name]: raise Hold('unapproved symbolic link')
            elif os.path.commonpath((resolved, allowed)) != allowed:
                raise Hold('unapproved symbolic link')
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
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NOATIME | getattr(os, 'O_CLOEXEC', 0))
        try:
            if _identity(os.fstat(fd)) != _identity(before):
                raise Hold('file changed before read')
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
    return {'schema': SCHEMA, 'worktree': {'path': root, 'device': root_before.st_dev, 'inode': root_before.st_ino},
            'cohort': normalized, 'entries': sorted(entries, key=lambda entry: entry['path'])}


def compare(baseline: dict, current: dict) -> None:
    if not isinstance(baseline, dict) or not isinstance(current, dict):
        raise Hold('invalid snapshot')
    for value in (baseline, current):
        if set(value) != {'schema', 'worktree', 'cohort', 'entries'} or value['schema'] != SCHEMA:
            raise Hold('invalid snapshot schema')
        if not isinstance(value['worktree'], dict) or set(value['worktree']) != {'path', 'device', 'inode'}:
            raise Hold('invalid worktree identity')
        if not isinstance(value['cohort'], dict) or not isinstance(value['entries'], list) or len(value['entries']) > MAX_ENTRIES:
            raise Hold('invalid snapshot contents')
        identity = value['worktree']
        if not isinstance(identity['path'], str) or not os.path.isabs(identity['path']) or any(type(identity[k]) is not int or identity[k] < 0 for k in ('device', 'inode')):
            raise Hold('invalid worktree identity')
        for key, dest in value['cohort'].items():
            _relative(key)
            if not isinstance(dest, str) or not os.path.isabs(dest): raise Hold('invalid cohort')
        previous = ''
        total = 0
        for item in value['entries']:
            if not isinstance(item, dict):
                raise Hold('invalid entry')
            name = _relative(item.get('path'))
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
