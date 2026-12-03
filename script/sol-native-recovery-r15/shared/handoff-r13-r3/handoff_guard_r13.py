"""r13 transport provenance and phase-specific preservation; no operation on import."""
import hashlib
import json
import os
import pathlib
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import sys
import time

from handoff_source_r13 import COLD_MANIFEST, NATIVE_OBSERVATION_ADAPTER_MANIFEST, definition, need, sha

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
SOURCE_STATE = ROOT / 'operator/native-inputs-v11'
TRANSPORT = ROOT / 'operator/transport-r13'
WRITE_PATHS = ('packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts')
HELPER_PATH = 'packages/tui/src/util/record.ts'
HELPER_BLOB = '495927463b2855662ee516ca7c9a63c341d2ad25'
CASE_TARGETS = {str(CASE / '.git/index'), *(str(CASE / p) for p in (*WRITE_PATHS, HELPER_PATH))}
POST_DELEGATED = {str(CASE / '.git/index'), *(str(CASE / p) for p in WRITE_PATHS)}

def historical_rows(context):
    helper = context['helper']
    helper.validate_facts(helper.regular(TRANSPORT / 'native-boundary-facts.json')[0], context['binding'])
    legacy = helper.load_legacy()
    _, rows = helper.read_manifests(context['binding'], legacy)
    need(isinstance(rows, list) and len({row['path'] for row in rows}) == len(rows),
         'Historical filesystem roster is not unique')
    case_rows = {row['path'] for row in rows if not Path(row['path']).is_relative_to(ROOT)}
    need(case_rows == CASE_TARGETS, 'Historical roster has an unexpected non-ROOT path')
    return rows

def preserved_files(context, post_task):
    """Only the two authorized writes and actual Task index can differ after owner."""
    need(type(post_task) is bool, 'Explicit filesystem phase required')
    rows = historical_rows(context)
    checked = []
    for row in rows:
        if post_task and row['path'] in POST_DELEGATED:
            continue
        actual = context['helper'].hash_file(row['path'])
        need(all(actual[key] == row[key] for key in ('bytes', 'sha256', 'mode')),
             'Historical filesystem member changed: ' + row['path'])
        checked.append(row)
    return {'schema': 'sol-r13-handoff-preserved-files', 'members': len(rows),
            'checkedMembers': len(checked), 'rosterSHA256': sha(context['helper'].encoded(rows)),
            'postTask': post_task, 'delegatedToNativeTaskIndexAndH3': sorted(POST_DELEGATED) if post_task else [],
            'recordHelperPreserved': True, 'historicalFilesPreserved': True}

def preserved_epoch_files(context, epoch):
    """One explicit pre-Task stat epoch; every other original member stays byte/mode exact."""
    epoch.verify_epoch(context, NATIVE_OBSERVATION_ADAPTER_MANIFEST)
    rows = historical_rows(context)
    transitions = 0
    unchanged = 0
    for row in rows:
        actual = context['helper'].hash_file(row['path'])
        if row['path'] == str(CASE / '.git/index'):
            need(row['sha256'] == epoch.ORIGINAL_SHA256 and row['bytes'] == epoch.INDEX_BYTES
                 and actual['sha256'] == epoch.OBSERVED_SHA256
                 and actual['bytes'] == row['bytes'] and actual['mode'] == row['mode'],
                 'The historical canonical index must match the qualified stat epoch')
            transitions += 1
        else:
            need(all(actual[key] == row[key] for key in ('bytes', 'sha256', 'mode')),
                 'Historical filesystem member changed: ' + row['path'])
            unchanged += 1
    need(transitions == 1 and unchanged + transitions == len(rows), 'Exactly one index epoch member required')
    proof = epoch.verify_epoch(context, NATIVE_OBSERVATION_ADAPTER_MANIFEST)
    return {'schema': 'sol-r13-handoff-preserved-files-index-epoch', 'members': len(rows),
        'checkedUnchangedMembers': unchanged, 'epochVerifiedIndexMembers': transitions,
        'historicalRosterSHA256': sha(context['helper'].encoded(rows)), 'r13IndexEpoch': proof,
        'postTask': False, 'delegatedToNativeTaskIndexAndH3': [],
        'recordHelperPreserved': True, 'otherHistoricalFilesPreserved': True,
        'canonicalIndexBytesUnchanged': False}

