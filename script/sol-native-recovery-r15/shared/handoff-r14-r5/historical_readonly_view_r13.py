"""Separate readonly view for the retained historical maps; no native input or source mutation."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
SOURCE_RELATIVE = 'operator/native-v11-historical'
VIEW_RELATIVE = 'operator/native-v11-historical-readonly-r13'
ORIGINAL_SOURCE_MANIFEST = 'a0bb18a05e7b6b2dc9c0e2b8cb276764099a71b875c5c302444b72b9a8f92f53'
CONTRACT_SHA256 = '1926983315adc13ab57f560c82601070de4b440d935a2a3d2c2d43b0e19983f3'
REMOTE_SHA256 = '8a449a9897716133670d0704a84b078e50b6f5a381d4e28ddae6aa60d51a8035'
MAPS = {
    'transport-map.json': (7232, '8845a7a38dea9776c7f8f7190aa97eb7f9eee249ac9cb2853f191384c930505f'),
    'historical-transport-map-v9.json': (4457, '0add8aa8a402d7ab11e139e9f835ba19790bc66df3bb7c482144a63ab0760b5d'),
}
ANCHOR = "\n_r11_historical_directory = '/home/runner/work/_temp/sol-native-recovery/operator/native-v11-historical'\n"
REPLACEMENT = "\n_r11_historical_directory = '/home/runner/work/_temp/sol-native-recovery/operator/native-v11-historical-readonly-r13'\n"

def need(value, message):
    if not value:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode()

def metadata(path, item):
    return {'path': str(path), 'device': item.st_dev, 'inode': item.st_ino,
            'bytes': item.st_size, 'mode': stat.S_IMODE(item.st_mode),
            'uid': item.st_uid, 'gid': item.st_gid, 'nlink': item.st_nlink,
            'mtimeNS': item.st_mtime_ns, 'ctimeNS': item.st_ctime_ns}

def regular(path, mode, limit=32768):
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical historical view path required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid()
             and before.st_nlink == 1 and before.st_size <= limit
             and stat.S_IMODE(before.st_mode) == mode, 'Historical file owner, mode or shape differs')
        raw = stream.read()
        after = os.fstat(stream.fileno())
    value = metadata(path, before)
    need(value == metadata(path, after) == metadata(path, path.stat(follow_symlinks=False)),
         'Historical file changed while reading')
    return raw, dict(value, sha256=sha(raw))

def directory(path):
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical view directory required')
    value = path.stat(follow_symlinks=False)
    need(stat.S_ISDIR(value.st_mode) and value.st_uid == os.getuid()
         and stat.S_IMODE(value.st_mode) == 0o700, 'Private owned view directory required')

def durable_directory(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def save(path, raw):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as output:
        output.write(raw); output.flush(); os.fsync(output.fileno())
    checked, info = regular(path, 0o400)
    need(checked == raw, 'New readonly view bytes differ')
    return info

def identity(context, source_manifest_sha):
    need(sys.platform.startswith('linux'), 'Historical view requires Actions Linux')
    need(isinstance(source_manifest_sha, str) and re.fullmatch('[a-f0-9]{64}', source_manifest_sha),
         'Qualified native adapter manifest required')
    host = context['mapping']['executionHost']
    need(type(host.get('runID')) is int and type(host.get('jobID')) is int
         and type(host.get('attempt')) is int and min(host['runID'], host['jobID'], host['attempt']) > 0,
         'Actual Actions host required')
    job, _ = regular(ROOT / 'operator/actions-job-id', 0o600, 100)
    need(job.decode().strip() == str(host['jobID'])
         and os.environ.get('GITHUB_RUN_ID') == str(host['runID'])
         and os.environ.get('GITHUB_RUN_ATTEMPT') == str(host['attempt']), 'Actual Actions identity differs')
    need(isinstance(context.get('hashes'), dict) and bool(context['hashes']),
         'Actual transport pins required')
    return dict(host)

def sources():
    result = {}
    for name, (size, digest) in MAPS.items():
        raw, info = regular(ROOT / SOURCE_RELATIVE / name, 0o600)
        need(len(raw) == size and sha(raw) == digest, 'Retained historical source bytes differ: ' + name)
        result[name] = (raw, info)
    return result

def verify_view(context, source_manifest_sha):
    host = identity(context, source_manifest_sha)
    target = ROOT / VIEW_RELATIVE
    directory(target)
    need({p.name for p in target.iterdir()} == set(MAPS) | {'readback.json'},
         'Historical view roster differs or staging is incomplete')
    raw, _ = regular(target / 'readback.json', 0o400)
    receipt = json.loads(raw)
    need(encoded(receipt) == raw, 'Historical view receipt encoding differs')
    need(receipt.get('schema') == 'sol-native-historical-readonly-view-r13'
         and receipt.get('executionHost') == host and receipt.get('transportPins') == context['hashes']
         and receipt.get('nativeSourceManifestSHA256') == source_manifest_sha
         and receipt.get('historicalSourceManifestSHA256') == ORIGINAL_SOURCE_MANIFEST
         and receipt.get('originalDirectory') == str(ROOT / SOURCE_RELATIVE)
         and receipt.get('viewDirectory') == str(target)
         and receipt.get('originalsUnchanged') is True and receipt.get('nativeInputSubmitted') is False,
         'Historical view attribution differs')
    original = sources()
    records = receipt.get('files')
    need(isinstance(records, list) and len(records) == len(MAPS)
         and [r.get('name') for r in records] == sorted(MAPS), 'Historical view receipt roster differs')
    for row in records:
        name = row['name']
        copied, current = regular(target / name, 0o400)
        need(row.get('source') == original[name][1] and row.get('view') == current
             and copied == original[name][0], 'Historical source or readonly view changed: ' + name)
    after = sources()
    need(original == after, 'Historical sources changed while verifying view')
    return {'receipt': receipt, 'readbackSHA256': sha(raw), 'readbackBytes': len(raw),
            'readbackPath': str(target / 'readback.json')}

def ensure_view(context, source_manifest_sha, *, create=False):
    host = identity(context, source_manifest_sha)
    target = ROOT / VIEW_RELATIVE
    if os.path.lexists(target):
        return verify_view(context, source_manifest_sha)
    need(create, 'Historical readonly view must be staged by inspection first')
    before = sources()
    need(target.parent.resolve(strict=True) == target.parent, 'Physical operator parent required')
    os.mkdir(target, 0o700)
    directory(target)
    records = []
    for name in sorted(MAPS):
        raw, original = before[name]
        copied = save(target / name, raw)
        records.append({'name': name, 'source': original, 'view': copied})
    need(sources() == before, 'Retained historical sources changed during staging')
    receipt = {'schema': 'sol-native-historical-readonly-view-r13',
               'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'executionHost': host, 'transportPins': dict(context['hashes']),
               'nativeSourceManifestSHA256': source_manifest_sha,
               'historicalSourceManifestSHA256': ORIGINAL_SOURCE_MANIFEST,
               'originalDirectory': str(ROOT / SOURCE_RELATIVE), 'viewDirectory': str(target),
               'files': records, 'originalsUnchanged': True, 'nativeInputSubmitted': False}
    save(target / 'readback.json', encoded(receipt))
    durable_directory(target)
    durable_directory(target.parent)
    return verify_view(context, source_manifest_sha)

def adapt_composition(source):
    need(isinstance(source, str) and source.count(ANCHOR) == 1
         and REPLACEMENT not in source, 'Exact single historical directory anchor required')
    adapted = source.replace(ANCHOR, REPLACEMENT, 1)
    need(adapted.replace(REPLACEMENT, ANCHOR, 1) == source,
         'Historical composition changed beyond the directory anchor')
    return adapted
