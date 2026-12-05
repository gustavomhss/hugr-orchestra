#!/usr/bin/env python3
"""Qualified R15 source loader and explicit fresh native planning/review CLI."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import types

sys.dont_write_bytecode = True

LIMIT = 128 * 1024 * 1024

def need(ok, reason):
    if not ok:
        raise ValueError('R15 source: ' + reason)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def read(path, limit=64 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
             and 0 <= before.st_size <= limit, 'Bounded owner file required')
        raw = stream.read(limit + 1); after = os.fstat(stream.fileno())
    fields = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns')
    need(len(raw) == before.st_size and all(getattr(before, key) == getattr(after, key) ==
         getattr(path.lstat(), key) for key in fields), 'Source changed while reading')
    return raw

def member_key(manifest, manifest_sha):
    need(type(manifest) is dict and type(manifest.get('files')) is list and manifest['files'],
         'Explicit source manifest and nonempty roster required')
    if manifest_sha == '14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab':
        need(manifest.get('schema') == 'sol-v11-transport-restore-source-r13'
             and type(manifest.get('revision')) is int and manifest['revision'] == 2
             and type(manifest.get('expectedTestCount')) is int and manifest['expectedTestCount'] == 42
             and 'testCount' not in manifest and 'entrypoint' not in manifest
             and len(manifest['files']) == 9, 'Exact historical R13 restorer manifest contract required')
        key, entrypoint = 'file', 'driver_r13.py'
    else:
        need(type(manifest.get('testCount')) is int and manifest['testCount'] > 0
             and type(manifest.get('entrypoint')) is str and manifest['entrypoint'],
             'Current source entrypoint and actual test count required')
        key, entrypoint = 'path', manifest['entrypoint']
    rows = manifest['files']
    need(all(type(row) is dict and type(row.get(key)) is str for row in rows),
         'Source member spelling differs from its qualified manifest contract')
    names = [row[key] for row in rows]
    need(len(names) == len(set(names)) and entrypoint in names,
         'Unique complete source roster and qualified entrypoint required')
    return key

def package(directory, manifest_sha):
    directory = Path(directory)
    raw = read(directory / 'source-manifest.json')
    need(re.fullmatch('[a-f0-9]{64}', manifest_sha or '') is not None and sha(raw) == manifest_sha,
         'Exact source manifest required')
    manifest = json.loads(raw)
    key = member_key(manifest, manifest_sha)
    files = {}
    for row in manifest['files']:
        name = row[key]
        relative = PurePosixPath(name)
        need(not relative.is_absolute() and '..' not in relative.parts and str(relative) == name
             and name != 'source-manifest.json', 'Unsafe source member')
        value = read(directory / name)
        need(type(row['bytes']) is int and len(value) == row['bytes'] and sha(value) == row['sha256'],
             'Qualified source member changed: ' + name)
        files[name] = value
    return raw, manifest, files

def load(name, raw, path):
    module = types.ModuleType(name); module.__file__ = str(path); sys.modules[name] = module
    try:
        exec(compile(raw, str(path), 'exec'), module.__dict__)
    except BaseException:
        sys.modules.pop(name, None)
        raise
    return module

def bootstrap(directory, manifest_sha, *, restorer_directory, credentials_directory, native_directory,
              historical_handoff_directory, handoff_directory, legacy_directory):
    directory = Path(directory)
    raw, manifest, files = package(directory, manifest_sha)
    need(manifest['schema'] == 'sol-native-recovery-bridge-source-r15'
         and manifest['entrypoint'] == 'native_bridge_r15.py'
         and read(Path(__file__).resolve()) == files['native_bridge_r15.py'], 'Running qualified R15 entrypoint differs')
    control_members = {'bridge_control_addendum_r15.py', 'control_plan_phases_r15.py', 'control_publish_r15.py',
                       'c6_control_addendum_r15.py', 'run_c6_control_addendum_r15.sh'}
    if control_members.intersection(files) or 'controlAddendumSourceManifestSHA256' in manifest:
        need(control_members <= set(files)
             and re.fullmatch('[a-f0-9]{64}', manifest.get('controlAddendumSourceManifestSHA256', '')) is not None,
             'New control generation requires the complete control roster and pinned source')
    pins = manifest['dependencies']
    need(set(pins) == {'nativeR6', 'historicalHandoff', 'handoffR14', 'restorer', 'credentials', 'legacyRestorer'},
         'Complete fixed external dependency graph required')
    mac_host = None
    if 'mac_host_r15.py' in files:
        mac_host = load('mac_host_r15', files['mac_host_r15.py'], directory / 'mac_host_r15.py')
    common = load('bridge_common_r15', files['bridge_common_r15.py'], directory / 'bridge_common_r15.py')
    need(pins['nativeR6'] == common.NATIVE_MANIFEST and pins['historicalHandoff'] == common.HANDOFF_MANIFEST
         and pins['handoffR14'] == '0872cf97567541edf7949dcd5c2db8287b31ef2ada2467b7e8737937b8760b97'
         and pins['legacyRestorer'] == '14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab',
         'Historical qualified generations changed')
    directories = {'restorer': Path(restorer_directory), 'credentials': Path(credentials_directory),
        'nativeR6': Path(native_directory), 'historicalHandoff': Path(historical_handoff_directory),
        'handoff': Path(handoff_directory), 'legacyRestorer': Path(legacy_directory)}
    external = {}
    for key, target in directories.items():
        pin_key = 'handoffR14' if key == 'handoff' else key
        external[key] = package(target, pins[pin_key])
    native_raw, native_manifest, native_files = external['nativeR6']
    historical_entry = load('r15_verified_native_r6_entry', native_files['native_c2_round_r14.py'],
                            directories['nativeR6'] / 'native_c2_round_r14.py')
    historical_contract, historical_prepare, historical_runtime, old_env = historical_entry.bootstrap(
        directories['nativeR6'], pins['nativeR6'], directories['historicalHandoff'])
    need(sha(native_files['qualified_qualification_r13.py']) == common.QUALIFIER_SHA256
         and sha(native_files['c6_launch_env_r14.py']) == common.C6_ENVIRONMENT_HELPER_SHA256,
         'Qualification verifier or original launch primitive changed')
    restoration_files = external['restorer'][2]
    restoration_contract = load('restore_r15', restoration_files['restore_r15.py'],
                                directories['restorer'] / 'restore_r15.py')
    restored = restoration_contract.bootstrap(directories['restorer'], pins['restorer'], directories['legacyRestorer'])
    credential_files = external['credentials'][2]
    credential_modules = {}
    for name in ('credentials_r15', 'credential_runtime_r15', 'credential_cold_r15', 'custody_common_r11'):
        credential_modules[name] = load(name, credential_files[name + '.py'], directories['credentials'] / (name + '.py'))
    load('bridge_additive_r15', files['bridge_additive_r15.py'], directory / 'bridge_additive_r15.py')
    load('bridge_archived_plan_r15', files['bridge_archived_plan_r15.py'], directory / 'bridge_archived_plan_r15.py')
    own = {}
    for name in ('bridge_contract_r15', 'bridge_guard_r15', 'bridge_composition_r15', 'bridge_runtime_r15'):
        own[name] = load(name, files[name + '.py'], directory / (name + '.py'))
    for name in ('continuation_window_r15', 'continuation_credential_r15', 'continuation_review_r15'):
        if name + '.py' in files:
            own[name] = load(name, files[name + '.py'], directory / (name + '.py'))
    if 'bridge_control_addendum_r15.py' in files:
        own['bridge_control_addendum_r15'] = load('bridge_control_addendum_r15', files['bridge_control_addendum_r15.py'],
                                                  directory / 'bridge_control_addendum_r15.py')
    if 'c6_control_addendum_r15.py' in files:
        own['c6_control_addendum_r15'] = load('c6_control_addendum_r15', files['c6_control_addendum_r15.py'],
                                              directory / 'c6_control_addendum_r15.py')
    for name in ('mac_campaign_r15', 'mac_c6_r15', 'mac_control_r15', 'historical_control_r15'):
        if name + '.py' in files:
            own[name] = load(name, files[name + '.py'], directory / (name + '.py'))
    if 'control_plan_phases_r15.py' in files:
        own['control_plan_phases_r15'] = load('control_plan_phases_r15', files['control_plan_phases_r15.py'],
                                              directory / 'control_plan_phases_r15.py')
    if 'control_publish_r15.py' in files:
        own['control_publish_r15'] = load('control_publish_r15', files['control_publish_r15.py'],
                                         directory / 'control_publish_r15.py')
    env = {'files': files, 'ownFiles': files, 'manifestRaw': raw, 'manifest': manifest,
        'manifestSHA256': manifest_sha, 'sourceDirectory': directory,
        'dependencyPins': dict(pins), 'directories': directories, 'external': external,
        'nativeManifestRaw': native_raw, 'nativeFiles': native_files, 'handoffFiles': external['handoff'][2],
        'historicalContract': historical_contract, 'historicalPrepare': historical_prepare,
        'historicalRuntime': historical_runtime, 'nativeModules': old_env['modules'], 'modules': old_env['modules'],
        'validationEnvelope': historical_prepare.validation_envelope, 'qualifier': old_env['qualifier'],
        'launch': historical_runtime.launch, 'restore': restored['helper'],
        'restorationContract': restoration_contract,
        'credentials': credential_modules['credentials_r15'],
        'credentialRuntime': credential_modules['credential_runtime_r15'],
        'credentialsEntry': credential_modules['credential_cold_r15'],
        'prepare': own['bridge_contract_r15'], 'guard': own['bridge_guard_r15'],
        'runtime': own['bridge_runtime_r15'], 'common': common,
        'wrapperSHA256': sha(files['run_c6_r15.sh'])}
    if mac_host is not None:
        env['macHost'] = mac_host
    if 'mac_campaign_r15' in own:
        env['macCampaign'] = own['mac_campaign_r15']
    if 'mac_c6_r15' in own:
        env['macC6'] = own['mac_c6_r15']
    if 'mac_control_r15' in own:
        env['macControl'] = own['mac_control_r15']
    if 'historical_control_r15' in own:
        env['macHistoricalControl'] = own['historical_control_r15']
    if 'bridge_control_addendum_r15' in own:
        env['controlAddendum'] = own['bridge_control_addendum_r15']
    if 'c6_control_addendum_r15' in own:
        env['controlC6Adapter'] = own['c6_control_addendum_r15']
    if 'control_plan_phases_r15' in own:
        env['controlPlanPhases'] = own['control_plan_phases_r15']
    if 'control_publish_r15' in own:
        env['controlPublication'] = own['control_publish_r15']
    if 'continuation_window_r15' in own:
        env['continuationWindow'] = own['continuation_window_r15']
    if 'continuation_credential_r15' in own:
        env['continuationCredential'] = own['continuation_credential_r15']
    if 'continuation_review_r15' in own:
        env['continuationReviewer'] = own['continuation_review_r15']
    env['captureContinuationState'] = lambda: continuation_state(env)
    composition = own['bridge_composition_r15']
    env['contract'] = composition.contract(env)
    env['documents'] = composition.documents(env, env['contract'])
    p, g, runtime = env['prepare'], env['guard'], env['runtime']
    facade = types.SimpleNamespace(
        documentary_plan=lambda plan, actual_env: p.documentary_plan(plan, actual_env),
        check_c6=lambda report, plan, observed, modules: p.check_c6(report, plan, observed, modules, env),
        plan_of=p.plan_of, phase_dir=p.phase_dir)
    env['engine'] = composition.engine(env, env['contract'], facade, g)
    env['io'] = types.SimpleNamespace(regular=g.regular,
        output=lambda target, name, value: runtime.output(env, target, name, value))
    configure_mac(env)
    return env

def configure_mac(env):
    """Install qualified read-only collectors for the explicitly bound Mac continuation."""
    binding = getattr(env['common'], '_mac_binding', None)
    if binding is None:
        return
    need({'macHost', 'macCampaign', 'macControl', 'macHistoricalControl'} <= set(env),
         'Complete qualified Mac continuation source required')
    history = {'campaign': {'restoration': {}}}
    env['historicalControlEnv'] = history
    handoff = load('r15_mac_qualification_handoff', env['files']['handoff_bridge_r15.py'],
                   env['sourceDirectory'] / 'handoff_bridge_r15.py')
    def source_qualification(raw):
        return handoff.source_qualification(env['common'].parsed(raw), env, env['manifestSHA256'])
    def owner_authorization(raw):
        need(sha(raw) == 'c3c87386710f1c9383824ad54a44dde0836b16e08707cc3c8a480a7a6cb47ed0',
             'Actual direct owner Mac addendum receipt required')
        value = env['common'].parsed(raw)
        need(value.get('ownerReply') == 'autorizo', 'Direct owner authorization differs')
        return {'ownerAuthorized': True, 'receiptSHA256': sha(raw), 'nativeApprovalCreated': False}
    def bound_evidence(binding_raw, runtime_raw):
        path = os.environ.get('ORCHESTRA_SOL_MAC_BINDING')
        pin = os.environ.get('ORCHESTRA_SOL_MAC_BINDING_SHA256')
        need(isinstance(path, str) and isinstance(pin, str), 'Actual Mac binding environment required')
        verified = env['macHost'].read_binding(path, pin)
        actual = env['macHost'].private(path)
        need(verified == binding and actual == binding_raw and sha(actual) == pin,
             'Mac continuation binding is not the installed trusted binding')
        reference = binding['runtimeQualification']
        need(type(reference) is dict and type(reference.get('path')) is str
             and re.fullmatch('[a-f0-9]{64}', reference.get('sha256', '')) is not None,
             'Exact runtime qualification reference required')
        qualified = env['macHost'].private(reference['path'])
        need(qualified == runtime_raw and sha(qualified) == reference['sha256'],
             'Mac continuation runtime qualification differs from trusted file')
    def historical_control(raw):
        reference = binding['historicalControlConfig']
        need(type(reference) is dict and set(reference) == {'path', 'sha256'},
             'Exact historical collector configuration reference required')
        config_raw = env['macHost'].private(reference['path'])
        need(sha(config_raw) == reference['sha256'], 'Historical collector configuration changed')
        result = env['macHistoricalControl'].check(reference['path'], raw)
        need(type(result) is dict and set(result) == {'schema', 'checked', 'campaignRestoration'}
             and result['schema'] == 'sol-checked-historical-control-r15-v1',
             'Original qualified historical verifier result required')
        history['campaign']['restoration'] = result['campaignRestoration']
        return result['checked']
    env.update(checkMacBoundEvidence=bound_evidence,
               checkMacSourceQualification=source_qualification,
               checkMacOwnerAuthorization=owner_authorization,
               checkHistoricalControlProof=historical_control)

def bound(args, name):
    raw = read(getattr(args, name), LIMIT)
    expected = getattr(args, name + '_sha256')
    need(re.fullmatch('[a-f0-9]{64}', expected or '') and sha(raw) == expected,
         'Exact retained input required: ' + name)
    return raw

def continuation_state(env):
    window = env.get('continuationWindow')
    if window is None or not os.path.lexists(window.AUTH):
        return None
    files = {'authorization': (window.AUTH, 0o400),
             'credentialReceipt': (window.DIRECTORY / 'credential/receipt.json', 0o600),
             'watcherReceipt': (window.STAGE, 0o400)}
    state = {'schema': 'sol-continuation-window-state-r15',
             **{key: env['common'].asset(env['guard'].regular(path, mode=mode))
                for key, (path, mode) in files.items()}}
    window.check_state({'continuationWindow': state}, env)
    return state

def sandbox_control_guard(env, factory, context, args):
    """Run the qualified watcher comparison with the factory's read-only sandbox."""
    control = env['controlAddendum']
    need(env.get('controlInstalled') is True and sys.platform.startswith('linux') and
         args.source_directory == control.CONTROL_SOURCE_DIRECTORY and
         args.source_manifest_sha256 == context['manifestSHA256'] and
         args.baseline == control.BASELINE_PATH and args.watch_state == control.WATCH_PATH and
         args.worktree == env['common'].CASE and args.phase in ('wp0', 'wp1', 'wp2-before', 'wp2-after') and
         re.fullmatch('[a-f0-9]{64}', args.baseline_sha256 or '') and
         type(args.baseline_bytes) is int and 0 < args.baseline_bytes <= LIMIT,
         'Exact installed control guard inputs required')
    context['support'].recheck(context['records'])
    raw = env['guard'].regular(Path(args.baseline), mode=0o400)
    need(len(raw) == args.baseline_bytes and sha(raw) == args.baseline_sha256,
         'Control baseline changed')
    baseline = json.loads(raw)
    window = env.get('continuationWindow')
    if window is not None and os.path.lexists(window.AUTH):
        receipt = window.verify(env, args, env['guard'].regular(window.AUTH, mode=0o400))
        need(set(receipt) == {'before', 'after', 'snapshotCompletedMonotonicNS', 'continuationWindow'},
             'Exact separate continuation progress receipt required')
        env['continuationWindowProgress'] = receipt.pop('continuationWindow')
        return receipt
    expected = {'executionHost': env['campaign']['restoration']['executionHost'],
                'taskIntentSHA256': factory.TASK_INTENT,
                'caseCommit': '3c199f8ba92a808da542b387ef869dacf73cf9a2',
                'caseIdentity': baseline['binding']['caseIdentity'],
                'sourceManifestSHA256': context['manifestSHA256']}
    expected_json = json.dumps(expected, sort_keys=True, separators=(',', ':'))
    argv = ['/usr/bin/bwrap', '--unshare-all', '--unshare-user', '--disable-userns', '--die-with-parent',
            '--new-session', '--cap-drop', 'ALL', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
            '--perms', '1777', '--tmpfs', '/dev/shm', '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin',
            '--setenv', 'TMPDIR', '/dev/shm', '--chdir', '/dev/shm', '--', '/usr/bin/python3', '-I', '-c',
            factory.BOOTSTRAP, args.source_directory, args.source_manifest_sha256, args.baseline,
            args.baseline_sha256, str(args.baseline_bytes), expected_json,
            args.source_directory + '/ignored_guard_r15.py', 'verify', '--source-directory', args.source_directory,
            '--source-manifest-sha256', args.source_manifest_sha256, '--baseline', args.baseline,
            '--baseline-sha256', args.baseline_sha256, '--baseline-bytes', str(args.baseline_bytes),
            '--watch-state', args.watch_state, '--phase', args.phase, '--worktree', args.worktree]
    result = subprocess.run(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180, check=False)
    if result.returncode != 0:
        raise ValueError('R15 source: Qualified readonly control guard failed: returnCode=' + str(result.returncode)
                         + ' stderrBytes=' + str(len(result.stderr)) + ' stderrSHA256=' + sha(result.stderr)
                         + ' stderr=' + result.stderr[:4096].decode('utf-8', errors='replace'))
    need(len(result.stdout) <= 1024 * 1024,
         'Qualified readonly control guard failed: oversized stdout bytes=' + str(len(result.stdout))
         + ' sha256=' + sha(result.stdout))
    try:
        value = json.loads(result.stdout)
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError('R15 source: Qualified readonly control guard failed: malformed stdout bytes='
                         + str(len(result.stdout)) + ' sha256=' + sha(result.stdout)) from error
    need(type(value) is dict and set(value) == {'before', 'after', 'snapshotCompletedMonotonicNS'} and
         type(value['before']) is dict and type(value['after']) is dict and
         type(value['snapshotCompletedMonotonicNS']) is int and
         type(value['before'].get('sequence')) is int and type(value['after'].get('sequence')) is int and
         value['after']['sequence'] > value['before']['sequence'] and
         type(value['after'].get('drainedMonotonicNS')) is int and
         value['after']['drainedMonotonicNS'] > value['snapshotCompletedMonotonicNS'] and
         all(item.get('dirty') is False and item.get('baselineSHA256') == args.baseline_sha256 and
             item.get('sourceManifestSHA256') == args.source_manifest_sha256 for item in (value['before'], value['after'])),
         'Actual watcher progress receipt required')
    context['support'].recheck(context['records'])
    return value

