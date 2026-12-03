#!/usr/bin/env python3
"""R15 data preparation and explicit owner-only COLD transport; no automatic retry."""
import argparse
import contextlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import shlex
import stat
import subprocess
import sys
import types

sys.dont_write_bytecode = True

import credentials_r15 as c
SSH = Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/sol-ratified-ssh')
TRANSPORT = Path(c.ROOT) / 'operator/transport-r15'
need = c.need

def read(path, *, private=False, limit=128 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'physical file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and not stat.S_IMODE(before.st_mode) & (0o077 if private else 0o022)
             and 0 <= before.st_size <= limit, 'owned bounded file required')
        raw = stream.read(); after = os.fstat(stream.fileno())
    need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns)
         == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns),
         'source changed during read')
    return raw

def read_pinned(path, pin, *, private=False):
    raw = read(path, private=private)
    need(c.sha(raw) == pin and c.digest(pin), 'explicit input bytes differ')
    return raw

def save(path, value):
    path = Path(path)
    need(path.is_absolute() and path.parent.resolve(strict=True) == path.parent, 'physical output parent required')
    raw = c.encoded(value)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY); os.fsync(fd); os.close(fd)
    return raw

def module(raw, name, filename=None):
    value = types.ModuleType(name)
    value.__file__ = filename or '<qualified-' + name + '>'
    exec(compile(raw, value.__file__, 'exec'), value.__dict__)
    return value

@contextlib.contextmanager
def aliases(values):
    missing = object()
    previous = {name: sys.modules.get(name, missing) for name in values}
    sys.modules.update(values)
    try:
        yield
    finally:
        for name, old in previous.items():
            if old is missing:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = old

def read_package(directory, manifest_sha):
    directory = Path(directory)
    need(directory.is_absolute() and directory.resolve(strict=True) == directory, 'physical source directory required')
    manifest_raw = read(directory / 'source-manifest.json', limit=4 * 1024 * 1024)
    need(c.sha(manifest_raw) == manifest_sha, 'reviewed package manifest required')
    manifest = c.decode(manifest_raw)
    files = {'source-manifest.json': manifest_raw}
    for row in manifest['files']:
        name = row['path']; path = PurePosixPath(name)
        need(not path.is_absolute() and '..' not in path.parts and str(path) == name and name not in files,
             'safe distinct source member required')
        raw = read(directory / name, limit=16 * 1024 * 1024)
        need(len(raw) == row['bytes'] and c.sha(raw) == row['sha256'], 'source roster member changed')
        files[name] = raw
    c.package(files, manifest_sha)
    return manifest, files

def load_primitives(files):
    q = module(files['historical/qualified_credential_r12.py'], 'qualified_credential_r15_primitive')
    old_t = module(files['historical/transport_contract_r13.py'], 'qualified_transport_r13_primitive')
    with aliases({'qualified_credential_r12': q, 'transport_contract_r13': old_t}):
        cold = module(files['historical/credential_cold_remote_r13.py'], 'qualified_cold_r13_primitive')
    qualifier = module(files['qualified_qualification_r13.py'], 'qualified_qualification_r15')
    owner = module(files['qualified_owner_r12.py'], 'qualified_owner_r15_primitive')
    with aliases({'credentials_r15': c}):
        runtime = module(files['credential_runtime_r15.py'], 'credential_runtime_r15')
    return {'q': q, 'cold': cold, 'qualifier': qualifier, 'owner': owner, 'runtime': runtime}

def load_restorer(directory, manifest_sha, legacy_directory):
    directory = Path(directory)
    manifest_raw = read(directory / 'source-manifest.json', limit=4 * 1024 * 1024)
    need(c.sha(manifest_raw) == manifest_sha, 'qualified restorer source required')
    manifest = c.decode(manifest_raw)
    rows = manifest['files']; names = [row['path'] for row in rows]
    need(len(names) == len(set(names)) and 'restore_r15.py' in names, 'complete unique restorer roster required')
    sources = {}
    for row in rows:
        name = row['path']; path = PurePosixPath(name)
        need(not path.is_absolute() and '..' not in path.parts and str(path) == name, 'safe restorer source member required')
        raw = read(directory / name, limit=16 * 1024 * 1024)
        need(c.sha(raw) == row['sha256'] and len(raw) == row['bytes'], 'restorer source member differs')
        sources[name] = raw
    restore = module(sources['restore_r15.py'], 'bound_restore_r15', str(directory / 'restore_r15.py'))
    result = restore.bootstrap(directory, manifest_sha, Path(legacy_directory))
    return result['helper']

