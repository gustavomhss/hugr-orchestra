#!/usr/bin/env python3
"""Root-only r13 transport: cold initialize/inspect, then one existing-ID update.

Inspect never opens owner auth. Apply reads the already reviewed owner auth
namespace and sends the candidate only through stdin. No automatic retry.
"""
import argparse
import base64
import datetime
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shlex
import stat
import subprocess
import sys

import transport_contract_r13 as t

PACKAGE = Path(__file__).resolve().parent
SSH = Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/sol-ratified-ssh')
OWNER_SHA = '24d1df1bb15d7e205a9ea365359796e118a2534c195298981efa20635d630c79'
QUALIFIED_SHA = '89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55'
CID = 'cred_2342217a90011cSCOUs58E33uJ'
SCHEMA = 'sol-native-credential-cold-rehydration-r13'


def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def load_owner():
    path = PACKAGE / 'qualified_owner_r12.py'
    need(path.resolve(strict=True) == path, 'qualified-owner-source-placement')
    info = path.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
         and not stat.S_IMODE(info.st_mode) & 0o022, 'qualified-owner-source-metadata')
    raw = path.read_bytes(); need(sha(raw) == OWNER_SHA, 'qualified-owner-source-changed')
    spec = importlib.util.spec_from_file_location('qualified_owner_r12', path)
    module = importlib.util.module_from_spec(spec)
    exec(compile(raw, str(path), 'exec'), module.__dict__)
    return module


def package_sources(owner, expected):
    raw = owner.read(PACKAGE / 'source-manifest.json')
    need(sha(raw) == expected, 'reviewed-package-manifest-required')
    manifest = json.loads(raw)
    need(manifest.get('schema') == 'sol-v11-transport-r13-credentials-source', 'reviewed-package-schema')
    rows = manifest['files']
    need(rows and len({row['path'] for row in rows}) == len(rows), 'unique-source-roster-required')
    sources = {}
    for row in rows:
        name = row['path']
        need(Path(name).name == name and name not in ('.', '..'), 'flat-source-roster-required')
        content = owner.read(PACKAGE / name)
        need(len(content) == row['bytes'] and sha(content) == row['sha256'], 'reviewed-source-changed')
        sources[name] = content
    need(sha(sources['qualified_owner_r12.py']) == OWNER_SHA
         and sha(sources['qualified_credential_r12.py']) == QUALIFIED_SHA, 'qualified-primitives-changed')
    return sources


def remote_packet(sources, payload):
    modules = [('qualified_credential_r12', 'qualified_credential_r12.py'),
               ('transport_contract_r13', 'transport_contract_r13.py')]
    pins = {module: sha(sources[filename]) for module, filename in modules}
    remote = sources['credential_cold_remote_r13.py']; remote_sha = sha(remote)
    loader = (
        "import base64,hashlib,io,json,sys,types\n"
        "sys.dont_write_bytecode=True\n"
        "packet=json.load(sys.stdin)\n"
        "pins=" + repr(pins) + "\n"
        "for name,pin in pins.items():\n"
        " raw=base64.b64decode(packet['modules'][name],validate=True)\n"
        " assert hashlib.sha256(raw).hexdigest()==pin\n"
        " module=types.ModuleType(name);module.__file__='<qualified-'+name+'>'\n"
        " sys.modules[name]=module\n"
        " exec(compile(raw,module.__file__,'exec'),module.__dict__)\n"
        "raw=base64.b64decode(packet['sourceB64'],validate=True)\n"
        "assert hashlib.sha256(raw).hexdigest()==" + repr(remote_sha) + "\n"
        "assert packet['payload']['remoteSourceSHA256']==" + repr(remote_sha) + "\n"
        "sys.stdin=io.TextIOWrapper(io.BytesIO(json.dumps(packet['payload']).encode()),encoding='utf-8')\n"
        "exec(compile(raw,'<credential-cold-remote-r13>','exec'),{'__name__':'__main__'})\n"
    )
    packet = {'modules': {module: base64.b64encode(sources[filename]).decode() for module, filename in modules},
              'sourceB64': base64.b64encode(remote).decode(), 'payload': payload}
    return loader, json.dumps(packet, separators=(',', ':')).encode()


def validate_receipt(owner, answer, phase, host, hashes, manifest_sha, operator_sha):
    need(set(answer) == {'state', 'receipt', 'receiptSHA256'}, 'remote-result-envelope-differs')
    value = answer['receipt']; expected = 'cold-inspected-not-applied' if phase == 'inspect' else 'cold-rehydrated-existing-id'
    need(value['schema'] == SCHEMA and value['state'] == answer['state'] == expected
         and value['executionHost'] == host and value['sourceHost'] == t.SOURCE_HOST and value['credentialID'] == CID
         and all(value[key] == pin for key, pin in hashes.items())
         and value['sourcePins']['sourceManifestSHA256'] == manifest_sha
         and value['sourcePins']['operatorSourceSHA256'] == operator_sha
         and value['nativeInputsCreated'] is False and value['nativeVerdictCreated'] is False
         and value['nativeTerminalityClaimed'] is False
         and sha(owner.enc(value)) == answer['receiptSHA256'], 'remote-receipt-binding-differs')
    return value