def configure_control(env, control_directory, frozen_directory, getter_directory, *, require_installed=False):
    """Load the separately qualified control package from its pinned verified roster."""
    directory = Path(control_directory)
    pin = env['manifest'].get('controlAddendumSourceManifestSHA256')
    raw, manifest, files = package(directory, pin)
    need(manifest.get('schema') == 'sol-control-addendum-source-r15'
         and manifest.get('entrypoint') == 'coercion_addendum_r15.py'
         and manifest.get('guardEntrypoint') == 'ignored_guard_r15.py'
         and {'coercion_addendum_r15.py', 'workflow_addendum_r15.py', 'public_install_r15.py', 'workspace_catalog_3c.json',
              'fixtures/original-relay-workflow.json'} <= set(files),
         'Exact separate control source package required')
    if require_installed:
        need(sys.platform.startswith('linux'), 'Installed control source requires Linux')
        need(str(directory) == env['controlAddendum'].CONTROL_SOURCE_DIRECTORY,
             'Exact installed control source directory required')
        expected = {'source-manifest.json', *files}
        actual = set()
        for root, dirs, names in os.walk(directory, followlinks=False):
            need(all(not (Path(root) / name).is_symlink() for name in dirs + names),
                 'Control source cannot contain symlinks')
            actual.update(str((Path(root) / name).relative_to(directory)) for name in names)
        need(actual == expected, 'Complete installed control source roster required')
        for name in expected:
            need(stat.S_IMODE((directory / name).lstat().st_mode) == 0o400,
                 'Installed control source members must be readonly')
    coercion = load('r15_verified_control_coercion', files['coercion_addendum_r15.py'], directory / 'coercion_addendum_r15.py')
    context = coercion.load_source(directory, pin, Path(frozen_directory), Path(getter_directory))
    need(context['manifestRaw'] == raw and context['files'] == files, 'Control loader source bytes changed')
    if require_installed:
        need(all(record['mode'] == '0400' for record in context['records'].values()),
             'Control, frozen and getter source files must remain readonly')
    factory = load('r15_verified_control_factory', files['workflow_addendum_r15.py'], directory / 'workflow_addendum_r15.py')
    snapshot = load('r15_verified_control_snapshot', files['ignored_snapshot_r15.py'], directory / 'ignored_snapshot_r15.py')
    env.update(controlSource=context, controlCoercion=coercion, controlFactory=factory,
               controlSnapshot=snapshot, controlInstalled=require_installed)
    env['controlGuard'] = types.SimpleNamespace(verify=lambda args: sandbox_control_guard(env, factory, context, args))
    need('bridge_control_addendum_r15.py' in env['files'], 'Qualified native addendum verifier required')
    verifier = env['controlAddendum']
    env['readControlBaseline'] = lambda descriptor: env['guard'].regular(Path(descriptor['path']), mode=0o400)
    env['readControlPublicInstall'] = lambda descriptor: env['guard'].regular(Path(descriptor['path']), mode=0o400)
    def checked(proof_raw, *, read_baseline=None, read_public_install=None):
        need(type(proof_raw) is bytes and len(proof_raw) <= 32 * 1024 * 1024,
             'Bounded control proof required')
        scoped = dict(env)
        if read_baseline is not None:
            scoped['readControlBaseline'] = read_baseline
        if read_public_install is not None:
            scoped['readControlPublicInstall'] = read_public_install
        return verifier.check_proof(proof_raw, scoped)
    env['checkControlAddendumProof'] = checked
    return context

