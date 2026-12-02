#!/usr/bin/env python3
"""Exact V11 permission addition and shared, read-only pre-execution guard.

No import or prepare action contacts the native service.  The permission API
has no compare-and-swap field; exclusive ownership and fresh repeated reads
are required.  This module never retries a POST and creates no native grant.
"""
import argparse
import base64
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
CHILD = 'ses_maestro_dispatch_14d96c8159328216204d35704bd7a4622ddecefe3bb16c0cbb80eff8fedc0e78'
OLD_TOKEN = 'arm-9c59528e87ffa04cd249a27ec150be3d'
TOKEN = 'arm-8c5fdaa34bd75d22f966839ebe46f64e'
QUALIFIED_SHA = 'f1e10a8007f87a0f1dae82509e00720fa113eaa45e8b46c9e0e45db6ed1e7ee6'
OLD_BUNDLE_SHA = '8013d22b0591c63117d6854ed307a5b831c0f6709826431b7ca98525417bc701'
REQUEST_SHA = '0beec4e5844cc8255b8c2c723a3c4c40247651742d522c80343f3633ae1dcecc'
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
PROGRESS_SHA = 'c674a7c7bad051ce88e4c7853ab048721d12f669a70a54840426c7c378d4a630'
FILE_MANIFEST_SHA = 'c0ab25af70c2ad6f7c5c96200fbfb9288e4023ad3b06a213bed264306ab714b7'
OWNER_APPROVAL_SHA = 'fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6'
INDEX_SHA = '8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992'
HOST = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2,
        'workflowSource': '646d10c2def2a1df74e8d4ca8f839abcd464b8e2', 'branch': 'sol-v10-transport'}
ARM = ROOT / 'data/orchestra/relay' / PROJECT / 'arms' / OLD_TOKEN
ARM_NAMES = ('agent_id', 'base_candidate.prepare', 'counter', 'entered_at', 'ledger.jsonl',
             'macro_candidate', 'meta.json', 'position', 'preflight', 'relay.log',
             'repeat_candidate.prepare', 'round_candidate.prepare', 'sprint.json', 'state',
             'workflow_0e4caf4cbf8284bf1070ff7f424afa9ff6a263b0d7d506aa8662f5154b0c6370.json',
             'workflow_8b71f2dbdee7fecfa5e1ae9ef441cfdc4367946d773eb148a926599c5d6b03cb.json')
OP = ROOT / 'operator/permissions-v11'
ACTIVE_REVIEW = ROOT / 'operator/active-review.json'
OLD_REVIEW_BACKUP = ROOT / 'operator/active-review-v10-before-v11.json'
OLD_REVIEW_SHA = 'f4df7364ef41d542ad36015518bcad2cf0559f775e60115933363c2bc43fdad1'
SOURCE_CARD_SHA = 'a61ec8b58049064be766ab3152c5c4abb346e20d46caa06d02825ba5932f58ac'


