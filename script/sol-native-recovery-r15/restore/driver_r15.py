#!/usr/bin/env python3
"""One-shot R15 restore, custody and data export. Never submits a native input."""
import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import types
import urllib.request

_PHASE = 'source-loading'
_COMMAND = None

def mark(phase):
    global _PHASE
    _PHASE = phase

def load(source_directory, manifest_sha, legacy_directory):
    directory = Path(source_directory)
    if not directory.is_absolute() or directory.resolve(strict=True) != directory:
        raise ValueError('Physical source package required')
    raw = (directory / 'source-manifest.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != manifest_sha:
        raise ValueError('Qualified source manifest differs')
    manifest = json.loads(raw); files = {}
    if manifest.get('schema') != 'sol-native-restorer-source-r15':
        raise ValueError('R15 restorer source required')
    for row in manifest['files']:
        relative = Path(row['path']); path = directory / relative
        if relative.is_absolute() or '..' in relative.parts or str(relative) != row['path'] or path.resolve(strict=True) != path:
            raise ValueError('Physical safe source member required')
        content = path.read_bytes()
        if len(content) != row['bytes'] or hashlib.sha256(content).hexdigest() != row['sha256']:
            raise ValueError('Qualified source member differs')
        if row['path'] in files:
            raise ValueError('Duplicate source member')
        files[row['path']] = content
    contract = types.ModuleType('qualified_r15_restore_contract'); contract.__file__ = str(directory / 'restore_r15.py')
    exec(compile(files['restore_r15.py'], contract.__file__, 'exec'), contract.__dict__)
    package = contract.bootstrap(directory, manifest_sha, Path(legacy_directory))
    return contract, package['helper']

def verify_job(h, host):
    token = os.environ.get('GH_TOKEN', '')
    h.need(token, 'Actual Actions job readback credential required')
    request = urllib.request.Request(
        'https://api.github.com/repos/gustavomhss/hugr-orchestra/actions/jobs/' + str(host['jobID']),
        headers={'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json'})
    with urllib.request.urlopen(request, timeout=30) as response:
        h.need(response.status == 200, 'Actual host job readback failed')
        job = json.load(response)
    h.need(job.get('run_id') == host['runID'] and job.get('run_attempt') == host['attempt']
           and job.get('head_sha') == host['workflowSource'] and job.get('name') == 'campaign'
           and job.get('status') == 'in_progress', 'Observed host job identity/state differs')
    return {'runID': host['runID'], 'jobID': job['id'], 'attempt': job['run_attempt'],
            'headSHA': job['head_sha'], 'name': job['name'], 'status': job['status']}

def transport_documents(c, h, b, binary, filesystem, roster, baseline, installed_raw):
    keys = ('executionHost', 'checkpointSourceHost', 'nativeProofHost', 'historicalLineage', 'hostRoot',
            'caseDirectory', 'runtime', 'case', 'parentSessionID', 'projectID', 'boundary', 'currentPolicy',
            'nativeEvidence', 'hostedReview', 'custodyRecipient', 'pairedCheckpoint', 'configuration',
            'currentCase', 'indexPolicy', 'sourcePins', 'sourceDatabaseInventorySHA256', 'nativeBoundaryFactsSHA256')
    shared = {key: b[key] for key in keys}
    links = {'bindingSHA256': c.sha(c.encoded(b)), 'helperSHA256': b['sourcePins']['helperSHA256'],
             'filesystemManifestSHA256': c.sha(c.encoded(roster)),
             'pairedInstallationSHA256': c.sha(installed_raw), 'nativeBinary': binary}
    flags = {key: False for key in ('nativeInputsCreated', 'nativeVerdictCreated', 'providerExecutionStarted',
                                    'runtimeStarted', 'historicalAuthorityPortable')}
    mapping = dict(shared, **links, **flags, schema='sol-transport-recovery-map-r15')
    restored = dict(shared, **links, **flags, schema='sol-current-state-restoration-r15',
        observedAt=c.now(), transportMapSHA256=c.sha(c.encoded(mapping)), filesystemInstallation=filesystem,
        wholeNativeBaseline=baseline, nativeInputsPending=0, automaticRetryPermitted=False,
        restoredCredentials={'count': 9, 'nonPlaceholderValues': 0, 'activeCredentialID': 'cred_2342217a90011cSCOUs58E33uJ'},
        preservation={'sourcePairBytesPreserved': True, 'completeNativeTablesPreserved': True,
                      'completeNativeEventPrefixesPreserved': True, 'explicitHistoricalFilesPreserved': True,
                      'caseIndexPreservedAtColdInstall': True, 'historicalHostedReviewPreserved': True})
    return mapping, restored

def restore(c, h, b, incoming, native_binary):
    h.validate_binding(b); h._filesystem.host_readback(h, b); h._filesystem.cold(h)
    h.need(h._own['directory'] == h.TRANSPORT and h._old['directory'] == h.ROOT / 'operator/restore-primitives-r13',
           'Canonical current and historical source installations required')
    h.need(incoming == h.TRANSPORT / 'incoming', 'Private incoming namespace differs')
    h.need(not os.path.lexists(h.TRANSPORT / 'restore-attempt.json')
           and not os.path.lexists(h.ROOT / 'operator/actions-job-id'), 'Preserve any previous restoration attempt')
    mark('actual-job-readback')
    job = verify_job(h, b['executionHost'])
    mark('source-facts-and-inventory')
    c.verify_historical_execution_files(c.HISTORICAL_EXECUTION_DIRECTORY)
    raw = {name: h.regular(h.TRANSPORT / c.BUNDLE_PATHS[name])[0] for name in
           ('inventory', 'facts', 'checkpointReceipt', 'sourceRestoration')}
    facts = c.validate_facts(raw['facts'], b); inventory = c.validate_inventory(raw['inventory'], facts)
    h.need(c.sha(raw['checkpointReceipt']) == c.CHECKPOINT['receiptSHA256']
           and c.sha(raw['sourceRestoration']) == c.CHECKPOINT['decryptedSourceReadbackSHA256'],
           'Actual closed-host d327 source readbacks required')
    original = c.parse(raw['sourceRestoration'])
    h.need(original['restored'] is True and original['providerExecutionStarted'] is False
           and original['checkpointID'] == c.CHECKPOINT['checkpointID'], 'Source decryption result differs')
    recipient = h.read_exact(incoming / 'recipient.agepub', b['custodyRecipient'], 1000)
    h.need(re.fullmatch(rb'age1[a-z0-9]{58}\n?', recipient), 'Original public custody recipient required')
    mark('source-archives-and-composition')
    base = h.read_exact(incoming / 'base.zip', b['legacy']['archive'], 1024 * 1024 * 1024)
    supplement = h.read_exact(incoming / 'supplement.zip', b['materializedSupplement']['archive'], 72 * 1024 * 1024)
    overlay = h.read_exact(incoming / 'overlay.private.zip', c.OVERLAY_ARCHIVE, 32 * 1024 * 1024)
    composed = h._filesystem.compose(h, b, base, supplement, overlay)
    c.validate_filesystem_manifest(composed['roster'], b)
    h._filesystem.preflight_targets(h, composed)
    for name, expected in c.PAIR.items():
        actual = h.hash_file(incoming / name)
        h.need(all(actual[key] == expected[key] for key in ('bytes', 'sha256')), 'Whole incoming database differs')
    h._filesystem.verify_authoring(h, incoming / 'authoring.sqlite3', inventory)
    binary_path = Path(native_binary).resolve(strict=True)
    binary = h.hash_file(binary_path, 512 * 1024 * 1024)
    h.need(os.access(binary_path, os.X_OK), 'Actual Bun executable required')
    mark('exclusive-restore-attempt')
    h.write_new(h.TRANSPORT / 'restore-attempt.json', c.encoded({
        'schema': 'sol-paired-restore-attempt-r15', 'createdAt': c.now(), 'executionHost': b['executionHost'],
        'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
        'bindingSHA256': c.sha(c.encoded(b)), 'jobReadback': job, 'automaticRetryPermitted': False,
        'nativeInputsCreated': False, 'nativeVerdictCreated': False}))
    h.write_new(h.ROOT / 'operator/recipient.agepub', recipient, 0o400)
    mark('cold-filesystem-installation')
    filesystem = h._filesystem.install(h, b, composed)
    mark('paired-native-image-installation')
    pair = {name: h._old['driver'].copy_exact(h, incoming / name, h.ROOT / name, expected)
            for name, expected in c.PAIR.items()}
    native_authoring = h._old['driver'].copy_exact(h, h.ROOT / 'authoring.sqlite3',
        h.ROOT / 'data/orchestra/relay' / h.PROJECT / 'authoring.sqlite3', c.PAIR['authoring.sqlite3'])
    mark('complete-native-baseline')
    with contextlib.closing(sqlite3.connect((h.ROOT / 'orchestra.sqlite').as_uri() + '?mode=ro&immutable=1', uri=True)) as db:
        db.execute('PRAGMA query_only=ON'); baseline = h.verify_native(db, b, mode='baseline', idle=True)
    for name, expected in c.PAIR.items():
        h.need(all(h.hash_file(h.ROOT / name)[key] == expected[key] for key in ('bytes', 'sha256')),
               'Readonly verification changed restored pair')
    installed = {'schema': 'sol-paired-source-installation-r15', 'observedAt': c.now(),
        'executionHost': b['executionHost'], 'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
        'bindingSHA256': c.sha(c.encoded(b)), 'pairedFiles': pair, 'nativeAuthoringDatabase': native_authoring,
        'sourceCheckpointReceiptSHA256': c.sha(raw['checkpointReceipt']),
        'sourceDecryptionReadbackSHA256': c.sha(raw['sourceRestoration']), 'wholeNativeBaseline': baseline,
        'nativeInputsCreated': False, 'nativeVerdictCreated': False, 'runtimeStarted': False}
    installed_raw = c.encoded(installed)
    h.write_new(h.TRANSPORT / 'paired-source-installation.json', installed_raw)
    mark('restoration-proof-composition')
    mapping, restored = transport_documents(c, h, b, binary, filesystem, composed['roster'], baseline, installed_raw)
    c.validate_restoration(b, mapping, restored, inventory, composed['roster'], installed)
    h.write_new(h.TRANSPORT / 'map.json', c.encoded(mapping))
    h.write_new(h.TRANSPORT / 'restoration-readback.json', c.encoded(restored))
    pins = {'bindingSHA256': c.sha(c.encoded(b)), 'transportMapSHA256': c.sha(c.encoded(mapping)),
            'restorationReadbackSHA256': c.sha(c.encoded(restored))}
    context = h.load_context(h.TRANSPORT, pins)
    h.need(context['proof']['originalReviewAbsent'] is True and context['proof']['archivedReviewObserved'] is True
           and context['proof']['closedExecutorRound']['historicalOnly'] is True,
           'Active lineage and archived review must remain separate')
    h.need(not os.path.lexists(h.ROOT / 'orchestra.pid') and not os.path.lexists(h.ROOT / 'runtime-ready'),
           'Runtime started before restoration receipt')
    marker = dict(pins, schema='sol-restore-verified-r15', checkpointSourceHost=c.SOURCE_HOST,
                  nativeProofHost=c.SOURCE_HOST, executionHost=b['executionHost'],
                  nativeProviderStarted=False, nativeReviewTerminal=False, historicalAuthorityPortable=False)
    h.write_new(h.ROOT / 'operator/actions-job-id', (str(b['executionHost']['jobID']) + '\n').encode(), 0o600)
    h.write_new(h.ROOT / 'restore-verified', c.encoded(marker))
    output = os.environ.get('GITHUB_OUTPUT')
    if output:
        with open(output, 'a') as stream:
            stream.write('recipient=' + recipient.decode().strip() + '\n')
            for name, value in (('binding-sha256', pins['bindingSHA256']), ('transport-map-sha256', pins['transportMapSHA256']),
                                ('restoration-readback-sha256', pins['restorationReadbackSHA256'])):
                stream.write(name + '=' + value + '\n')
    return marker

def export_bundle(c, h, output):
    c.verify_historical_execution_files(c.HISTORICAL_EXECUTION_DIRECTORY)
    raw = {name: h.regular(h.TRANSPORT / path)[0] for name, path in c.BUNDLE_PATHS.items()}
    value = {'schema': 'sol-transport-restoration-bundle-r15',
             'assets': {name: c.asset(data) for name, data in raw.items()}}
    proof = c.validate_bundle(value); h.validate_binding(c.parse(raw['binding']))
    h.need(output.is_absolute() and output.parent.resolve(strict=True) == output.parent, 'New physical output required')
    data = c.encoded(value)
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(data); stream.flush(); os.fsync(stream.fileno())
    parent = os.open(output.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(parent)
    finally:
        os.close(parent)
    return {'schema': 'sol-restoration-bundle-export-r15', 'path': str(output), 'bytes': len(data),
            'sha256': c.sha(data), 'proof': proof, 'nativeInputSubmitted': False}

def main():
    global _COMMAND
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-directory', type=Path, required=True)
    parser.add_argument('--source-manifest-sha256', required=True)
    parser.add_argument('--legacy-source-directory', type=Path, required=True)
    parser.add_argument('--binding-sha256')
    sub = parser.add_subparsers(dest='command', required=True)
    p = sub.add_parser('restore'); p.add_argument('--incoming', type=Path, required=True); p.add_argument('--native-binary', required=True)
    for phase in ('custody', 'record-baseline', 'stop'):
        sub.add_parser(phase)
    p = sub.add_parser('export-bundle'); p.add_argument('--output', type=Path, required=True)
    args = parser.parse_args(); os.umask(0o077); _COMMAND = args.command
    c, h = load(args.source_directory, args.source_manifest_sha256, args.legacy_source_directory)
    if args.command == 'custody':
        value = h._old['driver'].custody(h)
    elif args.command == 'record-baseline':
        value = h._old['driver'].record_baseline(h)
    elif args.command == 'export-bundle':
        value = export_bundle(c, h, args.output)
    else:
        h.need(args.binding_sha256 and c.digest(args.binding_sha256), 'Explicit binding pin required')
        b = h.parse(h.read_exact(h.TRANSPORT / 'binding.json', {'sha256': args.binding_sha256}))
        h.validate_binding(b); h._filesystem.host_readback(h, b)
        value = restore(c, h, b, args.incoming, args.native_binary) if args.command == 'restore' else h._old['driver'].stop(h, b)
    print(json.dumps(value, ensure_ascii=False), flush=True)

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        value = {'schema': 'sol-restorer-failure-r15', 'state': 'stopped-reconcile-without-retry',
                 'phase': _PHASE, 'exceptionType': type(error).__name__,
                 'errorTextSHA256': hashlib.sha256(str(error).encode()).hexdigest(),
                 'nativeInputSubmitted': False, 'automaticRetryPermitted': False}
        if _COMMAND == 'restore':
            try:
                output = Path('/home/runner/work/_temp/sol-native-recovery/operator/transport-r15/failure-evidence-r15')
                if output.parent.resolve(strict=True) != output.parent:
                    raise ValueError('Nonphysical diagnostic parent')
                output.mkdir(mode=0o700)
                data = (json.dumps(value, sort_keys=True, indent=2) + '\n').encode()
                fd = os.open(output / 'failure.json', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
                with os.fdopen(fd, 'wb') as stream:
                    stream.write(data); stream.flush(); os.fsync(stream.fileno())
                parent = os.open(output, os.O_RDONLY | os.O_DIRECTORY)
                try:
                    os.fsync(parent)
                finally:
                    os.close(parent)
            except Exception:
                value['diagnosticPersistenceFailed'] = True
        print(json.dumps(value), file=sys.stderr, flush=True)
        raise SystemExit(2)
