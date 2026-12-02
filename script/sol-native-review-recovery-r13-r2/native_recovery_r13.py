#!/usr/bin/env python3
"""Prepare, inspect, admit once, or observe the same interrupted V11 review."""
import argparse
import ast
import base64
import importlib
import importlib.abc
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import stat
import subprocess
import sys

sys.dont_write_bytecode = True
import native_recovery_contract_r13 as c
import historical_readonly_view_r13 as hv
RATIFIED_SSH_SHA = '6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2'

NAMES = ('preparation-state.json', 'work-card.txt', 'execution-intent.txt', 'frozen-test.ts',
         'review-input.json', 'active-review.json')

def read(path, limit=8 * 1024 * 1024):
    c.need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical absolute input required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        c.need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
               and before.st_size <= limit, 'Owned bounded regular input required')
        raw = stream.read(); after = os.fstat(stream.fileno())
    c.need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
           (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'Input changed while reading')
    return raw

def save(path, raw):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as output:
        output.write(raw); output.flush(); os.fsync(output.fileno())
    return raw

def manifest_sources(path, expected):
    raw = read(path)
    c.need(c.sha(raw) == expected, 'Qualified source manifest differs')
    value = json.loads(raw)
    c.need(isinstance(value.get('files'), list) and value['files'], 'Source manifest roster required')
    sources = {}
    for item in value['files']:
        name = item.get('path', item.get('file'))
        rel = PurePosixPath(name) if isinstance(name, str) else None
        c.need(rel is not None and not rel.is_absolute() and '..' not in rel.parts and str(rel) == name
               and name not in sources, 'Source manifest contains a duplicate or unsafe path')
        data = read(path.parent / name)
        c.need(type(item.get('bytes')) is int and len(data) == item['bytes'] and c.sha(data) == item.get('sha256'),
               'Qualified source bytes differ: ' + name)
        sources[name] = data
    return {'manifestB64': base64.b64encode(raw).decode(), 'manifestSHA256': expected,
            'files': {name: base64.b64encode(data).decode() for name, data in sources.items()}}, sources

def literal(source, name):
    tree = ast.parse(source.decode())
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(x, ast.Name) and x.id == name for x in node.targets):
            value = ast.literal_eval(node.value)
            c.need(isinstance(value, str), 'Qualified source literal is not text')
            return value
    raise ValueError('Missing qualified literal: ' + name)

def qualified_modules(directory, sources):
    wanted = ('runtime_delta_v10', 'qualified_adapt_delta', 'v11_plan_support', 'historical_evidence_v9',
              'c6_readable_v11', 'native_v11_common')
    modules = {name[:-3]: raw for name, raw in sources.items()
               if re.fullmatch(r'[A-Za-z_][A-Za-z_0-9]*\.py', name)}
    c.need(all(name not in sys.modules for name in modules), 'Qualified module namespace already loaded')
    class VerifiedLoader(importlib.abc.Loader):
        def __init__(self, name):
            self.name = name
        def create_module(self, spec):
            return None
        def exec_module(self, module):
            raw = modules[self.name]
            module.__file__ = str(directory / (self.name + '.py'))
            module.__sol_verified_sha256__ = c.sha(raw)
            exec(compile(raw, module.__file__, 'exec'), module.__dict__)
    class VerifiedFinder(importlib.abc.MetaPathFinder):
        def find_spec(self, fullname, path=None, target=None):
            if fullname in modules:
                return importlib.util.spec_from_loader(fullname, VerifiedLoader(fullname))
            return None
    finder = VerifiedFinder()
    sys.meta_path.insert(0, finder)
    try:
        result = {name: importlib.import_module(name) for name in wanted}
        c.need(all(getattr(value, '__sol_verified_sha256__', None) == c.sha(modules[name])
                   for name, value in result.items()), 'Qualified module was not loaded from verified bytes')
        return result
    finally:
        sys.meta_path.remove(finder)

