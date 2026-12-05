"""Owner-authorized continuation of the exact expired R15 ignored-file watch.

The original baseline and source package remain immutable. This module is new
source and requires hosted qualification before any installed use.
"""
import argparse
import base64
import copy
import hashlib
import json
import os
import secrets
import stat
import subprocess
import sys
import time
import types
from pathlib import Path

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
OP = ROOT / 'operator'
DIRECTORY = OP / 'continuation-window-r15'
AUTH = DIRECTORY / 'owner-authorization.json'
BASELINE = OP / 'control-addendum-r15/owner-baseline.json'
DERIVED = DIRECTORY / 'baseline.json'
WATCH = DIRECTORY / 'watch-state.json'
SOCKET = DIRECTORY / 'watch.sock'
COHORT = DIRECTORY / 'cohort.json'
STAGE = DIRECTORY / 'stage.json'
CONTROL = OP / 'control-addendum-source-r15'
SOURCE = '5fa81338ff16138da3503d4fda5fa93249a49f503700bd11cd08316a166f4c61'
BASE_SHA = 'd336d782f6e0832105c5b8807331de29ecead761ffe4d4f4594d923adcb112c8'
BASE_BYTES = 33472899
START = 1796418430
DEADLINE = 1796439300
OWNER = 'Autorizo renovar a credencial e continuar neste host até 23h55, preservando os originais e os demais gates. Segue até concluir, porra, sem repetir o que já passou.'
C6 = {'attemptSHA256': '564c4ae61b972b093dcc910dc4b30994e9664a7f7988902748d568c7534cca22',
      'readbackSHA256': '81aa69a64f7d8f32518561e334d387808e4f7fc91eb1c87dce7f940084eaeb97'}


