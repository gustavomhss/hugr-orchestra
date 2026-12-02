#!/usr/bin/env python3
"""Pinned data preparation, Linux native tail phases and the existing delegated Mac C signer."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import types

HANDOFF_MANIFEST = '5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be'
HANDOFF_OPERATOR = '71dbf96f1794bbfd294b8faa24c30b9baf00250e5dc5976dbae32fee3814d9af'
ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
OWNER_BASE = Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state')

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def regular(path, limit=32 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical source/evidence required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
             and 0 <= before.st_size <= limit, 'Bounded owner regular source/evidence required')
        raw = stream.read(limit + 1); after = os.fstat(stream.fileno())
    need(len(raw) == before.st_size and all(getattr(before, k) == getattr(after, k) for k in
         ('st_dev','st_ino','st_size','st_mode','st_mtime_ns','st_ctime_ns')), 'Source/evidence changed during read')
    return raw

def verified_package(directory, expected, schema):
    directory = Path(directory)
    need(directory.is_absolute() and directory.resolve(strict=True) == directory
         and re.fullmatch('[a-f0-9]{64}', expected), 'Exact physical package and manifest pin required')
    raw = regular(directory / 'source-manifest.json')
    need(sha(raw) == expected, 'Source manifest changed')
    manifest = json.loads(raw); rows = manifest['files']
    need(manifest.get('schema') == schema and rows and len(rows) == len({r['path'] for r in rows}),
         'Source manifest schema/roster differs')
    files = {}
    for row in rows:
        relative = PurePosixPath(row['path'])
        need(not relative.is_absolute() and '..' not in relative.parts and str(relative) == row['path']
             and row['path'] != 'source-manifest.json', 'Unsafe source path')
        data = regular(directory / row['path'])
        need(len(data) == row['bytes'] and sha(data) == row['sha256'], 'Source member differs: ' + row['path'])
        files[row['path']] = data
    return files, manifest

def module_from_bytes(name, raw, path):
    module = types.ModuleType(name); module.__file__ = str(path)
    sys.modules[name] = module
    try:
        exec(compile(raw, str(path), 'exec'), module.__dict__)
    except BaseException:
        sys.modules.pop(name, None)
        raise
    return module

def bootstrap(directory, expected, handoff_directory):
    files, manifest = verified_package(directory, expected, 'sol-v11-tail-r13-source-package')
    need(manifest.get('entrypoint') == 'tail_r13.py', 'Wrong tail entrypoint')
    own = {}
    for name in ('tail_source_r13','tail_prepare_r13','tail_runtime_r13'):
        own[name] = module_from_bytes(name, files[name + '.py'], directory / (name + '.py'))
    hf, hm = verified_package(handoff_directory, HANDOFF_MANIFEST, 'sol-v11-handoff-r13-source-package')
    need(sha(hf['handoff_r13.py']) == HANDOFF_OPERATOR and hm['testCount'] == 47, 'Qualified handoff source differs')
    handoff_own = {}
    for name in ('handoff_io_r13','handoff_source_r13','handoff_guard_r13','handoff_prepare_r13','handoff_runtime_r13'):
        handoff_own[name] = module_from_bytes(name, hf[name + '.py'], handoff_directory / (name + '.py'))
    handoff = {key: handoff_own['handoff_' + key + '_r13'] for key in ('io','source','guard','prepare','runtime')}
    handoff['prep'] = handoff.pop('prepare')
    handoff['files'] = hf
    handoff['modules'] = handoff['source'].load_qualified(hf, handoff_directory)
    modules = own['tail_source_r13'].load_qualified(files, directory, handoff)
    return files, manifest, own, handoff, modules

def parser():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source-dir', type=Path, default=Path(__file__).resolve().parent)
    cli.add_argument('--source-manifest-sha256', required=True)
    cli.add_argument('--handoff-source-dir', type=Path, default=ROOT / 'operator/handoff-source-r13')
    cli.add_argument('--cold-source-dir', type=Path, default=ROOT / 'operator/credentials-source-r13')
    sub = cli.add_subparsers(dest='command', required=True)
    for name in ('prepare-candidate','prepare-code','prepare-continuation'):
        item = sub.add_parser(name)
        item.add_argument('--context-dir', required=True, type=Path)
        item.add_argument('--out', required=True, type=Path)
        if name == 'prepare-candidate':
            for field in ('owner-preparation','first-dispatch','held'):
                item.add_argument('--' + field, required=True, type=Path)
                item.add_argument('--' + field + '-sha256', required=True)
        else:
            item.add_argument('--prior-preparation', required=True, type=Path)
            item.add_argument('--prior-preparation-sha256', required=True)
            field = 'publication-result' if name == 'prepare-code' else 'code-observation-result'
            item.add_argument('--' + field, required=True, type=Path)
            item.add_argument('--' + field + '-sha256', required=True)
    item = sub.add_parser('packet')
    item.add_argument('--phase', required=True)
    item.add_argument('--preparation', required=True, type=Path)
    item.add_argument('--preparation-sha256', required=True)
    item.add_argument('--expected-seq', type=int)
    for name in ('official-run','official-job','official-attempt'):
        item.add_argument('--' + name, type=int)
    item.add_argument('--out', required=True, type=Path)
    for command in ('run','custody'):
        item = sub.add_parser(command)
        item.add_argument('--packet-sha256', required=True)
    item = sub.add_parser('capture')
    item.add_argument('--context-dir', required=True, type=Path)
    item.add_argument('--preparation', required=True, type=Path)
    item.add_argument('--preparation-sha256', required=True)
    item.add_argument('--response', required=True, type=Path)
    item.add_argument('--response-sha256', required=True)
    item.add_argument('--out', required=True, type=Path)
    item = sub.add_parser('sign-c')
    item.add_argument('--context-dir', required=True, type=Path)
    item.add_argument('--preparation', required=True, type=Path)
    item.add_argument('--preparation-sha256', required=True)
    item.add_argument('--request', required=True, type=Path)
    item.add_argument('--request-sha256', required=True)
    item.add_argument('--out', required=True, type=Path)
    return cli

def bound(path, expected):
    need(isinstance(expected, str) and re.fullmatch('[a-f0-9]{64}', expected), 'Explicit evidence digest required')
    raw = regular(path)
    need(sha(raw) == expected, 'Selected evidence bytes differ')
    return raw

def offline_context(directory, cold, handoff):
    raws = {name: regular(directory / name) for name in
            (*handoff['prep'].CONTEXT_FILES, 'cold-bootstrap-complete-r13.json')}
    return handoff['prep'].context_inputs(raws, cold)

def live_context(prepared, cold, cold_files, handoff):
    hashes = {key: prepared['r13Provenance'][key] for key in handoff['prep'].CONTEXT_FILES.values()}
    context = cold.read_context(hashes, cold_files['source-proof-v9.json'])
    proof = cold.completed_evidence(context['binding'], context['mapping'], context['restoration'],
        source_manifest_sha=handoff['source'].COLD_MANIFEST, hashes=hashes)
    context['coldGateSHA256'] = proof['gateSHA256']
    return context

def read_frame(stream, expected):
    """One binary line followed, only for publish, by the external signer response."""
    raw = stream.readline(48 * 1024 * 1024 + 1)
    need(raw.endswith(b'\n') and len(raw) <= 48 * 1024 * 1024, 'Bounded one-line tail frame required')
    value = json.loads(raw)
    need(isinstance(value, dict) and {'packetB64'} <= set(value) <= {'packetB64','ownerGithubToken'},
         'Tail frame fields differ')
    packet_raw = base64.b64decode(value['packetB64'], validate=True)
    need(len(packet_raw) <= 32 * 1024 * 1024 and sha(packet_raw) == expected, 'Exact operation packet digest required')
    return json.loads(packet_raw), value.get('ownerGithubToken')

def capture(args, prepared, context, handoff, modules, files, manifest_sha, operator_sha, prep):
    raw = bound(args.response, args.response_sha256); response = json.loads(raw)
    need(response.get('schema') == 'sol-v11-tail-r13-operation-result' and response.get('phase') in prep.PHASES,
         'Actual tail operation result required')
    proof = prepared['r13Provenance']
    prep.check_provenance(response['r13Provenance'], proof, executed=True)
    phase = response['phase']; observation = response['observation']
    need(response['r13Provenance']['phase'] == phase
         and response['observationSHA256'] == sha(prep.encoded(observation)), 'Observed phase/data hash differs')
    args.out.mkdir(mode=0o700, exist_ok=True)
    output = handoff['io'].output
    output(args.out, phase + '-operation-result.private.json', raw)
    names = {'c-attest':'candidate-diagnostic-attestation.json',
             'c-gates':'candidate-hosted-gates-readback.json',
             'c-official':'candidate-c-official-run-readback.json',
             'c-official-readback':'candidate-c-official-run-readback.json',
             'c-publish':'candidate-c-publication-readback.json',
             'code-admit':'code-review-admission-readback.json',
             'code-observe':'code-review-observation.json',
             'continuation-admit':'task-continuation-admission-readback.json',
             'continuation-observe':'task-continuation-observation.json'}
    if phase.startswith('c-'):
        need(observation.get('kind') == 'sol-c-phase-result-v1' and observation.get('phase') == phase[2:],
             'Qualified C operation result differs')
        retained = observation['result']
    else:
        retained = observation
    output(args.out, names[phase], prep.encoded(retained))
    sidecar_name = 'task-continuation-r13-provenance.json' if phase == 'continuation-observe' else phase + '-r13-provenance.json'
    output(args.out, sidecar_name, prep.encoded(response['r13Provenance']))
    if phase == 'continuation-observe' and observation.get('completeObserved'):
        _, held = prep.unpack(prepared['links'], 'heldObservation')
        own_links = __import__('tail_runtime_r13').completion_links(observation, held)
        need(response.get('operatorAccepted') is True and response.get('nativeToolLinks') == own_links,
             'Native completion ToolBase linkage was not accepted')
        completion = modules['task_continuation_v11'].completion_record(observation)
        need(response.get('completionRecord') == completion
             and response.get('completionRecordSHA256') == sha(prep.encoded(completion))
             and response['r13Provenance']['completionObservationSHA256'] == sha(prep.encoded(observation))
             and response['r13Provenance']['completionRecordSHA256'] == sha(prep.encoded(completion)),
             'Pure completion projection or sidecar digest differs')
        output(args.out, 'native-task-continuation-complete.json', prep.encoded(completion))
    need(response.get('operatorAccepted') is True, 'Retained rejected operation; inspect its actual observation')
    return {'phase': phase, 'responseSHA256': sha(raw), 'observationFile': names[phase],
            'nativeVerdictCreated': False, 'completionObserved': bool(observation.get('completeObserved'))}

def sign_c(args, prepared, handoff, modules, files, context, source):
    need(sys.platform == 'darwin' and prepared['kind'] == 'candidate',
         'Existing delegated owner signer runs only on its original Mac candidate preparation')
    need(args.out.is_absolute() and args.out.resolve(strict=True) == args.out, 'Canonical retained C evidence directory required')
    request = json.loads(bound(args.request, args.request_sha256))
    held_raw, held = __import__('tail_prepare_r13').unpack(prepared['links'], 'heldObservation')
    # Verify the same public artifacts used by the existing signer before it may
    # open the original private key. No key or token enters any prepared packet.
    original = files['qualified/candidate-c-v11.py'].decode()
    namespace = {'__name__': 'qualified_owner_c_signer', 'Path': Path, 'BASE': OWNER_BASE,
                 'PUBLIC_CONFIG': modules['candidate_c_v11'].PUBLIC_CONFIG,
                 'CASE': handoff['source'].literal(original, 'CASE'), 'need': need, 'sha': sha,
                 'base64': base64, 'json': json, 'os': os, 'stat': stat, 'subprocess': subprocess}
    for name in ('json_file','save_exact'):
        exec(compile(handoff['source'].definition(original, name), '<qualified-owner-signing-helper>', 'exec'), namespace)
    function = handoff['source'].bind_function(source.signing_function(files, handoff), namespace, 'sign_request')
    return function(request, args, held, sha(held_raw), source.current_host(context['mapping']['executionHost'], prepared['state']))

def main():
    args = parser().parse_args()
    files, manifest, own, handoff, modules = bootstrap(args.source_dir, args.source_manifest_sha256, args.handoff_source_dir)
    source = own['tail_source_r13']; prep = own['tail_prepare_r13']; runtime = own['tail_runtime_r13']
    operator_sha = sha(files['tail_r13.py'])
    need(sha(regular(Path(__file__).resolve())) == operator_sha, 'Actual tail entrypoint differs')
    if args.command == 'custody':
        need(sys.platform.startswith('linux') and args.source_dir == ROOT / 'operator/tail-source-r13',
             'Candidate custody command requires the actual Linux installation')
        need(sha(regular(runtime.CUSTODY)) == source.CUSTODY_SHA, 'Existing hosted custody helper differs')
        need(not (ROOT / 'hosted-review-receipts/.workflow-custody.lock').exists(),
             'Existing custody is occupied; no successor/reset is performed')
        command = ['/bin/bash', 'bash', str(runtime.CUSTODY), str(ROOT / 'hosted-review-receipts'), str(runtime.CASE),
                   '--', sys.executable, str(Path(__file__).resolve()), '--source-dir', str(args.source_dir),
                   '--source-manifest-sha256', args.source_manifest_sha256,
                   '--handoff-source-dir', str(args.handoff_source_dir), '--cold-source-dir', str(args.cold_source_dir),
                   'run', '--packet-sha256', args.packet_sha256]
        os.execv(command[0], command[1:])
        raise AssertionError('execv returned')
    if args.command == 'packet':
        raw = bound(args.preparation, args.preparation_sha256)
        official_values = (args.official_run, args.official_job, args.official_attempt)
        official = dict(zip(('runID','jobID','attempt'), official_values)) if any(v is not None for v in official_values) else None
        value = prep.packet(args.phase, raw, args.expected_seq, official=official)
        name = args.phase + '-packet.private.json'
    else:
        cold, cold_files, _ = handoff['io'].cold_package(args.cold_source_dir, handoff['source'].COLD_MANIFEST)
        if args.command == 'run':
            need(sys.platform.startswith('linux') and args.source_dir == ROOT / 'operator/tail-source-r13'
                 and args.handoff_source_dir == ROOT / 'operator/handoff-source-r13'
                 and args.cold_source_dir == ROOT / 'operator/credentials-source-r13',
                 'Operational phases require the exact installed Linux source directories')
            packet, token = read_frame(sys.stdin.buffer, args.packet_sha256)
            _, prepared = prep.unpack(packet, 'preparation')
            context = live_context(prepared, cold, cold_files, handoff)
            result = runtime.execute(packet, context, cold, handoff, modules, files,
                args.source_manifest_sha256, operator_sha, owner_token=token,
                signing_stream=sys.stdin, output_stream=sys.stdout)
            print(json.dumps(result, ensure_ascii=False, allow_nan=False))
            if not result['operatorAccepted'] or result['observation'].get('state') in ('attempted','response-uncertain'):
                raise SystemExit('Retain actual observation; uncertain/invalid result never permits an automatic retry')
            return
        context = offline_context(args.context_dir, cold, handoff)
        if args.command in ('capture','sign-c'):
            raw = bound(args.preparation, args.preparation_sha256)
            prepared = prep.validate(json.loads(raw), context, handoff, modules, files,
                                     args.source_manifest_sha256, operator_sha)
            if args.command == 'capture':
                result = capture(args, prepared, context, handoff, modules, files,
                                 args.source_manifest_sha256, operator_sha, prep)
            else:
                result = sign_c(args, prepared, handoff, modules, files, context, source)
            print(json.dumps(result, ensure_ascii=False, allow_nan=False))
            return
        kind = args.command.removeprefix('prepare-')
        if kind == 'candidate':
            links = {key: prep.descriptor(bound(path, digest)) for key, path, digest in (
                ('ownerPreparation', args.owner_preparation, args.owner_preparation_sha256),
                ('firstDispatch', args.first_dispatch, args.first_dispatch_sha256),
                ('heldObservation', args.held, args.held_sha256))}
        else:
            prior_raw = bound(args.prior_preparation, args.prior_preparation_sha256)
            prior = prep.validate(json.loads(prior_raw), context, handoff, modules, files,
                                  args.source_manifest_sha256, operator_sha)
            need(prior['kind'] == ('candidate' if kind == 'code' else 'code'), 'Previous preparation phase differs')
            links = dict(prior['links'])
            if kind == 'code':
                links['publicationResult'] = prep.descriptor(bound(args.publication_result, args.publication_result_sha256))
            else:
                links['codeObservationResult'] = prep.descriptor(bound(args.code_observation_result, args.code_observation_result_sha256))
        value = prep.build(kind, links, context, handoff, modules, files, args.source_manifest_sha256, operator_sha)
        name = 'prepared-' + kind + '-r13.json'
    args.out.mkdir(mode=0o700, exist_ok=True)
    raw = prep.encoded(value); handoff['io'].output(args.out, name, raw)
    print(json.dumps({'phase': args.command, 'path': str(args.out / name), 'bytes': len(raw), 'sha256': sha(raw),
                      'nativeInputSubmitted': False, 'nativeVerdictCreated': False}))

if __name__ == '__main__':
    main()