def held_git(module, files):
    """Reuse the qualified private-index read-only Git primitive, including its cleanup."""
    namespace = dict(vars(module), os=os, pathlib=pathlib, subprocess=subprocess, stat=stat, _HC_ROOT=module.ROOT)
    source = module.REMOTE
    for name in ('_hc_need', '_hc_git'):
        exec(compile(definition(source, name), '<qualified-H3-Git-reader>', 'exec'), namespace)
    return namespace['_hc_git']

def post_case(context, git):
    binding = context['binding']
    need(git(CASE, 'rev-parse', 'HEAD').decode().strip() == binding['currentCase']['head']
         and git(CASE, 'rev-parse', 'HEAD^{tree}').decode().strip() == binding['currentCase']['tree'],
         'Case commit/tree changed before the observed H3')
    need(sha(git(CASE, 'show-ref', '--head')) == binding['currentCase']['refsSHA256'],
         'Case refs changed before the observed H3')
    helper = git(CASE, 'hash-object', '--no-filters', '--', HELPER_PATH).decode().strip()
    need(helper == HELPER_BLOB, 'Unchanged record helper differs')
    changed_raw = git(CASE, 'diff', '--name-only', '-z', 'HEAD', '--')
    changed = [name.decode() for name in changed_raw.split(b'\0') if name]
    need(set(changed) <= set(WRITE_PATHS) and len(changed) == len(set(changed)),
         'Post-owner change outside the two authorized paths')
    need(git(CASE, 'ls-files', '--others', '--exclude-standard', '-z') == b'',
         'Untracked case file after owner')
    # Current index bytes are intentionally not compared with the pre-Task index.
    return {'head': binding['currentCase']['head'], 'tree': binding['currentCase']['tree'],
            'changedPaths': changed, 'recordHelperBlob': helper, 'untrackedFiles': 0,
            'indexAuthority': 'actual native Task.IndexPinned and qualified H3'}

def source_state(context, modules, payload):
    q = modules['continuation_r11']; native = modules['native_recovery_contract_r13']
    names = ('preparation-state.json', 'work-card.txt', 'execution-intent.txt', 'frozen-test.ts')
    raw = {name: q.regular(SOURCE_STATE / name)[0] for name in names}
    state = native.check_source_state(*(raw[name] for name in names))
    supplied = payload.get('executionState') or payload.get('state')
    wanted = dict(state)
    if supplied is not None and 'validationRecordID' in supplied and 'validationRecordID' not in wanted:
        wanted['validationRecordID'] = native.VALIDATION
    need(supplied == wanted, 'Payload is not the original V11 state or its explicit VALID view')
    native.check_three_provenances(context['mapping']['executionHost'], state)
    return state

def native_preservation(db, context, modules, payload, state):
    q = modules['continuation_r11']; native = modules['native_recovery_contract_r13']
    prefixes = native.verify_preserved_prefixes(db, context['binding'])
    need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1",
                    (native.SID,)).fetchone() == (state['planRevisionID'],), 'Current V11 plan superseded')
    pointer_raw, _ = q.regular(ROOT / 'operator/active-review.json')
    review = modules['v11_plan_support'].review_guard(state, pointer_raw)
    need(review['validationID'] == native.VALIDATION, 'Original native VALID changed')
    modules['permissions_v11'].verify_active_review_record(q, db, review, state['planRevisionID'])
    if payload.get('activeReviewGuard') is not None:
        need(payload['activeReviewGuard'] == review, 'Prepared active review pointer differs')
    for name, saved in payload.get('records', {}).items():
        row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?',
                         (native.SID, saved['id'])).fetchone()
        need(row is not None and row[:2] == (saved['seq'], saved['type']) and q.parse(row[2]) == saved['data'],
             'Bound native record differs: ' + name)
    need(db.execute('SELECT project_id,parent_id,directory FROM session WHERE id=?', (native.SID,)).fetchone()
         == (native.PROJECT, None, str(CASE)), 'Recovered parent placement differs')
    dispatch_links = None
    if payload.get('firstDispatch') is not None:
        dispatch = payload['firstDispatch']
        need(db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (native.SID,)).fetchone()[0]
             >= dispatch['parentHead'], 'Native parent regressed behind the captured first dispatch')
        dispatch_links = verify_dispatch_links(db, dispatch, modules)
    return {'historicalPrefixesPreserved': True, 'prefixes': prefixes, 'firstDispatchLinks': dispatch_links,
            'currentPlanRevisionID': state['planRevisionID'], 'validationRecordID': native.VALIDATION,
            'sourcePermissionEvent': context['binding']['currentPolicy']['event']}