def require_installed_sources(env, directory):
    b = env['common']
    control = 'controlAddendumSourceManifestSHA256' in env['manifest']
    expected = Path(b.ROOT) / ('operator/native-control-source-r15' if control else 'operator/native-round-source-r15')
    mac = getattr(b, '_mac_binding', None)
    need((sys.platform.startswith('linux') or (sys.platform == 'darwin' and mac is not None))
         and directory == expected and directory.resolve(strict=True) == directory,
         'Exact installed qualified native source required')
    for root, (_, _, files) in [(directory, (env['manifestRaw'], env['manifest'], env['files'])),
                                *[(env['directories'][key], value) for key, value in env['external'].items()]]:
        need(root.is_relative_to(Path(b.ROOT) / 'operator'), 'Installed owner source package required')
        for path in [root / 'source-manifest.json', *[root / name for name in files]]:
            need(stat.S_IMODE(path.lstat().st_mode) == 0o400, 'Installed qualified source must be readonly')
    if control:
        actual = set()
        for root, dirs, names in os.walk(directory, followlinks=False):
            need(all(not (Path(root) / name).is_symlink() for name in dirs + names), 'Native source symlink forbidden')
            actual.update(str((Path(root) / name).relative_to(directory)) for name in names)
        need(actual == {'source-manifest.json', *env['files']}, 'Exact installed native source roster required')

