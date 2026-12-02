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
    need(manifest['schema'] == 'sol-native-c2-round-source-r14' and manifest['entrypoint'] == 'native_c2_round_r14.py',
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
    for name in ('credential_renewal_evidence_r14', 'round_contract_r14', 'round_prepare_r14', 'round_guard_r14', 'round_runtime_r14', 'qualified_qualification_r13'):
        own[name] = load(name, files[name + '.py'], directory / (name + '.py'))
    c = own['round_contract_r14']
    hfiles, h = loader.bootstrap(handoff_directory, c.DEPENDENCIES['handoff'])
    modules = h['handoff_source_r13'].load_qualified(hfiles, handoff_directory)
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
    sub = subs.add_parser('prepare-plan')
    for name in ('native-dir', 'original-plan', 'owner-scope', 'fix-first', 'c2-source-dir',
                 'c2-qualification-dir', 'c2-qualification-descriptor', 'context-dir', 'out'):
        sub.add_argument('--' + name, type=Path, required=True)
    sub.add_argument('--c2-job-id', type=int, required=True)
    sub.add_argument('--credential-renewal-bundle', type=Path)
    sub.add_argument('--credential-renewal-bundle-sha256')
    sub = subs.add_parser('prepare-credential-renewal')
    for name in ('refresh-source-dir', 'refresh-qualification-dir', 'out'):
        sub.add_argument('--' + name, type=Path, required=True)
    sub.add_argument('--refresh-job-id', type=int, required=True)
    for name in ('refresh-receipt', 'original-cold-receipt', 'observed-boundary'):
        filearg(sub, name)
    for command, names in (
        ('prepare-validation', ('plan-preparation', 'plan-observation', 'c6')),
        ('prepare-review', ('validation-preparation', 'validation-observation')),
        ('bind-plan', ('preparation', 'observation')),
        ('export-authority', ('preparation', 'observation')),
    ):
        sub = subs.add_parser(command)
        for name in names:
            filearg(sub, name)
        sub.add_argument('--out', type=Path, required=True)
    sub = subs.add_parser('packet')
    sub.add_argument('--mode', choices=('inspect', 'admit', 'observe', 'c6'), required=True)
    filearg(sub, 'preparation')
    for name in ('inspection', 'observation'):
        sub.add_argument('--' + name, type=Path)
        sub.add_argument('--' + name + '-sha256')
    sub.add_argument('--out', type=Path, required=True)
    sub = subs.add_parser('run'); sub.add_argument('--packet-sha256', required=True)
    return p

def main():
    os.umask(0o077)
    args = parser().parse_args()
    c, prep, runtime, env = bootstrap(args.source_dir, args.source_manifest_sha256, args.handoff_source_dir)
    io = env['io']; modules = env['modules']; qualifier = env['qualifier']
    if args.command == 'run':
        need(sys.platform.startswith('linux')
             and args.handoff_source_dir == Path(c.ROOT) / 'operator/handoff-source-r13'
             and args.cold_source_dir == Path(c.ROOT) / 'operator/credentials-source-r13',
             'Run requires the actual canonical Actions installation')
        raw = sys.stdin.buffer.read(32 * 1024 * 1024 + 1)
        need(len(raw) <= 32 * 1024 * 1024 and sha(raw) == args.packet_sha256, 'Exact bounded R14 operation packet required')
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
    if args.command == 'prepare-credential-renewal':
        manifest_raw = read(args.refresh_source_dir / 'source-manifest.json')
        need(sha(manifest_raw) == c.renewal.REFRESH_MANIFEST, 'Frozen refresh source required before reading members')
        manifest = json.loads(manifest_raw)
        files = {'source-manifest.json': c.asset(manifest_raw)}
        files.update({row['path']: c.asset(read(args.refresh_source_dir / row['path'])) for row in manifest['files']})
        qfiles = {'run': 'run.json', 'jobs': 'jobs.json', 'roster': 'artifact/source-roster.json',
                  'runMetadata': 'artifact/run-metadata.json', 'results': 'artifact/test-results.json',
                  'log': 'artifact/tests.log'}
        receipt_raw = bound(args, 'refresh_receipt'); cold_raw = bound(args, 'original_cold_receipt')
        value = {'files': files, 'evidence': {key: c.asset(read(args.refresh_qualification_dir / name))
                 for key, name in qfiles.items()}, 'jobID': args.refresh_job_id,
                 'receipt': c.asset(receipt_raw), 'originalColdReceipt': c.asset(cold_raw),
                 'observedBoundary': c.asset(bound(args, 'observed_boundary'))}
        c.renewal.validate_bundle(value, json.loads(receipt_raw)['executionHost'], qualifier)
    elif args.command == 'prepare-plan':
        cold, _, _ = io.cold_package(args.cold_source_dir, c.DEPENDENCIES['cold'])
        context = env['handoffPrep'].context_inputs({name: read(args.context_dir / name) for name in
                 ('binding.json', 'map.json', 'restoration-readback.json', 'cold-bootstrap-complete-r13.json')}, cold)
        raw = {name: read(args.native_dir / filename) for name, filename in (
            ('originalState', 'preparation-state.json'), ('originalCard', 'work-card.txt'),
            ('originalIntent', 'execution-intent.txt'), ('frozenN', 'frozen-test.ts'))}
        raw.update(originalPlan=read(args.original_plan), ownerScope=read(args.owner_scope), fixFirst=read(args.fix_first))
        c2_raw = read(args.c2_source_dir / 'source-manifest.json'); manifest = json.loads(c2_raw)
        c2_files = {'source-manifest.json': c.asset(c2_raw)}
        c2_files.update({row['path']: c.asset(read(args.c2_source_dir / row['path'])) for row in manifest['files']})
        qfiles = {'run': 'run.json', 'jobs': 'jobs.json', 'roster': 'artifact/source-roster.json',
                  'runMetadata': 'artifact/run-metadata.json', 'results': 'artifact/test-results.json',
                  'log': 'artifact/tests.log'}
        c2_bundle = {'files': c2_files, 'evidence': {key: c.asset(read(args.c2_qualification_dir / name))
                      for key, name in qfiles.items()}, 'jobID': args.c2_job_id,
                     'qualificationDescriptor': c.asset(read(args.c2_qualification_descriptor))}
        need((args.credential_renewal_bundle is None) == (args.credential_renewal_bundle_sha256 is None),
             'Renewal bundle path and actual SHA256 must be supplied together')
        renewal_bundle = (json.loads(bound(args, 'credential_renewal_bundle'))
                          if args.credential_renewal_bundle is not None else None)
        value = c.prepare_plan(raw, c2_bundle, context['mapping']['executionHost'],
                 dict(context['hashes'], coldGateSHA256=context['coldGateSHA256']),
                 args.source_manifest_sha256, modules['native_recovery_contract_r13'], qualifier, renewal_bundle)
    elif args.command == 'prepare-validation':
        value = prep.prepare_validation(*(bound(args, name) for name in ('plan_preparation', 'plan_observation', 'c6')),
                                         args.source_manifest_sha256, modules, qualifier)
    elif args.command == 'prepare-review':
        value = prep.prepare_review(bound(args, 'validation_preparation'), bound(args, 'validation_observation'),
                                     args.source_manifest_sha256, modules, qualifier)
    elif args.command == 'packet':
        raw = bound(args, 'preparation')
        prep.validate_preparation(json.loads(raw), args.source_manifest_sha256, modules, qualifier)
        value = {'schema': 'sol-native-c2-round-operation-r14', 'mode': args.mode, 'preparation': c.asset(raw)}
        if args.mode == 'admit':
            value['inspection'] = c.asset(bound(args, 'inspection'))
        elif args.mode == 'c6':
            value['observation'] = c.asset(bound(args, 'observation'))
        else:
            need(args.inspection is None and args.observation is None, 'Read-only packet cannot carry unrelated evidence')
    elif args.command == 'bind-plan':
        prepared = prep.validate_preparation(json.loads(bound(args, 'preparation')), args.source_manifest_sha256, modules, qualifier)
        value = c.bind_plan(prepared, json.loads(bound(args, 'observation')))
    else:
        value = prep.authority(bound(args, 'preparation'), bound(args, 'observation'),
                               args.source_manifest_sha256, modules, qualifier)
    need(args.out.is_absolute() and not os.path.lexists(args.out), 'Use an exclusive new local R14 output directory')
    args.out.mkdir(mode=0o700, parents=True)
    name = args.command + '.json'; raw = c.encoded(value); io.output(args.out, name, raw)
    print(json.dumps({'state': 'data-only-' + args.command, 'path': str(args.out / name),
                      'bytes': len(raw), 'sha256': sha(raw), 'nativeInputSubmitted': False}))

if __name__ == '__main__':
    main()