def runtime_identity(context, cold, modules):
    need(sys.platform.startswith('linux'), 'Actual Actions Linux required')
    host = context['mapping']['executionHost']
    cold.t.validate_host(host)
    need(os.environ.get('GITHUB_RUN_ID') == str(host['runID'])
         and os.environ.get('GITHUB_RUN_ATTEMPT') == str(host['attempt']),
         'Actual SSH Actions environment differs')
    q = modules['continuation_r11']
    actual = q.parse(q.regular(TRANSPORT / 'execution-source.json')[0])
    need(actual == {name: host[name] for name in ('runID', 'attempt', 'workflowSource', 'branch')},
         'Actual r13 workflow provenance differs')
    for path in (TRANSPORT / 'actions-job-id', ROOT / 'operator/actions-job-id'):
        need(q.regular(path, 100)[0].decode().strip() == str(host['jobID']), 'Current Actions job marker differs')
    need((ROOT / 'runtime-ready').is_file() and not (ROOT / 'runtime-ready').is_symlink(),
         'Actual native runtime is not ready')
    evidence, binary, _ = cold.q.process_boundary(host)
    observed_binary = cold.hash_file(binary, 512 * 1024 * 1024)
    need(observed_binary == context['mapping']['nativeBinary'], 'Actual native binary differs')
    helper = context['helper']; proof = context['proof']; runtime = ROOT / 'runtime'
    need(helper.git(runtime, 'rev-parse', 'HEAD').decode().strip() == cold.q.REV
         and helper.git(runtime, 'rev-parse', 'HEAD^{tree}').decode().strip() == cold.q.TREE
         and helper.git(runtime, 'status', '--porcelain=v1', '--untracked-files=all') == b'',
         'Qualified runtime working tree differs')
    for item in proof['files']:
        raw = q.regular(runtime / item['path'], 1024 * 1024)[0]
        need(len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'Qualified runtime source changed')
    for path in (ROOT / 'operator/orchestra.json', ROOT / 'config/orchestra/orchestra.json'):
        need(sha(q.regular(path)[0]) == context['binding']['configuration']['sha256'], 'Effective configuration differs')
    public = cold.t.hosted_files(context['binding'])
    process_env = {}
    for entry in (Path('/proc') / str(evidence['pid']) / 'environ').read_bytes().split(b'\0'):
        key, separator, value = entry.partition(b'=')
        if separator and key.startswith(b'ORCHESTRA_REVIEW_CI_'):
            process_env[key.decode()] = value.decode()
    expected = dict(context['binding']['hostedReview']['env'])
    expected['ORCHESTRA_REVIEW_CI_PUBLIC_KEY'] = public.decode().rstrip('\n')
    expected['ORCHESTRA_REVIEW_CI_JOB_ID'] = str(host['jobID'])
    need(all(process_env.get(key) == value for key, value in expected.items()),
         'Required hosted-review process authority differs')
    info = q.get_data('/api/session/' + modules['native_recovery_contract_r13'].SID)
    need(info.get('id') == modules['native_recovery_contract_r13'].SID and info.get('projectID') == modules['native_recovery_contract_r13'].PROJECT
         and info.get('parentID') is None and info.get('agent') == 'maestro'
         and info.get('location', {}).get('directory') == str(CASE), 'Native Session API placement differs')
    need(q.get_data('/api/session/' + modules['native_recovery_contract_r13'].SID + '/permission-rules') == context['binding']['currentPolicy']['rules'],
         'Actual thirteen permission rules differ')
    return {'process': evidence, 'nativeBinary': observed_binary, 'executionHost': host,
            'requiredHostedReviewPreserved': True, 'custody': q.custody()}

