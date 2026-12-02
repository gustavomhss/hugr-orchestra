"""Pure admission/rendering for a sealed readable-evidence package.

Import and checked_readable perform no I/O. The returned preflight source only
reads files, Git metadata and GET endpoints when the operator later runs it.
The separate stage CLI is the sole publisher; this module never publishes.
"""
import hashlib
import json
from pathlib import PurePosixPath
import re


SPEC = {
    'root': '/home/runner/work/_temp/sol-native-recovery',
    'caseDirectory': '/home/runner/work/hugr-orchestra/hugr-orchestra',
    'directory': '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output',
    'runtimeRevision': 'c88a2cab724a337e0327987816639622d3ad3b04',
    'runtimeTree': '02a6ed77341a59838c6014127f698944cca65c16',
    'caseHead': '3c199f8ba92a808da542b387ef869dacf73cf9a2',
    'caseTree': 'e31ac27d009ee9112a62ebce499f7f0b12225614',
    'sessionID': 'ses_ddcdd167effe1eV28PIu3oGtEJ',
    'projectID': '6d2de99a197af9c167f4291bc31321b4dd341c0c',
    'manifestFile': 'readable-evidence-manifest-v5b.json',
    'manifestSHA256': '7b903b3bd9d6ea4360702b39a12e5b7cda1f889d1159d48d198778ae5f451aad',
    'manifestBytes': 115639,
    'manifestCanonicalSHA256': '8f25ed267d71b5bbed24ea1521ea684534aa28706a1a508244f3c35441a82622',
    'c6SHA256': '7941ae30b6e539bfa254d2d49b4e7eb97ac5f7dce05b35add8f7bf902a77efb2',
    'c6StageSHA256': '3e3ef6c96e183a7e2816abd99949846e9fafe777e6996e9a91492966913bbde1',
    'baseline': 6120,
}
IDENTITY = ('hostRun', 'hostJob', 'hostAttempt', 'runtimeRevision', 'caseHead', 'caseTree',
            'sessionID', 'projectID', 'planRevisionID', 'revisionHash', 'contextRecordID', 'contextHash')
AUTHORITY = {
    'sol-operational-runtime-authority-v5.json': (13157, 'b263954b2ce87cdc6740a7e2ba5dcb17b9ad5e3f8278c9c36a5c80d853a3735a'),
    'runtime-lineage-evidence.json': (18709, '8cdd3349c6dd47b3017f6f982932d213f3c51103e85070a2d071013a713c87d2'),
    'runtime-gate-runs.json': (5366, '1d67c6c6d604f854ce8dbd85bd5d150a81d90da1c666ff945495e54ec68e4992'),
}
C6_PINS = {
    'verify-sol-materialization-case.sh': 'b77d34c80b4bbb77d56860ee8e7be9e0c253a86847908f00593c7b1abef44cca',
    'verify-sol-materialization.ts': 'b0e728628af58761ca6b4ac00f650384e1a1695bc8ebefe8265c94f271f27557',
    'verify-sol-workflow-catalog.ts': 'f00f47a5ee17eedebe074769c2d72841342f9cdf817efedb3fcbe47ba46d63bb',
    'verify-sol-materialization-artifact.py': 'd8faae79aa2dc650de66dd09b2cc21cd27b70136f075e7c7c8c5410a70096883',
}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False,
                      separators=(',', ':')).encode('utf-8')


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode('utf-8')


def parsed(raw):
    def pairs(items):
        value = {}
        for key, item in items:
            need(key not in value, 'Duplicate JSON key')
            value[key] = item
        return value
    def invalid(_):
        raise ValueError('Nonfinite JSON value')
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=invalid)


