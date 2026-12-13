#!/usr/bin/env python3
"""CI-only first target admission, then two bounded reads in separate processes.

Restores only the exact CAS-only target. Never rehosts an initialized descriptor,
replays a failed operation, resets a ledger, finalizes privately or promotes.
The pinned prior executor supplies generic file/archive/binding helpers only.
"""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
import platform
import re
import shutil
import signal
import subprocess
import sys
import tarfile
import time
import traceback
from pathlib import Path

HELPER_PATH = 'docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/ci-admit-controls.py'
HELPER_SHA = '34ac19c0dc4afdfca03d8610ff9304f55fe9096b7522ac962a55491bcbd37681'
C = '96f273df8a5896e6aef0343b60d5a424ba5e2f66'
R = '6bbb5dfb61d003b88ae5414a37605b442e95ece9'
UNIT = Path('/tmp/genesis-membership-v2-1324cbe454b9')
TARGET = UNIT / 'target'
GENERATION = '0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427'
IDENTITIES = {
    'candidate_id': 'e840992d0f6262721a20c49c26fed91414670422feb9c292f019fd837ea92912',
    'evaluation_plan': 'ec3b9ed6c2452f653a5fed37ab028d8745ff4360645eab1e9e7a52bd31cfbe68',
    'obligation_set': '67a61fcb3816b1d8e75ba5c07def05b4db58ce2d90924ce66ddbb6f9520b0c4c',
    'baseline_candidate': 'ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44',
    'baseline_manifest': 'fb5005f36f9bebb99d033a2d2a42260ae999e963cc03ee3d8c6cdec0e312542e',
    'original_candidate': '9a2c302fb87b6c36ee19de242be74dd1ba4174ce80a345e6487590599e1e5cb3',
}
PREFIX = 'evaluation-admission-target-01/'
RUNTIME_IDENTITY_SHA = 'b2366ad143c38d6dddd87f4d8ef16ecc71f7674a006116c65bced9923ff914b9'
READ_PLAN = {
    'consumer': {'id': 'MAINT-TARGET', 'mode': 'deep'},
    'limits': {'index_calls': 2, 'read_calls': 3, 'body_bytes_total': 100000},
    'query': {'scope': 'orchestra.s1', 'key': 's1.subslice04.domains', 'maxBytes': 100000},
    'process_count': 2,
    'expected_body_bytes': 43669,
    'expected_body_sha256': 'a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4',
    'expected_result_id': '3075381ee49660f8d306aed3f651aac1df5220d7f172103ca2301ab4f6a487b9',
    'historical': False,
    'automatic_retry': False,
    'budget_reset': False,
}


def load_helpers(repo):
    path = repo / HELPER_PATH
    if any(p.is_symlink() for p in (path, *path.parents)) or not path.is_file():
        raise RuntimeError('Pinned regular helper file required')
    if hashlib.sha256(path.read_bytes()).hexdigest() != HELPER_SHA:
        raise RuntimeError('Generic helper SHA differs; import refused')
    spec = importlib.util.spec_from_file_location('genesis_verified_admission_helpers', path)
    if spec is None or spec.loader is None:
        raise RuntimeError('Cannot load exact generic helpers')
    helper = importlib.util.module_from_spec(spec)
    # No previous execute/main/export function is invoked. Import is CI-only.
    sys.dont_write_bytecode = True
    spec.loader.exec_module(helper)
    return helper


def ratified_files(cfg):
    origin = cfg['origin']
    return {
        'prepared': {'artifact_id': origin['private_artifact']['artifact_id'], **origin['prepared_member']},
        'update': {'artifact_id': origin['private_artifact']['artifact_id'], **origin['update_member']},
        'binding': cfg['admission_inputs']['binding']['source'],
        'ordinary_policy': cfg['admission_inputs']['ordinary_policy'],
        'evaluation_policy': cfg['admission_inputs']['evaluation_policy'],
        'read_policy': cfg['read_policy'], 'query': cfg['query'],
        'generation_allocation': cfg['generation_allocation_source'],
        'helper': cfg['helper'],
        'executor': {'path': cfg['executor_path'], 'sha256': cfg['executor_sha256']},
    }


