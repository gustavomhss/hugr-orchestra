#!/usr/bin/env python3
"""CI-only D10 admission and finite adaptive transport on one physical host.

No query after the first is predetermined. No old execute/export function is used.
The mailbox is data only; a completed or uncertain attempt is never replayed.
"""
from __future__ import annotations
import argparse
import base64
import datetime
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
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

C = '96f273df8a5896e6aef0343b60d5a424ba5e2f66'
R = '6bbb5dfb61d003b88ae5414a37605b442e95ece9'
GENERATION = 'a82d3b438e0123abe446ac99e164028c3be1fd1ef0f13b3ed93f796d9f8d2db1'
EXECUTION = 'genesis-d10-1324cbe454b9-first-use-01'
CASE = 'S1-04-D10'
UNIT = Path('/tmp/genesis-membership-v2-1324cbe454b9')
BASELINE = UNIT / 'baseline'
SOURCE = UNIT / 'source'
PREFIX = 'evaluation-admission-d10-01/'
REMOTE = 'docs/atlas-genesis-requalification/parallel-maintenance-s1/d10-executor-draft/'
HELPER_PATH = 'docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/ci-admit-controls.py'
HELPER_SHA = '34ac19c0dc4afdfca03d8610ff9304f55fe9096b7522ac962a55491bcbd37681'
RUNTIME_SHA = 'b2366ad143c38d6dddd87f4d8ef16ecc71f7674a006116c65bced9923ff914b9'
IDS = {
    'original_candidate': '9a2c302fb87b6c36ee19de242be74dd1ba4174ce80a345e6487590599e1e5cb3',
    'candidate_id': 'ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44',
    'evaluation_plan': '3d4067f58d7f995937d7f2f351012c054f79acbfd4360544ac3319de36448a7a',
    'obligation_set': '67a61fcb3816b1d8e75ba5c07def05b4db58ce2d90924ce66ddbb6f9520b0c4c',
}
LIMITS = {'index_calls': 2, 'read_calls': 3, 'body_bytes_total': 100000}
INITIAL = {'operation': 'index', 'query': {'scope': 'orchestra.s1', 'need': 'component'}}
MAILBOX = {'branch': 'genesis-d10-mailbox', 'path_pattern': 'requests/{run}/{seq:04d}.json',
    'poll_seconds': 10, 'deadline_seconds': 3300, 'maximum_native_queries': 5, 'maximum_request_bytes': 16384}
NEEDS = {'entry', 'ownership', 'maintenance', 'operational', 'flow', 'evidence', 'component'}


def load_helpers(repo):
    path = repo / HELPER_PATH
    if not path.is_file() or any(p.is_symlink() for p in (path, *path.parents)):
        raise RuntimeError('Pinned regular generic helper required')
    if hashlib.sha256(path.read_bytes()).hexdigest() != HELPER_SHA:
        raise RuntimeError('Generic helper SHA differs; import refused')
    spec = importlib.util.spec_from_file_location('genesis_d10_verified_helpers', path)
    if spec is None or spec.loader is None:
        raise RuntimeError('Cannot load exact generic helper')
    helper = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(helper)  # Definitions only; no old main/execute/export call.
    return helper


def strict_json(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError('Duplicate JSON key')
            result[key] = value
        return result
    def invalid(value):
        raise ValueError('Non-finite JSON number')
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=invalid)


def save_state(h, work, state):
    state['updated_utc'] = h.now()
    path = work / 'results/public/state.json'
    pending = path.with_suffix('.json.next')
    h.save(pending, state)
    os.replace(pending, path)