def checked_manifest(manifest):
    need(re.fullmatch('[a-f0-9]{64}', SPEC['manifestSHA256']) is not None,
         'Readable evidence package is not sealed; staging is unavailable')
    need(isinstance(manifest, dict) and sha(canonical(manifest)) == SPEC['manifestCanonicalSHA256'],
         'Prepared readable manifest content differs from its sealed source')
    need(manifest.get('schema') == 'sol-readable-evidence-v1' and manifest.get('installed') is False,
         'Expected the original prepared documentary manifest, unchanged')
    for key in ('runtimeRevision', 'caseHead', 'caseTree', 'sessionID', 'projectID', 'directory'):
        need(manifest.get(key) == SPEC[key], 'Sealed package identity differs: ' + key)
    need(manifest['sourceC6']['readbackSHA256'] == SPEC['c6SHA256'] and
         manifest['sourceC6']['stageReadbackSHA256'] == SPEC['c6StageSHA256'], 'Original C6 binding differs')
    files = manifest['files']
    need(isinstance(files, list) and len({item['file'] for item in files}) == len(files), 'Duplicate documentary file')
    for item in files:
        name = item['file']
        need(re.fullmatch('[A-Za-z0-9][A-Za-z0-9_.-]{0,240}', name) is not None and
             item['plannedPath'] == SPEC['directory'] + '/' + name and
             item['mode'] == '0400' and item['regular'] is True, 'Unsafe prepared file locator')
    need(len(manifest['sourceC6']['files']) == 7 and manifest['productionDeltaSourceFiles'] == 9,
         'Original qualification roster differs')
    return manifest


def _observed(item, expected, owner):
    path = PurePosixPath(item.get('path', ''))
    need(path.is_absolute() and str(path) == item.get('path') and
         path.parent == PurePosixPath(SPEC['directory']) and path.name == item.get('file') and
         '..' not in path.parts, 'Observed evidence path is not canonical and flat')
    for key in ('file', 'bytes', 'sha256'):
        need(item.get(key) == expected[key], 'Observed evidence differs: ' + key)
    need(item.get('path') == expected.get('path', expected.get('plannedPath')) and
         item.get('mode') == '0400' and item.get('regular') is True and
         item.get('nlink') == 1 and type(item.get('ownerUID')) is int and item['ownerUID'] == owner,
         'Evidence was not observed as an owner regular single-link 0400 file')


def _checked_stage(stage, bindings):
    need(isinstance(stage, dict) and stage.get('schema') == 'sol-readable-evidence-stage-v1' and
         stage.get('kind') == 'operator-documentary-stage' and stage.get('installed') is True,
         'A real readable-evidence stage readback is required')
    manifest = checked_manifest(stage.get('manifest'))
    for key in IDENTITY:
        value = bindings.get(key, SPEC.get(key))
        need(stage.get(key) == manifest[key] == value, 'Readable stage identity differs: ' + key)
    need(stage.get('sourceManifestSHA256') == SPEC['manifestSHA256'], 'Readable manifest source hash differs')
    need(stage.get('nativeEventsCreated') is False and stage.get('permissionChanges') is False and
         stage.get('testsExecuted') is False and stage.get('originalsModified') is False,
         'Readable stage must only publish documentary copies')
    owner = stage.get('ownerUID')
    need(type(owner) is int and owner >= 0, 'Stage owner identity is absent')
    expected_manifest = {'file': SPEC['manifestFile'], 'path': SPEC['directory'] + '/' + SPEC['manifestFile'],
                         'bytes': SPEC['manifestBytes'], 'sha256': SPEC['manifestSHA256']}
    _observed(stage['manifestFile'], expected_manifest, owner)
    files = stage.get('files')
    need(isinstance(files, list) and len(files) == len(manifest['files']), 'Staged readable file roster differs')
    by_name = {item['file']: item for item in files}
    need(len(by_name) == len(files) and set(by_name) == {item['file'] for item in manifest['files']},
         'Staged readable names differ')
    for item in manifest['files']:
        _observed(by_name[item['file']], item, owner)
    originals = stage.get('sourceC6Files', [])
    need(len(originals) == 7 and len({item['file'] for item in originals}) == 7, 'Original seven C6 files absent')
    originals = {item['file']: item for item in originals}
    for item in manifest['sourceC6']['files']:
        _observed(originals[item['file']], item, owner)
    authority = stage.get('sourceAuthorityFiles', [])
    need(len(authority) == 3 and {item['file'] for item in authority} == set(AUTHORITY),
         'Original three authority files absent')
    for item in authority:
        size, digest = AUTHORITY[item['file']]
        _observed(item, {'file': item['file'], 'path': SPEC['directory'] + '/' + item['file'],
                         'bytes': size, 'sha256': digest}, owner)
    check = stage.get('sourceValidation', {})
    need(check.get('jsonSemanticEquality') is True and check.get('transcriptRoundtrip') is True and
         check.get('runtimeGitBlobMatches') == manifest['runtimeSourceFiles'] and
         check.get('productionLineageMatches') == 9 and check.get('originalC6PinsMatched') is True,
         'Actual source/derivative observations are incomplete')
    access = stage.get('profileAccess', {})
    need(access.get('directory') == SPEC['directory'] and access.get('allFilesReadAllowed') is True and
         access.get('allFilesExternalDirectoryAllowed') is True, 'Native readable-profile observation is absent')
    need(type(stage.get('parentHeadBeforeStage')) is int and stage['parentHeadBeforeStage'] > SPEC['baseline'] and
         stage.get('parentHeadAfterStage') == stage['parentHeadBeforeStage'] and
         stage.get('activeSessions') == {} and stage.get('pendingInputs') == 0,
         'Stage did not observe an unchanged idle parent')
    return manifest


