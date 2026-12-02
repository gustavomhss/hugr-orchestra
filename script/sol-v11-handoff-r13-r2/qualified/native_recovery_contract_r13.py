"""V11 review recovery contract. No import-time I/O and no native writes."""
import hashlib
import json
import re

SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
CASE_HEAD = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
SOURCE_HOST = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2}
DELTA_SOURCE_HOST = {'runID': 46811122274, 'jobID': 143221740085, 'attempt': 1}
SOURCE_HEAD = 7574
AFTER_SEQUENCE = 7494
CALL_ID = 'call-5449432c-3649-4444-ac5c-b79d1c099ac4-0'
CALL_EVENT = 'evt_2377611df001BmHvU8i72dwYUK'
ASSISTANT_MESSAGE = 'msg_23774a4bb001BXYb9Wi7PN2Eg0'
CALL_DATA_SHA = 'f11c80e8c1fc4ba1a05e0c30d2f97596c76aef8a9994c4c425a05b6efb7a6d6d'
VALIDATION = 'evt_maestro_validation_4c78ef078fcf8073389be7a23bd04eff4c04062da95296aa4690474dfad1322c'
PLAN = 'evt_maestro_plan_revision_e53807abc04a6c7c7f4ef177f9dca01a7e6ab17ecf0bcc66d04846b87714dfea'
CONTEXT = 'evt_maestro_context_9fa217ea2c6e4f21188fb3f250145b053df8237da23566d51fa0430c52b8e8bc'
CARD_SHA = '6a469778c160615ffaae6187a4f904577fc0e50ee0c6e060957fba6812c22f15'
STATE_SHA = '808f40a7993ee827f467626861e45ce38fef82c397265820c5efd68b76bf3f92'
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
FROZEN_TEST_SHA = 'fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d'
CHECKPOINT = 'c4221d44f7fd45a3b5ee14e44f1acdb2'
INVENTORY_SHA = '85bf47eecb22e7f1e20640c2f692f706e48cc47ff9a7dffda4b0407d7b25f2f9'
QUALIFIED_MANIFEST_SHA = 'a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71'
LEAD = 'ses_lucy_review_3e66a3c180f7ea42cbc604c41d5bbb3afb02befaa27b020119d1d60a6ee44eff'

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode()

def check_source_state(raw, card, intent, frozen_test):
    need(sha(raw) == STATE_SHA, 'Original V11 preparation bytes changed')
    state = json.loads(raw)
    need(state.get('sessionID') == SID and state.get('projectID') == PROJECT
         and state.get('runtimeRevision') == RUNTIME, 'Original V11 identity changed')
    need(tuple(state.get(k) for k in ('hostRun', 'hostJob', 'hostAttempt')) ==
         tuple(SOURCE_HOST[k] for k in ('runID', 'jobID', 'attempt')), 'Source V11 host was relabeled')
    need(state.get('planRevisionID') == PLAN and state.get('contextRecordID') == CONTEXT,
         'Original plan/context changed')
    need(sha(card) == CARD_SHA == state.get('workCardHash'), 'Original work card changed')
    need(sha(intent) == INTENT_SHA == state.get('intentSHA256'), 'Original execution intent changed')
    need(sha(frozen_test) == FROZEN_TEST_SHA == state.get('frozenTestSHA256'), 'Original frozen N changed')
    return state

def check_review_input(value):
    need(isinstance(value, dict) and value.get('validationRecordID') == VALIDATION
         and value.get('stage') == 'plan' and value.get('profile') == 'plan'
         and value.get('tier') == 'standard' and isinstance(value.get('workCard'), str)
         and sha(value['workCard'].encode()) == CARD_SHA, 'Exact original Standard review input required')

def recovery_request(input_raw):
    value = json.loads(input_raw)
    check_review_input(value)
    text = (
        'Technical recovery of the same V11 Standard plan review after the source Actions host '
        '46870857460/143434617692 attempt 2 reached its lifetime limit. The final checkpoint '
        + CHECKPOINT + ' preserved this parent at event 7574. The prior maestro_request_review '
        'call ' + CALL_ID + ' had no Tool.Success, Tool.Failed or review receipt at that checkpoint. '
        'The runtime will handle the interrupted tool through its normal new-turn semantics. '
        'Continue in this original Session. Keep the existing plan, context, VALID, work card, '
        'execution intent, permission policy, reviewer scopes and historical evidence unchanged. '
        'Use the same review identity; let the native review orchestrator reuse its entry and '
        'reexecute the hunts needed to rebuild its internal state. Do not manually drive reviewer '
        'children or construct a review verdict. This technical recovery input is not an owner '
        'approval, an execution grant or a request to start a Task. After the tool returns, report '
        'its actual result and stop this turn.\n\n'
        'Call maestro_request_review with this exact JSON object unchanged:\n'
        + input_raw.decode()
    )
    return {'prompt': {'text': text}, 'delivery': 'queue', 'resume': True}

def validate_request(body, input_raw):
    need(body == recovery_request(input_raw), 'Recovery request differs from its reviewed construction')
    need(set(body) == {'prompt', 'delivery', 'resume'} and set(body['prompt']) == {'text'},
         'Recovery input cannot add native authority fields')

