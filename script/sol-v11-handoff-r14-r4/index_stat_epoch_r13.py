"""Qualified stat-only Git-index epoch; no import-time action and no canonical index write."""
import ast
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import struct
import sys
import types

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
EPOCH_RELATIVE = 'operator/native-index-stat-epoch-r13'
ADMISSION_RELATIVE = 'operator/native-recovery-r13/review-recovery-attempt.json'
HELPER_RELATIVE = 'operator/transport-r13/restore_helper_r13.py'
NATIVE_MANIFEST = '0cbd66843db8835dc0216b0e8d2a3e6755aaf82be680f365c7ad2e0f42c6f889'
RESTORE_HELPER_SHA256 = '5a9735da4d7bb74108d8cdb070a6a1739e8050929a6523b07bbbbed1df47fff2'
REQUEST_SHA256 = 'c838fd7a8dae4dde526249b8fa9940ba5519649f6256f9a09329f8104992ac3a'
ORIGINAL_SHA256 = '8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992'
OBSERVED_SHA256 = '28fd4707aadd6cfaa12bdd564dd32df01ed198f9d4f5992143911de807a2e2fe'
NORMALIZED_SHA256 = '7bdd562a85c8e80ceb0692208509ac46577061f627c3ec2b802bc05a96252c68'
INDEX_BYTES = 2149336
ENTRY_COUNT = 16539
ALLOWED_FIELDS = ('ctimeSeconds', 'ctimeNanoseconds', 'mtimeSeconds', 'mtimeNanoseconds', 'device', 'inode')
EXPECTED_EXTENSIONS = [{'signature': 'TREE', 'bytes': 92624,
    'sha256': '172bc29a7f53811338ab6b86feefcab15b02d087b3ec1e403eb53207d863c2b6'}]
EVIDENCE = {
    'diagnosticReadbackSHA256': '8f2ec4c09e4e593add0cb3f77634085da715ec29a7e1f3df3db340f1d4f196a1',
    'comparisonReadbackSHA256': '6670daeccecbf088c1bbba7350fcb4868122231c5052b76a8d92bb561a5c7c96',
    'strictEpochFactsSHA256': '6e2eff140c7e83c86772ee7988b0b59cfbe595b4da3691d1210fd3053effd07d',
    'historicalObservationFailureSHA256': 'eabce843c220feba8168ad60ccea9d9d3d55c5f7d4e2a44e5682461236183c50',
}

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode()