def checked_readable(stage_raw: bytes, bindings: dict):
    """Return (state evidence, card supplement); no I/O and no native action."""
    need(isinstance(stage_raw, bytes) and isinstance(bindings, dict), 'Readable stage input types differ')
    digest = sha(stage_raw)
    need(bindings.get('readableEvidenceStageReadbackSHA256') == digest, 'Readable stage raw hash differs')
    stage = parsed(stage_raw)
    manifest = _checked_stage(stage, bindings)
    for key, expected in (
        ('readableEvidenceManifestPath', SPEC['directory'] + '/' + SPEC['manifestFile']),
        ('readableEvidenceManifestSHA256', SPEC['manifestSHA256']),
        ('readableEvidenceSourceC6SHA256', SPEC['c6SHA256']),
    ):
        need(bindings.get(key) == expected, 'Readable delivery binding differs: ' + key)
    evidence = {'schema': 'sol-readable-evidence-observation-v1', 'stageReadbackSHA256': digest,
                'stage': stage, 'bindings': {key: stage[key] for key in IDENTITY}}
    lines = [
        '## Readable evidence for this continuation', '',
        'The exact original C6 output, original seven C6 evidence files and three committed runtime-authority documents remain unchanged. This supplement delivers readable derivatives and exact current-runtime source snapshots; it creates no new qualification, approval or finding disposition.', '',
        f"Readable source manifest: `{stage['manifestFile']['path']}`, SHA-256 `{SPEC['manifestSHA256']}`. Its `installed:false` describes package preparation; the separate actual stage observation has `installed:true` and SHA-256 `{digest}`.",
        f"The installed runtime remains `{SPEC['runtimeRevision']}`; the immutable case remains `{SPEC['caseHead']}`. Runtime behavior is supported by the c88 snapshots identified in this manifest; homonymous files in the case retain their historical identity.", '',
        '| Existing evidence | Exact JSON structure | Complete field transcript |',
        '| --- | --- | --- |',
    ]
    for source in manifest['sources']:
        if 'prettyFile' in source:
            lines.append(f"| `{source['sourceID']}` | `{SPEC['directory']}/{source['prettyFile']}` | `{SPEC['directory']}/{source['transcriptFile']}` |")
    lines.extend([
        '', 'Read each pretty JSON for structure. Long JSON string values remain exact and can still exceed a tool line limit; the paired field transcript includes every leaf through reversible chunks below that limit. `POINTER` uses RFC6901; concatenate JSON-decoded chunks at the stated offsets to recover the unchanged value.',
        f"The C6 derivatives refer to the existing raw SHA-256 `{SPEC['c6SHA256']}`. They retain all six required negative controls, the restored catalog pair, Session-bound lookup and native-binding comparison results. They do not rerun or replace C6.",
        f"The manifest supplies a finite list of {manifest['runtimeSourceFiles']} exact c88 source snapshots, including all nine production delta paths and the already enumerated qualification sources. Their Git blobs and the complete JSON/transcript roundtrips were checked against the actual source files during staging. This is source delivery, not a new test or a claim that a component proves the entire runtime.", '',
        'Direct current-runtime locators for the files already consulted in the interrupted review:', '',
    ])
    selected = {'modules/maestro/coordination/src/v2/tools/review.ts',
                'modules/maestro/coordination/src/v2/tools/approval.ts', 'modules/relay/src/gate/control.ts'}
    for source in manifest['sources']:
        if source.get('path') in selected:
            lines.append(f"- `{SPEC['directory']}/{source['snapshotFile']}`; Git blob `{source['gitBlob']}`; SHA-256 `{source['sha256']}`.")
    lines.extend(['', 'All previous controls and authority precedence remain in force. The current reviewer determines findings and verdict independently. Before validation, review and presentation, admission reopens every manifest-bound artifact under the existing allowed output directory and verifies its identity and readability.'])
    return evidence, '\n'.join(lines)


