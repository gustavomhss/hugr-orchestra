#!/usr/bin/env python3
"""Prepare, stage a retained original index copy, or observe through a qualified stat-only epoch."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys

sys.dont_write_bytecode = True
import native_recovery_r13 as native
import index_stat_epoch_r13 as epoch

ORIGINAL_BOOTSTRAP_SHA256 = '8f88a3073fce9499814967c2fefc263affd61b6eebb2d9fc6843da5d9551d08a'
ORIGINAL_CLIENT_SHA256 = '213cde9732136613df2de3810f0d815a36b971e67748acd4d025e77f11a754d2'
ORIGINAL_CONTRACT_SHA256 = '1926983315adc13ab57f560c82601070de4b440d935a2a3d2c2d43b0e19983f3'
ORIGINAL_REMOTE_SHA256 = '8a449a9897716133670d0704a84b078e50b6f5a381d4e28ddae6aa60d51a8035'
ORIGINAL_VIEW_SHA256 = '9a17b0fe51da7b5a3606d8feb9bcae4ffbf0a009f4858c494b5d7f11f2e9ba68'
ORIGINAL_FILES = {
    'native_recovery_r13.py': ORIGINAL_CLIENT_SHA256,
    'native_recovery_contract_r13.py': ORIGINAL_CONTRACT_SHA256,
    'native_recovery_remote_r13.py': ORIGINAL_REMOTE_SHA256,
    'historical_readonly_view_r13.py': ORIGINAL_VIEW_SHA256,
}

def adapter_value(bundle, manifest_sha, helper_raw):
    return {'schema': 'sol-native-review-observation-adapter-r13-r3',
        'sourceManifestSHA256': manifest_sha, 'entrypoint': 'native_observer_r13.py',
        'nativeAdmissionSourceManifestSHA256': epoch.NATIVE_MANIFEST,
        'nativeClientSHA256': ORIGINAL_CLIENT_SHA256, 'contractSHA256': ORIGINAL_CONTRACT_SHA256,
        'remoteSHA256': ORIGINAL_REMOTE_SHA256, 'viewHelperSHA256': ORIGINAL_VIEW_SHA256,
        'indexEpochHelperSHA256': epoch.sha(helper_raw), 'restoreHelperSHA256': epoch.RESTORE_HELPER_SHA256,
        'nativeOperationSHA256': bundle['operationSHA256'], 'nativeRequestSHA256': epoch.REQUEST_SHA256,
        'originalIndexSHA256': epoch.ORIGINAL_SHA256, 'observedIndexSHA256': epoch.OBSERVED_SHA256,
        'normalizedIndexSHA256': epoch.NORMALIZED_SHA256, 'evidence': dict(epoch.EVIDENCE),
        'admissionAllowed': False, 'canonicalIndexWritesAllowed': False}

def replace_once(source, anchor, replacement):
    epoch.need(source.count(anchor) == 1, 'Exactly one original observer-bootstrap anchor required')
    return source.replace(anchor, replacement, 1)

def remote_bootstrap(source):
    epoch.need(epoch.sha(source.encode()) == ORIGINAL_BOOTSTRAP_SHA256,
               'The exact qualified NativeR2 bootstrap is required')
    anchor = "payload = bundle['payload']\n"
    replacement = """observation_sources = pack(bundle['observationSources'])
for name in ('native_recovery_r13.py', 'native_recovery_contract_r13.py',
             'native_recovery_remote_r13.py', 'historical_readonly_view_r13.py'):
    if observation_sources[name] != native_sources[name]:
        raise SystemExit('Original NativeR2 dependency changed')
load_module('native_recovery_r13', native_sources['native_recovery_r13.py'])
index_epoch = load_module('index_stat_epoch_r13', observation_sources['index_stat_epoch_r13.py'])
observer_client = load_module('native_observer_r13', observation_sources['native_observer_r13.py'])
observer_manifest = bundle['observationSources']['manifestSHA256']
observer_adapter = observer_client.adapter_value(bundle, observer_manifest, observation_sources['index_stat_epoch_r13.py'])
if bundle['observationAdapter'] != observer_adapter or bundle['observerPhase'] not in ('stage', 'observe'):
    raise SystemExit('Qualified readonly observation attribution differs')
payload = bundle['payload']
if payload['phase'] != 'observe' or payload['nativeManifestSHA256'] != index_epoch.NATIVE_MANIFEST or payload['requestSHA256'] != index_epoch.REQUEST_SHA256:
    raise SystemExit('Only observation of the original NativeR2 admission is permitted')