def save(path, raw):
    path = Path(path)
    need(path.is_absolute() and path.parent.resolve(strict=True) == path.parent, 'Canonical output parent required')
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)
    return {'path': str(path), 'bytes': len(raw), 'sha256': sha(raw)}

def input_args(parser, *names):
    for name in names:
        parser.add_argument('--' + name.replace('_', '-'), type=Path, required=True)
        parser.add_argument('--' + name.replace('_', '-') + '-sha256', required=True)

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source-dir', type=Path, default=Path(__file__).resolve().parent)
    cli.add_argument('--source-manifest-sha256', required=True)
    for name in ('restorer', 'credentials', 'native', 'historical-handoff', 'handoff', 'legacy'):
        cli.add_argument('--' + name + '-directory', type=Path, required=True)
    for name in ('control', 'frozen', 'getter'):
        cli.add_argument('--' + name + '-directory', type=Path)
    commands = cli.add_subparsers(dest='command', required=True)
    build = commands.add_parser('campaign')
    input_args(build, 'history', 'archived_plan', 'restoration', 'cold')
    build.add_argument('--out', type=Path, required=True)
    control_verify = commands.add_parser('control-verify')
    input_args(control_verify, 'campaign', 'control_proof')
    control_verify.add_argument('--out', type=Path, required=True)
    for operation in ('continuation-credential-inspect', 'continuation-credential-apply', 'stage-continuation-window'):
        item = commands.add_parser(operation)
        input_args(item, 'campaign')
        if operation == 'continuation-credential-apply':
            input_args(item, 'inspection')
        item.add_argument('--transport-directory', type=Path, required=True)
        item.add_argument('--out', type=Path, required=True)
    c6_adapter = commands.add_parser('stage-control-c6-adapter')
    input_args(c6_adapter, 'campaign', 'control_proof')
    c6_adapter.add_argument('--transport-directory', type=Path, required=True)
    c6_adapter.add_argument('--expected-sequence', type=int, required=True)
    c6_adapter.add_argument('--out', type=Path, required=True)
    c6_launch = commands.add_parser('capture-control-c6-launch')
    input_args(c6_launch, 'campaign', 'control_proof')
    c6_launch.add_argument('--transport-directory', type=Path, required=True)
    c6_launch.add_argument('--expected-sequence', type=int, required=True)
    c6_launch.add_argument('--out', type=Path, required=True)
    c6_execute = commands.add_parser('execute-control-c6')
    input_args(c6_execute, 'campaign', 'control_proof', 'adapter_stage', 'launch_environment')
    c6_execute.add_argument('--transport-directory', type=Path, required=True)
    c6_execute.add_argument('--expected-sequence', type=int, required=True)
    c6_execute.add_argument('--out', type=Path, required=True)
    c6_observe = commands.add_parser('observe-control-c6')
    input_args(c6_observe, 'campaign', 'control_proof', 'adapter_stage', 'launch_environment')
    c6_observe.add_argument('--transport-directory', type=Path, required=True)
    c6_observe.add_argument('--expected-sequence', type=int, required=True)
    c6_observe.add_argument('--out', type=Path, required=True)
    control_validation = commands.add_parser('prepare-control-validation')
    input_args(control_validation, 'campaign', 'control_proof', 'c6', 'additive_round')
    control_validation.add_argument('--out', type=Path, required=True)
    authoring_prepare = commands.add_parser('prepare-control-authoring')
    input_args(authoring_prepare, 'campaign', 'prelude')
    authoring_prepare.add_argument('--expected-sequence', type=int, required=True)
    authoring_prepare.add_argument('--out', type=Path, required=True)
    authoring = commands.add_parser('control-authoring')
    input_args(authoring, 'campaign', 'preparation')
    authoring.add_argument('--mode', choices=('inspect', 'admit', 'observe'), required=True)
    authoring.add_argument('--inspection', type=Path)
    authoring.add_argument('--inspection-sha256')
    authoring.add_argument('--transport-directory', type=Path, required=True)
    authoring.add_argument('--out', type=Path, required=True)
    phase_prepare = commands.add_parser('prepare-control-phase')
    input_args(phase_prepare, 'campaign', 'prelude', 'evidence')
    phase_prepare.add_argument('--phase', choices=('catalog', 'plan', 'context'), required=True)
    phase_prepare.add_argument('--expected-sequence', type=int, required=True)
    phase_prepare.add_argument('--out', type=Path, required=True)
    control_phase = commands.add_parser('control-phase')
    input_args(control_phase, 'campaign', 'preparation')
    control_phase.add_argument('--mode', choices=('inspect', 'admit', 'observe'), required=True)
    control_phase.add_argument('--inspection', type=Path)
    control_phase.add_argument('--inspection-sha256')
    control_phase.add_argument('--transport-directory', type=Path, required=True)
    control_phase.add_argument('--out', type=Path, required=True)
    publish_prepare = commands.add_parser('prepare-control-publication')
    input_args(publish_prepare, 'campaign', 'authoring_prepared', 'authoring_observation', 'initial_draft', 'child_events')
    publish_prepare.add_argument('--phase', choices=('patch', 'preview', 'publish'), required=True)
    publish_prepare.add_argument('--prior', type=Path)
    publish_prepare.add_argument('--prior-sha256')
    publish_prepare.add_argument('--expected-sequence', type=int, required=True)
    publish_prepare.add_argument('--out', type=Path, required=True)
    publish = commands.add_parser('control-publication')
    input_args(publish, 'campaign', 'preparation')
    publish.add_argument('--mode', choices=('inspect', 'admit', 'observe'), required=True)
    publish.add_argument('--inspection', type=Path)
    publish.add_argument('--inspection-sha256')
    publish.add_argument('--transport-directory', type=Path, required=True)
    publish.add_argument('--out', type=Path, required=True)
    for mode in ('control-inspect', 'control-observe'):
        operation = commands.add_parser(mode)
        input_args(operation, 'campaign', 'control_proof')
        operation.add_argument('--transport-directory', type=Path, required=True)
        operation.add_argument('--expected-sequence', type=int)
        operation.add_argument('--out', type=Path, required=True)
    plan = commands.add_parser('prepare-restored-plan'); input_args(plan, 'campaign')
    plan.add_argument('--out', type=Path, required=True)
    plan_observation = commands.add_parser('archived-plan-readback')
    input_args(plan_observation, 'campaign')
    plan_observation.add_argument('--out', type=Path, required=True)
    validation = commands.add_parser('prepare-validation')
    input_args(validation, 'campaign', 'plan_preparation', 'plan_observation', 'c6')
    validation.add_argument('--prior-c6-qualification', type=Path)
    validation.add_argument('--prior-c6-qualification-sha256')
    validation.add_argument('--additive-round', type=Path)
    validation.add_argument('--additive-round-sha256')
    validation.add_argument('--credential-renewal', type=Path)
    validation.add_argument('--credential-renewal-sha256')
    validation.add_argument('--out', type=Path, required=True)
    review = commands.add_parser('prepare-review')
    input_args(review, 'campaign', 'validation_preparation', 'validation_observation')
    review.add_argument('--prior-validation-qualification', type=Path)
    review.add_argument('--prior-validation-qualification-sha256')
    review.add_argument('--out', type=Path, required=True)
    packet = commands.add_parser('packet')
    input_args(packet, 'campaign', 'preparation')
    packet.add_argument('--mode', choices=('inspect', 'admit', 'observe', 'c6-environment', 'c6'), required=True)
    for name in ('inspection', 'observation', 'launch_environment'):
        packet.add_argument('--' + name.replace('_', '-'), type=Path)
        packet.add_argument('--' + name.replace('_', '-') + '-sha256')
    packet.add_argument('--out', type=Path, required=True)
    run = commands.add_parser('run')
    run.add_argument('--packet-sha256', required=True); run.add_argument('--transport-directory', type=Path, required=True)
    export = commands.add_parser('export')
    input_args(export, 'campaign', 'review_preparation', 'review_observation')
    export.add_argument('--out', type=Path, required=True)
    args = cli.parse_args(); os.umask(0o077)
    env = bootstrap(args.source_dir, args.source_manifest_sha256,
        restorer_directory=args.restorer_directory, credentials_directory=args.credentials_directory,
        native_directory=args.native_directory, historical_handoff_directory=args.historical_handoff_directory,
        handoff_directory=args.handoff_directory, legacy_directory=args.legacy_directory)
    control_dirs = (args.control_directory, args.frozen_directory, args.getter_directory)
    need(not any(control_dirs) or all(control_dirs), 'Control source requires all three qualified directories')
    if all(control_dirs):
        configure_control(env, *control_dirs, require_installed=args.command in
                          ('run', 'control-inspect', 'control-observe', 'control-authoring', 'control-phase', 'control-publication', 'stage-control-c6-adapter',
                           'capture-control-c6-launch', 'execute-control-c6', 'observe-control-c6',
                           'continuation-credential-inspect', 'continuation-credential-apply', 'stage-continuation-window'))
    b, p = env['common'], env['prepare']
    if args.command in ('run', 'control-inspect', 'control-observe', 'control-authoring', 'control-phase', 'control-publication',
                        'stage-control-c6-adapter', 'capture-control-c6-launch', 'execute-control-c6', 'observe-control-c6',
                        'continuation-credential-inspect', 'continuation-credential-apply', 'stage-continuation-window'):
        require_installed_sources(env, args.source_dir)
    if args.command in ('continuation-credential-inspect', 'continuation-credential-apply', 'stage-continuation-window'):
        need('continuationWindow' in env and 'continuationCredential' in env, 'Qualified continuation sources required')
        env['campaign'] = p.campaign(bound(args, 'campaign'), env)
        authorization_raw = env['guard'].regular(env['continuationWindow'].AUTH, mode=0o400)
        if args.command == 'continuation-credential-inspect':
            value = env['continuationCredential'].inspect(env, authorization_raw, args.transport_directory)
        elif args.command == 'continuation-credential-apply':
            frame_raw = sys.stdin.buffer.read(32769)
            need(0 < len(frame_raw) <= 32768, 'Bounded private continuation candidate required')
            frame = json.loads(frame_raw)
            need(type(frame) is dict and set(frame) == {'key', 'expiresAtEpoch'}, 'Exact private candidate frame required')
            value = env['continuationCredential'].apply(env, authorization_raw, args.transport_directory,
                bound(args, 'inspection'), frame['key'], frame['expiresAtEpoch'])
        else:
            env['guard'].current_credential(env['campaign'], env, require_valid=True)
            value = env['continuationWindow'].stage(env, authorization_raw, args.transport_directory)
            state = {'continuationWindow': env['captureContinuationState']()}
            env['continuationReviewer'].stage(state, env, create=True)
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'operationState': value.get('state'), 'nativeInputSubmitted': False}))
        return
    if args.command in ('prepare-control-publication', 'control-publication'):
        need('checkControlAddendumProof' in env and 'controlPublication' in env,
             'Qualified control and publication sources required')
        campaign_raw = bound(args, 'campaign')
        if args.command == 'prepare-control-publication':
            need((args.prior is None) == (args.prior_sha256 is None)
                 and (args.phase == 'patch') == (args.prior is None),
                 'Patch requires no prior; preview/publish require exact prior evidence')
            value = env['controlPublication'].prepare(args.phase, campaign_raw,
                bound(args, 'authoring_prepared'), bound(args, 'authoring_observation'),
                bound(args, 'initial_draft'), bound(args, 'child_events'),
                bound(args, 'prior') if args.prior is not None else None,
                env, args.source_manifest_sha256, args.expected_sequence)
        else:
            need((args.inspection is not None) == (args.inspection_sha256 is not None)
                 and (args.mode == 'admit') == (args.inspection is not None),
                 'Admit alone requires the exact original inspection')
            value = env['controlPublication'].execute(args.mode, campaign_raw, bound(args, 'preparation'),
                args.transport_directory, env, inspection_raw=bound(args, 'inspection')
                if args.inspection is not None else None)
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'operationState': value.get('state'), 'executionAuthorityCreated': False}))
        if value.get('state') == 'response-uncertain':
            raise SystemExit('Observe original attempt; never repeat an uncertain mutation')
        return
    if args.command == 'prepare-control-validation':
        need('checkControlAddendumProof' in env and 'controlC6Adapter' in env,
             'Qualified control and C6 adapter sources required')
        campaign_raw = bound(args, 'campaign'); proof_raw = bound(args, 'control_proof'); c6_raw = bound(args, 'c6')
        env['campaign'] = p.campaign(campaign_raw, env)
        c6 = b.parsed(c6_raw)
        plan = env['controlAddendum'].prepare_control_plan(campaign_raw, proof_raw, env,
                    args.source_manifest_sha256, c6['parentHead'])
        value = env['controlAddendum'].prepare_control_validation(campaign_raw, b.encoded(plan), proof_raw,
                    c6_raw, args.source_manifest_sha256, env, additive_round_raw=bound(args, 'additive_round'))
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'nativeInputSubmitted': False, 'executionAuthorityCreated': False}))
        return
    if args.command in ('prepare-control-phase', 'control-phase'):
        need('checkControlAddendumProof' in env and 'controlPlanPhases' in env,
             'Qualified control and native phase sources required')
        campaign_raw = bound(args, 'campaign')
        if args.command == 'prepare-control-phase':
            value = env['controlPlanPhases'].prepare_phase(args.phase, campaign_raw, bound(args, 'prelude'),
                    bound(args, 'evidence'), env, args.source_manifest_sha256, args.expected_sequence)
        else:
            need((args.inspection is not None) == (args.inspection_sha256 is not None)
                 and (args.mode == 'admit') == (args.inspection is not None),
                 'Admit alone requires the exact original inspection')
            value = env['controlPlanPhases'].execute_phase(args.mode, campaign_raw, bound(args, 'preparation'),
                    args.transport_directory, env, inspection_raw=bound(args, 'inspection')
                    if args.inspection is not None else None)
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'operationState': value.get('state'), 'executionAuthorityCreated': False}))
        if value.get('state') == 'response-uncertain':
            raise SystemExit('Observe original attempt; never repeat an uncertain POST')
        return
    if args.command in ('capture-control-c6-launch', 'execute-control-c6', 'observe-control-c6'):
        need('checkControlAddendumProof' in env and 'controlC6Adapter' in env,
             'Qualified control and C6 adapter sources required')
        env['campaign'] = p.campaign(bound(args, 'campaign'), env)
        if args.command == 'capture-control-c6-launch':
            value = env['controlAddendum'].c6_launch(bound(args, 'control_proof'), args.transport_directory,
                                                     env, expected=args.expected_sequence)
        elif args.command == 'execute-control-c6':
            value = env['controlAddendum'].execute_c6(bound(args, 'control_proof'), bound(args, 'adapter_stage'),
                    bound(args, 'launch_environment'), args.transport_directory, env, expected=args.expected_sequence)
        else:
            value = env['controlAddendum'].observe_c6(bound(args, 'control_proof'), bound(args, 'adapter_stage'),
                    bound(args, 'launch_environment'), args.transport_directory, env, expected=args.expected_sequence)
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'operationState': value.get('state'), 'executionAuthorityCreated': False}))
        if value.get('state') in ('failed', 'uncertain'):
            raise SystemExit('Inspect the original C6 attempt; never repeat automatically')
        return
    if args.command == 'stage-control-c6-adapter':
        need('checkControlAddendumProof' in env and 'controlC6Adapter' in env,
             'Qualified control and C6 adapter sources required')
        env['campaign'] = p.campaign(bound(args, 'campaign'), env)
        value = env['controlAddendum'].stage_c6_adapter(bound(args, 'control_proof'), args.transport_directory,
                                                          env, expected=args.expected_sequence)
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'nativeInputSubmitted': False, 'executionAuthorityCreated': False}))
        return
    if args.command in ('prepare-control-authoring', 'control-authoring'):
        need('checkControlAddendumProof' in env, 'Qualified control source directories required')
        campaign_raw = bound(args, 'campaign')
        if args.command == 'prepare-control-authoring':
            value = env['controlAddendum'].prepare_authoring(campaign_raw, bound(args, 'prelude'),
                        env, args.source_manifest_sha256, args.expected_sequence)
        else:
            need((args.inspection is not None) == (args.inspection_sha256 is not None)
                 and (args.mode == 'admit') == (args.inspection is not None),
                 'Admit alone requires the exact original inspection')
            value = env['controlAddendum'].authoring_execute(args.mode, campaign_raw, bound(args, 'preparation'),
                        args.transport_directory, env, inspection_raw=bound(args, 'inspection')
                        if args.inspection is not None else None)
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'operationState': value.get('state'), 'executionAuthorityCreated': False}))
        if value.get('state') == 'response-uncertain':
            raise SystemExit('Observe original attempt; never repeat an uncertain POST')
        return
    if args.command in ('control-verify', 'control-inspect', 'control-observe'):
        need('checkControlAddendumProof' in env, 'Qualified control source directories required')
        campaign_raw = bound(args, 'campaign'); env['campaign'] = p.campaign(campaign_raw, env)
        proof_raw = bound(args, 'control_proof')
        if args.command == 'control-verify':
            value = env['checkControlAddendumProof'](proof_raw)
        else:
            value = env['controlAddendum'].live_guard(proof_raw, args.transport_directory, env,
                expected=args.expected_sequence, idle=args.command == 'control-inspect', admission=False)
        result = save(args.out, b.encoded(value))
        print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                          'nativeInputSubmitted': False, 'executionAuthorityCreated': False}))
        return
    if args.command == 'run':
        raw = sys.stdin.buffer.read(LIMIT + 1)
        need(len(raw) <= LIMIT and sha(raw) == args.packet_sha256, 'Exact bounded R15 packet required')
        packet = b.parsed(raw)
        prepared_raw, prepared = env['runtime'].packet_preparation(packet, env, args.source_manifest_sha256)
        context = env['restore'].load_context(args.transport_directory, env['campaign']['restoration']['transportPins'])
        result = env['runtime'].execute(packet, context, env, args.source_manifest_sha256)
        print(b.encoded(result).decode(), end='')
        if result.get('state') == 'response-uncertain':
            raise SystemExit('Observe retained native state; never repeat an uncertain POST')
        return
    if args.command == 'campaign':
        value = {'schema': 'sol-native-recovery-campaign-r15',
                 **{name: b.asset(bound(args, attribute)) for name, attribute in
                    (('history', 'history'), ('archivedPlan', 'archived_plan'),
                     ('restoration', 'restoration'), ('cold', 'cold'))}}
        p.campaign(b.encoded(value), env)
    else:
        campaign_raw = bound(args, 'campaign')
        if args.command == 'prepare-restored-plan':
            value = p.prepare_plan(campaign_raw, args.source_manifest_sha256, env)
        elif args.command == 'archived-plan-readback':
            value = p.archived.observation(p.campaign(campaign_raw, env)['archivedPlan'])
        elif args.command == 'prepare-validation':
            need((args.prior_c6_qualification is None) == (args.prior_c6_qualification_sha256 is None),
                 'Exact prior C6 qualification requires both path and digest')
            need((args.additive_round is None) == (args.additive_round_sha256 is None),
                 'Exact additive round requires both path and digest')
            need((args.credential_renewal is None) == (args.credential_renewal_sha256 is None),
                 'Exact credential renewal descriptor requires both path and digest')
            value = p.prepare_validation(campaign_raw, bound(args, 'plan_preparation'),
                bound(args, 'plan_observation'), bound(args, 'c6'), args.source_manifest_sha256, env,
                prior_c6_qualification=bound(args, 'prior_c6_qualification')
                    if args.prior_c6_qualification is not None else None,
                additive_round_raw=bound(args, 'additive_round') if args.additive_round is not None else None,
                credential_renewal_raw=bound(args, 'credential_renewal') if args.credential_renewal is not None else None)
        elif args.command == 'prepare-review':
            need((args.prior_validation_qualification is None) == (args.prior_validation_qualification_sha256 is None),
                 'Exact prior validation qualification requires both path and digest')
            value = p.prepare_review(campaign_raw, bound(args, 'validation_preparation'),
                bound(args, 'validation_observation'), args.source_manifest_sha256, env,
                prior_validation_qualification=bound(args, 'prior_validation_qualification')
                    if args.prior_validation_qualification is not None else None)
        elif args.command == 'packet':
            value = {'schema': b.PACKET_SCHEMA, 'mode': args.mode, 'campaign': b.asset(campaign_raw),
                     'preparation': b.asset(bound(args, 'preparation'))}
            for name, key in (('inspection', 'inspection'), ('observation', 'observation'),
                              ('launch_environment', 'launchEnvironment')):
                if getattr(args, name) is not None:
                    value[key] = b.asset(bound(args, name))
                else:
                    need(getattr(args, name + '_sha256') is None, 'Digest supplied without matching raw path')
            env['runtime'].packet_preparation(value, env, args.source_manifest_sha256)
        else:
            value = p.authority(campaign_raw, bound(args, 'review_preparation'),
                                bound(args, 'review_observation'), args.source_manifest_sha256, env)
    result = save(args.out, b.encoded(value))
    print(json.dumps({'schema': 'sol-native-recovery-prepared-file-r15', **result,
                      'nativeInputSubmitted': False, 'executionAuthorityCreated': False}))

if __name__ == '__main__':
    main()
