"""Qualified Mac continuation of an existing immutable Linux publication.

The original control proof is checked in its original qualified Linux context.
Mac observations are a distinct continuation: no historical watcher, host or
Actions job is attributed to Mac. The owner collector is the trust boundary for
retained read-only native records; live() rechecks those records against SQLite.
"""
import hashlib
import json
from pathlib import Path
import re
import sqlite3

import bridge_common_r15 as b
import mac_host_r15

SCHEMA = 'sol-mac-control-continuation-r15-v1'
ASSETS = ('historicalControlProof', 'macBinding', 'sourceQualification', 'runtimeQualification', 'ownerAuthorization',
          'originalPrefix', 'preAdmissionPrefix', 'currentPrefix', 'parentEvents', 'admission',
          'plan', 'context', 'catalog', 'livePublication', 'macBefore', 'macAfter',
          'planCurrentOrigin', 'originalLaunchReceipt')


def need(value, reason):
    if not value:
        raise ValueError('Mac control continuation: ' + reason)


def read(asset):
    return json.loads(b.unpack(asset))


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def check_runtime_qualification(raw, host):
    """Replay the exact acquired Linux runtime job independently of helper CI."""
    value = json.loads(raw)
    need(type(value) is dict and set(value) == {'schema', 'run', 'jobs', 'log'}
         and value['schema'] == 'sol-mac-runtime-qualification-r15-v1', 'exact runtime qualification evidence required')
    mac_host_r15.validate_host(host)
    run_raw, jobs_raw, log_raw = (b.unpack(value[name]) for name in ('run', 'jobs', 'log'))
    run, jobs = json.loads(run_raw), json.loads(jobs_raw)
    need(type(run) is dict and type(run.get('id')) is int and run['id'] > 0 and type(run.get('run_attempt')) is int
         and run['run_attempt'] > 0 and run.get('head_sha') == host['runtimeCommit']
         and run.get('head_branch') == 'sol-mac-native' and run.get('event') == 'push'
         and run.get('path', '').split('@', 1)[0] == '.github/workflows/sol-mac-source.yml'
         and run.get('repository', {}).get('id') == 1405035578 and run.get('status') == 'completed'
         and run.get('conclusion') == 'success', 'actual successful runtime source run differs')
    entries = jobs.get('jobs') if type(jobs) is dict else None
    need(type(entries) is list, 'actual runtime jobs payload required')
    selected = [job for job in entries if job.get('name') == 'qualify-mac-runtime-contracts']
    need(len(selected) == 1 and type(selected[0].get('id')) is int and selected[0]['id'] > 0,
         'exact unambiguous runtime job required')
    job = selected[0]
    need(job.get('name') == 'qualify-mac-runtime-contracts' and job.get('run_id') == run['id']
         and job.get('run_attempt') == run['run_attempt'] and job.get('head_sha') == run['head_sha']
         and job.get('status') == 'completed' and job.get('conclusion') == 'success'
         and isinstance(job.get('labels'), list) and 'ubuntu-24.04' in job['labels'],
         'actual successful Linux runtime job differs')
    steps = job.get('steps')
    required = ('Typecheck Core', 'Typecheck Maestro coordination', 'Run Core workflow and execution fixtures',
                'Run Maestro workflow and package fixtures')
    need(type(steps) is list and all(len([step for step in steps if step.get('name') == name
         and step.get('status') == 'completed' and step.get('conclusion') == 'success']) == 1
         for name in required), 'each actual runtime qualification step must succeed')
    need(type(log_raw) is bytes and 0 < len(log_raw) <= b.PRIVATE_LIMIT, 'actual acquired runtime job log required')
    return {'schema': 'sol-mac-runtime-qualification-checked-r15-v1', 'sourceCommit': run['head_sha'],
            'runID': run['id'], 'jobID': job['id'], 'attempt': run['run_attempt'],
            'runSHA256': b.sha(run_raw), 'jobsSHA256': b.sha(jobs_raw), 'logSHA256': b.sha(log_raw),
            'nativeAuthorityCreated': False}