def validate_ratification(h, repo, cfg, prepared_path, update_path, installed):
    raw = h.checked(repo, cfg['principal_ratification']).read_bytes()
    receipt = json.loads(raw)
    expected = {
        'schema': 'genesis.target-admission-principal-ratification/v1',
        'decision': 'RATIFY_THIS_EXACT_ISOLATED_TARGET_ADMISSION',
        'ratifier': '/root', 'operation': 'admit-target', 'execution_id': cfg['execution_id'],
        'source_C': C, 'runtime_R': R, 'candidate_id': IDENTITIES['candidate_id'],
        'generation': GENERATION, 'evaluation_plan': IDENTITIES['evaluation_plan'],
        'obligation_set': IDENTITIES['obligation_set'], 'scope': 'orchestra.s1',
        'baseline_candidate': IDENTITIES['baseline_candidate'], 'baseline_manifest': IDENTITIES['baseline_manifest'],
    }
    h.require(all(receipt.get(k) == v for k, v in expected.items()), 'Target ratification identity/scope differs')
    governance = {'kind': 'advisory', 'tier': 'T2', 'origin': 'composed', 'predicate': False,
        'contested': False, 'full_ratification_required': True, 'fast_path_requested': False}
    h.require(receipt.get('governance_class') == governance and all(type(receipt['governance_class'][key]) is bool for key in ('predicate', 'contested', 'full_ratification_required', 'fast_path_requested')), 'Full composed T2 ratification required')
    h.require(receipt.get('exact_files') == ratified_files(cfg), 'Target ratified file identities differ')
    h.require(receipt.get('restore') == {k: cfg['origin'][k] for k in ('private_artifact', 'state_member', 'inventory_member', 'target_prefix')}, 'Ratified target custody differs')
    h.require(receipt.get('read_plan') == READ_PLAN and receipt.get('generation_allocation') == cfg['generation_allocation'], 'Ratified reads/allocation differ')
    h.require(receipt.get('binding_destination_path') == PREFIX + 'binding.json', 'Ratified destination differs')
    h.require(receipt.get('target_admission_authorized') is True and receipt.get('bounded_read_processes_authorized') == 2, 'Exact target admission and bounded reads must be authorized')
    h.require(all(receipt.get(k) is False for k in ('read_budget_reset_authorized', 'automatic_retry_authorized', 'production_activation')), 'Ratification expands this operation')
    h.require(h.sha(prepared_path) == cfg['origin']['prepared_member']['sha256'] and h.sha(update_path) == cfg['origin']['update_member']['sha256'], 'Ratified prepared/update bytes changed')
    for ref in (cfg['admission_inputs']['ordinary_policy'], cfg['admission_inputs']['evaluation_policy'], cfg['read_policy'], cfg['query'], cfg['helper'], cfg['generation_allocation_source']):
        h.checked(repo, ref)
    source = h.checked(repo, cfg['admission_inputs']['binding']['source'])
    h.require(source.read_bytes() == installed[PREFIX + 'binding.json'].read_bytes(), 'Installed binding changed')
    evidence = h.validate_binding(cfg, json.loads(prepared_path.read_bytes()), json.loads(source.read_bytes()), installed)
    h.require(receipt.get('review_evidence') == evidence and receipt.get('selected_review_cell_count') == 80, 'Ratification must cover the actual eighty target cells')
    return raw


def snapshot(h, work, label):
    """Direct custody metadata only; never writes or repairs native state."""
    public = work / 'results/public'
    private = work / 'results/private'
    info = TARGET.lstat()
    h.require(TARGET.is_dir() and not TARGET.is_symlink(), 'Target root alias refused')
    rows = []
    native = TARGET / '.atlas'
    for path in sorted(native.glob('evaluation-budget-*.json')):
        h.require(re.fullmatch(r'evaluation-budget-[0-9a-f]{64}\.json', path.name) and path.is_file() and not path.is_symlink(), 'Unexpected budget file')
        raw = path.read_bytes()
        value = json.loads(raw)
        h.require(set(value) == {'schema', 'candidate', 'generation', 'consumer', 'mode', 'index_calls', 'read_calls', 'body_bytes_total'} and value['schema'] == 'evaluation-read-budget/v1', 'Budget public shape differs; private custody preserved')
        dest = public / 'snapshots' / label / path.name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as output:
            output.write(raw)
        rows.append({'file': path.name, 'bytes': len(raw), 'sha256': h.digest(raw), 'value': value})
    files = {}
    for name in ('evaluation-store.json', 'evaluation-policy.json', 'policy.json'):
        path = h.regular(TARGET, '.atlas/' + name)
        raw = path.read_bytes()
        dest = private / 'snapshots' / label / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as output:
            output.write(raw)
        files[name] = {'bytes': len(raw), 'sha256': h.digest(raw)}
    value = {'schema': 'genesis.target-host-budget-snapshot/v1', 'label': label, 'recorded_utc': h.now(),
        'root': str(TARGET), 'device': info.st_dev, 'inode': info.st_ino, 'files': files, 'budgets': rows,
        'pending_budget_entries': sorted(p.name for p in native.glob('evaluation-budget-*') if not p.name.endswith('.json'))}
    h.save(public / 'snapshots' / label / 'metadata.json', value)
    return value


def validate_read_snapshot(h, value, previous, descriptor_sha, policy_sha, count):
    h.require((value['root'], value['device'], value['inode']) == (previous['root'], previous['device'], previous['inode']), 'Native root identity changed between processes')
    h.require(value['files']['evaluation-store.json']['sha256'] == descriptor_sha and value['files']['evaluation-policy.json']['sha256'] == policy_sha, 'Descriptor or reader policy changed')
    h.require(value['files']['policy.json']['sha256'] == h.ORDINARY_SHA, 'Ordinary policy changed')
    h.require(value['files'] == previous['files'], 'Policies or descriptor changed between reads')
    h.require(not value['pending_budget_entries'], 'Pending native ledger state: preserve without retry or repair')
    if count == 0:
        h.require(value['budgets'] == [], 'Target already has a consumer ledger; do not reset it')
        return
    h.require(len(value['budgets']) == 1, 'Exactly the one native target ledger expected')
    expected = {'schema': 'evaluation-read-budget/v1', 'candidate': IDENTITIES['candidate_id'], 'generation': GENERATION,
        'consumer': 'MAINT-TARGET', 'mode': 'deep', 'index_calls': 0, 'read_calls': count,
        'body_bytes_total': count * READ_PLAN['expected_body_bytes']}
    h.require(value['budgets'][0]['value'] == expected, 'Native budget differs from actual authorized calls/body bytes')
    if previous['budgets']:
        h.require(value['budgets'][0]['file'] == previous['budgets'][0]['file'], 'Ledger identity changed')


