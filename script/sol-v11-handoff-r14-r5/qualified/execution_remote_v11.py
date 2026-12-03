"""Definitions executed only by the root's qualified transport on Actions Linux.

The transport supplies the frozen constants, payload, read-only database helpers,
and the qualified V11 guard loader. Importing this file performs no operation.
"""


def one(items, label):
    need(len(items) == 1, 'Expected one actual ' + label)
    return items[0]


def event_rows(db, after):
    result = []
    for identity, seq, kind, raw in db.execute(
            'SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>? ORDER BY seq', (sid, after)):
        result.append({'id': identity, 'seq': seq, 'type': kind, 'data': _v11_q.parse(raw),
                       'rawDataSHA256': hashlib.sha256(raw.encode()).hexdigest()})
    return result


def event_pin(item):
    return {k: item[k] for k in ('id', 'seq', 'type', 'rawDataSHA256')}


def execution_preservation():
    need(sys.platform == 'linux', 'Actual Actions Linux host required')
    state = payload['executionState']
    need(state['sessionID'] == sid == SID and state['projectID'] == PROJECT
         and state['intentSHA256'] == INTENT_SHA and payload['ownerApprovalSHA256'] == OWNER_SHA,
         'Current owner/scope binding differs')
    _v11_q.check_host(_v11_bundle)
    _v11_permissions.preserved_files(_v11_q, _v11_bundle, _v11_boundary, payload['activeReviewGuard'])
    wanted = _v11_permissions.rules(_v11_q, True)
    need(_v11_q.get_data('/api/session/' + sid + '/permission-rules') == wanted, 'Current thirteen rules differ')
    with database() as db:
        _v11_permissions.preserved_records(_v11_q, db, _v11_boundary)
        _v11_permissions.verify_active_review_record(_v11_q, db, payload['activeReviewGuard'], state['planRevisionID'])
        need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1",
                        (sid,)).fetchone() == (state['planRevisionID'],), 'Current V11 plan superseded')
        _v11_q.permission_state(db, wanted)
        for name, saved in payload['records'].items():
            row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?', (sid, saved['id'])).fetchone()
            need(row is not None and row[:2] == (saved['seq'], saved['type']) and json.loads(row[2]) == saved['data'],
                 'Bound actual native record differs: ' + name)
    # Deliberately no current case diff/index/arm absence check after owner reply:
    # the native runtime may already be executing the authorized V11 Task.
    return _v11_q.custody()


def expected_task(grant_id):
    state = payload['executionState']
    prompt = payload['input']['intent']['prompt']
    need(len(prompt.encode()) == INTENT_BYTES and hashlib.sha256(prompt.encode()).hexdigest() == INTENT_SHA
         and hashlib.sha256(('backend\0' + prompt + '\0').encode()).hexdigest() == INTENT_HASH,
         'Exact V11 intent differs')
    return {'description': LABEL, 'prompt': prompt, 'subagent_type': 'backend', 'authorizationID': grant_id,
            'workflow': {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1',
                         'planRevisionID': state['planRevisionID'], 'parameters': dict(PARAMETERS)},
            'writePaths': list(WRITE_PATHS)}


