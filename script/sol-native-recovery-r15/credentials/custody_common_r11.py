"""R15 binding adapter; unchanged watcher cadence, capture, receive, ACK and retention primitives."""
from pathlib import Path, PurePosixPath
import datetime
import hashlib
import importlib.util
import json
import os
import re
import shlex
import stat
import sys

import credentials_r15 as c
import credential_cold_r15 as entry

sys.dont_write_bytecode = True
PACKAGE = Path(__file__).resolve().parent
CUSTODY_ROOT = Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/recovery-20261130')
QUALIFIED_SHA = '319f3cfadb9c57b9e1926b287f5cdc2ef3a29fab81f00fcc94b9767dbbed2afd'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
RUNTIME_TREE = '5151455c82e888bcfdfd019fb46870326bf9de59'
SESSION = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
REMOTE_ROOT = '/home/runner/work/_temp/sol-native-recovery'
CASE_DIRECTORY = '/home/runner/work/hugr-orchestra/hugr-orchestra'
KEY_PATH = Path('/Users/gustavoschneiter/.ssh/id_ed25519')
RETIRED_RUNS = {46773168140, 46811122274, 46860061545, 46870857460, 46952562052}
HEX64 = re.compile(r'[0-9a-f]{64}\Z')
HEX40 = re.compile(r'[0-9a-f]{40}\Z')
ID32 = re.compile(r'[0-9a-f]{32}\Z')
KEEPALIVE_INTERVAL = 15
KEEPALIVE_COUNT = 3
INTERVAL = 180
LIFETIME = 18000
MAX_FAILURES = 3


def need(ok, message='Custody r11 input refused'):
    if not ok:
        raise ValueError(message)


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def encode(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')) + '\n').encode()


def parse(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            need(key not in result, 'Duplicate JSON key')
            result[key] = value
        return result
    def nonfinite(_):
        raise ValueError('Nonfinite JSON value')
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=nonfinite)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def regular(path, private=False):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical regular file required')
    info = path.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
         and not stat.S_IMODE(info.st_mode) & (0o077 if private else 0o022), 'Unsafe file metadata')
    return path


def digest(path, private=False):
    result = hashlib.sha256()
    with regular(path, private).open('rb') as source:
        for block in iter(lambda: source.read(8 * 1024 * 1024), b''):
            result.update(block)
    return result.hexdigest()


def verified_json(path, expected, private=False):
    need(isinstance(expected, str) and HEX64.fullmatch(expected), 'Explicit SHA256 required')
    raw = regular(path, private).read_bytes()
    need(sha(raw) == expected, 'Pinned file hash differs')
    return parse(raw)


def private_directory(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical private directory required')
    info = path.lstat()
    need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid()
         and stat.S_IMODE(info.st_mode) == 0o700, 'Private directory metadata differs')
    return path


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def save_new(path, value):
    path = Path(path)
    private_directory(path.parent)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as target:
        target.write(encode(value)); target.flush(); os.fsync(target.fileno())
    sync_directory(path.parent)


def verify_package(expected):
    manifest, files = entry.read_package(PACKAGE, expected)
    need(manifest.get('qualifiedWatcherSHA256') == QUALIFIED_SHA, 'Qualified watcher policy differs')
    return manifest

def validate_host(host):
    c.actual_host(host)

def validate_mapping(mapping, host, source_checkpoint):
    validate_host(host)
    need(mapping.get('executionHost') == host and mapping.get('hostRoot') == REMOTE_ROOT
         and mapping.get('caseDirectory') == CASE_DIRECTORY, 'Native mapping differs')
    need(mapping.get('checkpointSourceHost') == c.SOURCE_HOST and mapping.get('nativeProofHost') == c.SOURCE_HOST,
         'Actual checkpoint and native-proof origins differ')
    need(source_checkpoint == mapping.get('pairedCheckpoint')
         and all(source_checkpoint.get(key) == value for key, value in c.CHECKPOINT.items()),
         'Actual final source checkpoint differs')
    for key in ('bindingSHA256', 'helperSHA256'):
        need(c.digest(mapping.get(key)), 'Explicit source mapping hash required')
    binary = mapping['nativeBinary']
    need(isinstance(binary, dict) and {'path', 'sha256', 'bytes', 'mode'} <= set(binary)
         and PurePosixPath(binary['path']).is_absolute() and c.digest(binary['sha256'])
         and type(binary['bytes']) is int and binary['bytes'] > 0, 'Actual native binary descriptor required')