def load_qualified(path):
    path = Path(path)
    if not path.is_absolute() or path.is_symlink() or path.resolve(strict=True) != path:
        raise RuntimeError('Qualified source path is not canonical')
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != QUALIFIED_SHA:
        raise RuntimeError('Qualified source bytes differ')
    spec = importlib.util.spec_from_file_location('qualified_continuation_r11_for_v11', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def rules(q, include_v11):
    result = q.expected_permissions(True)
    if include_v11:
        for name in (TOKEN + '.json', TOKEN + '.json.lock', '.' + TOKEN + '-*.tmp'):
            result.append({'permission': 'edit', 'pattern': str(q.COMPLETION / name), 'action': 'allow'})
    return result


def validate_preparation(q, value):
    fields = {'schema', 'host', 'qualifiedSourceSHA256', 'oldBundleSHA256', 'operatorSourceSHA256',
              'progressSHA256', 'fileManifestSHA256', 'ownerApprovalSHA256', 'ownerApproval',
              'permissionRequestBase64', 'permissionRequestSHA256', 'eventPins', 'v10Files',
              'nativeInputSubmitted', 'qualificationReceipt'}
    q.need(isinstance(value, dict) and set(value) == fields, 'Unexpected preparation fields')
    q.need(value['schema'] == 'sol-v11-permission-preparation' and value['host'] == HOST,
           'Wrong V11 preparation host/schema')
    for key, expected in (('qualifiedSourceSHA256', QUALIFIED_SHA), ('oldBundleSHA256', OLD_BUNDLE_SHA),
                          ('progressSHA256', PROGRESS_SHA), ('permissionRequestSHA256', REQUEST_SHA),
                          ('fileManifestSHA256', FILE_MANIFEST_SHA), ('ownerApprovalSHA256', OWNER_APPROVAL_SHA)):
        q.need(value[key] == expected, 'Historical/proposed source binding differs')
    q.need(all(q.valid_hash(value[k]) for k in ('operatorSourceSHA256', 'fileManifestSHA256', 'ownerApprovalSHA256')),
           'Missing preparation source hash')
    q.need(value['nativeInputSubmitted'] is False and value['qualificationReceipt'] is False,
           'Preparation cannot claim a native operation or qualification')
    approval = value['ownerApproval']
    q.need(isinstance(approval, dict) and approval.get('schema') == 'sol-v11-owner-scope-authorization'
           and isinstance(approval.get('userText'), str) and bool(approval['userText'])
           and q.sha(q.canonical(approval) + b'\n') == OWNER_APPROVAL_SHA
           and approval.get('permissionRequest', {}).get('sha256') == REQUEST_SHA
           and approval.get('intent', {}).get('sha256') == INTENT_SHA
           and approval.get('proposedArmToken') == TOKEN
           and approval.get('permissionRulesBefore') == 10 and approval.get('permissionRulesAfter') == 13
           and approval.get('productWritePaths') == q.WRITE_PATHS
           and approval.get('nativeDecisionCreatedByThisRecord') is False
           and approval.get('nativeGrantCreatedByThisRecord') is False
           and approval.get('nativeInputSubmitted') is False,
           'Specific owner approval binding missing')
    raw = base64.b64decode(value['permissionRequestBase64'], validate=True)
    q.need(len(raw) == 4158 and q.sha(raw) == REQUEST_SHA
           and q.parse(raw) == {'permission': rules(q, True)}, 'Approved thirteen-rule bytes differ')
    events = value['eventPins']
    q.need(isinstance(events, list) and len(events) == 67, 'Incomplete V10 event boundary')
    expected = {(SID, n) for n in range(7448, 7494)} | {(CHILD, n) for n in range(21)}
    actual = set()
    for item in events:
        q.need(isinstance(item, dict) and set(item) == {'sessionID', 'id', 'seq', 'type', 'rawDataSHA256'},
               'Malformed historical event pin')
        key = (item['sessionID'], item['seq'])
        q.need(type(item['seq']) is int and key in expected and key not in actual
               and isinstance(item['id'], str) and isinstance(item['type'], str)
               and q.valid_hash(item['rawDataSHA256']), 'Unexpected/duplicate historical event pin')
        actual.add(key)
    q.need(actual == expected and len({x['id'] for x in events}) == 67, 'V10 event identity overlap')
    files = value['v10Files']
    paths = {str(ARM / name) for name in ARM_NAMES} | {str(q.COMPLETION / (OLD_TOKEN + '.json'))}
    q.need(isinstance(files, list) and len(files) == 17, 'V10 arm/completion inventory incomplete')
    actual = set()
    for item in files:
        q.need(isinstance(item, dict) and set(item) == {'path', 'bytes', 'sha256', 'mode'},
               'Malformed V10 file descriptor')
        q.need(item['path'] in paths and item['path'] not in actual
               and type(item['bytes']) is int and 0 <= item['bytes'] <= q.LIMIT
               and q.valid_hash(item['sha256']) and type(item['mode']) is int
               and item['mode'] & 0o022 == 0, 'Unexpected V10 file descriptor')
        actual.add(item['path'])
    q.need(actual == paths, 'V10 file inventory differs')
    by_path = {x['path']: x for x in files}
    for name, digest, size in (
        ('state', '2417e6348bca33e28447db3df47f7691c425ea9a6746d79a9991657238e5361f', 14),
        ('position', 'f48a49df4a778229d0780c2d2c0b4c3b01791b00b6d8df114a28a70f538116dd', 17),
        ('ledger.jsonl', 'b3770ae8f366530c832498a2171588aa0f86676c9fd8d30601c1d3d591d85397', 18795)):
        q.need(by_path[str(ARM / name)]['sha256'] == digest and by_path[str(ARM / name)]['bytes'] == size,
               'V10 settled disposition binding differs')
    return value


def prepare(q, progress_raw, manifest_raw, approval_raw, request_raw, operator_sha):
    q.need(q.sha(progress_raw) == PROGRESS_SHA, 'Wrong preserved V10 progress observation')
    q.need(q.sha(manifest_raw) == FILE_MANIFEST_SHA and q.sha(approval_raw) == OWNER_APPROVAL_SHA,
           'Owner approval or actual V10 file manifest differs')
    progress = q.parse(progress_raw)
    q.need(progress['heads'] == {SID: 7493, CHILD: 20} and progress['active'] == {}
           and progress['pendingInputs'] == 0 and progress['boundFileDifferences'] == []
           and progress['liveIndex']['actualSHA256'] == INDEX_SHA, 'Progress boundary is not V10 escalation')
    manifest = q.parse(manifest_raw)
    q.need(manifest.get('schema') == 'sol-v10-escalated-arm-preservation-v11'
           and manifest.get('parentHead') == 7493 and manifest.get('childHead') == 20
           and manifest.get('armDirectory') == str(ARM) and manifest.get('state') == 'awaiting-human'
           and manifest.get('position') == 'candidate.prepare' and manifest.get('ledgerKeyRead') is False,
           'V10 file manifest provenance differs')
    event_pins = [{k: e[k] for k in ('sessionID', 'id', 'seq', 'type', 'rawDataSHA256')}
                  for e in progress['events']]
    for event in progress['events']:
        q.need(q.sha(event['dataRaw'].encode()) == event['rawDataSHA256'], 'Raw event hash differs')
    value = {'schema': 'sol-v11-permission-preparation', 'host': dict(HOST),
             'qualifiedSourceSHA256': QUALIFIED_SHA, 'oldBundleSHA256': OLD_BUNDLE_SHA,
             'operatorSourceSHA256': operator_sha, 'progressSHA256': q.sha(progress_raw),
             'fileManifestSHA256': q.sha(manifest_raw), 'ownerApprovalSHA256': q.sha(approval_raw),
             'ownerApproval': q.parse(approval_raw), 'permissionRequestBase64': base64.b64encode(request_raw).decode(),
             'permissionRequestSHA256': q.sha(request_raw), 'eventPins': event_pins,
             'v10Files': [{'path': f['sourcePath'], **{k: f[k] for k in ('bytes', 'sha256', 'mode')}}
                          for f in manifest['files']],
             'nativeInputSubmitted': False, 'qualificationReceipt': False}
    return validate_preparation(q, value)


def load_context(qualified_source, preparation_path, preparation_sha256):
    q = load_qualified(qualified_source)
    raw, _ = q.regular(Path(preparation_path))
    q.need(q.sha(raw) == preparation_sha256, 'Preparation bytes changed')
    boundary = validate_preparation(q, q.parse(raw))
    q.need(q.sha(q.regular(Path(__file__).resolve())[0]) == boundary['operatorSourceSHA256'],
           'V11 operator source changed')
    historical = q.regular(ROOT / 'operator/continuation-preparation-r11.json')[0]
    q.need(q.sha(historical) == OLD_BUNDLE_SHA, 'Historical continuation bundle changed')
    bundle = q.validate_bundle(q.parse(historical))
    q.need(bundle['host'] == HOST, 'Historical transport is not the current R12 host')
    return q, bundle, boundary


def validate_active_review(q, active_review):
    q.need(isinstance(active_review, dict) and set(active_review) == {
        'historicalBackupPath', 'current', 'expectedValue', 'validationID', 'contextRecordID', 'contextHash'},
        'Unexpected active-review binding fields')
    q.need(active_review['historicalBackupPath'] == str(OLD_REVIEW_BACKUP), 'Wrong historical review backup path')
    current, value = active_review['current'], active_review['expectedValue']
    q.need(isinstance(current, dict) and set(current) == {'path', 'bytes', 'sha256', 'mode'}
           and current['path'] == str(ACTIVE_REVIEW) and current['mode'] == 0o400
           and type(current['bytes']) is int and 0 < current['bytes'] < 16384 and q.valid_hash(current['sha256']),
           'Malformed current review pointer descriptor')
    q.need(isinstance(value, dict) and set(value) == {'validationRecordID', 'workCardID', 'workCardHash',
                                                   'sourceWorkCardHash', 'runtimeRevision'}
           and value['validationRecordID'] == active_review['validationID']
           and isinstance(active_review['validationID'], str) and active_review['validationID'].startswith('evt_maestro_validation_')
           and value['workCardID'] == 'sol-native-scope-recovery-v11' and q.valid_hash(value['workCardHash'])
           and value['sourceWorkCardHash'] == SOURCE_CARD_SHA and value['runtimeRevision'] == q.RUNTIME
           and isinstance(active_review['contextRecordID'], str) and active_review['contextRecordID'].startswith('evt_maestro_context_')
           and q.valid_hash(active_review['contextHash']), 'Current V11 review bindings differ')
    return active_review


def verify_inventory_files(q, files, active_review=None):
    if active_review is not None:
        validate_active_review(q, active_review)
    replaced = 0
    for item in files:
        if active_review is not None and item['path'] == str(ACTIVE_REVIEW):
            q.need(item['sha256'] == OLD_REVIEW_SHA and item['bytes'] == 410 and item['mode'] == 0o400,
                   'Original active-review descriptor differs')
            q.verify_file({**item, 'path': str(OLD_REVIEW_BACKUP)})
            replaced += 1
        else:
            q.verify_file(item)
    if active_review is not None:
        q.need(replaced == 1, 'Expected exactly one preserved review-pointer replacement')
        q.need(q.parse(q.verify_file(active_review['current'])) == active_review['expectedValue'],
               'Current review pointer bytes/value differ')


def verify_active_review_record(q, db, active_review, expected_plan):
    validate_active_review(q, active_review)
    identity = active_review['validationID']
    row = db.execute('SELECT aggregate_id,type,data FROM event WHERE id=?', (identity,)).fetchone()
    q.need(row is not None and row[:2] == (SID, 'maestro.validation.recorded.3'), 'Current review VALID event missing')
    data, pointer = q.parse(row[2]), active_review['expectedValue']
    q.need(data.get('sessionID') == SID and data.get('outcome') == 'VALID'
           and data.get('planRevisionID') == expected_plan
           and data.get('contextRecordID') == active_review['contextRecordID']
           and data.get('contextHash') == active_review['contextHash']
           and data.get('workCardID') == pointer['workCardID'] and data.get('workCardHash') == pointer['workCardHash']
           and isinstance(data.get('workCard'), str) and q.sha(data['workCard'].encode()) == pointer['workCardHash'],
           'Current review pointer does not bind the actual V11 VALID/card/context')
    for family, wanted in (('maestro.validation.recorded.%', identity),
                           ('maestro.context.recorded.%', active_review['contextRecordID'])):
        q.need(db.execute('SELECT id FROM event WHERE aggregate_id=? AND type LIKE ? ORDER BY seq DESC LIMIT 1',
                          (SID, family)).fetchone() == (wanted,), 'Current validation/context was superseded')


def preserved_files(q, bundle, boundary, active_review=None):
    verify_inventory_files(q, bundle['inventory']['files'], active_review)
    binding = q.parse(base64.b64decode(bundle['sources']['binding']['base64'], validate=True))
    for name, digest in (('cohort-manifest.private.json', binding['cohort']['manifestSHA256']),
                         ('supplement-manifest.private.json', binding['supplement']['manifestSHA256'])):
        q.need(q.sha(q.regular(ROOT / 'operator/recovery-r11' / name)[0]) == digest,
               'Historical source manifest changed')
    for arm in bundle['inventory']['oldArms']:
        directory = ROOT / 'data/orchestra/relay' / PROJECT / 'arms' / arm['token']
        q.need(directory.resolve(strict=True) == directory, 'Historical arm directory changed')
        actual = sorted(p.relative_to(directory).as_posix() for p in directory.rglob('*') if p.is_file() or p.is_symlink())
        q.need(actual == sorted(x['file'] for x in arm['files']), 'Historical arm inventory changed')
        for item in arm['files']:
            q.verify_file({**item, 'path': str(directory / item['file'])})
    q.need(ARM.resolve(strict=True) == ARM and sorted(p.name for p in ARM.iterdir()) == sorted(ARM_NAMES),
           'V10 arm inventory changed')
    for item in boundary['v10Files']:
        q.verify_file(item)
    q.need(q.regular(ARM / 'state')[0] == b'awaiting-human'
           and q.regular(ARM / 'position')[0] == b'candidate.prepare', 'V10 is no longer parked at prepare')


def new_arm_absent(q):
    for path in (q.COMPLETION / (TOKEN + '.json'), q.COMPLETION / (TOKEN + '.json.lock'),
                 ROOT / 'data/orchestra/relay' / PROJECT / 'arms' / TOKEN):
        q.need(not path.exists() and not path.is_symlink(), 'V11 arm path already exists')
    q.need(not list(q.COMPLETION.glob('.' + TOKEN + '-*.tmp')), 'V11 temporary path already exists')


def preserved_records(q, db, boundary):
    for sid, head, digest, seal in q.PREFIXES:
        checksum, count, last = hashlib.sha256(), 0, None
        for row in db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq', (sid, head)):
            checksum.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
            count += 1
            last = row
        q.need(count == head + 1 and last is not None and last[1] == head and last[4] == seal
               and checksum.hexdigest() == digest, 'Historical native prefix changed')
        if sid != SID:
            q.need(db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone() == (head,),
                   'Historical child advanced')
    for identity, seq, kind, digest in q.RECORDS:
        row = db.execute('SELECT aggregate_id,seq,type,data FROM event WHERE id=?', (identity,)).fetchone()
        q.need(row is not None and row[:3] == (SID, seq, kind) and q.sha(row[3].encode()) == digest,
               'Historical authority event changed')
    for pin in boundary['eventPins']:
        row = db.execute('SELECT aggregate_id,seq,type,data FROM event WHERE id=?', (pin['id'],)).fetchone()
        q.need(row is not None and row[:3] == (pin['sessionID'], pin['seq'], pin['type'])
               and q.sha(row[3].encode()) == pin['rawDataSHA256'], 'V10 escalation event changed')
    q.need(db.execute('SELECT COUNT(*),MIN(seq),MAX(seq) FROM event WHERE aggregate_id=?', (CHILD,)).fetchone() == (21, 0, 20)
           and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (CHILD,)).fetchone() == (20,),
           'V10 child changed')
    q.need(db.execute("SELECT COUNT(*) FROM event WHERE type LIKE 'maestro.dispatch.reserved.%' AND json_extract(data,'$.authorizationID')=?",
                      (q.GRANT,)).fetchone() == (1,), 'V10 reservation changed')
    q.need(db.execute('SELECT project_id,workspace_id,parent_id,directory,agent FROM session WHERE id=?', (SID,)).fetchone()
           == (PROJECT, None, None, str(q.CASE), 'maestro'), 'Parent Session placement changed')