"""
    changed = replace_once(source, anchor, replacement)
    anchor = "historical_view = native_view.ensure_view(context, payload['nativeManifestSHA256'], create=payload['phase'] == 'inspect')\n"
    replacement = """historical_view = native_view.verify_view(context, payload['nativeManifestSHA256'])
original_context = context
if bundle['observerPhase'] == 'stage':
    retained_original = base64.b64decode(bundle['originalIndexB64'], validate=True)
    staged_epoch = index_epoch.stage(original_context, observer_manifest, retained_original)
    print(json.dumps({'schema': 'sol-native-index-epoch-staging-r13',
        'executionHost': context['mapping']['executionHost'],
        'r13IndexEpoch': staged_epoch, 'r13ObservationAdapter': observer_adapter,
        'r13NativeRecoveryAdapter': payload['nativeRecoveryAdapter'],
        'r13HistoricalReadonlyView': historical_view,
        'nativeInputSubmitted': False, 'canonicalIndexWritten': False}, ensure_ascii=False))
    raise SystemExit(0)
if 'originalIndexB64' in bundle:
    raise SystemExit('Observation must not stage a new index epoch')
context, verified_epoch = index_epoch.adapt_context(original_context, observer_manifest)
"""
    changed = replace_once(changed, anchor, replacement)
    anchor = "exec(compile(operation, '<qualified-r13-native-composition>', 'exec'), globals())\n"
    replacement = """import contextlib
observation_capture = io.StringIO()
with contextlib.redirect_stdout(observation_capture):
    exec(compile(operation, '<qualified-r13-native-composition>', 'exec'), globals())
observation = json.loads(observation_capture.getvalue())
if not isinstance(observation, dict):
    raise SystemExit('Actual observation did not return a JSON object')