def source_identity(files, manifest_sha, restore_manifest_sha):
    manifest = c.package(files, manifest_sha)
    dependencies = manifest['externalDependencies']
    need(dependencies['restorer']['manifestSHA256'] == restore_manifest_sha
         and dependencies['historicalRestorer']['manifestSHA256']
         == '14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab',
         'frozen restorer dependency differs')
    return manifest

def qualification_value(raw, files, manifest_sha, qualifier):
    value = c.decode(raw)
    need(set(value) == {'schema', 'jobID', 'evidence'} and value['schema'] == 'sol-r15-source-qualification-input',
         'exact actual qualification input required')
    manifest = c.package(files, manifest_sha)
    c.source_qualification(value, files, manifest, qualifier, manifest_sha)
    return value

def prepare(mode, *, files, manifest_sha, restorer, restorer_manifest_sha, restoration_bundle_raw,
            qualification_raw, qualifier, inspection_sha=None):
    need(mode in ('inspect', 'apply', 'prestart'), 'supported preparation mode required')
    source_identity(files, manifest_sha, restorer_manifest_sha)
    qualification = qualification_value(qualification_raw, files, manifest_sha, qualifier)
    restored = c.decode(restoration_bundle_raw)
    proof = restorer.validate_bundle(restored, expected_source_host=c.SOURCE_HOST,
                                     expected_native_proof_host=c.SOURCE_HOST)
    c.restoration(proof)
    if mode == 'apply':
        need(c.digest(inspection_sha), 'actual new COLD inspection pin required')
    else:
        need(inspection_sha is None, 'only apply uses inspection proof')
    return {'schema': 'sol-native-credential-operation-r15', 'mode': mode,
            'sourceManifestSHA256': manifest_sha, 'restorerSourceManifestSHA256': restorer_manifest_sha,
            'executionHost': proof['executionHost'], 'restorationBundle': c.asset(restoration_bundle_raw),
            'restorationProof': proof, 'qualification': qualification,
            'inspectionSHA256': inspection_sha, 'automaticRetryPermitted': False,
            'nativeInputSubmitted': False, 'providerTurnSubmitted': False}

def context_from_packet(packet, directory, manifest_sha, restore_directory, legacy_directory):
    need(packet['schema'] == 'sol-native-credential-operation-r15'
         and packet['sourceManifestSHA256'] == manifest_sha and packet['automaticRetryPermitted'] is False,
         'exact prepared operation required')
    manifest, files = read_package(directory, manifest_sha)
    modules = load_primitives(files)
    source_identity(files, manifest_sha, packet['restorerSourceManifestSHA256'])
    c.source_qualification(packet['qualification'], files, manifest, modules['qualifier'], manifest_sha)
    restorer = load_restorer(restore_directory, packet['restorerSourceManifestSHA256'], legacy_directory)
    bundle = c.decode(c.unpack(packet['restorationBundle']))
    proof = restorer.validate_bundle(bundle, expected_source_host=c.SOURCE_HOST, expected_native_proof_host=c.SOURCE_HOST)
    c.restoration(proof)
    need(proof == packet['restorationProof'] and proof['executionHost'] == packet['executionHost'],
         'prepared restoration proof differs')
    hashes = {name: proof['transportPins'][name] for name in
              ('bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256')}
    context = restorer.load_context(TRANSPORT, hashes)
    for name, key in (('binding', 'bindingSHA256'), ('mapping', 'transportMapSHA256'),
                      ('restoration', 'restorationReadbackSHA256')):
        filename = {'binding': 'binding.json', 'mapping': 'map.json', 'restoration': 'restoration-readback.json'}[name]
        raw = read(TRANSPORT / filename, private=True)
        need(c.sha(raw) == hashes[key] and c.decode(raw) == context[name], 'actual installed context differs')
    inventory_raw = read(TRANSPORT / 'database-inventory.json', private=True)
    need(c.sha(inventory_raw) == proof['transportPins']['sourceDatabaseInventorySHA256']
         and c.decode(inventory_raw) == context['inventory'], 'actual source inventory differs')
    context.update(**modules, files=files, restorer=restorer, helper=context['helper'],
                   sourceManifestSHA256=manifest_sha, restorationProof=proof, inventoryRaw=inventory_raw)
    return context


