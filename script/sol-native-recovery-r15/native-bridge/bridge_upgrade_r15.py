"""Verify a separately qualified operator source upgrade without changing old source."""
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import types

import bridge_common_r15 as b

OLD = {'restore': 'aedac973dae314fb79fe9ea9f6cba10b746d36ab5555240503ca6c26204217fc',
       'credentials': '26f5b9c8c4fc507a9c37541f1457d6a0383ab22dda31a7732c275c1aac569e29',
       'native-bridge': 'aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5',
       'tail': 'd7019af6a6f1f796cb745c5438c95e324f24609bd66a8c01f0efc7d0ebdcd4ea',
       'final': '1a09ba0f3c0428473f5e145d609fdf65bba1e117081e0c0dc5f6038c72cd505b',
       'getter': 'd65770b50b2975067a2a8d4a634a70e5a96a47b0d4163d70534cc67016ba1c82'}
HOST = {'runID': 47229369213, 'jobID': 144692174687, 'attempt': 1,
        'workflowSource': 'ac12608c3c041e13e913d0878d21dc875b2f51aa', 'branch': 'sol-v10-transport'}
PUBLICATION = '41e6ca25bb2e502c6c0bf62e876afab9eacd8ed968410c61a46b3565e2750507'
MARKER = '0492a3061762c444a44f46578af51c457cf0d5f1bf983496d5eeae39080a4458'
NAMES = {'nativeBridge': 'native-bridge', 'tail': 'tail', 'finalValidator': 'final'}
SUFFIX = {'nativeBridge': 'native', 'tail': 'tail', 'finalValidator': 'final'}
PREFIX = {'eventCount': 7799, 'lastEventID': 'evt_23e9ed527001ZcZ7Ka0jWNj5La',
          'lastSealHash': '421b1b87e812311245504688890631acccbe64a6f5a126c5a406d25995d51fe2',
          'rawEventsSHA256': '611c4e32344b2501ac003687f519a2eaa5bc3b4a13ca45f04c8a9e7c68e40101',
          'throughSequence': 7798}


def physical_file(path, *, readonly=False):
    path = Path(path)
    b.need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical source file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        b.need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
               and (not readonly or stat.S_IMODE(before.st_mode) == 0o400)
               and 0 <= before.st_size <= b.PRIVATE_LIMIT, 'Bounded owner source file required')
        raw = stream.read(b.PRIVATE_LIMIT + 1)
        after = os.fstat(stream.fileno())
    attrs = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns')
    b.need(len(raw) == before.st_size and all(getattr(before, k) == getattr(after, k)
           == getattr(path.lstat(), k) for k in attrs), 'Source changed while reading')
    return raw


def prior_source(directory, *, installed):
    directory = Path(directory)
    b.need(directory.is_absolute() and directory.resolve(strict=True) == directory, 'Canonical prior policy directory required')
    if installed:
        b.need(sys.platform.startswith('linux') and directory == Path(b.ROOT) / 'operator/native-round-source-r15',
               'Exact installed prior policy directory required')
    raw = physical_file(directory / 'source-manifest.json', readonly=installed)
    b.need(b.sha(raw) == OLD['native-bridge'], 'Prior policy manifest changed')
    manifest = json.loads(raw)
    b.need(manifest.get('schema') == 'sol-native-recovery-bridge-source-r15'
           and manifest.get('entrypoint') == 'native_bridge_r15.py'
           and isinstance(manifest.get('files'), list), 'Prior policy source roster required')
    files = {}
    for row in manifest['files']:
        name = row['path']; relative = PurePosixPath(name)
        b.need(not relative.is_absolute() and '..' not in relative.parts and str(relative) == name
               and name not in files and name != 'source-manifest.json', 'Unsafe prior source member')
        data = physical_file(directory / name, readonly=installed)
        b.need(len(data) == row['bytes'] and b.sha(data) == row['sha256'], 'Prior policy source member changed')
        files[name] = data
    return raw, files