def environment():
    # An allowlist avoids inheriting GitHub, Actions, provider or ratification tokens.
    result = {k: os.environ[k] for k in ('PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP') if k in os.environ}
    result.update(ATLAS_ACTOR='/root', LANG='C.UTF-8', LC_ALL='C.UTF-8', TZ='UTC',
        GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0', GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL='/dev/null')
    return result


def command(h, work, state, label, argv, cwd, timeout, allowed=(0,), ratify=False, final=False):
    h.require(not any(row['label'] == label for row in state['commands']), 'Command replay refused: ' + label)
    h.require(not ratify or label == 'native-admit', 'Ratifier only for the single admission')
    if not final:
        timeout = min(timeout, int(state['deadline_epoch'] - time.time()))
    h.require(timeout > 0, 'Finite execution deadline reached')
    number = len(state['commands']) + 1
    operation = work / 'results/private/operations' / f'{number:02d}-{label}'
    operation.mkdir(parents=True, exist_ok=False)
    receipt_path = work / 'results/public/operations' / operation.name / 'receipt.json'
    env = environment()
    if ratify:
        env['ATLAS_RATIFY_TOKEN'] = '/root'
    receipt = {'schema': 'genesis.d10-command-attempt/v1', 'label': label, 'argv': [str(x) for x in argv],
        'cwd': str(cwd), 'started_utc': h.now(), 'status': 'STARTED', 'automatic_retry': False,
        'environment_keys': sorted(env), 'github_credentials_not_forwarded': True,
        'ratifier_forwarded_only_for_this_admission': ratify}
    h.save(receipt_path, receipt)
    state['commands'].append({'label': label, 'receipt': receipt_path.relative_to(work / 'results/public').as_posix()})
    save_state(h, work, state)
    process = None
    start = time.monotonic()
    with (operation / 'stdout.txt').open('xb') as out, (operation / 'stderr.txt').open('xb') as err:
        try:
            process = subprocess.Popen(receipt['argv'], cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                stdout=out, stderr=err, start_new_session=True)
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
            out.flush()
            err.flush()
            receipt.update(finished_utc=h.now(), elapsed_seconds=round(time.monotonic() - start, 6))
            for name in ('stdout', 'stderr'):
                path = operation / (name + '.txt')
                receipt[name] = {'private_path': path.relative_to(work / 'results/private').as_posix(),
                    'bytes': path.stat().st_size, 'sha256': h.sha(path)}
            h.save(receipt_path, receipt, False)
    h.require(receipt['status'] == 'COMPLETED' and receipt.get('exit_code') in allowed,
        'Command failed or uncertain; no retry: ' + label)
    return operation / 'stdout.txt', receipt


def config(h, repo, args):
    h.require(args.config and args.config_sha_file, 'Exact final configuration and digest required')
    path = h.checked(repo, {'path': args.config, 'sha256': h.regular(repo, args.config_sha_file).read_text().strip()})
    cfg = strict_json(path.read_bytes())
    h.require(not h.unresolved(cfg), 'Unresolved final configuration; actual review/ratification required')
    h.require(cfg['schema'] == 'genesis.d10-adaptive-ci/v1' and cfg['operation'] == 'fresh-baseline-admission-and-first-d10-use', 'Wrong D10 scope')
    h.require(cfg['execution_id'] == EXECUTION and cfg['repository'] == 'gustavomhss/hugr-orchestra' and cfg['actor'] == '/root', 'Wrong coordinator context')
    h.require(cfg['required_ci_run_attempt'] == '1' and cfg['execution_branch'] == 'genesis-d10-1324', 'Only the first authorized CI attempt is permitted')
    h.require(cfg['source_C'] == C and cfg['runtime_R'] == R and cfg['identities'] == IDS and cfg['generation'] == GENERATION, 'Frozen native identity differs')
    h.require(cfg['baseline_root'] == str(BASELINE) and cfg['original_root'] == str(SOURCE), 'Native materialization root differs')
    h.require(cfg['consumer'] == {'id': CASE, 'mode': 'deep', 'handle': '/root/d10_consumer'} and cfg['limits'] == LIMITS and cfg['mailbox'] == MAILBOX, 'Consumer limits or transport changed')
    h.require(cfg['helper'] == {'path': HELPER_PATH, 'bytes': 48217, 'sha256': HELPER_SHA}, 'Helper identity differs')
    h.require(cfg['executor_path'] == REMOTE + 'ci-d10-bridge.py' and h.sha(Path(__file__)) == cfg['executor_sha256'], 'Frozen executor differs')
    h.require(h.checked(repo, {'path': cfg['executor_path'], 'sha256': cfg['executor_sha256']}).resolve() == Path(__file__).resolve(), 'Unexpected executor path')
    for name in ('generation_allocation_source', 'generation_allocation_provenance', 'initial_request', 'consumer_transport', 'review_transition', 'workflow', 'read_policy'):
        h.checked(repo, cfg[name])
    h.require(strict_json(h.checked(repo, cfg['initial_request']).read_bytes()) == INITIAL, 'Consumer first query changed')
    allocation = strict_json(h.checked(repo, cfg['generation_allocation_source']).read_bytes())
    h.require(allocation == cfg['generation_allocation'], 'Generation allocation bytes differ')
    h.require(allocation == {'schema': 'genesis.d10-generation-allocation/v1', 'allocated_by': '/root',
        'execution_id': EXECUTION, 'candidate_id': IDS['candidate_id'], 'case_id': CASE, 'generation': GENERATION,
        'first_admission_of_this_candidate_generation': True, 'first_execution_of_this_case': True,
        'reuse_prior_native_state': False, 'read_budget_reset_authorized': False, 'automatic_retry_authorized': False,
        'target_admission_authorized': False}, 'Allocation expands scope')
    h.require(all(type(allocation[key]) is bool for key in ('first_admission_of_this_candidate_generation', 'first_execution_of_this_case',
        'reuse_prior_native_state', 'read_budget_reset_authorized', 'automatic_retry_authorized', 'target_admission_authorized')), 'Allocation flags must be booleans')
    return cfg, path


def ratified_files(cfg):
    return {'prepared': cfg['files']['prepared'], 'binding': cfg['admission_inputs']['binding']['source'],
        'ordinary_policy': cfg['admission_inputs']['ordinary_policy'], 'evaluation_policy': cfg['admission_inputs']['evaluation_policy'],
        'read_policy': cfg['read_policy'], 'initial_request': cfg['initial_request'], 'consumer_transport': cfg['consumer_transport'],
        'review_transition': cfg['review_transition'], 'generation_allocation': cfg['generation_allocation_source'],
        'helper': cfg['helper'], 'executor': {'path': cfg['executor_path'], 'sha256': cfg['executor_sha256']}, 'workflow': cfg['workflow']}


def validate_ratification(h, repo, cfg, prepared, installed):
    raw = h.checked(repo, cfg['principal_ratification']).read_bytes()
    receipt = strict_json(raw)
    expected = {'schema': 'genesis.d10-principal-ratification/v1', 'decision': 'RATIFY_THIS_EXACT_ISOLATED_D10_ADMISSION',
        'ratifier': '/root', 'operation': 'admit', 'execution_id': EXECUTION, 'source_C': C, 'runtime_R': R,
        'candidate_id': IDS['candidate_id'], 'generation': GENERATION, 'evaluation_plan': IDS['evaluation_plan'],
        'obligation_set': IDS['obligation_set'], 'scope': 'orchestra.s1', 'case_id': CASE}
    h.require(all(receipt.get(k) == v for k, v in expected.items()), 'Exact D10 ratification is missing')
    h.require(receipt.get('governance_class') == {'kind': 'advisory', 'tier': 'T2', 'origin': 'composed',
        'predicate': False, 'contested': False, 'full_ratification_required': True, 'fast_path_requested': False}, 'Full composed T2 ratification required')
    h.require(all(type(receipt['governance_class'][key]) is bool for key in
        ('predicate', 'contested', 'full_ratification_required', 'fast_path_requested')), 'Governance flags must be booleans')
    h.require(receipt.get('exact_files') == ratified_files(cfg) and receipt.get('generation_allocation') == cfg['generation_allocation'], 'Ratified bytes/allocation differ')
    h.require(receipt.get('restore') == {key: cfg['preparation'][key] for key in ('private_artifact', 'state_member', 'inventory_member', 'restore_prefix')}, 'Ratified CAS-only custody differs')
    h.require(receipt.get('consumer') == cfg['consumer'] and receipt.get('limits') == LIMITS and receipt.get('mailbox') == MAILBOX, 'Ratified consumer transport differs')
    h.require(receipt.get('binding_destination_path') == PREFIX + 'binding.json' and receipt.get('selected_review_cell_count') == 80, 'Effective full native binding required')
    h.require(receipt.get('supplement_cells_per_reviewer') == 10 and receipt.get('preserved_cells_per_reviewer') == 30, 'Accepted review delta differs')
    h.require(receipt.get('bounded_adaptive_consumer_authorized') is True and all(receipt.get(key) is False for key in
        ('read_budget_reset_authorized', 'automatic_retry_authorized', 'descriptor_rehost_authorized', 'target_admission_authorized', 'production_activation')), 'Ratification widens this operation')
    binding = strict_json(h.checked(repo, cfg['admission_inputs']['binding']['source']).read_bytes())
    h.require(installed[PREFIX + 'binding.json'].read_bytes() == h.checked(repo, cfg['admission_inputs']['binding']['source']).read_bytes(), 'Installed binding changed')
    evidence = h.validate_binding(cfg, prepared, binding, installed)
    h.require(receipt.get('review_evidence') == evidence, 'Ratification does not cover the actual effective requests/responses')
    return raw


def snapshot(h, work, label):
    info = BASELINE.lstat()
    h.require(BASELINE.is_dir() and not BASELINE.is_symlink(), 'Baseline root replaced')
    files = {}
    for name in ('evaluation-store.json', 'evaluation-policy.json', 'policy.json'):
        path = h.regular(BASELINE, '.atlas/' + name)
        raw = path.read_bytes()
        dest = work / 'results/private/snapshots' / label / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as stream:
            stream.write(raw)
        files[name] = {'bytes': len(raw), 'sha256': h.digest(raw)}
    rows = []
    native = BASELINE / '.atlas'
    for path in sorted(native.glob('evaluation-budget-*.json')):
        h.require(re.fullmatch(r'evaluation-budget-[0-9a-f]{64}\.json', path.name), 'Unexpected budget name')
        raw = h.regular(BASELINE, '.atlas/' + path.name).read_bytes()
        value = strict_json(raw)
        h.require(set(value) == {'schema', 'candidate', 'generation', 'consumer', 'mode', *LIMITS}, 'Unexpected budget schema; preserve privately')
        h.require(value['schema'] == 'evaluation-read-budget/v1' and value['candidate'] == IDS['candidate_id']
            and value['generation'] == GENERATION and value['consumer'] == CASE and value['mode'] == 'deep', 'Another native consumer or generation appeared')
        h.require(all(type(value[key]) is int and 0 <= value[key] <= LIMITS[key] for key in LIMITS), 'Budget is out of bounds')
        rows.append({'file': path.name, 'bytes': len(raw), 'sha256': h.digest(raw), 'value': value})
    value = {'schema': 'genesis.d10-host-budget-snapshot/v1', 'label': label, 'recorded_utc': h.now(),
        'root': str(BASELINE), 'device': info.st_dev, 'inode': info.st_ino, 'files': files, 'budgets': rows,
        'pending_budget_entries': sorted(p.name for p in native.glob('evaluation-budget-*') if not p.name.endswith('.json'))}
    h.save(work / 'results/public/snapshots' / (label + '.json'), value)
    return value


def same_authority(h, state, value, previous):
    h.require((value['root'], value['device'], value['inode']) == (previous['root'], previous['device'], previous['inode']), 'Physical root changed')
    h.require(value['files'] == previous['files'] and value['files']['evaluation-store.json']['sha256'] == state['descriptor_sha256']
        and value['files']['evaluation-policy.json']['sha256'] == state['reader_policy_sha256']
        and value['files']['policy.json']['sha256'] == h.ORDINARY_SHA, 'Frozen native authority changed')
    h.require(not value['pending_budget_entries'] and len(value['budgets']) <= 1, 'Pending or ambiguous budget state; no retry or repair')
    if previous['budgets']:
        h.require(len(value['budgets']) == 1 and value['budgets'][0]['file'] == previous['budgets'][0]['file'], 'Ledger disappeared or was replaced')
    before = previous['budgets'][0]['value'] if previous['budgets'] else {key: 0 for key in LIMITS}
    after = value['budgets'][0]['value'] if value['budgets'] else {key: 0 for key in LIMITS}
    h.require(all(after[key] >= before[key] for key in LIMITS), 'Ledger decreased; no reset permitted')
    return {key: after[key] - before[key] for key in LIMITS}


def bootstrap(h, repo, work, cfg, cfg_path):
    h.require(not UNIT.exists() and not UNIT.is_symlink() and not work.exists(), 'Fresh one-shot host required; no prior state will be deleted')
    public = work / 'results/public'
    private = work / 'results/private'
    public.mkdir(parents=True)
    private.mkdir()
    downloads = work / 'downloads'
    downloads.mkdir()
    shutil.copyfile(cfg_path, public / 'config-original.json')
    shutil.copyfile(Path(__file__), public / 'executor.py')
    state = {'schema': 'genesis.d10-ci-state/v1', 'execution_id': EXECUTION, 'phase': 'VALIDATING', 'started_utc': h.now(),
        'deadline_epoch': time.time() + MAILBOX['deadline_seconds'], 'run_id': os.environ['GITHUB_RUN_ID'],
        'run_attempt': os.environ['GITHUB_RUN_ATTEMPT'], 'control_commit': os.environ['GITHUB_SHA'], 'job': os.environ['GITHUB_JOB'],
        'hostname': platform.node(), 'boot_id': Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
        'config_sha256': h.sha(cfg_path), 'commands': [], 'failures': [], 'native_initialization': 'NOT_RUN', 'native_admission': 'NOT_RUN',
        'runtime_ready': False, 'active': False, 'finished_by_consumer': False, 'queries_attempted': 0,
        'attempts': {'index_calls': 0, 'read_calls': 0}, 'last_response_sha256': None, 'automatic_retry': False,
        'budget_reset_performed': False, 'source_restored': False, 'target_restored': False, 'production_activation': False,
        'case_acceptance': 'NOT_CLAIMED', 'global_acceptance': False}
    save_state(h, work, state)
    inputs = cfg['admission_inputs']
    ordinary = h.checked(repo, inputs['ordinary_policy'])
    admit_policy = h.checked(repo, inputs['evaluation_policy'])
    read_policy = h.checked(repo, cfg['read_policy'])
    expected = {'schema': 'ownership-evaluation-policy/v1', 'root': str(BASELINE), 'evaluationPlan': IDS['evaluation_plan'],
        'obligationSet': IDS['obligation_set'], 'evaluationCandidate': IDS['candidate_id'], 'generation': GENERATION,
        'scope': 'orchestra.s1', 'actor': '/root', 'operations': ['admit'], 'consumer': None}
    h.require(h.sha(ordinary) == h.ORDINARY_SHA and strict_json(admit_policy.read_bytes()) == expected, 'Admission policy differs')
    h.require(strict_json(read_policy.read_bytes()) == {**expected, 'operations': ['index', 'read'], 'consumer': {'id': CASE, 'mode': 'deep'}}, 'Frozen D10 reader policy differs')
    documents = {}
    h.require([row['reviewer'] for row in inputs['reviews']] == ['/root/resume_j1', '/root/resume_j2'], 'The same two reviewers are required')
    for item in [inputs['binding'], *[row[name] for row in inputs['reviews'] for name in ('request', 'response')]]:
        h.require(set(item) == {'source', 'destination_path'}, 'Review transport schema differs')
        dest = str(h.relative(item['destination_path']))
        h.require(dest.startswith(PREFIX) and dest not in documents, 'Distinct fresh evidence path required')
        documents[dest] = h.checked(repo, item['source'])
    h.require(set(documents) == {PREFIX + name for name in ('J1-request.md', 'J1-response.md', 'J2-request.md', 'J2-response.md', 'binding.json')}, 'Five exact binding files required')
    h.require(inputs['binding']['destination_path'] == PREFIX + 'binding.json', 'Binding destination differs')
    h.checked(repo, cfg['principal_ratification'])
    head, _ = command(h, work, state, 'control-head', ['git', 'rev-parse', 'HEAD'], repo, 30)
    h.require(head.read_text().strip() == state['control_commit'], 'Control checkout identity differs')
    state['phase'] = 'RESTORING_QUALIFIED_RUNTIME'
    save_state(h, work, state)
    runtime_zip = h.acquire_artifact(cfg['repository'], cfg['runtime_artifact'], downloads / 'runtime.zip')
    release = work / 'runtime-release'
    release.mkdir()
    h.require(len(cfg['runtime_artifact']['files']) == 4 and {row['path'] for row in cfg['runtime_artifact']['files']} ==
        {'genesis-evaluation-runtime.tar.gz', 'runtime-metadata.json', 'runtime-identity.json', 'checksums.sha256'}, 'Exact release members required')
    for ref in cfg['runtime_artifact']['files']:
        h.zip_member(runtime_zip, ref, release / ref['path'])
    metadata = strict_json((release / 'runtime-metadata.json').read_bytes())
    h.require(metadata == cfg['runtime_metadata_expected'] and metadata['source_revision'] == R, 'Qualified runtime metadata differs')
    h.require(h.sha(release / 'runtime-identity.json') == RUNTIME_SHA, 'Runtime fingerprint differs')
    identity = strict_json((release / 'runtime-identity.json').read_bytes())
    runtime = work / 'runtime'
    h.extract_tar(release / 'genesis-evaluation-runtime.tar.gz', runtime, runtime_links=True)
    atlas = runtime / 'modules/atlas'
    bun = h.regular(runtime, 'bin/bun')
    h.require(h.sha(bun) == metadata['bun_sha256'], 'Bun differs')
    bun.chmod(0o755)
    for label, argv, expected_version in [('node-version', ['node', '--version'], metadata['node_version']), ('bun-version', [bun, '--version'], metadata['bun_version'])]:
        output, _ = command(h, work, state, label, argv, atlas, 30)
        h.require(output.read_text().strip() == expected_version, 'Runtime version differs')
    output, _ = command(h, work, state, 'runtime-identity-before', [bun, '-e', h.IDENTITY_CODE], atlas, 60)
    h.require(strict_json(output.read_bytes()) == identity, 'Restored runtime identity differs')
    state['runtime_ready'] = True
    shutil.copyfile(release / 'runtime-metadata.json', public / 'runtime-metadata-original.json')
    state['phase'] = 'RESTORING_ONLY_UNADMITTED_BASELINE'
    save_state(h, work, state)
    prep = cfg['preparation']
    h.require(prep['run_id'] == 49067655665 and prep['private_artifact']['artifact_id'] == 16657025966 and prep['restore_prefix'] == 'baseline', 'Wrong preparation origin')
    public_zip = h.acquire_artifact(cfg['repository'], prep['public_artifact'], downloads / 'preparation-public.zip')
    prior = work / 'preparation-public'
    prior.mkdir()
    for label, ref in prep['public_files'].items():
        h.zip_member(public_zip, ref, prior / (label + '.json'))
    old_state = strict_json((prior / 'state.json').read_bytes())
    result = strict_json((prior / 'result.json').read_bytes())
    export = strict_json((prior / 'export.json').read_bytes())
    h.require(old_state['preparation_complete'] is True and old_state['failures'] == [] and old_state['run_id'] == str(prep['run_id'])
        and old_state['control_commit'] == prep['control_commit'], 'Preparation did not complete')
    h.require(old_state['native_admission'] == old_state['native_consumption'] == 'NOT_RUN' and result['generation'] == 'NOT_ASSIGNED', 'Origin is not pre-admission')
    h.require(result['status'] == 'PREPARED_CAS_ONLY_NOT_ADMITTED' and result['source_C'] == C and result['runtime_R'] == R
        and result['v1_candidate_id'] == IDS['original_candidate'] and result['v2_candidate_id'] == IDS['candidate_id']
        and result['evaluation_plan'] == IDS['evaluation_plan'] and result['obligation_set'] == IDS['obligation_set'], 'Preparation identity differs')
    h.require(export['source_and_baseline_cas_only'] is True and export['target_exists'] is False and export['descriptor_policy_projection_budget_created'] is False, 'Origin export was not CAS-only')
    h.require(strict_json((prior / 'runtime_before.json').read_bytes()) == strict_json((prior / 'runtime_after.json').read_bytes()) == identity, 'Origin runtime identity differs')
    private_zip = h.acquire_artifact(cfg['repository'], prep['private_artifact'], downloads / 'preparation-private.zip')
    state_tar = downloads / 'prepared-unit-state.tar.gz'
    h.zip_member(private_zip, prep['state_member'], state_tar)
    h.require(export['bytes'] == prep['state_member']['bytes'] and export['sha256'] == prep['state_member']['sha256'], 'Origin archive binding differs')
    inventory_path = private / 'preparation-unit-state-inventory.json'
    h.zip_member(private_zip, prep['inventory_member'], inventory_path)
    inventory = strict_json(inventory_path.read_bytes())
    baseline_rows = [{**row, 'path': row['path'][len('baseline/'):]} for row in inventory if row['path'].startswith('baseline/')]
    h.require(baseline_rows and all(set(row) == {'path', 'bytes', 'sha256'} for row in baseline_rows), 'Original baseline inventory shape differs')
    h.require(all(not row['path'].startswith('.atlas/') or row['path'].startswith('.atlas/cas/') for row in baseline_rows), 'Origin baseline has serving state')
    baseline_bytes = sum(row['bytes'] for row in baseline_rows)
    h.require(0 < baseline_bytes <= prep['state_regular_bytes'], 'Baseline restoration bound differs')
    UNIT.mkdir()
    info = UNIT.stat()
    h.save(public / 'unit-custody.json', {'schema': 'genesis.d10-unit-custody/v1', 'root': str(UNIT), 'device': info.st_dev,
        'inode': info.st_ino, 'execution_id': EXECUTION, 'run_id': state['run_id'], 'baseline_root': str(BASELINE),
        'archive_sha256': prep['state_member']['sha256']})
    h.extract_tar(state_tar, BASELINE, prefix='baseline', maximum=baseline_bytes)
    h.require(h.tree_inventory(BASELINE) == baseline_rows, 'Restored baseline differs from exact original inventory')
    h.require(sorted(p.name for p in UNIT.iterdir()) == ['baseline'], 'Only baseline may be materialized')
    h.cas_only(BASELINE)
    head, _ = command(h, work, state, 'baseline-source-head', ['git', 'rev-parse', 'HEAD'], BASELINE, 30)
    h.require(head.read_text().strip() == C, 'Source Git identity differs')
    files = {name: h.checked(UNIT, ref) for name, ref in cfg['files'].items()}
    h.require(set(files) == {'prepared', 'original_prepared', 'plan', 'obligations'}, 'Prepared metadata set differs')
    for name, path in files.items():
        h.require(path.read_bytes() == (prior / (name + '.json')).read_bytes(), 'Prepared bytes differ from public origin')
    prepared = strict_json(files['prepared'].read_bytes())
    candidate = prepared['candidate']
    plan = strict_json(files['plan'].read_bytes())
    h.require(prepared['schema'] == 'genesis-native-prepared/v2' and prepared['candidate_id'] == IDS['candidate_id'] and candidate['repo_root'] == str(BASELINE)
        and candidate['source_revision'] == candidate['observed_head'] == C and candidate['scope'] == 'orchestra.s1' and candidate['phase'] == 'evaluation', 'Candidate identity differs')
    h.require(candidate['runtime_identity'] == identity and candidate['original_candidate'] == IDS['original_candidate']
        and candidate['evaluation'] == {'phase': 'evaluation', 'evaluationPlan': IDS['evaluation_plan'], 'obligationSet': IDS['obligation_set']}, 'Candidate runtime/plan differs')
    h.require(CASE in plan['consumer_ids'] and plan['consumer_modes'][CASE] == 'deep' and plan['read_limits']['deep'] == LIMITS, 'Original D10 mode/limits differ')
    installed = {}
    for name, source in documents.items():
        for observation in candidate['observations']:
            key = observation['key']
            h.require(key != 'file:' + name and not (key.startswith('members:') and (name == key[8:] or name.startswith(key[8:] + '/'))), 'Review evidence would change a prepared input')
        target = BASELINE / h.relative(name)
        h.require(not target.exists(), 'New review destination already exists')
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('xb') as stream:
            stream.write(source.read_bytes())
        installed[name] = target
    ratification = validate_ratification(h, repo, cfg, prepared, installed)
    (public / 'principal-ratification-original.json').write_bytes(ratification)
    for key, name in [('generation_allocation_source', 'generation-allocation-original.json'), ('generation_allocation_provenance', 'generation-allocation-provenance-original.json'), ('consumer_transport', 'consumer-file-transport.md')]:
        shutil.copyfile(h.checked(repo, cfg[key]), public / name)
    h.save(private / 'materialization-before.json', h.tree_inventory(BASELINE, include_cas=False))
    h.cas_only(BASELINE)
    cli = atlas / 'scripts/genesis-evaluation.ts'
    state['phase'] = 'INITIALIZING_ONCE'
    state['native_initialization'] = 'ATTEMPT_STARTED'
    save_state(h, work, state)
    initialized, _ = command(h, work, state, 'native-init-store', [bun, cli, 'init-store', BASELINE, files['prepared'], GENERATION], atlas, 120)
    h.require(strict_json(initialized.read_bytes()) == {'kind': 'evaluation-store-initialized', 'policy': 'NOT_CREATED', 'admission': 'NOT_RUN'}, 'Native initializer output differs')
    descriptor_path = h.regular(BASELINE, '.atlas/evaluation-store.json')
    descriptor_raw = descriptor_path.read_bytes()
    host = BASELINE.stat()
    h.require(strict_json(descriptor_raw) == {'schema': 'ownership-evaluation-store/v1', 'root': str(BASELINE), 'device': host.st_dev, 'inode': host.st_ino,
        'evaluationPlan': IDS['evaluation_plan'], 'obligationSet': IDS['obligation_set'], 'evaluationCandidate': IDS['candidate_id'],
        'generation': GENERATION, 'scope': 'orchestra.s1', 'original_root': str(SOURCE), 'initialized_cas_only': True}, 'Native descriptor differs from fresh host')
    (public / 'native-descriptor-original.json').write_bytes(descriptor_raw)
    state.update(native_initialization='INITIALIZED_BY_NATIVE_CLI', descriptor_sha256=h.digest(descriptor_raw))
    for source, name in ((ordinary, 'policy.json'), (admit_policy, 'evaluation-policy.json')):
        with (BASELINE / '.atlas' / name).open('xb') as stream:
            stream.write(source.read_bytes())
    h.require(validate_ratification(h, repo, cfg, prepared, installed) == ratification, 'Ratified bytes changed before admission')
    state['phase'] = 'ADMITTING_ONCE'
    state['native_admission'] = 'ATTEMPT_STARTED'
    save_state(h, work, state)
    admitted_path, admitted_receipt = command(h, work, state, 'native-admit', [bun, cli, 'admit', BASELINE, files['prepared'], PREFIX + 'binding.json'], atlas, 600, ratify=True)
    admitted = strict_json(admitted_path.read_bytes())
    h.require(admitted['kind'] == 'evaluation-admission-attempt' and admitted['phase'] == 'evaluation' and admitted['candidate_id'] == IDS['candidate_id']
        and admitted['generation'] == GENERATION and re.fullmatch('[0-9a-f]{64}', admitted['ownership']), 'Actual admission identity differs')
    gates = admitted['check']['gates']
    h.require(admitted['check']['wouldEmit'] is True and len(gates) == 4 and {g['gate'] for g in gates} == {'shape', 'truth', 'authz', 'ratify'}
        and all(g['pass'] is True for g in gates) and admitted['emission']['ok'] is True and admitted['emission']['data']['emitted'] is True, 'Native admission did not pass and emit')
    state.update(native_admission='EMITTED', actual_manifest=admitted['ownership'], actual_generation=admitted['generation'], admission_pid=admitted_receipt['pid'])
    h.save(public / 'admission-native-metadata.json', {key: admitted[key] for key in ('kind', 'phase', 'candidate_id', 'generation', 'ownership', 'check')})
    after_admit = snapshot(h, work, 'after-admission')
    h.require(not after_admit['budgets'] and not after_admit['pending_budget_entries'] and after_admit['files']['evaluation-store.json']['sha256'] == state['descriptor_sha256'], 'Unexpected pre-consumption ledger/authority')
    policy_path = h.regular(BASELINE, '.atlas/evaluation-policy.json')
    h.require(policy_path.read_bytes() == admit_policy.read_bytes(), 'Admission policy changed unexpectedly')
    with policy_path.open('wb') as stream:  # One explicit transition; no reader process is active.
        stream.write(read_policy.read_bytes())
        stream.flush()
        os.fsync(stream.fileno())
    state['reader_policy_sha256'] = h.sha(read_policy)
    first = snapshot(h, work, 'before-consumption')
    same_authority(h, state, first, first)
    h.require(not first['budgets'], 'Fresh D10 generation already has a ledger; never reset')
    state.update(last_snapshot=first, active=True, phase='WAITING_FIRST_QUERY', expected_evaluation={
        'phase': 'evaluation', 'evaluationPlan': IDS['evaluation_plan'], 'obligationSet': IDS['obligation_set'],
        'evaluationCandidate': IDS['candidate_id'], 'generation': GENERATION, 'manifest': admitted['ownership']})
    save_state(h, work, state)


def continue_state(h, work, cfg_path):
    state = strict_json(h.regular(work, 'results/public/state.json').read_bytes())
    h.require(state['execution_id'] == EXECUTION and state['run_id'] == os.environ['GITHUB_RUN_ID'] and state['run_attempt'] == '1'
        and state['control_commit'] == os.environ['GITHUB_SHA'] and state['job'] == os.environ['GITHUB_JOB'], 'Continuation belongs to another CI execution')
    h.require(state['hostname'] == platform.node() and state['boot_id'] == Path('/proc/sys/kernel/random/boot_id').read_text().strip(), 'Same physical CI host required')
    h.require(state['config_sha256'] == h.sha(cfg_path), 'Frozen config changed')
    h.require(state['active'] is True and not state['failures'] and state['native_admission'] == 'EMITTED', 'Closed/failed execution cannot resume')
    h.require(time.time() < state['deadline_epoch'], 'Finite transport deadline reached')
    custody = strict_json(h.regular(work, 'results/public/unit-custody.json').read_bytes())
    host = UNIT.lstat()
    h.require(not UNIT.is_symlink() and host.st_dev == custody['device'] and host.st_ino == custody['inode'] and sorted(p.name for p in UNIT.iterdir()) == ['baseline'], 'Owned native unit changed')
    return state


def api_json(h, path, maximum=65536):
    token = os.environ.get('GITHUB_TOKEN')
    h.require(bool(token), 'Read-only workflow token required for mailbox')
    request = urllib.request.Request('https://api.github.com/repos/gustavomhss/hugr-orchestra/' + path,
        headers={'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'})
    try:
        with urllib.request.build_opener(h.NoRedirect).open(request, timeout=30) as response:
            raw = response.read(maximum + 1)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise RuntimeError('Mailbox API failed with HTTP ' + str(error.code)) from None
    h.require(len(raw) <= maximum, 'Mailbox API response too large')
    return strict_json(raw)


def mailbox_request(h, work, state, seq, finish_only=False):
    path = MAILBOX['path_pattern'].format(run=state['run_id'], seq=seq)
    state['phase'] = 'WAITING_MAILBOX_' + str(seq)
    save_state(h, work, state)
    while time.time() < state['deadline_epoch']:
        ref = api_json(h, 'git/ref/heads/' + MAILBOX['branch'])
        if ref is not None:
            commit = ref['object']['sha']
            h.require(ref['ref'] == 'refs/heads/' + MAILBOX['branch'] and ref['object']['type'] == 'commit'
                and re.fullmatch('[0-9a-f]{40}', commit), 'Mailbox ref identity differs')
            item = api_json(h, 'contents/' + urllib.parse.quote(path, safe='/') + '?ref=' + commit)
            if item is not None:
                h.require(isinstance(item, dict) and item['type'] == 'file' and item['path'] == path and item['encoding'] == 'base64', 'Mailbox entry is not one JSON file')
                raw = base64.b64decode(item['content'].replace('\n', ''), validate=True)
                h.require(0 < len(raw) <= MAILBOX['maximum_request_bytes'] and item['size'] == len(raw), 'Mailbox request size differs')
                blob = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
                h.require(blob == item['sha'], 'Mailbox Git blob differs')
                destination = work / 'results/private/mailbox' / f'{seq:04d}.json'
                destination.parent.mkdir(parents=True, exist_ok=True)
                with destination.open('xb') as stream:
                    stream.write(raw)
                value = strict_json(raw)
                common = {'schema', 'seq', 'run', 'candidate', 'generation', 'previousResponseSha256', 'operation'}
                h.require(isinstance(value, dict) and value.get('operation') in ('index', 'read', 'finish'), 'Only declarative query or finish is permitted')
                h.require(set(value) == common | (set() if value['operation'] == 'finish' else {'query'}), 'Mailbox schema differs')
                h.require(value['schema'] == 'genesis.d10-mailbox/v1' and type(value['seq']) is int and value['seq'] == seq
                    and value['run'] == state['run_id'] and value['candidate'] == IDS['candidate_id'] and value['generation'] == GENERATION
                    and value['previousResponseSha256'] == state['last_response_sha256'], 'Mailbox execution/sequence/response binding differs')
                h.require(not finish_only or value['operation'] == 'finish', 'All five query slots consumed; only finish is permitted')
                provenance = {'branch': MAILBOX['branch'], 'commit': commit, 'path': path, 'git_blob_sha': blob,
                    'bytes': len(raw), 'sha256': h.digest(raw), 'received_utc': h.now()}
                h.save(work / 'results/public/mailbox' / f'{seq:04d}-receipt.json', provenance)
                return value, provenance, raw
        time.sleep(min(MAILBOX['poll_seconds'], max(0, state['deadline_epoch'] - time.time())))
    raise RuntimeError('Finite mailbox deadline reached; no continuation or replay authorized')


def validate_query(h, state, request):
    h.require(isinstance(request, dict) and set(request) == {'operation', 'query'}, 'Exactly operation/query required')
    operation = request['operation']
    query = request['query']
    h.require(operation in ('index', 'read') and isinstance(query, dict) and query.get('scope') == 'orchestra.s1', 'Invalid query port/scope')
    h.require(state['queries_attempted'] < 5 and state['attempts'][operation + '_calls'] < LIMITS[operation + '_calls'], 'Case attempt ceiling reached')
    if operation == 'index':
        h.require(set(query) == {'scope', 'need'} and query['need'] in NEEDS, 'Native index schema differs')
        return
    h.require(set(query) <= {'scope', 'key', 'need', 'maxBytes', 'section', 'historical'}
        and {'scope', 'maxBytes'} <= set(query) and (('key' in query) != ('need' in query)), 'Native read schema differs')
    used = state['last_snapshot']['budgets'][0]['value']['body_bytes_total'] if state['last_snapshot']['budgets'] else 0
    h.require(type(query['maxBytes']) is int and 0 < query['maxBytes'] <= LIMITS['body_bytes_total'] - used, 'Read maxBytes exceeds original remaining budget')
    for key in ('key', 'section'):
        if key in query:
            h.require(isinstance(query[key], str) and query[key].strip() and '\0' not in query[key], 'Invalid native query text')
    h.require('need' not in query or query['need'] in NEEDS, 'Unknown native need')
    h.require('historical' not in query or query['historical'] is True, 'Native historical flag must be true or absent')


def finish(h, work, state, envelope, provenance):
    state.update(active=False, finished_by_consumer=True, phase='CONSUMER_FINISHED', finish_sequence=envelope['seq'])
    h.save(work / 'results/public/consumer-finish.json', {'schema': 'genesis.d10-consumer-finish/v1',
        'envelope': envelope, 'mailbox': provenance, 'queries_attempted': state['queries_attempted'],
        'final_response_received_by_this_executor': False, 'case_acceptance': 'NOT_CLAIMED'})
    save_state(h, work, state)


def slot(h, repo, work, cfg, cfg_path, number, finish_only=False):
    state = continue_state(h, work, cfg_path)
    h.require(type(number) is int and number == state['queries_attempted'] + 1 and 1 <= number <= 6, 'Out-of-order query slot refused')
    h.require(not finish_only or number == 6, 'Final wait is only after five native queries')
    if number == 1:
        raw_request = h.checked(repo, cfg['initial_request']).read_bytes()
        request = strict_json(raw_request)
        provenance = {'origin': 'INITIAL_INDEPENDENT_CONSUMER_REQUEST', **cfg['initial_request']}
    else:
        envelope, provenance, raw_request = mailbox_request(h, work, state, number, finish_only)
        if envelope['operation'] == 'finish':
            finish(h, work, state, envelope, provenance)
            return
        request = {key: envelope[key] for key in ('operation', 'query')}
    validate_query(h, state, request)
    h.require(not finish_only, 'No sixth native query permitted')
    label = f'call-{number:03d}'
    before = snapshot(h, work, label + '-before')
    delta = same_authority(h, state, before, state['last_snapshot'])
    h.require(all(value == 0 for value in delta.values()) and before['budgets'] == state['last_snapshot']['budgets'], 'Ledger changed between consumer choices')
    query_dir = work / 'results/private/queries' / label
    query_dir.mkdir(parents=True, exist_ok=False)
    (query_dir / 'request-original.json').write_bytes(raw_request)
    query_path = query_dir / 'query.json'
    h.save(query_path, request['query'])
    h.save(query_dir / 'started.json', {'sequence': number, 'request': request, 'provenance': provenance, 'started_utc': h.now()})
    state['queries_attempted'] = number
    state['attempts'][request['operation'] + '_calls'] += 1
    state['phase'] = 'EXECUTING_' + label
    save_state(h, work, state)  # The attempt is committed before the subprocess.
    response_dir = work / 'results/responses' / label
    response_dir.mkdir(parents=True, exist_ok=False)
    native = None
    after = None
    result = None
    failure = None
    complete = False
    atlas = work / 'runtime/modules/atlas'
    try:
        output, native = command(h, work, state, 'native-' + label,
            [work / 'runtime/bin/bun', atlas / 'scripts/genesis-evaluation.ts', request['operation'], BASELINE, query_path], atlas, 180, allowed=(0, 2))
        result = strict_json(output.read_bytes())
        h.require(isinstance(result, dict) and ((native['exit_code'] == 2 and result.get('kind') == 'hold')
            or (native['exit_code'] == 0 and result.get('kind') == ('index' if request['operation'] == 'index' else 'ready'))), 'Native response/exit envelope differs')
        if result['kind'] != 'hold':
            h.require(result.get('evaluation') == state['expected_evaluation'] and result.get('manifest') == state['actual_manifest'], 'Returned authority differs')
        elif 'evaluation' in result:
            h.require(result['evaluation'] == state['expected_evaluation'], 'HOLD evaluation authority differs')
        if result['kind'] == 'hold' and 'evaluation_context' in result:
            h.require(result['evaluation_context'] == {'evaluation': {'phase': 'evaluation', 'evaluationPlan': IDS['evaluation_plan'],
                'obligationSet': IDS['obligation_set']}, 'evaluationCandidate': IDS['candidate_id'], 'generation': GENERATION,
                'phase': 'evaluation', 'manifest': None}, 'HOLD evaluation context differs')
        complete = True
    except BaseException as error:
        failure = error
    finally:
        rows = [row for row in state['commands'] if row['label'] == 'native-' + label]
        if rows:
            native = strict_json(h.regular(work / 'results/public', rows[0]['receipt']).read_bytes())
            if 'stdout' in native:
                raw_stdout = h.checked(work / 'results/private', {'path': native['stdout']['private_path'],
                    'bytes': native['stdout']['bytes'], 'sha256': native['stdout']['sha256']}).read_bytes()
                (response_dir / 'stdout.json').write_bytes(raw_stdout)
        try:
            after = snapshot(h, work, label + '-after')
            change = same_authority(h, state, after, before)
            other = 'read_calls' if request['operation'] == 'index' else 'index_calls'
            h.require(change[other] == 0 and change[request['operation'] + '_calls'] in (0, 1), 'Unexpected native call debit')
            if complete and result['kind'] != 'hold':
                returned = len(result['body'].encode('utf-8')) if request['operation'] == 'read' else 0
                h.require(change[request['operation'] + '_calls'] == 1 and change['body_bytes_total'] == returned, 'Native debit differs from returned body')
            elif change['body_bytes_total'] != 0:
                raise RuntimeError('Body debit with HOLD/incomplete response: uncertain state preserved, no retry')
            if request['operation'] == 'index':
                h.require(change['body_bytes_total'] == 0, 'Index debited body bytes')
        except BaseException as error:
            failure = failure or error
        receipt = {'schema': 'genesis.d10-consumer-operation/v1', 'case': CASE, 'consumer': '/root/d10_consumer', 'mode': 'deep',
            'run': state['run_id'], 'sequence': number, 'candidate': IDS['candidate_id'], 'generation': GENERATION,
            'manifest': state['actual_manifest'], 'request': request, 'request_origin': 'INDEPENDENT_CONSUMER',
            'request_transport': provenance, 'original_request': {'bytes': len(raw_request), 'sha256': h.digest(raw_request)},
            'native_query': {'bytes': query_path.stat().st_size, 'sha256': h.sha(query_path)}, 'native_command': native,
            'response_kind': result.get('kind') if isinstance(result, dict) else None,
            'observed_evaluation': result.get('evaluation') if isinstance(result, dict) else None,
            'observed_evaluation_context': result.get('evaluation_context') if isinstance(result, dict) else None,
            'before': before, 'after': after, 'attempts_used': state['attempts'], 'limits': LIMITS,
            'native_response_complete': complete and failure is None, 'stdout_json_parsed': result is not None, 'continuation_allowed': failure is None,
            'failure': type(failure).__name__ + ': ' + str(failure) if failure else None,
            'automatic_retry': False, 'budget_reset': False, 'domain_source_or_oracle_opened_by_bridge': False,
            'isolation': 'Instruction-bounded two-file delivery; no operating-system sandbox assertion', 'interpretation': 'NONE'}
        if (response_dir / 'stdout.json').exists():
            receipt['stdout'] = {'bytes': (response_dir / 'stdout.json').stat().st_size, 'sha256': h.sha(response_dir / 'stdout.json')}
        h.save(response_dir / 'receipt.json', receipt)
        if failure is None:
            state.update(last_snapshot=after, last_response_sha256=receipt['stdout']['sha256'], phase='AWAITING_RESPONSE_DELIVERY_' + str(number))
            save_state(h, work, state)
    if failure is not None:
        raise failure


def export_state(h, work):
    public = work / 'results/public'
    private = work / 'results/private'
    custody_path = public / 'unit-custody.json'
    if not custody_path.exists():
        return {'exported': False, 'native_operations': 0, 'reason': 'No unit restored by this invocation'}
    custody = strict_json(custody_path.read_bytes())
    host = UNIT.lstat()
    h.require(not UNIT.is_symlink() and host.st_dev == custody['device'] and host.st_ino == custody['inode']
        and custody['run_id'] == os.environ['GITHUB_RUN_ID'], 'Export requires this invocation\'s owned unit')
    h.require(sorted(p.name for p in UNIT.iterdir()) in ([], ['baseline']) and not BASELINE.is_symlink(), 'Export must not follow or include another root')
    inventory = h.custody_inventory(BASELINE) if BASELINE.exists() else []
    inventory_sha = h.digest(h.raw_json(inventory))
    existing = public / 'export-state.json'
    if existing.exists():
        result = strict_json(existing.read_bytes())
        h.checked(private, result['archive'])
        h.require(result['inventory_sha256'] == inventory_sha, 'State changed after export; never replace previous archive')
        return result
    h.require(not any(row['kind'] == 'other' for row in inventory), 'Special native entry needs custody inspection')
    h.save(private / 'd10-state-inventory.json', inventory)
    archive = private / 'd10-baseline-state.tar.gz'
    temporary = private / ('d10-baseline-state.tar.gz.partial-' + str(os.getpid()))
    h.require(not archive.exists() and not temporary.exists(), 'Fresh custody archive required')
    with tarfile.open(temporary, 'w:gz', dereference=False) as tar:
        if BASELINE.exists():
            tar.add(BASELINE, arcname='baseline', recursive=True)
    os.replace(temporary, archive)
    result = {'schema': 'genesis.d10-state-export/v1', 'exported': True, 'recorded_utc': h.now(), 'native_operations': 0,
        'archive': {'path': archive.name, 'bytes': archive.stat().st_size, 'sha256': h.sha(archive)},
        'inventory_sha256': inventory_sha, 'source_restored': False, 'target_restored': False, 'budget_reset': False,
        'classification': 'Private custody only: complete baseline, opaque CAS and actual host-bound descriptor/ledgers. Not a rehost or replay authorization.'}
    h.save(existing, result)
    return result


def finalize(h, work):
    path = work / 'results/public/state.json'
    if not path.exists():
        return 0
    state = strict_json(path.read_bytes())
    if (work / 'results/public/export-state.json').exists():
        export_state(h, work)
        return 1 if state['failures'] else 0
    # Preserve first; later verification failure cannot discard the native state.
    try:
        export_state(h, work)
    except BaseException as error:
        state['failures'].append({'phase': 'PRIVATE_CUSTODY_EXPORT', 'error': type(error).__name__ + ': ' + str(error)})
    if state['runtime_ready']:
        try:
            atlas = work / 'runtime/modules/atlas'
            output, _ = command(h, work, state, 'runtime-identity-after', [work / 'runtime/bin/bun', '-e', h.IDENTITY_CODE], atlas, 60, final=True)
            identity = strict_json((work / 'runtime-release/runtime-identity.json').read_bytes())
            after = strict_json(output.read_bytes())
            h.save(work / 'results/public/runtime-identity-comparison.json', {'equal': after == identity,
                'before_sha256': h.digest(h.raw_json(identity)), 'after_sha256': h.digest(h.raw_json(after))})
            h.require(after == identity, 'Qualified runtime identity changed')
        except BaseException as error:
            state['failures'].append({'phase': 'FINAL_RUNTIME_IDENTITY', 'error': type(error).__name__ + ': ' + str(error)})
    before_path = work / 'results/private/materialization-before.json'
    if before_path.exists():
        try:
            h.require(h.tree_inventory(BASELINE, include_cas=False) == strict_json(before_path.read_bytes()), 'Materialization changed outside native state')
            if 'descriptor_sha256' in state:
                h.require(h.sha(h.regular(BASELINE, '.atlas/evaluation-store.json')) == state['descriptor_sha256'], 'Descriptor changed; no repair or rehost')
            if 'last_snapshot' in state:
                final_snapshot = snapshot(h, work, 'final')
                change = same_authority(h, state, final_snapshot, state['last_snapshot'])
                h.require(all(value == 0 for value in change.values()), 'Ledger changed after last captured response')
        except BaseException as error:
            state['failures'].append({'phase': 'FINAL_NATIVE_PRESERVATION', 'error': type(error).__name__ + ': ' + str(error)})
    if not state['finished_by_consumer'] and not state['failures']:
        state['failures'].append({'phase': 'FINAL_TRANSPORT', 'error': 'No explicit consumer finish before job ended'})
    state.update(active=False, finished_utc=h.now(), collection_complete=not state['failures'] and state['finished_by_consumer'],
        phase='CLOSED_TRACE_PRESERVED', case_acceptance='NOT_CLAIMED')
    save_state(h, work, state)
    return 1 if state['failures'] else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['bootstrap', 'slot', 'close', 'export'])
    parser.add_argument('--config')
    parser.add_argument('--config-sha-file')
    parser.add_argument('--slot', type=int)
    args = parser.parse_args()
    if os.environ.get('GITHUB_ACTIONS') != 'true' or platform.system() != 'Linux':
        raise RuntimeError('Linux GitHub Actions only; no local execution')
    if os.environ.get('GITHUB_RUN_ATTEMPT') != '1' or os.environ.get('GITHUB_REF') != 'refs/heads/genesis-d10-1324':
        raise RuntimeError('Only first attempt on the authorized D10 branch; no rerun/replay')
    repo = Path(os.environ['GITHUB_WORKSPACE']).resolve()
    work = Path(os.environ['GENESIS_WORK']).resolve()
    h = load_helpers(repo)
    h.require(not work.is_relative_to(UNIT) and not work.is_relative_to(repo) and not work.is_symlink(), 'Separate non-alias control work required')
    if args.mode == 'export':
        return finalize(h, work)
    code = 0
    try:
        cfg, cfg_path = config(h, repo, args)
        if args.mode == 'bootstrap':
            bootstrap(h, repo, work, cfg, cfg_path)
        else:
            h.require(args.slot is not None, 'Exact slot number required')
            slot(h, repo, work, cfg, cfg_path, args.slot, finish_only=args.mode == 'close')
    except BaseException as error:
        code = 1
        public = work / 'results/public'
        private = work / 'results/private'
        public.mkdir(parents=True, exist_ok=True)
        private.mkdir(parents=True, exist_ok=True)
        h.save(private / ('failure-' + args.mode + '-' + str(args.slot) + '.json'), {'error': type(error).__name__ + ': ' + str(error), 'traceback': traceback.format_exc()})
        path = public / 'state.json'
        if path.exists():
            state = strict_json(path.read_bytes())
            state['failures'].append({'phase': state['phase'], 'error': type(error).__name__ + ': ' + str(error)})
            state.update(active=False, phase='FAILED_OR_UNCERTAIN_NO_RETRY')
            save_state(h, work, state)
        print(json.dumps({'status': 'FAILED_OR_UNCERTAIN_NO_RETRY', 'error': type(error).__name__ + ': ' + str(error)}), flush=True)
    finally:
        output = os.environ.get('GITHUB_OUTPUT')
        if output:
            state_path = work / 'results/public/state.json'
            active = False
            if state_path.exists():
                active = strict_json(state_path.read_bytes()).get('active') is True
            with Path(output).open('a') as stream:
                stream.write('active=' + ('true' if active and code == 0 else 'false') + '\n')
    return code


if __name__ == '__main__':
    raise SystemExit(main())