REMOTE_BOOTSTRAP = r"""
import base64, hashlib, io, json, sys, types
bundle = json.load(sys.stdin)
def pack(value):
    raw = base64.b64decode(value['manifestB64'], validate=True)
    if hashlib.sha256(raw).hexdigest() != value['manifestSHA256']:
        raise SystemExit('Remote manifest hash differs')
    manifest = json.loads(raw)
    result = {}
    for item in manifest['files']:
        name = item.get('path', item.get('file'))
        if name in result:
            raise SystemExit('Duplicate source entry')
        data = base64.b64decode(value['files'][name], validate=True)
        if len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
            raise SystemExit('Remote source bytes differ')
        result[name] = data
    if set(result) != set(value['files']):
        raise SystemExit('Remote source roster differs')
    return result
native_sources = pack(bundle['nativeSources'])
credential_sources = pack(bundle['credentialSources'])
def load_module(name, raw):
    if name in sys.modules:
        raise SystemExit('Remote source module already loaded')
    module = types.ModuleType(name)
    module.__file__ = '<verified-r13/' + name + '.py>'
    sys.modules[name] = module
    exec(compile(raw, module.__file__, 'exec'), module.__dict__)
    return module
load_module('qualified_credential_r12', credential_sources['qualified_credential_r12.py'])
load_module('transport_contract_r13', credential_sources['transport_contract_r13.py'])
cold = load_module('credential_cold_remote_r13', credential_sources['credential_cold_remote_r13.py'])
load_module('native_recovery_contract_r13', native_sources['native_recovery_contract_r13.py'])
native_remote = load_module('native_recovery_remote_r13', native_sources['native_recovery_remote_r13.py'])
native_view = load_module('historical_readonly_view_r13', native_sources['historical_readonly_view_r13.py'])
if hashlib.sha256(native_sources['native_recovery_contract_r13.py']).hexdigest() != native_view.CONTRACT_SHA256 or hashlib.sha256(native_sources['native_recovery_remote_r13.py']).hexdigest() != native_view.REMOTE_SHA256:
    raise SystemExit('Historical native contract or remote source changed')
payload = bundle['payload']
if payload['nativeManifestSHA256'] != bundle['nativeSources']['manifestSHA256'] or payload['credentialManifestSHA256'] != bundle['credentialSources']['manifestSHA256']:
    raise SystemExit('Payload source attribution differs')
context = cold.read_context(payload['transportPins'], credential_sources['source-proof-v9.json'])
adapter = payload['nativeRecoveryAdapter']
expected_adapter = {
    'schema': 'sol-native-review-recovery-adapter-r13-r2',
    'sourceManifestSHA256': payload['nativeManifestSHA256'],
    'historicalSourceManifestSHA256': native_view.ORIGINAL_SOURCE_MANIFEST,
    'contractSHA256': native_view.CONTRACT_SHA256, 'remoteSHA256': native_view.REMOTE_SHA256,
    'viewHelperSHA256': hashlib.sha256(native_sources['historical_readonly_view_r13.py']).hexdigest(),
    'compositionBeforeSHA256': hashlib.sha256(bundle['sourceComposition'].encode()).hexdigest(),
    'compositionAfterSHA256': hashlib.sha256(bundle['adaptedComposition'].encode()).hexdigest(),
    'sourceAnchorCount': 1,
}
if adapter != expected_adapter or native_view.adapt_composition(bundle['sourceComposition']) != bundle['adaptedComposition']:
    raise SystemExit('Native readonly-view adapter attribution differs')
historical_view = native_view.ensure_view(context, payload['nativeManifestSHA256'], create=payload['phase'] == 'inspect')
operation = bundle['operation']
if not operation.startswith(bundle['adaptedComposition']):
    raise SystemExit('Native composition prefix differs')
if hashlib.sha256(operation.encode()).hexdigest() != bundle['operationSHA256']:
    raise SystemExit('Remote operation hash differs')
sys.stdin = io.StringIO(json.dumps(payload))
exec(compile(operation, '<qualified-r13-native-composition>', 'exec'), globals())
"""