def load_binding(path, expected, manifest_sha):
    verify_package(manifest_sha)
    value = verified_json(path, expected, True)
    need(value.get('schema') == 'sol-custody-binding-r15'
         and value.get('sourceManifestSHA256') == manifest_sha, 'New reviewed custody binding required')
    host = value['executionHost']; validate_host(host)
    restore = entry.load_restorer(value['restorerSourceDirectory'], value['restorerSourceManifestSHA256'],
                                  value['legacyRestorerSourceDirectory'])
    raw = entry.read_pinned(value['restorationBundlePath'], value['restorationBundleSHA256'], private=True)
    proof = restore.validate_bundle(c.decode(raw), expected_source_host=c.SOURCE_HOST,
                                     expected_native_proof_host=c.SOURCE_HOST)
    c.restoration(proof)
    mapping = verified_json(value['mappingPath'], value['mappingSHA256'], True)
    need(proof['executionHost'] == host and proof['transportPins']['transportMapSHA256'] == value['mappingSHA256'],
         'Qualified restoration and actual mapping differ')
    validate_mapping(mapping, host, value['sourceCheckpoint'])
    out = private_directory(value['outputDirectory'])
    need(out.parent == CUSTODY_ROOT and out.name == 'tutubom-custody-r15-' + str(host['runID']),
         'Exclusive current-host output required')
    need(Path(path).parent == out, 'Binding must remain in its exclusive output')
    need(value['checkpointDirectory'] == str(out / ('checkpoints-' + str(host['runID'])))
         and value['diagnosticDirectory'] == str(out / 'transport-diagnostics'), 'Custody directories differ')
    need(value['qualifiedWatcherPath'] == str(CUSTODY_ROOT / 'sol-native-checkpoint-watch-d32765ac.py')
         and digest(value['qualifiedWatcherPath']) == QUALIFIED_SHA, 'Qualified watcher changed')
    baseline = value['newHostBaselineArtifact']
    need(set(baseline) == {'artifactID', 'artifactDigest', 'qualificationReceipt'}
         and baseline['qualificationReceipt'] is False
         and isinstance(baseline['artifactID'], str) and re.fullmatch(r'[1-9][0-9]*', baseline['artifactID'])
         and isinstance(baseline['artifactDigest'], str) and HEX64.fullmatch(baseline['artifactDigest']),
         'Actual new baseline required')
    metadata = verified_json(value['baselineMetadataPath'], value['baselineMetadataSHA256'], True)
    need(str(metadata['id']) == baseline['artifactID'] and metadata['digest'] == 'sha256:' + baseline['artifactDigest']
         and metadata['name'] == f"sol-native-resume-{host['runID']}-{host['attempt']}-baseline"
         and metadata['expired'] is False and metadata['workflow_run']['id'] == host['runID']
         and metadata['workflow_run']['head_sha'] == host['workflowSource'],
         'Actual baseline artifact does not match host')
    prestart = verified_json(value['prestartReadbackPath'], value['prestartReadbackSHA256'], True)
    need(prestart['schema'] == 'sol-custody-baseline-preflight-r15'
         and prestart['executionHost'] == host and prestart['baseline'] == baseline
         and prestart['sourceCheckpoint'] == value['sourceCheckpoint']
         and prestart['flags'] == {'restore-verified': True, 'baseline-accepted.json': True, 'runtime-ready': False}
         and prestart['credentialsRedacted'] is True and prestart['credentialIdentities'] == 9
         and prestart['nativeTerminalityClaimed'] is False
         and prestart['pendingInputs'] == proof['sourceBoundary']['nativeInputsPending']
         and prestart['enabledSchedules'] == prestart['runningScheduledTasks'] == 0
         and prestart['sessions'] == proof['sourceBoundary']['sessions']
         and prestart['transportPins'] == proof['transportPins'], 'Actual cold prestart evidence differs')
    need(all(value.get(key) == expected for key, expected in c.POLICY.items()),
         'Qualified cadence, lifetime, failure limit or freshness differs')
    route(value)
    return value, mapping

def validate_route_text(hostname, username, known_hosts):
    need(re.fullmatch(r'[a-z0-9-]+\.trycloudflare\.com', hostname) is not None and username == 'runner', 'Route identity differs')
    rows = known_hosts.strip().splitlines()
    fields = rows[0].split() if len(rows) == 1 else []
    need(len(rows) == 1 and fields[:2] == [hostname, 'ssh-ed25519']
         and len(fields) in (3, 4)
         and (len(fields) == 3 or re.fullmatch(r'runner@[A-Za-z0-9._-]+', fields[3]) is not None),
         'Exact pinned host-key line required')