def need(value, message):
    if not value:
        raise ValueError('continuation window: ' + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def unpack(item):
    need(type(item) is dict and set(item) == {'bytes', 'sha256', 'dataB64'}, 'exact retained asset required')
    raw = base64.b64decode(item['dataB64'], validate=True)
    need(len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'retained asset differs')
    return raw


def owner_authorization(raw, host, now=None):
    value = json.loads(raw)
    keys = {'schema', 'executionHost', 'baseline', 'originalWatchTerminal', 'originalNativePrefix',
            'deadlineEpoch', 'credentialBufferSeconds', 'ownerVerbatim', 'originalC6', 'approvalSource'}
    need(type(value) is dict and set(value) == keys and value['schema'] == 'sol-continuation-window-authorization-r15', 'authorization schema')
    need(value['ownerVerbatim'] == OWNER and value['approvalSource'] == {'kind': 'direct-user-message', 'answer': OWNER}, 'exact owner authorization')
    need(value['executionHost'] == host and value['baseline'] == {'path': str(BASELINE), 'sha256': BASE_SHA, 'bytes': BASE_BYTES}, 'actual host and baseline')
    need(value['originalC6'] == C6 and value['deadlineEpoch'] == DEADLINE and value['credentialBufferSeconds'] == 240, 'exact approved deadline and retained C6')
    current = time.time() if now is None else now
    need(type(current) in (int, float) and START <= current and current < DEADLINE < START + 21600, 'window or renewal buffer elapsed')
    watch = json.loads(unpack(value['originalWatchTerminal']))
    need(watch.get('schema') == 'sol-ignored-watch-r15' and watch.get('dirty') is True
         and watch.get('reason') == 'deadline' and watch.get('events') == 0 and watch.get('pid') == 12668
         and watch.get('baselineSHA256') == BASE_SHA and watch.get('jobStart') == START
         and watch.get('sourceManifestSHA256') == SOURCE, 'original clean deadline terminal')
    prefix = json.loads(unpack(value['originalNativePrefix']))
    need(type(prefix) is dict and type(prefix.get('throughSequence')) is int and prefix['throughSequence'] >= 7756
         and isinstance(prefix.get('rawEventsSHA256'), str) and len(prefix['rawEventsSHA256']) == 64, 'actual sealed native prefix')
    return {'authorizationSHA256': sha(raw), 'terminal': watch, 'nativePrefix': prefix,
            'deadlineEpoch': DEADLINE, 'executionHost': host, 'ownerAuthorized': True}


def authorization(raw, original_baseline_raw, old_watch_raw, host, now):
    checked = owner_authorization(raw, host, now)
    need(len(original_baseline_raw) == BASE_BYTES and sha(original_baseline_raw) == BASE_SHA, 'original baseline bytes')
    need(unpack(json.loads(raw)['originalWatchTerminal']) == old_watch_raw, 'original terminal watch bytes')
    baseline = json.loads(original_baseline_raw)
    need(baseline['binding']['executionHost'] == host and baseline['binding']['hostJobStartedAtEpoch'] == START
         and baseline['binding']['sourceManifestSHA256'] == SOURCE, 'original baseline binding')
    watch = checked['terminal']
    identity = baseline['watcher']
    need(watch.get('nonce') == identity['nonce'] and watch.get('pid') == identity['pid']
         and watch.get('startTicks') == identity['startTimeTicks']
         and watch.get('socketPath') == identity['socketPath']
         and watch.get('socketIdentity') == identity['socketIdentity'], 'original watcher identity')
    return dict(checked, baseline=baseline)


def sources(env):
    context = env['controlSource']
    directory = Path(context['directory'])
    need(context['manifestSHA256'] == SOURCE and directory.is_absolute()
         and directory.resolve(strict=True) == directory, 'original source identity')
    context['support'].recheck(context['records'])
    result = {}
    for name in ('ignored_guard_r15.py', 'ignored_watch_r15.py'):
        raw = context['files'][name]
        old = ' + 16200'
        new = ' + 21600'
        text = raw.decode()
        need(text.count(old) == 1 and new not in text, 'single deadline source anchor')
        adapted = text.replace(old, new, 1)
        need(adapted.replace(new, old, 1) == text, 'deadline-only reverse composition')
        result[name] = {'originalSHA256': sha(raw), 'adaptedSHA256': sha(adapted.encode()), 'source': adapted}
    return result


def _read(env, path, mode=0o400):
    return env['guard'].regular(path, mode=mode)


def _owner(env, raw):
    need(Path(env['controlSource']['directory']) == CONTROL, 'actual installed continuation source required')
    need(_read(env, AUTH) == raw, 'physical owner authorization')
    value = json.loads(raw)
    old_watch = unpack(value['originalWatchTerminal'])
    baseline = json.loads(_read(env, BASELINE))
    need(_read(env, Path(baseline['watcher']['statePath']), mode=0o600) == old_watch,
         'physical original terminal watcher differs')
    with env['guard'].database() as db:
        checked = authorization(raw, _read(env, BASELINE), old_watch, env['campaign']['restoration']['executionHost'], time.time())
        need(env['guard'].prefix(db, checked['nativePrefix']['throughSequence']) == checked['nativePrefix'], 'sealed native prefix changed')
    return checked


def _guard(env):
    adapted = sources(env)['ignored_guard_r15.py']
    module = types.ModuleType('continuation_guard_r15')
    module.__file__ = str(CONTROL / 'ignored_guard_r15.py')
    exec(compile(adapted['source'], module.__file__, 'exec'), module.__dict__)
    return module


def _exclusive(path, raw, mode=0o400):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _credential(raw, host, native_manifest, authorization_raw):
    value = json.loads(raw)
    need(type(value) is dict and value.get('schema') == 'sol-continuation-credential-receipt-r15'
         and value.get('state') == 'refreshed-existing-id' and value.get('executionHost') == host
         and value.get('sourceManifestSHA256') == native_manifest
         and value.get('authorizationSHA256') == sha(authorization_raw) and value.get('baselineSHA256') == BASE_SHA
         and type(value.get('candidateExpiresAtEpoch')) in (int, float)
         and value['candidateExpiresAtEpoch'] >= DEADLINE + 240
         and value.get('changedCredentialColumns') == ['value', 'time_updated']
         and all(value.get(key) is False for key in ('nativeInputSubmitted', 'providerTurnSubmitted', 'runtimeRestarted')),
         'actual refreshed credential receipt differs')
    return value


def stage(env, authorization_raw, transport):
    """After the separately launched watcher starts, compare and bind a derived baseline."""
    checked = _owner(env, authorization_raw)
    _credential(_read(env, DIRECTORY / 'credential/receipt.json', mode=0o600), checked['executionHost'], env['manifestSHA256'], authorization_raw)
    guard = _guard(env)
    worktree = checked['baseline']['binding']['caseIdentity']['path']
    state = guard.watcher(str(WATCH), None, worktree, SOURCE)
    need(state['jobStart'] == START and state['deadline'] == DEADLINE and state['events'] == 0, 'fresh watcher identity')
    snapshot = env['controlSnapshot']
    descriptor = checked['baseline']['snapshot'].get('publicReceipt')
    need(descriptor is not None and guard.public_receipt(descriptor['path'], checked['baseline']['binding']) == descriptor, 'actual public receipt')
    observed = snapshot.snapshot(Path(worktree), checked['baseline']['snapshot']['cohort'], descriptor)
    snapshot.compare(checked['baseline']['snapshot'], observed)
    need(observed == checked['baseline']['snapshot'], 'original snapshot differs')
    again = guard.watcher(str(WATCH), None, worktree, SOURCE)
    need(again['nonce'] == state['nonce'] and again['pid'] == state['pid'] and again['events'] == 0, 'watcher changed during snapshot')
    baseline = copy.deepcopy(checked['baseline'])
    baseline['binding']['deadlineEpoch'] = DEADLINE
    baseline['watcher'] = {'nonce': state['nonce'], 'statePath': str(WATCH), 'pid': state['pid'],
                           'startTimeTicks': state['startTicks'], 'socketPath': str(SOCKET), 'socketIdentity': state['socketIdentity']}
    raw = (json.dumps(baseline, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode()
    _exclusive(DERIVED, raw)
    guard.barrier(again, baseline['watcher'], sha(raw), None, operation='bind')
    watch_receipt = _verify_watch(env, types.SimpleNamespace(phase='wp0'), authorization_raw)
    result = {'schema': 'sol-continuation-window-stage-r15', 'authorizationSHA256': sha(authorization_raw),
            'originalBaselineSHA256': BASE_SHA, 'derivedBaseline': {'path': str(DERIVED), 'sha256': sha(raw), 'bytes': len(raw)},
            'watcherIdentity': baseline['watcher'],
            'sourceAdapters': {name: {key: item[key] for key in ('originalSHA256', 'adaptedSHA256')}
                               for name, item in sources(env).items()},
            'originalSnapshotPreserved': True, 'coverageGapBeforeNewWatcher': True,
            'watcherReceipt': watch_receipt, 'deadlineEpoch': DEADLINE, 'nativeEventsCreated': False}
    _exclusive(STAGE, (json.dumps(result, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode())
    return result


def _verify_watch(env, args, authorization_raw):
    """Run the original full guard under a read-only bubblewrap mount."""
    checked = _owner(env, authorization_raw)
    raw = _read(env, DERIVED)
    baseline = json.loads(raw)
    original = copy.deepcopy(checked['baseline'])
    need(baseline['snapshot'] == original['snapshot'] and baseline['binding'] == dict(original['binding'], deadlineEpoch=DEADLINE), 'derived baseline differs')
    need(args.phase in ('wp0', 'wp1', 'wp2-before', 'wp2-after'), 'explicit supported phase')
    adapter = sources(env)['ignored_guard_r15.py']
    factory = env['controlFactory']
    original_bootstrap = factory.BOOTSTRAP
    old = "exec(compile(verified['ignored_guard_r15.py'],entry,'exec'),{'__name__':'__main__','__file__':entry})"
    replacement = ("guard=verified['ignored_guard_r15.py']\n"
        "old=b' + 16200';new=b' + 21600'\n"
        "need(guard.count(old)==1 and new not in guard,'deadline adapter anchor')\n"
        "adapted=guard.replace(old,new,1)\n"
        "need(adapted.replace(new,old,1)==guard,'deadline adapter reversal')\n"
        "need(hashlib.sha256(adapted).hexdigest()==" + repr(adapter['adaptedSHA256']) + ",'deadline adapter digest')\n"
        "exec(compile(adapted,entry,'exec'),{'__name__':'__main__','__file__':entry})")
    need(original_bootstrap.count(old) == 1 and replacement not in original_bootstrap, 'factory bootstrap seam differs')
    bootstrap = original_bootstrap.replace(old, replacement, 1)
    need(bootstrap.replace(replacement, old, 1) == original_bootstrap, 'factory bootstrap reverse composition differs')
    binding = baseline['binding']
    expected = {'executionHost': checked['executionHost'], 'taskIntentSHA256': factory.TASK_INTENT,
                'caseCommit': '3c199f8ba92a808da542b387ef869dacf73cf9a2',
                'caseIdentity': binding['caseIdentity'], 'sourceManifestSHA256': SOURCE}
    argv = ['/usr/bin/bwrap', '--unshare-all', '--unshare-user', '--disable-userns', '--die-with-parent', '--new-session',
            '--cap-drop', 'ALL', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--perms', '1777',
            '--tmpfs', '/dev/shm', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'TMPDIR', '/dev/shm',
            '--chdir', '/dev/shm', '--', '/usr/bin/python3', '-I', '-c', bootstrap,
            str(CONTROL), SOURCE, str(DERIVED), sha(raw), str(len(raw)),
            json.dumps(expected, sort_keys=True, separators=(',', ':')), str(CONTROL / 'ignored_guard_r15.py'),
            'verify', '--source-directory', str(CONTROL), '--source-manifest-sha256', SOURCE,
            '--baseline', str(DERIVED), '--baseline-sha256', sha(raw), '--baseline-bytes', str(len(raw)),
            '--watch-state', str(WATCH), '--phase', args.phase, '--worktree', binding['caseIdentity']['path']]
    result = subprocess.run(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180, check=False)
    need(result.returncode == 0 and len(result.stdout) <= 1048576, 'read-only original guard failed')
    receipt = json.loads(result.stdout)
    need(set(receipt) == {'before', 'after', 'snapshotCompletedMonotonicNS'}
         and receipt['after']['sequence'] > receipt['before']['sequence']
         and receipt['after']['drainedMonotonicNS'] > receipt['snapshotCompletedMonotonicNS'], 'actual watcher drain required')
    receipt['continuationWindow'] = {'authorizationSHA256': sha(authorization_raw), 'originalBaselineSHA256': BASE_SHA,
        'derivedBaselineSHA256': sha(raw), 'deadlineEpoch': DEADLINE, 'originalC6': C6,
        'nativePrefix': checked['nativePrefix'], 'sourceManifestSHA256': SOURCE}
    return receipt


def verify(env, args, authorization_raw):
    stage_raw = _read(env, STAGE)
    saved = json.loads(stage_raw)
    need(saved.get('schema') == 'sol-continuation-window-stage-r15'
         and saved.get('authorizationSHA256') == sha(authorization_raw)
         and saved.get('originalBaselineSHA256') == BASE_SHA and saved.get('originalSnapshotPreserved') is True
         and saved.get('coverageGapBeforeNewWatcher') is True and saved.get('deadlineEpoch') == DEADLINE,
         'physical stage authorization differs')
    result = _verify_watch(env, args, authorization_raw)
    need(saved.get('derivedBaseline', {}).get('sha256') == result['continuationWindow']['derivedBaselineSHA256'],
         'physical stage baseline differs')
    need(saved.get('watcherIdentity', {}).get('nonce') == result['before'].get('nonce')
         == result['after'].get('nonce'), 'physical stage watcher differs')
    return result


def check_state(state, env):
    """Pure replay of the compact state, with only explicit read-only resolvers."""
    continuation = state.get('continuationWindow')
    need(type(continuation) is dict and set(continuation) == {'schema', 'authorization', 'credentialReceipt', 'watcherReceipt'}
         and continuation['schema'] == 'sol-continuation-window-state-r15', 'exact continuation state required')
    raw_auth = unpack(continuation['authorization'])
    original_raw = env['readControlBaseline']({'path': str(BASELINE), 'sha256': BASE_SHA, 'bytes': BASE_BYTES})
    auth_value = json.loads(raw_auth)
    stage_raw = unpack(continuation['watcherReceipt'])
    stage_value = json.loads(stage_raw)
    observed = stage_value.get('watcherReceipt', {}).get('after', {}).get('updatedAt')
    need(type(observed) in (int, float), 'actual continuation stage observation time required')
    checked = authorization(raw_auth, original_raw, unpack(auth_value['originalWatchTerminal']),
                            env['campaign']['restoration']['executionHost'], observed)
    credential_raw = unpack(continuation['credentialReceipt'])
    _credential(credential_raw, checked['executionHost'], env['manifestSHA256'], raw_auth)
    need(stage_value.get('schema') == 'sol-continuation-window-stage-r15'
         and stage_value.get('authorizationSHA256') == sha(raw_auth)
         and stage_value.get('originalBaselineSHA256') == BASE_SHA
         and stage_value.get('originalSnapshotPreserved') is True
         and stage_value.get('coverageGapBeforeNewWatcher') is True
         and stage_value.get('deadlineEpoch') == DEADLINE and stage_value.get('nativeEventsCreated') is False,
         'actual continuation stage receipt differs')
    identity = stage_value['watcherIdentity']
    need(type(identity) is dict and set(identity) == {'nonce', 'statePath', 'pid', 'startTimeTicks', 'socketPath', 'socketIdentity'}
         and identity['statePath'] == str(WATCH) and identity['socketPath'] == str(SOCKET)
         and type(identity['pid']) is int and identity['pid'] > 1, 'exact new watcher identity required')
    baseline = copy.deepcopy(checked['baseline'])
    baseline['binding']['deadlineEpoch'] = DEADLINE
    baseline['watcher'] = identity
    expected_raw = (json.dumps(baseline, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode()
    descriptor = {'path': str(DERIVED), 'sha256': sha(expected_raw), 'bytes': len(expected_raw)}
    need(stage_value['derivedBaseline'] == descriptor, 'derived baseline descriptor differs')
    expected_adapters = {name: {key: item[key] for key in ('originalSHA256', 'adaptedSHA256')}
                         for name, item in sources(env).items()}
    need(stage_value['sourceAdapters'] == expected_adapters, 'qualified source adaptations differ')
    progress = stage_value['watcherReceipt']
    need(progress['before']['dirty'] is False and progress['after']['dirty'] is False
         and progress['after']['sequence'] > progress['before']['sequence']
         and progress['after']['drainedMonotonicNS'] > progress['snapshotCompletedMonotonicNS']
         and progress['before']['baselineSHA256'] == descriptor['sha256'] == progress['after']['baselineSHA256']
         and progress['before']['nonce'] == identity['nonce'] == progress['after']['nonce'], 'actual stage watcher progress differs')
    return {'schema': 'sol-continuation-window-checked-r15', 'authorizationSHA256': sha(raw_auth),
            'credentialReceiptSHA256': sha(credential_raw), 'watcherReceiptSHA256': sha(stage_raw),
            'derivedBaseline': descriptor, 'watcherIdentity': identity, 'deadlineEpoch': DEADLINE,
            'coverageGapBeforeNewWatcher': True, 'originalC6': C6}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('watch',))
    parser.parse_args()
    need(sys.platform.startswith('linux') and AUTH.resolve(strict=True) == AUTH, 'actual hosted authorization path')
    info = AUTH.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid()
         and stat.S_IMODE(info.st_mode) == 0o400, 'owner authorization file protection')
    raw = AUTH.read_bytes()
    value = json.loads(raw)
    baseline_raw = BASELINE.read_bytes()
    checked = authorization(raw, baseline_raw, unpack(value['originalWatchTerminal']), value['executionHost'], time.time())
    manifest_raw = (CONTROL / 'source-manifest.json').read_bytes()
    need(sha(manifest_raw) == SOURCE, 'original qualified source manifest')
    manifest = json.loads(manifest_raw)
    roster = {item['path']: item for item in manifest['files']}
    need(len(roster) == len(manifest['files']), 'exact source roster')
    files = {}
    for name in ('ignored_guard_r15.py', 'ignored_snapshot_r15.py', 'ignored_watch_r15.py'):
        path = CONTROL / name
        need(path.resolve(strict=True) == path, 'physical source member')
        content = path.read_bytes()
        need(len(content) == roster[name]['bytes'] and sha(content) == roster[name]['sha256'], 'qualified source member')
        files[name] = content
    guard = types.ModuleType('continuation_original_guard')
    guard.__file__ = str(CONTROL / 'ignored_guard_r15.py')
    exec(compile(files['ignored_guard_r15.py'], guard.__file__, 'exec'), guard.__dict__)
    snapshot = guard.load_source(str(CONTROL), SOURCE)
    sys.modules['ignored_snapshot_r15'] = snapshot
    old = files['ignored_watch_r15.py'].decode()
    before, after = ' + 16200', ' + 21600'
    need(old.count(before) == 1 and after not in old, 'watch deadline source anchor')
    derived = old.replace(before, after, 1)
    need(derived.replace(after, before, 1) == old, 'watch source reverse')
    cohort = (json.dumps(checked['baseline']['snapshot']['cohort'], sort_keys=True, separators=(',', ':')) + '\n').encode()
    _exclusive(COHORT, cohort)
    watcher = types.ModuleType('continuation_original_watch')
    watcher.__file__ = str(CONTROL / 'ignored_watch_r15.py')
    exec(compile(derived, watcher.__file__, 'exec'), watcher.__dict__)
    args = argparse.Namespace(worktree=checked['baseline']['binding']['caseIdentity']['path'], cohort=str(COHORT),
        baseline=str(DERIVED), state=str(WATCH), nonce=secrets.token_hex(32), source_manifest_sha256=SOURCE,
        socket=str(SOCKET), job_start=START, deadline=DEADLINE)
    watcher.run(args)


if __name__ == '__main__':
    main()
