#!/usr/bin/env python3
"""Prospective CI-only Native16 admission and D11/D12/D13 adaptive transport.

One fresh CAS-only baseline, one native generation/admission and three isolated
consumer ledgers on one physical host. Every query is chosen externally, including
the first. Missing actual preparation, review, allocation or ratification fails
before any native operation. No historical execute/export routine is invoked.
"""
from __future__ import annotations
import argparse
import base64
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
EXECUTION = 'genesis-native16-consumers-1324cbe454b9-first-use-01'
CASES = ['S1-04-D11', 'S1-04-D12', 'S1-04-D13']
UNIT = Path('/tmp/genesis-native16-1324cbe454b9')
BASELINE = UNIT / 'baseline'
SOURCE = UNIT / 'source'
PREFIX = 'evaluation-admission-native16-01/'
REMOTE = 'docs/atlas-genesis-requalification/parallel-maintenance-s1/resume-1324/native16-consumers/'
HELPER_PATH = 'docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/ci-admit-controls.py'
HELPER_SHA = 'ba2235d9e7b978db709fa7a97e2ebeb1e63cea301d4d8df64870e5050c21d8d5'
RUNTIME_SHA = 'b2366ad143c38d6dddd87f4d8ef16ecc71f7674a006116c65bced9923ff914b9'
LIMITS = {'index_calls': 2, 'read_calls': 3, 'body_bytes_total': 30000}
MAILBOX = {'branch': 'genesis-upper-mailbox1324',
    'path_pattern': 'requests/{run}/{case}/{seq:04d}.json', 'poll_seconds': 10,
    'deadline_seconds': 3300, 'maximum_queries_per_case': 5,
    'maximum_envelopes_per_case': 6, 'maximum_total_native_queries': 15,
    'maximum_total_envelopes': 18, 'maximum_request_bytes': 16384}
POLICY_TRANSITION = {'mechanism': 'atomic-replacement-of-fixed-native-policy-slot',
    'native_path': '.atlas/evaluation-policy.json', 'immutable_source_files': True,
    'order': CASES, 'prior_case_finish_required': True, 'native_process_groups_absent_required': True,
    'descriptor_ordinary_manifest_generation_unchanged': True, 'all_prior_ledgers_unchanged': True,
    'new_generation_between_cases': False, 'budget_reset': False, 'runtime_patch': False}
NEEDS = {'entry', 'ownership', 'maintenance', 'operational', 'flow', 'evidence', 'component'}
ADMISSION_CRITERIA = {'ADMIT-EXACT-TRANSFORM', 'ADMIT-SOURCE-BINDINGS', 'ADMIT-SEMANTIC-SCOPE', 'ADMIT-ISOLATED-PLAN'}