def parse_index(raw):
    """Pure bounded v2 parser; preserve all bytes except the explicitly allowed 24-byte stat prefix."""
    need(isinstance(raw, bytes) and 32 <= len(raw) <= 16 * 1024 * 1024, 'Bounded index bytes required')
    need(raw[:4] == b'DIRC' and hashlib.sha1(raw[:-20]).digest() == raw[-20:], 'Index signature or checksum differs')
    version, count = struct.unpack_from('>II', raw, 4)
    need(version == 2 and 0 < count <= 100000, 'Only a nonempty Git index v2 is supported')
    at = 12
    normalized = bytearray(raw[:-20])
    entries = []
    end_of_data = len(raw) - 20
    for _ in range(count):
        start = at
        need(start + 63 <= end_of_data, 'Truncated index entry')
        flags = struct.unpack_from('>H', raw, start + 60)[0]
        need(not flags & 0x4000, 'Extended flags are not valid in the supported v2 epoch')
        end = raw.find(b'\0', start + 62, end_of_data)
        need(end >= start + 63, 'Missing or empty index entry path')
        name = raw[start + 62:end]
        need(flags & 0xFFF == min(len(name), 0xFFF), 'Index path length flag differs')
        at = start + ((end - start + 1 + 7) // 8) * 8
        need(at <= end_of_data and set(raw[end:at]) <= {0}, 'Index padding differs')
        entries.append((name, (flags >> 12) & 3, start, at,
                        struct.unpack_from('>6I', raw, start)))
        normalized[start:start + 24] = b'\0' * 24
    keys = [(row[0], row[1]) for row in entries]
    need(keys == sorted(keys) and len(keys) == len(set(keys)), 'Index paths/stages are not ordered and unique')
    extensions = []
    extension_start = at
    while at < end_of_data:
        need(at + 8 <= end_of_data, 'Truncated index extension header')
        signature = raw[at:at + 4].decode('ascii')
        size = struct.unpack_from('>I', raw, at + 4)[0]
        end = at + 8 + size
        need(end <= end_of_data, 'Truncated index extension')
        extensions.append({'signature': signature, 'bytes': size, 'sha256': sha(raw[at + 8:end])})
        at = end
    need(at == end_of_data and len({x['signature'] for x in extensions}) == len(extensions),
         'Index extension roster differs')
    return {'version': version, 'count': count, 'entries': entries, 'normalized': bytes(normalized),
            'extensions': extensions, 'extensionBytes': raw[extension_start:end_of_data]}

def compare_bytes(original, observed):
    """Pure comparison reusable by final offline verification; never reads or writes a file."""
    left, right = parse_index(original), parse_index(observed)
    need(len(original) == len(observed) and left['count'] == right['count'],
         'Index size or entry count changed')
    need(left['normalized'] == right['normalized'],
         'Index changed beyond ctime, mtime, device or inode')
    need(left['extensions'] == right['extensions'] and left['extensionBytes'] == right['extensionBytes'],
         'Index extension bytes changed')
    counts = {name: 0 for name in ALLOWED_FIELDS}
    changed = 0
    for before, after in zip(left['entries'], right['entries']):
        need(before[:4] == after[:4], 'Index path, stage or entry offsets changed')
        differences = [a != b for a, b in zip(before[4], after[4])]
        changed += int(any(differences))
        for name, difference in zip(ALLOWED_FIELDS, differences):
            counts[name] += int(difference)
    return {'schema': 'sol-native-index-strict-stat-comparison-r13',
            'originalSHA256': sha(original), 'observedSHA256': sha(observed), 'bytes': len(original),
            'indexVersion': 2, 'entryCount': left['count'], 'sha1ChecksumsValid': True,
            'normalization': 'first24BytesPerEntryOnly-excludingSHA1Trailer',
            'normalizedContentSHA256': sha(left['normalized']),
            'allowedStatFields': list(ALLOWED_FIELDS), 'changedEntries': changed, 'changedFieldCounts': counts,
            'pathsObjectIDsModesFlagsStagesPaddingUidGidSizeUnchanged': True,
            'extensionsUnchanged': True, 'extensions': left['extensions'],
            'onlyAllowedStatCacheFieldsChanged': True}

def expected_comparison():
    return {'schema': 'sol-native-index-strict-stat-comparison-r13',
        'originalSHA256': ORIGINAL_SHA256, 'observedSHA256': OBSERVED_SHA256, 'bytes': INDEX_BYTES,
        'indexVersion': 2, 'entryCount': ENTRY_COUNT, 'sha1ChecksumsValid': True,
        'normalization': 'first24BytesPerEntryOnly-excludingSHA1Trailer',
        'normalizedContentSHA256': NORMALIZED_SHA256, 'allowedStatFields': list(ALLOWED_FIELDS),
        'changedEntries': ENTRY_COUNT, 'changedFieldCounts': {name: ENTRY_COUNT for name in ALLOWED_FIELDS},
        'pathsObjectIDsModesFlagsStagesPaddingUidGidSizeUnchanged': True,
        'extensionsUnchanged': True, 'extensions': EXPECTED_EXTENSIONS,
        'onlyAllowedStatCacheFieldsChanged': True}

def strict_comparison(original, observed):
    value = compare_bytes(original, observed)
    need(value['originalSHA256'] == ORIGINAL_SHA256 and value['observedSHA256'] == OBSERVED_SHA256
         and value['bytes'] == INDEX_BYTES and value['entryCount'] == ENTRY_COUNT
         and value['normalizedContentSHA256'] == NORMALIZED_SHA256
         and value['extensions'] == EXPECTED_EXTENSIONS and value['changedEntries'] == ENTRY_COUNT
         and value['changedFieldCounts'] == {name: ENTRY_COUNT for name in ALLOWED_FIELDS},
         'The exact retained native index epoch is required')
    return value

def metadata(path, item):
    return {'path': str(path), 'device': item.st_dev, 'inode': item.st_ino, 'bytes': item.st_size,
            'mode': stat.S_IMODE(item.st_mode), 'uid': item.st_uid, 'gid': item.st_gid,
            'nlink': item.st_nlink, 'mtimeNS': item.st_mtime_ns, 'ctimeNS': item.st_ctime_ns}

def regular(path, mode=None, limit=16 * 1024 * 1024):
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical index-epoch path required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and before.st_size <= limit and (mode is None or stat.S_IMODE(before.st_mode) == mode),
             'Index-epoch owner, mode or file shape differs')
        raw = stream.read()
        after = os.fstat(stream.fileno())
    info = metadata(path, before)
    need(info == metadata(path, after) == metadata(path, path.stat(follow_symlinks=False)),
         'Index-epoch file changed while reading')
    return raw, dict(info, sha256=sha(raw))

