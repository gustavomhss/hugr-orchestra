"""R15 live guards: current restore/COLD and exact newly produced native phase evidence."""
import contextlib
import datetime
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import sys
import time

import bridge_common_r15 as b
import bridge_contract_r15 as p

ROOT = Path(b.ROOT)
ROUND = Path(b.NAMESPACE)
DB = ROOT / 'orchestra.sqlite'

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def regular(path, limit=b.PRIVATE_LIMIT, mode=None):
    path = Path(path)
    b.need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical absolute evidence file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        b.need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
               and 0 <= before.st_size <= limit and (mode is None or stat.S_IMODE(before.st_mode) == mode),
               'Bounded owner evidence file required')
        raw = stream.read(limit + 1); after = os.fstat(stream.fileno())
    fields = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_uid', 'st_gid', 'st_nlink', 'st_mtime_ns', 'st_ctime_ns')
    b.need(len(raw) == before.st_size and all(getattr(before, key) == getattr(after, key) ==
           getattr(path.lstat(), key) for key in fields), 'Evidence changed during readback')
    return raw

@contextlib.contextmanager
def database():
    connection = sqlite3.connect(DB.as_uri() + '?mode=ro', uri=True)
    try:
        connection.execute('PRAGMA query_only=ON')
        connection.execute('BEGIN')
        yield connection
    finally:
        connection.close()

def events_after(db, after, through=None):
    query = 'SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>?'
    args = [b.SID, after]
    if through is not None:
        query += ' AND seq<=?'; args.append(through)
    query += ' ORDER BY seq'
    return [{'id': identity, 'seq': seq, 'type': kind, 'data': json.loads(raw)}
            for identity, seq, kind, raw in db.execute(query, args)]

def native_record(db, record):
    row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?',
                     (b.SID, record['id'])).fetchone()
    b.need(row is not None and row[:2] == (record['seq'], record['type'])
           and json.loads(row[2]) == record['data'], 'Actual retained native record changed')
    return record

def prefix(db, through):
    rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq',
                       (b.SID, through)).fetchall()
    b.need(rows and [row[1] for row in rows] == list(range(through + 1)), 'Complete exact native prefix required')
    raw = b''.join(json.dumps(list(row), ensure_ascii=False, separators=(',', ':')).encode() + b'\n' for row in rows)
    return {'throughSequence': through, 'eventCount': len(rows), 'lastEventID': rows[-1][0],
            'lastSealHash': rows[-1][4], 'rawEventsSHA256': b.sha(raw)}

def current_credential(bound, env, *, require_valid):
    directories = env['directories']
    context = env['credentialsEntry'].context_from_bundle(
        b.parsed(b.unpack(bound['bundle']['cold'])), b.parsed(b.unpack(bound['bundle']['restoration'])),
        directories['credentials'], env['dependencyPins']['credentials'],
        directories['restorer'], env['dependencyPins']['restorer'], directories['legacyRestorer'])
    b.need(context['restorationProof'] == bound['restoration'], 'COLD current loader changed restoration identity')
    current = env['credentialRuntime'].capture_current(
        b.parsed(b.unpack(bound['bundle']['cold'])), bound['restoration'], context)
    proof = env['credentials'].verify_current(
        b.parsed(b.unpack(bound['bundle']['cold'])), bound['restoration'], current,
        now=time.time(), require_valid=require_valid,
        source_manifest_sha=env['dependencyPins']['credentials'], qualifier=env['qualifier'])
    return current, proof

def check_observation_records(db, observed):
    for record in observed['events']:
        native_record(db, record)
    b.need(observed['eventPrefix'] == prefix(db, observed['parentHead']), 'Captured new native prefix/seals changed')

