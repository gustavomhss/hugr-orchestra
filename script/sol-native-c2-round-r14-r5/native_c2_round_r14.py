#!/usr/bin/env python3
"""Prepare data, or explicitly perform one qualified R14 Linux phase from an exact packet."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import types

sys.dont_write_bytecode = True

def need(ok, message):
    if not ok:
        raise ValueError(message)

def read(path, limit=32 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical source required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
             and 0 <= before.st_size <= limit, 'Bounded owner file required')
        raw = stream.read(limit + 1); after = os.fstat(stream.fileno())
    need(len(raw) == before.st_size and all(getattr(before, k) == getattr(after, k)
         for k in ('st_dev', 'st_ino', 'st_size', 'st_mode', 'st_mtime_ns', 'st_ctime_ns')),
         'Source changed during read')
    return raw

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def load(name, raw, path):
    module = types.ModuleType(name); module.__file__ = str(path); sys.modules[name] = module
    try:
        exec(compile(raw, str(path), 'exec'), module.__dict__)
    except BaseException:
        sys.modules.pop(name, None)
        raise
    return module

def bootstrap(directory, manifest_sha, handoff_directory):
    manifest_raw = read(directory / 'source-manifest.json')
    need(re.fullmatch('[a-f0-9]{64}', manifest_sha) and sha(manifest_raw) == manifest_sha, 'Exact R14 source manifest required')
    manifest = json.loads(manifest_raw)
    need(manifest['schema'] == 'sol-native-c2-round-reconciliation-source-r14-r5' and manifest['entrypoint'] == 'native_c2_round_r14.py',
         'Qualified R14 entrypoint identity differs')
    rows = manifest['files']
    need(len(rows) == len({row['path'] for row in rows}), 'Duplicate qualified source path')
    files = {}
    for row in rows:
        p = PurePosixPath(row['path'])
        need(not p.is_absolute() and '..' not in p.parts and str(p) == row['path']
             and row['path'] != 'source-manifest.json', 'Unsafe qualified source member')
        raw = read(directory / row['path'])
        need(len(raw) == row['bytes'] and sha(raw) == row['sha256'], 'Qualified R14 source changed')
        files[row['path']] = raw
    need(read(Path(__file__).resolve()) == files['native_c2_round_r14.py'], 'Running R14 entrypoint differs')
    need(sha(files['qualified_handoff_loader_r13.py']) == '71dbf96f1794bbfd294b8faa24c30b9baf00250e5dc5976dbae32fee3814d9af'
         and sha(files['qualified_qualification_r13.py']) == '549f74a8e4ff2b83cce4ae7d144c4967594b96442a1176319fc6717161e0ae3c',
         'Historical qualified source loader or qualification checker changed')
    loader = load('r14_qualified_handoff_loader', files['qualified_handoff_loader_r13.py'],
                  directory / 'qualified_handoff_loader_r13.py')
    own = {}
    for name in ('credential_renewal_evidence_r14', 'round_contract_r14', 'plan_reconciliation_r14', 'round_prepare_r14',
                 'round_guard_r14', 'c6_launch_env_r14', 'round_runtime_r14', 'qualified_qualification_r13'):
        own[name] = load(name, files[name + '.py'], directory / (name + '.py'))
    c = own['round_contract_r14']
    hfiles, h = loader.bootstrap(handoff_directory, c.DEPENDENCIES['handoff'])
    modules = h['handoff_source_r13'].load_qualified(hfiles, handoff_directory)
    original_raw = files['historical-r4/source-manifest.json']
    need(sha(original_raw) == own['plan_reconciliation_r14'].PLAN_SOURCE_MANIFEST,
         'Exact historical R4 source manifest required')
    original = json.loads(original_raw)
    for row in original['files']:
        raw = files['historical-r4/' + row['path']]
        need(sha(raw) == row['sha256'] and len(raw) == row['bytes'], 'Preserved R4 source member differs')
    modules['r14OriginalManifest'] = original_raw
    modules['r14Qualifier'] = own['qualified_qualification_r13']
    return c, own['round_prepare_r14'], own['round_runtime_r14'], {
        'io': h['handoff_io_r13'], 'source': h['handoff_source_r13'], 'guard': h['handoff_guard_r13'],
        'handoffPrep': h['handoff_prepare_r13'], 'modules': modules,
        'qualifier': own['qualified_qualification_r13'], 'ownFiles': files, 'sourceDirectory': directory}

def bound(args, name):
    path = getattr(args, name)
    digest = getattr(args, name + '_sha256')
    raw = read(path)
    need(re.fullmatch('[a-f0-9]{64}', digest) and sha(raw) == digest, 'Exact observed file digest required: ' + name)
    return raw

def parser():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source-dir', type=Path, default=Path(__file__).resolve().parent)
    p.add_argument('--source-manifest-sha256', required=True)
    p.add_argument('--handoff-source-dir', type=Path, required=True)
    p.add_argument('--cold-source-dir', type=Path)
    subs = p.add_subparsers(dest='command', required=True)
    def filearg(sub, name):
        sub.add_argument('--' + name, type=Path, required=True)
        sub.add_argument('--' + name + '-sha256', required=True)
    sub = subs.add_parser('prepare-reconciliation')
    for name in ('plan-preparation', 'plan-observation', 'plan-attempt', 'expected-input', 'actual-input', 'failed-observer'):
        filearg(sub, name)
    sub.add_argument('--qualification-dir', type=Path, required=True)
    sub.add_argument('--qualification-job-id', type=int, required=True)
    sub.add_argument('--out', type=Path, required=True)
    for command, names in (
        ('prepare-validation', ('plan-preparation', 'plan-observation', 'c6')),
        ('prepare-review', ('validation-preparation', 'validation-observation')),
        ('bind-plan', ('reconciliation',)),
        ('export-authority', ('preparation', 'observation')),
    ):
        sub = subs.add_parser(command)
        for name in names:
            filearg(sub, name)
        sub.add_argument('--out', type=Path, required=True)
    sub = subs.add_parser('packet')
    sub.add_argument('--mode', choices=('inspect', 'admit', 'observe', 'c6'), required=True)
    filearg(sub, 'preparation')
    for name in ('inspection', 'observation', 'reconciliation', 'c6-environment'):
        sub.add_argument('--' + name, type=Path)
        sub.add_argument('--' + name + '-sha256')
    sub.add_argument('--out', type=Path, required=True)
    sub = subs.add_parser('run'); sub.add_argument('--packet-sha256', required=True)
    return p

def main():
    os.umask(0o077)
    args = parser().parse_args()
    c, prep, runtime, env = bootstrap(args.source_dir, args.source_manifest_sha256, args.handoff_source_dir)
    import plan_reconciliation_r14 as reconciliation
    io = env['io']; modules = env['modules']; qualifier = env['qualifier']
    if args.command == 'run':
        need(sys.platform.startswith('linux')
             and args.source_dir == Path(c.ROOT) / 'operator/native-c2-round-source-r14-r5'
             and args.handoff_source_dir == Path(c.ROOT) / 'operator/handoff-source-r13'
             and args.cold_source_dir == Path(c.ROOT) / 'operator/credentials-source-r13',
             'Run requires the actual canonical R5 Actions installation')
        raw = sys.stdin.buffer.read(32 * 1024 * 1024 + 1)
        need(len(raw) <= 32 * 1024 * 1024 and sha(raw) == args.packet_sha256, 'Exact bounded R5 operation packet required')
        packet = json.loads(raw); prepared = json.loads(c.unpack(packet['preparation']))
        cold, cold_files, _ = io.cold_package(args.cold_source_dir, c.DEPENDENCIES['cold'])
        env['cold'] = cold
        hashes = {key: prepared['transportPins'][key] for key in
                  ('bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256')}
        context = cold.read_context(hashes, cold_files['source-proof-v9.json'])
        value = runtime.execute(packet, context, env, args.source_manifest_sha256)
        print(c.encoded(value).decode(), end='')
        if value.get('state') == 'response-uncertain':
            raise SystemExit('Observe actual history; never resubmit an uncertain phase')
        return
    if args.command == 'prepare-reconciliation':
        qfiles = {'run': 'run.json', 'jobs': 'jobs.json', 'roster': 'artifact/source-roster.json',
                  'runMetadata': 'artifact/run-metadata.json', 'results': 'artifact/test-results.json',
                  'log': 'artifact/tests.log'}
        value = {'schema': 'sol-native-plan-reconciliation-bundle-r14',
            'preparation': c.asset(bound(args, 'plan_preparation')),
            'observation': c.asset(bound(args, 'plan_observation')),
            'attempt': c.asset(bound(args, 'plan_attempt')),
            'expectedInput': c.asset(bound(args, 'expected_input')),
            'actualInput': c.asset(bound(args, 'actual_input')),
            'failedObserver': c.asset(bound(args, 'failed_observer')),
            'qualification': {'jobID': args.qualification_job_id,
                'evidence': {key: c.asset(read(args.qualification_dir / name)) for key, name in qfiles.items()}}}
        reconciliation.validate_bundle(value, modules, qualifier, prep, modules['r14OriginalManifest'])
    elif args.command == 'prepare-validation':
        value = prep.prepare_validation(*(bound(args, name) for name in ('plan_preparation', 'plan_observation', 'c6')),
                                         args.source_manifest_sha256, modules, qualifier)
    elif args.command == 'prepare-review':
        value = prep.prepare_review(bound(args, 'validation_preparation'), bound(args, 'validation_observation'),
                                     args.source_manifest_sha256, modules, qualifier)
    elif args.command == 'packet':
        raw = bound(args, 'preparation')
        prepared = prep.validate_preparation(json.loads(raw), args.source_manifest_sha256, modules, qualifier)
        need(prepared['phase'] in ('validation', 'review') or
             (prepared['phase'] == 'plan' and args.mode == 'c6'), 'R5 cannot submit or re-observe a plan')
        value = {'schema': 'sol-native-c2-round-operation-r14-r5', 'mode': args.mode, 'preparation': c.asset(raw)}
        if args.mode == 'admit':
            value['inspection'] = c.asset(bound(args, 'inspection'))
        elif args.mode == 'c6':
            value['observation'] = c.asset(bound(args, 'observation'))
            value['reconciliation'] = c.asset(bound(args, 'reconciliation'))
            value['c6Environment'] = c.asset(bound(args, 'c6_environment'))
        else:
            need(args.inspection is None and args.observation is None
                 and args.reconciliation is None and args.c6_environment is None,
                 'Readonly packet cannot carry unrelated evidence')
        runtime.packet_preparation(value, env, args.source_manifest_sha256)
    elif args.command == 'bind-plan':
        bundle = json.loads(bound(args, 'reconciliation'))
        value = reconciliation.validate_bundle(bundle, modules, qualifier, prep, modules['r14OriginalManifest'])
    else:
        value = prep.authority(bound(args, 'preparation'), bound(args, 'observation'),
                               args.source_manifest_sha256, modules, qualifier)
    need(args.out.is_absolute() and not os.path.lexists(args.out), 'Use an exclusive new local R5 output directory')
    args.out.mkdir(mode=0o700, parents=True)
    name = args.command + '.json'; raw = c.encoded(value); io.output(args.out, name, raw)
    print(json.dumps({'state': 'data-only-' + args.command, 'path': str(args.out / name),
                      'bytes': len(raw), 'sha256': sha(raw), 'nativeInputSubmitted': False}))

if __name__ == '__main__':
    main()