observation['r13ObservationAdapter'] = observer_adapter
observation['r13IndexEpoch'] = index_epoch.verify_epoch(original_context, observer_manifest)
print(json.dumps(observation, ensure_ascii=False))
"""
    return replace_once(changed, anchor, replacement)

def build(args):
    epoch.need(args.native_manifest_sha256 == epoch.NATIVE_MANIFEST, 'Original NativeR2 admission manifest required')
    own_packet, own_sources = native.manifest_sources(args.observer_manifest, args.observer_manifest_sha256)
    own_manifest = json.loads(base64.b64decode(own_packet['manifestB64'], validate=True))
    epoch.need(own_manifest.get('schema') == 'sol-native-review-observer-source-r13-r3'
         and own_manifest.get('entrypoint') == 'native_observer_r13.py',
         'Qualified observer source identity differs')
    epoch.need(own_sources['native_observer_r13.py'] == native.read(Path(__file__).resolve())
         and own_sources['index_stat_epoch_r13.py'] == native.read(Path(epoch.__file__).resolve()),
         'Running observer or index helper differs from qualified bytes')
    for name, digest in ORIGINAL_FILES.items():
        epoch.need(epoch.sha(own_sources[name]) == digest, 'Original NativeR2 source changed: ' + name)
    original_args = argparse.Namespace(**vars(args))
    original_args.phase = 'observe'
    bundle, request_raw, provenance = native.build(original_args)
    epoch.need(epoch.sha(request_raw) == epoch.REQUEST_SHA256, 'Original admitted request bytes differ')
    bundle['observationSources'] = own_packet
    bundle['observationAdapter'] = adapter_value(bundle, args.observer_manifest_sha256,
                                                own_sources['index_stat_epoch_r13.py'])
    bundle['observerPhase'] = args.phase
    if args.phase == 'stage':
        epoch.need(args.original_index is not None, 'Retained original-index.raw is required for explicit staging')
        original = native.read(args.original_index)
        epoch.need(len(original) == epoch.INDEX_BYTES and epoch.sha(original) == epoch.ORIGINAL_SHA256,
                   'Retained original index bytes differ')
        bundle['originalIndexB64'] = base64.b64encode(original).decode()
    else:
        epoch.need(args.original_index is None, 'Original index input is only valid for explicit staging')
    bootstrap = remote_bootstrap(native.REMOTE_BOOTSTRAP)
    return bundle, request_raw, provenance, bootstrap

def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('phase', choices=('prepare', 'stage', 'observe'))
    for name in ('native-inputs', 'qualified-v11', 'native-manifest', 'credential-manifest',
                 'observer-manifest', 'transport-directory', 'output-directory', 'ssh-helper'):
        parser.add_argument('--' + name, required=True, type=Path)
    for name in ('native-manifest-sha256', 'credential-manifest-sha256', 'observer-manifest-sha256'):
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--original-index', type=Path)
    args = parser.parse_args()
    for value in (args.native_manifest_sha256, args.credential_manifest_sha256, args.observer_manifest_sha256):
        epoch.need(re.fullmatch('[a-f0-9]{64}', value), 'Qualified source SHA-256 is required')
    epoch.need(args.output_directory.is_absolute() and not os.path.lexists(args.output_directory),
               'Exclusive new local observer output directory required')
    args.output_directory.mkdir(mode=0o700, parents=True)
    bundle, request_raw, provenance, bootstrap = build(args)
    native.save(args.output_directory / 'original-recovery-request.json', request_raw)
    native.save(args.output_directory / 'operation-source.py', bundle['operation'].encode())
    native.save(args.output_directory / 'observer-bootstrap.py', bootstrap.encode())
    native.save(args.output_directory / 'prepared.json', epoch.encoded({
        'schema': 'sol-native-review-observer-preparation-r13-r3', 'phase': args.phase,
        **provenance, 'observationSourceManifestSHA256': args.observer_manifest_sha256,
        'nativeAdmissionSourceManifestSHA256': epoch.NATIVE_MANIFEST,
        'credentialManifestSHA256': args.credential_manifest_sha256,
        'nativeRequestSHA256': epoch.sha(request_raw), 'nativeOperationSHA256': bundle['operationSHA256'],
        'observerBootstrapSHA256': epoch.sha(bootstrap.encode()), 'transportPins': bundle['payload']['transportPins'],
        'r13ObservationAdapter': bundle['observationAdapter'],
        'r13NativeRecoveryAdapter': bundle['payload']['nativeRecoveryAdapter'],
        'nativeInputSubmitted': False, 'canonicalIndexWritten': False}))
    if args.phase == 'prepare':
        print(json.dumps({'state': 'prepared-readonly-observer', 'directory': str(args.output_directory),
                          'nativeAdmissionSourceManifestSHA256': epoch.NATIVE_MANIFEST, **provenance}))
        return
    epoch.need(args.ssh_helper.is_absolute() and args.ssh_helper.resolve(strict=True) == args.ssh_helper
         and args.ssh_helper.is_file() and not args.ssh_helper.is_symlink()
         and epoch.sha(native.read(args.ssh_helper)) == native.RATIFIED_SSH_SHA,
         'Actual reviewed ratified SSH helper required')
    command = shlex.join(['python3', '-c', bootstrap])
    native.save(args.output_directory / 'transport-attempt.json', epoch.encoded({
        'phase': args.phase, 'executionHost': provenance['executionHost'], 'commandSHA256': epoch.sha(command.encode()),
        'response': 'pending', 'nativeInputSubmitted': False, 'automaticRetryAllowed': False}))
    try:
        result = subprocess.run([str(args.ssh_helper), str(provenance['executionHost']['runID']), command],
                                input=json.dumps(bundle).encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                timeout=360)
    except subprocess.TimeoutExpired as error:
        native.save(args.output_directory / 'transport-timeout.private.log', error.stderr or b'')
        raise SystemExit('Readonly observer transport timeout; reconcile retained control evidence before retry.') from None
    native.save(args.output_directory / 'stdout.private.json', result.stdout)
    native.save(args.output_directory / 'stderr.private.log', result.stderr)
    epoch.need(result.returncode == 0, 'Readonly observer guard failed; inspect private output')
    value = json.loads(result.stdout)
    native.save(args.output_directory / 'readback.json', epoch.encoded(value))
    native.save(args.output_directory / 'index-epoch-receipt.json', epoch.encoded(value['r13IndexEpoch']['receipt']))
    if args.phase == 'observe':
        reviews = [event for event in value['events'] if event['type'].startswith('maestro.review.received.')
                   and event['data'].get('validationRecordID') == native.c.VALIDATION]
        if len(reviews) == 1:
            native.save(args.output_directory / 'native-review.json', native.c.encoded(reviews[0]))
        summary = {key: value[key] for key in ('observedAt', 'runID', 'jobID', 'attempt', 'parentHead')}
        summary.update(reviews=[{'id': event['id'], 'seq': event['seq'], 'verdict': event['data'].get('verdict')}
                                for event in reviews], competingReceipts=len(reviews) > 1, active=list(value['active']))
    else:
        summary = {'state': 'index-epoch-staged', 'executionHost': value['executionHost']}
    summary.update(privateReadbackPath=str(args.output_directory / 'readback.json'),
                   nativeInputSubmitted=False, canonicalIndexWritten=False)
    print(json.dumps(summary, ensure_ascii=False))

if __name__ == '__main__':
    main()