def export_state(h, work):
    """Always-step custody export: target only, without any native invocation."""
    public = work / 'results/public'
    private = work / 'results/private'
    custody_file = public / 'unit-custody.json'
    if not custody_file.exists():
        return {'exported': False, 'native_operations': 0, 'reason': 'No unit owned by this invocation'}
    custody = json.loads(custody_file.read_bytes())
    info = UNIT.lstat()
    h.require(not UNIT.is_symlink() and info.st_dev == custody['device'] and info.st_ino == custody['inode'], 'Export must use this invocation\'s owned unit')
    h.require(sorted(p.name for p in UNIT.iterdir()) in ([], ['target']), 'Unexpected sibling materialization; never archive baseline/source state')
    h.require(not TARGET.is_symlink() and (not TARGET.exists() or TARGET.is_dir()), 'Export must not follow a replaced target root')
    inventory = h.custody_inventory(TARGET) if TARGET.exists() else []
    inventory_sha = h.digest(h.raw_json(inventory))
    reference = public / 'export-state.json'
    if reference.exists():
        previous = json.loads(reference.read_bytes())
        h.checked(private, previous['archive'])
        h.require(previous['inventory_sha256'] == inventory_sha, 'Target changed after export; preserve rather than overwrite')
        return previous
    h.require(not any(row['kind'] == 'other' for row in inventory), 'Special native entry requires preservation without reinterpretation')
    private.mkdir(parents=True, exist_ok=True)
    h.save(private / 'target-state-inventory.json', inventory)
    archive = private / 'admitted-target-state.tar.gz'
    partial = private / ('admitted-target-state.tar.gz.partial-' + str(os.getpid()))
    h.require(not archive.exists() and not partial.exists(), 'Fresh export paths required')
    with tarfile.open(partial, 'w:gz', dereference=False) as tar:
        if TARGET.exists():
            tar.add(TARGET, arcname='target', recursive=True)
    os.replace(partial, archive)
    result = {'schema': 'genesis.target-admission-state-export/v1', 'exported': True, 'recorded_utc': h.now(),
        'native_operations': 0, 'archive': {'path': archive.name, 'bytes': archive.stat().st_size, 'sha256': h.sha(archive)},
        'inventory_sha256': inventory_sha, 'target_exists': TARGET.exists(), 'baseline_restored': False, 'source_restored': False,
        'classification': 'Private principal custody; complete target, opaque CAS, actual native descriptor/projection/ledgers and partial state. Never reactivate by editing descriptor or resetting budget.'}
    h.save(reference, result)
    return result


