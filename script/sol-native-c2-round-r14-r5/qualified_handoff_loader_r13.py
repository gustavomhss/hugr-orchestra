#!/usr/bin/env python3
"""Data-only r13 preparations or one explicit Linux native operation from a pinned packet."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import types

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def bootstrap_read(path, limit=32 * 1024 * 1024):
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
    rows = json.loads(manifest_raw)['files']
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
    for name in ('handoff_io_r13','handoff_source_r13','handoff_guard_r13','handoff_prepare_r13','handoff_runtime_r13'):
        module = types.ModuleType(name); module.__file__ = str(directory / (name + '.py'))
        sys.modules[name] = module
        exec(compile(files[name + '.py'], module.__file__, 'exec'), module.__dict__)
        loaded[name] = module
    return files, loaded

def parser():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source-dir', type=Path, default=Path(__file__).resolve().parent)
    cli.add_argument('--source-manifest-sha256', required=True)
    cli.add_argument('--cold-source-dir', type=Path,
                     default=Path('/home/runner/work/_temp/sol-native-recovery/operator/credentials-source-r13'))
    commands = cli.add_subparsers(dest='command', required=True)
    for command in ('prepare-presentation','prepare-owner','prepare-fallback','capture-presentation'):
        sub = commands.add_parser(command)
        sub.add_argument('--context-dir', required=True, type=Path)
        sub.add_argument('--out', required=True, type=Path)
        if command in ('prepare-presentation','prepare-owner'):
            sub.add_argument('--native-dir', required=True, type=Path)
            sub.add_argument('--expected-seq', required=True, type=int)
        if command == 'prepare-presentation':
            sub.add_argument('--validation-record', required=True, type=Path)
            sub.add_argument('--validation-bindings', required=True, type=Path)
            sub.add_argument('--review-record', required=True, type=Path)
        elif command == 'prepare-owner':
            sub.add_argument('--owner-scope', required=True, type=Path)
        elif command == 'prepare-fallback':
            sub.add_argument('--owner-preparation', required=True, type=Path)
            sub.add_argument('--owner-preparation-sha256', required=True)
            sub.add_argument('--observation', required=True, type=Path)
            sub.add_argument('--observation-sha256', required=True)
            sub.add_argument('--expected-seq', required=True, type=int)
        else:
            sub.add_argument('--response', required=True, type=Path)
            sub.add_argument('--response-sha256', required=True)
    sub = commands.add_parser('packet')
    sub.add_argument('--phase', required=True)
    sub.add_argument('--preparation', required=True, type=Path)
    sub.add_argument('--preparation-sha256', required=True)
    sub.add_argument('--expected-seq', type=int)
    sub.add_argument('--inspection', type=Path)
    sub.add_argument('--inspection-sha256')
    sub.add_argument('--first-dispatch', type=Path)
    sub.add_argument('--first-dispatch-sha256')
    sub.add_argument('--out', required=True, type=Path)
    sub = commands.add_parser('run')
    sub.add_argument('--packet-sha256', required=True)
    return cli

def bound_file(io, path, digest):
    need(path is not None and isinstance(digest, str) and re.fullmatch('[a-f0-9]{64}', digest),
         'Actual private evidence path and digest required')
    raw = io.regular(path)
    need(sha(raw) == digest, 'Private evidence bytes differ')
    return raw

def main():
    args = parser().parse_args()
    directory = args.source_dir
    need(directory.is_absolute() and directory.resolve(strict=True) == directory, 'Canonical package directory required')
    files, own = bootstrap(directory, args.source_manifest_sha256)
    io = own['handoff_io_r13']; source = own['handoff_source_r13']; prep = own['handoff_prepare_r13']
    runtime = own['handoff_runtime_r13']
    operator_sha = sha(files['handoff_r13.py'])
    need(sha(bootstrap_read(Path(__file__).resolve())) == operator_sha, 'Actual entrypoint source differs')
    modules = source.load_qualified(files, directory)
    if args.command == 'packet':
        prepared = bound_file(io, args.preparation, args.preparation_sha256)
        inspection = bound_file(io, args.inspection, args.inspection_sha256) if args.inspection is not None else None
        dispatch = bound_file(io, args.first_dispatch, args.first_dispatch_sha256) if args.first_dispatch is not None else None
        value = prep.packet(args.phase, prepared, args.expected_seq, inspection, dispatch)
        name = args.phase + '-packet.private.json'
    else:
        cold, cold_files, _ = io.cold_package(args.cold_source_dir, source.COLD_MANIFEST)
        if args.command == 'run':
            need(sys.platform.startswith('linux') and args.cold_source_dir == runtime.ROOT / 'operator/credentials-source-r13',
                 'Operational mode requires the actual Linux installation')
            raw = sys.stdin.buffer.read(32 * 1024 * 1024 + 1)
            need(len(raw) <= 32 * 1024 * 1024 and sha(raw) == args.packet_sha256, 'Exact bounded operation packet required')
            packet = json.loads(raw)
            _, prepared = prep.unpack(packet, 'preparation')
            hashes = {key: prepared['r13Provenance'][key] for key in prep.CONTEXT_FILES.values()}
            context = cold.read_context(hashes, cold_files['source-proof-v9.json'])
            proof = cold.completed_evidence(context['binding'], context['mapping'], context['restoration'],
                source_manifest_sha=source.COLD_MANIFEST, hashes=hashes)
            context['coldGateSHA256'] = proof['gateSHA256']
            value = runtime.execute(packet, context, cold, modules, files, args.source_manifest_sha256, operator_sha)
            print(json.dumps(value, ensure_ascii=False, allow_nan=False))
            if value.get('state') in ('response-uncertain','attempted'):
                raise SystemExit('Native outcome uncertain; observe actual history without another POST')
            return
        context_raw = {name: io.regular(args.context_dir / name) for name in
                       (*prep.CONTEXT_FILES, 'cold-bootstrap-complete-r13.json')}
        context = prep.context_inputs(context_raw, cold)
        args.out.mkdir(mode=0o700, exist_ok=True)
        if args.command == 'prepare-presentation':
            value = prep.prepare_presentation(args.native_dir, args.out, args.validation_record,
                args.validation_bindings, args.review_record, context, modules, files,
                args.source_manifest_sha256, operator_sha, args.expected_seq)
            name = 'prepared-presentation-r13.json'
        elif args.command == 'prepare-owner':
            support = modules['execution_support_v11']
            raws = {name: io.regular(args.native_dir / name) for name in (*support.INPUT_FILES, 'frozen-test.ts')}
            value = prep.owner_from_raws(raws, io.regular(args.owner_scope), context, modules, files,
                args.source_manifest_sha256, operator_sha, args.expected_seq)
            name = 'prepared-reply.json'
        elif args.command == 'prepare-fallback':
            value = prep.prepare_fallback(
                bound_file(io, args.owner_preparation, args.owner_preparation_sha256),
                bound_file(io, args.observation, args.observation_sha256),
                args.expected_seq, context, modules, files, args.source_manifest_sha256, operator_sha)
            name = 'prepared-first-task-r13.json'
        else:
            raw = bound_file(io, args.response, args.response_sha256); value = json.loads(raw)
            expected = prep.provenance(context, modules, files, args.source_manifest_sha256, operator_sha)
            prep.check_provenance(value['r13Provenance'], expected, True)
            prep.check_provenance(value['report']['r13Provenance'], expected, True)
            report = value['report']
            need(value['executionHost'] == context['mapping']['executionHost']
                 and report['presentationEventID'] == value['presentation']['id']
                 and sha(value['rendered'].encode()) == report['renderedSHA256']
                 and all(report.get(k) is True for k in ('completedToolVisible','verbatimFinalSameTurn',
                                                       'ownerFirstReplyPending','noExecutionAuthority')),
                 'Actual verified native handoff response required')
            for name, data in (('native-presentation.json', io.encoded(value['presentation'])),
                               ('presentation-handoff-readback.json', io.encoded(report)),
                               ('presentation-rendered.txt', value['rendered'].encode())):
                io.output(args.out, name, data)
            print(json.dumps({'phase':'presentation-captured','responseSHA256':sha(raw),
                'presentationEventID':value['presentation']['id'],'terminalSequence':report['terminalSequence']}))
            return
    args.out.mkdir(mode=0o700, exist_ok=True)
    raw = io.encoded(value); io.output(args.out, name, raw)
    print(json.dumps({'phase':args.command,'path':str(args.out / name),'bytes':len(raw),
                      'sha256':sha(raw),'nativeInputCreated':False,'nativeVerdictCreated':False}))

if __name__ == '__main__':
    main()