def check_source_runtime_binding(qualification, qualification_ref, env, host):
    """Bind the qualified helper and application runtime to the same source commit."""
    need(type(qualification) is dict and isinstance(qualification.get('sourceCommit'), str)
         and re.fullmatch('[a-f0-9]{40}', qualification['sourceCommit']) is not None
         and b.digest(qualification.get('sourceManifestSHA256'))
         and qualification['sourceManifestSHA256'] == qualification_ref.get('sourceManifestSHA256') == env['manifestSHA256']
         and env.get('manifest', {}).get('macRuntimeSourceCommit', qualification['sourceCommit']) == host['runtimeCommit'],
         'qualified helper or manifest-pinned application runtime source differs')
    return {'helperSourceCommit': qualification['sourceCommit'], 'runtimeSourceCommit': host['runtimeCommit']}


def check_prefixes(original, baseline, binding, history):
    """Keep historical 7756 distinct from the actual Mac pre-admission prefix."""
    need(original == history['campaign']['restoration']['sharedSealedAncestor']
         and original['throughSequence'] == 7756 and baseline['throughSequence'] == 8186
         and baseline['eventCount'] == 8187
         and baseline.get('rawEventsSHA256') == '8ea0cb66a1577281d49d4414a0a50777a312e20fffeef65cc4adbffc04c460fc'
         and baseline.get('lastSealHash') == 'e58c35d5a6eef7c34d952a241688700b289518b32661b37c97c75594356c9a40', 'preserved history or actual pre-admission prefix differs')
    preserved = binding['preservedPrefixes']
    for prefix in (original, baseline):
        need(any({key: entry.get(key) for key in prefix} == prefix and entry.get('aggregateID') == b.SID
                 for entry in preserved), 'binding lacks exact preserved native prefix')


