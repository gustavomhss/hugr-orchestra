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
import types

import bridge_common_r15 as b
import bridge_contract_r15 as p

ROOT = Path(b.ROOT)
ROUND = Path(b.NAMESPACE)
DB = ROOT / 'orchestra.sqlite'
RENEWAL_SOURCE = ROOT / 'operator/credential-renew-source-r15'
RENEWAL_OUTPUT = ROOT / 'operator/credential-refresh-r14'
RENEWAL_MARKERS = ('apply-attempt.json', 'native-update-attempt.json', 'refresh-readback.json')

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

def renewal_evidence(bound, env, descriptor):
    source_pin = p.credential_renewal_descriptor(descriptor, env)['sourceManifestSHA256']
    raw_manifest = regular(RENEWAL_SOURCE / 'source-manifest.json', mode=0o400)
    b.need(b.sha(raw_manifest) == source_pin, 'Installed renewal source manifest differs')
    manifest = b.parsed(raw_manifest)
    b.need(manifest.get('schema') == 'sol-credential-renew-source-r15'
           and manifest.get('entrypoint') == 'credential_renew_r15.py', 'Qualified renewal source schema differs')
    files = {'source-manifest.json': raw_manifest}
    for item in manifest['files']:
        name = item['path']; path = Path(name)
        b.need(not path.is_absolute() and '..' not in path.parts and str(path) == name
               and name != '.' and name not in files, 'Unsafe or repeated renewal source path')
        raw = regular(RENEWAL_SOURCE / path, mode=0o400)
        b.need(len(raw) == item['bytes'] and b.sha(raw) == item['sha256'],
               'Installed renewal source member differs: ' + name)
        files[name] = raw
    receipt_raw = regular(RENEWAL_OUTPUT / 'refresh-readback.json', mode=0o600)
    qualification_raw = regular(RENEWAL_SOURCE / 'inputs/qualification.json', mode=0o400)
    b.need(b.sha(receipt_raw) == descriptor['receiptSHA256']
           and b.sha(qualification_raw) == descriptor['qualificationSHA256'],
           'Installed renewal receipt or qualification differs')
    receipt = b.parsed(receipt_raw)
    b.need(receipt['sourceManifestSHA256'] == source_pin
           and receipt['executionHost'] == bound['restoration']['executionHost']
           and receipt['originalColdGateSHA256'] == bound['cold']['gateSHA256']
           and receipt['qualificationSHA256'] == descriptor['qualificationSHA256'],
           'Renewal receipt does not bind the same executor, original COLD and actual qualification')
    evidence_path = RENEWAL_SOURCE / 'renewal_evidence.py'
    evidence = types.ModuleType('r15_installed_renewal_evidence')
    evidence.__file__ = str(evidence_path)
    exec(compile(files[evidence_path.name], evidence.__file__, 'exec'), evidence.__dict__)
    evidence.verify_qualification(files, source_pin, b.parsed(qualification_raw), env['qualifier'], b.unpack)
    return evidence, receipt_raw


def current_credential(bound, env, *, require_valid, renewal=None):
    if renewal is None:
        b.need(not any(os.path.lexists(RENEWAL_OUTPUT / name) for name in RENEWAL_MARKERS),
               'A credential renewal was attempted. The exact current receipt and qualification are required.')
    else:
        evidence, receipt = renewal_evidence(bound, env, renewal)
    directories = env['directories']
    cold = b.parsed(b.unpack(bound['bundle']['cold']))
    restored = b.parsed(b.unpack(bound['bundle']['restoration']))
    cold_pin = env['dependencyPins']['credentials']
    context = env['credentialsEntry'].context_from_bundle(
        cold, restored, directories['credentials'], cold_pin,
        directories['restorer'], env['dependencyPins']['restorer'], directories['legacyRestorer'])
    b.need(context['restorationProof'] == bound['restoration'], 'COLD current loader changed restoration identity')
    current = env['credentialRuntime'].capture_current(cold, bound['restoration'], context)
    qualifier = env['qualifier']
    observed_at = time.time()
    if renewal is None:
        proof = env['credentials'].verify_current(
            cold, bound['restoration'], current, now=observed_at, require_valid=require_valid,
            source_manifest_sha=cold_pin, qualifier=qualifier)
    else:
        proof = evidence.verify_current(
            env['credentials'], cold, bound['restoration'], current, receipt,
            receipt_sha256=renewal['receiptSHA256'], renewal_manifest_sha256=renewal['sourceManifestSHA256'],
            cold_manifest_sha256=cold_pin, qualifier=qualifier, now=observed_at, require_valid=require_valid)
        b.need(proof['renewal'] == dict(renewal,
                   executionHost=bound['restoration']['executionHost'], originalColdGateSHA256=bound['cold']['gateSHA256']),
               'Current credential evidence differs from the exact prepared renewal')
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
    validation = p.validation_of(prepared)
    plan = p.plan_of(validation)
    observed = b.parsed(b.unpack(validation['sources']['planObservation']))
    bound = c.bind_plan(plan, observed)
    b.need(regular(ROUND / 'plan/prepared.json', mode=0o600) == b.encoded(plan)
           and regular(ROUND / 'plan/source-readback.json', mode=0o600) == b.encoded(observed)
           and regular(ROUND / 'c6/response.json', mode=0o600) == b.unpack(validation['sources']['c6']),
           'Restored plan evidence or actual successor C6 changed')
    check_observation_records(db, observed)
    if 'additiveRound' in validation['sources']:
        verify_additive_history(db, validation)
    if prepared['phase'] == 'review':
        b.need(regular(ROUND / p.phase_dir(validation) / 'prepared.json', mode=0o600) == b.encoded(validation),
               'Actual new validation preparation changed')
        observed = b.parsed(b.unpack(prepared['sources']['validationObservation']))
        c.bind_validation(validation, observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
        check_observation_records(db, observed)
    return bound['planRevisionID']

def verify_additive_history(db, validation):
    prior = p.additive.prior_round(b.parsed(b.unpack(validation['sources']['additiveRound'])))
    for phase in ('validation', 'review'):
        folder = ROUND / phase
        b.need(regular(folder / 'prepared.json', mode=0o600) == prior[phase + 'Preparation']
               and regular(folder / 'attempt.json', mode=0o600) == prior[phase + 'Attempt'],
               'Preserved original phase material changed: ' + phase)
        check_observation_records(db, b.parsed(prior[phase + 'Observation']))
    refusal = json.loads(prior['recorderRefusal'])
    for identity, seq, kind, data in refusal['reviewer']:
        actual = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?',
                            (refusal['reviewerSession'], identity)).fetchone()
        b.need(actual is not None and actual[:2] == (seq, kind) and json.loads(actual[2]) == data,
               'Actual refusal in the previous Lucy Session changed')
    b.need(not any(row['type'].startswith('maestro.review.received.')
                   and row['data'].get('validationRecordID') == p.additive.VALIDATION_ID
                   for row in events_after(db, p.additive.VALIDATION_SEQUENCE)),
           'A receipt appeared for the prior VALID; reconcile before the new round')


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
    credential_current, credential_proof = current_credential(
        bound, env, require_valid=admission, renewal=prepared.get('state', {}).get('credentialRenewal'))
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