def context_from_bundle(bundle, restoration_bundle, source_directory, manifest_sha,
                        restorer_directory, restorer_manifest_sha, legacy_directory):
    """Load current readback dependencies from both verified evidence bundles; never run a phase."""
    manifest, files = read_package(source_directory, manifest_sha)
    modules = load_primitives(files)
    source_identity(files, manifest_sha, restorer_manifest_sha)
    restorer = load_restorer(restorer_directory, restorer_manifest_sha, legacy_directory)
    proof = restorer.validate_bundle(restoration_bundle, expected_source_host=c.SOURCE_HOST,
                                     expected_native_proof_host=c.SOURCE_HOST)
    c.validate_bundle(bundle, proof, source_manifest_sha=manifest_sha, qualifier=modules['qualifier'])
    need({name: c.unpack(value) for name, value in bundle['files'].items()} == files,
         'current source directory differs from qualified COLD bundle')
    packet = {'schema': 'sol-native-credential-operation-r15', 'mode': 'evidence-current',
              'sourceManifestSHA256': manifest_sha, 'restorerSourceManifestSHA256': restorer_manifest_sha,
              'executionHost': proof['executionHost'], 'restorationBundle': c.asset(c.encoded(restoration_bundle)),
              'restorationProof': proof, 'qualification': {'schema': 'sol-r15-source-qualification-input',
                'jobID': bundle['jobID'], 'evidence': bundle['evidence']},
              'inspectionSHA256': None, 'automaticRetryPermitted': False,
              'nativeInputSubmitted': False, 'providerTurnSubmitted': False}
    return context_from_packet(packet, source_directory, manifest_sha, restorer_directory, legacy_directory)

def prestart(context):
    runtime = context['runtime']; cold = context['cold']
    runtime.installed_identity(context)
    absence = cold.process_absent()
    flags = {name: (Path(c.ROOT) / name).is_file() for name in ('restore-verified', 'baseline-accepted.json', 'runtime-ready')}
    proof = context['restorationProof']
    result = {'schema': 'sol-custody-baseline-preflight-r15', 'executionHost': proof['executionHost'],
              'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
              'flags': flags, 'nativeInputsCreated': False, 'caseAPICalled': False,
              'runtimeStarted': False, 'nativeTerminalityClaimed': False}
    if not (flags['restore-verified'] and flags['baseline-accepted.json']):
        return result
    need(flags['runtime-ready'] is False, 'serve cannot precede new custody and COLD')
    q = context['q']
    raw = q.regular(Path(c.ROOT) / 'operator/sol-native-checkpoint.py', limit=1024 * 1024)[0]
    need(c.sha(raw) == '9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986',
         'qualified checkpoint operator differs')
    binary = runtime.runtime_readback(context)
    q.filesystem_readback(context['helper'], context['binding'])
    runtime.hosted(context)
    database = cold.snapshot(runtime.DB, c.decode(context['files']['source-proof-v9.json']), context['binding'])
    runtime.source_baseline(context, {'database': database, 'cipherFile': cold.cipher_metadata()})
    cold.process_absent()
    result.update(baseline=runtime.baseline(context), sessions=database['sessions'],
                  sourceCheckpoint=proof['checkpoint'], credentialsRedacted=True, credentialIdentities=9,
                  pendingInputs=database['pendingInputs'], enabledSchedules=database['enabledSchedules'],
                  runningScheduledTasks=database['runningScheduledTasks'], processAbsence=absence,
                  nativeBinary=binary, transportPins=proof['transportPins'],
                  sourceDatabaseInventorySHA256=proof['transportPins']['sourceDatabaseInventorySHA256'])
    return result