def check(proof_raw, env):
    """Replay actual assets with the separately verified historical Linux checker."""
    value = b.parsed(proof_raw)
    need(type(value) is dict and set(value) == {'schema', 'executionHost', *ASSETS}
         and value['schema'] == SCHEMA, 'exact Mac continuation proof required')
    host = mac_host_r15.validate_host(value['executionHost'])
    binding = read(value['macBinding'])
    qualification_raw = b.unpack(value['sourceQualification'])
    runtime_qualification_raw = b.unpack(value['runtimeQualification'])
    owner_raw = b.unpack(value['ownerAuthorization'])
    need(callable(env.get('checkMacBoundEvidence')), 'Trusted installed Mac binding checker required')
    env['checkMacBoundEvidence'](b.unpack(value['macBinding']), runtime_qualification_raw)
    qualification_ref = binding['sourceQualification']; runtime_ref = binding['runtimeQualification']
    owner_ref = binding['ownerAuthorization']
    need(binding['schema'] == 'sol-mac-binding-r15-v1' and binding['executionHost'] == host
         and binding['sessionID'] == b.SID and type(qualification_ref) is dict
         and type(runtime_ref) is dict and type(owner_ref) is dict
         and qualification_ref.get('sha256') == b.sha(qualification_raw)
         and runtime_ref.get('sha256') == b.sha(runtime_qualification_raw)
         and owner_ref.get('sha256') == b.sha(owner_raw), 'qualified Mac binding or owner authorization differs')
    need(callable(env.get('checkMacSourceQualification')) and callable(env.get('checkMacOwnerAuthorization')),
         'qualified Mac source and direct owner authorization checkers required')
    qualification = env['checkMacSourceQualification'](qualification_raw)
    owner = env['checkMacOwnerAuthorization'](owner_raw)
    check_source_runtime_binding(qualification, qualification_ref, env, host)
    need(type(owner) is dict and owner.get('ownerAuthorized') is True, 'actual direct owner authorization differs')
    runtime_qualification = check_runtime_qualification(runtime_qualification_raw, host)
    history = env['historicalControlEnv']
    need(callable(env.get('checkHistoricalControlProof')), 'qualified historical Linux checker required')
    old = env['checkHistoricalControlProof'](b.unpack(value['historicalControlProof']))
    need(old['executionHost'] != host and old['executionHost'].get('kind') != 'mac-local', 'historical Linux authority relabeled')
    historical = b.parsed(b.unpack(value['historicalControlProof']))
    historical_plan = read(historical['plan'])
    original, baseline, current = (read(value[name]) for name in ('originalPrefix', 'preAdmissionPrefix', 'currentPrefix'))
    check_prefixes(original, baseline, binding, history)
    events = read(value['parentEvents'])
    admission, plan, context = (read(value[name]) for name in ('admission', 'plan', 'context'))
    need(type(events) is list and events and [event.get('seq') for event in events] ==
         list(range(8187, current['throughSequence'] + 1)) and current['eventCount'] == current['throughSequence'] + 1
         and current['lastEventID'] == events[-1]['id'] and b.digest(current.get('rawEventsSHA256'))
         and b.digest(current.get('lastSealHash')) and all(record in events for record in (plan, context))
         and type(admission) is dict and set(admission) == {'id', 'seq', 'type', 'data'}
         and type(admission['seq']) is int and admission['seq'] <= 8186
         and all(type(event) is dict and set(event) == {'id', 'seq', 'type', 'data'}
                 and type(event['data']) is dict for event in events),
         'complete actual post-baseline events required')
    admissions = [event for event in events if event['type'] == 'maestro.admission.decided.1']
    need(all(event['data'].get('outcome') == 'CLARIFY' for event in admissions),
         'unexpected new admission must not replace the original')
    need([event for event in events if event['type'].startswith('maestro.plan_revision.recorded.')] == [plan]
         and [event for event in events if event['type'].startswith('maestro.context.recorded.')] == [context],
         'exactly one new plan and CURRENT required')
    origin_raw = b.unpack(value['planCurrentOrigin'])
    launch_raw = b.unpack(value['originalLaunchReceipt'])
    origin = json.loads(origin_raw)
    need(b.sha(origin_raw) == 'f86cb6140e4cf83716ec44029b4985a5572cacb5c4fbdda7b18575f17a86590c'
         and origin.get('schema') == 'sol-mac-plan-current-origin-r15-v1'
         and origin.get('collectionAfterNativeRecords') is True and origin.get('historicalSnapshotFabricated') is False
         and origin.get('planID') == plan['id'] and plan['seq'] == 8201
         and origin.get('contextID') == context['id'] and context['seq'] == 8222
         and origin.get('launchReceiptSHA256') == b.sha(launch_raw)
         and b.sha(launch_raw) == '465f11b262f1416ee678ee2843ba59a7b6182ef0108b6c90bd97e6edc2f60332',
         'actual prior Mac plan/CURRENT origin receipt differs')
    origin_host = mac_host_r15.validate_host(origin['executionHost'])
    need(origin_host['runtimeCommit'] == '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
         and origin_host['runtimeTree'] == '5151455c82e888bcfdfd019fb46870326bf9de59'
         and origin_host['runtimePID'] == 24167
         and all(origin_host[key] == host[key] for key in ('bootID', 'hostname', 'operatorUID', 'profileRoot', 'caseWorktree')),
         'previous and current Mac lineage differs')
    a, p, c = admission['data'], plan['data'], context['data']
    assessment = a.get('assessment', {})
    need(assessment.get('kind') == 'work' and assessment.get('activeWorkEffect') == 'none'
         and assessment.get('unknowns') == [] and isinstance(assessment.get('goal'), str)
         and bool(assessment['goal'].strip()), 'original native admission assessment differs')
    need(admission['type'] == 'maestro.admission.decided.1' and a.get('outcome') == 'READY_TO_DRAFT'
         and a.get('sessionID') == b.SID and a.get('methodVersion') == 'admit-request-v1'
         and plan['type'] == 'maestro.plan_revision.recorded.3'
         and p.get('id') == plan['id'] and p.get('sessionID') == b.SID and p.get('revision') == 'v3'
         and p.get('status') == 'PROPOSED' and isinstance(p.get('methodVersion'), str) and bool(p['methodVersion'])
         and re.fullmatch(r'evt_maestro_plan_revision_[a-f0-9]{64}', plan['id']) is not None
         and p.get('admissionMessageID') == a.get('messageID') and b.digest(p.get('revisionHash'))
         and context['type'] == 'maestro.context.recorded.2' and c.get('id') == context['id']
         and re.fullmatch(r'evt_maestro_context_[a-f0-9]{64}', context['id']) is not None
         and c.get('sessionID') == b.SID and c.get('projectID') == b.PROJECT
         and c.get('planRevisionID') == plan['id'] and c.get('planRevisionHash') == p['revisionHash']
         and c.get('directory') == host['caseWorktree'] and c.get('mode') == 'GROUNDED'
         and c.get('status') == 'CURRENT' and b.digest(c.get('contextHash'))
         and admission['seq'] < plan['seq'] < context['seq'], 'actual native plan and CURRENT differ')
    catalog = read(value['catalog'])
    need(type(catalog) is dict and set(catalog) == {'beforeSequence', 'beforePrefix', 'call', 'success'}
         and catalog['beforeSequence'] == 8070 and catalog['beforePrefix']['throughSequence'] == 8070
         and catalog['beforePrefix']['eventCount'] == 8071
         and b.digest(catalog['beforePrefix'].get('rawEventsSHA256'))
         and b.digest(catalog['beforePrefix'].get('lastSealHash'))
         and catalog['call']['seq'] == 8073 and catalog['success']['seq'] == 8079
         and catalog['call']['type'] == 'session.next.tool.called.1'
         and catalog['success']['type'] == 'session.next.tool.success.1', 'actual retained catalog chronology differs')
    call, success = catalog['call']['data'], catalog['success']['data']
    need(call['sessionID'] == success['sessionID'] == b.SID and call['tool'] == 'maestro_workflows'
         and call['input'] == {'workflow': old['documentID']} and call['callID'] == success['callID']
         and call['assistantMessageID'] == success['assistantMessageID'], 'original catalog call linkage differs')
    content = success['content']; need(type(content) is list and len(content) == 1 and content[0]['type'] == 'text', 'catalog success text')
    decoded = json.loads(content[0]['text']); workflows = decoded['workflows']
    need(decoded['projectID'] == b.PROJECT and decoded['unavailable'] == [] and len(workflows) == 1
         and workflows[0]['id'] == old['documentID'] and workflows[0]['publishedVersionID'] == old['publishedVersionID']
         and workflows[0]['parameters'] == env['controlFactory'].PARAMETERS, 'immutable publication discovery differs')
    publication = read(value['livePublication'])
    need(type(publication) is dict and set(publication) == {'document', 'version'}, 'actual authoring rows required')
    document, version = publication['document'], publication['version']
    body = {key: item for key, item in document.items() if key not in ('checksum', 'activeVersion', 'runnable')}
    version_body = {key: item for key, item in version.items() if key != 'workflowId'}
    actual = {'projectID': b.PROJECT, 'documentID': document['id'], 'activeVersionID': document['activeVersionId'],
              'immutableVersionBodyChecksum': b.sha(json.dumps(version, sort_keys=True, ensure_ascii=False).encode()),
              'livePublicationChecksum': b.sha(json.dumps(body, sort_keys=True, ensure_ascii=False).encode())}
    need(actual == old['publication'] and document['active'] is True
         and (document.get('activeVersion') is None or document['activeVersion'] == version)
         and version_body == body and version['workflowId'] == document['id'], 'immutable historical publication changed')
    workflow = p['workflowBinding']
    attribution_keys = ('projectID', 'memberID', 'profile', 'parentSessionID', 'parentMessageID', 'parentCallID',
                        'authorSessionID', 'authorMessageID', 'logicalTaskID')
    previous_attribution = historical_plan['data']['upstreamAttribution']
    current_attribution = p.get('upstreamAttribution', {})
    need(all(current_attribution.get(key) == previous_attribution.get(key) and current_attribution.get(key)
             for key in attribution_keys), 'the original native upstream attribution changed')
    params = {'SOL_BASE_SOURCE_BLOB': 'e1efeec56ffc06ecfadfd902911f1a42d6de13fd',
              'SOL_BASE_TEST_BLOB': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
              'SOL_GUARD_BASE': 'd9785b747627c52e97b7647e94872973fb840c80',
              'SOL_PLAN_HEAD': '3c199f8ba92a808da542b387ef869dacf73cf9a2',
              'SOL_PLAN_TREE': 'e31ac27d009ee9112a62ebce499f7f0b12225614', 'SOL_WORKTREE': host['caseWorktree']}
    need(workflow['publication'] == actual and workflow['parameters'] == params
         and workflow['writePaths'] == ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'],
         'actual six parameters or exact product scope differs')
    calls = [item for item in events if item['type'] == 'session.next.tool.called.1']
    plan_calls = [item for item in calls if item['data'].get('tool') == 'maestro_record_plan_revision']
    context_calls = [item for item in calls if item['data'].get('tool') == 'maestro_record_context']
    need(len(plan_calls) == len(context_calls) == 1
         and plan_calls[0]['data']['input']['admissionMessageID'] == a['messageID']
         and plan_calls[0]['data']['input']['workflow'] == {'documentID': old['documentID'],
             'parameters': params, 'writePaths': workflow['writePaths']}
         and context_calls[0]['data']['input']['planRevisionID'] == plan['id']
         and plan_calls[0]['seq'] < plan['seq'] < context_calls[0]['seq'] < context['seq']
         and not any(item['data'].get('tool') in ('task', 'Task', 'maestro_present_approval',
             'maestro_record_approval', 'maestro_grant_authorization', 'maestro_arsenal_execute') for item in calls)
         and not any(item['type'].startswith(('maestro.approval.', 'maestro.authorization.', 'maestro.dispatch.')) for item in events),
         'exact native plan/context calls without product dispatch required')
    before, after = read(value['macBefore']), read(value['macAfter'])
    mac_host_r15.check_snapshot(before, binding, expected_sequence=current['throughSequence'], idle=True)
    mac_host_r15.check_snapshot(after, binding, expected_sequence=current['throughSequence'], idle=True)
    mac_host_r15.check_pair(before, after)
    need(before['parentPrefix'] == after['parentPrefix'] == current,
         'actual current native collection boundary differs')
    return {'schema': 'sol-mac-control-continuation-checked-r15-v1', 'proofSHA256': b.sha(proof_raw),
            'executionHost': host, 'historicalControlProofSHA256': b.sha(b.unpack(value['historicalControlProof'])),
            'sourceManifestSHA256': old['sourceManifestSHA256'], 'qualificationSHA256': old['qualificationSHA256'],
            'documentID': old['documentID'], 'publishedVersionID': old['publishedVersionID'], 'publication': actual,
            'authoredSprintSHA256': old['authoredSprintSHA256'], 'materialization': workflow['materialization'],
            'planRevisionID': plan['id'], 'contextRecordID': context['id'], 'revisionHash': p['revisionHash'],
            'contextHash': c['contextHash'], 'methodVersion': p['methodVersion'], 'planCurrentOrigin': origin_host,
            'runtimeQualification': runtime_qualification, 'helperSourceCommit': qualification['sourceCommit'],
            'planCurrentOriginSHA256': b.sha(origin_raw), 'catalogAfterSeq': catalog['beforeSequence'],
            'catalogCallEventID': catalog['call']['id'], 'originalPrefix': original, 'macBaselinePrefix': baseline,
            'currentPrefix': current, 'historicalProofRelabeled': False, 'nativeAuthorityCreated': False}