def directory(path):
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical index-epoch directory required')
    info = path.stat(follow_symlinks=False)
    need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700,
         'Private owned index-epoch directory required')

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
    need(checked == raw, 'Readonly epoch copy differs')
    return info

def identity(context, manifest_sha):
    need(sys.platform.startswith('linux') and isinstance(manifest_sha, str)
         and re.fullmatch('[a-f0-9]{64}', manifest_sha), 'Actual Linux and qualified observation manifest required')
    host = context['mapping']['executionHost']
    need(all(type(host.get(k)) is int and host[k] > 0 for k in ('runID', 'jobID', 'attempt')),
         'Actual Actions identity required')
    job, _ = regular(ROOT / 'operator/actions-job-id', 0o600, 100)
    need(job.decode().strip() == str(host['jobID'])
         and os.environ.get('GITHUB_RUN_ID') == str(host['runID'])
         and os.environ.get('GITHUB_RUN_ATTEMPT') == str(host['attempt']),
         'Actual Actions identity differs')
    need(isinstance(context.get('hashes'), dict) and set(context['hashes']) ==
         {'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256'}
         and all(isinstance(x, str) and re.fullmatch('[a-f0-9]{64}', x) for x in context['hashes'].values()),
         'Verified three-pin transport context required')
    return dict(host)

def admission(context):
    raw, info = regular(ROOT / ADMISSION_RELATIVE, 0o600, 262144)
    value = json.loads(raw)
    need(value.get('state') == 'admitted' and value.get('nativeInputCreated') is True
         and value.get('httpStatus') == 200 and value.get('requestSHA256') == REQUEST_SHA256
         and value.get('nativeSourceManifestSHA256') == NATIVE_MANIFEST
         and value.get('executionHost') == context['mapping']['executionHost']
         and value.get('transportPins') == context['hashes'],
         'The original sole NativeR2 admission is required')
    return info

def verified_helper(context):
    helper = context['helper']
    need(Path(helper.__file__) == ROOT / HELPER_RELATIVE, 'Original restoration helper path differs')
    raw, _ = regular(ROOT / HELPER_RELATIVE, limit=131072)
    need(sha(raw) == RESTORE_HELPER_SHA256, 'Original qualified restoration helper bytes differ')
    return helper, raw

def index_row(context):
    helper = context['helper']
    helper.validate_binding(context['binding'])
    legacy = helper.load_legacy()
    _, rows = helper.read_manifests(context['binding'], legacy)
    found = [row for row in rows if row['path'] == str(CASE / '.git/index')]
    need(len(found) == 1 and found[0]['sha256'] == ORIGINAL_SHA256 and found[0]['bytes'] == INDEX_BYTES,
         'The exact historical canonical index row is required')
    return found[0]

def verify_case(context):
    helper, _ = verified_helper(context)
    binding = context['binding']
    helper.validate_binding(binding)
    need(binding['currentCase']['indexSHA256'] == ORIGINAL_SHA256, 'Historical case binding changed')
    _, before = regular(CASE / '.git/index', index_row(context)['mode'])
    need(before['sha256'] == OBSERVED_SHA256 and before['bytes'] == INDEX_BYTES, 'Current index is not the proved epoch')
    branch = helper.git(CASE, 'rev-parse', '--abbrev-ref', 'HEAD').decode().strip()
    current = {'head': helper.git(CASE, 'rev-parse', 'HEAD').decode().strip(),
               'tree': helper.git(CASE, 'rev-parse', 'HEAD^{tree}').decode().strip(),
               'branch': 'DETACHED' if branch == 'HEAD' else branch, 'indexSHA256': before['sha256'],
               'refsSHA256': sha(helper.git(CASE, 'show-ref', '--head')),
               'statusSHA256': sha(helper.git(CASE, 'status', '--porcelain=v1', '--untracked-files=all')),
               'overlays': []}
    expected = dict(binding['currentCase'], indexSHA256=OBSERVED_SHA256)
    need(current == expected
         and helper.git(CASE, '-c', 'diff.autoRefreshIndex=false', 'diff', 'HEAD', '--') == b''
         and helper.git(CASE, '-c', 'diff.autoRefreshIndex=false', 'diff', '--cached', '--') == b'',
         'Captured clean case differs beyond the proved index stat epoch')
    symbolic = []
    for line in helper.git(CASE, 'for-each-ref', '--format=%(refname)\t%(symref)').decode().splitlines():
        name, _, target = line.partition('\t')
        if target:
            symbolic.append({'name': name, 'target': target})
    need(symbolic == binding['gitSymbolicRefs'], 'Preserved symbolic refs changed')
    need(regular(CASE / '.git/index', index_row(context)['mode'])[1] == before,
         'Read-only case inspection changed the current index')
    return current