def build(args):
    native_packet, native_sources = manifest_sources(args.native_manifest, args.native_manifest_sha256)
    c.need(native_sources['native_recovery_contract_r13.py'] == read(Path(c.__file__).resolve()),
           'Running recovery contract differs from the qualified manifest')
    c.need(native_sources['native_recovery_r13.py'] == read(Path(__file__).resolve()),
           'Running client differs from the qualified manifest')
    c.need(native_sources['historical_readonly_view_r13.py'] == read(Path(hv.__file__).resolve()),
           'Running readonly-view adapter differs from the qualified manifest')
    c.need(c.sha(native_sources['native_recovery_contract_r13.py']) == hv.CONTRACT_SHA256
           and c.sha(native_sources['native_recovery_remote_r13.py']) == hv.REMOTE_SHA256,
           'Historical contract or remote source changed')
    credential_packet, credential_sources = manifest_sources(args.credential_manifest, args.credential_manifest_sha256)
    q_packet, q_sources = manifest_sources(args.qualified_v11 / 'manifest.json', c.QUALIFIED_MANIFEST_SHA)
    files = {name: read(args.native_inputs / name) for name in NAMES}
    state = c.check_source_state(files['preparation-state.json'], files['work-card.txt'],
                                 files['execution-intent.txt'], files['frozen-test.ts'])
    mapping_raw = read(args.transport_directory / 'map.json')
    binding_raw = read(args.transport_directory / 'binding.json')
    restored_raw = read(args.transport_directory / 'restoration-readback.json')
    mapping = json.loads(mapping_raw)
    host = mapping['executionHost']
    provenance = c.check_three_provenances(host, state)
    c.need(json.loads(binding_raw)['sourceDatabaseInventorySHA256'] == c.INVENTORY_SHA,
           'Source checkpoint inventory changed')
    request = c.recovery_request(files['review-input.json'])
    request_raw = c.encoded(request)
    payload = {'phase': args.phase, 'executionHost': host, 'hostRoot': '/home/runner/work/_temp/sol-native-recovery',
               'caseDirectory': '/home/runner/work/hugr-orchestra/hugr-orchestra',
               'sessionID': c.SID, 'projectID': c.PROJECT, 'runtimeRevision': c.RUNTIME,
               'runID': host['runID'], 'jobID': host['jobID'], 'attempt': host['attempt'],
               'afterSequence': c.AFTER_SEQUENCE, 'leadID': c.LEAD, 'state': state,
               'reportName': 'sol-qualification-write-edit-46543377598.md',
               'reportSHA256': '292e036afefcb155ec705939417ecfe5008dd47edd1fadb854285b89fc58af34',
               'nativeFiles': {name: base64.b64encode(raw).decode() for name, raw in files.items()},
               'nativeManifestSHA256': args.native_manifest_sha256,
               'credentialManifestSHA256': args.credential_manifest_sha256,
               'requestB64': base64.b64encode(request_raw).decode(), 'requestSHA256': c.sha(request_raw),
               'transportPins': {'bindingSHA256': c.sha(binding_raw), 'transportMapSHA256': c.sha(mapping_raw),
                                 'restorationReadbackSHA256': c.sha(restored_raw)}}
    modules = qualified_modules(args.qualified_v11, q_sources)
    source_composition = c.compose_evidence(
        modules['native_v11_common'].REMOTE_COMMON, modules['qualified_adapt_delta'].adapt_delta,
        modules['runtime_delta_v10'].REMOTE_RUNTIME_DELTA,
        modules['historical_evidence_v9'].remote_historical_readable_preflight,
        modules['c6_readable_v11'].REMOTE_C6_READABLE, host, state)
    operation = hv.adapt_composition(source_composition)
    adapted_composition = operation
    payload['nativeRecoveryAdapter'] = {
        'schema': 'sol-native-review-recovery-adapter-r13-r2',
        'sourceManifestSHA256': args.native_manifest_sha256,
        'historicalSourceManifestSHA256': hv.ORIGINAL_SOURCE_MANIFEST,
        'contractSHA256': hv.CONTRACT_SHA256, 'remoteSHA256': hv.REMOTE_SHA256,
        'viewHelperSHA256': c.sha(native_sources['historical_readonly_view_r13.py']),
        'compositionBeforeSHA256': c.sha(source_composition.encode()),
        'compositionAfterSHA256': c.sha(adapted_composition.encode()), 'sourceAnchorCount': 1,
    }
    observer = literal(q_sources['observe-review-v11.py'], 'REMOTE')
    operation += (
        "\nreport = report_readback(payload['state'])\n"
        "result = native_remote.execute(payload, context, cold, report, globals(), " + repr(observer) + ")\n"
        "result['r13HistoricalReadonlyView'] = native_view.verify_view(context, payload['nativeManifestSHA256'])\n"
        "result['r13NativeRecoveryAdapter'] = payload['nativeRecoveryAdapter']\n"
        "print(json.dumps(result, ensure_ascii=False))\n")
    bundle = {'nativeSources': native_packet, 'credentialSources': credential_packet, 'payload': payload,
              'sourceComposition': source_composition, 'adaptedComposition': adapted_composition,
              'operation': operation, 'operationSHA256': c.sha(operation.encode())}
    return bundle, request_raw, provenance

