#!/usr/bin/env python3
"""Binary/text stdin framing adapter for the frozen V11 documentary-copy driver.

The frozen plan package and C6 evaluator are never edited. Only main() invokes
the qualified driver; importing this module performs no host operation.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys

PLAN_MANIFEST_SHA = 'a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71'
DRIVER = 'stage-c6-evidence-v11.py'
DRIVER_SHA = '09c5cf58f1b96143d167c4e806974c91e6c9bcab5c450be467999dc298671ece'
OLD = b"sys.stdin=io.StringIO(json.dumps(x['payload']))"
NEW = b"sys.stdin=io.TextIOWrapper(io.BytesIO(json.dumps(x['payload']).encode('utf-8')),encoding='utf-8')"


def require(value, message):
    if not value:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def regular(path):
    path = Path(path)
    require(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical source required')
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as source:
        before = os.fstat(source.fileno())
        require(stat.S_ISREG(before.st_mode) and before.st_size <= 16 * 1024 * 1024,
                'Bound regular source required')
        raw = source.read(16 * 1024 * 1024 + 1)
        after = os.fstat(source.fileno())
    require((before.st_ino, before.st_size, before.st_mtime_ns) ==
            (after.st_ino, after.st_size, after.st_mtime_ns) and len(raw) == before.st_size,
            'Source changed while reading')
    return raw


def adapted_driver(raw):
    require(sha(raw) == DRIVER_SHA, 'Frozen documentary driver differs')
    require(raw.count(OLD) == 1 and NEW not in raw, 'Expected unique original stdin framing')
    return raw.replace(OLD, NEW)


def qualified_driver(directory):
    directory = Path(directory)
    require(directory.is_absolute() and directory.resolve(strict=True) == directory,
            'Canonical frozen helper directory required')
    manifest_raw = regular(directory / 'manifest.json')
    require(sha(manifest_raw) == PLAN_MANIFEST_SHA, 'Frozen plan manifest differs')
    manifest = json.loads(manifest_raw)
    require(manifest.get('schema') == 'sol-v11-plan-operator-source-package', 'Wrong frozen source package')
    names = set()
    for entry in manifest['files']:
        name = entry['file']
        require(isinstance(name, str) and '/' not in name and '\\' not in name
                and name not in ('', '.', '..') and name not in names, 'Unexpected frozen source member')
        names.add(name)
        raw = regular(directory / name)
        require(len(raw) == entry['bytes'] and sha(raw) == entry['sha256'], 'Frozen source member differs: ' + name)
    require({DRIVER, 'c6_evidence_v5.py', 'c6_readable_v11.py'} <= names, 'Documentary dependencies absent')
    path = directory / DRIVER
    return path, adapted_driver(regular(path))


def main():
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument('--helper-dir', required=True, type=Path)
    args, remaining = parser.parse_known_args()
    path, source = qualified_driver(args.helper_dir)
    # Relative imports and sibling source reads still resolve to the original
    # fully pinned directory. The adapter never installs replacement files.
    sys.path.insert(0, str(args.helper_dir))
    sys.argv = [str(path), *remaining]
    exec(compile(source, str(path), 'exec'), {'__name__': '__main__', '__file__': str(path)})


if __name__ == '__main__':
    main()