def receipt_readback(context, manifest_sha):
    """Verify retained control evidence; does not assert a post-Task index is still the old epoch."""
    host = identity(context, manifest_sha)
    target = ROOT / EPOCH_RELATIVE
    directory(target)
    need({path.name for path in target.iterdir()} == {'original-index.raw', 'readback.json'},
         'Index-epoch roster differs or staging is incomplete')
    raw, _ = regular(target / 'readback.json', 0o400, 131072)
    receipt = json.loads(raw)
    original, copied = regular(target / 'original-index.raw', 0o400)
    need(encoded(receipt) == raw and receipt.get('schema') == 'sol-native-index-stat-epoch-r13'
         and receipt.get('executionHost') == host and receipt.get('transportPins') == context['hashes']
         and receipt.get('observationSourceManifestSHA256') == manifest_sha
         and receipt.get('nativeAdmissionSourceManifestSHA256') == NATIVE_MANIFEST
         and receipt.get('restoreHelperSHA256') == RESTORE_HELPER_SHA256
         and receipt.get('evidence') == EVIDENCE and receipt.get('epochDirectory') == str(target)
         and receipt.get('canonicalIndexPath') == str(CASE / '.git/index')
         and receipt.get('originalIndexCopy') == copied and sha(original) == ORIGINAL_SHA256
         and receipt.get('sourceCase') == context['binding']['currentCase']
         and receipt.get('observedCaseAtStage') == dict(context['binding']['currentCase'], indexSHA256=OBSERVED_SHA256)
         and receipt.get('originalAdmission') == admission(context)
         and receipt.get('canonicalIndexWritten') is False and receipt.get('nativeInputSubmitted') is False
         and receipt.get('writerIdentified') is False,
         'Index-epoch retained attribution differs')
    need(receipt.get('strictComparison') == expected_comparison(), 'Retained strict index comparison differs')
    observed = receipt.get('observedIndexAtStage')
    descriptor_keys = {'path', 'device', 'inode', 'bytes', 'mode', 'uid', 'gid', 'nlink', 'mtimeNS', 'ctimeNS', 'sha256'}
    need(isinstance(observed, dict) and set(observed) == descriptor_keys
         and all(type(observed[k]) is int and observed[k] >= 0 for k in descriptor_keys - {'path', 'sha256'})
         and observed['path'] == str(CASE / '.git/index') and observed['sha256'] == OBSERVED_SHA256
         and observed['bytes'] == INDEX_BYTES and observed['mode'] == index_row(context)['mode']
         and observed['uid'] == os.getuid() and observed['nlink'] == 1 and observed['inode'] > 0
         and (observed['device'], observed['inode']) != (copied['device'], copied['inode']),
         'Retained staged canonical index descriptor differs')
    return {'receipt': receipt, 'readbackSHA256': sha(raw), 'readbackBytes': len(raw),
            'readbackPath': str(target / 'readback.json')}

def verify_epoch(context, manifest_sha):
    value = receipt_readback(context, manifest_sha)
    original, copied = regular(ROOT / EPOCH_RELATIVE / 'original-index.raw', 0o400)
    observed, current = regular(CASE / '.git/index', index_row(context)['mode'])
    compared = strict_comparison(original, observed)
    case = verify_case(context)
    need(value['receipt']['strictComparison'] == compared
         and value['receipt']['originalIndexCopy'] == copied
         and regular(CASE / '.git/index', index_row(context)['mode'])[1] == current,
         'Index epoch changed while being verified')
    return dict(value, verification={'scope': 'current-captured-clean-case',
                'currentCase': case, 'currentIndex': current,
                'strictComparisonSHA256': sha(encoded(compared)), 'canonicalIndexWritten': False})

