#!/usr/bin/env python3
"""Current R14 handoff preparation and bounded Linux operation from qualified exact evidence."""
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

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def bootstrap_read(path, limit=128 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical source required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
             and 0 <= before.st_size <= limit, 'Bounded owner source required')
        raw = stream.read(limit + 1); after = os.fstat(stream.fileno())
    need(all(getattr(before, k) == getattr(after, k) for k in
             ('st_dev','st_ino','st_size','st_mode','st_mtime_ns','st_ctime_ns')) and len(raw) == before.st_size,
         'Source changed during read')
    return raw

def bootstrap(directory, expected):
    need(re.fullmatch('[a-f0-9]{64}', expected), 'Exact reviewed source manifest pin required')
    manifest_raw = bootstrap_read(directory / 'source-manifest.json')
    need(sha(manifest_raw) == expected, 'Handoff package manifest differs')
    manifest = json.loads(manifest_raw)
    need(manifest['schema'] == 'sol-native-handoff-source-r14' and manifest['entrypoint'] == 'handoff_r14.py',
         'Current qualified Handoff entrypoint identity differs')
    rows = manifest['files']
    need(len(rows) == len({row['path'] for row in rows}), 'Duplicate source member')
    files = {}
    for row in rows:
        relative = PurePosixPath(row['path'])
        need(not relative.is_absolute() and '..' not in relative.parts and str(relative) == row['path'],
             'Unsafe source member')
        raw = bootstrap_read(directory / row['path'])
        need(len(raw) == row['bytes'] and sha(raw) == row['sha256'], 'Handoff source member changed')
        files[row['path']] = raw
    loaded = {}
    for name in ('handoff_authority_r14','handoff_io_r13','handoff_source_r13','handoff_guard_r13','handoff_prepare_r13','handoff_runtime_r13'):
        module = types.ModuleType(name); module.__file__ = str(directory / (name + '.py'))
        sys.modules[name] = module
        exec(compile(files[name + '.py'], module.__file__, 'exec'), module.__dict__)
        loaded[name] = module
    return files, loaded


def tail_bridge(directory, manifest_sha, authority_bundle, context):
    """New isolated facades; no qualified historical module globals are changed."""
    files, own = bootstrap(Path(directory), manifest_sha)
    source = own['handoff_source_r13']; prep = own['handoff_prepare_r13']
    authority = own['handoff_authority_r14']
    modules = source.load_qualified(files, Path(directory))
    operator_sha = sha(files['handoff_r14.py'])
    prep.provenance(context, modules, files, manifest_sha, operator_sha, authority_bundle)
    prepared_facade = types.SimpleNamespace(**vars(prep))
    prepared_facade.provenance = lambda context, modules, files, manifest_sha, operator_sha: prep.provenance(
        context, modules, files, manifest_sha, operator_sha, authority_bundle)
    source_facade = types.SimpleNamespace(**vars(source))
    source_facade.evidence_program = lambda modules, host, state, include_c6=True, **options: source.evidence_program(
        modules, host, state, include_c6, authority_bundle=authority_bundle, files=files, **options)
    return {'files': files, 'source': source_facade, 'modules': modules, 'prep': prepared_facade,
            'runtime': own['handoff_runtime_r13'], 'guard': own['handoff_guard_r13'], 'io': own['handoff_io_r13'],
            'authority': authority, 'activeReviewPath': authority.ACTIVE_REVIEW_PATH,
            'currentSourceDirectory': authority.CURRENT_SOURCE_DIRECTORY,
            'report_readback': lambda state, observed, bundle: authority.report_readback(
                state, observed, bundle, files, modules)}

def bound_file(io, path, digest):
    need(path is not None and isinstance(digest, str) and re.fullmatch('[a-f0-9]{64}', digest),
         'Actual private evidence path and digest required')
    raw = io.regular(path)
    need(sha(raw) == digest, 'Private evidence bytes differ')
    return raw

def prepare_authority_bundle(authority_raw, qualification_raws, job_id, attempts_raw, authority, files, modules):
    need(set(qualification_raws) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'}
         and set(attempts_raw) == {'plan', 'validation', 'review'}, 'Complete acquired qualification and attempts required')
    value = {'schema': authority.BUNDLE_SCHEMA, 'authority': authority.asset(authority_raw),
             'qualification': {'jobID': job_id,
                 'evidence': {name: authority.asset(raw) for name, raw in qualification_raws.items()}},
             'phaseAttempts': {name: authority.asset(raw) for name, raw in attempts_raw.items()}}
    authority.validate(value, files, modules)
    return value