def live(proof_raw, env, *, expected_sequence=None, idle=True):
    """Recompare the exact claimed native records and preserved prefixes read-only."""
    result = check(proof_raw, env); proof = b.parsed(proof_raw); binding = read(proof['macBinding'])
    current = mac_host_r15.observe(binding, expected_sequence=expected_sequence, idle=idle)
    need(current['parentHead'] >= result['currentPrefix']['throughSequence'], 'native head predates retained plan/CURRENT')
    with sqlite3.connect(Path(binding['database']).as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        for name in ('originalPrefix', 'preAdmissionPrefix', 'currentPrefix'):
            prefix = read(proof[name])
            need(mac_host_r15.prefix(db, b.SID, prefix['throughSequence']) == prefix, 'actual sealed native prefix changed')
        catalog_prefix = read(proof['catalog'])['beforePrefix']
        need(mac_host_r15.prefix(db, b.SID, catalog_prefix['throughSequence']) == catalog_prefix,
             'actual catalog lower-bound prefix changed')
        for record in [*read(proof['parentEvents']), read(proof['admission']),
                       read(proof['catalog'])['call'], read(proof['catalog'])['success']]:
            row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?', (b.SID, record['id'])).fetchone()
            need(row is not None and row[:2] == (record['seq'], record['type'])
                 and json.loads(row[2]) == record['data'], 'actual native event changed')
        for kind, identity in (('maestro.plan_revision.recorded.%', result['planRevisionID']),
                               ('maestro.context.recorded.%', result['contextRecordID'])):
            need(db.execute('SELECT id FROM event WHERE aggregate_id=? AND type LIKE ? ORDER BY seq DESC LIMIT 1',
                            (b.SID, kind)).fetchone() == (identity,), 'current plan or context superseded')
    publication = read(proof['livePublication'])
    with sqlite3.connect(Path(binding['authoringDatabase']).as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        document = db.execute('SELECT body FROM documents WHERE workspace=? AND id=?',
                              (b.PROJECT, result['documentID'])).fetchone()
        version = db.execute('SELECT body FROM versions WHERE workspace=? AND document_id=? AND id=?',
                             (b.PROJECT, result['documentID'], result['publishedVersionID'])).fetchone()
        need(document is not None and version is not None and json.loads(document[0]) == publication['document']
             and json.loads(version[0]) == publication['version'], 'actual published authoring rows changed')
    after = mac_host_r15.observe(binding, expected_sequence=current['parentHead'], idle=idle)
    mac_host_r15.check_pair(current, after)
    return {'schema': 'sol-mac-control-continuation-live-r15-v1', 'proofSHA256': result['proofSHA256'],
            'executionHost': result['executionHost'], 'before': current, 'after': after, 'nativeEventsCreated': False}


REVIEWER_ASSETS = ('historicalControlProof', 'sourceQualification', 'ownerAuthorization', 'plan', 'context',
                   'catalog', 'livePublication', 'planCurrentOrigin')


def check_reviewer(delivery, proof_raw):
    """Replay the exact physical Mac reviewer-delivery descriptors offline."""
    proof = b.parsed(proof_raw)
    binding = read(proof['macBinding'])
    root = Path(binding['executionHost']['profileRoot']) / 'operator/native-control-reviewer-r15'
    need(type(delivery) is dict and set(delivery) == {'schema', 'proofSHA256', 'files', 'profileAccess',
                                                     'nativeEventsCreated', 'permissionChanges'}
         and delivery['schema'] == 'sol-mac-control-reviewer-delivery-r15-v1'
         and delivery['proofSHA256'] == b.sha(proof_raw) and delivery['nativeEventsCreated'] is False
         and delivery['permissionChanges'] is False, 'actual Mac reviewer delivery required')
    access = delivery['profileAccess']
    need(type(access) is dict and access.get('allFilesReadAllowed') is True
         and access.get('allFilesExternalDirectoryAllowed') is True, 'actual reviewer permissions required')
    files = delivery['files']
    need(type(files) is list and len(files) == len(REVIEWER_ASSETS), 'complete reviewer evidence roster required')
    for name, record in zip(REVIEWER_ASSETS, files):
        raw = b.unpack(proof[name])
        path = Path(record['path'])
        need(record.get('asset') == name and path.parent == root and path.name == record.get('file')
             and '..' not in path.parts and record.get('sha256') == b.sha(raw) and record.get('bytes') == len(raw)
             and record.get('mode') == '0400' and record.get('regular') is True and record.get('nlink') == 1,
             'reviewer evidence bytes or physical locator differ: ' + name)
    need(len({row['path'] for row in files}) == len(files), 'duplicate reviewer evidence path')
    return delivery


def stage_reviewer(proof_raw, binding, env):
    """Install exact retained source assets under the current Lucy permissions."""
    import base64
    import os
    import urllib.parse
    import urllib.request
    proof = b.parsed(proof_raw)
    need(proof['executionHost'] == binding['executionHost'], 'actual reviewer host differs')
    checked = live(proof_raw, env, expected_sequence=read(proof['currentPrefix'])['throughSequence'], idle=True)
    before = checked['after']
    modules = env['nativeModules']
    root = Path(binding['executionHost']['profileRoot']) / 'operator/native-control-reviewer-r15'
    if not root.exists():
        root.mkdir(mode=0o700)
    need(root.resolve(strict=True) == root and root.stat().st_uid == os.getuid()
         and root.stat().st_mode & 0o077 == 0, 'actual private reviewer directory required')
    auth = base64.b64encode(b'orchestra:' + mac_host_r15.private(binding['serverPasswordFile']).strip()).decode()
    url = binding['endpoint'] + '/api/agent?' + urllib.parse.urlencode({'location[directory]': binding['executionHost']['caseWorktree']})
    request = urllib.request.Request(url, headers={'Authorization': 'Basic ' + auth})
    with urllib.request.urlopen(request, timeout=10) as response:
        agents = json.load(response)
    need(agents['location']['directory'] == binding['executionHost']['caseWorktree'], 'actual reviewer location differs')
    lucy = [item for item in agents['data'] if item.get('id') == 'lucy']
    need(len(lucy) == 1 and type(lucy[0].get('permissions')) is list, 'actual Lucy permission rules required')
    original = modules['c6_evidence_v5']; rules = lucy[0]['permissions']
    prefix = 'sol-mac-control-' + b.sha(proof_raw)[:16] + '.'
    for name in REVIEWER_ASSETS:
        target = str(root / (prefix + name + '.json'))
        need(original.effect(rules, 'read', target) == 'allow'
             and original.effect(rules, 'external_directory', target) == 'allow', 'Lucy cannot read current evidence')
    fd = original.destination_fd(root)
    try:
        files = []
        for name in REVIEWER_ASSETS:
            filename = prefix + name + '.json'
            record = original.install(fd, filename, b.unpack(proof[name]))
            info = (root / filename).lstat()
            files.append(dict(record, asset=name, path=str(root / filename), nlink=info.st_nlink))
        os.fsync(fd)
    finally:
        os.close(fd)
    after = live(proof_raw, env, expected_sequence=before['parentHead'], idle=True)['after']
    mac_host_r15.check_pair(before, after)
    value = {'schema': 'sol-mac-control-reviewer-delivery-r15-v1', 'proofSHA256': b.sha(proof_raw), 'files': files,
             'profileAccess': {'allFilesReadAllowed': True, 'allFilesExternalDirectoryAllowed': True},
             'nativeEventsCreated': False, 'permissionChanges': False}
    return check_reviewer(value, proof_raw)


def verify_reviewer_live(proof_raw, delivery, binding, modules):
    """Re-read retained reviewer files and Lucy's current permissions on Mac."""
    import base64
    import urllib.parse
    import urllib.request
    checked = check_reviewer(delivery, proof_raw)
    before = mac_host_r15.observe(binding, idle=False)
    auth = base64.b64encode(b'orchestra:' + mac_host_r15.private(binding['serverPasswordFile']).strip()).decode()
    url = binding['endpoint'] + '/api/agent?' + urllib.parse.urlencode({'location[directory]': binding['executionHost']['caseWorktree']})
    request = urllib.request.Request(url, headers={'Authorization': 'Basic ' + auth})
    with urllib.request.urlopen(request, timeout=10) as response:
        agents = json.load(response)
    need(agents['location']['directory'] == binding['executionHost']['caseWorktree'], 'actual reviewer location differs')
    lucy = [item for item in agents['data'] if item.get('id') == 'lucy']
    need(len(lucy) == 1 and type(lucy[0].get('permissions')) is list, 'actual Lucy permission rules required')
    original = modules['c6_evidence_v5']; rules = lucy[0]['permissions']
    for record in checked['files']:
        raw = mac_host_r15.private(record['path'], limit=b.PRIVATE_LIMIT)
        need(len(raw) == record['bytes'] and b.sha(raw) == record['sha256']
             and original.effect(rules, 'read', record['path']) == 'allow'
             and original.effect(rules, 'external_directory', record['path']) == 'allow',
             'reviewer file or permission changed')
    after = mac_host_r15.observe(binding, expected_sequence=before['parentHead'], idle=False)
    mac_host_r15.check_pair(before, after)
    return checked
