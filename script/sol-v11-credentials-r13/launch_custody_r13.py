#!/usr/bin/env python3
"""Launch exactly the first qualified custody watcher on an actual distinct r13 host."""
import argparse
import base64
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import stat
import subprocess
import sys
import time

sys.dont_write_bytecode = True
PACKAGE = Path(__file__).resolve().parent
SSH_SHA = '6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2'
QUALIFIED_WATCHER_SHA = '319f3cfadb9c57b9e1926b287f5cdc2ef3a29fab81f00fcc94b9767dbbed2afd'
BASELINE_WAIT_SECONDS = 600
BASELINE_POLL_SECONDS = 8


def need(ok, message):
    if not ok:
        raise ValueError(message)


def read_source(path):
    need(path.resolve(strict=True) == path, 'Physical source path required')
    info = path.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
         and not stat.S_IMODE(info.st_mode) & 0o022 and info.st_size <= 4 * 1024 * 1024, 'Safe source metadata required')
    raw = path.read_bytes()
    after = path.lstat()
    need((info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)
         == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'Source changed during read')
    return raw


def load_common(manifest_sha):
    raw = read_source(PACKAGE / 'source-manifest.json')
    need(hashlib.sha256(raw).hexdigest() == manifest_sha, 'Exact reviewed manifest required')
    manifest = json.loads(raw)
    need(manifest['schema'] == 'sol-v11-transport-r13-credentials-source'
         and manifest['qualifiedWatcherSHA256'] == QUALIFIED_WATCHER_SHA, 'Reviewed package identity differs')
    rows = manifest['files']
    need(rows and len({row['path'] for row in rows}) == len(rows), 'Unique source roster required')
    sources = {}
    for row in rows:
        name = row['path']; need(Path(name).name == name and name not in ('.', '..'), 'Flat source roster required')
        data = read_source(PACKAGE / name)
        need(len(data) == row['bytes'] and hashlib.sha256(data).hexdigest() == row['sha256'], 'Reviewed source bytes differ')
        sources[name] = data
    for name in ('transport_contract_r13', 'custody_common_r11'):
        path = PACKAGE / (name + '.py')
        spec = importlib.util.spec_from_file_location(name, path)
        module = importlib.util.module_from_spec(spec); sys.modules[name] = module
        exec(compile(sources[name + '.py'], str(path), 'exec'), module.__dict__)
    common = sys.modules['custody_common_r11']
    common.verify_package(manifest_sha)
    return common, sources


def validate_local_proofs(c, host, mapping, binding, restored, hashes):
    c.t.validate_binding(binding)
    c.t.validate_restoration(host, mapping, restored, binding, hashes['transportMapSHA256'], hashes['bindingSHA256'])
    c.validate_mapping(mapping, host, binding['pairedCheckpoint'])
    c.need(restored.get('runtimeProcessPresent') is False and restored.get('qualificationComplete') is False
           and restored.get('restoredCredentials') ==
           {'count': 9, 'nonPlaceholderValues': 0, 'activeCredentialID': 'cred_2342217a90011cSCOUs58E33uJ'},
           'Actual restoration must retain the cold placeholder boundary')
    c.need(restored.get('preservation') and all(value is True for value in restored['preservation'].values()),
           'Actual restoration preservation proof differs')
    c.need(mapping.get('nativeInputsCreated') is False and mapping.get('nativeVerdictCreated') is False
           and mapping.get('qualificationComplete') is False, 'Mapping cannot create native authority')


def preflight_packet(sources, mapping, hashes):
    names = ('qualified_credential_r12', 'transport_contract_r13', 'credential_cold_remote_r13', 'next_host_preflight_r13')
    pins = {name: hashlib.sha256(sources[name + '.py']).hexdigest() for name in names}
    boot = (
        "import base64,hashlib,json,sys,types\n"
        "sys.dont_write_bytecode=True\n"
        "packet=json.load(sys.stdin)\n"
        "pins=" + repr(pins) + "\n"
        "for name,pin in pins.items():\n"
        " raw=base64.b64decode(packet['modules'][name],validate=True)\n"
        " assert hashlib.sha256(raw).hexdigest()==pin\n"
        " module=types.ModuleType(name);module.__file__='<reviewed-'+name+'>'\n"
        " sys.modules[name]=module\n"
        " exec(compile(raw,module.__file__,'exec'),module.__dict__)\n"
        "proof=base64.b64decode(packet['proofB64'],validate=True)\n"
        "result=sys.modules['next_host_preflight_r13'].inspect(packet['mapping'],packet['hashes'],proof)\n"
        "print(json.dumps(result),flush=True)\n"
    )
    packet = {'modules': {name: base64.b64encode(sources[name + '.py']).decode() for name in names},
              'proofB64': base64.b64encode(sources['source-proof-v9.json']).decode(), 'mapping': mapping, 'hashes': hashes}
    return boot, json.dumps(packet, separators=(',', ':')).encode()


