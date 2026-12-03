"""R14 read-only admission guards. Never call the old V11 admission/guard CLIs."""
import base64
import contextlib
import datetime
import io
import json
import os
from pathlib import Path
import sqlite3
import sys
import time

import round_contract_r14 as c
import round_prepare_r14 as prep
import plan_reconciliation_r14 as reconciliation
import validation_envelope_r14 as validation_envelope

ROOT = Path(c.ROOT)
ROUND = Path(c.NAMESPACE)
DB = ROOT / 'orchestra.sqlite'

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def database():
    db = sqlite3.connect(DB.as_uri() + '?mode=ro', uri=True)
    db.execute('PRAGMA query_only=ON')
    db.execute('BEGIN')
    return db

def events_after(db, after, through=None):
    sql = 'SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>?'
    params = [c.SID, after]
    if through is not None:
        sql += ' AND seq<=?'; params.append(through)
    sql += ' ORDER BY seq'
    return [{'id': i, 'seq': s, 'type': t, 'data': json.loads(d)} for i, s, t, d in db.execute(sql, params)]

def native_record(db, saved):
    row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?', (c.SID, saved['id'])).fetchone()
    c.need(row is not None and row[:2] == (saved['seq'], saved['type'])
           and json.loads(row[2]) == saved['data'], 'Retained actual native record changed')
    return saved

def prefix(db, through):
    rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq',
                      (c.SID, through)).fetchall()
    c.need(rows and rows[-1][1] == through, 'Historical parent prefix is absent')
    raw = b''.join(json.dumps(list(row), ensure_ascii=False, separators=(',', ':')).encode() + b'\n' for row in rows)
    return {'throughSequence': through, 'eventCount': len(rows), 'lastEventID': rows[-1][0],
            'lastSealHash': rows[-1][4], 'rawEventsSHA256': c.sha(raw)}

def credential(db, evidence, cold, require_valid, *, renewal_bundle=None, host=None, qualifier=None, reader=None):
    cursor = db.execute('SELECT * FROM credential ORDER BY id')
    columns = [row[0] for row in cursor.description]
    rows = []
    for values in cursor:
        row = dict(zip(columns, values)); value = row.pop('value')
        c.need(isinstance(value, str), 'Credential shape changed')
        rows.append(dict(row, valueClass='placeholder' if value == '{}' else 'sealed' if value.startswith('enc:v1:') else 'other',
                         valueSHA256=c.sha(value.encode())))
    if renewal_bundle is not None:
        c.need(cold.q.MIN_VALIDITY == 3600 and callable(reader) and qualifier is not None,
               'Qualified renewal policy and actual receipt reader are required')
        renewal_proof = c.renewal.current(renewal_bundle, host, qualifier, evidence,
            reader(Path(c.renewal.RECEIPT_PATH)), rows, time.time(), require_valid)
        renewed = renewal_proof['receipt']
        c.need(renewed['credentialID'] == cold.q.CID, 'Renewal changed the qualified credential identity')
        return {'source': 'separately-qualified-same-id-renewal-linked-to-original-cold',
                'credentialID': cold.q.CID, 'expiresAtEpoch': renewed['candidateExpiresAtEpoch'],
                'remainingValiditySeconds': renewed['remainingValiditySeconds'],
                'minimumAdmissionValiditySeconds': cold.q.MIN_VALIDITY, 'validityRequired': require_valid,
                'valueDisclosed': False, 'refreshClaimed': True, 'renewalEvidence': renewal_proof}
    expected = evidence['receipt']['after']['database']['credentials']
    c.need(rows == expected, 'Credential changed without a separately qualified refresh binding')
    expiry = evidence['receipt']['candidateExpiresAtEpoch']
    c.need(type(expiry) in (int, float) and cold.q.MIN_VALIDITY == 3600, 'Qualified credential policy differs')
    remaining = expiry - time.time()
    if require_valid:
        c.need(remaining >= cold.q.MIN_VALIDITY, 'Actual credential has less than qualified3600s admission validity')
    return {'source': 'unchanged-actual-credential-linked-to-cold-receipt',
            'credentialID': cold.q.CID, 'expiresAtEpoch': expiry, 'remainingValiditySeconds': remaining,
            'minimumAdmissionValiditySeconds': cold.q.MIN_VALIDITY, 'validityRequired': require_valid,
            'valueDisclosed': False, 'refreshClaimed': False}