def main():
    os.umask(0o077); parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('phase', choices=('inspect', 'apply'))
    for name in ('run', 'job', 'attempt'):
        parser.add_argument('--' + name, type=int, required=True)
    for name in ('workflow-source', 'branch', 'source-manifest-sha256', 'transport-map', 'transport-map-sha256',
                 'restoration-readback', 'restoration-readback-sha256', 'binding', 'binding-sha256', 'output-directory'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--inspection-readback'); parser.add_argument('--inspection-sha256')
    args = parser.parse_args()
    host = {'runID': args.run, 'jobID': args.job, 'attempt': args.attempt,
            'workflowSource': args.workflow_source, 'branch': args.branch}
    t.validate_host(host)
    owner = load_owner(); sources = package_sources(owner, args.source_manifest_sha256)
    hashes = {'bindingSHA256': args.binding_sha256, 'transportMapSHA256': args.transport_map_sha256,
              'restorationReadbackSHA256': args.restoration_readback_sha256}
    payload = {'mode': args.phase, 'executionHost': host, 'sourceManifestSHA256': args.source_manifest_sha256,
               'remoteSourceSHA256': sha(sources['credential_cold_remote_r13.py'])}
    def asset(name, raw, pin):
        need(sha(raw) == pin, 'actual-input-hash-differs')
        payload[name + 'B64'] = base64.b64encode(raw).decode(); payload[name + 'SHA256'] = pin
        return raw
    map_raw = asset('transportMap', owner.read(Path(args.transport_map)), args.transport_map_sha256)
    restored_raw = asset('restoration', owner.read(Path(args.restoration_readback)), args.restoration_readback_sha256)
    binding_raw = asset('binding', owner.read(Path(args.binding)), args.binding_sha256)
    mapping, restored, binding = (json.loads(raw) for raw in (map_raw, restored_raw, binding_raw))
    t.validate_binding(binding)
    t.validate_restoration(host, mapping, restored, binding, args.transport_map_sha256, args.binding_sha256)
    for name, filename in (('nativeSource', 'credential-native-v10.ts'), ('initializationSource', 'initialize-credential-cold-r13.ts'),
                           ('sourceProof', 'source-proof-v9.json'), ('metadataProof', 'historical-key-metadata-proof.json')):
        asset(name, sources[filename], sha(sources[filename]))
    if args.phase == 'apply':
        need(args.inspection_readback is not None and args.inspection_sha256 is not None, 'actual-cold-inspection-required')
        raw = owner.read(Path(args.inspection_readback))
        need(sha(raw) == args.inspection_sha256, 'actual-cold-inspection-hash-differs'); inspection = json.loads(raw)
        need(inspection['schema'] == SCHEMA and inspection['state'] == 'cold-inspected-not-applied'
             and inspection['executionHost'] == host and inspection['credentialID'] == CID
             and all(inspection[key] == pin for key, pin in hashes.items())
             and inspection['sourcePins']['sourceManifestSHA256'] == args.source_manifest_sha256,
             'actual-cold-inspection-binding-differs')
        payload['inspectionSHA256'] = args.inspection_sha256
    else:
        need(args.inspection_readback is None and args.inspection_sha256 is None, 'inspect-cannot-use-apply-inputs')
    out = Path(args.output_directory)
    need(out.is_absolute() and out.parent.resolve(strict=True) == out.parent and not os.path.lexists(out),
         'exclusive-operation-directory-required')
    out.mkdir(mode=0o700)
    owner.save(out / 'operation-attempt.local.json',
               {'schema': 'sol-credential-cold-local-attempt-r13', 'phase': args.phase, 'executionHost': host,
                'sourceHost': t.SOURCE_HOST, 'sourceManifestSHA256': args.source_manifest_sha256,
                'remoteSourceSHA256': payload['remoteSourceSHA256'], **hashes,
                'inspectionSHA256': args.inspection_sha256, 'automaticRetryPermitted': False,
                'attemptedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'nativeInputsCreated': False})
    fd = os.open(out, os.O_RDONLY); os.fsync(fd); os.close(fd)
    try:
        if args.phase == 'apply':
            key, expires = owner.candidate()
            payload.update(key=key, expiresAtEpoch=expires)
        loader, packet = remote_packet(sources, payload)
        run = subprocess.run([str(SSH), str(args.run), 'python3 -c ' + shlex.quote(loader)],
                             input=packet, capture_output=True, timeout=480)
        need(run.returncode == 0, 'remote-operation-uncertain-reconcile-without-retry')
        answer = json.loads(run.stdout)
        receipt = validate_receipt(owner, answer, args.phase, host, hashes, args.source_manifest_sha256,
                                   payload['remoteSourceSHA256'])
        name = 'cold-inspection-readback-r13.json' if args.phase == 'inspect' else 'cold-rehydration-readback-r13.json'
        raw = owner.save(out / name, receipt)
        completed = {'schema': 'sol-credential-cold-local-completion-r13', 'state': receipt['state'],
                     'phase': args.phase, 'executionHost': host, 'receiptPath': str(out / name), 'receiptSHA256': sha(raw),
                     'nativeInputsCreated': False, 'nativeTerminalityClaimed': False,
                     'completedAt': datetime.datetime.now(datetime.timezone.utc).isoformat()}
        owner.save(out / 'operation-completion.local.json', completed)
        fd = os.open(out, os.O_RDONLY); os.fsync(fd); os.close(fd)
        print(json.dumps(completed))
    except Exception:
        failure = {'schema': 'sol-credential-cold-local-failure-r13', 'phase': args.phase, 'executionHost': host,
                   'state': 'stopped-reconcile-without-retry', 'errorCode': 'private-operation-uncertain'}
        owner.save(out / 'operation-failure.local.json', failure)
        print(json.dumps(failure)); raise SystemExit(2)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('{"state":"stopped-reconcile-without-retry","errorCode":"private-processing-failure"}')
        raise SystemExit(2)