def watcher_argv(c, binding, path, binding_sha, manifest_sha, recipient):
    host = binding['executionHost']
    return [sys.executable, str(c.PACKAGE / 'custody_watch_r11.py'), '--source-manifest-sha256', manifest_sha,
            '--binding', str(path), '--binding-sha256', binding_sha, '--ssh-helper', str(c.PACKAGE / 'custody_ssh_r11.py'),
            '--run-id', str(host['runID']), '--remote-root', c.REMOTE_ROOT,
            '--checkpoint-operator-relative', 'operator/sol-native-checkpoint.py',
            '--directory', binding['checkpointDirectory'], '--recipient', recipient,
            '--session-id', c.SESSION, '--project-id', c.PROJECT, '--interval-seconds', '180',
            '--max-runtime-seconds', '18000', '--max-consecutive-failures', '3', '--technical-state', 'running']


def main():
    os.umask(0o077); parser = argparse.ArgumentParser(description=__doc__)
    for name in ('mapping', 'mapping-sha256', 'source-manifest-sha256', 'workflow-source', 'branch',
                 'binding', 'binding-sha256', 'restoration-readback', 'restoration-readback-sha256'):
        parser.add_argument('--' + name, required=True)
    for name in ('run', 'job', 'attempt'):
        parser.add_argument('--' + name, required=True, type=int)
    args = parser.parse_args()
    c, sources = load_common(args.source_manifest_sha256)
    mapping = c.verified_json(args.mapping, args.mapping_sha256, True)
    binding = c.verified_json(args.binding, args.binding_sha256, True)
    restored = c.verified_json(args.restoration_readback, args.restoration_readback_sha256, True)
    hashes = {'transportMapSHA256': args.mapping_sha256, 'bindingSHA256': args.binding_sha256,
              'restorationReadbackSHA256': args.restoration_readback_sha256}
    host = {'runID': args.run, 'jobID': args.job, 'attempt': args.attempt,
            'workflowSource': args.workflow_source, 'branch': args.branch}
    validate_local_proofs(c, host, mapping, binding, restored, hashes)
    ssh = c.CUSTODY_ROOT.parent / 'sol-ratified-ssh'
    c.need(c.digest(ssh) == SSH_SHA and os.access(ssh, os.X_OK), 'Ratified SSH source or mode differs')
    gh = Path('/usr/local/bin/gh')
    c.need(gh.is_file() and os.access(gh, os.X_OK), 'Baseline metadata CLI unavailable')
    qualified = c.CUSTODY_ROOT / 'sol-native-checkpoint-watch-d32765ac.py'
    c.need(c.digest(qualified) == c.QUALIFIED_SHA, 'Qualified watcher source differs')
    recipient = c.regular(c.CUSTODY_ROOT / 'checkpoint-recipient.txt').read_text().strip()
    c.need(re.fullmatch(r'age1[a-z0-9]{58}', recipient), 'Actual public checkpoint recipient differs')
    c.regular(c.KEY_PATH, True)
    route = Path('/private/tmp/sol-native-reopen') / ('host-' + str(args.run))
    binary = Path('/private/tmp/sol-native-reopen/cloudflared')
    route_binding = {'executionHost': host, 'routeDirectory': str(route),
                     'routeSHA256': {name: c.digest(route / name, True) for name in ('hostname', 'username', 'known_hosts')},
                     'cloudflaredPath': str(binary), 'cloudflaredSHA256': c.digest(binary)}
    c.route(route_binding)
    adapter = c.PACKAGE / 'custody_ssh_r11.py'; adapter.chmod(0o700)
    c.need(os.access(adapter, os.X_OK), 'Qualified custody adapter is not executable')
    minimum = 3 * mapping['pairedCheckpoint']['ciphertextBytes'] + 512 * 1024 * 1024
    available = shutil.disk_usage(c.CUSTODY_ROOT).free
    c.need(available >= minimum, 'Insufficient measured custody space')
    out = c.CUSTODY_ROOT / ('tutubom-custody-r13-' + str(args.run))
    out.mkdir(mode=0o700); c.sync_directory(out.parent)
    provenance = {'executionHost': host, 'sourceHost': c.t.SOURCE_HOST, **hashes,
                  'helperSHA256': mapping['helperSHA256'], 'sourceManifestSHA256': args.source_manifest_sha256}
    c.save_new(out / 'root-launch-attempt.json', {'createdAt': c.now(), **provenance,
               'automaticRetryPermitted': False, 'nativeInputSubmitted': False})
    boot, packet = preflight_packet(sources, mapping, hashes)
    command = [str(ssh), str(args.run), shlex.join(['python3', '-c', boot])]
    deadline = time.monotonic() + BASELINE_WAIT_SECONDS
    while True:
        with (out / 'preflight-error.private.log').open('ab') as error:
            result = subprocess.run(command, input=packet, stdout=subprocess.PIPE, stderr=error, timeout=60)
            error.flush(); os.fsync(error.fileno())
        c.need(result.returncode == 0 and len(result.stdout) < 4 * 1024 * 1024, 'Cold preflight refused; reconcile without launch retry')
        observed = c.parse(result.stdout)
        c.need(observed['executionHost'] == host, 'Actual preflight host differs')
        if observed['flags']['restore-verified'] and observed['flags']['baseline-accepted.json']:
            break
        c.need(time.monotonic() < deadline, 'Actual baseline wait expired')
        print(json.dumps({'state': 'WAITING_FOR_BASELINE', 'runID': args.run}), flush=True)
        time.sleep(BASELINE_POLL_SECONDS)
    baseline = observed['baseline']
    c.need(re.fullmatch(r'[1-9][0-9]*', baseline['artifactID']) and c.HEX64.fullmatch(baseline['artifactDigest']),
           'Actual baseline artifact identity required')
    result = subprocess.run([str(gh), 'api', 'repos/gustavomhss/hugr-orchestra/actions/artifacts/' + baseline['artifactID']],
                            capture_output=True, timeout=60)
    c.need(result.returncode == 0, 'Actual baseline metadata unavailable')
    metadata_path = out / 'baseline-artifact-metadata.json'; c.save_new(metadata_path, c.parse(result.stdout))
    prestart = out / 'baseline-prestart-readback-r13.json'; c.save_new(prestart, observed)
    custody_binding = {'schema': 'sol-custody-binding-r13', 'sourceManifestSHA256': args.source_manifest_sha256,
                       **route_binding, 'mappingPath': args.mapping, 'mappingSHA256': args.mapping_sha256,
                       'sourceCheckpoint': mapping['pairedCheckpoint'], 'newHostBaselineArtifact': baseline,
                       'baselineMetadataPath': str(metadata_path), 'baselineMetadataSHA256': c.digest(metadata_path, True),
                       'prestartReadbackPath': str(prestart), 'prestartReadbackSHA256': c.digest(prestart, True),
                       'outputDirectory': str(out), 'checkpointDirectory': str(out / ('checkpoints-' + str(args.run))),
                       'diagnosticDirectory': str(out / 'transport-diagnostics'), 'qualifiedWatcherPath': str(qualified),
                       'intervalSeconds': 180, 'maxRuntimeSeconds': 18000, 'maxConsecutiveFailures': 3, 'nativeAckMaxAgeSeconds': 900}
    binding_path = out / 'custody-binding-r13.json'; c.save_new(binding_path, custody_binding)
    binding_sha = c.digest(binding_path, True)
    c.load_binding(binding_path, binding_sha, args.source_manifest_sha256)
    available = shutil.disk_usage(out).free; c.need(available >= minimum, 'Custody free space changed before launch')
    argv = watcher_argv(c, custody_binding, binding_path, binding_sha, args.source_manifest_sha256, recipient)
    c.save_new(out / 'watcher-launch-intent-r13.json', {'createdAt': c.now(), **provenance,
               'bindingSHA256': binding_sha, 'minimumFreeBytes': minimum, 'freeBytes': available, 'automaticRetryPermitted': False})
    log_path = out / ('checkpoint-watch-' + str(args.run) + '.log')
    with log_path.open('xb') as log:
        child = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
    proof = {'schema': 'sol-root-custody-launch-readback-r13', 'startedAt': c.now(), **provenance,
             'pid': child.pid, 'logPath': str(log_path), 'bindingPath': str(binding_path), 'bindingSHA256': binding_sha,
             'mappingPath': args.mapping, 'qualifiedWatcherSHA256': c.QUALIFIED_SHA,
             'newHostBaselineArtifact': baseline, 'intervalSeconds': 180,
             'firstDurableAcknowledgmentObserved': False, 'nativeInputSubmitted': False,
             'runtimeStartRequestedDirectly': False, 'nativeTerminalityClaimed': False}
    c.save_new(out / 'watcher-launch-readback-r13.json', proof)
    print(json.dumps({'state': 'WATCHER_LAUNCHED_ONCE_FIRST_ACK_REQUIRED', 'executionHost': host,
                      'pid': child.pid, 'readbackDirectory': str(out)}), flush=True)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('Custody launch refused; preserve its attempt and reconcile without automatic retry.', file=sys.stderr)
        raise SystemExit(1)
