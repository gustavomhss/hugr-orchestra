"""Bounded byte I/O and source loading for the r13 handoff package."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import types
import sys

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()

def regular(path, limit=128 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
             and 0 <= before.st_size <= limit, 'Bounded owner file required')
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    need(all(getattr(before, key) == getattr(after, key) for key in
             ('st_dev', 'st_ino', 'st_size', 'st_mode', 'st_mtime_ns', 'st_ctime_ns'))
         and len(raw) == before.st_size, 'File changed during read')
    return raw

def package(directory, expected):
    directory = Path(directory)
    need(directory.is_absolute() and directory.resolve(strict=True) == directory
         and re.fullmatch('[a-f0-9]{64}', expected), 'Explicit physical package and digest required')
    manifest_raw = regular(directory / 'source-manifest.json')
    need(sha(manifest_raw) == expected, 'Package manifest differs')
    manifest = json.loads(manifest_raw)
    rows = manifest['files']
    need(isinstance(rows, list) and rows and len({row['path'] for row in rows}) == len(rows),
         'Manifest roster is missing or duplicated')
    files = {}
    for row in rows:
        relative = PurePosixPath(row['path'])
        need(not relative.is_absolute() and str(relative) == row['path']
             and '..' not in relative.parts and row['path'] != 'source-manifest.json', 'Unsafe source member')
        raw = regular(directory / row['path'])
        need(len(raw) == row['bytes'] and sha(raw) == row['sha256'], 'Source member changed: ' + row['path'])
        files[row['path']] = raw
    return files, manifest

def load_module(name, raw, path):
    module = types.ModuleType(name)
    module.__file__ = str(path)
    module.__r13_source_sha256__ = sha(raw)
    sys.modules[name] = module
    try:
        exec(compile(raw, str(path), 'exec'), module.__dict__)
    except BaseException:
        sys.modules.pop(name, None)
        raise
    return module

def cold_package(directory, expected):
    files, manifest = package(directory, expected)
    modules = {}
    for name in ('qualified_credential_r12', 'transport_contract_r13', 'credential_cold_remote_r13'):
        modules[name] = load_module(name, files[name + '.py'], Path(directory) / (name + '.py'))
    return modules['credential_cold_remote_r13'], files, manifest

def output(directory, name, raw):
    directory = Path(directory)
    need(directory.is_absolute() and directory.resolve(strict=True) == directory
         and '/' not in name and name not in ('.', '..'), 'Canonical output directory/name required')
    target = directory / name
    if target.exists() or target.is_symlink():
        need(regular(target) == raw, 'Different retained output already exists')
        return
    descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    descriptor = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