def native_authority(db, rows):
    state = payload['executionState']
    presentation = payload['records']['native-presentation.json']
    pd = presentation['data']
    admissions = [e for e in rows if e['type'] == 'session.next.prompt.admitted.1']
    if not admissions:
        return None
    owner = admissions[0]
    need(owner['seq'] > payload['ownerExpectedSequence'] and owner['data'].get('prompt') == {'text': 'aprovo'}
         and owner['data'].get('delivery') == 'queue', 'First admitted input is not the delegated owner reply')
    parent = db.execute('SELECT seq FROM session_message WHERE session_id=? AND id=?',
                        (sid, pd['assistantMessageID'])).fetchone()
    need(parent is not None, 'Actual presentation assistant message absent')
    replies = list(db.execute("SELECT id,type,data,seq FROM session_message WHERE session_id=? AND seq>? AND type IN ('user','synthetic') ORDER BY seq",
                              (sid, parent[0])))
    if not replies:
        return None
    message_id, message_type, message_raw, message_seq = replies[0]
    message = json.loads(message_raw)
    need(message_type == 'user' and message.get('text') == 'aprovo', 'First real reply is not the delegated approval word')
    need(owner['data'].get('messageID') == message_id and owner['seq'] < message_seq,
         'Owner admission does not bind the actual first user message')
    decisions = [e for e in rows if e['type'] == 'maestro.approval.decided.1']
    grants = [e for e in rows if e['type'] == 'maestro.authorization.granted.1']
    need(len(decisions) <= 1 and len(grants) <= 1, 'Multiple fresh decisions or authorizations require reconciliation')
    if not decisions:
        need(not grants, 'Grant without matching actual owner decision')
        return None
    decision = decisions[0]; d = decision['data']
    need(d.get('sessionID') == sid and d.get('projectID') == PROJECT and d.get('memberID') == 'maestro'
         and d.get('presentationID') == pd['id'] and d.get('presentationMessageID') == pd['assistantMessageID']
         and d.get('approvalMessageID') == message_id and d.get('outcome') == 'APPROVED'
         and d.get('methodVersion') == pd['methodVersion'] == 'owner-execution-sol-native-scope-v1',
         'Actual approval decision does not bind this first owner reply/presentation')
    for key in ('planRevisionID', 'validationRecordID', 'revisionHash', 'validationHash', 'contextHash', 'policyHash', 'taskHash'):
        need(d.get(key) == pd[key], 'Decision presentation binding differs: ' + key)
    need(decision['id'] == 'evt_maestro_approval_decision_' + hashlib.sha256(
         '\0'.join((sid, message_id, d['methodVersion'])).encode()).hexdigest(), 'Native decision identity differs')
    need(message_seq < decision['seq'], 'Actual owner message must precede native decision')
    if not grants:
        return None
    grant = grants[0]; g = grant['data']
    need(grant['id'] != OLD_GRANT and grant['id'] == 'evt_maestro_authorization_' + hashlib.sha256(
         '\0'.join((sid, payload['validationRecordID'], message_id)).encode()).hexdigest(), 'Fresh grant identity differs')
    need(g.get('sessionID') == sid and g.get('projectID') == PROJECT and g.get('approvalMessageID') == message_id
         and g.get('validationRecordID') == payload['validationRecordID'] and g.get('workCardHash') == state['workCardHash']
         and g.get('routedMemberID') == 'backend' and g.get('reviewerID') == 'lucy'
         and g.get('taskIntentHash') == INTENT_HASH and g.get('methodVersion') == 'authorization-v1'
         and decision['seq'] < grant['seq'], 'Fresh native grant does not bind current V11 approval/intent')
    return {'ownerAdmission': owner, 'decision': decision, 'authorization': grant,
            'approvalMessageID': message_id, 'approvalMessageSHA256': hashlib.sha256(message_raw.encode()).hexdigest(),
            'replyCount': len(replies), 'ownerMessageSequence': message_seq}