def parser():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source-dir', type=Path, default=Path(__file__).resolve().parent)
    cli.add_argument('--source-manifest-sha256', required=True)
    cli.add_argument('--cold-source-dir', type=Path,
        default=Path('/home/runner/work/_temp/sol-native-recovery/operator/credentials-source-r13'))
    commands = cli.add_subparsers(dest='command', required=True)
    def bound(sub, name, required=True):
        sub.add_argument('--' + name, type=Path, required=required)
        sub.add_argument('--' + name + '-sha256', required=required)
    sub = commands.add_parser('prepare-authority')
    bound(sub, 'authority')
    for name in ('plan-attempt', 'validation-attempt', 'review-attempt'):
        bound(sub, name)
    sub.add_argument('--qualification-dir', type=Path, required=True)
    sub.add_argument('--qualification-job-id', type=int, required=True)
    sub.add_argument('--out', type=Path, required=True)
    for command in ('prepare-presentation', 'prepare-owner', 'prepare-fallback', 'capture-presentation'):
        sub = commands.add_parser(command)
        sub.add_argument('--context-dir', type=Path, required=True)
        sub.add_argument('--out', type=Path, required=True)
        if command != 'prepare-fallback':
            bound(sub, 'authority-bundle')
        if command in ('prepare-presentation', 'prepare-owner', 'prepare-fallback'):
            sub.add_argument('--expected-seq', type=int, required=True)
        if command == 'prepare-owner':
            sub.add_argument('--native-dir', type=Path, required=True)
            sub.add_argument('--owner-scope', type=Path, required=True)
        elif command == 'prepare-fallback':
            bound(sub, 'owner-preparation'); bound(sub, 'observation')
        elif command == 'capture-presentation':
            bound(sub, 'response')
    sub = commands.add_parser('packet')
    sub.add_argument('--phase', required=True)
    bound(sub, 'preparation')
    sub.add_argument('--expected-seq', type=int)
    bound(sub, 'inspection', required=False); bound(sub, 'first-dispatch', required=False)
    sub.add_argument('--out', type=Path, required=True)
    sub = commands.add_parser('run'); sub.add_argument('--packet-sha256', required=True)
    return cli