def preflight(q, bundle, boundary, expected_head, include_v11, expected_plan, active_review=None):
    q.need(type(expected_head) is int and expected_head >= 7493 and type(include_v11) is bool,
           'Exact current head and permission phase required')
    q.need(isinstance(expected_plan, str) and expected_plan.startswith('evt_maestro_plan_revision_'),
           'Exact expected native plan required')
    q.check_host(bundle)
    preserved_files(q, bundle, boundary, active_review)
    new_arm_absent(q)
    index = q.descriptor(q.CASE / '.git/index', q.regular(q.CASE / '.git/index', 32 * 1024 * 1024)[0])
    q.need(index['sha256'] == INDEX_SHA and index['bytes'] == 2149336, 'Native post-Task index changed')
    q.need(q.CASE.resolve(strict=True) == q.CASE and q.git(q.CASE, 'rev-parse', 'HEAD').decode().strip() == q.CASE_HEAD
           and q.git(q.CASE, 'rev-parse', 'HEAD^{tree}').decode().strip() == q.CASE_TREE
           and q.git(q.CASE, 'rev-parse', '--abbrev-ref', 'HEAD') == b'HEAD\n', 'Case pin/placement differs')
    q.need(q.sha(q.git(q.CASE, 'show-ref', '--head')) == q.CASE_REFS_SHA, 'Case refs changed')
    q.need(q.git(q.CASE, '-c', 'diff.autoRefreshIndex=false', 'diff', '--binary', 'HEAD', '--') == b''
           and q.git(q.CASE, 'ls-files', '--others', '--exclude-standard') == b'', 'Case overlay is not empty')
    q.need(q.sha(q.regular(q.CASE / '.git/index', 32 * 1024 * 1024)[0]) == INDEX_SHA,
           'Read-only case observation changed the index')
    q.need(q.get_data('/api/session/active') == {}, 'Runtime active')
    session = q.get_data('/api/session/' + SID)
    q.need(isinstance(session, dict) and session.get('id') == SID and session.get('projectID') == PROJECT
           and session.get('agent') == 'maestro' and session.get('parentID') is None, 'GET Session identity differs')
    wanted = rules(q, include_v11)
    q.need(q.get_data('/api/session/' + SID + '/permission-rules') == wanted, 'GET permission order differs')
    with q.database() as db:
        q.need(db.execute('SELECT COUNT(*),MIN(seq),MAX(seq) FROM event WHERE aggregate_id=?', (SID,)).fetchone()
               == (expected_head + 1, 0, expected_head)
               and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (SID,)).fetchone() == (expected_head,),
               'Current head changed or projection differs')
        q.need(db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,), 'Pending native input')
        q.need(db.execute('SELECT COUNT(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
               and db.execute("SELECT COUNT(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,), 'Scheduler active')
        preserved_records(q, db, boundary)
        q.need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1", (SID,)).fetchone()
               == (expected_plan,), 'Current native plan changed')
        permission = q.permission_state(db, wanted)
        if active_review is not None:
            q.need(include_v11, 'Current V11 review override requires already-applied thirteen rules')
            verify_active_review_record(q, db, active_review, expected_plan)
        if not include_v11:
            q.need(permission == {'id': 'evt_2369f494b001LqQiA6LOellRXl', 'seq': 7448,
                                 'rawDataSHA256': '86b1ec3f837c9ecd9bfc3e2417caaf341473363a3708de6ab181637748b2fb2b'},
                   'Original ten-rule event differs')
    q.need(q.get_data('/api/session/active') == {}
           and q.get_data('/api/session/' + SID + '/permission-rules') == wanted, 'Native state changed during preflight')
    return {'head': expected_head, 'currentPlan': expected_plan, 'permission': permission, 'caseIndex': index,
            'custody': q.custody(), 'historicalFilesVerified': len(bundle['inventory']['files']),
            'historicalArmsPreserved': True, 'v10ArmPreserved': True, 'v11ArmAbsent': True,
            'activeReviewValidationID': active_review['validationID'] if active_review is not None else None}


def matching_permission_event(q, db):
    rows = list(db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>? ORDER BY seq', (SID, 7493)))
    q.need(len(rows) == 1 and rows[0][1] == 7494 and rows[0][2] == 'session.next.permission.changed.1'
           and q.parse(rows[0][3]).get('permission') == rules(q, True), 'Permission outcome requires reconciliation')
    return {'id': rows[0][0], 'seq': rows[0][1], 'rawDataSHA256': q.sha(rows[0][3].encode())}


def apply_once(q, bundle, boundary, preparation_sha):
    attempt, result_path = OP / 'permissions-attempt.json', OP / 'permissions-result.json'
    q.need(not attempt.exists() and not attempt.is_symlink(), 'Attempt already exists; reconcile without resubmitting')
    before = preflight(q, bundle, boundary, 7493, False, q.PLAN)
    meta = {'schema': 'sol-v11-permission-operation', 'executionHost': HOST, 'sessionID': SID,
            'preparationSHA256': preparation_sha, 'ownerApprovalSHA256': boundary['ownerApprovalSHA256'],
            'requestSHA256': REQUEST_SHA, 'operatorSourceSHA256': boundary['operatorSourceSHA256'],
            'attemptedAt': q.utc_now(), 'before': before, 'automaticRetryPermitted': False,
            'qualificationReceipt': False, 'postMayHaveBeenSent': True}
    q.write_once(attempt, q.encode(meta))
    result = {**meta, 'state': 'response-uncertain', 'postAttempted': False}
    try:
        preflight(q, bundle, boundary, 7493, False, q.PLAN)
        q.custody()
        raw = base64.b64decode(boundary['permissionRequestBase64'], validate=True)
        q.need(q.sha(raw) == REQUEST_SHA, 'Permission request changed before POST')
        result['postAttempted'] = True
        status, response, value = q.api('/api/session/' + SID + '/permission-rules', raw)
        q.write_once(OP / 'permissions-response.private.json', response)
        q.need(status == 200 and value == {'data': rules(q, True)}, 'Permission response differs')
        with q.database() as db:
            event = matching_permission_event(q, db)
        after = preflight(q, bundle, boundary, event['seq'], True, q.PLAN)
        result.update(state='permissions-confirmed', permissionEvent=event, after=after, responseSHA256=q.sha(response))
    except Exception as error:
        result['errorType'] = type(error).__name__
    q.write_once(result_path, q.encode(result))
    return result


def reconcile(q, bundle, boundary, preparation_sha):
    attempt_raw = q.regular(OP / 'permissions-attempt.json')[0]
    attempt = q.parse(attempt_raw)
    q.need(attempt.get('preparationSHA256') == preparation_sha and attempt.get('requestSHA256') == REQUEST_SHA
           and attempt.get('ownerApprovalSHA256') == boundary['ownerApprovalSHA256']
           and attempt.get('operatorSourceSHA256') == boundary['operatorSourceSHA256']
           and attempt.get('executionHost') == HOST and attempt.get('sessionID') == SID
           and attempt.get('schema') == 'sol-v11-permission-operation'
           and attempt.get('automaticRetryPermitted') is False and attempt.get('qualificationReceipt') is False
           and attempt.get('before', {}).get('head') == 7493, 'Attempt binding differs')
    with q.database() as db:
        event = matching_permission_event(q, db)
    after = preflight(q, bundle, boundary, event['seq'], True, q.PLAN)
    result_path = OP / 'permissions-result.json'
    original_result = q.descriptor(result_path, q.regular(result_path)[0]) if result_path.exists() or result_path.is_symlink() else None
    return {'schema': 'sol-v11-permission-reconciliation', 'state': 'exact-update-observed',
            'executionHost': HOST, 'sessionID': SID, 'operatorSourceSHA256': boundary['operatorSourceSHA256'],
            'ownerApprovalSHA256': boundary['ownerApprovalSHA256'], 'requestSHA256': REQUEST_SHA,
            'attemptedAt': attempt['attemptedAt'], 'reconciledAt': q.utc_now(),
            'originalAttempt': q.descriptor(OP / 'permissions-attempt.json', attempt_raw),
            'originalResult': original_result, 'before': attempt['before'],
            'permissionEvent': event, 'after': after, 'preparationSHA256': preparation_sha,
            'postAttempted': False, 'automaticRetryPermitted': False, 'qualificationReceipt': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--qualified-source', required=True)
    actions = parser.add_subparsers(dest='phase', required=True)
    prep = actions.add_parser('prepare')
    for name in ('progress', 'file-manifest', 'owner-approval', 'permissions-request', 'out'):
        prep.add_argument('--' + name, required=True)
    for phase in ('inspect', 'apply', 'reconcile'):
        command = actions.add_parser(phase)
        command.add_argument('--preparation', required=True)
        command.add_argument('--preparation-sha256', required=True)
    args = parser.parse_args()
    try:
        if args.phase == 'prepare':
            q = load_qualified(args.qualified_source)
            value = prepare(q, *(q.regular(Path(getattr(args, name)))[0]
                                for name in ('progress', 'file_manifest', 'owner_approval', 'permissions_request')),
                            q.sha(q.regular(Path(__file__).resolve())[0]))
            raw = q.encode(value)
            q.write_once(Path(args.out), raw)
            result = {'path': args.out, 'sha256': q.sha(raw), 'nativeInputSubmitted': False, 'qualificationReceipt': False}
        else:
            q, bundle, boundary = load_context(args.qualified_source, args.preparation, args.preparation_sha256)
            q.need(sys.platform == 'linux', 'Operational phase requires actual Actions Linux host')
            if args.phase == 'inspect':
                result = preflight(q, bundle, boundary, 7493, False, q.PLAN)
            else:
                OP.mkdir(mode=0o700, exist_ok=True)
                q.need(OP.resolve(strict=True) == OP and OP.stat().st_uid == os.getuid()
                       and OP.stat().st_mode & 0o077 == 0, 'Private operator directory required')
                fd = os.open(OP / 'operator.lock', os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
                try:
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    result = apply_once(q, bundle, boundary, args.preparation_sha256) if args.phase == 'apply' else reconcile(q, bundle, boundary, args.preparation_sha256)
                finally:
                    os.close(fd)
        print(json.dumps(result, ensure_ascii=False, separators=(',', ':')))
        return 0 if result.get('state') != 'response-uncertain' else 2
    except Exception as error:
        print(json.dumps({'state': 'HOLD', 'errorType': type(error).__name__, 'nativeVerdictCreated': False}, separators=(',', ':')))
        return 2


if __name__ == '__main__':
    sys.exit(main())
