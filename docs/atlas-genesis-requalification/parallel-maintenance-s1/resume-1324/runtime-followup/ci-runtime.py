#!/usr/bin/env python3
"""Build and test an explicitly versioned successor of the qualified Atlas runtime in Linux CI."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import time

BASE_R = '34da8aa2aa2685324894aa3f8c52cfcf6d525b12'
BASE_RUN = 48890248054
BASE_ARTIFACT = 16577141058
BUN_SHA = 'a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791'
ROOT = Path(os.environ['GENESIS_WORK'])
REPO = Path(os.environ['GITHUB_WORKSPACE'])
CONTROL = REPO / 'docs/atlas-genesis-requalification/parallel-maintenance-s1/runtime-followup'
RUNTIME = ROOT / 'runtime'
ATLAS = RUNTIME / 'modules/atlas'
RESULTS = ROOT / 'results'
RESULTS.mkdir(parents=True, exist_ok=True)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')

def command(label, argv, cwd, timeout=600, allow_failure=False):
    path = RESULTS / 'operations' / label
    path.mkdir(parents=True, exist_ok=False)
    record = {'label': label, 'argv': [str(x) for x in argv], 'cwd': str(cwd),
              'started_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'status': 'STARTED', 'automatic_retry': False}
    save(path / 'receipt.json', record)
    started = time.monotonic()
    with (path / 'stdout.txt').open('wb') as out, (path / 'stderr.txt').open('wb') as err:
        result = subprocess.run(argv, cwd=cwd, stdout=out, stderr=err, timeout=timeout, check=False)
    record.update(status='COMPLETED', exit_code=result.returncode,
                  elapsed_seconds=round(time.monotonic() - started, 3),
                  finished_utc=datetime.datetime.now(datetime.timezone.utc).isoformat())
    for stream in ['stdout', 'stderr']:
        data = (path / (stream + '.txt')).read_bytes()
        record[stream + '_sha256'] = sha(data)
        record[stream + '_bytes'] = len(data)
    save(path / 'receipt.json', record)
    print(json.dumps({'operation': label, 'exit_code': result.returncode, 'elapsed_seconds': record['elapsed_seconds']}), flush=True)
    if result.returncode:
        print((path / 'stdout.txt').read_text(errors='replace')[-16000:])
        print((path / 'stderr.txt').read_text(errors='replace')[-8000:])
        if not allow_failure:
            raise RuntimeError('Command failed: ' + label)
    return (path / 'stdout.txt').read_bytes()

def run():
    assert os.environ.get('GITHUB_ACTIONS') == 'true' and sys.platform == 'linux'
    assert subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=REPO, text=True).strip() == os.environ['GITHUB_SHA']
    manifest_bytes = (CONTROL / 'patch-manifest.json').read_bytes()
    assert sha(manifest_bytes) == (CONTROL / 'patch-manifest.sha256').read_text().strip()
    manifest = json.loads(manifest_bytes)
    assert manifest['base_runtime'] == BASE_R
    assert sha(Path(__file__).read_bytes()) == manifest['ci_bootstrap_sha256']
    save(RESULTS / 'patch-manifest.json', manifest)
    archive_root = ROOT / 'runtime-archive'
    for line in (archive_root / 'checksums.sha256').read_text().splitlines():
        expected, name = line.split(maxsplit=1)
        candidate = archive_root / name.strip().lstrip('*')
        assert candidate.resolve().is_relative_to(archive_root.resolve())
        assert sha(candidate.read_bytes()) == expected
    original_metadata = json.loads((archive_root / 'runtime-metadata.json').read_bytes())
    assert original_metadata['source_revision'] == BASE_R
    assert original_metadata['bun_sha256'] == BUN_SHA and original_metadata['bun_version'] == '1.3.14'
    save(RESULTS / 'base-runtime-metadata.json', original_metadata)
    RUNTIME.mkdir(parents=True, exist_ok=False)
    with tarfile.open(archive_root / 'genesis-evaluation-runtime.tar.gz', 'r:gz') as archive:
        archive.extractall(RUNTIME, filter='data')
    bun = RUNTIME / 'bin/bun'
    assert sha(bun.read_bytes()) == BUN_SHA
    bun.chmod(0o755)
    assert command('bun-version', [bun, '--version'], ATLAS).decode().strip() == '1.3.14'
    node_version = command('node-version', ['node', '--version'], ATLAS).decode().strip()
    identity_code = 'import { evaluationRuntimeIdentity } from "./packages/adapter-io/src/evaluation-runtime-identity.ts"; console.log(JSON.stringify(evaluationRuntimeIdentity()))'
    original_identity = json.loads((archive_root / 'runtime-identity.json').read_bytes())
    actual_base = json.loads(command('base-identity', [bun, '-e', identity_code], ATLAS))
    assert actual_base == original_identity, 'The qualified base execution tree differs before applying any patch'
    for change in manifest['files']:
        relative = Path(change['path'])
        assert not relative.is_absolute() and '..' not in relative.parts
        assert str(relative).startswith('modules/atlas/')
        destination = RUNTIME / relative
        proposed = REPO / relative
        assert destination.is_file() and not destination.is_symlink()
        assert sha(destination.read_bytes()) == change['base_sha256']
        assert sha(proposed.read_bytes()) == change['new_sha256']
        shutil.copyfile(proposed, destination)
    command('build', [bun, 'run', 'build'], ATLAS)
    for package in ['knowledge', 'adapter-io']:
        command('typecheck-' + package, [bun, 'run', 'typecheck'], ATLAS / 'packages' / package)
    before = json.loads(command('successor-identity-before', [bun, '-e', identity_code], ATLAS))
    assert before != original_identity, 'A changed runtime must have a new observed identity'
    save(RESULTS / 'runtime-identity.json', before)
    command('tests', ['node', 'node_modules/vitest/vitest.mjs', 'run', *manifest['tests'],
                     '--testTimeout=' + str(manifest['test_timeout_ms']),
                     '--reporter=verbose', '--reporter=json', '--outputFile=' + str(RESULTS / 'vitest.json')],
            ATLAS, timeout=900, allow_failure=True)
    result = json.loads((RESULTS / 'vitest.json').read_bytes())
    after = json.loads(command('successor-identity-after', [bun, '-e', identity_code], ATLAS))
    assert before == after, 'Tests changed the successor execution tree'
    save(RESULTS / 'runtime-identity-after.json', after)
    assert result['success'] and result['numFailedTests'] == 0
    for change in manifest['files']:
        assert sha((RUNTIME / change['path']).read_bytes()) == change['new_sha256']
    metadata = {'schema': 'genesis.runtime-followup-ci/v1', 'source_revision': os.environ['GITHUB_SHA'],
                'base_source_revision': BASE_R, 'base_runtime_run': BASE_RUN, 'base_artifact_id': BASE_ARTIFACT,
                'run_id': os.environ['GITHUB_RUN_ID'], 'run_attempt': os.environ['GITHUB_RUN_ATTEMPT'],
                'bun_version': '1.3.14', 'bun_sha256': BUN_SHA, 'node_version': node_version,
                'patch_manifest_sha256': sha(manifest_bytes), 'tests_passed': result['numPassedTests'],
                'tests_failed': result['numFailedTests'], 'tests_pending': result['numPendingTests'],
                'runtime_identity_unchanged_during_tests': True,
                'qualification': 'CHANGE_SCOPED_BUILD_AND_SYNTHETIC_REGRESSIONS_ONLY',
                'campaign_candidate_admission': False, 'campaign_consumer_calls': 0,
                'production_activation': False, 'global_acceptance': False}
    save(RESULTS / 'runtime-metadata.json', metadata)
    release = ROOT / 'runtime-release'
    release.mkdir(exist_ok=False)
    with tarfile.open(release / 'genesis-evaluation-runtime.tar.gz', 'w:gz', dereference=False) as archive:
        for path in sorted(RUNTIME.iterdir()):
            archive.add(path, arcname=path.name, recursive=True)
    for name in ['runtime-metadata.json', 'runtime-identity.json']:
        shutil.copyfile(RESULTS / name, release / name)
    names = ['genesis-evaluation-runtime.tar.gz', 'runtime-metadata.json', 'runtime-identity.json']
    (release / 'checksums.sha256').write_text(''.join(sha((release / name).read_bytes()) + '  ' + name + '\n' for name in names))
    save(RESULTS / 'release-files.json', [{'name': name, 'bytes': (release / name).stat().st_size,
                                        'sha256': sha((release / name).read_bytes())} for name in names])
    print(json.dumps(metadata), flush=True)

if __name__ == '__main__':
    try:
        run()
    except (Exception, KeyboardInterrupt) as error:
        save(RESULTS / 'failure.json', {'error_class': type(error).__name__, 'message': str(error),
                                      'automatic_retry': False, 'campaign_candidate_admission': False})
        raise