def main():
    os.umask(0o077)
    args = parser().parse_args(); directory = args.source_dir
    need(directory.is_absolute() and directory.resolve(strict=True) == directory, 'Canonical package directory required')
    files, own = bootstrap(directory, args.source_manifest_sha256)
    io = own['handoff_io_r13']; source = own['handoff_source_r13']; prep = own['handoff_prepare_r13']
    runtime = own['handoff_runtime_r13']; authority = own['handoff_authority_r14']
    operator_sha = sha(files['handoff_r14.py'])
    need(sha(bootstrap_read(Path(__file__).resolve())) == operator_sha, 'Running qualified entrypoint differs')
    modules = source.load_qualified(files, directory)
    def read_arg(name):
        return bound_file(io, getattr(args, name), getattr(args, name + '_sha256'))
    if args.command == 'prepare-authority':
        names = {'run': 'run.json', 'jobs': 'jobs.json', 'roster': 'artifact/source-roster.json',
                 'runMetadata': 'artifact/run-metadata.json', 'results': 'artifact/test-results.json',
                 'log': 'artifact/tests.log'}
        value = prepare_authority_bundle(read_arg('authority'),
            {name: io.regular(args.qualification_dir / filename) for name, filename in names.items()},
            args.qualification_job_id, {phase: read_arg(phase + '_attempt') for phase in ('plan','validation','review')},
            authority, files, modules)
        name = 'r14-authority-bundle.json'
    elif args.command == 'packet':
        prepared = read_arg('preparation')
        inspection = read_arg('inspection') if args.inspection is not None else None
        dispatch = read_arg('first_dispatch') if args.first_dispatch is not None else None
        value = prep.packet(args.phase, prepared, args.expected_seq, inspection, dispatch)
        name = args.phase + '-packet.private.json'
    else:
        cold, cold_files, _ = io.cold_package(args.cold_source_dir, source.COLD_MANIFEST)
        if args.command == 'run':
            need(sys.platform.startswith('linux')
                 and directory == runtime.ROOT / 'operator/handoff-source-r14-r5'
                 and args.cold_source_dir == runtime.ROOT / 'operator/credentials-source-r13',
                 'Operational mode requires the actual canonical R14 Linux installation')
            raw = sys.stdin.buffer.read(128 * 1024 * 1024 + 1)
            need(len(raw) <= 128 * 1024 * 1024 and sha(raw) == args.packet_sha256, 'Exact bounded operation packet required')
            packet = json.loads(raw); _, prepared = prep.unpack(packet, 'preparation')
            hashes = {key: prepared['r13Provenance'][key] for key in prep.CONTEXT_FILES.values()}
            context = cold.read_context(hashes, cold_files['source-proof-v9.json'])
            proof = cold.completed_evidence(context['binding'], context['mapping'], context['restoration'],
                                           source_manifest_sha=source.COLD_MANIFEST, hashes=hashes)
            context['coldGateSHA256'] = proof['gateSHA256']
            value = runtime.execute(packet, context, cold, modules, files, args.source_manifest_sha256, operator_sha)
            print(json.dumps(value, ensure_ascii=False, allow_nan=False))
            if value.get('state') in ('response-uncertain', 'attempted'):
                raise SystemExit('Native outcome uncertain; observe actual history without another POST')
            return
        context = prep.context_inputs({name: io.regular(args.context_dir / name) for name in
            (*prep.CONTEXT_FILES, 'cold-bootstrap-complete-r13.json')}, cold)
        args.out.mkdir(mode=0o700, exist_ok=True)
        if args.command != 'prepare-fallback':
            bundle_raw = read_arg('authority_bundle'); bundle = json.loads(bundle_raw)
        if args.command == 'prepare-presentation':
            value = prep.prepare_presentation(bundle_raw, args.out, context, modules, files,
                                              args.source_manifest_sha256, operator_sha, args.expected_seq)
            name = 'prepared-presentation-r14.json'
        elif args.command == 'prepare-owner':
            raws = {name: io.regular(args.native_dir / name) for name in
                    (*modules['execution_support_v11'].INPUT_FILES, 'frozen-test.ts')}
            value = prep.owner_from_raws(raws, io.regular(args.owner_scope), context, modules, files,
                                         args.source_manifest_sha256, operator_sha, args.expected_seq, bundle)
            name = 'prepared-reply.json'
        elif args.command == 'prepare-fallback':
            value = prep.prepare_fallback(read_arg('owner_preparation'), read_arg('observation'), args.expected_seq,
                                          context, modules, files, args.source_manifest_sha256, operator_sha)
            name = 'prepared-first-task-r14.json'
        else:
            raw = read_arg('response'); value = json.loads(raw)
            expected = prep.provenance(context, modules, files, args.source_manifest_sha256, operator_sha, bundle)
            prep.check_provenance(value['r13Provenance'], expected, True)
            prep.check_provenance(value['report']['r13Provenance'], expected, True)
            report = value['report']
            need(value['executionHost'] == context['mapping']['executionHost']
                 and report['presentationEventID'] == value['presentation']['id']
                 and sha(value['rendered'].encode()) == report['renderedSHA256']
                 and value['r14AuthoritySHA256'] == report['r14AuthoritySHA256'] == expected['r14Authority']['authoritySHA256']
                 and value['r14AuthorityBundleSHA256'] == report['r14AuthorityBundleSHA256'] == expected['r14Authority']['bundleSHA256']
                 and all(report.get(k) is True for k in ('completedToolVisible','verbatimFinalSameTurn',
                                                        'ownerFirstReplyPending','noExecutionAuthority')),
                 'Actual verified current native handoff response required')
            for filename, data in (('native-presentation.json', io.encoded(value['presentation'])),
                                   ('presentation-handoff-readback.json', io.encoded(report)),
                                   ('presentation-rendered.txt', value['rendered'].encode())):
                io.output(args.out, filename, data)
            print(json.dumps({'phase': 'presentation-captured', 'responseSHA256': sha(raw),
                'presentationEventID': value['presentation']['id'], 'terminalSequence': report['terminalSequence']}))
            return
    args.out.mkdir(mode=0o700, exist_ok=True)
    raw = authority.encoded(value); io.output(args.out, name, raw)
    print(json.dumps({'phase': args.command, 'path': str(args.out / name), 'bytes': len(raw), 'sha256': sha(raw),
                      'nativeInputCreated': False, 'nativeVerdictCreated': False}))

if __name__ == '__main__':
    main()