def owner_run(packet, files, remote_source, remote_restorer_source, remote_legacy_source, output):
    modules = load_primitives(files); owner = modules['owner']; mode = packet['mode']
    need(mode in ('inspect', 'apply', 'prestart'), 'owner operation mode differs')
    out = Path(output)
    need(out.is_absolute() and out.parent.resolve(strict=True) == out.parent and not os.path.lexists(out),
         'exclusive local operation directory required')
    out.mkdir(mode=0o700)
    save(out / 'operation-attempt.local.json', {'schema': 'sol-credential-owner-attempt-r15',
         'mode': mode, 'executionHost': packet['executionHost'], 'preparedSHA256': c.sha(c.encoded(packet)),
         'sourceManifestSHA256': packet['sourceManifestSHA256'], 'automaticRetryPermitted': False,
         'nativeInputSubmitted': False})
    payload = dict(packet)
    try:
        if mode == 'apply':
            key, expires = owner.candidate()
            payload.update(key=key, expiresAtEpoch=expires)
        command = ['python3', str(Path(remote_source) / 'credential_cold_r15.py'), 'run',
                   '--source-directory', remote_source, '--source-manifest-sha256', packet['sourceManifestSHA256'],
                   '--restorer-source-directory', remote_restorer_source,
                   '--legacy-restorer-source-directory', remote_legacy_source]
        result = subprocess.run([str(SSH), str(packet['executionHost']['runID']), shlex.join(command)],
                                input=c.encoded(payload), capture_output=True, timeout=480)
        need(result.returncode == 0, 'remote operation uncertain; reconcile without retry')
        answer = c.decode(result.stdout)
        if mode == 'prestart':
            need(answer['schema'] == 'sol-custody-baseline-preflight-r15'
                 and answer['executionHost'] == packet['executionHost'], 'actual prestart host differs')
            name = 'prestart-readback-r15.json'; value = answer
        else:
            need(set(answer) == {'state', 'receipt', 'receiptSHA256'}, 'actual result envelope differs')
            value = answer['receipt']
            need(value['schema'] == c.SCHEMA and value['executionHost'] == packet['executionHost']
                 and value['sourcePins']['sourceManifestSHA256'] == packet['sourceManifestSHA256']
                 and value['transportPins'] == packet['restorationProof']['transportPins']
                 and value['state'] == answer['state'] ==
                 ('cold-inspected-not-applied' if mode == 'inspect' else 'cold-rehydrated-existing-id')
                 and c.sha(c.encoded(value)) == answer['receiptSHA256'], 'actual phase receipt differs')
            name = 'cold-inspection-readback-r15.json' if mode == 'inspect' else 'cold-rehydration-readback-r15.json'
        raw = save(out / name, value)
        completion = {'schema': 'sol-credential-owner-completion-r15', 'mode': mode,
                      'executionHost': packet['executionHost'], 'receiptPath': str(out / name),
                      'receiptSHA256': c.sha(raw), 'nativeInputSubmitted': False, 'automaticRetryPermitted': False}
        save(out / 'operation-completion.local.json', completion)
        return completion
    except Exception:
        save(out / 'operation-failure.local.json', {'schema': 'sol-credential-owner-failure-r15', 'mode': mode,
             'executionHost': packet['executionHost'], 'state': 'stopped-reconcile-without-retry',
             'errorCode': 'private-operation-uncertain', 'automaticRetryPermitted': False})
        raise ValueError('Credential owner operation stopped; preserve evidence and reconcile without retry') from None

def build_bundle(files, qualification, inspection, receipt, gate, inventory, history):
    return {'schema': c.BUNDLE_SCHEMA, 'files': {name: c.asset(raw) for name, raw in files.items()},
            'jobID': qualification['jobID'], 'evidence': qualification['evidence'],
            'inspection': c.asset(inspection), 'receipt': c.asset(receipt), 'gate': c.asset(gate),
            'inventory': c.asset(inventory), 'history': {name: c.asset(raw) for name, raw in history.items()}}

