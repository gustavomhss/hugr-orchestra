"""Complete readable derivatives of one already successful C6; no C6 execution."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shlex
import stat
import subprocess
import sys
import urllib.parse
import urllib.request

DIRECTORY = '/home/runner/work/_temp/sol-native-recovery/data/orchestra/tool-output'
ROOT = '/home/runner/work/_temp/sol-native-recovery'
CASE = '/home/runner/work/hugr-orchestra/hugr-orchestra'
IDENTITY = ('hostRun', 'hostJob', 'hostAttempt', 'runtimeRevision', 'sessionID', 'projectID',
            'planRevisionID', 'contextRecordID', 'contextHash', 'catalogAfterSeq', 'catalogCallEventID')


def need(value, message):
    if not value:
        raise ValueError('Current C6 readable delivery: ' + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()


def derive(raw):
    value = json.loads(raw)
    pretty = encoded(value)
    lines = ['Complete C6 field transcript', 'SOURCE_SHA256 ' + sha(raw),
             'RFC6901 pointers; concatenate JSON-decoded CHUNK strings, then JSON-decode each VALUE.']
    def visit(node, pointer):
        lines.append('POINTER ' + json.dumps(pointer, ensure_ascii=False))
        if isinstance(node, dict):
            lines.append('TYPE object')
            for key, item in node.items():
                visit(item, pointer + '/' + key.replace('~', '~0').replace('/', '~1'))
        elif isinstance(node, list):
            lines.append('TYPE array')
            for index, item in enumerate(node):
                visit(item, pointer + '/' + str(index))
        else:
            text = json.dumps(node, ensure_ascii=False, allow_nan=False)
            lines.append('VALUE characters=' + str(len(text)))
            for start in range(0, len(text), 192):
                lines.append('CHUNK ' + str(start) + ' ' + json.dumps(text[start:start + 192], ensure_ascii=False))
    visit(value, '')
    need(all(len(line) < 2000 for line in lines), 'field transcript exceeds the observed read-tool line limit')
    return pretty, ('\n'.join(lines) + '\n').encode()


def checked_c6_readable(stage_raw, bindings, c6_raw):
    stage = json.loads(stage_raw)
    need(sha(stage_raw) == bindings.get('c6ReadableStageReadbackSHA256'), 'actual derivative stage hash differs')
    need(stage.get('schema') == 'sol-current-c6-readable-stage-v1' and stage.get('installed') is True,
         'actual derivative stage is absent')
    need(stage.get('nativeEventsCreated') is False and stage.get('testsExecuted') is False and
         stage.get('originalsModified') is False, 'delivery must preserve all native/original evidence')
    for key in IDENTITY:
        need(stage.get(key) == bindings.get(key), 'current C6 identity differs: ' + key)
    need(stage.get('sourceSHA256') == bindings.get('c6ReadbackSHA256') == sha(c6_raw) and
         stage.get('sourcePath') == bindings.get('c6ReviewerReadbackPath'), 'raw C6 binding differs')
    files = stage.get('files', [])
    need(len(files) == 2 and len({item['path'] for item in files}) == 2, 'derivative roster differs')
    for item, data, kind in zip(files, derive(c6_raw), ('json-structure', 'field-transcript')):
        path = Path(item['path'])
        need(str(path.parent) == DIRECTORY and path.name == item['file'] and '..' not in path.parts,
             'derivative path is not flat and canonical')
        need(item['kind'] == kind and item['sha256'] == sha(data) and item['bytes'] == len(data) and
             item['regular'] is True and item['nlink'] == 1 and item['mode'] == '0400', 'derivative bytes/mode differ')
    need(bindings.get('c6ReadableJSONPath') == files[0]['path'] and
         bindings.get('c6ReadableFieldsPath') == files[1]['path'], 'readable locators differ')
    return stage, '\n'.join([
        '## Complete current C6 readback', '',
        f"The fresh raw C6 is `{stage['sourcePath']}`, SHA-256 `{stage['sourceSHA256']}`.",
        f"Complete structure: `{files[0]['path']}`, SHA-256 `{files[0]['sha256']}`.",
        f"Complete field transcript: `{files[1]['path']}`, SHA-256 `{files[1]['sha256']}`.",
        'Every JSON field is retained. Long string values are reversible chunks below the observed read-tool limit. '
        'These two files are presentation derivatives, not new executions or replacement receipts.',
    ])


def _read(path, expected=None):
    target = Path(path)
    need(target.is_absolute() and target.resolve(strict=True) == target, 'noncanonical file')
    fd = os.open(target, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid() and
             stat.S_IMODE(before.st_mode) == 0o400, 'not an owner regular single-link 0400 file')
        raw = stream.read()
        after = os.fstat(stream.fileno())
    current = target.lstat()
    for key in ('st_dev', 'st_ino', 'st_mtime_ns', 'st_ctime_ns', 'st_size', 'st_mode', 'st_nlink', 'st_uid'):
        need(getattr(before, key) == getattr(after, key) == getattr(current, key), 'file changed while reading')
    if expected:
        need(sha(raw) == expected['sha256'] and len(raw) == expected['bytes'], 'actual bytes differ')
    return raw, {'file': target.name, 'path': str(target), 'sha256': sha(raw), 'bytes': len(raw),
                 'regular': True, 'mode': '0400', 'nlink': 1, 'ownerUID': before.st_uid}


def _access(paths):
    # The exact existing C6 module provides the same native permission matcher.
    need(callable(globals().get('_c6_access')), 'original C6 permission reader is absent')
    return _c6_access(paths)


def remote_stage(payload):
    b, original = payload['bindings'], payload['originalStage']
    directory = Path(DIRECTORY)
    need(directory.resolve(strict=True) == directory and directory.stat().st_uid == os.getuid(), 'output directory differs')
    need(subprocess.check_output(['git', '-C', ROOT + '/runtime', 'rev-parse', 'HEAD'], text=True).strip() == b['runtimeRevision'],
         'installed runtime differs')
    need(Path(ROOT + '/operator/actions-job-id').read_text().strip() == str(b['hostJob']), 'actual host job differs')
    source_path = original['manifest']['readbackPath']
    need(Path(source_path).parent == directory, 'raw C6 is outside the existing allowed directory')
    raw, source = _read(source_path)
    need(sha(raw) == b['c6ReadbackSHA256'] == original['manifest']['readbackSHA256'], 'actual staged raw C6 differs')
    for key in (key for key in IDENTITY if key != 'contextHash'):
        need(original['manifest'].get(key) == b.get(key), 'original current stage differs: ' + key)
    prefix = 'sol-c6-v11-' + '-'.join(str(b[k]) for k in ('hostRun', 'hostJob', 'hostAttempt')) + '-' + sha(raw)[:16]
    paths = [str(directory / (prefix + '.readable.json')), str(directory / (prefix + '.fields.txt'))]
    _access(paths + [source_path])
    records = []
    for path, data, kind in zip(paths, derive(raw), ('json-structure', 'field-transcript')):
        target = Path(path)
        if target.exists() or target.is_symlink():
            observed, _ = _read(target)
            need(observed == data, 'refusing to replace a different derivative')
        else:
            need(callable(globals().get('_c6_install')), 'original atomic C6 publisher is absent')
            _c6_install(target, data)
        _, record = _read(target, {'sha256': sha(data), 'bytes': len(data)})
        records.append(dict(record, kind=kind))
    return {'schema': 'sol-current-c6-readable-stage-v1', 'installed': True,
            **{key: b[key] for key in IDENTITY}, 'sourcePath': source_path, 'sourceSHA256': sha(raw),
            'sourceRecord': source, 'files': records, 'nativeEventsCreated': False,
            'testsExecuted': False, 'originalsModified': False}


def stage_c6_readable(args, bindings, original_stage):
    """Called only by the explicit stage CLI, after its original seven-file readback."""
    original_source = Path(__file__).with_name('c6_evidence_v5.py').read_text()
    this_source = Path(__file__).read_text()
    # Reuse the actual source's effective permissions check; do not grant access.
    permission_adapter = '''
def _c6_access(paths):
    directory, rules = _original['registered_permissions']()
    _original['need'](str(directory) == DIRECTORY, 'Current C6 output directory differs')
    for path in paths:
        _original['need'](_original['effect'](rules, 'read', path) == 'allow' and
                          _original['effect'](rules, 'external_directory', path) == 'allow',
                          'Current C6 derivatives are not already readable')
    return True
def _c6_install(path, raw):
    descriptor = _original['destination_fd'](Path(DIRECTORY))
    try:
        _original['install'](descriptor, Path(path).name, raw)
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
'''
    program = ("_original = {'__name__': 'c6_original'}\nexec(" + repr(original_source) + ", _original)\n" +
               this_source + '\n' + permission_adapter +
               "\nprint(json.dumps(remote_stage(json.load(sys.stdin)), ensure_ascii=False))\n")
    digest = sha(program.encode())
    bootstrap = ("import hashlib,json,sys\nx=json.load(sys.stdin)\np=x['program']\n" +
                 "assert hashlib.sha256(p.encode()).hexdigest()==" + repr(digest) + "\n" +
                 "import io\nsys.stdin=io.StringIO(json.dumps(x['payload']))\nexec(compile(p,'<current-c6-readable>','exec'))\n")
    reply = subprocess.run([str(args.ssh_helper), str(bindings['hostRun']), shlex.join(['python3', '-c', bootstrap])],
        input=encoded({'program': program, 'payload': {'bindings': bindings, 'originalStage': original_stage}}),
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=90)
    if reply.returncode:
        (args.out / 'c6-readable-transport-error.private.txt').write_bytes(reply.stderr)
        raise ValueError('Current C6 readable stage refused; inspect private error, without rerunning C6')
    stage = json.loads(reply.stdout)
    raw = encoded(stage)
    fragment = {'c6ReadableStageReadbackSHA256': sha(raw), 'c6ReadableJSONPath': stage['files'][0]['path'],
                'c6ReadableFieldsPath': stage['files'][1]['path']}
    checked_c6_readable(raw, dict(bindings, **fragment), Path(args.c6_readback).read_bytes())
    return raw, fragment


REMOTE_C6_READABLE = r'''
def current_c6_readable_readback(evidence, state):
    need(evidence.get('schema') == 'sol-current-c6-readable-stage-v1' and evidence.get('installed') is True,
         'Current C6 readable stage absent')
    need(evidence['sourcePath'] == state['c6ReviewerReadbackPath'] and evidence['sourceSHA256'] == state['c6ReadbackSHA256'],
         'Current C6 readable source differs')
    raw, _ = _re_read(evidence['sourcePath'], evidence['sourceRecord'], True)
    need(hashlib.sha256(raw).hexdigest() == state['c6ReadbackSHA256'], 'Current C6 raw changed')
    for item in evidence['files']:
        need(pathlib.Path(item['path']).parent == pathlib.Path(READABLE_SPEC['directory']), 'Current C6 derivative locator differs')
        _re_read(item['path'], item, True)
    _re_permissions([item['path'] for item in evidence['files']])
    return {'sourceSHA256': evidence['sourceSHA256'], 'filesVerified': len(evidence['files']),
            'jsonPath': evidence['files'][0]['path'], 'fieldsPath': evidence['files'][1]['path']}
'''