def remote_readable_preflight(evidence):
    """Return read-only Python, setting readable_evidence_observation; no print."""
    need(isinstance(evidence, dict) and evidence.get('schema') == 'sol-readable-evidence-observation-v1',
         'Missing prepared readable evidence')
    _checked_stage(evidence['stage'], evidence['bindings'])
    prefix = ('READABLE_SPEC = ' + repr(SPEC) + '\nREADABLE_AUTHORITY = ' + repr(AUTHORITY) +
              '\nREADABLE_C6_PINS = ' + repr(C6_PINS) + '\n')
    return prefix + REMOTE_READER + '\n_readable_bound = json.loads(' + repr(encoded(evidence).decode()) + \
        ')\nreadable_evidence_observation = readable_evidence_readback(_readable_bound)\n'


REMOTE_READER = r'''
import hashlib, json, os, pathlib, re, stat, subprocess, urllib.parse

def _re_need(ok, message):
    if not ok:
        raise ValueError('Readable evidence: ' + message)

def _re_sha(raw):
    return hashlib.sha256(raw).hexdigest()

def _re_canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False,
                      separators=(',', ':')).encode('utf-8')

def _re_parse(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            _re_need(key not in result, 'duplicate JSON key')
            result[key] = value
        return result
    def invalid(_):
        raise ValueError('Readable evidence: nonfinite JSON value')
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=invalid)

def _re_blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()

def _re_directory(path):
    path = pathlib.Path(path)
    _re_need(path.is_absolute() and '..' not in path.parts and str(path) == str(path.resolve(strict=True)),
             'noncanonical directory')
    fd = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in path.parts[1:]:
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = child
        _re_need(os.fstat(fd).st_uid == os.getuid(), 'directory owner differs')
        return fd
    except BaseException:
        os.close(fd)
        raise

def _re_read(path, expected=None, readonly=False):
    path = pathlib.Path(path)
    _re_need(path.is_absolute() and '..' not in path.parts and path.resolve(strict=True) == path,
             'noncanonical evidence/source path')
    parent = _re_directory(path.parent)
    try:
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        with os.fdopen(fd, 'rb') as source:
            before = os.fstat(source.fileno())
            _re_need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid(),
                     'file must be owner regular single-link')
            if readonly:
                _re_need(stat.S_IMODE(before.st_mode) == 0o400, 'staged mode differs from 0400')
            raw = source.read()
            after = os.fstat(source.fileno())
        current = os.stat(path.name, dir_fd=parent, follow_symlinks=False)
        fields = ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_mode', 'st_nlink', 'st_uid')
        _re_need(all(getattr(before, key) == getattr(after, key) == getattr(current, key) for key in fields),
                 'file changed while being read')
    finally:
        os.close(parent)
    if expected is not None:
        _re_need(len(raw) == expected['bytes'] and _re_sha(raw) == expected['sha256'], 'file bytes/hash differ')
    record = {'file': path.name, 'path': str(path), 'bytes': len(raw), 'sha256': _re_sha(raw),
              'regular': True, 'mode': format(stat.S_IMODE(before.st_mode), '04o'),
              'nlink': before.st_nlink, 'ownerUID': before.st_uid}
    return raw, record

def _re_glob(value, pattern):
    def units(text):
        raw = text.encode('utf-16-le', errors='surrogatepass')
        return ''.join(chr(raw[i] + 256 * raw[i+1]) for i in range(0, len(raw), 2))
    value, pattern = (units(text.replace('\\', '/')) for text in (value, pattern))
    def match(candidate):
        expression = ''.join('.*' if char == '*' else '.' if char == '?' else re.escape(char) for char in candidate)
        return re.fullmatch(expression, value, flags=re.DOTALL) is not None
    return match(pattern) or (pattern.endswith(' *') and match(pattern[:-2]))

def _re_effect(rules, action, resource):
    for rule in reversed(rules):
        if _re_glob(action, rule['action']) and _re_glob(resource, rule['resource']):
            return rule['effect']
    return 'ask'

def _re_permissions(paths):
    case = READABLE_SPEC['caseDirectory']
    response = get_api('/api/agent?' + urllib.parse.urlencode({'location[directory]': case}))
    _re_need(response['location']['directory'] == case, 'registered location differs')
    selected = [item for item in response['data'] if item.get('id') == 'lucy']
    _re_need(len(selected) == 1 and isinstance(selected[0].get('permissions'), list), 'Lucy permissions unavailable')
    rules = selected[0]['permissions']
    _re_need(all(isinstance(rule, dict) and all(isinstance(rule.get(k), str) for k in ('action', 'resource', 'effect'))
                 for rule in rules), 'malformed native permission rules')
    directories = {rule['resource'][:-2] for rule in rules if rule['action'] == 'external_directory' and
                   rule['effect'] == 'allow' and rule['resource'].endswith('/tool-output/*')}
    _re_need(directories == {READABLE_SPEC['directory']}, 'allowed output directory differs')
    for path in paths:
        _re_need(pathlib.Path(path).parent == pathlib.Path(READABLE_SPEC['directory']), 'nonflat staged locator')
        _re_need(_re_effect(rules, 'read', path) == 'allow' and
                 _re_effect(rules, 'external_directory', path) == 'allow', 'native read access not allowed')
    return {'directory': READABLE_SPEC['directory'], 'allFilesReadAllowed': True,
            'allFilesExternalDirectoryAllowed': True}

def _re_git(directory, revision):
    return subprocess.check_output(['git', '-C', directory, 'rev-parse', revision], text=True,
                                   env=dict(os.environ, GIT_OPTIONAL_LOCKS='0')).strip()

def _re_live_identity(manifest):
    root = READABLE_SPEC['root']
    for directory, spec, expected in ((root + '/runtime', 'HEAD', READABLE_SPEC['runtimeRevision']),
                                     (root + '/runtime', 'HEAD^{tree}', READABLE_SPEC['runtimeTree']),
                                     (READABLE_SPEC['caseDirectory'], 'HEAD', READABLE_SPEC['caseHead']),
                                     (READABLE_SPEC['caseDirectory'], 'HEAD^{tree}', READABLE_SPEC['caseTree'])):
        _re_need(_re_git(directory, spec) == expected, 'installed runtime/case identity differs')
    job, _ = _re_read(root + '/operator/actions-job-id')
    _re_need(job.decode().strip() == str(manifest['hostJob']), 'installed Actions job differs')
    for variable, key in (('GITHUB_RUN_ID', 'hostRun'), ('GITHUB_RUN_ATTEMPT', 'hostAttempt')):
        if variable in os.environ:
            _re_need(os.environ[variable] == str(manifest[key]), 'Actions environment differs: ' + variable)

def _re_walk(value, pointer=''):
    if isinstance(value, dict) and value:
        for key, item in value.items():
            yield from _re_walk(item, pointer + '/' + str(key).replace('~', '~0').replace('/', '~1'))
    elif isinstance(value, list) and value:
        for index, item in enumerate(value):
            yield from _re_walk(item, pointer + '/' + str(index))
    else:
        yield pointer, value

def _re_line_limit(raw):
    for line in raw.decode('utf-8').splitlines():
        _re_need(len(line) <= 2000 and len(line.encode('utf-8')) <= 2000, 'transcript line exceeds readable limit')

def _re_chunks(lines, index, count):
    pieces, offset = [], 0
    for ordinal in range(1, count + 1):
        _re_need(index < len(lines), 'transcript chunk missing')
        match = re.fullmatch(r'chunk ([0-9]+)/([0-9]+) \[([0-9]+):([0-9]+)\] (.*)', lines[index])
        _re_need(match is not None, 'transcript chunk format differs')
        n, total, start, end = map(int, match.groups()[:4])
        piece = _re_parse(match.group(5))
        _re_need(isinstance(piece, str) and (n, total, start) == (ordinal, count, offset) and
                 end == offset + len(piece), 'transcript offsets differ')
        pieces.append(piece)
        offset = end
        index += 1
    return ''.join(pieces), index

def _re_json_transcript(raw, original, source):
    _re_line_limit(raw)
    lines = raw.decode('utf-8').splitlines()
    _re_need(lines[1:4] == ['sourceID=' + source['sourceID'], 'sourceSHA256=' + source['sha256'],
                           'canonicalSemanticSHA256=' + source['canonicalSemanticSHA256']],
             'transcript provenance differs')
    leaves = dict(_re_walk(original)); seen = set(); index = 9
    while index < len(lines):
        if lines[index] == '':
            index += 1
            continue
        _re_need(lines[index].startswith('POINTER '), 'transcript pointer missing')
        pointer = _re_parse(lines[index][8:])
        _re_need(isinstance(pointer, str) and pointer in leaves and pointer not in seen, 'transcript leaf differs')
        item = leaves[pointer]
        kind = ('string' if isinstance(item, str) else 'null' if item is None else 'boolean' if type(item) is bool
                else 'number' if type(item) in (int, float) else 'object' if isinstance(item, dict) else 'array')
        text = item if isinstance(item, str) else _re_canonical(item).decode('utf-8')
        _re_need(lines[index+1:index+4] == ['type=' + kind, 'valueUTF8SHA256=' + _re_sha(text.encode('utf-8')),
                                          'valueJSONSHA256=' + _re_sha(_re_canonical(item))],
                 'transcript leaf hash/type differs')
        numbers = re.fullmatch(r'characters=([0-9]+) chunks=([0-9]+)', lines[index+4])
        _re_need(numbers is not None and int(numbers.group(1)) == len(text) and int(numbers.group(2)) > 0,
                 'transcript leaf length differs')
        rebuilt, index = _re_chunks(lines, index + 5, int(numbers.group(2)))
        _re_need(rebuilt == text, 'transcript chunk roundtrip differs')
        seen.add(pointer)
    _re_need(seen == set(leaves) and len(seen) == source['leafCount'], 'transcript omits original leaves')

def _re_source_transcript(raw, original, source):
    _re_line_limit(raw)
    lines = raw.decode('utf-8').splitlines()
    _re_need(lines[1:3] == ['sourceID=' + source['sourceID'], 'sourceSHA256=' + source['sha256']],
             'source transcript provenance differs')
    index = 5; rebuilt = []
    for number, original_line in enumerate(original.decode('utf-8').splitlines(keepends=True), 1):
        _re_need(index < len(lines), 'source transcript line missing')
        _re_need(lines[index] == f'LINE {number} characters={len(original_line)} sha256={_re_sha(original_line.encode("utf-8"))}',
                 'source transcript line header differs')
        match = re.match(r'chunk 1/([0-9]+) ', lines[index+1])
        _re_need(match is not None, 'source transcript chunk missing')
        text, index = _re_chunks(lines, index + 1, int(match.group(1)))
        _re_need(text == original_line, 'source line roundtrip differs')
        rebuilt.append(text)
    _re_need(index == len(lines) and ''.join(rebuilt).encode('utf-8') == original, 'source transcript bytes differ')

def _re_validate_contents(manifest, contents):
    directory = READABLE_SPEC['directory']
    original_records, original_bytes = [], {}
    for item in manifest['sourceC6']['files']:
        _re_need(item['path'] == directory + '/' + item['file'], 'original C6 path differs')
        raw, record = _re_read(item['path'], item, True)
        original_records.append(record); original_bytes[item['path']] = raw
    _re_need(len(original_records) == 7, 'original C6 seven-file set differs')
    c6_raw = original_bytes[manifest['sourceC6']['readbackPath']]
    _re_need(_re_sha(c6_raw) == READABLE_SPEC['c6SHA256'], 'actual C6 raw changed')
    c6 = _re_parse(c6_raw)
    _re_need(c6['result'] == 'PASS' and c6['nativePlanCompared'] == manifest['planRevisionID'] and
             c6['nativeSessionCompared'] == manifest['sessionID'] and
             c6['manifestControl']['runtimeHead'] == manifest['runtimeRevision'] and
             c6['manifestControl']['current'] == {'head': manifest['caseHead'], 'tree': manifest['caseTree']} and
             tuple(str(c6['manifestControl']['actions'][key]) for key in ('run', 'job', 'attempt')) ==
             tuple(str(manifest[key]) for key in ('hostRun', 'hostJob', 'hostAttempt')), 'C6 current bindings differ')
    for filename, digest in READABLE_C6_PINS.items():
        raw, _ = _re_read(READABLE_SPEC['root'] + '/runtime/modules/maestro/coordination/test/fixture/' + filename)
        _re_need(_re_sha(raw) == digest, 'qualified C6 installed source changed')
        matches = [item for item in original_records if item['file'].endswith('.' + filename)]
        _re_need(len(matches) == 1 and matches[0]['sha256'] == digest, 'original staged C6 source changed')
    authority_records, authority_raw = [], {}
    for filename, (size, digest) in READABLE_AUTHORITY.items():
        raw, record = _re_read(directory + '/' + filename, {'bytes': size, 'sha256': digest}, True)
        authority_records.append(record); authority_raw[filename] = raw
    lineage = _re_parse(authority_raw['runtime-lineage-evidence.json'])
    production = {item['path']: item for item in lineage['currentProductionTestedBlobMatches']}
    _re_need(len(production) == 9, 'qualified nine-production-path lineage differs')
    union = manifest['qualificationSourceUnion']
    historical = set(union['historicalPaths'])
    _re_need(len(historical) == 37 and set(union['productionDeltaPaths']) == set(production) and
             set(union['uniquePaths']) == historical | set(production) and union['uniquePathCount'] == 45,
             'closed qualification source union differs')
    runtime_count = 0; production_count = 0; historical_count = 0; unchanged_count = 0
    for source in manifest['sources']:
        if source['kind'] == 'actual-existing-c6-readback':
            raw = c6_raw
        else:
            directory_source = (READABLE_SPEC['root'] + '/runtime' if source['kind'] == 'runtime-source'
                                else READABLE_SPEC['caseDirectory'])
            commit = READABLE_SPEC['runtimeRevision'] if source['kind'] == 'runtime-source' else READABLE_SPEC['caseHead']
            relative = pathlib.PurePosixPath(source['path'])
            _re_need(not relative.is_absolute() and '..' not in relative.parts and str(relative) == source['path'] and
                     source['directory'] == directory_source and source['commit'] == commit, 'source authority differs')
            raw, _ = _re_read(directory_source + '/' + source['path'], source)
            _re_need(_re_blob(raw) == source['gitBlob'] == _re_git(directory_source, commit + ':' + source['path']),
                     'current source does not match the pinned Git blob')
            if source['kind'] == 'runtime-source':
                _re_need(source['baseCommit'] == union['baselineCommit'] and
                         source['baseGitBlob'] == _re_git(directory_source, source['baseCommit'] + ':' + source['path']),
                         'qualified baseline Git blob differs')
        _re_need(len(raw) == source['bytes'] and _re_sha(raw) == source['sha256'], 'original source bytes differ')
        if 'prettyFile' in source:
            original = _re_parse(raw); pretty = _re_parse(contents[source['prettyFile']])
            _re_need(_re_canonical(original) == _re_canonical(pretty) and
                     _re_sha(_re_canonical(original)) == source['canonicalSemanticSHA256'], 'JSON semantic equality failed')
            _re_json_transcript(contents[source['transcriptFile']], original, source)
        else:
            _re_need(contents[source['snapshotFile']] == raw, 'source snapshot is not byte-identical')
            if source.get('transcriptFile'):
                _re_source_transcript(contents[source['transcriptFile']], raw, source)
            else:
                _re_line_limit(raw)
            runtime_count += 1
            if source['path'] in historical:
                historical_count += 1
                unchanged = source['gitBlob'] == source['baseGitBlob']
                _re_need(source['historicalQualificationPath'] is True and
                         source['unchangedFromQualifiedBaseline'] is unchanged,
                         'historical qualification attribution differs')
                unchanged_count += int(unchanged)
            if source['path'] in production:
                expected = production[source['path']]
                _re_need((source['bytes'], source['sha256'], source['gitBlob']) ==
                         (expected['bytes'], expected['sha256'], expected['currentGitBlob']), 'qualified production blob differs')
                production_count += 1
    _re_need(runtime_count == manifest['runtimeSourceFiles'] == 45 and production_count == 9 and
             historical_count == 37 and unchanged_count == 36,
             'finite runtime source roster differs')
    return {'sourceC6Files': original_records, 'sourceAuthorityFiles': authority_records,
            'sourceValidation': {'jsonSemanticEquality': True, 'transcriptRoundtrip': True,
                                 'runtimeGitBlobMatches': runtime_count, 'productionLineageMatches': production_count,
                                 'historicalQualificationSources': historical_count,
                                 'historicalUnchangedSources': unchanged_count,
                                 'originalC6PinsMatched': True}}

def readable_evidence_readback(evidence):
    stage = evidence['stage']; manifest = stage['manifest']
    _re_need(evidence['schema'] == 'sol-readable-evidence-observation-v1' and stage['installed'] is True,
             'actual stage observation absent')
    _re_need(_re_sha(_re_canonical(manifest)) == READABLE_SPEC['manifestCanonicalSHA256'], 'manifest content differs')
    _re_live_identity(manifest)
    directory = READABLE_SPEC['directory']
    manifest_path = directory + '/' + READABLE_SPEC['manifestFile']
    manifest_raw, manifest_record = _re_read(manifest_path,
        {'bytes': READABLE_SPEC['manifestBytes'], 'sha256': READABLE_SPEC['manifestSHA256']}, True)
    _re_need(_re_parse(manifest_raw) == manifest, 'actual source manifest differs')
    contents, observed = {}, []
    for item in manifest['files']:
        _re_need(item['plannedPath'] == directory + '/' + item['file'], 'prepared file locator differs')
        raw, record = _re_read(item['plannedPath'], item, True)
        contents[item['file']] = raw; observed.append(record)
    sources = _re_validate_contents(manifest, contents)
    all_records = observed + [manifest_record] + sources['sourceC6Files'] + sources['sourceAuthorityFiles']
    access = _re_permissions([item['path'] for item in all_records])
    _re_need(all(item['ownerUID'] == stage['ownerUID'] for item in all_records), 'stage file owner differs')
    return {'manifestPath': manifest_path, 'manifestSHA256': READABLE_SPEC['manifestSHA256'],
            'stageReadbackSHA256': evidence['stageReadbackSHA256'], 'readableFilesVerified': len(observed) + 1,
            'originalC6FilesVerified': 7, 'authorityFilesVerified': 3,
            'sourceValidation': sources['sourceValidation'], 'profileAccess': access}
'''