def guard(context, cold, modules, files, payload, *, post_task, require_idle=False, require_terminal=False, expected_head=None):
    """Observe provenance after legitimate new events without asserting DB baseline equality."""
    need(type(post_task) is bool and type(require_idle) is bool and type(require_terminal) is bool, 'Explicit guard phase required')
    proof = cold.completed_evidence(context['binding'], context['mapping'], context['restoration'],
        source_manifest_sha=COLD_MANIFEST, hashes=context['hashes'])
    state = source_state(context, modules, payload)
    identity = runtime_identity(context, cold, modules)
    if post_task:
        preserved = preserved_files(context, True)
        case = post_case(context, held_git(modules['held_candidate_v11'], files))
    else:
        epoch = modules['index_stat_epoch_r13']
        preserved = preserved_epoch_files(context, epoch)
        adapted_context, _ = epoch.adapt_context(context, NATIVE_OBSERVATION_ADAPTER_MANIFEST)
        case = adapted_context['helper'].state(context['binding'], False)
        modules['permissions_v11'].new_arm_absent(modules['continuation_r11'])
    q = modules['continuation_r11']; native = modules['native_recovery_contract_r13']
    with sqlite3.connect((ROOT / 'orchestra.sqlite').as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        preserved_native = native_preservation(db, context, modules, payload, state)
        current = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (native.SID,)).fetchone()[0]
        if expected_head is not None:
            need(type(expected_head) is int and current == expected_head
                 and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (native.SID,)).fetchone() == (expected_head,),
                 'Actual parent head differs from the explicit observation')
        if require_idle:
            need(q.get_data('/api/session/active') == {}, 'Native runtime is active')
            need(db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,),
                 'Native input pending')
            need(db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
                 and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,),
                 'Native scheduler active')
        if require_terminal:
            row = db.execute('SELECT type,data FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 1',
                             (native.SID,)).fetchone()
            need(row is not None and row[0] == 'session.next.step.ended.2' and q.parse(row[1]).get('finish') == 'stop',
                 'An actual terminal parent stop is required at this admission boundary')
    return {'schema': 'sol-v11-handoff-r13-phase-readback', 'executionHost': context['mapping']['executionHost'],
            'sourceStateSHA256': native.STATE_SHA, 'coldGateSHA256': proof['gateSHA256'],
            'sourceHost': native.SOURCE_HOST, 'runtimeDeltaSourceHost': native.DELTA_SOURCE_HOST,
            'contextHashes': context['hashes'], 'nativePreservation': preserved_native,
            'filesystem': preserved, 'case': case, 'runtime': identity, 'parentHead': current,
            'postTask': post_task, 'idleRequired': require_idle, 'terminalRequired': require_terminal, 'nativeAuthorityCreated': False}


def verify_dispatch_links(db, value, modules):
    """Recheck the eight immutable events and the native ToolBase message identity."""
    need(value.get('schema') == 'sol-v11-first-dispatch-observation', 'Actual first dispatch required')
    q = modules['continuation_r11']; native = modules['native_recovery_contract_r13']
    pins = value['evidence']
    need(len(pins) == 8 and len({p['id'] for p in pins}) == 8, 'Actual eight-event dispatch evidence required')
    events = {}
    for pin in pins:
        row = db.execute('SELECT seq,type,data,aggregate_id FROM event WHERE id=?', (pin['id'],)).fetchone()
        need(row is not None and row[:2] == (pin['seq'], pin['type']) and row[3] == native.SID
             and sha(row[2].encode()) == pin['rawDataSHA256'], 'First dispatch native evidence changed')
        events[pin['id']] = {'id': pin['id'], 'seq': row[0], 'type': row[1], 'data': q.parse(row[2])}
    call = events[value['armCalls'][0]['id']]
    fact = events[value['armFacts'][0]['id']]
    successes = [e for e in events.values() if e['type'] == 'session.next.tool.success.1']
    need(len(successes) == 1, 'Actual one arm success required')
    success = successes[0]
    keys = ('sessionID', 'assistantMessageID', 'callID')
    identity = {key: call['data'].get(key) for key in keys}
    need(identity['sessionID'] == native.SID and all(isinstance(identity[key], str) and identity[key] for key in keys)
         and all({key: e['data'].get(key) for key in keys} == identity for e in (fact, success)),
         'Native arm call, progress and success belong to different ToolBase messages')
    task = events[value['taskCallEventID']]
    need(task['data'].get('sessionID') == native.SID
         and isinstance(task['data'].get('assistantMessageID'), str) and task['data']['assistantMessageID']
         and isinstance(task['data'].get('callID'), str) and task['data']['callID'],
         'Actual native Task ToolBase identity absent')
    need(call['seq'] < fact['seq'] < success['seq'] < task['seq'], 'Native arm-to-Task order differs')
    return {'schema': 'sol-v11-first-dispatch-native-links-r13', 'evidenceCount': 8,
            'armToolBase': identity, 'taskCallEventID': task['id'],
            'nativeEventsChanged': False, 'nativeAuthorityCreated': False}