def verify_prior_phases(db, prepared, env):
    if prepared['phase'] == 'plan':
        return c.HISTORICAL_PLAN
    validation = prepared if prepared['phase'] == 'validation' else json.loads(c.unpack(prepared['sources']['validationPreparation']))
    plan = prep.plan_of(validation)
    observed = json.loads(c.unpack(validation['sources']['planObservation']))
    bound = c.bind_plan(plan, observed)
    for saved in observed['events']:
        native_record(db, saved)
    c.need(env['io'].regular(ROUND / 'plan/prepared.json') == c.encoded(plan), 'Original R14 plan preparation changed')
    c.need(env['io'].regular(ROUND / 'c6/response.json') == c.unpack(validation['sources']['c6']),
           'Actual retained R14 C6 operation differs')
    if prepared['phase'] in ('validation', 'review'):
        validation_raw = env['io'].regular(ROUND / 'validation/prepared.json')
        c.need(validation_raw == c.encoded(validation), 'Original admitted R5 validation preparation changed')
        attempt_raw = env['io'].regular(ROUND / 'validation/attempt.json')
        c.need(c.sha(attempt_raw) == validation_envelope.ATTEMPT_SHA256,
               'Original sole R5 validation attempt changed')
    if prepared['phase'] == 'review':
        observed = json.loads(c.unpack(prepared['sources']['validationObservation']))
        c.bind_validation(validation, observed, env['modules']['generate_native_finish_v11'].CHECKS)
        for saved in observed['events']:
            native_record(db, saved)
        c.need(env['io'].regular(ROUND / 'validation/prepared.json') == c.encoded(validation),
               'Actual R14 validation preparation changed')
    return bound['planRevisionID']

def historical_evidence(prepared, env, current=False):
    """Reuse the exact historical composition; current C6 is an explicit separate state."""
    plan = prep.plan_of(prepared)
    original_state = json.loads(c.unpack(plan['sources']['originalState']))
    modules = env['modules']; host = prepared['executionHost']
    program = env['source'].evidence_program(modules, host, original_state, True)
    state = prepared['state'] if current else original_state
    payload = {'hostRoot': c.ROOT, 'caseDirectory': c.CASE, 'sessionID': c.SID, 'projectID': c.PROJECT, 'runtimeRevision': c.RUNTIME,
               'runID': host['runID'], 'jobID': host['jobID'], 'attempt': host['attempt'],
               'reportName': 'sol-qualification-write-edit-46543377598.md',
               'reportSHA256': '292e036afefcb155ec705939417ecfe5008dd47edd1fadb854285b89fc58af34'}
    program += '\nprint(json.dumps(report_readback(' + repr(state) + '), ensure_ascii=False))\n'
    stdin = sys.stdin; capture = io.StringIO()
    try:
        sys.stdin = io.StringIO(json.dumps(payload))
        with contextlib.redirect_stdout(capture):
            exec(compile(program, '<source-bound-r14-evidence-readback>', 'exec'), {'__name__': 'r14_readonly_evidence'})
    finally:
        sys.stdin = stdin
    return {'kind': 'current-r14-c6-with-preserved-historical-qualification' if current else 'historical-v11-evidence-only',
            'compositionSHA256': c.sha(program.encode()), 'readback': json.loads(capture.getvalue()),
            'historicalEvidenceRelabeled': False}


def verify_reconciliation_files(prepared, env):
    """Read the original admitted plan; new operations never replace its files."""
    raw = env['reconciliationRaw']
    bundle = json.loads(raw)
    proof = reconciliation.validate_bundle(bundle, env['modules'], env['qualifier'], prep,
                                           env['ownFiles']['historical-r4/source-manifest.json'])
    plan_dir = Path(reconciliation.ORIGINAL_NAMESPACE) / 'plan'
    pairs = {'prepared.json': c.unpack(bundle['preparation']),
             'input.json': c.unpack(bundle['expectedInput']),
             'attempt.json': c.unpack(bundle['attempt'])}
    original = json.loads(pairs['prepared.json'])
    pairs['request.json'] = c.unpack(original['request'])
    for name, expected in pairs.items():
        c.need(env['io'].regular(plan_dir / name) == expected, 'Original R4 plan file changed: ' + name)
    retained = Path(reconciliation.RECONCILIATION_DIRECTORY) / 'bundle.json'
    if retained.exists() or retained.is_symlink():
        c.need(env['io'].regular(retained) == raw, 'Retained reconciliation bundle changed')
    else:
        c.need(prepared['phase'] == 'plan', 'Qualified C6 reconciliation receipt must precede later admissions')
    return proof

