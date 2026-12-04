"""Isolated, verified access to the preserved R15 policy package."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import sys
import types

POLICY = 'aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5'
LIMIT = 128 * 1024 * 1024


def need(ok, reason):
    if not ok:
        raise ValueError('Retry policy: ' + reason)


def read(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical source path required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(__import__('stat').S_ISREG(before.st_mode) and before.st_nlink == 1
             and before.st_uid == os.getuid() and before.st_size <= LIMIT, 'Invalid source file')
        raw = stream.read(LIMIT + 1)
        after = os.fstat(stream.fileno())
    fields = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns')
    need(len(raw) == before.st_size and all(getattr(before, k) == getattr(after, k)
         == getattr(path.lstat(), k) for k in fields), 'Source changed while reading')
    return raw


def main():
    sys.dont_write_bytecode = True
    request = json.load(sys.stdin)
    directory = Path(request['priorDirectory'])
    raw = read(directory / 'source-manifest.json')
    need(hashlib.sha256(raw).hexdigest() == POLICY, 'Preserved policy manifest changed')
    manifest = json.loads(raw)
    need(manifest.get('entrypoint') == 'native_bridge_r15.py' and isinstance(manifest.get('files'), list),
         'Preserved policy source roster required')
    files = {}
    for row in manifest['files']:
        name = row['path']
        path = PurePosixPath(name)
        need(not path.is_absolute() and '..' not in path.parts and str(path) == name and name not in files,
             'Unsafe or duplicate source member')
        value = read(directory / name)
        need(len(value) == row['bytes'] and hashlib.sha256(value).hexdigest() == row['sha256'],
             'Preserved policy source member changed')
        files[name] = value
    need('native_bridge_r15.py' in files, 'Policy entrypoint missing')
    entry = types.ModuleType('isolated_prior_entry')
    entry.__file__ = str(directory / 'native_bridge_r15.py')
    sys.modules[entry.__name__] = entry
    exec(compile(files['native_bridge_r15.py'], entry.__file__, 'exec'), entry.__dict__)
    paths = request['directories']
    env = entry.bootstrap(directory, POLICY, restorer_directory=paths['restorer'],
        credentials_directory=paths['credentials'], native_directory=paths['nativeR6'],
        historical_handoff_directory=paths['historicalHandoff'], handoff_directory=paths['handoff'],
        legacy_directory=paths['legacyRestorer'])
    b, p = env['common'], env['prepare']
    campaign = b.unpack(request['campaign'])
    qualification = b.parsed(b.unpack(request['priorQualification']))
    identity = {'runID': 47226431049, 'jobID': 144684828110, 'attempt': 1,
                'sourceCommit': '6465a0241d1ea7c1fba6343dac84466c52cc6a37', 'testsRun': 70}
    modules = {row['path']: row['sha256'] for row in manifest['files']}
    qualified = p.qualified_source(qualification, env, raw, POLICY, identity, b.WORKFLOW, modules, 'priorRetryPolicy')
    if request['mode'] == 'prepare-review':
        prepared = p.prepare_review(campaign, b.unpack(request['validationPreparation']),
                                    b.unpack(request['validationObservation']), POLICY, env)
        first_raw = b.unpack(request['firstPreparation'])
        b.need(b.parsed(first_raw) == prepared, 'Original review preparation changed')
        observed = b.parsed(b.unpack(request['firstObservation']))
        p.checked_observation(prepared, observed, env)
        marker_raw = b.unpack(request['firstAttempt'])
        marker = b.parsed(marker_raw)
        b.need(marker.get('schema') == 'sol-native-recovery-attempt-r15'
               and marker.get('state') == 'attempted' and marker.get('phase') == 'review'
               and marker.get('executionHost') == prepared['executionHost']
               and marker.get('sourceManifestSHA256') == POLICY
               and marker.get('campaignSHA256') == prepared['campaign']['sha256']
               and marker.get('beforeSequence') == prepared['expectedSequence']
               and marker.get('preparationSHA256') == observed['preparationSHA256'] == b.sha(first_raw)
               and marker.get('requestSHA256') == observed['requestSHA256'] == prepared['request']['sha256']
               and observed['attemptSHA256'] == b.sha(marker_raw)
               and marker.get('automaticRetryAllowed') is False
               and marker.get('baselinePrefix') == marker['before']['baselinePrefix'] == observed['guard']['baselinePrefix'],
               'Original consumed marker differs')
        result = env['contract'].bind_review(prepared, observed)
        b.need(result['state'] == 'terminal-without-review-receipt', 'Original native review must have no receipt')
        authority = p.authority(campaign, first_raw, b.unpack(request['firstObservation']), POLICY, env)
        context = {key: value for key, value in authority.items() if key not in
                   ('schema', 'sourceManifestSHA256', 'sources', 'result', 'readyForPresentation',
                    'parentTerminalSequence', 'parentNativeStopSequence')}
        value = {'preparation': prepared, 'originalResult': result, 'qualification': qualified,
                 'policyContext': context}
    elif request['mode'] == 'live-guard':
        need(sys.platform.startswith('linux') and directory == Path(b.ROOT) / 'operator/native-round-source-r15',
             'Live guard requires the original installed Linux policy source')
        for name in ('source-manifest.json', *files):
            need(__import__('stat').S_IMODE((directory / name).lstat().st_mode) == 0o400,
                 'Installed prior policy source must be read-only')
        prepared = p.validate_preparation(campaign, request['policyPreparation'], POLICY, env)
        bound = env['campaign']
        context = env['restore'].load_context(Path(request['transportDirectory']),
                                             bound['restoration']['transportPins'])
        value = env['guard'].guard(prepared, context, env, expected=request['expected'],
                                   idle=request['idle'], admission=request['admission'])
    elif request['mode'] in ('guard', 'authority-view'):
        prepared = request['policyPreparation']
        p.validate_preparation(campaign, prepared, POLICY, env)
        derived = dict(prepared, expectedSequence=7798)
        observed = request['policyObservation'].copy()
        observed['schema'] = 'sol-native-c2-round-observation-r14'
        observed['sourceManifestSHA256'] = POLICY
        observed['preparationSHA256'] = b.sha(b.encoded(derived))
        # Derived only for the pure policy; actual source and collector are retained separately.
        observed['r15Provenance'] = dict(observed['r15Provenance'], sourceManifestSHA256=POLICY)
        observed['guard'] = dict(observed['guard'], sourceManifestSHA256=POLICY)
        p.checked_observation(derived, observed, env, terminal=request['mode'] == 'authority-view')
        result = env['contract'].bind_review(derived, observed) if request['mode'] == 'authority-view' else None
        value = {'schema': 'sol-native-review-retry-policy-result-r15',
                 'policyOnly': True, 'result': result}
    else:
        raise ValueError('Unsupported isolated policy mode')
    sys.stdout.buffer.write(b.encoded(value))


if __name__ == '__main__':
    main()
