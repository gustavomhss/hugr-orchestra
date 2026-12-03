#!/usr/bin/env python3
"""One R15 custody launch over the unchanged qualified watcher and cadence."""
import argparse
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import time

sys.dont_write_bytecode = True

import credentials_r15 as c
import credential_cold_r15 as entry
import custody_common_r11 as common

SSH_SHA = '6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2'
BASELINE_WAIT_SECONDS = 600
BASELINE_POLL_SECONDS = 8

def watcher_argv(binding, binding_path, binding_sha, manifest_sha, recipient):
    host = binding['executionHost']
    return [sys.executable, str(common.PACKAGE / 'custody_watch_r11.py'),
            '--source-manifest-sha256', manifest_sha, '--binding', str(binding_path),
            '--binding-sha256', binding_sha, '--ssh-helper', str(common.PACKAGE / 'custody_ssh_r11.py'),
            '--run-id', str(host['runID']), '--remote-root', common.REMOTE_ROOT,
            '--checkpoint-operator-relative', 'operator/sol-native-checkpoint.py',
            '--directory', binding['checkpointDirectory'], '--recipient', recipient,
            '--session-id', common.SESSION, '--project-id', common.PROJECT,
            '--interval-seconds', '180', '--max-runtime-seconds', '18000',
            '--max-consecutive-failures', '3', '--technical-state', 'running']