def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    for command in ('prepare', 'owner', 'run', 'verify-gate', 'bundle', 'qualification'):
        p = sub.add_parser(command)
        p.add_argument('--source-directory', required=True)
        p.add_argument('--source-manifest-sha256', required=True)
        if command in ('prepare', 'run', 'verify-gate', 'bundle'):
            p.add_argument('--restorer-source-directory', required=True)
            p.add_argument('--legacy-restorer-source-directory', required=True)
        if command in ('prepare', 'bundle'):
            for name in ('restorer-manifest-sha256', 'restoration-bundle', 'restoration-bundle-sha256',
                         'qualification', 'qualification-sha256', 'output'):
                p.add_argument('--' + name, required=True)
        if command == 'qualification':
            p.add_argument('--job-id', type=int, required=True)
            p.add_argument('--output', required=True)
            for name in ('run', 'jobs', 'roster', 'run-metadata', 'results', 'log'):
                p.add_argument('--' + name, required=True)
        if command == 'prepare':
            p.add_argument('--mode', choices=('inspect', 'apply', 'prestart'), required=True)
            p.add_argument('--inspection-sha256')
        if command == 'owner':
            for name in ('packet', 'packet-sha256', 'remote-source-directory', 'remote-restorer-source-directory',
                         'remote-legacy-restorer-source-directory', 'output-directory'):
                p.add_argument('--' + name, required=True)
        if command == 'verify-gate':
            p.add_argument('--packet', required=True); p.add_argument('--packet-sha256', required=True)
        if command == 'bundle':
            for name in ('inspection', 'receipt', 'gate', 'inventory', 'historical-cold-receipt',
                         'historical-cold-gate', 'historical-refresh-receipt'):
                p.add_argument('--' + name, required=True)
    args = parser.parse_args()
    manifest, files = read_package(args.source_directory, args.source_manifest_sha256)
    modules = load_primitives(files)
    if args.command == 'qualification':
        evidence = {name: c.asset(read(getattr(args, argument))) for name, argument in
                    (('run', 'run'), ('jobs', 'jobs'), ('roster', 'roster'), ('runMetadata', 'run_metadata'),
                     ('results', 'results'), ('log', 'log'))}
        value = {'schema': 'sol-r15-source-qualification-input', 'jobID': args.job_id, 'evidence': evidence}
        c.source_qualification(value, files, manifest, modules['qualifier'], args.source_manifest_sha256)
        raw = save(args.output, value)
        print(json.dumps({'path': args.output, 'bytes': len(raw), 'sha256': c.sha(raw), 'nativeInputSubmitted': False}))
    elif args.command in ('prepare', 'bundle'):
        restorer = load_restorer(args.restorer_source_directory, args.restorer_manifest_sha256,
                                 args.legacy_restorer_source_directory)
        restoration_raw = read_pinned(args.restoration_bundle, args.restoration_bundle_sha256, private=True)
        qualification_raw = read_pinned(args.qualification, args.qualification_sha256, private=True)
        if args.command == 'prepare':
            value = prepare(args.mode, files=files, manifest_sha=args.source_manifest_sha256,
                    restorer=restorer, restorer_manifest_sha=args.restorer_manifest_sha256,
                    restoration_bundle_raw=restoration_raw, qualification_raw=qualification_raw,
                    qualifier=modules['qualifier'], inspection_sha=args.inspection_sha256)
        else:
            qualification = qualification_value(qualification_raw, files, args.source_manifest_sha256, modules['qualifier'])
            value = build_bundle(files, qualification, *(read(getattr(args, name), private=True)
                                   for name in ('inspection', 'receipt', 'gate', 'inventory')),
                    {'coldReceipt': read(args.historical_cold_receipt, private=True),
                     'coldGate': read(args.historical_cold_gate, private=True),
                     'refreshReceipt': read(args.historical_refresh_receipt, private=True)})
            proof = restorer.validate_bundle(c.decode(restoration_raw), expected_source_host=c.SOURCE_HOST,
                                             expected_native_proof_host=c.SOURCE_HOST)
            c.validate_bundle(value, proof, source_manifest_sha=args.source_manifest_sha256, qualifier=modules['qualifier'])
        raw = save(args.output, value)
        print(json.dumps({'path': args.output, 'bytes': len(raw), 'sha256': c.sha(raw), 'nativeInputSubmitted': False}))
    elif args.command == 'owner':
        packet = c.decode(read_pinned(args.packet, args.packet_sha256, private=True))
        need(packet['sourceManifestSHA256'] == args.source_manifest_sha256, 'owner packet source differs')
        c.source_qualification(packet['qualification'], files, manifest, modules['qualifier'], args.source_manifest_sha256)
        print(json.dumps(owner_run(packet, files, args.remote_source_directory, args.remote_restorer_source_directory,
                                   args.remote_legacy_restorer_source_directory, args.output_directory)))
    else:
        need(sys.platform.startswith('linux'), 'Linux required for current host operations')
        packet = c.decode(sys.stdin.buffer.read(128 * 1024 * 1024 + 1)) if args.command == 'run' else c.decode(
            read_pinned(args.packet, args.packet_sha256, private=True))
        context = context_from_packet(packet, args.source_directory, args.source_manifest_sha256,
                                      args.restorer_source_directory, args.legacy_restorer_source_directory)
        if args.command == 'verify-gate':
            answer = context['runtime'].verify_gate(context)
        elif packet['mode'] == 'prestart':
            answer = prestart(context)
        else:
            answer = context['runtime'].run(packet, context)
        print(json.dumps(answer), flush=True)

if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('{"state":"stopped-reconcile-without-retry","errorCode":"private-processing-failure"}')
        raise SystemExit(2)