def prior_phases(db, prepared, env, plan_observation=None):
    c = env['contract']
    if prepared['phase'] == 'plan':
        if plan_observation is None:
            return b.SOURCE_PLAN_ID
        bound = c.bind_plan(prepared, plan_observation)
        check_observation_records(db, plan_observation)
        return bound['planRevisionID']
    validation = prepared if prepared['phase'] == 'validation' else b.parsed(
        b.unpack(prepared['sources']['validationPreparation']))
    plan = p.plan_of(validation)
    observed = b.parsed(b.unpack(validation['sources']['planObservation']))
    bound = c.bind_plan(plan, observed)
    b.need(regular(ROUND / 'plan/prepared.json', mode=0o600) == b.encoded(plan)
           and regular(ROUND / 'plan/source-readback.json', mode=0o600) == b.encoded(observed)
           and regular(ROUND / 'c6/response.json', mode=0o600) == b.unpack(validation['sources']['c6']),
           'Restored plan evidence or actual successor C6 changed')
    check_observation_records(db, observed)
    if prepared['phase'] == 'review':
        b.need(regular(ROUND / 'validation/prepared.json', mode=0o600) == b.encoded(validation),
               'Actual new validation preparation changed')
        observed = b.parsed(b.unpack(prepared['sources']['validationObservation']))
        c.bind_validation(validation, observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
        check_observation_records(db, observed)
    return bound['planRevisionID']

def parent_tail(db, head):
    return events_after(db, max(head - 3, -1), through=head)


def verified_restoration(context, env, *, idle):
    # Keep the full restore checks. The caller verifies the extended terminal
    # condition and the actual queue/runtime idle predicates independently.
    if idle:
        with database() as db:
            head, = db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (b.SID,)).fetchone()
            idle = not b.completed_terminal_compaction(parent_tail(db, head))
    return env['restore'].verify_current(context, native_mode='prefix', idle=idle)