def launch(args):
    os.umask(0o077)
    manifest, files = entry.read_package(common.PACKAGE, args.source_manifest_sha256)
    modules = entry.load_primitives(files)
    restorer = entry.load_restorer(args.restorer_source_directory, args.restorer_manifest_sha256,
                                    args.legacy_restorer_source_directory)
    entry.source_identity(files, args.source_manifest_sha256, args.restorer_manifest_sha256)
    bundle_raw = entry.read_pinned(args.restoration_bundle, args.restoration_bundle_sha256, private=True)
    proof = restorer.validate_bundle(c.decode(bundle_raw), expected_source_host=c.SOURCE_HOST,
                                      expected_native_proof_host=c.SOURCE_HOST)
    c.restoration(proof); host = proof['executionHost']
    packet_raw = entry.read_pinned(args.prestart_packet, args.prestart_packet_sha256, private=True)
    packet = c.decode(packet_raw)
    common.need(packet['schema'] == 'sol-native-credential-operation-r15' and packet['mode'] == 'prestart'
                and packet['sourceManifestSHA256'] == args.source_manifest_sha256
                and packet['restorationProof'] == proof and c.unpack(packet['restorationBundle']) == bundle_raw
                and packet['restorerSourceManifestSHA256'] == args.restorer_manifest_sha256,
                'Prepared prestart source/restoration differs')
    c.source_qualification(packet['qualification'], files, manifest, modules['qualifier'], args.source_manifest_sha256)
    mapping = common.verified_json(args.mapping, args.mapping_sha256, True)
    common.need(args.mapping_sha256 == proof['transportPins']['transportMapSHA256'], 'Actual map differs')
    common.validate_mapping(mapping, host, proof['checkpoint'])
    common.need(common.digest(entry.SSH) == SSH_SHA and os.access(entry.SSH, os.X_OK),
                'Qualified owner SSH helper differs')
    gh = Path('/usr/local/bin/gh')
    common.need(gh.is_file() and os.access(gh, os.X_OK), 'Baseline metadata CLI unavailable')
    qualified = common.CUSTODY_ROOT / 'sol-native-checkpoint-watch-d32765ac.py'
    common.need(common.digest(qualified) == common.QUALIFIED_SHA, 'Qualified watcher differs')
    recipient = common.regular(common.CUSTODY_ROOT / 'checkpoint-recipient.txt').read_text().strip()
    common.need(re.fullmatch(r'age1[a-z0-9]{58}', recipient), 'Actual public recipient differs')
    common.regular(common.KEY_PATH, True)
    route = Path('/private/tmp/sol-native-reopen') / ('host-' + str(host['runID']))
    binary = Path('/private/tmp/sol-native-reopen/cloudflared')
    route_binding = {'executionHost': host, 'routeDirectory': str(route),
                     'routeSHA256': {name: common.digest(route / name, True) for name in ('hostname', 'username', 'known_hosts')},
                     'cloudflaredPath': str(binary), 'cloudflaredSHA256': common.digest(binary)}
    common.route(route_binding)
    adapter = common.PACKAGE / 'custody_ssh_r11.py'; adapter.chmod(0o700)
    common.need(os.access(adapter, os.X_OK), 'Qualified custody adapter is not executable')
    minimum = 3 * proof['checkpoint']['ciphertextBytes'] + 512 * 1024 * 1024
    common.need(shutil.disk_usage(common.CUSTODY_ROOT).free >= minimum, 'Insufficient measured custody space')
    out = common.CUSTODY_ROOT / ('tutubom-custody-r15-' + str(host['runID']))
    out.mkdir(mode=0o700); common.sync_directory(out.parent)
    provenance = {'executionHost': host, 'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
                  'transportPins': proof['transportPins'], 'sourceManifestSHA256': args.source_manifest_sha256,
                  'restorerSourceManifestSHA256': args.restorer_manifest_sha256}
    common.save_new(out / 'root-launch-attempt-r15.json', {'createdAt': common.now(), **provenance,
                    'automaticRetryPermitted': False, 'nativeInputSubmitted': False})
    remote = ['python3', str(Path(args.remote_source_directory) / 'credential_cold_r15.py'), 'run',
              '--source-directory', args.remote_source_directory,
              '--source-manifest-sha256', args.source_manifest_sha256,
              '--restorer-source-directory', args.remote_restorer_source_directory,
              '--legacy-restorer-source-directory', args.remote_legacy_restorer_source_directory]
    command = [str(entry.SSH), str(host['runID']), shlex.join(remote)]
    deadline = time.monotonic() + BASELINE_WAIT_SECONDS
    while True:
        with (out / 'preflight-error.private.log').open('ab') as error:
            result = subprocess.run(command, input=packet_raw, stdout=subprocess.PIPE, stderr=error, timeout=60)
            error.flush(); os.fsync(error.fileno())
        common.need(result.returncode == 0 and len(result.stdout) < 8 * 1024 * 1024,
                    'Cold prestart refused; reconcile without launch retry')
        observed = c.decode(result.stdout)
        common.need(observed['executionHost'] == host and observed['schema'] == 'sol-custody-baseline-preflight-r15',
                    'Actual prestart host differs')
        if observed['flags']['restore-verified'] and observed['flags']['baseline-accepted.json']:
            break
        common.need(time.monotonic() < deadline, 'Actual baseline wait expired')
        print(json.dumps({'state': 'WAITING_FOR_BASELINE', 'runID': host['runID']}), flush=True)
        time.sleep(BASELINE_POLL_SECONDS)
    baseline = observed['baseline']
    common.need(re.fullmatch(r'[1-9][0-9]*', baseline['artifactID']) and c.digest(baseline['artifactDigest']),
                'Actual baseline artifact required')
    result = subprocess.run([str(gh), 'api', 'repos/gustavomhss/hugr-orchestra/actions/artifacts/' + baseline['artifactID']],
                            capture_output=True, timeout=60)
    common.need(result.returncode == 0, 'Actual baseline artifact metadata unavailable')
    metadata_path = out / 'baseline-artifact-metadata.json'
    common.save_new(metadata_path, c.decode(result.stdout))
    prestart_path = out / 'baseline-prestart-readback-r15.json'
    common.save_new(prestart_path, observed)
    binding = {'schema': 'sol-custody-binding-r15', 'sourceManifestSHA256': args.source_manifest_sha256,
               **route_binding, 'mappingPath': args.mapping, 'mappingSHA256': args.mapping_sha256,
               'restorerSourceDirectory': args.restorer_source_directory,
               'restorerSourceManifestSHA256': args.restorer_manifest_sha256,
               'legacyRestorerSourceDirectory': args.legacy_restorer_source_directory,
               'restorationBundlePath': args.restoration_bundle, 'restorationBundleSHA256': args.restoration_bundle_sha256,
               'sourceCheckpoint': proof['checkpoint'], 'newHostBaselineArtifact': baseline,
               'baselineMetadataPath': str(metadata_path), 'baselineMetadataSHA256': common.digest(metadata_path, True),
               'prestartReadbackPath': str(prestart_path), 'prestartReadbackSHA256': common.digest(prestart_path, True),
               'outputDirectory': str(out), 'checkpointDirectory': str(out / ('checkpoints-' + str(host['runID']))),
               'diagnosticDirectory': str(out / 'transport-diagnostics'), 'qualifiedWatcherPath': str(qualified), **c.POLICY}
    binding_path = out / 'custody-binding-r15.json'; common.save_new(binding_path, binding)
    binding_sha = common.digest(binding_path, True)
    common.load_binding(binding_path, binding_sha, args.source_manifest_sha256)
    available = shutil.disk_usage(out).free
    common.need(available >= minimum, 'Measured custody space changed')
    argv = watcher_argv(binding, binding_path, binding_sha, args.source_manifest_sha256, recipient)
    common.save_new(out / 'watcher-launch-intent-r15.json', {'createdAt': common.now(), **provenance,
                    'bindingSHA256': binding_sha, 'minimumFreeBytes': minimum, 'freeBytes': available,
                    'automaticRetryPermitted': False})
    log_path = out / ('checkpoint-watch-' + str(host['runID']) + '.log')
    with log_path.open('xb') as log:
        child = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
    value = {'schema': 'sol-root-custody-launch-readback-r15', 'startedAt': common.now(), **provenance,
             'pid': child.pid, 'logPath': str(log_path), 'bindingPath': str(binding_path), 'bindingSHA256': binding_sha,
             'mappingPath': args.mapping, 'qualifiedWatcherSHA256': common.QUALIFIED_SHA,
             'newHostBaselineArtifact': baseline, **c.POLICY, 'firstDurableAcknowledgmentObserved': False,
             'nativeInputSubmitted': False, 'runtimeStartRequestedDirectly': False, 'nativeTerminalityClaimed': False}
    common.save_new(out / 'watcher-launch-readback-r15.json', value)
    return {'state': 'WATCHER_LAUNCHED_ONCE_FIRST_ACK_REQUIRED', 'executionHost': host,
            'pid': child.pid, 'readbackDirectory': str(out)}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source-manifest-sha256', 'restorer-source-directory', 'restorer-manifest-sha256',
                 'legacy-restorer-source-directory', 'restoration-bundle', 'restoration-bundle-sha256',
                 'mapping', 'mapping-sha256', 'prestart-packet', 'prestart-packet-sha256',
                 'remote-source-directory', 'remote-restorer-source-directory', 'remote-legacy-restorer-source-directory'):
        parser.add_argument('--' + name, required=True)
    print(json.dumps(launch(parser.parse_args())))

if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('Custody launch stopped; preserve its attempt and reconcile without automatic retry.', file=sys.stderr)
        raise SystemExit(1)