def verify_original_call(db, review_input, *, require_source_head):
    head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (SID,)).fetchone()[0]
    need(type(head) is int and (head == SOURCE_HEAD if require_source_head else head >= SOURCE_HEAD),
         'Original parent boundary changed')
    row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?',
                     (SID, CALL_EVENT)).fetchone()
    need(row is not None and row[:2] == (7572, 'session.next.tool.called.1')
         and sha(row[2].encode()) == CALL_DATA_SHA, 'Original interrupted review call changed')
    data = json.loads(row[2])
    need(data.get('tool') == 'maestro_request_review' and data.get('callID') == CALL_ID
         and data.get('assistantMessageID') == ASSISTANT_MESSAGE and data.get('input') == review_input, 'Original native review input differs')
    check_review_input(review_input)
    outcomes = db.execute(
        "SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND json_extract(data,'$.callID')=? "
        "AND json_extract(data,'$.assistantMessageID')=? AND type IN ('session.next.tool.success.1','session.next.tool.failed.1','session.next.tool.failure.1') ORDER BY seq",
        (SID, CALL_ID, ASSISTANT_MESSAGE)).fetchall()
    reviews = db.execute(
        "SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND type LIKE 'maestro.review.received.%' "
        "AND json_extract(data,'$.validationRecordID')=? ORDER BY seq", (SID, VALIDATION)).fetchall()
    if require_source_head:
        need(not outcomes and not reviews, 'Interrupted call already has a native outcome; reconcile without another recovery input')
        need(db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,),
             'A native input is already pending')
        need(db.execute("SELECT COUNT(*) FROM event WHERE aggregate_id=? AND seq>? AND type='session.next.tool.called.1' "
                        "AND json_extract(data,'$.tool')='task'", (SID, AFTER_SEQUENCE)).fetchone() == (0,),
             'A Task already began in V11')
        need(db.execute("SELECT COUNT(*) FROM event WHERE aggregate_id=? AND seq>? AND type='maestro.approval.presented.1'",
                        (SID, AFTER_SEQUENCE)).fetchone() == (0,), 'Presentation already exists')
    return {'parentHead': head, 'originalCallOutcomes': [
        {'id': r[0], 'seq': r[1], 'type': r[2], 'data': json.loads(r[3])} for r in outcomes],
        'reviewReceipts': [{'id': r[0], 'seq': r[1], 'type': r[2], 'data': json.loads(r[3])} for r in reviews]}

def verify_preserved_prefixes(db, binding):
    """Allow real new events after the checkpoint; never rewrite a restored prefix."""
    observed = []
    for expected in binding['boundary']['sessions']:
        rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq',
                          (expected['id'], expected['head'])).fetchall()
        h = hashlib.sha256()
        for row in rows:
            h.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
        need(rows and len(rows) == expected['eventCount'] and rows[-1][0] == expected['headEventID']
             and rows[-1][1] == expected['head'] and rows[-1][4] == expected['sealHash']
             and h.hexdigest() == expected['rawEventsSHA256'], 'Restored native event prefix changed')
        observed.append({'sessionID': expected['id'], 'sourceHead': expected['head'], 'rawEventsSHA256': h.hexdigest()})
    historical = {
        'ses_maestro_dispatch_14d96c8159328216204d35704bd7a4622ddecefe3bb16c0cbb80eff8fedc0e78': 20,
        'ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f': 38,
        'ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744': 125}
    for sid, head in historical.items():
        need(db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone() == (head,),
             'Historical dispatch Session advanced')
    policy = binding['currentPolicy']
    row = db.execute('SELECT permission FROM session WHERE id=?', (SID,)).fetchone()
    need(row is not None and json.loads(row[0]) == policy['rules'], 'Source parent policy changed')
    latest = db.execute("SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND type='session.next.permission.changed.1' ORDER BY seq DESC LIMIT 1",
                        (SID,)).fetchone()
    pin = policy['event']
    need(latest is not None and latest[:3] == (pin['id'], pin['seq'], pin['type'])
         and sha(latest[3].encode()) == pin['rawDataSHA256'], 'Source permission event changed')
    return observed

def check_three_provenances(host, state):
    need(isinstance(host, dict) and set(host) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'}
         and all(type(host[k]) is int and host[k] > 0 for k in ('runID','jobID','attempt'))
         and host['runID'] not in (46773168140, 46811122274, 46860061545, 46870857460)
         and re.fullmatch('[a-f0-9]{40}', host['workflowSource'] or '')
         and host['branch'] == 'sol-v10-transport', 'A distinct actual r13 execution host is required')
    need(tuple(state.get(k) for k in ('hostRun','hostJob','hostAttempt')) ==
         tuple(SOURCE_HOST[k] for k in ('runID','jobID','attempt')), 'Preparation/C6 source host changed')
    return {'executionHost': dict(host), 'v11SourceHost': dict(SOURCE_HOST),
            'runtimeDeltaSourceHost': dict(DELTA_SOURCE_HOST), 'historicalEvidenceRelabeled': False}

def compose_evidence(common, adapt_delta, historical_delta, readable_preflight, c6_readable, host, state):
    """Compose reviewed sources with explicit current transport; no blanket substitutions."""
    check_three_provenances(host, state)
    return (
        common + '\n_r11_execution_host = ' + repr(host)
        + '\n_r11_source_host = ' + repr(DELTA_SOURCE_HOST)
        + "\n_r11_historical_directory = '/home/runner/work/_temp/sol-native-recovery/operator/native-v11-historical'\n"
        + adapt_delta(historical_delta)
        + '\nruntime_delta_observation = runtime_delta_readback(' + repr(state['runtimeDeltaEvidence']) + ')\n'
        + readable_preflight(state['readableEvidence']) + '\n' + c6_readable + '\n'
    )