def route(binding):
    directory = Path(binding['routeDirectory'])
    expected = Path('/private/tmp/sol-native-reopen') / ('host-' + str(binding['executionHost']['runID']))
    need(directory == expected and directory.resolve(strict=True) == directory and not directory.is_symlink(), 'Run-specific route directory required')
    pins = binding['routeSHA256']; need(set(pins) == {'hostname', 'username', 'known_hosts'}, 'Exact route pins required')
    content = {}
    for name, pinned in pins.items():
        need(isinstance(pinned, str) and HEX64.fullmatch(pinned), 'Route SHA256 required')
        raw = regular(directory / name, True).read_bytes()
        need(sha(raw) == pinned, 'Pinned route changed')
        content[name] = raw.decode().strip()
    validate_route_text(content['hostname'], content['username'], content['known_hosts'])
    cloudflared = Path(binding['cloudflaredPath'])
    need(cloudflared == Path('/private/tmp/sol-native-reopen/cloudflared')
         and digest(cloudflared) == binding['cloudflaredSHA256'] and os.access(cloudflared, os.X_OK), 'Pinned transport binary differs')
    return content


def qualified(binding):
    source = regular(binding['qualifiedWatcherPath'])
    need(digest(source) == QUALIFIED_SHA, 'Qualified watcher differs')
    loader = importlib.util.spec_from_file_location('qualified_custody_watcher', source)
    module = importlib.util.module_from_spec(loader)
    raw = source.read_bytes(); need(sha(raw) == QUALIFIED_SHA, 'Qualified watcher bytes changed before import')
    exec(compile(raw, str(source), 'exec'), module.__dict__)
    return module


def classify_command(command, binding, module):
    words = shlex.split(command)
    if len(words) == 9 and words[:3] == ['python3', '-c', module.REMOTE_SAVE]:
        need(words[3:6] == [REMOTE_ROOT, PROJECT, SESSION]
             and re.fullmatch(r'age1[a-z0-9]{58}', words[6]) and words[7:] == ['running', 'operator/sol-native-checkpoint.py'], 'Capture command differs')
        return 'capture', None
    if len(words) == 3 and words[:2] == ['cat', '--']:
        remote = PurePosixPath(words[2])
        need(remote.parent == PurePosixPath(REMOTE_ROOT) / 'checkpoint-out', 'Checkpoint fetch outside allowed directory')
        match = re.fullmatch(r'checkpoint-([0-9a-f]{32})\.(age|receipt\.json)', remote.name)
        need(match is not None, 'Checkpoint fetch filename differs')
        return ('ciphertext' if match[2] == 'age' else 'receipt'), match[1]
    if len(words) == 5 and words[:3] == ['python3', '-c', module.REMOTE_ACK] and words[3] == REMOTE_ROOT:
        ack = parse(words[4])
        need(set(ack) == {'format', 'checkpointID', 'ciphertextSHA256', 'ciphertextBytes', 'operatorFilesDurable'}
             and ack['format'] == 'orchestra-checkpoint-custody-v1' and ack['operatorFilesDurable'] is True
             and isinstance(ack['checkpointID'], str) and ID32.fullmatch(ack['checkpointID'])
             and isinstance(ack['ciphertextSHA256'], str) and HEX64.fullmatch(ack['ciphertextSHA256'])
             and type(ack['ciphertextBytes']) is int and 0 < ack['ciphertextBytes'] <= 2 * 1024**3 + 16 * 1024**2,
             'Acknowledgment command differs')
        return 'ack', ack['checkpointID']
    raise ValueError('Only qualified capture, receive and acknowledgment commands are permitted')


def ssh_arguments(binding, command):
    observed = route(binding)
    # Inspect key metadata only. Never open, hash, copy or log its contents.
    regular(KEY_PATH, True)
    return ['/usr/bin/ssh', '-F', '/dev/null', '-S', 'none', '-T', '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes',
            '-i', str(KEY_PATH), '-o', 'UserKnownHostsFile=' + str(Path(binding['routeDirectory']) / 'known_hosts'),
            '-o', 'GlobalKnownHostsFile=/dev/null', '-o', 'StrictHostKeyChecking=yes',
            '-o', 'ProxyCommand=' + binding['cloudflaredPath'] + ' access ssh --hostname %h',
            '-o', 'ConnectTimeout=25', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3',
            observed['username'] + '@' + observed['hostname'], command]


def safe_observation(*, phase, checkpoint_id, status, started_at, finished_at, elapsed_ms, stderr_file, stderr_bytes, stderr_sha256):
    need(phase in ('capture', 'receipt', 'ciphertext', 'ack'), 'Unknown transport phase')
    need(status in ('success', 'ssh_transport_retry', 'checkpoint_capture_retry', 'remote_operation_retry',
                    'response_rejected', 'operation_timeout', 'operator_exception'), 'Unsafe diagnostic status')
    return {'schema': 'sol-custody-transport-observation-r11', 'phase': phase, 'checkpointID': checkpoint_id,
            'status': status, 'startedAt': started_at, 'finishedAt': finished_at, 'elapsedMilliseconds': elapsed_ms,
            'stderrFile': stderr_file, 'stderrBytes': stderr_bytes, 'stderrSHA256': stderr_sha256,
            'rawStderrPrinted': False, 'commandPrinted': False, 'credentialsRead': False,
            'helperTimeoutSecondsUnchanged': 660}
