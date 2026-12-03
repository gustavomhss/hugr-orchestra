#!/usr/bin/env python3
"""Prepare a current R15 binding from exact retained facts and an observed host; data only."""
import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import types

def load_entry(directory, expected):
    directory = Path(directory)
    manifest_raw = (directory / 'source-manifest.json').read_bytes()
    if hashlib.sha256(manifest_raw).hexdigest() != expected:
        raise ValueError('Qualified restorer manifest required')
    manifest = json.loads(manifest_raw); files = {}
    for row in manifest['files']:
        path = directory / row['path']
        if Path(row['path']).is_absolute() or '..' in Path(row['path']).parts or path.resolve(strict=True) != path:
            raise ValueError('Safe physical source member required')
        raw = path.read_bytes()
        if len(raw) != row['bytes'] or hashlib.sha256(raw).hexdigest() != row['sha256']:
            raise ValueError('Qualified source bytes differ')
        files[row['path']] = raw
    entry = types.ModuleType('qualified_restore_entry_r15'); entry.__file__ = str(directory / 'driver_r15.py')
    exec(compile(files['driver_r15.py'], entry.__file__, 'exec'), entry.__dict__)
    return entry, files

def build(c, host, facts_raw, inventory_raw, history_raw, manifest_sha, files):
    c.validate_host(host)
    c.need(c.sha(history_raw) == c.HISTORICAL_BINDING_SHA256, 'Actual prior transport binding required')
    history = c.parse(history_raw); facts = c.parse(facts_raw)
    c.need(all(history[key] == value for key, value in c.PRESERVED.items()), 'Original preserved fields differ')
    binding = {'schema': 'sol-native-transport-binding-r15', 'version': 15,
        'executionHost': host, 'checkpointSourceHost': copy.deepcopy(c.SOURCE_HOST),
        'nativeProofHost': copy.deepcopy(c.SOURCE_HOST), 'historicalLineage': copy.deepcopy(c.HISTORICAL_LINEAGE),
        'hostRoot': str(c.ROOT), 'caseDirectory': str(c.CASE), 'parentSessionID': c.SID, 'projectID': c.PROJECT,
        'sourceDatabaseInventorySHA256': c.INVENTORY_SHA256, 'nativeBoundaryFactsSHA256': c.FACTS_SHA256,
        'sourceBoundaryFactsSHA256': c.FACTS_SHA256, 'historicalTransportBindingSHA256': c.HISTORICAL_BINDING_SHA256,
        'boundary': c.project_boundary(facts), 'currentPolicy': facts['currentPolicy'], 'nativeEvidence': facts['nativeEvidence'],
        'pairedCheckpoint': copy.deepcopy(c.CHECKPOINT), **copy.deepcopy(c.PRESERVED),
        'currentCase': dict(history['currentCase'], indexSHA256=c.INDEX_SHA256),
        'indexPolicy': copy.deepcopy(c.INDEX_POLICY),
        'filesystemRoster': {'members': c.FILESYSTEM_ROSTER_MEMBERS, 'sha256': c.FILESYSTEM_ROSTER_SHA256},
        'overlay': {'manifestSHA256': c.OVERLAY_MANIFEST_SHA256, 'manifestBytes': 8283,
                    'archive': c.OVERLAY_ARCHIVE, 'members': 10},
        'sourcePins': {'sourceManifestSHA256': manifest_sha, 'helperSHA256': c.sha(files['restore_r15.py']),
            'filesystemHelperSHA256': c.sha(files['filesystem_r15.py']), 'driverSHA256': c.sha(files['driver_r15.py']),
            'historicalRestoreManifestSHA256': c.RESTORER_R13_MANIFEST, 'checkpointOperatorSHA256': c.CHECKPOINT_OPERATOR_SHA256,
            'inventoryAlgorithmSourceSHA256': c.DRIVER_R13_SHA256, 'indexComparatorSHA256': c.EPOCH_HELPER_SHA256}}
    binding.update({key: False for key in ('nativeInputsCreated', 'nativeVerdictCreated', 'runtimeStarted',
                    'providerExecutionStarted', 'automaticRetryPermitted', 'historicalAuthorityPortable')})
    c.validate_binding(binding); c.validate_facts(facts_raw, binding); c.validate_inventory(inventory_raw, facts)
    return binding

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source-directory', 'source-manifest-sha256', 'legacy-source-directory', 'execution-host',
                 'historical-binding', 'inventory', 'facts', 'out'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    entry, files = load_entry(args.source_directory, args.source_manifest_sha256)
    c, h = entry.load(Path(args.source_directory), args.source_manifest_sha256, Path(args.legacy_source_directory))
    host = c.parse(c.regular(Path(args.execution_host))[0])
    binding = build(c, host, c.regular(Path(args.facts))[0], c.regular(Path(args.inventory))[0],
                    c.regular(Path(args.historical_binding))[0], args.source_manifest_sha256, files)
    raw = c.encoded(binding); output = Path(args.out)
    c.need(output.is_absolute() and output.parent.resolve(strict=True) == output.parent, 'New physical output required')
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    parent = os.open(output.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(parent)
    finally:
        os.close(parent)
    print(json.dumps({'schema': 'sol-binding-preparation-r15', 'bytes': len(raw), 'sha256': c.sha(raw),
        'executionHost': host, 'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
        'nativeInputSubmitted': False, 'historicalAuthorityPortable': False}))

if __name__ == '__main__':
    main()