def execute(h, args, repo, work):
    h.require(os.environ.get('GITHUB_RUN_ATTEMPT') == '1', 'Rerun refused; reconcile the prior attempt')
    h.require(not work.is_relative_to(UNIT) and not work.is_relative_to(Path('/tmp/genesis-current-unit-0aad3fcda615')), 'Control work must stay outside native roots')
    cfg_path = h.checked(repo, {'path': args.config, 'sha256': h.regular(repo, args.config_sha_file).read_text().strip()})
    cfg = json.loads(cfg_path.read_bytes())
    h.require(not h.unresolved(cfg), 'Unresolved final configuration: ' + ', '.join(h.unresolved(cfg)))
    h.require(cfg['schema'] == 'genesis.target-admission-ci/v1' and cfg['operation'] == 'first-target-admission-two-reads-once', 'Wrong operation scope')
    h.require(cfg['source_C'] == C and cfg['runtime_R'] == R and cfg['identities'] == IDENTITIES and cfg['actor'] == '/root', 'Frozen identities differ')
    h.require(cfg['target_root'] == str(TARGET) and cfg['generation'] == GENERATION and cfg['read_plan'] == READ_PLAN, 'Frozen target/generation/read plan differs')
    h.require(cfg['helper'] == {'path': HELPER_PATH, 'bytes': 48217, 'sha256': HELPER_SHA}, 'Helper identity differs')
    h.require(h.sha(Path(__file__)) == cfg['executor_sha256'] and h.checked(repo, {'path': cfg['executor_path'], 'sha256': cfg['executor_sha256']}).resolve() == Path(__file__).resolve(), 'Frozen executor differs')
    h.require(isinstance(cfg['execution_id'], str) and cfg['execution_id'].strip(), 'Coordinator execution identity required')
    h.require(not UNIT.exists() and not UNIT.is_symlink() and not (work / 'results').exists(), 'Fresh one-shot host required; no state will be deleted')
    public = work / 'results/public'
    private = work / 'results/private'
    downloads = work / 'downloads'
    public.mkdir(parents=True)
    private.mkdir()
    downloads.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(cfg_path, public / 'config-original.json')
    shutil.copyfile(Path(__file__), public / 'executor.py')
    state = {'schema': 'genesis.target-admission-ci-state/v1', 'execution_id': cfg['execution_id'], 'phase': 'VALIDATING',
        'started_utc': h.now(), 'run_id': os.environ.get('GITHUB_RUN_ID'), 'run_attempt': os.environ.get('GITHUB_RUN_ATTEMPT'),
        'job': os.environ.get('GITHUB_JOB'), 'control_commit': os.environ.get('GITHUB_SHA'), 'hostname': platform.node(),
        'boot_id': Path('/proc/sys/kernel/random/boot_id').read_text().strip(), 'coordinator_pid': os.getpid(),
        'commands': [], 'native_initialization': 'NOT_RUN', 'native_admission': 'NOT_RUN', 'reads_attempted': 0, 'reads_ready': 0,
        'automatic_retry': False, 'budget_reset_performed': False, 'baseline_restored': False, 'source_restored': False,
        'private_finalization': 'NOT_RUN', 'production_activation': False, 'global_acceptance': False}
    def phase(name):
        state['phase'] = name
        state['updated_utc'] = h.now()
        h.save(public / 'state.json', state, False)
        print(json.dumps({'phase': name}), flush=True)
    def command(label, argv, cwd, timeout, ratify=False):
        h.require(not any(c['label'] == label for c in state['commands']), 'Command replay refused')
        h.require(not ratify or label == 'native-admit-target', 'Ratifier restricted to one target admission')
        operation = private / 'operations' / f'{len(state["commands"])+1:02d}-{label}'
        operation.mkdir(parents=True)
        receipt = {'schema': 'genesis.target-command-attempt/v1', 'label': label, 'argv': [str(x) for x in argv], 'cwd': str(cwd),
            'started_utc': h.now(), 'status': 'STARTED', 'automatic_retry': False, 'inherited_ratifier_removed': True,
            'known_github_credentials_removed': True, 'explicit_environment': {'ATLAS_ACTOR': '/root', **({'ATLAS_RATIFY_TOKEN': '/root'} if ratify else {})}}
        receipt_path = public / 'operations' / operation.name / 'receipt.json'
        h.save(receipt_path, receipt)
        state['commands'].append({'label': label, 'receipt': receipt_path.relative_to(public).as_posix()})
        phase(state['phase'])
        environment = os.environ.copy()
        for key in ('ATLAS_RATIFY_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN', 'GENESIS_CURRENT_CONFIG_SHA256', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'):
            environment.pop(key, None)
        environment.update(ATLAS_ACTOR='/root', GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0')
        if ratify:
            environment['ATLAS_RATIFY_TOKEN'] = '/root'
        process = None
        started = time.monotonic()
        with (operation / 'stdout.txt').open('xb') as stdout, (operation / 'stderr.txt').open('xb') as stderr:
            try:
                process = subprocess.Popen(receipt['argv'], cwd=cwd, env=environment, stdin=subprocess.DEVNULL, stdout=stdout, stderr=stderr, start_new_session=True)
                receipt['pid'] = process.pid
                h.save(receipt_path, receipt, False)
                try:
                    receipt.update(status='COMPLETED', exit_code=process.wait(timeout=timeout))
                except subprocess.TimeoutExpired:
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    process.wait()
                    receipt.update(status='TIMEOUT_PROCESS_GROUP_KILLED', exit_code=process.returncode)
            except BaseException as error:
                if process is not None and process.poll() is None:
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    process.wait()
                receipt.update(status='INTERRUPTED_OR_EXECUTION_ERROR', exit_code=None, error=type(error).__name__)
                raise
            finally:
                stdout.flush()
                stderr.flush()
                receipt.update(finished_utc=h.now(), elapsed_seconds=round(time.monotonic()-started, 6))
                for name in ('stdout', 'stderr'):
                    path = operation / (name + '.txt')
                    receipt[name] = {'private_path': path.relative_to(private).as_posix(), 'bytes': path.stat().st_size, 'sha256': h.sha(path)}
                h.save(receipt_path, receipt, False)
        h.require(receipt['status'] == 'COMPLETED' and receipt.get('exit_code') == 0, 'Command failed/incomplete; no retry: ' + label)
        return operation / 'stdout.txt', receipt
    failures = []
    owned = False
    runtime_ready = False
    descriptor_bytes = None
    materialization_before = None
    identity = None
    runtime = work / 'runtime'
    atlas = runtime / 'modules/atlas'
    bun = runtime / 'bin/bun'
    try:
        allocation = json.loads(h.checked(repo, cfg['generation_allocation_source']).read_bytes())
        h.require(allocation == cfg['generation_allocation'] and allocation['allocated_by'] == '/root' and allocation['target_generation'] == GENERATION and allocation['read_budget_reset_authorized'] is False, 'Original coordinator allocation differs')
        h.require(allocation['target_admission_authorized'] is False, 'Historical allocation was edited; new authorization must be separate')
        inputs = cfg['admission_inputs']
        ordinary = h.checked(repo, inputs['ordinary_policy'])
        policy = h.checked(repo, inputs['evaluation_policy'])
        reader_policy = h.checked(repo, cfg['read_policy'])
        query = h.checked(repo, cfg['query'])
        h.require(h.sha(ordinary) == h.ORDINARY_SHA, 'Ordinary policy bytes changed')
        expected_policy = {'schema': 'ownership-evaluation-policy/v1', 'root': str(TARGET),
            'evaluationPlan': IDENTITIES['evaluation_plan'], 'obligationSet': IDENTITIES['obligation_set'], 'evaluationCandidate': IDENTITIES['candidate_id'],
            'generation': GENERATION, 'scope': 'orchestra.s1', 'actor': '/root', 'operations': ['admit'], 'consumer': None}
        h.require(json.loads(policy.read_bytes()) == expected_policy, 'Exact target admit-only policy required')
        h.require(json.loads(reader_policy.read_bytes()) == {**expected_policy, 'operations': ['read'], 'consumer': READ_PLAN['consumer']}, 'Exact target reader policy required')
        h.require(json.loads(query.read_bytes()) == READ_PLAN['query'], 'Reviewed query differs')
        h.checked(repo, cfg['principal_ratification'])
        documents = {}
        h.require(len(inputs['reviews']) == 2, 'Two real review records required')
        for item in [inputs['binding'], *[r[name] for r in inputs['reviews'] for name in ('request', 'response')]]:
            h.require(set(item) == {'source', 'destination_path'}, 'Review transport schema differs')
            dest = str(h.relative(item['destination_path']))
            h.require(dest.startswith(PREFIX) and dest not in documents, 'New distinct target evidence namespace required')
            documents[dest] = h.checked(repo, item['source'])
        h.require(set(documents) == {PREFIX + x for x in ('J1-request.md', 'J1-response.md', 'J2-request.md', 'J2-response.md', 'binding.json')} and inputs['binding']['destination_path'] == PREFIX + 'binding.json', 'Exact five target evidence destinations required')
        head, _ = command('control-head', ['git', 'rev-parse', 'HEAD'], repo, 30)
        h.require(head.read_text().strip() == os.environ['GITHUB_SHA'], 'Control checkout identity differs')
        phase('RESTORING_QUALIFIED_RUNTIME')
        runtime_zip = h.acquire_artifact(cfg['repository'], cfg['runtime_artifact'], downloads / 'runtime.zip')
        release = work / 'runtime-release'
        release.mkdir()
        h.require({f['path'] for f in cfg['runtime_artifact']['files']} == {'genesis-evaluation-runtime.tar.gz', 'runtime-metadata.json', 'runtime-identity.json', 'checksums.sha256'} and len(cfg['runtime_artifact']['files']) == 4, 'Exact qualified release required')
        for ref in cfg['runtime_artifact']['files']:
            h.zip_member(runtime_zip, ref, release / ref['path'])
        metadata = json.loads((release / 'runtime-metadata.json').read_bytes())
        h.require(metadata == cfg['runtime_metadata_expected'] and metadata['source_revision'] == R, 'Qualified runtime metadata differs')
        h.require(h.sha(release / 'runtime-identity.json') == RUNTIME_IDENTITY_SHA, 'Qualified runtime fingerprint differs')
        identity = json.loads((release / 'runtime-identity.json').read_bytes())
        h.extract_tar(release / 'genesis-evaluation-runtime.tar.gz', runtime, runtime_links=True)
        h.require(h.sha(h.regular(runtime, 'bin/bun')) == metadata['bun_sha256'], 'Bun differs')
        bun.chmod(0o755)
        for label, argv, expected in [('node-version', ['node', '--version'], metadata['node_version']), ('bun-version', [bun, '--version'], metadata['bun_version'])]:
            output, _ = command(label, argv, atlas, 30)
            h.require(output.read_text().strip() == expected, 'Qualified runtime version differs: ' + label)
        before, _ = command('runtime-identity-before', [bun, '-e', h.IDENTITY_CODE], atlas, 60)
        h.require(json.loads(before.read_bytes()) == identity, 'Restored runtime identity differs')
        runtime_ready = True
        shutil.copyfile(release / 'runtime-metadata.json', public / 'runtime-metadata-original.json')
        phase('VERIFYING_ACTUAL_PREPARATION_AND_TARGET_CUSTODY')
        origin = cfg['origin']
        origin_zip = h.acquire_artifact(cfg['repository'], origin['public_artifact'], downloads / 'origin-public.zip')
        prior = work / 'origin-public'
        prior.mkdir()
        for key, ref in origin['public_files'].items():
            h.zip_member(origin_zip, ref, prior / (key + '.json'))
        previous = json.loads((prior / 'state.json').read_bytes())
        export = json.loads((prior / 'export.json').read_bytes())
        baseline = json.loads((prior / 'admission.json').read_bytes())
        observations = json.loads((prior / 'observations.json').read_bytes())
        comparison = json.loads((prior / 'runtime.json').read_bytes())
        h.require(previous['run_id'] == str(origin['run_id']) and previous['control_commit'] == origin['control_commit'] and previous['collection_complete'] is True and previous['failures'] == [], 'Actual source run did not complete')
        h.require(previous['target_admission'] == previous['target_finalization'] == 'NOT_RUN' and export['target_exists'] is True and export['target_state_children'] == ['cas'], 'Target has already gained authority or is absent')
        h.require(baseline['candidate_id'] == IDENTITIES['baseline_candidate'] and baseline['ownership'] == IDENTITIES['baseline_manifest'] and baseline['emitted'] is True, 'Actual admitted baseline linkage differs')
        h.require(len(observations) == 20 and all(row['met'] is True for row in observations), 'Recorded prospective controls differ; do not silently proceed')
        h.require(comparison == {'equal': True, 'before_sha256': RUNTIME_IDENTITY_SHA, 'after_sha256': RUNTIME_IDENTITY_SHA}, 'Source runtime identity differs')
        h.require(export['archive'] == origin['state_member'] and export['inventory_sha256'] == origin['inventory_member']['sha256'], 'Original state export differs')
        h.require(origin['target_prefix'] == 'target', 'Only target may be restored')
        private_zip = h.acquire_artifact(cfg['repository'], origin['private_artifact'], downloads / 'origin-private.zip')
        state_tar = downloads / 'membership-unit-state.tar.gz'
        h.zip_member(private_zip, origin['state_member'], state_tar)
        inventory_path = private / 'origin-unit-state-inventory.json'
        h.zip_member(private_zip, origin['inventory_member'], inventory_path)
        prepared_path = private / 'target-prepared-original.json'
        update_path = private / 'target-update-original.json'
        h.zip_member(private_zip, origin['prepared_member'], prepared_path)
        h.zip_member(private_zip, origin['update_member'], update_path)
        for ref in (origin['prepared_member'], origin['update_member']):
            h.require(any(all(row.get(k) == ref[k] for k in ('path', 'bytes', 'sha256')) for row in export['target_outputs']), 'Target output not linked by original export')
        inventory = json.loads(inventory_path.read_bytes())
        expected_inventory = [{**row, 'path': row['path'][len('target/'):]} for row in inventory if row['path'].startswith('target/')]
        h.require(len(expected_inventory) == origin['target_regular_files'] and all(row['kind'] == 'file' for row in expected_inventory) and sum(row['bytes'] for row in expected_inventory) == origin['target_regular_bytes'], 'Target inventory scope differs')
        h.require(all(not row['path'].startswith('.atlas/') or row['path'].startswith('.atlas/cas/') for row in expected_inventory), 'Source target was not CAS-only')
        UNIT.mkdir()
        owned = True
        info = UNIT.stat()
        h.save(public / 'unit-custody.json', {'schema': 'genesis.target-unit-custody/v1', 'root': str(UNIT), 'device': info.st_dev, 'inode': info.st_ino,
            'target_root': str(TARGET), 'execution_id': cfg['execution_id'], 'candidate_id': IDENTITIES['candidate_id'], 'original_archive_sha256': origin['state_member']['sha256']})
        h.extract_tar(state_tar, TARGET, prefix='target', maximum=origin['target_regular_bytes'])
        h.require(h.custody_inventory(TARGET) == expected_inventory, 'Restored target differs from exact inventory')
        h.cas_only(TARGET)
        h.require(not (UNIT / 'baseline').exists() and not (UNIT / 'source').exists(), 'Operational baseline/source must not be restored')
        head, _ = command('target-source-head', ['git', 'rev-parse', 'HEAD'], TARGET, 30)
        h.require(head.read_text().strip() == C, 'Target Git source identity differs')
        prepared = json.loads(prepared_path.read_bytes())
        update = json.loads(update_path.read_bytes())
        candidate = prepared['candidate']
        h.require(set(prepared) == {'schema', 'candidate_id', 'candidate'} and prepared['schema'] == 'genesis-native-prepared/v2' and prepared['candidate_id'] == IDENTITIES['candidate_id'], 'Target prepared envelope differs')
        h.require(set(update) == {'kind', 'prepared', 'targetGeneration', 'affected', 'calls'} and update['kind'] == 'prepared-evaluation-update' and update['prepared'] == prepared and update['targetGeneration'] == GENERATION, 'Actual target update differs')
        h.require(update['affected'] == ['s1.api.boundaries', 's1.api.sdk-composition', 's1.api.surface-disposition', 's1.subslice04.domains'] and update['calls'] == ['s1.api.boundaries', 's1.api.sdk-composition', 's1.api.surface-disposition'], 'Recorded M1 transformation differs')
        h.require(candidate['repo_root'] == str(TARGET) and candidate['source_revision'] == candidate['observed_head'] == C and candidate['scope'] == 'orchestra.s1' and candidate['phase'] == 'evaluation', 'Target source/root/scope differs')
        h.require(candidate['runtime_identity'] == identity and candidate['original_candidate'] == IDENTITIES['original_candidate'] and candidate['evaluation'] == {'phase': 'evaluation', 'evaluationPlan': IDENTITIES['evaluation_plan'], 'obligationSet': IDENTITIES['obligation_set']}, 'Target native context differs')
        domains = [entry for entry in candidate['entries'] if entry['key'] == READ_PLAN['query']['key']]
        h.require(len(domains) == 1 and domains[0]['artifact']['result'] == READ_PLAN['expected_result_id'], 'Exact Domains target result differs')
        installed = {}
        for path, source in documents.items():
            for row in candidate['observations']:
                key = row['key']
                h.require(key != 'file:' + path and not (key.startswith('members:') and (path == key[8:] or path.startswith(key[8:] + '/'))), 'Review evidence would change a prepared source selection')
            destination = TARGET / h.relative(path)
            h.require(not destination.exists(), 'Review destination already exists')
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open('xb') as output:
                output.write(source.read_bytes())
            installed[path] = destination
        ratification = validate_ratification(h, repo, cfg, prepared_path, update_path, installed)
        (public / 'principal-ratification-original.json').write_bytes(ratification)
        shutil.copyfile(h.checked(repo, cfg['generation_allocation_source']), public / 'generation-allocation-original.json')
        materialization_before = h.tree_inventory(TARGET, include_cas=False)
        h.cas_only(TARGET)
        phase('INITIALIZING_TARGET_ONCE')
        state['native_initialization'] = 'ATTEMPT_STARTED'
        cli = atlas / 'scripts/genesis-evaluation.ts'
        output, _ = command('native-init-store', [bun, cli, 'init-store', TARGET, prepared_path, GENERATION], atlas, 120)
        h.require(json.loads(output.read_bytes()) == {'kind': 'evaluation-store-initialized', 'policy': 'NOT_CREATED', 'admission': 'NOT_RUN'}, 'Native init-store output differs')
        descriptor_bytes = h.regular(TARGET, '.atlas/evaluation-store.json').read_bytes()
        info = TARGET.stat()
        descriptor = {'schema': 'ownership-evaluation-store/v1', 'root': str(TARGET), 'device': info.st_dev, 'inode': info.st_ino,
            'evaluationPlan': IDENTITIES['evaluation_plan'], 'obligationSet': IDENTITIES['obligation_set'], 'evaluationCandidate': IDENTITIES['candidate_id'],
            'generation': GENERATION, 'scope': 'orchestra.s1', 'original_root': str(UNIT / 'source'), 'initialized_cas_only': True}
        h.require(json.loads(descriptor_bytes) == descriptor, 'Native target descriptor differs from actual host')
        (public / 'native-descriptor-original.json').write_bytes(descriptor_bytes)
        state['native_initialization'] = 'INITIALIZED_BY_NATIVE_CLI'
        for source, name in ((ordinary, 'policy.json'), (policy, 'evaluation-policy.json')):
            with (TARGET / '.atlas' / name).open('xb') as output:
                output.write(source.read_bytes())
        h.require(validate_ratification(h, repo, cfg, prepared_path, update_path, installed) == ratification, 'Ratified bytes changed before admission')
        phase('ADMITTING_TARGET_ONCE')
        state['native_admission'] = 'ATTEMPT_STARTED'
        admitted_path, admitted_receipt = command('native-admit-target', [bun, cli, 'admit-target', TARGET, prepared_path, PREFIX + 'binding.json'], atlas, 600, ratify=True)
        admitted = json.loads(admitted_path.read_bytes())
        h.require(admitted['kind'] == 'evaluation-admission-attempt' and admitted['phase'] == 'evaluation' and admitted['candidate_id'] == IDENTITIES['candidate_id'] and admitted['generation'] == GENERATION and re.fullmatch('[0-9a-f]{64}', admitted['ownership']), 'Actual target admission identity differs')
        gates = admitted['check']['gates']
        h.require(admitted['check']['wouldEmit'] is True and len(gates) == 4 and {g['gate'] for g in gates} == {'shape', 'truth', 'authz', 'ratify'} and all(g['pass'] is True for g in gates), 'Four native admission gates did not pass')
        h.require(admitted['emission']['ok'] is True and admitted['emission']['data']['emitted'] is True, 'Native target did not emit')
        state.update(native_admission='EMITTED', actual_manifest=admitted['ownership'], actual_generation=admitted['generation'])
        h.save(public / 'admission-native-metadata.json', {'schema': 'genesis.target-native-admission-metadata/v1', 'kind': admitted['kind'], 'phase': admitted['phase'], 'candidate_id': admitted['candidate_id'], 'ownership': admitted['ownership'], 'generation': admitted['generation'], 'check': admitted['check'], 'emission_ok': True, 'emitted': True, 'pid': admitted_receipt['pid'], 'private_stdout': admitted_receipt['stdout']})
        after_admit = snapshot(h, work, 'after-admission')
        h.require(not after_admit['budgets'] and not after_admit['pending_budget_entries'], 'Unexpected pre-consumption ledger; preserve without resetting')
        h.require(after_admit['files']['evaluation-store.json']['sha256'] == h.digest(descriptor_bytes), 'Descriptor changed during admission')
        h.require(after_admit['files']['policy.json']['sha256'] == h.sha(ordinary) and after_admit['files']['evaluation-policy.json']['sha256'] == h.sha(policy), 'Admission changed exact policies')
        phase('INSTALLING_EXACT_READER_POLICY')
        target_policy = h.regular(TARGET, '.atlas/evaluation-policy.json')
        h.require(target_policy.read_bytes() == policy.read_bytes(), 'Admission policy changed unexpectedly')
        # The only policy transition is explicit and byte-exact. No process is active.
        with target_policy.open('wb') as output:
            output.write(reader_policy.read_bytes())
            output.flush()
            os.fsync(output.fileno())
        previous_snapshot = snapshot(h, work, 'before-first-read')
        validate_read_snapshot(h, previous_snapshot, previous_snapshot, h.digest(descriptor_bytes), h.sha(reader_policy), 0)
        read_receipts = []
        expected_label = {'phase': 'evaluation', 'evaluationPlan': IDENTITIES['evaluation_plan'], 'obligationSet': IDENTITIES['obligation_set'], 'evaluationCandidate': IDENTITIES['candidate_id'], 'generation': admitted['generation'], 'manifest': admitted['ownership']}
        for number in (1, 2):
            phase('READING_DOMAINS_PROCESS_' + str(number))
            state['reads_attempted'] = number
            before_read = snapshot(h, work, 'before-read-' + str(number))
            h.require(before_read['budgets'] == previous_snapshot['budgets'] and before_read['files'] == previous_snapshot['files'] and (before_read['device'], before_read['inode']) == (previous_snapshot['device'], previous_snapshot['inode']), 'State changed between reader processes')
            try:
                read_path, receipt = command('native-domains-read-' + str(number), [bun, cli, 'read', TARGET, query], atlas, 180)
            finally:
                # Captures debits even when the native CLI returns HOLD/nonzero.
                after_read = snapshot(h, work, 'after-read-' + str(number))
            result = json.loads(read_path.read_bytes())
            h.require(result['kind'] == 'ready' and result['evaluation'] == expected_label and result['manifest'] == admitted['ownership'] and result['result'] == READ_PLAN['expected_result_id'], 'Governed read returned wrong authority/result or HOLD')
            h.require(result['key'] == READ_PLAN['query']['key'] and result['scope'] == 'orchestra.s1' and result['historical'] is False, 'Read selection or historical label differs')
            body = result['body'].encode('utf-8')
            h.require(len(body) == READ_PLAN['expected_body_bytes'] and h.digest(body) == READ_PLAN['expected_body_sha256'], 'Native Domains body differs')
            h.require(all(re.fullmatch('[0-9a-f]{64}', result[name]) for name in ('artifact', 'receipt')) and isinstance(result['checked'], list) and isinstance(result['knowledge'], dict), 'Ready receipt metadata differs')
            h.require(receipt['pid'] != admitted_receipt['pid'] and receipt['pid'] != os.getpid() and all(receipt['pid'] != old['pid'] for old in read_receipts), 'Distinct actual reader processes required')
            validate_read_snapshot(h, after_read, before_read, h.digest(descriptor_bytes), h.sha(reader_policy), number)
            metadata_read = {'schema': 'genesis.target-native-read-metadata/v1', 'ordinal': number, 'pid': receipt['pid'],
                **{key: result[key] for key in ('kind', 'evaluation', 'manifest', 'artifact', 'result', 'receipt', 'key', 'scope', 'historical')},
                'body': {'bytes': len(body), 'sha256': h.digest(body)}, 'private_stdout': receipt['stdout'],
                'before_snapshot': 'snapshots/before-read-' + str(number) + '/metadata.json', 'after_snapshot': 'snapshots/after-read-' + str(number) + '/metadata.json'}
            h.save(public / ('read-' + str(number) + '-metadata.json'), metadata_read)
            read_receipts.append(receipt)
            previous_snapshot = after_read
            state['reads_ready'] = number
        h.save(public / 'process-reopen-evidence.json', {'schema': 'genesis.target-process-reopen-evidence/v1', 'status': 'TWO_ACTUAL_READY_READS',
            'host': {key: state[key] for key in ('run_id', 'run_attempt', 'job', 'hostname', 'boot_id')},
            'admission_pid': admitted_receipt['pid'], 'read_pids': [r['pid'] for r in read_receipts],
            'root': str(TARGET), 'device': info.st_dev, 'inode': info.st_ino, 'descriptor_sha256': h.digest(descriptor_bytes),
            'reader_policy_sha256': h.sha(reader_policy), 'actual_manifest': admitted['ownership'], 'generation': admitted['generation'],
            'final_ledger': previous_snapshot['budgets'], 'scope': 'Process exit/reopen on one CI host only; no OS crash, migration, concurrency, D10 or global acceptance claim.'})
        phase('TARGET_ADMITTED_AND_TWO_READS_RECORDED')
    except BaseException as error:
        failures.append({'phase': state['phase'], 'error': type(error).__name__ + ': ' + str(error)})
        h.save(private / 'execution-error.json', {'failures': failures, 'traceback': traceback.format_exc()})
        phase('FAILED_OR_INTERRUPTED_STATE_PRESERVED')
    finally:
        if runtime_ready:
            try:
                output, _ = command('runtime-identity-after', [bun, '-e', h.IDENTITY_CODE], atlas, 60)
                after = json.loads(output.read_bytes())
                h.save(public / 'runtime-identity-comparison.json', {'equal': after == identity, 'before_sha256': h.digest(h.raw_json(identity)), 'after_sha256': h.digest(h.raw_json(after))})
                h.require(after == identity, 'Qualified runtime identity changed')
            except BaseException as error:
                failures.append({'phase': 'FINAL_RUNTIME_IDENTITY', 'error': type(error).__name__ + ': ' + str(error)})
        if owned:
            try:
                h.require(not (UNIT / 'baseline').exists() and not (UNIT / 'source').exists(), 'A sibling native root appeared')
                if descriptor_bytes is not None:
                    h.require(h.regular(TARGET, '.atlas/evaluation-store.json').read_bytes() == descriptor_bytes, 'Native descriptor changed; do not rewrite it')
                if materialization_before is not None:
                    h.require(h.tree_inventory(TARGET, include_cas=False) == materialization_before, 'Target materialization changed outside native state')
            except BaseException as error:
                failures.append({'phase': 'FINAL_TARGET_PRESERVATION', 'error': type(error).__name__ + ': ' + str(error)})
            try:
                export_state(h, work)
            except BaseException as error:
                failures.append({'phase': 'PRIVATE_TARGET_EXPORT', 'error': type(error).__name__ + ': ' + str(error)})
        state.update(finished_utc=h.now(), failures=failures, collection_complete=not failures,
            process_reopen_observed=not failures and state['reads_ready'] == 2, maintenance_acceptance='NOT_CLAIMED')
        if failures:
            state['phase'] = 'FAILED_OR_INTERRUPTED_STATE_PRESERVED'
        h.save(public / 'state.json', state, False)
    return 1 if failures else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['run', 'export'])
    parser.add_argument('--config')
    parser.add_argument('--config-sha-file')
    args = parser.parse_args()
    if os.environ.get('GITHUB_ACTIONS') != 'true' or platform.system() != 'Linux':
        raise RuntimeError('Linux GitHub Actions only; no local execution')
    repo = Path(os.environ['GITHUB_WORKSPACE']).resolve()
    work = Path(os.environ['GENESIS_WORK']).resolve()
    h = load_helpers(repo)
    if args.mode == 'export':
        result = export_state(h, work)
        print(json.dumps({'exported': result.get('exported', False), 'native_operations': 0, 'archive': result.get('archive')}))
        return 0
    h.require(args.config and args.config_sha_file, 'Exact final config and digest required')
    return execute(h, args, repo, work)


if __name__ == '__main__':
    raise SystemExit(main())