def stage(context, manifest_sha, original):
    host = identity(context, manifest_sha)
    verified_helper(context)
    original_admission = admission(context)
    target = ROOT / EPOCH_RELATIVE
    need(not os.path.lexists(target), 'Exclusive fresh index-epoch namespace required')
    observed, before = regular(CASE / '.git/index', index_row(context)['mode'])
    compared = strict_comparison(original, observed)
    case = verify_case(context)
    need(target.parent.resolve(strict=True) == target.parent, 'Physical operator parent required')
    os.mkdir(target, 0o700)
    directory(target)
    copied = save(target / 'original-index.raw', original)
    need(regular(CASE / '.git/index', index_row(context)['mode'])[1] == before,
         'Canonical index changed during control-copy staging')
    receipt = {'schema': 'sol-native-index-stat-epoch-r13',
        'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'executionHost': host, 'transportPins': dict(context['hashes']),
        'observationSourceManifestSHA256': manifest_sha, 'nativeAdmissionSourceManifestSHA256': NATIVE_MANIFEST,
        'restoreHelperSHA256': RESTORE_HELPER_SHA256, 'evidence': dict(EVIDENCE),
        'epochDirectory': str(target), 'canonicalIndexPath': str(CASE / '.git/index'),
        'sourceCase': dict(context['binding']['currentCase']), 'observedCaseAtStage': case,
        'originalIndexCopy': copied, 'observedIndexAtStage': before,
        'strictComparison': compared, 'originalAdmission': original_admission,
        'canonicalIndexWritten': False, 'nativeInputSubmitted': False, 'writerIdentified': False}
    save(target / 'readback.json', encoded(receipt))
    durable_directory(target); durable_directory(target.parent)
    return verify_epoch(context, manifest_sha)

def definition(source, name):
    nodes = [node for node in ast.parse(source).body if isinstance(node, ast.FunctionDef) and node.name == name]
    need(len(nodes) == 1 and not nodes[0].decorator_list, 'One plain pinned helper function required')
    node = nodes[0]
    return '\n'.join(source.splitlines()[node.lineno - 1:node.end_lineno]) + '\n'

def adapt_context(context, manifest_sha):
    """Explicit new observation helper, with original module/binding/functions untouched."""
    epoch = verify_epoch(context, manifest_sha)
    helper, raw = verified_helper(context)
    namespace = dict(vars(helper))
    namespace['verify_case'] = lambda binding: checked_case(binding)
    def checked_case(binding):
        need(binding == context['binding'], 'Observation helper received another binding')
        verify_epoch(context, manifest_sha)
        return verify_case(context)
    exec(compile(definition(raw.decode(), 'state'), '<qualified-index-epoch-state>', 'exec'), namespace)
    original_state = namespace['state']
    proxy = types.SimpleNamespace(**vars(helper))
    def state(binding, require_database=False):
        result = original_state(binding, require_database)
        result['r13IndexEpoch'] = verify_epoch(context, manifest_sha)
        result['historicalCaseBindingUnchanged'] = True
        return result
    def verify_cohort_files(binding):
        need(binding == context['binding'], 'Observation cohort received another binding')
        helper.validate_binding(binding)
        helper.validate_facts(helper.regular(helper.TRANSPORT / 'native-boundary-facts.json')[0], binding)
        _, rows = helper.read_manifests(binding, helper.load_legacy())
        transitions = 0
        for row in rows:
            actual = helper.hash_file(row['path'])
            if row['path'] == str(CASE / '.git/index'):
                need(row == index_row(context) and actual['sha256'] == OBSERVED_SHA256
                     and actual['bytes'] == row['bytes'] and actual['mode'] == row['mode'],
                     'Canonical index epoch descriptor differs')
                transitions += 1
            else:
                need(all(actual[k] == row[k] for k in ('bytes', 'sha256', 'mode')),
                     'Preserved filesystem member changed')
        need(transitions == 1, 'Exactly one canonical index transition must be accounted for')
        current_epoch = verify_epoch(context, manifest_sha)
        return {'schema': 'sol-r13-filesystem-preservation-index-epoch-readback',
            'sourceHost': helper.SOURCE_HOST, 'legacyManifestSHA256': helper.LEGACY_MANIFEST_SHA,
            'materializationManifestSHA256': binding['materializedSupplement']['manifestSHA256'],
            'members': len(rows), 'checkedUnchangedMembers': len(rows) - 1, 'epochVerifiedIndexMembers': 1,
            'historicalRosterSHA256': sha(helper.encoded(rows)), 'r13IndexEpoch': current_epoch,
            'canonicalIndexBytesUnchanged': False, 'databaseRead': False, 'nativeTerminalClaimed': False}
    proxy.state = state
    proxy.verify_cohort_files = verify_cohort_files
    adapted = dict(context, helper=proxy)
    return adapted, epoch
