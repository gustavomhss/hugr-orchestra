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
    need(manifest['schema'] == 'sol-native-c2-round-validation-envelope-source-r14-r6' and manifest['entrypoint'] == 'native_c2_round_r14.py',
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
    for name in ('credential_renewal_evidence_r14', 'round_contract_r14', 'plan_reconciliation_r14', 'validation_envelope_r14', 'round_prepare_r14',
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
    validation_raw = files['historical-r5/source-manifest.json']
    need(sha(validation_raw) == own['validation_envelope_r14'].VALIDATION_SOURCE,
         'Exact historical R5 validation source manifest required')
    for row in json.loads(validation_raw)['files']:
        raw = files['historical-r5/' + row['path']]
        need(sha(raw) == row['sha256'] and len(raw) == row['bytes'], 'Preserved R5 source member differs')
    modules['r14ValidationManifest'] = validation_raw
    return c, own['round_prepare_r14'], own['round_runtime_r14'], {
        'io': h['handoff_io_r13'], 'source': h['handoff_source_r13'], 'guard': h['handoff_guard_r13'],
        'handoffPrep': h['handoff_prepare_r13'], 'modules': modules,
        'qualifier': own['qualified_qualification_r13'], 'ownFiles': files, 'sourceDirectory': directory}

PRIVATE_LIMIT = 128 * 1024 * 1024

def bound(args, name):
    path = getattr(args, name)
    digest = getattr(args, name + '_sha256')
    raw = read(path, PRIVATE_LIMIT)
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
    sub = subs.add_parser('prepare-validation-envelope')
    for name in ('validation-preparation', 'validation-observation', 'validation-attempt', 'failed-observer'):
        filearg(sub, name)
    sub.add_argument('--qualification-dir', type=Path, required=True)
    sub.add_argument('--qualification-job-id', type=int, required=True)
    sub.add_argument('--out', type=Path, required=True)
    for command, names in (
        ('prepare-review', ('validation-preparation', 'validation-observation')),
        ('export-authority', ('preparation', 'observation')),
    ):
        sub = subs.add_parser(command)
        for name in names:
            filearg(sub, name)
        sub.add_argument('--out', type=Path, required=True)
    sub = subs.add_parser('packet')
    sub.add_argument('--mode', choices=('inspect', 'admit', 'observe'), required=True)
    filearg(sub, 'preparation')
    for name in ('inspection', 'validation-envelope'):
        sub.add_argument('--' + name, type=Path)
        sub.add_argument('--' + name + '-sha256')
    sub.add_argument('--out', type=Path, required=True)
    sub = subs.add_parser('run'); sub.add_argument('--packet-sha256', required=True)
    return p

def main():
    os.umask(0o077)
    args = parser().parse_args()
    c, prep, runtime, env = bootstrap(args.source_dir, args.source_manifest_sha256, args.handoff_source_dir)
    import validation_envelope_r14 as envelope
    io = env['io']; modules = env['modules']; qualifier = env['qualifier']
    if args.command == 'run':
        need(sys.platform.startswith('linux')
             and args.source_dir == Path(c.ROOT) / 'operator/native-c2-round-source-r14-r6'
             and args.handoff_source_dir == Path(c.ROOT) / 'operator/handoff-source-r13'
             and args.cold_source_dir == Path(c.ROOT) / 'operator/credentials-source-r13',
             'Run requires the actual canonical R6 Actions installation')
        raw = sys.stdin.buffer.read(PRIVATE_LIMIT + 1)
        need(len(raw) <= PRIVATE_LIMIT and sha(raw) == args.packet_sha256, 'Exact bounded R6 operation packet required')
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
    if args.command == 'prepare-validation-envelope':
        prepared_raw = bound(args, 'validation_preparation')
        qfiles = {'run': 'run.json', 'jobs': 'jobs.json', 'roster': 'artifact/source-roster.json',
                  'runMetadata': 'artifact/run-metadata.json', 'results': 'artifact/test-results.json',
                  'log': 'artifact/tests.log'}
        value = {'schema': envelope.SCHEMA,
            'preparation': {'sha256': sha(prepared_raw), 'bytes': len(prepared_raw)},
            'observation': c.asset(bound(args, 'validation_observation')),
            'attempt': c.asset(bound(args, 'validation_attempt')),
            'failedObserver': c.asset(bound(args, 'failed_observer')),
            'qualification': {'jobID': args.qualification_job_id,
                'evidence': {key: c.asset(read(args.qualification_dir / name)) for key, name in qfiles.items()}}}
        envelope.validate_bundle(value, modules, qualifier, prep, modules['r14ValidationManifest'],
                                 prepared=json.loads(prepared_raw))
    elif args.command == 'prepare-review':
        value = prep.prepare_review(bound(args, 'validation_preparation'), bound(args, 'validation_observation'),
                                     args.source_manifest_sha256, modules, qualifier)
    elif args.command == 'packet':
        raw = bound(args, 'preparation')
        prepared = prep.validate_preparation(json.loads(raw), args.source_manifest_sha256, modules, qualifier)
        need(prepared['phase'] == 'review' or (prepared['phase'] == 'validation' and args.mode == 'observe'),
             'R6 can only observe the existing validation or operate the new review')
        value = {'schema': 'sol-native-c2-round-operation-r14-r6', 'mode': args.mode, 'preparation': c.asset(raw)}
        if prepared['phase'] == 'validation':
            need(args.inspection is None, 'Readonly validation observation has no new admission inspection')
            value['validationEnvelope'] = c.asset(bound(args, 'validation_envelope'))
        else:
            need(args.validation_envelope is None, 'Review carries its validated envelope in original evidence')
            if args.mode == 'admit':
                value['inspection'] = c.asset(bound(args, 'inspection'))
            else:
                need(args.inspection is None, 'Readonly review packet cannot carry an admission inspection')
        runtime.packet_preparation(value, env, args.source_manifest_sha256)
    else:
        value = prep.authority(bound(args, 'preparation'), bound(args, 'observation'),
                               args.source_manifest_sha256, modules, qualifier)
    need(args.out.is_absolute() and not os.path.lexists(args.out), 'Use an exclusive new local R6 output directory')
    args.out.mkdir(mode=0o700, parents=True)
    name = args.command + '.json'; raw = c.encoded(value); io.output(args.out, name, raw)
    print(json.dumps({'state': 'data-only-' + args.command, 'path': str(args.out / name),
                      'bytes': len(raw), 'sha256': sha(raw), 'nativeInputSubmitted': False}))

if __name__ == '__main__':
    main()