def guard(prepared, context, env, *, expected=None, idle=False, admission=False, plan_observation=None):
    b.need(sys.platform.startswith('linux'), 'Actual Linux host required')
    bound = env['campaign']
    b.need(prepared['campaign'] == bound['descriptor']
           and prepared['executionHost'] == bound['restoration']['executionHost'],
           'Current phase/campaign execution host differs')
    actual = verified_restoration(context, env, idle=idle)
    b.need(actual['proof'] == bound['restoration'], 'Actual current restoration differs from prepared proof')
    credential_current, credential_proof = current_credential(bound, env, require_valid=admission)
    b.need(credential_current['executionHost'] == prepared['executionHost']
           and credential_current['gateSHA256'] == prepared['transportPins']['coldGateSHA256'],
           'Actual credential belongs to a different execution context')
    c = env['contract']; modules = env['nativeModules']
    modules['permissions_v11'].new_arm_absent(modules['continuation_r11'])
    with database() as db:
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (b.SID,)).fetchone()[0]
        b.need(type(head) is int and head >= b.BASELINE
               and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (b.SID,)).fetchone() == (head,),
               'Actual native head/index differs')
        if expected is not None:
            b.need(type(expected) is int and head == expected, 'Native head changed before this single phase')
        b.need(db.execute('SELECT project_id,parent_id,directory FROM session WHERE id=?', (b.SID,)).fetchone()
               == (b.PROJECT, None, b.CASE), 'Original native Session placement changed')
        successor_events = events_after(db, b.BASELINE)
        c.no_execution(successor_events)
        b.need(not any(event['type'] == 'session.next.tool.called.1'
                       and event['data'].get('tool') in ('maestro_record_plan_revision', 'maestro_record_context')
                       for event in successor_events),
               'Successor operations cannot call plan or context recording')
        baseline = prefix(db, b.BASELINE)
        b.need(baseline == bound['archivedPlan']['boundary']['terminalPrefix'],
               'Original plan and CURRENT prefix/seals differ on the successor')
        initial = db.execute('SELECT type,data FROM event WHERE aggregate_id=? AND seq=?',
                              (b.SID, b.BASELINE)).fetchone()
        b.need(initial and initial[0] == 'session.next.step.ended.2'
               and json.loads(initial[1]).get('finish') == 'stop', 'Actual final source boundary differs')
        # These rows are actual immutable source history, not filesystem-stage claims from the ended host.
        for record in bound['history']['observation']['events']:
            native_record(db, record)
        target = prior_phases(db, prepared, env, plan_observation)
        if idle:
            latest = db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1",
                                (b.SID,)).fetchone()
            latest_context = db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.context.recorded.%' ORDER BY seq DESC LIMIT 1",
                                        (b.SID,)).fetchone()
            b.need(latest == (target,) and latest_context == (b.SOURCE_CONTEXT_ID,),
                   'Restored native plan or grounded CURRENT was superseded')
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        b.need(db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
               and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,),
               'Native scheduler is active')
        if idle:
            b.need(pending == 0 and b.native_terminal(parent_tail(db, head)), 'Actual idle terminal boundary required')
    q = modules['continuation_r11']
    active = q.get_data('/api/session/active')
    if idle:
        b.need(active == {}, 'Native runtime is active')
    info = q.get_data('/api/session/' + b.SID)
    b.need(info.get('id') == b.SID and info.get('projectID') == b.PROJECT and info.get('parentID') is None
           and info.get('agent') == 'maestro' and info.get('location', {}).get('directory') == b.CASE,
           'Native Session API identity differs')
    b.need(q.get_data('/api/session/' + b.SID + '/permission-rules') == bound['restoration']['currentPolicy']['rules'],
           'Actual thirteen permission rules differ')
    return {'schema': 'sol-native-recovery-guard-r15', 'observedAt': now(),
            'executionHost': prepared['executionHost'], 'checkpointSourceHost': dict(b.SOURCE_HOST),
            'historicalNativeProofHost': dict(b.SOURCE_HOST),
            'sourceManifestSHA256': prepared['sourceManifestSHA256'],
            'parentHead': head, 'baselinePrefix': baseline,
            'currentRestoration': actual, 'credentialCurrent': credential_current,
            'credentialEvidence': credential_proof, 'active': active, 'pendingInputs': pending,
            'nativeInputSubmitted': False, 'canonicalIndexWritten': False,
            'historicalEvidenceRelabeled': False, 'executionAuthorityCreated': False}

def historical_evidence(prepared, env, current=False):
    bound = env['campaign']
    return {'schema': 'sol-native-recovery-retained-evidence-r15',
            'historyProof': bound['history']['proof'],
            'currentRestorationProof': bound['restoration'],
            'currentColdProof': bound['cold'], 'historicalEvidenceRelabeled': False,
            'currentPhase': prepared['phase'], 'currentHost': prepared['executionHost'],
            'oldPhysicalStagesRequired': False, 'oldC6UsedAsCurrent': False}

def stage_restored_plan(prepared_raw, observed_raw, prepared, env):
    engine = env['engine']
    folder = ROUND / 'plan'
    engine.directory(folder)
    env['runtime'].output(env, folder, 'prepared.json', prepared_raw)
    env['runtime'].output(env, folder, 'source-readback.json', observed_raw)
    engine.c2_delivery(prepared, env['nativeModules'], create=True)


def c6_environment(packet, prepared, current_guard, env):
    raw = b.unpack(packet['launchEnvironment'])
    launch = b.parsed(raw)
    process = current_guard['credentialCurrent']['process']
    expected = {key: process[key] for key in env['launch'].IDENTITY}
    b.need(type(expected['startTimeTicks']) is int and expected['startTimeTicks'] > 0,
           'Current process ticks require an exact positive integer')
    expected['startTimeTicks'] = str(expected['startTimeTicks'])
    actual_environment = env['launch'].validate(launch, expected, prepared['executionHost'])
    b.need(actual_environment == launch['environment'], 'Retained current launch environment differs')
    return launch
