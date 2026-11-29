#!/usr/bin/env python3
"""Exercise Genesis through the npm-installed Orchestra wrapper on the hosted runner."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tempfile

PIN = '34da8aa2aa2685324894aa3f8c52cfcf6d525b12'
NATIVE = 'modules/atlas/packages/adapter-io/src/'
IMPLEMENTATION_FILES = {
    'adapter': 'genesis-native.ts',
    'format': 'genesis-native-format.ts',
    'io': 'genesis-native-io.ts',
    'binding': 'genesis-native-binding.ts',
}
MARKER = b'orchestra-atlas-genesis/v1\n'
PLATFORM_PACKAGE = '@humanguardrail/cli-linux-x64-baseline'


def sha256(body):
    return hashlib.sha256(body).hexdigest()


def git(cwd, *args):
    return subprocess.run(['git', '-C', str(cwd), *args], check=True, stdout=subprocess.PIPE, timeout=30).stdout


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False) + '\n', encoding='utf-8')


def seed_fixture(repo):
    # The native adapter's genesis-native.test.ts fixture at PIN supplies the transport,
    # separate dependency/navigation keys, real Git root, and synthetic scoped authority.
    def write(rel, body):
        path = repo / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body if isinstance(body, bytes) else body.encode())

    def reference(rel):
        return {'payload_path': rel, 'sha256': sha256((repo / rel).read_bytes())}

    write('.gitignore', '.atlas/\n')
    write('src/util.ts', 'export function greet(name: string): string {\n  return `hi ${name}`;\n}\n')
    write('src/native-nav.ts', 'export const nativeNavigation = 1\n')
    for name in ('recipe', 'protocol', 'oracle', 'request', 'response', 'semantic-a', 'semantic-b'):
        write(f'native/{name}.md', f'Synthetic test evidence: {name}.\n')
    git(repo, 'init', '-q')
    git(repo, '-c', 'user.email=fixture@atlas.test', '-c', 'user.name=Atlas fixture',
        '-c', 'commit.gpgsign=false', 'add', '.')
    git(repo, '-c', 'user.email=fixture@atlas.test', '-c', 'user.name=Atlas fixture',
        '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Initialize installed Atlas fixture')
    revision = git(repo, 'rev-parse', 'HEAD').decode().strip()
    write('.atlas/policy.json', json.dumps({
        't0Heuristic': {'keywords': []}, 'authz': {'scopes': {'core': ['alice']}},
    }))

    def artifact(key, layer, need, src):
        body = f'\ufeff# Native fixture\r\n## Use\r\nCafe\u0301: {key}.\r\n'.encode()
        rel = f'bodies/{key}.md'
        write(f'native/{rel}', body)
        return {
            'key': key, 'scope': 'core', 'title': key, 'layer': layer, 'need': need,
            'body': {'path': rel, 'encoding': 'utf-8', 'byte_length': len(body), 'sha256': sha256(body)},
            'authority': {'scope': 'core', 'basis': 'Explicit synthetic test fixture'},
            'validity': 'supported', 'gaps': [], 'evidence': ['installed-test-fixture'],
            'input_keys': [f'file:{src}', 'file:native/recipe.md'],
            'source_refs': [{'commit': revision, 'path': src,
                             'git_blob_sha': git(repo, 'rev-parse', f'HEAD:{src}').decode().strip(),
                             'sha256': sha256((repo / src).read_bytes())}],
            'recipe_ref': reference('native/recipe.md'), 'build_dependencies': [], 'navigation': [],
            'producer_request_ref': reference('native/request.md'),
            'producer_response_ref': reference('native/response.md'),
            'semantic_review_refs': [reference('native/semantic-a.md'), reference('native/semantic-b.md')],
            'runtime_receipt_refs': [],
        }

    artifacts = [artifact('evidence', 1, 'evidence', 'src/util.ts'), artifact('entry', 4, 'entry', 'src/util.ts'),
                 artifact('navigation', 2, 'component', 'src/native-nav.ts')]
    artifacts[1]['build_dependencies'] = [{'key': 'evidence', 'same_package': True}]
    artifacts[1]['navigation'] = ['navigation']
    write_json(repo / 'native/native-package.json', {
        'schema': 'genesis-native-package/v1', 'campaign': 'installed-fixture', 'protocol_epoch': 'fixture',
        'results_epoch': 'fixture', 'session': 'S4', 'source_revision': revision, 'scope': 'core',
        'protocol_ref': reference('native/protocol.md'), 'package_state': 'IN_PROGRESS',
        'contract': {'criteria': ['fixture-source-binding'], 'oracle_ref': reference('native/oracle.md')},
        'required_artifact_keys': ['evidence', 'entry', 'navigation'], 'artifacts': artifacts,
        'roots': {'entry': 'entry'}, 'missing_required_artifact_keys': [], 'known_limits': ['Synthetic fixture only'],
    })
    return reference, revision


def approve(repo, reference, prepared):
    # Mirrors the pinned fixture's review schema. These are synthetic votes, not production authority.
    write_json(repo / 'native/binding-request.json', prepared)
    candidate = prepared['candidate']
    binding = {'purpose': 'runtime-import-binding', 'candidate_id': prepared['candidate_id'],
               'contract': candidate['contract']}
    reviewers = ['synthetic-fixture-reviewer-a', 'synthetic-fixture-reviewer-b']
    decisions = []
    for reviewer in reviewers:
        rel = f'native/{reviewer}.txt'
        (repo / rel).write_text(f'Synthetic installed fixture: {reviewer}\n')
        response = reference(rel)
        decisions.append({
            **binding, 'reviewer': reviewer, 'decision_id': f'sha256:{response["sha256"]}',
            'decision_id_kind': 'response-sha256', 'verdict': 'PASS',
            'criteria': [{'id': item, 'verdict': 'PASS'} for item in candidate['criteria']],
            'entries': [{'key': entry['key'], 'result': entry['artifact']['result'], 'inputs': entry['inputs_id']}
                        for entry in candidate['entries']],
            'request_ref': reference('native/binding-request.json'), 'response_ref': response,
        })
    write_json(repo / 'native/approval.json', {**binding, 'schema': 'genesis-native-binding-approval/v1',
                                            'reviewers': reviewers, 'decisions': decisions})


def run(installed, source, evidence, scratch):
    source_head = git(source, 'rev-parse', 'HEAD').decode().strip()
    source_tree = git(source, 'rev-parse', 'HEAD^{tree}').decode().strip()
    assert source_head == os.environ['GITHUB_SHA']
    wrapper = installed / 'node_modules/.bin/orchestra'
    platform = installed / 'node_modules' / PLATFORM_PACKAGE
    executable = platform / 'bin/orchestra'
    companion = platform / 'bin/orchestra-genesis'
    paths = {'wrapper': wrapper, 'orchestra': executable, 'companion': companion}
    for name, path in paths.items():
        assert path.is_file() and path.stat().st_mode & stat.S_IXUSR, name
    for path in (executable, companion):
        assert not path.is_symlink() and path.read_bytes().startswith(b'\x7fELF'), path.name
    binaries = {name: sha256(path.read_bytes()) for name, path in paths.items()}
    expected = {label: sha256(git(source, 'show', f'{PIN}:{NATIVE}{name}'))
                for label, name in IMPLEMENTATION_FILES.items()}
    repo = scratch / 'repo'
    repo.mkdir()
    reference, fixture_head = seed_fixture(repo)
    home = scratch / 'home'
    home.mkdir()
    state = {name: str(home / name.lower()) for name in ('XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME')}
    for path in state.values():
        Path(path).mkdir()
    env = {'PATH': os.environ['PATH'], 'HOME': str(home), 'TMPDIR': str(scratch),
           'CI': 'true', 'GIT_CONFIG_NOSYSTEM': '1', 'ATLAS_ACTOR': 'alice', **state}
    ordered = []

    def command(label, code, args, extra=None, expected_json=False, launcher=wrapper):
        result = subprocess.run([str(launcher), 'genesis', *map(str, args)], cwd=scratch, env={**env, **(extra or {})},
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
        (evidence / f'{label}.stdout').write_bytes(result.stdout)
        (evidence / f'{label}.stderr').write_bytes(result.stderr)
        assert result.returncode == code, (label, result.returncode, result.stdout, result.stderr)
        ordered.append({'case': label, 'exit': code, 'stdout_sha256': sha256(result.stdout),
                        'stderr_sha256': sha256(result.stderr)})
        if expected_json:
            return json.loads(result.stdout)
        assert result.stderr, label
        return result.stderr

    prepare = ['prepare', repo, 'native/native-package.json', scratch / 'prepared.json']
    marker = repo / '.atlas/genesis-runtime'
    command('missing-root', 1, ['prepare', scratch / 'absent', *prepare[2:]])
    command('missing-opt-in', 1, prepare)
    marker.write_bytes(MARKER.rstrip())
    command('invalid-opt-in', 1, prepare)
    marker.write_bytes(MARKER)
    assert not prepare[-1].exists()
    prepared = command('prepare', 0, prepare, expected_json=True)
    assert json.loads(prepare[-1].read_bytes()) == prepared
    assert prepared['schema'] == 'genesis-native-prepared/v1'
    assert prepared['candidate']['implementation'] == expected, (prepared['candidate']['implementation'], expected)
    assert prepared['candidate']['observed_head'] == fixture_head
    assert set(prepared['candidate']['required_artifact_keys']) == {'evidence', 'entry', 'navigation'}
    assert len(prepared['candidate_id']) == 64

    index_path = scratch / 'index-query.json'
    read_path = scratch / 'read-query.json'
    write_json(index_path, {'scope': 'core', 'need': 'entry'})
    write_json(read_path, {'scope': 'core', 'key': 'entry', 'maxBytes': 4096})
    index = ['index', repo, index_path]
    read = ['read', repo, read_path]
    publish = ['publish', repo, prepare[-1], 'native/approval.json']
    assert command('prepared-unpublished', 2, index, expected_json=True)['kind'] == 'hold'
    approve(repo, reference, prepared)
    denied = command('no-ratify-authority', 2, publish, expected_json=True)
    assert denied['kind'] == 'hold' and denied['stage'] == 'governed-check'
    assert command('denied-still-unpublished', 2, index, expected_json=True)['kind'] == 'hold'
    authority = {'ATLAS_RATIFY_TOKEN': 'explicit-synthetic-fixture-token'}
    publication = command('publish', 0, publish, authority, expected_json=True)
    assert publication['kind'] == 'publication-attempt'
    assert publication['emission']['ok'] is True and publication['emission']['data']['emitted'] is True
    assert publication['candidate_id'] == prepared['candidate_id']
    manifest = publication['ownership']
    listed = command('index', 0, index, expected_json=True)
    assert listed['kind'] == 'index' and listed['key'] == 'entry' and listed['bodiesReturned'] is False
    linked = scratch / 'shell-bin' / 'orchestra'
    linked.parent.mkdir()
    linked.symlink_to(executable)
    assert command('github-install-symlink', 0, index, expected_json=True, launcher=linked)['manifest'] == manifest
    found = command('read', 0, read, expected_json=True)
    assert found['kind'] == 'ready' and found['checked'] == ['evidence', 'entry']
    assert found['manifest'] == listed['manifest'] == manifest
    assert found['body'].encode() == (repo / 'native/bodies/entry.md').read_bytes()
    write_json(read_path, {'scope': 'core', 'key': 'entry', 'maxBytes': 4096, 'historical': False})
    error = command('invalid-query', 1, read)
    assert json.loads(error)['kind'] == 'error'
    write_json(read_path, {'scope': 'core', 'key': 'entry', 'maxBytes': 4096})
    (repo / 'src/util.ts').write_text('export const changed = true\n')
    stale = command('changed-source-hold', 2, read, expected_json=True)
    assert stale['kind'] == 'hold' and stale['reason'] == 'ownership-input-changed'

    # Park the exact installed companion. A similarly named program on PATH must not satisfy its absence.
    fake_path = scratch / 'external-path'
    fake_path.mkdir()
    (fake_path / companion.name).symlink_to(shutil.which('true'))
    parked = companion.with_name(companion.name + '.parked')
    companion.rename(parked)
    try:
        command('missing-companion-no-path-fallback', 1, index, {'PATH': f'{fake_path}:{env["PATH"]}'})
    finally:
        parked.rename(companion)
    assert sha256(companion.read_bytes()) == binaries['companion']
    write_json(evidence / 'installed-smoke-receipt.json', {
        'schema': 'genesis-installed-linux-smoke/v1', 'result': 'PASS', 'scope': 'synthetic authorized fixture',
        'runtime_pin': PIN, 'head': source_head, 'tree': source_tree, 'fixture_head': fixture_head,
        'implementation_sha256': expected, 'installed_binary_sha256': binaries,
        'candidate': prepared['candidate_id'], 'published_manifest': manifest,
        'run_id': os.environ['GITHUB_RUN_ID'], 'attempt': os.environ['GITHUB_RUN_ATTEMPT'],
        'prior_ci_reused': [46283991611, 46286920558],
        'provider_dispatches': 0, 'ledger_replays': 0, 'cases': ordered,
    })


if __name__ == '__main__':
    installation, checkout, artifacts = map(Path, sys.argv[1:])
    with tempfile.TemporaryDirectory(prefix='genesis-installed-', dir=os.environ['RUNNER_TEMP']) as folder:
        run(installation, checkout, artifacts, Path(folder))
