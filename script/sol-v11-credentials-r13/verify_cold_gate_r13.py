#!/usr/bin/env python3
"""Read-only, qualified cold-gate barrier immediately before serve."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import stat
import sys

PACKAGE = Path(__file__).resolve().parent


def read(path):
    if path.resolve(strict=True) != path:
        raise ValueError('physical-source-required')
    info = path.lstat()
    if not (stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
            and not stat.S_IMODE(info.st_mode) & 0o022 and info.st_size <= 4 * 1024 * 1024):
        raise ValueError('source-metadata-differs')
    raw = path.read_bytes(); after = path.lstat()
    if (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns) != (
            after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns):
        raise ValueError('source-changed-during-read')
    return raw


def main():
    sys.dont_write_bytecode = True
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source-manifest-sha256', 'binding-sha256', 'transport-map-sha256', 'restoration-readback-sha256'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    raw = read(PACKAGE / 'source-manifest.json')
    if hashlib.sha256(raw).hexdigest() != args.source_manifest_sha256:
        raise ValueError('reviewed-manifest-required')
    manifest = json.loads(raw)
    if manifest['schema'] != 'sol-v11-transport-r13-credentials-source':
        raise ValueError('reviewed-schema-required')
    rows = manifest['files']
    if not rows or len({row['path'] for row in rows}) != len(rows):
        raise ValueError('unique-source-roster-required')
    sources = {}
    for row in rows:
        name = row['path']
        if Path(name).name != name or name in ('.', '..'):
            raise ValueError('flat-source-roster-required')
        data = read(PACKAGE / name)
        if len(data) != row['bytes'] or hashlib.sha256(data).hexdigest() != row['sha256']:
            raise ValueError('reviewed-source-changed')
        sources[name] = data
    for name in ('qualified_credential_r12', 'transport_contract_r13', 'credential_cold_remote_r13'):
        path = PACKAGE / (name + '.py')
        spec = importlib.util.spec_from_file_location(name, path)
        module = importlib.util.module_from_spec(spec); sys.modules[name] = module
        exec(compile(sources[name + '.py'], str(path), 'exec'), module.__dict__)
    cold = sys.modules['credential_cold_remote_r13']
    hashes = {'bindingSHA256': args.binding_sha256, 'transportMapSHA256': args.transport_map_sha256,
              'restorationReadbackSHA256': args.restoration_readback_sha256}
    context = cold.read_context(hashes, sources['source-proof-v9.json'])
    evidence = cold.guard_cold_completed(context['binding'], context['mapping'], context['restoration'],
                                        context['proof'], context['helper'], source_manifest_sha=args.source_manifest_sha256,
                                        hashes=hashes, require_server_absent=True)
    print(json.dumps({'schema': 'sol-r13-cold-gate-verification', 'executionHost': context['mapping']['executionHost'],
                      'sourceHost': context['binding']['sourceHost'], 'gateSHA256': evidence['gateSHA256'],
                      'sourceManifestSHA256': args.source_manifest_sha256, **hashes,
                      'nativeInputsPending': evidence['current']['database']['pendingInputs'],
                      'allNonCredentialTablesUnchanged': True, 'serverProcessAbsent': True,
                      'nativeInputsCreated': False, 'nativeVerdictCreated': False, 'nativeTerminalityClaimed': False}))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('Cold gate verification refused; no serve or retry is authorized by this readback.', file=sys.stderr)
        raise SystemExit(2)