def dispatch_observe():
    custody = execution_preservation()
    active = active_sessions()
    state = payload['executionState']
    with database() as db:
        rows = event_rows(db, payload['ownerExpectedSequence'])
        parent_head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        authority = native_authority(db, rows)
        result = {'schema': 'sol-v11-execution-progress-observation', 'executionHost': HOST, 'sessionID': sid,
                  'planRevisionID': state['planRevisionID'], 'contextRecordID': state['contextRecordID'],
                  'validationRecordID': payload['validationRecordID'], 'workCardHash': state['workCardHash'],
                  'intentSHA256': INTENT_SHA, 'taskIntentHash': INTENT_HASH,
                  'parentHead': parent_head, 'active': active, 'pendingInputs': pending,
                  'preparationSHA256': payload['ownerPreparationSHA256'],
                  'operatorSourceSHA256': payload['operatorSourceSHA256'], 'ownerApprovalSHA256': OWNER_SHA,
                  'observedAt': observed_at(), 'custody': custody, 'readOnly': True, 'postAttempted': False,
                  'historicalRecordsPreserved': True, 'historicalFilesPreserved': True,
                  'nativeAuthorityFabricated': False, 'automaticRetryPermitted': False,
                  'authority': authority, 'state': 'running' if active or pending else 'owner-authority-not-observed',
                  'evidence': [], 'taskCalls': [], 'reservations': [], 'armFacts': [], 'armCalls': []}
        if authority is not None:
            grant = authority['authorization']; grant_id = grant['id']
            task = expected_task(grant_id)
            child = 'ses_maestro_dispatch_' + hashlib.sha256(grant_id.encode()).hexdigest()
            task_calls = [e for e in rows if e['type'] == 'session.next.tool.called.1' and e['data'].get('tool') == 'task']
            reservations = [e for e in rows if e['type'].startswith('maestro.dispatch.reserved.')]
            arm_calls = [e for e in rows if e['type'] == 'session.next.tool.called.1'
                         and e['data'].get('tool') == 'maestro_arsenal_execute'
                         and isinstance(e['data'].get('input'), dict) and e['data']['input'].get('name') == 'relay-arm'
                         and isinstance(e['data']['input'].get('arguments'), dict)
                         and e['data']['input']['arguments'].get('action') == 'arm']
            arm_facts = []
            for e in rows:
                fact = e['data'].get('structured', {}).get('nativeArsenal', {}) if isinstance(e['data'].get('structured'), dict) else {}
                if e['type'] == 'session.next.tool.progress.1' and fact.get('kind') == 'completion-arm':
                    need(fact.get('source') == 'native-host' and fact.get('token') == TOKEN
                         and fact.get('projectID') == PROJECT and fact.get('directory') == CASE_DIR,
                         'An unexpected arm fact exists after the V11 owner reply')
                    arm_facts.append(e)
            need(len(task_calls) <= 1 and len(reservations) <= 1 and len(arm_facts) <= 1 and len(arm_calls) <= 1,
                 'Multiple fresh dispatches/arms require reconciliation')
            for call in task_calls:
                actual = call['data'].get('input')
                need(isinstance(actual, dict) and set(actual) == set(task)
                     and isinstance(actual.get('description'), str) and actual['description'].strip()
                     and actual == dict(task, description=actual['description']),
                     'Actual native Task differs from the six approved fields')
            need(all(e['data'].get('authorizationID') == grant_id and e['data'].get('childSessionID') == child
                     and e['data'].get('sessionID') == sid and e['data'].get('projectID') == PROJECT
                     and e['data'].get('taskIntentHash') == INTENT_HASH and e['data'].get('routedMemberID') == 'backend'
                     for e in reservations), 'Actual reservation differs from the V11 grant')
            child_row = db.execute('SELECT project_id,parent_id,directory FROM session WHERE id=?', (child,)).fetchone()
            if child_row is not None:
                need(child_row == (PROJECT, sid, CASE_DIR), 'Actual child placement differs')
            child_head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (child,)).fetchone()[0]
            result.update(authorizationID=grant_id, executionSessionID=child, token=TOKEN, childHead=child_head,
                          taskCalls=[event_pin(e) for e in task_calls], reservations=[event_pin(e) for e in reservations],
                          armFacts=[event_pin(e) for e in arm_facts], armCalls=[event_pin(e) for e in arm_calls],
                          evidence=[event_pin(authority[k]) for k in ('ownerAdmission', 'decision', 'authorization')])
            if not task_calls and not reservations and not arm_facts and not arm_calls and child_row is None:
                result['state'] = 'running' if active or pending else 'grant-idle-no-dispatch-observed'
            elif len(task_calls) == len(reservations) == len(arm_facts) == len(arm_calls) == 1 and child_row is not None:
                task_call, reservation, arm_fact = task_calls[0], reservations[0], arm_facts[0]
                arm_call = one([e for e in rows if e['type'] == 'session.next.tool.called.1'
                                and e['data'].get('callID') == arm_fact['data'].get('callID')], 'native arm call')
                need(arm_call == arm_calls[0] and arm_call['data'].get('tool') == 'maestro_arsenal_execute'
                     and arm_call['data'].get('input') == ARM_INPUT, 'Actual arm input differs')
                arm_success = one([e for e in rows if e['type'] == 'session.next.tool.success.1'
                                   and e['data'].get('callID') == arm_call['data']['callID']], 'successful native arm result')
                need(grant['seq'] < arm_call['seq'] < arm_fact['seq'] < arm_success['seq'] < task_call['seq'] < reservation['seq'],
                     'Actual grant/arm/Task/reservation ordering differs')
                need(reservation['type'] == 'maestro.dispatch.reserved.2'
                     and reservation['id'] == 'evt_maestro_dispatch_' + hashlib.sha256(grant_id.encode()).hexdigest(),
                     'Native reservation identity differs')
                result.update(schema='sol-v11-first-dispatch-observation', state='first-dispatch-observed',
                              taskCallEventID=task_call['id'], reservationID=reservation['id'],
                              taskInput=task_call['data']['input'],
                              taskInputSHA256=hashlib.sha256(json.dumps(task_call['data']['input'], ensure_ascii=False,
                                  sort_keys=True, allow_nan=False, separators=(',', ':')).encode()).hexdigest(),
                              taskInputEncoding='canonical-json-sorted-keys-utf8')
                result['evidence'] += [event_pin(e) for e in (arm_call, arm_fact, arm_success, task_call, reservation)]
            else:
                result['state'] = 'running' if active or pending else 'partial-dispatch-requires-reconciliation'
        result['nativeFailures'] = [event_pin(e) for e in rows if e['type'] in
                                    ('session.next.tool.failed.1', 'session.next.step.failed.2')]
    with database() as db:
        stable = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone() == (parent_head,)
    result['snapshotStable'] = stable
    if not stable:
        result.update(schema='sol-v11-execution-progress-observation', state='running-snapshot-advanced')
    for name in ('attempt', 'result'):
        path = root / ('operator/tutubom-delegated-owner-v11-' + name + '.json')
        if path.exists() or path.is_symlink():
            raw, mode = _v11_q.regular(path)
            value = _v11_q.parse(raw)
            need(value.get('preparedSHA256') == payload['ownerPreparationSHA256'], 'Owner attempt belongs to another preparation')
            result['owner' + name.title()] = {'file': _v11_q.descriptor(path, raw, mode), 'state': value.get('state'),
                                             'nativeInputSubmitted': value.get('nativeInputSubmitted')}
    return result