def guard(prepared, context, env, *, expected=None, idle=False, admission=False, plan_observation=None):
    c.need(sys.platform.startswith('linux'), 'Actual Actions Linux required')
    reconciliation_proof = verify_reconciliation_files(prepared, env)
    modules = env['modules']; native = modules['native_recovery_contract_r13']
    cold = env['cold']; hguard = env['guard']; plan = prep.plan_of(prepared)
    proof = cold.completed_evidence(context['binding'], context['mapping'], context['restoration'],
                                   source_manifest_sha=c.DEPENDENCIES['cold'], hashes=context['hashes'])
    c.need(prepared['executionHost'] == context['mapping']['executionHost']
           and prepared['transportPins'] == dict(context['hashes'], coldGateSHA256=proof['gateSHA256']),
           'Current execution transport differs')
    source_raw = {}
    for name, filename in (('originalState', 'preparation-state.json'), ('originalCard', 'work-card.txt'),
                           ('originalIntent', 'execution-intent.txt'), ('frozenN', 'frozen-test.ts')):
        raw = env['io'].regular(ROOT / 'operator/native-inputs-v11' / filename)
        c.need(raw == c.unpack(plan['sources'][name]), 'Original V11 input changed')
        source_raw[name] = raw
    native.check_source_state(*(source_raw[name] for name in ('originalState', 'originalCard', 'originalIntent', 'frozenN')))
    identity = hguard.runtime_identity(context, cold, modules)
    files = hguard.preserved_epoch_files(context, modules['index_stat_epoch_r13'])
    adapted, epoch = modules['index_stat_epoch_r13'].adapt_context(context, c.DEPENDENCIES['indexObserver'])
    case = adapted['helper'].state(context['binding'], False)
    view = modules['historical_readonly_view_r13'].verify_view(context, c.DEPENDENCIES['originalAdmission'])
    modules['permissions_v11'].new_arm_absent(modules['continuation_r11'])
    q = modules['continuation_r11']
    with database() as db:
        native.verify_preserved_prefixes(db, context['binding'])
        native_record(db, json.loads(c.unpack(plan['sources']['fixFirst'])))
        base_prefix = prefix(db, c.BASELINE)
        last = db.execute('SELECT type,data FROM event WHERE aggregate_id=? AND seq=?', (c.SID, c.BASELINE)).fetchone()
        c.need(last is not None and last[0] == 'session.next.step.ended.2'
               and json.loads(last[1]).get('finish') == 'stop', 'Actual old FIX_FIRST terminal boundary changed')
        current = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (c.SID,)).fetchone()[0]
        c.need(type(current) is int and current >= c.BASELINE
               and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (c.SID,)).fetchone() == (current,),
               'Current native sequence index differs')
        if expected is not None:
            c.need(type(expected) is int and current == expected, 'Actual parent head changed before the bounded operation')
        c.need(db.execute('SELECT project_id,parent_id,directory FROM session WHERE id=?', (c.SID,)).fetchone()
               == (c.PROJECT, None, c.CASE), 'Original Session placement changed')
        c.no_execution(events_after(db, c.BASELINE))
        target = verify_prior_phases(db, prepared, env)
        if plan_observation is not None:
            c.need(prepared['phase'] == 'plan', 'C6 requires the original R14 plan preparation')
            target = c.bind_plan(prepared, plan_observation)['planRevisionID']
            for saved in plan_observation['events']:
                native_record(db, saved)
        if idle:
            c.need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1",
                              (c.SID,)).fetchone() == (target,), 'Current plan was superseded')
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        active = q.get_data('/api/session/active')
        if idle:
            c.need(active == {} and pending == 0, 'Native runtime or queue is active')
            last = db.execute('SELECT type,data FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 1', (c.SID,)).fetchone()
            c.need(last[0] == 'session.next.step.ended.2' and json.loads(last[1]).get('finish') == 'stop',
                   'Actual terminal parent stop is required')
        c.need(db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
               and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,),
               'Native scheduler is active')
        renewal_bundle = (json.loads(c.unpack(plan['sources']['credentialRenewal']))
                          if 'credentialRenewal' in plan['sources'] else None)
        credential_readback = credential(db, proof, cold, admission, renewal_bundle=renewal_bundle,
            host=prepared['executionHost'], qualifier=env['qualifier'], reader=env['io'].regular)
        prior_attempt = ROUND / 'plan/attempt.json'
        if prior_attempt.exists() or prior_attempt.is_symlink():
            prior = json.loads(env['io'].regular(prior_attempt))
            c.need(prior['baselinePrefix'] == base_prefix, 'Pre-R14 native history changed')
        else:
            c.need(prepared['phase'] == 'plan', 'Original R14 plan admission marker is absent')
    return {'schema': 'sol-native-c2-round-guard-r14', 'observedAt': now(),
            'operationSourceManifestSHA256': env['operationManifestSHA256'],
            'planReconciliation': reconciliation_proof,
            'executionHost': context['mapping']['executionHost'], 'parentHead': current, 'baselinePrefix': base_prefix,
            'historicalFixFirstSHA256': c.FIXED_ASSETS['fixFirst'], 'coldGateSHA256': proof['gateSHA256'],
            'runtime': identity, 'filesystem': files, 'case': case,
            'r13IndexEpoch': epoch, 'r13HistoricalReadonlyView': view, 'credential': credential_readback,
            'active': active, 'pendingInputs': pending, 'nativeInputSubmitted': False,
            'canonicalIndexWritten': False, 'executionAuthorityCreated': False}