def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('phase', choices=('prepare', 'inspect', 'admit', 'observe'))
    for name in ('native-inputs', 'qualified-v11', 'native-manifest', 'credential-manifest',
                 'transport-directory', 'output-directory', 'ssh-helper'):
        parser.add_argument('--' + name, required=True, type=Path)
    parser.add_argument('--native-manifest-sha256', required=True)
    parser.add_argument('--credential-manifest-sha256', required=True)
    args = parser.parse_args()
    for value in (args.native_manifest_sha256, args.credential_manifest_sha256):
        c.need(re.fullmatch('[a-f0-9]{64}', value), 'Qualified source SHA-256 is required')
    c.need(args.output_directory.is_absolute() and not os.path.lexists(args.output_directory),
           'Exclusive new local operation directory required')
    args.output_directory.mkdir(mode=0o700, parents=True)
    bundle, request_raw, provenance = build(args)
    save(args.output_directory / 'recovery-request.json', request_raw)
    save(args.output_directory / 'operation-source.py', bundle['operation'].encode())
    save(args.output_directory / 'prepared.json', c.encoded({
        'schema': 'sol-native-review-recovery-preparation-r13', 'phase': args.phase,
        **provenance, 'requestSHA256': c.sha(request_raw), 'operationSHA256': bundle['operationSHA256'],
        'transportPins': bundle['payload']['transportPins'], 'nativeInputSubmitted': False,
        'r13NativeRecoveryAdapter': bundle['payload']['nativeRecoveryAdapter'],
        'nativeManifestSHA256': args.native_manifest_sha256, 'credentialManifestSHA256': args.credential_manifest_sha256}))
    if args.phase == 'prepare':
        print(json.dumps({'state': 'prepared-not-submitted', 'directory': str(args.output_directory),
                          'requestSHA256': c.sha(request_raw), **provenance}))
        return
    c.need(args.ssh_helper.is_absolute() and args.ssh_helper.resolve(strict=True) == args.ssh_helper
           and args.ssh_helper.is_file() and not args.ssh_helper.is_symlink()
           and c.sha(read(args.ssh_helper)) == RATIFIED_SSH_SHA, 'Actual reviewed ratified SSH helper required')
    command = shlex.join(['python3', '-c', REMOTE_BOOTSTRAP])
    save(args.output_directory / 'transport-attempt.json', c.encoded({
        'phase': args.phase, 'executionHost': provenance['executionHost'], 'requestSHA256': c.sha(request_raw),
        'commandSHA256': c.sha(command.encode()), 'response': 'pending', 'automaticRetryAllowed': False}))
    try:
        result = subprocess.run([str(args.ssh_helper), str(provenance['executionHost']['runID']), command],
                                input=json.dumps(bundle).encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                timeout=360)
    except subprocess.TimeoutExpired as error:
        save(args.output_directory / 'transport-timeout.private.log', error.stderr or b'')
        raise SystemExit('Transport timeout. Inspect the actual recovery marker and native state; never resubmit automatically.') from None
    save(args.output_directory / 'stdout.private.json', result.stdout)
    save(args.output_directory / 'stderr.private.log', result.stderr)
    c.need(result.returncode == 0, 'Remote guard or operation failed; inspect the private output before continuing')
    try:
        value = json.loads(result.stdout)
    except ValueError:
        raise SystemExit('Uncertain remote response. Reconcile actual state without resubmitting.') from None
    save(args.output_directory / 'readback.json', c.encoded(value))
    if args.phase == 'observe':
        reviews = [e for e in value['events'] if e['type'].startswith('maestro.review.received.')
                   and e['data'].get('validationRecordID') == c.VALIDATION]
        if len(reviews) == 1:
            save(args.output_directory / 'native-review.json', c.encoded(reviews[0]))
        summary = {k: value[k] for k in ('observedAt', 'runID', 'jobID', 'attempt', 'parentHead', 'leadID', 'leadObserved')}
        summary.update(reviews=[{'id': e['id'], 'seq': e['seq'], 'verdict': e['data'].get('verdict')} for e in reviews],
                       competingReceipts=len(reviews) > 1, active=list(value['active']),
                       children=[{'id': x['id'], 'head': x['recent'][-1]['seq'] if x['recent'] else 0,
                                  'lastEventType': x['recent'][-1]['type'] if x['recent'] else None,
                                  'toolCalls': x['toolCalls']} for x in value['children']])
    else:
        summary = {k: value[k] for k in ('schema', 'state', 'observedAt', 'executionHost', 'v11SourceHost',
                                        'requestSHA256', 'nativeInputCreated') if k in value}
    summary['privateReadbackPath'] = str(args.output_directory / 'readback.json')
    print(json.dumps(summary, ensure_ascii=False))

if __name__ == '__main__':
    main()
