"""Remote source only; importing this module performs no host operation."""

REMOTE = r'''
def _tc_equal_event(actual, expected):
    return all(actual.get(key) == expected.get(key) for key in ('id', 'seq', 'type', 'data'))

def _tc_code(db):
    expected = payload['codeReceipt']
    actual = _hc_row(db, expected['id'], aggregate=sid)
    need(_tc_equal_event(actual, expected), 'Actual code APPROVE record changed')
    matching = [event for event in _hc_events(db, sid, ['maestro.review.received.2'])
                if event['data'].get('stage') == 'code'
                and event['data'].get('validationRecordID') == payload['state']['validationRecordID']]
    need(len(matching) == 1 and matching[0]['id'] == actual['id']
         and actual['data']['verdict'] == 'APPROVE', 'Current native code APPROVE is absent or ambiguous')
    return actual

def _tc_immutable(db):
    held = payload['held']
    names = ('hold', 'workflowBound', 'taskBound', 'reservation', 'authorization', 'validation',
             'planReview', 'plan', 'context', 'indexPinned', 'taskCall', 'taskOutcome')
    observed = {}
    for name in names:
        expected = held[name]
        actual = _hc_row(db, expected['id'], expected['type'], expected['aggregateID'])
        need(actual == expected, 'Original native event changed: ' + name)
        observed[name] = actual
    observed['codeReview'] = _tc_code(db)
    reply = held['originalReply']
    row = db.execute('SELECT id,type,seq,data FROM session_message WHERE session_id=? AND id=?',
                     (held['executionSessionID'], reply['message']['id'])).fetchone()
    need(row is not None, 'Original held reply disappeared')
    current = {'seq': row[2], 'message': {**json.loads(row[3]), 'id': row[0], 'type': row[1]}}
    need(current == reply, 'Original held reply bytes/fields changed')
    observed['originalReply'] = current
    for expected in held['originalReplyEvents']:
        need(_hc_row(db, expected['id'], expected['type'], expected['aggregateID']) == expected,
             'Original reply event changed')
    return observed

def _tc_sprint():
    held = payload['held']
    arm = pathlib.Path(held['arm']['directory'])
    need(arm.is_absolute() and arm.resolve(strict=True) == arm
         and arm == root/'data/orchestra/relay'/payload['state']['projectID']/'arms'/held['workflowBound']['data']['token'],
         'Original workflow arm placement differs')
    raw, info = _hc_read(arm/'sprint.json')
    original = next(item for item in held['arm']['files'] if item['path'] == str(arm/'sprint.json'))
    need(info == original, 'Materialized original Sprint bytes or identity changed')
    sprint = json.loads(raw)
    need(sprint.get('retry_budget') == 0, 'Original zero retry budget changed')
    return arm, sprint, info

def _tc_custody():
    ack_raw, _ = _hc_read(root/'checkpoint-ack.json', 1048576)
    baseline_raw, _ = _hc_read(root/'baseline-accepted.json', 1048576)
    ack, baseline = json.loads(ack_raw), json.loads(baseline_raw)
    need(ack.get('operatorFilesDurable') is True
         and isinstance(ack.get('checkpointID'), str) and re.fullmatch(r'[a-f0-9]{32}', ack['checkpointID'])
         and isinstance(ack.get('ciphertextSHA256'), str) and re.fullmatch(r'[a-f0-9]{64}', ack['ciphertextSHA256'])
         and type(ack.get('ciphertextBytes')) is int and ack['ciphertextBytes'] > 0,
         'Current durable checkpoint ACK is unavailable')
    received = ack.get('receivedAt')
    need(type(received) in (int, float), 'Checkpoint ACK timestamp is unavailable')
    age = datetime.datetime.now(datetime.timezone.utc).timestamp() - received
    need(0 <= age <= 900, 'Checkpoint ACK is stale or future-dated')
    need(isinstance(baseline.get('artifactID'), str) and re.fullmatch(r'[1-9][0-9]*', baseline['artifactID'])
         and isinstance(baseline.get('artifactDigest'), str) and re.fullmatch(r'[a-f0-9]{64}', baseline['artifactDigest']),
         'Accepted baseline provenance is unavailable')
    return {'checkpointID': ack['checkpointID'], 'ciphertextSHA256': ack['ciphertextSHA256'],
            'ciphertextBytes': ack['ciphertextBytes'], 'operatorFilesDurable': True,
            'receivedAt': received, 'ageSeconds': age, 'baselineArtifactID': baseline['artifactID'],
            'baselineArtifactDigest': baseline['artifactDigest']}

def _tc_idle():
    need(job_checked and (root/'runtime-ready').is_file() and not (root/'runtime-ready').is_symlink(),
         'Current runtime/job is not ready')
    need(active_sessions() == {}, 'Native runtime is active')
    with database() as db:
        head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
        need(head == payload['expectedSequence'], 'Original Session advanced after the supplied boundary')
        need(db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0] == 0,
             'A native input is still pending')
        _tc_immutable(db)
        held = payload['held']
        calls = [event for event in events_after(db, sid, held['taskOutcome']['seq'])
                 if event['type'] == 'session.next.tool.called.1' and event['data'].get('tool') == 'task'
                 and (event['data'].get('input', {}).get('authorizationID') == held['authorization']['id']
                      or event['data'].get('input', {}).get('task_id') in (held['taskID'], held['executionSessionID']))]
        need(not calls, 'This held Task already received a continuation call; reconcile without resubmitting')
    _tc_sprint()
    return head

def continuation_admit():
    state, held, publication = payload['state'], payload['held'], payload['publication']
    operator = root/'operator'
    need(payload['markerFile'] == 'recovery-v11-task-continuation-admission.json', 'Unexpected continuation marker')
    marker = operator/payload['markerFile']
    need(not marker.exists() and not marker.is_symlink(), 'Continuation was already attempted; observe without resubmitting')
    _tc_idle()
    _tc_custody()
    report = report_readback(state)
    raw = base64.b64decode(payload['requestB64'], validate=True)
    need(hashlib.sha256(raw).hexdigest() == payload['requestSHA256'], 'Continuation request hash differs')
    body = json.loads(raw)
    need(body['delivery'] == 'queue' and body['resume'] is True and isinstance(body['prompt']['text'], str),
         'Unexpected native continuation delivery')
    original = held['taskCall']['data']['input']
    value = payload['input']
    need(value.get('task_id') == held['taskID'] and
         {key: item for key, item in value.items() if key != 'task_id'} ==
         {key: item for key, item in original.items() if key != 'task_id'}, 'Original Task input values changed')
    intent = '\0'.join((value['subagent_type'], value['prompt'], value.get('model') or ''))
    need(hashlib.sha256(intent.encode()).hexdigest() == held['authorization']['data']['taskIntentHash'],
         'Original authorized intent bytes changed')
    artifact = pathlib.Path(payload['preparation']['nativeArtifactDirectory'])
    need(artifact == operator/'native-task-continuation-v11' and artifact.parent.resolve(strict=True) == artifact.parent,
         'Continuation artifact directory differs')
    if artifact.exists():
        need(artifact.is_dir() and not artifact.is_symlink() and artifact.resolve(strict=True) == artifact,
             'Continuation artifact directory is not canonical')
    else:
        artifact.mkdir(mode=0o700)
    need(set(payload['files']) == set(payload['preparation']['files']) | {'task-continuation-preparation.json'},
         'Continuation staged file roster differs')
    for name, item in payload['files'].items():
        need('/' not in name and name not in ('.', '..'), 'Unexpected continuation file name')
        data = base64.b64decode(item['base64'], validate=True)
        need(len(data) == item['bytes'] and hashlib.sha256(data).hexdigest() == item['sha256'],
             'Prepared continuation file differs: '+name)
        target = artifact/name
        if target.exists() or target.is_symlink():
            prior, _ = _hc_read(target)
            need(prior == data, 'Different existing continuation preparation: '+name)
        else:
            with target.open('xb') as output:
                output.write(data); output.flush(); os.fsync(output.fileno())
    # These are observations, not substitutes for the runtime's own host.current/settlement guards.
    held_candidate_readback()
    fresh_capture = capture_current(payload['publicConfig'], held['artifact'])
    need(fresh_capture == current_c_capture, 'Authenticated C changed before continuation')
    head = _tc_idle()
    custody = _tc_custody()
    meta = {'schema': 'sol-task-continuation-admission-v1', **host_identity(), 'sessionID': sid,
            'phase': 'task-continuation', 'state': 'attempted', 'attemptedAt': observed_at(),
            'beforeSequence': head, 'taskID': held['taskID'], 'executionSessionID': held['executionSessionID'],
            'holdEventID': held['hold']['id'], 'holdChallenge': held['hold']['data']['challenge'],
            'heldReplyID': held['hold']['data']['assistantMessageID'], 'codeReviewID': payload['codeReceipt']['id'],
            'authorizationID': held['authorization']['id'], 'validationRecordID': state['validationRecordID'],
            'workCardHash': state['workCardHash'], 'resultTree': held['artifact']['resultTree'],
            'payloadDigest': publication['payloadDigest'], 'envelopeSHA256': publication['envelopeSHA256'],
            'retryBudget': 0, 'requestSHA256': payload['requestSHA256'],
            'promptSHA256': hashlib.sha256(body['prompt']['text'].encode()).hexdigest(),
            'custody': custody, 'qualificationReport': report}
    with marker.open('x') as output:
        output.write(json.dumps(meta, ensure_ascii=False)+'\n'); output.flush(); os.fsync(output.fileno())
    descriptor = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(descriptor)
    finally: os.close(descriptor)
    try:
        password = (root/'server-password').read_text().strip()
        auth = base64.b64encode(('orchestra:'+password).encode()).decode()
        request = urllib.request.Request('http://127.0.0.1:1456/api/session/'+sid+'/prompt', data=raw,
            headers={'Authorization': 'Basic '+auth, 'Content-Type': 'application/json'}, method='POST')
        with urllib.request.urlopen(request, timeout=60) as response:
            response_raw = response.read()
            meta.update(httpStatus=response.status, state='admitted', response=json.loads(response_raw) if response_raw else None)
    except Exception as error:
        meta.update(state='response-uncertain', errorType=type(error).__name__)
    # Never remove the attempted marker, even if the final readback write is interrupted.
    temporary = marker.with_suffix('.result.tmp')
    with temporary.open('x') as output:
        output.write(json.dumps(meta, ensure_ascii=False)+'\n'); output.flush(); os.fsync(output.fileno())
    os.replace(temporary, marker)
    descriptor = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(descriptor)
    finally: os.close(descriptor)
    print(json.dumps(meta, ensure_ascii=False))

def continuation_observe():
    state, held, publication = payload['state'], payload['held'], payload['publication']
    need(payload['markerFile'] == 'recovery-v11-task-continuation-admission.json', 'Unexpected continuation marker')
    marker_raw, marker_info = _hc_read(root/'operator'/payload['markerFile'], 16777216)
    marker = json.loads(marker_raw)
    need(marker.get('schema') == 'sol-task-continuation-admission-v1' and marker.get('sessionID') == sid
         and marker.get('taskID') == held['taskID'] and marker.get('codeReviewID') == payload['codeReceipt']['id']
         and marker.get('requestSHA256') == payload['requestSHA256'], 'Actual admission marker differs')
    for key, value in host_identity().items():
        need(marker.get(key) == value, 'Admission marker host identity differs: '+key)
    child = held['executionSessionID']
    with database() as db:
        immutable = _tc_immutable(db)
        parent_head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
        child_head = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (child,)).fetchone()[0]
        pending = db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        parent_events = _hc_events(db, sid)
        parent_events = [event for event in parent_events if event['seq'] > marker['beforeSequence']]
        child_events = [event for event in _hc_events(db, child) if event['seq'] > held['observation']['childHead']]
        package_records = [event for event in child_events if event['type'] == 'maestro.task.workflow_package_verified.2']
        rebound = [event for event in child_events if event['type'] == 'maestro.task.workflow_rebound.1']
    arm, sprint, sprint_file = _tc_sprint()
    arm_files_before, arm_raw = _hc_arm_files(arm)
    ledger = [json.loads(line) for line in arm_raw['ledger.jsonl'].decode().splitlines() if line.strip()]
    prefix = held['arm']['ledgerEntries']
    need(ledger[:len(prefix)] == prefix, 'The original native ledger prefix changed')
    new_ledger = ledger[len(prefix):]
    reader_sources = _hc_source_proof(root/'runtime')
    reader_input = {'armsDir': str(arm.parent), **{name: held[name] for name in
                    ('workflowBound', 'hold', 'taskBound', 'reservation', 'authorization', 'validation', 'planReview', 'plan')}}
    reader = subprocess.run(['bun', '--eval', payload['nativeReader']], cwd=root/'runtime',
        input=_hc_json(reader_input), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        env={'PATH': os.environ.get('PATH', '/usr/bin:/bin'), 'BUN_RUNTIME_TRANSPILER_CACHE_PATH': '0'}, timeout=40)
    need(reader.returncode == 0 and 0 < len(reader.stdout) <= 2097152, 'Installed pure currentStep reader failed')
    current = json.loads(reader.stdout)
    need(current['token'] == held['workflowBound']['data']['token']
         and current['binding'] == held['workflowBound']['data']['binding'], 'Current Task/arm binding differs')
    arm_files_after, _ = _hc_arm_files(arm)
    arm_stable = arm_files_before == arm_files_after and ledger and ledger[-1]['seq'] == current['view']['ledgerSeq']
    envelope_raw, envelope_file = _hc_read(pathlib.Path(publication['envelopePath']))
    need(hashlib.sha256(envelope_raw).hexdigest() == publication['envelopeSHA256'], 'Published C envelope bytes changed')
    artifact_equal = (_hc_git(pathlib.Path(payload['caseDirectory']), 'rev-parse', 'HEAD').decode().strip() == held['artifact']['baseSHA']
                      and _hc_git(pathlib.Path(payload['caseDirectory']), 'diff', '--no-ext-diff', '--no-textconv',
                                  '--no-renames', held['artifact']['resultTree'], '--') == b''
                      and _hc_git(pathlib.Path(payload['caseDirectory']), 'ls-files', '--others', '--exclude-standard', '-z') == b'')
    _, index_file = _hc_read(pathlib.Path(held['index']['path']))
    artifact_equal = artifact_equal and index_file['sha256'] == held['index']['sha256']
    candidate_files = []
    for expected in held['files']:
        raw, item = _hc_read(pathlib.Path(expected['absolutePath']), 2097152)
        artifact_equal = artifact_equal and item['sha256'] == expected['sha256'] and item['mode'] == expected['rawMode']
        candidate_files.append(item)
    calls = [event for event in parent_events if event['type'] == 'session.next.tool.called.1'
             and event['data'].get('tool') == 'task']
    exact_calls = [event for event in calls if event['data'].get('input') == payload['input']]
    outcomes = [event for event in parent_events if len(exact_calls) == 1
                and event['data'].get('callID') == exact_calls[0]['data']['callID']
                and event['type'] in ('session.next.tool.success.1', 'session.next.tool.failed.1')]
    task_success = len(outcomes) == 1 and outcomes[0]['type'] == 'session.next.tool.success.1'
    returned = outcomes[0]['data'].get('structured', {}) if task_success else {}
    same_child = (returned.get('sessionID') == returned.get('sessionId') == child
                  and returned.get('parentSessionId') == sid)
    new_worker_turns = [event for event in child_events if event['type'].startswith(
                       ('session.prompted.', 'session.next.step.started.'))]
    dispositions = [entry for entry in new_ledger if entry.get('event') == 'workflow-disposition']
    exact_dispositions = [entry for entry in dispositions if
        entry.get('checkpoint', {}).get('settlement') == {
            'assistantMessageID': held['hold']['data']['assistantMessageID'], 'expected': held['hold']['data']['expected']}]
    checks = [entry for entry in new_ledger if entry.get('event') == 'checklist-item' and entry.get('wp') == 'acceptance.verify']
    required_checks = ['tui-typecheck', 'repo-guards', 'diagnostic-regression-judge', 'package-verification', 'cold-review']
    checks_passed = [entry.get('item') for entry in checks] == required_checks and all(entry.get('verdict') == 'pass' for entry in checks)
    package_matches = []
    for event in package_records:
        data = event['data']
        if (data.get('executionSessionID') == child and data.get('token') == current['token']
                and data.get('assistantMessageID') == held['hold']['data']['assistantMessageID']
                and data.get('expected') == held['hold']['data']['expected']
                and data.get('target') == held['hold']['data']['target']
                and data.get('reviewID') == payload['codeReceipt']['id']
                and data.get('hostedChecksDigest') == publication['payloadDigest']):
            package_matches.append(event)
    active = active_sessions()
    with database() as db:
        stable_db = (db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0] == parent_head
                     and db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (child,)).fetchone()[0] == child_head
                     and db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0] == pending)
    completed = (active == {} and pending == 0 and stable_db and arm_stable and artifact_equal
                 and len(calls) == len(exact_calls) == 1 and task_success and same_child
                 and not new_worker_turns and not rebound and current['view']['state'] == 'complete'
                 and current['view']['attempt'] == held['current']['view']['attempt']
                 and len(dispositions) == len(exact_dispositions) == 1
                 and exact_dispositions[0].get('evaluation', {}).get('outcome') == 'complete'
                 and exact_dispositions[0]['evaluation'].get('failing') == []
                 and checks_passed and len(package_records) == len(package_matches) == 1)
    judges = [entry for entry in checks if entry.get('item') == 'diagnostic-regression-judge']
    parent_terminals = [event for event in parent_events if event['type'] in
                        ('session.next.step.ended.2', 'session.next.step.failed.2')]
    status = ('complete-observed' if completed else
              'terminal-not-complete' if active == {} and pending == 0 and stable_db and (outcomes or parent_terminals)
              else 'in-progress')
    result = {'schema': 'sol-task-continuation-observation-v1', 'observedAt': observed_at(), **host_identity(),
              'sessionID': sid, 'taskID': held['taskID'], 'executionSessionID': child, 'status': status,
              'completeObserved': bool(completed), 'parentHead': parent_head, 'childHead': child_head,
              'pendingInputs': pending, 'active': active, 'admission': marker, 'admissionFile': marker_info,
              'immutableNativeRecords': immutable, 'parentEvents': parent_events, 'childEvents': child_events,
              'parentTerminalEvents': parent_terminals,
              'taskCalls': calls, 'taskOutcomes': outcomes, 'newWorkerTurns': new_worker_turns, 'reboundEvents': rebound,
              'current': current, 'readerSources': reader_sources, 'originalReplyPreserved': True,
              'sameExecutionSessionReturned': same_child, 'retryBudget': sprint['retry_budget'],
              'sprintFile': sprint_file, 'armFiles': arm_files_after, 'ledgerPrefixPreserved': True,
              'newLedgerEntries': new_ledger, 'terminalControls': checks, 'dispositions': dispositions,
              'packageVerificationRecords': package_records, 'judgeEvidence': judges,
              'judgeEvidenceSource': 'Actual native checklist ledger, including graded_by/oracle; no invented provider receipt',
              'ledgerCryptographicVerification': 'not-performed-no-secret-key-read',
              'snapshotStable': bool(stable_db and arm_stable), 'candidateUnchanged': bool(artifact_equal),
              'candidateFiles': candidate_files, 'candidateIndex': index_file, 'cEnvelopeFile': envelope_file,
              'nativeSettlementAuthority': 'Only the executed native task/WorkflowHost.resumeHeld provides settlement authority',
              'readOnly': True}
    print(json.dumps(result, ensure_ascii=False))
'''
