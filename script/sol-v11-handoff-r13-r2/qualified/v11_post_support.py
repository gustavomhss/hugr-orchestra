"""Post-dispatch V11 preservation and exact first-Task binding; no work on import."""
import base64
import hashlib
import json
from pathlib import Path
import re

from v11_plan_support import (SID, PROJECT, HOST, RUNTIME, INTENT_SHA, INTENT_BYTES,
    SOURCE_CARD_SHA, ROOT, checked_current_bindings, review_guard, guard_payload, need, sha)

TOKEN = 'arm-8c5fdaa34bd75d22f966839ebe46f64e'
TASK_INTENT_HASH = 'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26'
CARD = 'sol-native-scope-recovery-v11'


def checked_dispatch_observation(raw, expected_sha, state):
    checked_current_bindings(state)
    need(sha(raw) == expected_sha, 'Actual first-dispatch observation bytes differ')
    value = json.loads(raw)
    need(value.get('schema') == 'sol-v11-first-dispatch-observation' and value.get('executionHost') == HOST,
         'No actual V11 first-dispatch observation for this host')
    for key, expected in (('sessionID', SID), ('planRevisionID', state['planRevisionID']),
                          ('contextRecordID', state['contextRecordID']), ('validationRecordID', state['validationRecordID']),
                          ('workCardHash', state['workCardHash']), ('intentSHA256', INTENT_SHA),
                          ('taskIntentHash', TASK_INTENT_HASH), ('token', TOKEN)):
        need(value.get(key) == expected, 'First dispatch binding differs: ' + key)
    need(type(value.get('parentHead')) is int and value['parentHead'] > 7494, 'Actual post-Task head required')
    for key in ('authorizationID', 'executionSessionID', 'taskCallEventID', 'reservationID'):
        need(isinstance(value.get(key), str) and value[key], 'Actual dispatch identifier absent: ' + key)
    derived = sha(value['authorizationID'].encode())
    need(value['executionSessionID'] == 'ses_maestro_dispatch_' + derived and
         value['reservationID'] == 'evt_maestro_dispatch_' + derived, 'Grant-derived native dispatch identity differs')
    for key in ('operatorSourceSHA256', 'preparationSHA256'):
        need(isinstance(value.get(key), str) and re.fullmatch('[a-f0-9]{64}', value[key]), 'Dispatch source/preparation hash absent')
    evidence = value.get('evidence')
    need(isinstance(evidence, list) and len(evidence) >= 3 and len({e['id'] for e in evidence}) == len(evidence) and
         {value[k] for k in ('authorizationID', 'taskCallEventID', 'reservationID')} <= {e['id'] for e in evidence},
         'First-dispatch native evidence roster incomplete')
    for event in evidence:
        need(isinstance(event['id'], str) and type(event['seq']) is int and isinstance(event['type'], str) and
             isinstance(event['rawDataSHA256'], str) and re.fullmatch('[a-f0-9]{64}', event['rawDataSHA256']),
             'Malformed first-dispatch evidence pin')
    return value


def pointer_bytes(state):
    pointer = {'validationRecordID': state['validationRecordID'], 'workCardID': state['workCardID'],
               'workCardHash': state['workCardHash'], 'sourceWorkCardHash': SOURCE_CARD_SHA, 'runtimeRevision': RUNTIME}
    return (json.dumps(pointer, ensure_ascii=False, indent=2) + '\n').encode()


def post_payload(args, state, *, idle_required):
    need(type(idle_required) is bool, 'Explicit post-dispatch idle policy required')
    raw = Path(args.dispatch_observation).read_bytes()
    dispatch = checked_dispatch_observation(raw, args.dispatch_observation_sha256, state)
    value = {**guard_payload(state), 'activeReviewGuard': review_guard(state, pointer_bytes(state)),
             'v11DispatchObservation': dispatch, 'v11DispatchObservationSHA256': sha(raw),
             'v11PostIdleRequired': idle_required}
    if getattr(args, 'expected_head', None) is not None:
        value['expectedSequence'] = args.expected_head
    return value