def load_helpers(repo):
    path = repo / HELPER_PATH
    if not path.is_file() or any(p.is_symlink() for p in (path, *path.parents)):
        raise RuntimeError('Pinned regular generic helper required')
    if hashlib.sha256(path.read_bytes()).hexdigest() != HELPER_SHA:
        raise RuntimeError('Generic helper SHA differs; import refused')
    spec = importlib.util.spec_from_file_location('genesis_native16_verified_helpers', path)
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
    receipt = {'schema': 'genesis.native16-command-attempt/v1', 'label': label, 'argv': [str(x) for x in argv],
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
                    receipt.setdefault('cleanup_observations', []).append({'phase': 'timeout', 'signal': 'SIGKILL', 'result': 'PROCESS_GROUP_ALREADY_ABSENT'})
                process.wait()
                receipt.update(status='TIMEOUT_PROCESS_GROUP_KILLED', exit_code=process.returncode)
        except BaseException as error:
            if process is not None and process.poll() is None:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    receipt.setdefault('cleanup_observations', []).append({'phase': 'execution-error', 'signal': 'SIGKILL', 'result': 'PROCESS_GROUP_ALREADY_ABSENT'})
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
    inventory = canonical_rows(h, h.custody_inventory(BASELINE)) if BASELINE.exists() else []
    inventory_sha = h.digest(h.raw_json(inventory))
    existing = public / 'export-state.json'
    if existing.exists():
        result = strict_json(existing.read_bytes())
        h.checked(private, result['archive'])
        h.require(result['inventory_sha256'] == inventory_sha, 'State changed after export; never replace previous archive')
        return result
    h.require(not any(row['kind'] == 'other' for row in inventory), 'Special native entry needs custody inspection')
    h.save(private / 'native16-state-inventory.json', inventory)
    archive = private / 'native16-baseline-state.tar.gz'
    temporary = private / ('native16-baseline-state.tar.gz.partial-' + str(os.getpid()))
    h.require(not archive.exists() and not temporary.exists(), 'Fresh custody archive required')
    with tarfile.open(temporary, 'w:gz', dereference=False) as tar:
        if BASELINE.exists():
            tar.add(BASELINE, arcname='baseline', recursive=True)
    os.replace(temporary, archive)
    result = {'schema': 'genesis.native16-state-export/v1', 'exported': True, 'recorded_utc': h.now(), 'native_operations': 0,
        'archive': {'path': archive.name, 'bytes': archive.stat().st_size, 'sha256': h.sha(archive)},
        'inventory_sha256': inventory_sha, 'source_restored': False, 'target_restored': False, 'budget_reset': False,
        'classification': 'Private custody only: complete baseline, opaque CAS and actual host-bound descriptor/ledgers. Not a rehost or replay authorization.'}
    h.save(existing, result)
    return result


def canonical_rows(h, rows):
    """Order only; retain every path, type, byte count and digest exactly."""
    h.require(isinstance(rows, list) and all(isinstance(row, dict) and isinstance(row.get('path'), str) for row in rows), 'Inventory rows must have paths')
    paths = [row['path'] for row in rows]
    h.require(len(paths) == len(set(paths)), 'Duplicate inventory path refused')
    for path in paths:
        h.relative(path)
    return sorted(rows, key=lambda row: row['path'])


def config(h, repo, args):
    h.require(args.config and args.config_sha_file, 'Exact final configuration and digest required')
    path = h.checked(repo, {'path': args.config, 'sha256': h.regular(repo, args.config_sha_file).read_text().strip()})
    cfg = strict_json(path.read_bytes())
    h.require(not h.unresolved(cfg), 'Unresolved template; actual preparation, allocation, review and ratification required')
    h.require(cfg['schema'] == 'genesis.native16-adaptive-ci/v1' and cfg['operation'] == 'fresh-native16-admission-and-first-d11-d12-d13-use', 'Wrong execution scope')
    h.require(cfg['execution_id'] == EXECUTION and cfg['repository'] == 'gustavomhss/hugr-orchestra' and cfg['actor'] == '/root', 'Wrong coordinator context')
    h.require(cfg['required_ci_run_attempt'] == '1' and cfg['execution_branch'] == 'genesis-upper-1324', 'Only the first authorized CI attempt is permitted')
    h.require(cfg['source_C'] == C and cfg['runtime_R'] == R, 'Frozen source/runtime identity differs')
    h.require(set(cfg['identities']) == {'original_candidate', 'candidate_id', 'evaluation_plan', 'obligation_set'}
        and all(isinstance(v, str) and re.fullmatch('[0-9a-f]{64}', v) for v in cfg['identities'].values())
        and isinstance(cfg['generation'], str) and re.fullmatch('[0-9a-f]{64}', cfg['generation']), 'Actual native identities and explicit generation required')
    h.require(cfg['baseline_root'] == str(BASELINE) and cfg['original_root'] == str(SOURCE), 'Native preparation paths differ')
    h.require([row['id'] for row in cfg['consumers']] == CASES
        and all(set(row) == {'id', 'mode', 'handle'} and row['mode'] == 'routine' and isinstance(row['handle'], str)
            and row['handle'].startswith('/root/') for row in cfg['consumers'])
        and len({row['handle'] for row in cfg['consumers']}) == 3, 'Three distinct actual consumer handles required')
    h.require(cfg['limits'] == LIMITS and cfg['mailbox'] == MAILBOX and cfg['policy_transition'] == POLICY_TRANSITION, 'Frozen limits or transport differ')
    h.require(isinstance(cfg['mailbox_initial_commit'], str) and re.fullmatch('[0-9a-f]{40}', cfg['mailbox_initial_commit']), 'ROOT-confirmed mailbox lease commit required')
    h.require(len(cfg['entry_keys']) == len(set(cfg['entry_keys'])) == 16, 'Exact Native16 entry coverage required')
    h.require(cfg['helper'] == {'path': HELPER_PATH, 'bytes': 48529, 'sha256': HELPER_SHA}, 'Prospective generic helper identity differs')
    h.require(cfg['executor_path'] == REMOTE + 'ci-native16-consumers.py' and h.sha(Path(__file__)) == cfg['executor_sha256'], 'Frozen executor differs')
    h.require(h.checked(repo, {'path': cfg['executor_path'], 'sha256': cfg['executor_sha256']}).resolve() == Path(__file__).resolve(), 'Unexpected executor path')
    for name in ('generation_allocation_source', 'generation_allocation_provenance', 'consumer_transport', 'public_cases', 'protocol', 'workflow'):
        h.checked(repo, cfg[name])
    h.require(set(cfg['read_policies']) == set(CASES), 'Three separately fixed read policies required')
    for ref in cfg['read_policies'].values():
        h.checked(repo, ref)
    allocation = strict_json(h.checked(repo, cfg['generation_allocation_source']).read_bytes())
    expected_allocation = {'schema': 'genesis.native16-consumer-generation-allocation/v1', 'allocated_by': '/root',
        'execution_id': EXECUTION, 'candidate_id': cfg['identities']['candidate_id'], 'case_ids': CASES,
        'generation': cfg['generation'], 'first_admission_of_this_candidate_generation': True,
        'first_execution_of_these_cases': True, 'reuse_prior_native_state': False,
        'read_budget_reset_authorized': False, 'automatic_retry_authorized': False,
        'target_admission_authorized': False, 'D10_replay_authorized': False, 'maintenance_replay_authorized': False}
    h.require(allocation == expected_allocation == cfg['generation_allocation'], 'Explicit allocation differs or expands scope')
    h.require(all(type(allocation[key]) is bool for key, value in expected_allocation.items() if type(value) is bool), 'Allocation flags must be booleans')
    projection = strict_json(h.checked(repo, cfg['public_cases']).read_bytes())
    h.require(projection['schema'] == 'genesis.native16-consumer-public-cases/v1' and projection['reserved_fields_exported'] is False
        and [row['public_case']['id'] for row in projection['cases']] == CASES, 'Public case projection differs')
    h.require(all(set(row['public_case']) == {'id', 'kind', 'target', 'question', 'limits'}
        and row['public_case']['limits'] == {'index_calls': 2, 'read_calls': 3, 'body_bytes': 30000} for row in projection['cases']), 'Original case limits differ')
    protocol = strict_json(h.checked(repo, cfg['protocol']).read_bytes())
    h.require(protocol['schema'] == 'genesis.native16-consumer-protocol/v1' and protocol['case_order'] == CASES
        and protocol['mode'] == 'routine' and protocol['limits_per_case'] == LIMITS
        and protocol['mailbox'] == MAILBOX and protocol['policy_transition'] == POLICY_TRANSITION
        and protocol['initial_query_predetermined'] is False, 'Prospective protocol differs')
    return cfg, path


def validate_binding(h, cfg, prepared, binding, installed):
    # Same native schema as the executed helper; its ten-entry specialization is not called.
    h.require(set(binding) == {'schema', 'purpose', 'candidate_id', 'reviewers', 'decisions'}, 'Native binding schema differs')
    h.require(binding['schema'] == 'genesis-evaluation-binding/v1' and binding['purpose'] == 'isolated-evaluation-admission'
        and binding['candidate_id'] == cfg['identities']['candidate_id'], 'Binding purpose/candidate differs')
    reviews = cfg['admission_inputs']['reviews']
    reviewers = [item['reviewer'] for item in reviews]
    h.require(len(reviewers) == len(set(reviewers)) == len(binding['reviewers']) == len(binding['decisions']) == 2
        and set(reviewers) == set(binding['reviewers']) and '/root' not in reviewers, 'Two distinct supplied reviewers required')
    entries = {entry['key']: entry for entry in prepared['candidate']['entries']}
    h.require(len(prepared['candidate']['entries']) == len(entries) == 16 and set(entries) == set(cfg['entry_keys']), 'Exactly sixteen prepared entries required')
    seen, responses, evidence = set(), set(), []
    for decision in binding['decisions']:
        h.require(set(decision) == {'reviewer', 'decision_id', 'purpose', 'candidate_id', 'verdict', 'entries', 'request_ref', 'response_ref'}, 'Native decision schema differs')
        reviewer = decision['reviewer']
        h.require(reviewer in reviewers and reviewer not in seen, 'Unknown or repeated reviewer')
        seen.add(reviewer)
        h.require(decision['purpose'] == binding['purpose'] and decision['candidate_id'] == binding['candidate_id'] and decision['verdict'] == 'PASS', 'Supplied decision is not exact admission PASS')
        supplied = next(item for item in reviews if item['reviewer'] == reviewer)
        for name in ('request', 'response'):
            item, ref = supplied[name], decision[name + '_ref']
            h.require(ref == {'payload_path': item['destination_path'], 'sha256': item['source']['sha256']}, 'Effective review reference differs')
            h.require(h.sha(installed[item['destination_path']]) == ref['sha256'], 'Installed review bytes changed')
        response = decision['response_ref']['sha256']
        h.require(decision['decision_id'] == 'sha256:' + response and response not in responses, 'Distinct literal response identities required')
        responses.add(response)
        rows = decision['entries']
        h.require(len(rows) == 16 and {row['key'] for row in rows} == set(entries), 'Decision entry coverage differs')
        for row in rows:
            h.require(set(row) == {'key', 'contract', 'result', 'inputs', 'criteria'}, 'Decision entry schema differs')
            entry = entries[row['key']]
            h.require(row['contract'] == entry['contract'] and row['result'] == entry['artifact']['result'] and row['inputs'] == entry['inputs_id'], 'Decision does not bind actual prepared entry')
            votes = row['criteria']
            h.require(len(votes) == 4 and {vote['id'] for vote in votes} == ADMISSION_CRITERIA
                and all(set(vote) == {'id', 'verdict'} and vote['verdict'] == 'PASS' for vote in votes), 'All sixty-four exact cells per reviewer must already be PASS')
        evidence.append({key: decision[key] for key in ('reviewer', 'decision_id', 'request_ref', 'response_ref')})
    return evidence


def ratified_files(cfg):
    return {'prepared': cfg['files']['prepared'], 'binding': cfg['admission_inputs']['binding']['source'],
        'ordinary_policy': cfg['admission_inputs']['ordinary_policy'], 'evaluation_policy': cfg['admission_inputs']['evaluation_policy'],
        'read_policies': cfg['read_policies'], 'consumer_transport': cfg['consumer_transport'], 'public_cases': cfg['public_cases'],
        'protocol': cfg['protocol'], 'generation_allocation': cfg['generation_allocation_source'],
        'generation_allocation_provenance': cfg['generation_allocation_provenance'], 'helper': cfg['helper'],
        'executor': {'path': cfg['executor_path'], 'sha256': cfg['executor_sha256']}, 'workflow': cfg['workflow']}


def validate_ratification(h, repo, cfg, prepared, installed):
    raw = h.checked(repo, cfg['principal_ratification']).read_bytes()
    receipt = strict_json(raw)
    expected = {'schema': 'genesis.native16-consumer-principal-ratification/v1',
        'decision': 'RATIFY_THIS_EXACT_ISOLATED_NATIVE16_ADMISSION_AND_THREE_CONSUMERS',
        'ratifier': '/root', 'operation': 'admit', 'execution_id': EXECUTION, 'source_C': C, 'runtime_R': R,
        **cfg['identities'], 'generation': cfg['generation'], 'scope': 'orchestra.s1', 'case_ids': CASES}
    h.require(all(receipt.get(k) == v for k, v in expected.items()), 'Exact Native16 ratification is missing')
    governance = {'kind': 'advisory', 'tier': 'T2', 'origin': 'composed', 'predicate': False,
        'contested': False, 'full_ratification_required': True, 'fast_path_requested': False}
    h.require(receipt.get('governance_class') == governance
        and all(type(receipt['governance_class'][key]) is bool for key, value in governance.items() if type(value) is bool), 'Full composed T2 ratification required')
    h.require(receipt.get('exact_files') == ratified_files(cfg) and receipt.get('generation_allocation') == cfg['generation_allocation'], 'Ratified bytes/allocation differ')
    h.require(receipt.get('restore') == {key: cfg['preparation'][key] for key in ('private_artifact', 'state_member', 'inventory_member', 'restore_prefix')}, 'Ratified CAS-only custody differs')
    h.require(receipt.get('consumers') == cfg['consumers'] and receipt.get('limits_per_case') == LIMITS
        and receipt.get('mailbox') == MAILBOX and receipt.get('mailbox_initial_commit') == cfg['mailbox_initial_commit']
        and receipt.get('policy_transition') == POLICY_TRANSITION, 'Ratification does not cover the exact three-consumer protocol')
    h.require(receipt.get('binding_destination_path') == PREFIX + 'binding.json' and receipt.get('selected_review_cell_count') == 128, 'Effective full Native16 binding required')
    h.require(receipt.get('bounded_adaptive_consumers_authorized') is True and all(receipt.get(key) is False for key in
        ('read_budget_reset_authorized', 'automatic_retry_authorized', 'descriptor_rehost_authorized', 'target_admission_authorized',
         'D10_replay_authorized', 'maintenance_replay_authorized', 'production_activation')), 'Ratification widens this operation')
    binding = strict_json(h.checked(repo, cfg['admission_inputs']['binding']['source']).read_bytes())
    h.require(installed[PREFIX + 'binding.json'].read_bytes() == h.checked(repo, cfg['admission_inputs']['binding']['source']).read_bytes(), 'Installed binding changed')
    h.require(receipt.get('review_evidence') == validate_binding(h, cfg, prepared, binding, installed), 'Ratification does not cover effective request/response bytes')
    return raw


def snapshot(h, work, state, label):
    info = BASELINE.lstat()
    h.require(BASELINE.is_dir() and not BASELINE.is_symlink(), 'Baseline root replaced')
    files = {}
    for name in ('evaluation-store.json', 'evaluation-policy.json', 'policy.json'):
        path = h.regular(BASELINE, '.atlas/' + name)
        h.require(path.stat().st_nlink == 1, 'Native authority alias refused')
        raw = path.read_bytes()
        dest = work / 'results/private/snapshots' / label / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as stream:
            stream.write(raw)
        files[name] = {'bytes': len(raw), 'sha256': h.digest(raw)}
    rows, consumers = [], set()
    native = BASELINE / '.atlas'
    for path in sorted(native.glob('evaluation-budget-*.json')):
        h.require(re.fullmatch(r'evaluation-budget-[0-9a-f]{64}\.json', path.name), 'Unexpected budget name')
        raw = h.regular(BASELINE, '.atlas/' + path.name).read_bytes()
        value = strict_json(raw)
        h.require(set(value) == {'schema', 'candidate', 'generation', 'consumer', 'mode', *LIMITS}, 'Unexpected budget schema; preserve privately')
        h.require(value['schema'] == 'evaluation-read-budget/v1' and value['candidate'] == state['identities']['candidate_id']
            and value['generation'] == state['generation'] and value['consumer'] in CASES and value['mode'] == 'routine', 'Another consumer, mode or generation appeared')
        h.require(value['consumer'] not in consumers and all(type(value[key]) is int and 0 <= value[key] <= LIMITS[key] for key in LIMITS), 'Ambiguous or out-of-bounds ledger')
        consumers.add(value['consumer'])
        rows.append({'file': path.name, 'bytes': len(raw), 'sha256': h.digest(raw), 'value': value})
    pending = sorted(p.name for p in native.glob('evaluation-budget-*') if not p.name.endswith('.json'))
    if (native / 'evaluation-policy.json.next').exists():
        pending.append('evaluation-policy.json.next')
    value = {'schema': 'genesis.native16-host-budget-snapshot/v1', 'label': label, 'recorded_utc': h.now(),
        'root': str(BASELINE), 'device': info.st_dev, 'inode': info.st_ino, 'files': files,
        'budgets': rows, 'pending_native_entries': sorted(pending)}
    h.save(work / 'results/public/snapshots' / (label + '.json'), value)
    return value


def ledger_map(value):
    return {row['value']['consumer']: row for row in value['budgets']}


def same_authority(h, state, value, previous, active_case=None, policy_transition=False):
    h.require((value['root'], value['device'], value['inode']) == (previous['root'], previous['device'], previous['inode']), 'Physical root changed')
    for name in ('evaluation-store.json', 'policy.json'):
        h.require(value['files'][name] == previous['files'][name], 'Fixed native authority changed')
    h.require(value['files']['evaluation-store.json']['sha256'] == state['descriptor_sha256']
        and value['files']['policy.json']['sha256'] == h.ORDINARY_SHA, 'Descriptor or ordinary policy changed')
    if not policy_transition:
        h.require(value['files']['evaluation-policy.json'] == previous['files']['evaluation-policy.json']
            and value['files']['evaluation-policy.json']['sha256'] == state['reader_policy_sha256'], 'Selected native policy changed')
    h.require(not value['pending_native_entries'] and not previous['pending_native_entries'], 'Pending native state; no retry or repair')
    before, after = ledger_map(previous), ledger_map(value)
    h.require(set(before) <= set(after), 'A ledger disappeared')
    h.require(set(after) <= {key for key, case in state['cases'].items() if case['opened']}, 'An unopened case acquired a ledger')
    delta = {key: 0 for key in LIMITS}
    for case_id in set(before) | set(after):
        if case_id != active_case:
            h.require(before.get(case_id) == after.get(case_id), 'A previous or inactive consumer ledger changed')
            continue
        if case_id in before:
            h.require(after[case_id]['file'] == before[case_id]['file'], 'Consumer ledger was replaced')
        old = before[case_id]['value'] if case_id in before else {key: 0 for key in LIMITS}
        new = after[case_id]['value'] if case_id in after else {key: 0 for key in LIMITS}
        h.require(all(new[key] >= old[key] for key in LIMITS), 'Consumer ledger decreased; no reset permitted')
        delta = {key: new[key] - old[key] for key in LIMITS}
    return delta


def no_native_processes(h, work, state):
    observations = []
    for row in state['commands']:
        if not row['label'].startswith('native-'):
            continue
        receipt = strict_json(h.regular(work / 'results/public', row['receipt']).read_bytes())
        h.require(receipt['status'] == 'COMPLETED' and receipt.get('pid') is not None, 'Native process completion is uncertain')
        try:
            os.killpg(receipt['pid'], 0)
        except ProcessLookupError:
            observations.append({'label': row['label'], 'pid': receipt['pid'], 'status': 'PROCESS_GROUP_ABSENT'})
        else:
            raise RuntimeError('Native process group still exists; policy transition refused')
    return observations


def select_policy(h, repo, work, state, cfg, case_id):
    index = CASES.index(case_id)
    h.require(state['current_case_index'] == index and not state['cases'][case_id]['opened']
        and all(state['cases'][key]['finished'] for key in CASES[:index])
        and all(not state['cases'][key]['opened'] for key in CASES[index:]), 'Cases must open once in the declared order after prior finish')
    source = h.checked(repo, cfg['read_policies'][case_id])
    before = snapshot(h, work, state, 'policy-' + case_id + '-before')
    same_authority(h, state, before, state['last_snapshot'])
    h.require(case_id not in ledger_map(before), 'New case already has a ledger; no reset or reuse permitted')
    processes = no_native_processes(h, work, state)
    transition_path = work / 'results/public/policy-transitions' / (case_id + '.json')
    receipt = {'schema': 'genesis.native16-policy-transition/v1', 'case': case_id, 'status': 'STARTED', 'recorded_utc': h.now(),
        'from_sha256': before['files']['evaluation-policy.json']['sha256'], 'to_source': cfg['read_policies'][case_id],
        'process_groups': processes, 'before': before, 'mechanism': POLICY_TRANSITION,
        'manifest': state['actual_manifest'], 'generation': state['generation'], 'automatic_retry': False}
    h.save(transition_path, receipt)
    state['phase'] = 'SWITCHING_POLICY_' + case_id
    save_state(h, work, state)  # Any interrupted transition remains uncertain, never replayed.
    policy_path = h.regular(BASELINE, '.atlas/evaluation-policy.json')
    pending = policy_path.with_name('evaluation-policy.json.next')
    h.require(not pending.exists() and not pending.is_symlink(), 'Pending policy replacement is preserved; no repair')
    with pending.open('xb') as stream:
        stream.write(source.read_bytes())
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(pending, policy_path)
    directory = os.open(policy_path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)
    after = snapshot(h, work, state, 'policy-' + case_id + '-after')
    same_authority(h, state, after, before, policy_transition=True)
    h.require(after['files']['evaluation-policy.json']['sha256'] == cfg['read_policies'][case_id]['sha256']
        and after['budgets'] == before['budgets'], 'Policy installation changed more than the exact selected bytes')
    receipt.update(status='COMPLETED', finished_utc=h.now(), after=after,
        fixed_authority_unchanged=True, all_prior_ledgers_unchanged=True,
        process_groups_after=no_native_processes(h, work, state))
    h.save(transition_path, receipt, False)
    state['cases'][case_id]['opened'] = True
    state.update(reader_policy_sha256=cfg['read_policies'][case_id]['sha256'], last_snapshot=after, phase='WAITING_' + case_id)
    save_state(h, work, state)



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
    state = {'schema': 'genesis.native16-ci-state/v1', 'execution_id': EXECUTION, 'phase': 'VALIDATING', 'started_utc': h.now(),
        'deadline_epoch': time.time() + MAILBOX['deadline_seconds'], 'run_id': os.environ['GITHUB_RUN_ID'],
        'run_attempt': os.environ['GITHUB_RUN_ATTEMPT'], 'control_commit': os.environ['GITHUB_SHA'], 'job': os.environ['GITHUB_JOB'],
        'hostname': platform.node(), 'boot_id': Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
        'config_sha256': h.sha(cfg_path), 'commands': [], 'failures': [], 'native_initialization': 'NOT_RUN', 'native_admission': 'NOT_RUN',
        'identities': cfg['identities'], 'generation': cfg['generation'], 'runtime_ready': False, 'active': False,
        'all_consumers_finished': False, 'current_case_index': 0, 'envelopes_received': 0, 'queries_attempted': 0,
        'last_mailbox_commit': cfg['mailbox_initial_commit'],
        'cases': {row['id']: {'handle': row['handle'], 'mode': 'routine', 'opened': False, 'finished': False,
            'queries_attempted': 0, 'envelopes_received': 0, 'attempts': {'index_calls': 0, 'read_calls': 0},
            'last_response_sha256': None} for row in cfg['consumers']}, 'automatic_retry': False,
        'budget_reset_performed': False, 'source_restored': False, 'target_restored': False, 'production_activation': False,
        'case_acceptance': 'NOT_CLAIMED', 'global_acceptance': False}
    save_state(h, work, state)
    inputs = cfg['admission_inputs']
    ordinary = h.checked(repo, inputs['ordinary_policy'])
    admit_policy = h.checked(repo, inputs['evaluation_policy'])
    read_policies = {key: h.checked(repo, cfg['read_policies'][key]) for key in CASES}
    expected = {'schema': 'ownership-evaluation-policy/v1', 'root': str(BASELINE), 'evaluationPlan': state['identities']['evaluation_plan'],
        'obligationSet': state['identities']['obligation_set'], 'evaluationCandidate': state['identities']['candidate_id'], 'generation': state['generation'],
        'scope': 'orchestra.s1', 'actor': '/root', 'operations': ['admit'], 'consumer': None}
    h.require(h.sha(ordinary) == h.ORDINARY_SHA and strict_json(admit_policy.read_bytes()) == expected, 'Admission policy differs')
    for case_id, path in read_policies.items():
        h.require(strict_json(path.read_bytes()) == {**expected, 'operations': ['index', 'read'], 'consumer': {'id': case_id, 'mode': 'routine'}}, 'Frozen routine policy differs')
    documents = {}
    h.require(len(inputs['reviews']) == 2 and len({row['reviewer'] for row in inputs['reviews']}) == 2
        and all(row['reviewer'] != '/root' for row in inputs['reviews']), 'Two distinct real reviewer identities required')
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
    h.require(type(prep['run_id']) is int and prep['run_id'] > 0 and re.fullmatch('[0-9a-f]{40}', prep['control_commit'])
        and prep['public_artifact']['run_id'] == prep['private_artifact']['run_id'] == prep['run_id']
        and prep['restore_prefix'] == 'baseline', 'Exact actual Native16 preparation origin required')
    public_zip = h.acquire_artifact(cfg['repository'], prep['public_artifact'], downloads / 'preparation-public.zip')
    prior = work / 'preparation-public'
    prior.mkdir()
    for label, ref in prep['public_files'].items():
        h.zip_member(public_zip, ref, prior / (label + '.json'))
    old_state = strict_json((prior / 'state.json').read_bytes())
    result = strict_json((prior / 'result.json').read_bytes())
    export = strict_json((prior / 'export.json').read_bytes())
    h.require(old_state['schema'] == 'genesis.native16-preparation-state/v1' and old_state['preparation_complete'] is True and old_state['failures'] == [] and old_state['run_id'] == str(prep['run_id'])
        and old_state['control_commit'] == prep['control_commit'], 'Preparation did not complete')
    h.require(old_state['native_admission'] == old_state['native_consumption'] == 'NOT_RUN' and result['generation'] == 'NOT_ASSIGNED', 'Origin is not pre-admission')
    h.require(result['schema'] == 'genesis.native16-preparation-result/v1' and result['status'] == 'PREPARED_CAS_ONLY_NOT_ADMITTED' and result['source_C'] == C and result['runtime_R'] == R
        and result['v1_candidate_id'] == state['identities']['original_candidate'] and result['v2_candidate_id'] == state['identities']['candidate_id']
        and result['evaluation_plan'] == state['identities']['evaluation_plan'] and result['obligation_set'] == state['identities']['obligation_set'], 'Preparation identity differs')
    h.require(result['roots'] == {'source': str(SOURCE), 'baseline': str(BASELINE), 'target': str(UNIT / 'target')}
        and result['consumer_ids'] == CASES and result['consumer_modes'] == {key: 'routine' for key in CASES}
        and result['read_limits']['routine'] == LIMITS and result['maintenance_operations'] == []
        and result['native_prepare_commands'] == 2 and result['native_admission_commands'] == result['native_read_or_index_commands'] == 0
        and result['new_votes'] == 0 and result['ratification'] == 'NOT_RUN' and result['historical_budget_reset'] is False
        and result['D10_replayed'] is False and result['target_prepared'] is False, 'Preparation scope differs')
    h.require(export['source_and_baseline_cas_only'] is True and export['target_exists'] is False and export['descriptor_policy_projection_budget_created'] is False, 'Origin export was not CAS-only')
    h.require(strict_json((prior / 'runtime_before.json').read_bytes()) == strict_json((prior / 'runtime_after.json').read_bytes()) == identity, 'Origin runtime identity differs')
    private_zip = h.acquire_artifact(cfg['repository'], prep['private_artifact'], downloads / 'preparation-private.zip')
    state_tar = downloads / 'native16-prepared-unit-state.tar.gz'
    h.zip_member(private_zip, prep['state_member'], state_tar)
    h.require(export['bytes'] == prep['state_member']['bytes'] and export['sha256'] == prep['state_member']['sha256'], 'Origin archive binding differs')
    inventory_path = private / 'preparation-unit-state-inventory.json'
    h.zip_member(private_zip, prep['inventory_member'], inventory_path)
    inventory = strict_json(inventory_path.read_bytes())
    baseline_rows = canonical_rows(h, [{**row, 'path': row['path'][len('baseline/'):]} for row in inventory if row['path'].startswith('baseline/')])
    h.require(baseline_rows and all(set(row) == {'path', 'bytes', 'sha256'} for row in baseline_rows), 'Original baseline inventory shape differs')
    h.require(all(not row['path'].startswith('.atlas/') or row['path'].startswith('.atlas/cas/') for row in baseline_rows), 'Origin baseline has serving state')
    baseline_bytes = sum(row['bytes'] for row in baseline_rows)
    h.require(0 < baseline_bytes <= prep['state_regular_bytes'], 'Baseline restoration bound differs')
    UNIT.mkdir()
    info = UNIT.stat()
    h.save(public / 'unit-custody.json', {'schema': 'genesis.native16-unit-custody/v1', 'root': str(UNIT), 'device': info.st_dev,
        'inode': info.st_ino, 'execution_id': EXECUTION, 'run_id': state['run_id'], 'baseline_root': str(BASELINE),
        'archive_sha256': prep['state_member']['sha256']})
    h.extract_tar(state_tar, BASELINE, prefix='baseline', maximum=baseline_bytes)
    h.require(canonical_rows(h, h.tree_inventory(BASELINE)) == baseline_rows, 'Restored baseline differs from exact original inventory')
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
    h.require(prepared['schema'] == 'genesis-native-prepared/v2' and prepared['candidate_id'] == state['identities']['candidate_id'] and candidate['repo_root'] == str(BASELINE)
        and candidate['source_revision'] == candidate['observed_head'] == C and candidate['scope'] == 'orchestra.s1' and candidate['phase'] == 'evaluation', 'Candidate identity differs')
    h.require(candidate['runtime_identity'] == identity and candidate['original_candidate'] == state['identities']['original_candidate']
        and candidate['evaluation'] == {'phase': 'evaluation', 'evaluationPlan': state['identities']['evaluation_plan'], 'obligationSet': state['identities']['obligation_set']}, 'Candidate runtime/plan differs')
    h.require([entry['key'] for entry in candidate['entries']] == cfg['entry_keys'] and len(candidate['entries']) == 16, 'Native16 candidate entry set differs')
    h.require(plan['consumer_ids'] == CASES and plan['consumer_modes'] == {key: 'routine' for key in CASES}
        and plan['read_limits']['routine'] == LIMITS and plan['maintenance']['operations_requested_by_this_plan'] == []
        and plan['maintenance']['read_budget_reset_authorized'] is False and plan['maintenance']['production_activation'] is False, 'Original three-case scope/modes/limits differ')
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
    for key, name in [('generation_allocation_source', 'generation-allocation-original.json'), ('generation_allocation_provenance', 'generation-allocation-provenance-original.json'), ('consumer_transport', 'consumer-file-transport.md'), ('protocol', 'protocol-original.json'), ('public_cases', 'public-cases-original.json')]:
        shutil.copyfile(h.checked(repo, cfg[key]), public / name)
    h.save(private / 'materialization-before.json', canonical_rows(h, h.tree_inventory(BASELINE, include_cas=False)))
    h.cas_only(BASELINE)
    cli = atlas / 'scripts/genesis-evaluation.ts'
    state['phase'] = 'INITIALIZING_ONCE'
    state['native_initialization'] = 'ATTEMPT_STARTED'
    save_state(h, work, state)
    initialized, _ = command(h, work, state, 'native-init-store', [bun, cli, 'init-store', BASELINE, files['prepared'], state['generation']], atlas, 120)
    h.require(strict_json(initialized.read_bytes()) == {'kind': 'evaluation-store-initialized', 'policy': 'NOT_CREATED', 'admission': 'NOT_RUN'}, 'Native initializer output differs')
    descriptor_path = h.regular(BASELINE, '.atlas/evaluation-store.json')
    descriptor_raw = descriptor_path.read_bytes()
    host = BASELINE.stat()
    h.require(strict_json(descriptor_raw) == {'schema': 'ownership-evaluation-store/v1', 'root': str(BASELINE), 'device': host.st_dev, 'inode': host.st_ino,
        'evaluationPlan': state['identities']['evaluation_plan'], 'obligationSet': state['identities']['obligation_set'], 'evaluationCandidate': state['identities']['candidate_id'],
        'generation': state['generation'], 'scope': 'orchestra.s1', 'original_root': str(SOURCE), 'initialized_cas_only': True}, 'Native descriptor differs from fresh host')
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
    h.require(admitted['kind'] == 'evaluation-admission-attempt' and admitted['phase'] == 'evaluation' and admitted['candidate_id'] == state['identities']['candidate_id']
        and admitted['generation'] == state['generation'] and re.fullmatch('[0-9a-f]{64}', admitted['ownership']), 'Actual admission identity differs')
    gates = admitted['check']['gates']
    h.require(admitted['check']['wouldEmit'] is True and len(gates) == 4 and {g['gate'] for g in gates} == {'shape', 'truth', 'authz', 'ratify'}
        and all(g['pass'] is True for g in gates) and admitted['emission']['ok'] is True and admitted['emission']['data']['emitted'] is True, 'Native admission did not pass and emit')
    state.update(native_admission='EMITTED', actual_manifest=admitted['ownership'], actual_generation=admitted['generation'], admission_pid=admitted_receipt['pid'])
    h.save(public / 'admission-native-metadata.json', {key: admitted[key] for key in ('kind', 'phase', 'candidate_id', 'generation', 'ownership', 'check')})
    state['reader_policy_sha256'] = h.sha(admit_policy)
    after_admit = snapshot(h, work, state, 'after-admission')
    h.require(not after_admit['budgets'] and not after_admit['pending_native_entries']
        and after_admit['files']['evaluation-store.json']['sha256'] == state['descriptor_sha256'], 'Unexpected pre-consumption ledger/authority')
    state.update(last_snapshot=after_admit, expected_evaluation={
        'phase': 'evaluation', 'evaluationPlan': state['identities']['evaluation_plan'],
        'obligationSet': state['identities']['obligation_set'], 'evaluationCandidate': state['identities']['candidate_id'],
        'generation': state['generation'], 'manifest': admitted['ownership']})
    same_authority(h, state, after_admit, after_admit)
    save_state(h, work, state)
    select_policy(h, repo, work, state, cfg, CASES[0])
    state.update(active=True, phase='WAITING_FIRST_CONSUMER_QUERY')
    save_state(h, work, state)


def continue_state(h, work, cfg_path):
    h.require(not (work / 'results/public/state.json.next').exists(), 'Pending coordinator state is preserved; no uncertain continuation')
    state = strict_json(h.regular(work, 'results/public/state.json').read_bytes())
    h.require(state['execution_id'] == EXECUTION and state['run_id'] == os.environ['GITHUB_RUN_ID'] and state['run_attempt'] == '1'
        and state['control_commit'] == os.environ['GITHUB_SHA'] and state['job'] == os.environ['GITHUB_JOB'], 'Continuation belongs to another CI execution')
    h.require(state['hostname'] == platform.node() and state['boot_id'] == Path('/proc/sys/kernel/random/boot_id').read_text().strip(), 'Same physical CI host required')
    h.require(state['config_sha256'] == h.sha(cfg_path), 'Frozen configuration changed')
    h.require(state['active'] is True and not state['failures'] and state['native_admission'] == 'EMITTED'
        and not state['all_consumers_finished'] and state['current_case_index'] in range(3), 'Closed/failed execution cannot resume')
    h.require(state['phase'] in ('WAITING_FIRST_CONSUMER_QUERY', 'PREVIOUS_CONSUMER_FINISHED_NEXT_NOT_OPENED')
        or state['phase'].startswith('AWAITING_RESPONSE_DELIVERY_'), 'Interrupted or uncommitted work cannot continue')
    h.require(time.time() < state['deadline_epoch'], 'Finite transport deadline reached')
    custody = strict_json(h.regular(work, 'results/public/unit-custody.json').read_bytes())
    host = UNIT.lstat()
    h.require(not UNIT.is_symlink() and host.st_dev == custody['device'] and host.st_ino == custody['inode']
        and sorted(p.name for p in UNIT.iterdir()) == ['baseline'], 'Owned native unit changed')
    return state


def mailbox_request(h, work, state, case_id, seq, finish_only):
    path = MAILBOX['path_pattern'].format(run=state['run_id'], case=case_id, seq=seq)
    state['phase'] = 'WAITING_MAILBOX_' + case_id + '_' + str(seq)
    save_state(h, work, state)
    checked_commit = None
    while time.time() < state['deadline_epoch']:
        ref = api_json(h, 'git/ref/heads/' + MAILBOX['branch'])
        if ref is not None:
            commit = ref['object']['sha']
            h.require(ref['ref'] == 'refs/heads/' + MAILBOX['branch'] and ref['object']['type'] == 'commit'
                and re.fullmatch('[0-9a-f]{40}', commit), 'Mailbox ref identity differs')
            if checked_commit != commit and commit != state['last_mailbox_commit']:
                lineage = api_json(h, 'compare/' + state['last_mailbox_commit'] + '...' + commit + '?per_page=1', maximum=2 * 1024 * 1024)
                h.require(lineage is not None and lineage['status'] == 'ahead'
                    and lineage['merge_base_commit']['sha'] == state['last_mailbox_commit'], 'Mailbox lease was rewritten or diverged')
            checked_commit = commit
            item = api_json(h, 'contents/' + urllib.parse.quote(path, safe='/') + '?ref=' + commit)
            if item is not None:
                h.require(isinstance(item, dict) and item['type'] == 'file' and item['path'] == path
                    and item['encoding'] == 'base64', 'Mailbox entry is not one JSON file')
                raw = base64.b64decode(item['content'].replace('\n', ''), validate=True)
                h.require(0 < len(raw) <= MAILBOX['maximum_request_bytes'] and item['size'] == len(raw), 'Mailbox request size differs')
                blob = hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()
                h.require(blob == item['sha'], 'Mailbox Git blob differs')
                destination = work / 'results/private/mailbox' / case_id / f'{seq:04d}.json'
                destination.parent.mkdir(parents=True, exist_ok=True)
                with destination.open('xb') as stream:
                    stream.write(raw)
                value = strict_json(raw)
                common = {'schema', 'seq', 'run', 'case', 'candidate', 'generation', 'previousResponseSha256', 'operation'}
                h.require(isinstance(value, dict) and value.get('operation') in ('index', 'read', 'finish'), 'Only declarative query or finish is permitted')
                h.require(set(value) == common | (set() if value['operation'] == 'finish' else {'query'}), 'Mailbox schema differs')
                h.require(value['schema'] == 'genesis.native16-mailbox/v1' and type(value['seq']) is int and value['seq'] == seq
                    and value['run'] == state['run_id'] and value['case'] == case_id
                    and value['candidate'] == state['identities']['candidate_id'] and value['generation'] == state['generation']
                    and value['previousResponseSha256'] == state['cases'][case_id]['last_response_sha256'], 'Mailbox execution/case/sequence/response binding differs')
                h.require(not finish_only or value['operation'] == 'finish', 'Five query attempts consumed; only finish is permitted')
                provenance = {'branch': MAILBOX['branch'], 'commit': commit, 'previous_accepted_commit': state['last_mailbox_commit'],
                    'path': path, 'git_blob_sha': blob, 'bytes': len(raw), 'sha256': h.digest(raw), 'received_utc': h.now()}
                h.save(work / 'results/public/mailbox' / case_id / f'{seq:04d}-receipt.json', provenance)
                return value, provenance, raw
        time.sleep(min(MAILBOX['poll_seconds'], max(0, state['deadline_epoch'] - time.time())))
    raise RuntimeError('Finite mailbox deadline reached; no continuation or replay authorized')


def validate_query(h, state, case_id, request):
    h.require(isinstance(request, dict) and set(request) == {'operation', 'query'}, 'Exactly operation/query required')
    operation, query = request['operation'], request['query']
    h.require(operation in ('index', 'read') and isinstance(query, dict) and query.get('scope') == 'orchestra.s1', 'Invalid query port/scope')
    case = state['cases'][case_id]
    h.require(case['opened'] is True and case['finished'] is False and case['queries_attempted'] < 5
        and state['queries_attempted'] < 15 and case['attempts'][operation + '_calls'] < LIMITS[operation + '_calls'], 'Case attempt ceiling reached')
    if operation == 'index':
        h.require(set(query) == {'scope', 'need'} and query['need'] in NEEDS, 'Native index schema differs')
        return
    h.require(set(query) <= {'scope', 'key', 'need', 'maxBytes', 'section', 'historical'}
        and {'scope', 'maxBytes'} <= set(query) and (('key' in query) != ('need' in query)), 'Native read schema differs')
    budget = ledger_map(state['last_snapshot']).get(case_id)
    used = budget['value']['body_bytes_total'] if budget else 0
    h.require(type(query['maxBytes']) is int and 0 < query['maxBytes'] <= LIMITS['body_bytes_total'] - used, 'Read maxBytes exceeds original remaining case budget')
    for key in ('key', 'section'):
        if key in query:
            h.require(isinstance(query[key], str) and query[key].strip() and '\0' not in query[key], 'Invalid native query text')
    h.require('need' not in query or query['need'] in NEEDS, 'Unknown native need')
    h.require('historical' not in query or query['historical'] is True, 'Native historical flag must be true or absent')


def consumer_snapshot(h, value, case_id):
    if value is None:
        return None
    return {'schema': 'genesis.native16-consumer-budget-view/v1',
        'root': value['root'], 'device': value['device'], 'inode': value['inode'], 'files': value['files'],
        'case_ledger': ledger_map(value).get(case_id), 'pending_native_entries': value['pending_native_entries'],
        'coordinator_snapshot_sha256': h.digest(h.raw_json(value))}


def finish(h, work, state, case_id, envelope, provenance, number, before):
    case = state['cases'][case_id]
    h.require(not case['finished'], 'Consumer finish cannot be replayed')
    case.update(finished=True, finish_sequence=envelope['seq'], finished_utc=h.now())
    state['current_case_index'] += 1
    state['all_consumers_finished'] = state['current_case_index'] == len(CASES)
    state.update(active=not state['all_consumers_finished'], last_snapshot=before,
        phase='ALL_CONSUMERS_FINISHED' if state['all_consumers_finished'] else 'PREVIOUS_CONSUMER_FINISHED_NEXT_NOT_OPENED')
    receipt = {'schema': 'genesis.native16-consumer-finish/v1', 'case': case_id, 'global_slot': number,
        'envelope': envelope, 'mailbox': provenance, 'queries_attempted': case['queries_attempted'],
        'attempts_used': case['attempts'], 'budget': consumer_snapshot(h, before, case_id),
        'native_commands': 0, 'native_debits': {key: 0 for key in LIMITS}, 'all_ledgers_unchanged': True,
        'final_response_received_by_this_executor': False, 'case_acceptance': 'NOT_CLAIMED'}
    h.save(work / 'results/public/consumer-finishes' / (case_id + '.json'), receipt)
    h.save(work / 'results/responses' / f'slot-{number:03d}' / 'finish-receipt.json', receipt)
    save_state(h, work, state)


def slot(h, repo, work, cfg, cfg_path, number):
    state = continue_state(h, work, cfg_path)
    h.require(type(number) is int and number == state['envelopes_received'] + 1 and 1 <= number <= 18, 'Out-of-order global envelope slot refused')
    case_id = CASES[state['current_case_index']]
    case = state['cases'][case_id]
    if not case['opened']:
        select_policy(h, repo, work, state, cfg, case_id)
    seq = case['envelopes_received'] + 1
    h.require(1 <= seq <= 6 and not case['finished'], 'Closed or exhausted case envelope sequence')
    envelope, provenance, raw_request = mailbox_request(h, work, state, case_id, seq, finish_only=case['queries_attempted'] == 5)
    label = f'slot-{number:03d}'
    before = snapshot(h, work, state, label + '-before')
    same_authority(h, state, before, state['last_snapshot'])
    h.require(before['budgets'] == state['last_snapshot']['budgets'], 'Ledger changed between consumer choices')
    state['envelopes_received'] += 1
    case['envelopes_received'] += 1
    state['last_mailbox_commit'] = provenance['commit']
    save_state(h, work, state)
    if envelope['operation'] == 'finish':
        finish(h, work, state, case_id, envelope, provenance, number, before)
        return
    request = {key: envelope[key] for key in ('operation', 'query')}
    validate_query(h, state, case_id, request)
    query_dir = work / 'results/private/queries' / label
    query_dir.mkdir(parents=True, exist_ok=False)
    (query_dir / 'request-original.json').write_bytes(raw_request)
    query_path = query_dir / 'query.json'
    h.save(query_path, request['query'])
    h.save(query_dir / 'started.json', {'case': case_id, 'sequence': seq, 'global_slot': number,
        'request': request, 'provenance': provenance, 'started_utc': h.now()})
    state['queries_attempted'] += 1
    case['queries_attempted'] += 1
    case['attempts'][request['operation'] + '_calls'] += 1
    state['phase'] = 'EXECUTING_' + case_id + '_' + str(seq)
    save_state(h, work, state)  # Commit the attempt before Popen; no retry of uncertain work.
    response_dir = work / 'results/responses' / label
    response_dir.mkdir(parents=True, exist_ok=False)
    native, after, result, failure, complete = None, None, None, None, False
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
            h.require(result['evaluation_context'] == {'evaluation': {'phase': 'evaluation', 'evaluationPlan': state['identities']['evaluation_plan'],
                'obligationSet': state['identities']['obligation_set']}, 'evaluationCandidate': state['identities']['candidate_id'],
                'generation': state['generation'], 'phase': 'evaluation', 'manifest': None}, 'HOLD evaluation context differs')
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
            after = snapshot(h, work, state, label + '-after')
            change = same_authority(h, state, after, before, active_case=case_id)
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
        receipt = {'schema': 'genesis.native16-consumer-operation/v1', 'case': case_id, 'consumer': case['handle'], 'mode': 'routine',
            'run': state['run_id'], 'sequence': seq, 'global_slot': number, 'candidate': state['identities']['candidate_id'],
            'generation': state['generation'], 'manifest': state['actual_manifest'], 'request': request,
            'request_origin': 'INDEPENDENT_CONSUMER', 'request_transport': provenance,
            'original_request': {'bytes': len(raw_request), 'sha256': h.digest(raw_request)},
            'native_query': {'bytes': query_path.stat().st_size, 'sha256': h.sha(query_path)}, 'native_command': native,
            'response_kind': result.get('kind') if isinstance(result, dict) else None,
            'observed_evaluation': result.get('evaluation') if isinstance(result, dict) else None,
            'observed_evaluation_context': result.get('evaluation_context') if isinstance(result, dict) else None,
            'before': consumer_snapshot(h, before, case_id), 'after': consumer_snapshot(h, after, case_id),
            'attempts_used': case['attempts'], 'limits': LIMITS,
            'native_response_complete': complete and failure is None, 'stdout_json_parsed': result is not None,
            'continuation_allowed': failure is None, 'other_consumer_ledgers_unchanged': failure is None,
            'failure': type(failure).__name__ + ': ' + str(failure) if failure else None,
            'automatic_retry': False, 'budget_reset': False, 'domain_source_or_oracle_interpreted_by_bridge': False,
            'custody_bytes_verified_by_hash': True, 'isolation': 'Instruction-bounded two-file delivery; no operating-system sandbox assertion',
            'interpretation': 'NONE'}
        if (response_dir / 'stdout.json').exists():
            receipt['stdout'] = {'bytes': (response_dir / 'stdout.json').stat().st_size, 'sha256': h.sha(response_dir / 'stdout.json')}
        h.save(response_dir / 'receipt.json', receipt)
        if failure is None:
            case['last_response_sha256'] = receipt['stdout']['sha256']
            state.update(last_snapshot=after, phase='AWAITING_RESPONSE_DELIVERY_' + case_id + '_' + str(seq))
            save_state(h, work, state)
    if failure is not None:
        raise failure


def safe_error(error):
    return re.sub(r'https?://\S+', '[URL omitted]', type(error).__name__ + ': ' + str(error))


def finalize(h, work):
    public = work / 'results/public'
    path = public / 'state.json'
    if not path.exists():
        return 0
    state = strict_json(path.read_bytes())
    prior_final = public / 'finalization-receipt.json'
    if prior_final.exists():
        export_state(h, work)
        previous = strict_json(prior_final.read_bytes())
        return 0 if previous['collection_complete'] else 1
    # Preserve the entire owned store first, including partial files and lock directories.
    exported = None
    try:
        exported = export_state(h, work)
    except BaseException as error:
        state['failures'].append({'phase': 'PRIVATE_CUSTODY_EXPORT', 'error': safe_error(error)})
    pending = public / 'state.json.next'
    if pending.exists() or pending.is_symlink():
        state['failures'].append({'phase': 'COORDINATOR_STATE', 'error': 'Pending state preserved; no repair or continuation'})
    runtime_verified = False
    if state['runtime_ready'] and not pending.exists():
        try:
            atlas = work / 'runtime/modules/atlas'
            output, _ = command(h, work, state, 'runtime-identity-after', [work / 'runtime/bin/bun', '-e', h.IDENTITY_CODE], atlas, 60, final=True)
            identity = strict_json((work / 'runtime-release/runtime-identity.json').read_bytes())
            after = strict_json(output.read_bytes())
            h.save(public / 'runtime-identity-comparison.json', {'equal': after == identity,
                'before_sha256': h.digest(h.raw_json(identity)), 'after_sha256': h.digest(h.raw_json(after))})
            h.require(after == identity, 'Qualified runtime identity changed')
            runtime_verified = True
        except BaseException as error:
            state['failures'].append({'phase': 'FINAL_RUNTIME_IDENTITY', 'error': safe_error(error)})
    before_path = work / 'results/private/materialization-before.json'
    if before_path.exists():
        try:
            h.require(canonical_rows(h, h.tree_inventory(BASELINE, include_cas=False)) == canonical_rows(h, strict_json(before_path.read_bytes())), 'Materialization changed outside native state')
            if 'descriptor_sha256' in state:
                h.require(h.sha(h.regular(BASELINE, '.atlas/evaluation-store.json')) == state['descriptor_sha256'], 'Descriptor changed; no repair or rehost')
            if 'last_snapshot' in state:
                final_snapshot = snapshot(h, work, state, 'final')
                same_authority(h, state, final_snapshot, state['last_snapshot'])
                h.require(final_snapshot['budgets'] == state['last_snapshot']['budgets'], 'A ledger changed after the last captured operation')
                no_native_processes(h, work, state)
        except BaseException as error:
            state['failures'].append({'phase': 'FINAL_NATIVE_PRESERVATION', 'error': safe_error(error)})
    finished = state['all_consumers_finished'] and all(state['cases'][key]['finished'] for key in CASES)
    if not finished and not state['failures']:
        state['failures'].append({'phase': 'FINAL_TRANSPORT', 'error': 'All three explicit consumer finishes were not received'})
    complete = finished and not state['failures'] and runtime_verified and bool(exported and exported['exported'])
    state.update(active=False, finished_utc=h.now(), collection_complete=complete,
        phase='CLOSED_TRACE_PRESERVED', case_acceptance='NOT_CLAIMED')
    persisted = False
    if not pending.exists() and not pending.is_symlink():
        try:
            save_state(h, work, state)
            persisted = True
        except BaseException as error:
            state['failures'].append({'phase': 'FINAL_COORDINATOR_STATE', 'error': safe_error(error)})
            complete = False
    receipt = {'schema': 'genesis.native16-consumer-finalization/v1', 'execution_id': EXECUTION,
        'run': state['run_id'], 'collection_complete': complete and persisted,
        'all_consumers_finished': finished, 'runtime_identity_verified': runtime_verified,
        'export': exported, 'state_persisted': persisted, 'state_pending_preserved': pending.exists() or pending.is_symlink(),
        'failures': state['failures'], 'queries_attempted': state['queries_attempted'],
        'envelopes_received': state['envelopes_received'], 'cases': state['cases'],
        'native_acceptance': 'NOT_CLAIMED', 'automatic_retry': False, 'budget_reset': False,
        'production_activation': False, 'global_acceptance': False}
    h.save(prior_final, receipt)
    return 0 if receipt['collection_complete'] else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['bootstrap', 'slot', 'export'])
    parser.add_argument('--config')
    parser.add_argument('--config-sha-file')
    parser.add_argument('--slot', type=int)
    args = parser.parse_args()
    if os.environ.get('GITHUB_ACTIONS') != 'true' or platform.system() != 'Linux':
        raise RuntimeError('Linux GitHub Actions only; no local execution')
    if os.environ.get('GITHUB_RUN_ATTEMPT') != '1' or os.environ.get('GITHUB_REF') != 'refs/heads/genesis-upper-1324':
        raise RuntimeError('Only first attempt on the authorized Native16 consumer branch; no rerun/replay')
    if os.environ.get('GITHUB_REPOSITORY') != 'gustavomhss/hugr-orchestra':
        raise RuntimeError('Exact repository required')
    repo = Path(os.environ['GITHUB_WORKSPACE']).resolve()
    work = Path(os.environ['GENESIS_WORK']).resolve()
    h = load_helpers(repo)
    h.require(not work.is_relative_to(UNIT) and not UNIT.is_relative_to(work) and not work.is_relative_to(repo)
        and not work.is_symlink() and UNIT.resolve() == UNIT, 'Disjoint canonical control work and native unit required')
    if args.mode == 'export':
        return finalize(h, work)
    code = 0
    try:
        cfg, cfg_path = config(h, repo, args)
        if args.mode == 'bootstrap':
            h.require(args.slot is None, 'Bootstrap has no query slot')
            bootstrap(h, repo, work, cfg, cfg_path)
        else:
            h.require(args.slot is not None, 'Exact global envelope slot required')
            slot(h, repo, work, cfg, cfg_path, args.slot)
    except BaseException as error:
        code = 1
        public, private = work / 'results/public', work / 'results/private'
        public.mkdir(parents=True, exist_ok=True)
        private.mkdir(parents=True, exist_ok=True)
        h.save(private / ('failure-' + args.mode + '-' + str(args.slot) + '.json'),
            {'error': type(error).__name__ + ': ' + str(error), 'traceback': traceback.format_exc()})
        state_path, pending = public / 'state.json', public / 'state.json.next'
        if state_path.exists():
            state = strict_json(state_path.read_bytes())
            state['failures'].append({'phase': state['phase'], 'error': safe_error(error)})
            state.update(active=False, phase='FAILED_OR_UNCERTAIN_NO_RETRY')
            if not pending.exists() and not pending.is_symlink():
                save_state(h, work, state)
            else:
                h.save(public / ('uncertain-' + args.mode + '-' + str(args.slot) + '.json'),
                    {'error': safe_error(error), 'continuation_allowed': False, 'pending_state_preserved': True})
        print(json.dumps({'status': 'FAILED_OR_UNCERTAIN_NO_RETRY', 'error': safe_error(error)}), flush=True)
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