def dispatch_boundary():
    state = payload['executionState']
    before = v11_preflight()
    observed = dispatch_observe()
    need(observed['snapshotStable'] is True and observed['parentHead'] == payload['expectedSequence']
         and observed['state'] == 'grant-idle-no-dispatch-observed'
         and observed['authority']['replyCount'] == 1, 'Dispatch is not an unused idle native grant boundary')
    need(observed['authorizationID'] == payload['task']['authorizationID']
         and payload['task'] == expected_task(observed['authorizationID']), 'Prepared fresh Task differs')
    with database() as db:
        need(db.execute("SELECT count(*) FROM event WHERE type LIKE 'maestro.dispatch.reserved.%' AND json_extract(data,'$.authorizationID')=?",
                        (observed['authorizationID'],)).fetchone() == (0,), 'Fresh grant already reserved')
        need(db.execute('SELECT count(*) FROM event WHERE aggregate_id=?', (observed['executionSessionID'],)).fetchone() == (0,),
             'Fresh child events already exist')
    return before, observed


def dispatch_once():
    need(payload['mode'] in ('inspect', 'apply'), 'Unknown first dispatch mode')
    operator = root / 'operator'
    marker = operator / 'tutubom-first-task-v11-attempt.json'
    result_path = operator / 'tutubom-first-task-v11-result.json'
    need(not marker.exists() and not marker.is_symlink() and not result_path.exists() and not result_path.is_symlink(),
         'First dispatch already attempted; observe without resubmitting')
    before, observed = dispatch_boundary()
    # C6 remains bound to the current approved plan before any new arm/Task exists.
    report_readback(payload['executionState'])
    before, observed = dispatch_boundary()
    raw = base64.b64decode(payload['requestB64'], validate=True)
    need(hashlib.sha256(raw).hexdigest() == payload['requestSHA256']
         and json.loads(raw) == payload['dispatchRequest'], 'Prepared first dispatch request differs')
    meta = {'schema': 'sol-v11-first-task-admission', 'executionHost': HOST, 'sessionID': sid,
            'state': 'inspected', 'beforeSequence': payload['expectedSequence'], 'before': before,
            'ownerPreparationSHA256': payload['ownerPreparationSHA256'],
            'preparationSHA256': payload['preparationSHA256'], 'operatorSourceSHA256': payload['operatorSourceSHA256'],
            'requestSHA256': payload['requestSHA256'], 'authorizationID': observed['authorizationID'],
            'executionSessionID': observed['executionSessionID'], 'token': TOKEN,
            'postAttempted': False, 'nativeInputSubmitted': False, 'automaticRetryPermitted': False}
    if payload['mode'] == 'inspect':
        return meta
    meta.update(state='attempted', attemptedAt=observed_at(), inspectionSHA256=payload['inspectionSHA256'])
    _v11_q.write_once(marker, _v11_q.encode(meta))
    result = dict(meta, state='response-uncertain')
    try:
        dispatch_boundary()
        _v11_q.custody()
        result.update(postAttempted=True, nativeInputSubmitted=None)
        status, response, value = _v11_q.api('/api/session/' + sid + '/prompt', raw)
        _v11_q.write_once(operator / 'tutubom-first-task-v11-response.private.json', response)
        admitted = value.get('data') if isinstance(value, dict) else None
        need(status in (200, 202) and isinstance(admitted, dict) and admitted.get('sessionID') == sid
             and isinstance(admitted.get('id'), str) and admitted['id']
             and admitted.get('prompt') == payload['dispatchRequest']['prompt'] and admitted.get('delivery') == 'queue'
             and type(admitted.get('admittedSeq')) is int and admitted['admittedSeq'] > payload['expectedSequence'],
             'Native prompt outcome requires reconciliation')
        result.update(state='native-input-admitted', nativeInputSubmitted=True, inputID=admitted['id'],
                      admittedSequence=admitted['admittedSeq'], responseSHA256=hashlib.sha256(response).hexdigest())
    except BaseException as error:
        result['errorType'] = type(error).__name__
    _v11_q.write_once(result_path, _v11_q.encode(result))
    return result