def checked_held_dispatch(held, state, dispatch=None):
    """Additional V11 binding; the qualified H3 validator owns native hold/index/overlay checks."""
    need(held['workCardID'] == CARD and held['current']['token'] == TOKEN and
         held['authorization']['data']['taskIntentHash'] == TASK_INTENT_HASH and
         held['reservation']['data']['taskIntentHash'] == TASK_INTENT_HASH, 'Held dispatch is not the authorized V11 intent/token')
    original = held['taskCall']['data']['input']
    need(set(original) == {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'} and
         original['subagent_type'] == 'backend' and isinstance(original['description'], str) and bool(original['description']),
         'Original V11 Task must retain exactly its six approved fields and backend seat')
    raw = original['prompt'].encode()
    need(len(raw) == INTENT_BYTES and sha(raw) == INTENT_SHA and
         sha(b'backend\0' + raw + b'\0') == TASK_INTENT_HASH, 'Actual held Task prompt bytes differ')
    need(original['authorizationID'] == held['authorization']['id'] and
         original['writePaths'] == ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'] and
         held['planRevisionID'] == state['planRevisionID'] and held['contextRecordID'] == state['contextRecordID'] and
         held['validationRecordID'] == state['validationRecordID'], 'Held authority/scope binding differs')
    if dispatch is not None:
        for key, actual in (('authorizationID', held['authorization']['id']),
                            ('executionSessionID', held['executionSessionID']), ('token', held['current']['token']),
                            ('taskCallEventID', held['taskCall']['id']), ('reservationID', held['reservation']['id'])):
            need(dispatch[key] == actual, 'Held result is not the observed first V11 Task: ' + key)
    return held


REMOTE_POST_GUARD = r'''
_v11_dispatch = payload['v11DispatchObservation']
_v11_review = payload['activeReviewGuard']
_v11_state = payload['state']
def v11_postflight():
    # Preserve preexisting records/files; the actual H3 reader owns the new Task index and overlay.
    _v11_q.check_host(_v11_bundle)
    _v11_permissions.preserved_files(_v11_q, _v11_bundle, _v11_boundary, _v11_review)
    need(_v11_q.sha(_v11_q.git(_v11_q.CASE, 'show-ref', '--head')) == _v11_q.CASE_REFS_SHA,
         'Preexisting case refs changed')
    source_raw = _v11_q.regular(root / 'operator/native-inputs-v11/preparation-state.json')[0]
    original = _v11_q.parse(source_raw)
    need(_v11_state == {**original, 'validationRecordID': _v11_review['validationID']},
         'Current native preparation was changed in transport')
    need(_v11_state['workCardID'] == 'sol-native-scope-recovery-v11' and
         _v11_state['intentSHA256'] == 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80',
         'Post-dispatch state is not V11')
    need(_v11_q.sha(_v11_q.regular(root / 'operator/native-inputs-v11/work-card.txt')[0]) == _v11_state['workCardHash'],
         'Current prepared card bytes changed')
    intent = _v11_q.regular(root / 'operator/native-inputs-v11/execution-intent.txt')[0]
    need(len(intent) == 23842 and _v11_q.sha(intent) == _v11_state['intentSHA256'], 'Frozen V11 intent changed')
    need(_v11_q.sha(_v11_q.regular(root / 'operator/native-inputs-v11/frozen-test.ts')[0]) == _v11_state['frozenTestSHA256'],
         'Frozen N bytes changed')
    wanted = _v11_permissions.rules(_v11_q, True)
    need(_v11_q.get_data('/api/session/' + sid + '/permission-rules') == wanted, 'Approved thirteen rules changed')
    with _v11_q.database() as db:
        _v11_permissions.preserved_records(_v11_q, db, _v11_boundary)
        _v11_permissions.verify_active_review_record(_v11_q, db, _v11_review, _v11_state['planRevisionID'])
        _v11_q.permission_state(db, wanted)
        need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1",
                        (sid,)).fetchone() == (_v11_state['planRevisionID'],), 'Current V11 plan superseded')
        head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
        need(type(head) is int and head >= _v11_dispatch['parentHead'], 'Observed first-dispatch boundary absent')
        if 'expectedSequence' in payload:
            need(head == payload['expectedSequence'], 'Actual post-dispatch head differs')
        for event in _v11_dispatch['evidence']:
            row = db.execute('SELECT seq,type,data FROM event WHERE id=?', (event['id'],)).fetchone()
            need(row is not None and row[:2] == (event['seq'], event['type']) and
                 _v11_q.sha(row[2].encode()) == event['rawDataSHA256'], 'First-dispatch native evidence changed')
        if payload['v11PostIdleRequired']:
            need(db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,), 'Pending native input')
            need(db.execute('SELECT COUNT(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,) and
                 db.execute("SELECT COUNT(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,), 'Scheduler active')
    if payload['v11PostIdleRequired']:
        need(_v11_q.get_data('/api/session/active') == {}, 'Runtime active for bounded post-dispatch operation')
    report_readback(_v11_state)
    _v11_q.custody()
    return head

def v11_held_dispatch_readback(value):
    d = payload['v11DispatchObservation']
    need(value['workCardID'] == 'sol-native-scope-recovery-v11' and
         value['current']['token'] == d['token'] == 'arm-8c5fdaa34bd75d22f966839ebe46f64e', 'Wrong V11 held token/card')
    for key, actual in (('authorizationID', value['authorization']['id']), ('executionSessionID', value['executionSessionID']),
                        ('taskCallEventID', value['taskCall']['id']), ('reservationID', value['reservation']['id'])):
        need(d[key] == actual, 'Held result is not the observed first V11 dispatch')
    for name in ('authorization', 'reservation'):
        need(value[name]['data']['taskIntentHash'] == d['taskIntentHash'] ==
             'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26', 'Native V11 intent hash differs')
    original = value['taskCall']['data']['input']
    need(set(original) == {'description','prompt','subagent_type','authorizationID','workflow','writePaths'} and
         original['subagent_type'] == 'backend' and original['authorizationID'] == d['authorizationID'] and
         original['writePaths'] == ['packages/tui/src/util/error.ts','packages/tui/test/util/error.test.ts'],
         'Original first Task fields or scope changed')
    intent = original['prompt'].encode()
    need(len(intent) == 23842 and hashlib.sha256(intent).hexdigest() ==
         'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80' and
         hashlib.sha256(b'backend\0' + intent + b'\0').hexdigest() == d['taskIntentHash'], 'Full V11 prompt bytes differ')
    return value
v11_postflight()
'''
