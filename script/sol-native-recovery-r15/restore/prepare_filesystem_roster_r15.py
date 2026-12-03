#!/usr/bin/env python3
"""Data-only pre-host roster derivation; no database, Git operation, native call or host identity."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import types

def read(path):
    path = Path(path)
    if not path.is_absolute() or path.resolve(strict=True) != path:
        raise ValueError('Physical source required')
    return path.read_bytes()

def module(path, name):
    raw = read(path)
    item = types.ModuleType(name); item.__file__ = str(path)
    exec(compile(raw, str(path), 'exec'), item.__dict__)
    return item, hashlib.sha256(raw).hexdigest()

def save(path, raw):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    parent = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(parent)
    finally:
        os.close(parent)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source-directory', 'legacy-source-directory', 'base-archive', 'supplement-archive', 'overlay-archive', 'output-directory'):
        parser.add_argument('--' + name, required=True, type=Path)
    args = parser.parse_args(); os.umask(0o077)
    c, contract_sha = module(args.source_directory / 'restore_r15.py', 'roster_contract_r15')
    fs, filesystem_sha = module(args.source_directory / 'filesystem_r15.py', 'roster_filesystem_r15')
    old = c.checked_package(args.legacy_source_directory, c.RESTORER_R13_MANIFEST, 'sol-v11-transport-restore-source-r13')
    old['helper'] = c.module(old['files']['restore_helper_r13.py'], 'roster_exact_r2_helper',
                             old['directory'] / 'restore_helper_r13.py')
    c.need(c.sha(old['files']['restore_helper_r13.py']) == c.HELPER_R13_SHA256, 'Historical parser differs')
    h = types.SimpleNamespace(_old=old, ROOT=c.ROOT, CASE=c.CASE, TRANSPORT=c.TRANSPORT,
        need=c.need, sha=c.sha, parse=c.parse, encoded=c.encoded, validate_overlay=c.validate_overlay)
    b = {'executionHost': None, 'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
         'historicalTransportBindingSHA256': c.HISTORICAL_BINDING_SHA256,
         'overlay': {'manifestSHA256': c.OVERLAY_MANIFEST_SHA256}}
    sources = {key: old['helper'].read_exact(path, oracle, limit) for key, path, oracle, limit in (
        ('base', args.base_archive, c.PRESERVED['legacy']['archive'], 1024 * 1024 * 1024),
        ('supplement', args.supplement_archive, c.PRESERVED['materializedSupplement']['archive'], 72 * 1024 * 1024),
        ('overlay', args.overlay_archive, c.OVERLAY_ARCHIVE, 32 * 1024 * 1024))}
    composed = fs.compose(h, b, sources['base'], sources['supplement'], sources['overlay'])
    value = composed['roster']; raw = c.encoded(value)
    output = args.output_directory
    c.need(output.is_absolute() and output.parent.resolve(strict=True) == output.parent, 'New physical output directory required')
    output.mkdir(mode=0o700)
    save(output / 'filesystem-roster.private.json', raw)
    receipt = {'schema': 'sol-prehost-filesystem-roster-preparation-r15',
        'executionHost': None, 'checkpointSourceHost': c.SOURCE_HOST, 'nativeProofHost': c.SOURCE_HOST,
        'members': value['membersCount'], 'rosterSHA256': value['rosterSHA256'],
        'manifestBytes': len(raw), 'manifestSHA256': c.sha(raw),
        'sourcePins': {'draftContractSHA256': contract_sha, 'draftFilesystemSHA256': filesystem_sha,
                       'qualifiedHistoricalManifestSHA256': c.RESTORER_R13_MANIFEST},
        'sourceArchives': {key: {'bytes': len(data), 'sha256': c.sha(data)} for key, data in sources.items()},
        'qualificationClaimed': False, 'testsExecuted': False, 'databaseRead': False,
        'runtimeStarted': False, 'nativeInputSubmitted': False, 'sourceFilesChanged': False}
    save(output / 'preparation-readback.json', c.encoded(receipt))
    print(json.dumps(receipt), flush=True)

if __name__ == '__main__':
    main()