def check_upgrade(upgrade_raw, env, manifest, *, require_installed=False):
    value = b.parsed(upgrade_raw)
    b.need(value.get('schema') == 'sol-native-operator-upgrade-r15' and value.get('executionHost') == HOST
           and value.get('runtimeRevision') == b.RUNTIME and value.get('branch') == 'sol-v11-operators'
           and re.fullmatch('[a-f0-9]{40}', value.get('sourceCommit', '')) is not None
           and value.get('nativeInputSubmitted') is False and value.get('runtimeRestarted') is False
           and value.get('originalMarkersPreserved') is True, 'Qualified same-host upgrade required')
    publication_raw = b.unpack(value['originalPublication']); publication = json.loads(publication_raw)
    b.need(b.sha(publication_raw) == PUBLICATION and publication['sourceManifests'] == value['originalSourceManifests'] == OLD
           and publication['workflowSource'] == HOST['workflowSource'] and publication['branch'] == HOST['branch']
           and publication['operatorSource'] == publication['operatorHead'] == '6465a0241d1ea7c1fba6343dac84466c52cc6a37'
           and publication['pushed'] is True and publication['nativeInputSubmitted'] is False
           and value['originalPolicySourceManifestSHA256'] == OLD['native-bridge'],
           'Original host publication or policy graph changed')
    pins = value['sourceManifests']
    b.need(set(pins) == set(OLD) and all(pins[k] == OLD[k] for k in ('restore', 'credentials', 'getter'))
           and all(b.digest(pins[k]) and pins[k] != OLD[k] for k in ('native-bridge', 'tail', 'final'))
           and pins['native-bridge'] == manifest == env['manifestSHA256'] == b.sha(env['manifestRaw'])
           and env['manifest'].get('priorPolicyManifestSHA256') == OLD['native-bridge']
           and pins['restore'] == env['dependencyPins']['restorer']
           and pins['credentials'] == env['dependencyPins']['credentials'], 'Qualified revised graph differs')
    b.need(set(value['qualifications']) == set(NAMES) and set(value['installed']) == set(NAMES),
           'Three upgraded package qualifications required')
    for name, key in NAMES.items():
        q = value['qualifications'][name]
        b.need(set(q) == {'runID', 'jobID', 'attempt', 'sourceCommit', 'manifestSHA256', 'counts', 'artifactID', 'artifactSHA256'}
               and all(type(q[k]) is int and q[k] > 0 for k in ('runID', 'jobID', 'attempt', 'artifactID'))
               and q['sourceCommit'] == value['sourceCommit'] and q['manifestSHA256'] == pins[key]
               and set(q['counts']) == {'PASS'} and type(q['counts']['PASS']) is int and q['counts']['PASS'] > 0
               and b.digest(q['artifactSHA256']), 'Qualification summary differs: ' + name)
        path = b.ROOT + '/operator/native-upgrades/' + manifest + '/' + SUFFIX[name]
        b.need(value['installed'][name] == {'directory': path, 'manifestSHA256': pins[key]},
               'Canonical upgrade installation path differs')
    b.need(set(value['artifactAcquisitions']) == set(NAMES), 'Exact qualification artifact acquisition roster required')
    for name in NAMES:
        acquisition_raw = b.unpack(value['artifactAcquisitions'][name])
        acquired = b.parsed(acquisition_raw)
        summary = value['qualifications'][name]
        b.need(acquired.get('schema') == 'sol-source-upgrade-artifact-acquisition-r15'
               and all(acquired.get(key) == summary[key] for key in
                       ('runID', 'jobID', 'attempt', 'sourceCommit', 'manifestSHA256', 'artifactID')),
               'Qualification artifact acquisition identity differs: ' + name)
        archive = acquired['archive']
        metadata = json.loads(b.unpack(acquired['artifactMetadata']))
        results = json.loads(b.unpack(acquired['qualificationResults']))
        count = summary['counts']['PASS']
        b.need(set(archive) == {'bytes', 'sha256'} and type(archive['bytes']) is int and archive['bytes'] > 0
               and archive['sha256'] == summary['artifactSHA256']
               and metadata.get('id') == summary['artifactID'] and metadata.get('expired') is False
               and metadata.get('size_in_bytes') == archive['bytes']
               and metadata.get('workflow_run', {}).get('id') == summary['runID']
               and metadata.get('workflow_run', {}).get('head_sha') == summary['sourceCommit']
               and results.get('schema') == 'sol-r13-unittest-results'
               and results.get('expectedTests') == results.get('discoveredTests') == results.get('testsRun') == count
               and results.get('successful') is True and all(results.get(key) == [] for key in
                   ('failures', 'errors', 'skipped', 'expectedFailures', 'unexpectedSuccesses')),
               'Actual qualification artifact metadata or test result differs: ' + name)
    handoff = types.ModuleType('retry_upgrade_verified_handoff')
    exec(compile(env['files']['handoff_bridge_r15.py'], str(Path(env['sourceDirectory']) / 'handoff_bridge_r15.py'), 'exec'), handoff.__dict__)
    native_qualification = b.parsed(b.unpack(value['nativeQualification']))
    native_acquisition = b.parsed(b.unpack(value['artifactAcquisitions']['nativeBridge']))
    b.need(b.unpack(native_acquisition['qualificationResults']) == b.unpack(native_qualification['evidence']['results']),
           'Native qualification and acquired result bytes differ')
    qualification = handoff.source_qualification(native_qualification, env, manifest)
    summary = value['qualifications']['nativeBridge']
    b.need(all(qualification[k] == summary[k] for k in ('runID', 'jobID', 'attempt', 'sourceCommit'))
           and qualification['sourceManifestSHA256'] == manifest
           and qualification['testsRun'] == summary['counts']['PASS'] == env['manifest']['testCount'],
           'Actual native Linux qualification differs from upgrade summary')
    if require_installed:
        b.need(Path(env['sourceDirectory']) == Path(value['installed']['nativeBridge']['directory']),
               'Live retry must execute from the installed qualified native source')
    receipt = b.parsed(b.unpack(value['installationReceipt']))
    b.need(receipt.get('schema') == 'sol-native-operator-upgrade-installation-r15'
           and receipt.get('executionHost') == HOST and receipt.get('runtimeRevision') == b.RUNTIME
           and receipt.get('sourceCommit') == value['sourceCommit'] and receipt.get('sourceManifests') == pins
           and receipt.get('nativeInputSubmitted') is False and receipt.get('runtimeRestarted') is False
           and receipt.get('caseChanged') is False and receipt.get('credentialChanged') is False
           and receipt.get('sourceInstallDirectoryCreatedExclusively') is True and receipt.get('symlinksAbsent') is True
           and receipt.get('originalInstalledNativeManifestSHA256') == OLD['native-bridge']
           and receipt.get('originalPublicationSHA256') == PUBLICATION, 'Installation receipt differs')
    before = receipt['before']; after = receipt['after']
    b.need(before == after and before['runtimeProcess'] == {'pid': 10569, 'startTimeTicks': 147420}
           and before['parentHead'] == 7798 and before['eventPrefix'] == PREFIX
           and before['pendingInputs'] == 0 and before['active'] == {}
           and before['caseHEAD'] == '3c199f8ba92a808da542b387ef869dacf73cf9a2'
           and before['caseTree'] == 'e31ac27d009ee9112a62ebce499f7f0b12225614'
           and before['planRevisionID'] == b.SOURCE_PLAN_ID and before['contextRecordID'] == b.SOURCE_CONTEXT_ID
           and before['contextHash'] == '9c91f07c15422986a4a4b6e41e91c7ec59e285f586edb5b353ecf0fdb480c41d'
           and before['validationRecordID'] == 'evt_maestro_validation_47a84e982f09463ac42ac53eb98a1e14fa69c9cdfef4fff15284242b4321929b'
           and before['workCardHash'] == 'bf6f846729c08f0caf9bbb4cbfcf9263c9f744dfb9487f2bb5415e1d935d819c',
           'Runtime process, original prefix, CASE or VALID changed')
    b.need(receipt['originalMarker'] == {'path': b.NAMESPACE + '/review-c2-additive/attempt.json',
           'sha256': MARKER, 'beforeSHA256': MARKER, 'afterSHA256': MARKER}, 'Original marker changed')
    b.need(set(receipt['installed']) == set(NAMES), 'Installed source roster differs')
    for name, key in NAMES.items():
        entry = receipt['installed'][name]
        b.need(set(entry) == {'directory', 'manifestSHA256', 'directoryMode', 'files', 'sourceManifest'}
               and set(entry.get('sourceManifest', {})) == {'path', 'bytes', 'sha256', 'mode'}
               and entry.get('directory') == value['installed'][name]['directory']
               and entry.get('manifestSHA256') == pins[key] and entry.get('directoryMode') == 0o700
               and entry.get('sourceManifest', {}).get('path') == 'source-manifest.json'
               and entry['sourceManifest'].get('sha256') == pins[key]
               and entry['sourceManifest'].get('mode') == 0o400 and type(entry['sourceManifest'].get('bytes')) is int
               and entry['sourceManifest']['bytes'] > 0 and isinstance(entry.get('files'), list),
               'Installed source receipt differs: ' + name)
        rows = entry['files']; paths = [row['path'] for row in rows]
        b.need(paths == sorted(set(paths)) and all(not PurePosixPath(path).is_absolute()
               and '..' not in PurePosixPath(path).parts and str(PurePosixPath(path)) == path
               and path != 'source-manifest.json' for path in paths)
               and all(set(row) == {'path', 'bytes', 'sha256', 'mode'} and type(row['bytes']) is int
                       and row['bytes'] >= 0 and b.digest(row['sha256']) and row['mode'] == 0o400 for row in rows),
               'Unsafe installed source roster')
        if name == 'nativeBridge':
            expected = [{'path': path, 'bytes': len(raw), 'sha256': b.sha(raw), 'mode': 0o400}
                        for path, raw in sorted(env['files'].items())]
            b.need(rows == expected and entry['sourceManifest']['bytes'] == len(env['manifestRaw']),
                   'Installed native source roster differs from executing qualified source')
        if require_installed:
            directory = Path(entry['directory'])
            info = directory.lstat()
            operator = Path(b.ROOT) / 'operator'
            b.need(operator.resolve(strict=True) == operator and info.st_dev == operator.stat().st_dev,
                   'Installed source must remain on the operator filesystem')
            b.need(sys.platform.startswith('linux') and directory.resolve(strict=True) == directory
                   and stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid()
                   and stat.S_IMODE(info.st_mode) == 0o700, 'Installed package directory differs')
            manifest_raw = physical_file(directory / 'source-manifest.json', readonly=True)
            b.need(b.sha(manifest_raw) == pins[key] and len(manifest_raw) == entry['sourceManifest']['bytes'],
                   'Installed package manifest changed')
            source_manifest = json.loads(manifest_raw)
            b.need(len(source_manifest['files']) == len(rows), 'Installed manifest has duplicate members')
            for base, directories, names in os.walk(directory, followlinks=False):
                current = Path(base)
                current_info = current.lstat()
                b.need(current.resolve(strict=True) == current and current_info.st_dev == info.st_dev
                       and stat.S_ISDIR(current_info.st_mode) and current_info.st_uid == os.getuid()
                       and stat.S_IMODE(current_info.st_mode) == 0o700, 'Installed source directory changed')
                b.need(all((current / child).is_dir() and not (current / child).is_symlink() for child in directories),
                       'Installed source directory contains a symlink')
                b.need(all(str((current / child).relative_to(directory)) in set(paths) | {'source-manifest.json'}
                           for child in names), 'Unlisted installed source file')
            b.need({(row['path'], row['bytes'], row['sha256']) for row in source_manifest['files']} ==
                   {(row['path'], row['bytes'], row['sha256']) for row in rows}, 'Installed manifest roster differs')
            for row in rows:
                data = physical_file(directory / row['path'], readonly=True)
                b.need((directory / row['path']).stat().st_dev == info.st_dev and len(data) == row['bytes']
                       and b.sha(data) == row['sha256'], 'Installed package member changed')
    return value


def configure_retry(upgrade_raw, env, manifest, *, prior_directory, require_installed=False):
    upgrade = check_upgrade(upgrade_raw, env, manifest, require_installed=require_installed)
    raw, files = prior_source(prior_directory, installed=require_installed)
    env['priorPolicyDirectory'] = Path(prior_directory)
    env['priorPolicyManifestRaw'] = raw
    env['priorPolicyFiles'] = files
    env['sourceUpgradeRaw'] = upgrade_raw
    env['sourceUpgradeSHA256'] = b.sha(upgrade_raw)
    return upgrade
