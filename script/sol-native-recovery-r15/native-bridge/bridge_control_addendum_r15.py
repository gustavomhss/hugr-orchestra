"""Strict native-record checks for the separate R15 control addendum.

These checks are an intermediate component.  They do not by themselves establish
source qualification, publication, custody, or permission to execute a phase.
"""
import bridge_common_r15 as b

RECOVERED_C6_PRODUCER = '6ff29423635bc58cc1b4131526650e8a415d0babf618bacc3a01f199a231e19e'
RECOVERED_C6_ATTEMPT = '564c4ae61b972b093dcc910dc4b30994e9664a7f7988902748d568c7534cca22'
RECOVERED_C6_FINISHED = '3f770cc5ab5a158de36db5fc6096757268f7beb48445fc1951c42d50add88790'
RECOVERED_C6_STDOUT = '22a61ba00d433421ad8ddcf3e0264e941d9c10ec561206bb66e47150d28014fd'
RECOVERED_C6_READBACK = '81aa69a64f7d8f32518561e334d387808e4f7fc91eb1c87dce7f940084eaeb97'


def require_factory_document(actual, expected, initial):
    """Validate a full workflow against factory source and the retained initial draft."""
    b.need(type(actual) is dict and type(expected) is dict and type(initial) is dict,
           'Actual and qualified workflow documents required')
    names_path = ('meta', 'relay', 'names')
    actual_names = actual.get('meta', {}).get('relay', {}).get('names')
    expected_names = expected.get('meta', {}).get('relay', {}).get('names')
    initial_names = initial.get('meta', {}).get('relay', {}).get('names')
    initial_start = [node for node in initial.get('nodes', []) if node.get('id') == 'relay-start']
    expected_start = [node for node in expected.get('nodes', []) if node.get('id') == 'relay-start']
    start_anchor = (len(initial_start) == len(expected_start) == 1
        and initial_start[0].get('type') == expected_start[0].get('type') == 'relay.startTrigger'
        and initial_start[0].get('name') == expected_start[0].get('name') == 'Workflow start')
    label_exception = (type(actual_names) is dict and type(expected_names) is dict
        and 'relay-start' not in expected_names and initial_names == expected_names
        and set(actual_names) == set(expected_names) | {'relay-start'}
        and {key: value for key, value in actual_names.items() if key != 'relay-start'} == expected_names
        and actual_names.get('relay-start') == 'Workflow start'
        and start_anchor)

    def equal(left, right, path=()):
        if path == names_path:
            return left == right or label_exception and left == actual_names and right == expected_names
        if type(left) is dict and type(right) is dict:
            return left.keys() == right.keys() and all(equal(left[key], right[key], path + (key,)) for key in left)
        if type(left) is list and type(right) is list:
            return len(left) == len(right) and all(equal(a, z, path + (index,)) for index, (a, z) in enumerate(zip(left, right)))
        return left == right

    b.need(start_anchor and type(actual_names) is dict and type(expected_names) is dict
           and all(key in actual and equal(actual[key], value, (key,)) for key, value in expected.items()),
           'Actual workflow differs from factory beyond the retained Relay UI label')


def _one(events, kind, message):
    found = [event for event in events if event.get('type') == kind]
    b.need(len(found) == 1, message)
    return found[0]


def native_chain(events, admission, plan, context, *, publication, original_prefix, current_prefix):
    """Validate the observed parent chain; caller must also verify actual DB and source evidence."""
    import re
    b.need(type(events) is list and events and all(type(e) is dict for e in events),
           'Complete native event tail required')
    b.need(original_prefix.get('throughSequence') == b.BASELINE
           and current_prefix.get('throughSequence') == events[-1].get('seq')
           and current_prefix.get('eventCount') == current_prefix['throughSequence'] + 1
           and current_prefix.get('lastEventID') == events[-1].get('id')
           and b.digest(current_prefix.get('lastSealHash')) and b.digest(current_prefix.get('rawEventsSHA256'))
           and [e.get('seq') for e in events] == list(range(b.BASELINE + 1, current_prefix['throughSequence'] + 1)),
           'The addendum must extend the exact 7756 prefix without omitted events')
    b.need(all(type(e.get('data')) is dict for e in events), 'Native event data required')
    for record in (admission, plan, context):
        b.need(record in events and set(record) == {'id', 'seq', 'type', 'data'},
               'Actual addendum record must be retained in the complete event tail')
    admissions = [e for e in events if e['type'] == 'maestro.admission.decided.1']
    b.need(admissions and admissions[-1] == admission
           and all(e['data'].get('outcome') == 'CLARIFY' for e in admissions[:-1])
           and _one(events, 'maestro.plan_revision.recorded.3', 'Exactly one new V3 plan required') == plan
           and _one(events, 'maestro.context.recorded.2', 'Exactly one new grounded context required') == context
           and not any(e['type'].startswith('maestro.plan_revision.recorded.') and e != plan
                       or e['type'].startswith('maestro.context.recorded.') and e != context for e in events),
           'No other new plan or CURRENT may be admitted')
    a, p, c = admission['data'], plan['data'], context['data']
    b.need(admission['type'] == 'maestro.admission.decided.1' and a.get('sessionID') == b.SID
           and a.get('methodVersion') == 'admit-request-v1' and a.get('outcome') == 'READY_TO_DRAFT',
           'The native runtime must actually record READY_TO_DRAFT')
    assessment = a.get('assessment', {})
    b.need(assessment.get('kind') == 'work' and assessment.get('activeWorkEffect') == 'none'
           and assessment.get('unknowns') == [] and isinstance(assessment.get('goal'), str)
           and assessment['goal'].strip(), 'Native READY_TO_DRAFT assessment must satisfy its actual policy')
    b.need(plan['type'] == 'maestro.plan_revision.recorded.3' and p.get('id') == plan['id']
           and type(plan['id']) is str and re.fullmatch(r'evt_maestro_plan_revision_[a-f0-9]{64}', plan['id'])
           and p.get('sessionID') == b.SID and p.get('revision') == 'v3'
           and p.get('status') == 'PROPOSED' and p.get('admissionMessageID') == a.get('messageID')
           and type(p.get('methodVersion')) is str and bool(p['methodVersion'])
           and b.digest(p.get('revisionHash')), 'Actual attributed V3 plan must bind the native admission')
    binding = p.get('workflowBinding', {}); attribution = p.get('upstreamAttribution', {})
    b.need(type(publication) is dict and set(publication) == {'projectID', 'documentID', 'activeVersionID',
               'immutableVersionBodyChecksum', 'livePublicationChecksum'}
           and all(type(publication[key]) is str and publication[key] for key in ('documentID', 'activeVersionID'))
           and all(b.digest(publication[key]) for key in ('immutableVersionBodyChecksum', 'livePublicationChecksum'))
           and publication['documentID'] != '894f3fb3-d039-4286-95b0-bc612a133ea1'
           and binding.get('publication') == publication and publication.get('projectID') == b.PROJECT
           and binding.get('writePaths') == ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'],
           'Plan must bind the actual qualified publication and exact two writes')
    b.need(binding.get('parameters') == {
        'SOL_BASE_SOURCE_BLOB': 'e1efeec56ffc06ecfadfd902911f1a42d6de13fd',
        'SOL_BASE_TEST_BLOB': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
        'SOL_GUARD_BASE': 'd9785b747627c52e97b7647e94872973fb840c80',
        'SOL_PLAN_HEAD': '3c199f8ba92a808da542b387ef869dacf73cf9a2',
        'SOL_PLAN_TREE': 'e31ac27d009ee9112a62ebce499f7f0b12225614',
        'SOL_WORKTREE': b.CASE,
    }, 'All six original workflow parameters must remain exact')
    b.need(attribution.get('schema') == 'maestro-upstream-attribution-v1'
           and attribution.get('projectID') == b.PROJECT and attribution.get('memberID') == 'archie'
           and attribution.get('profile') == 'upstream' and attribution.get('parentSessionID') == b.SID,
           'Plan must carry native Archie attribution')
    b.need(all(type(attribution.get(key)) is str and re.fullmatch(pattern, attribution[key]) is not None for key, pattern in (
        ('parentMessageID', r'msg_[A-Za-z0-9]+'), ('parentCallID', r'[A-Za-z0-9_.:-]+'),
        ('authorSessionID', r'ses_[A-Za-z0-9]+'), ('authorMessageID', r'msg_[A-Za-z0-9]+'),
        ('logicalTaskID', r'(?!ses_)[A-Za-z0-9_.:-]+'))), 'Complete actual native Archie identity required')
    calls = [e for e in events if e['type'] == 'session.next.tool.called.1']
    tasks = [e for e in calls if e['data'].get('tool') in ('task', 'Task')]
    b.need(len(tasks) == 1 and tasks[0]['data'].get('tool') == 'task'
           and tasks[0]['data'].get('input', {}).get('subagent_type') == 'archie'
           and tasks[0]['data'].get('provider', {}).get('executed') is False
           and tasks[0]['data'].get('assistantMessageID') == attribution.get('parentMessageID')
           and tasks[0]['data'].get('callID') == attribution.get('parentCallID'),
           'Only the exact native Archie authoring Task may be dispatched')
    success = [e for e in events if e['type'] == 'session.next.tool.success.1'
               and e['data'].get('callID') == attribution.get('parentCallID')
               and e['data'].get('assistantMessageID') == attribution.get('parentMessageID')]
    b.need(len(success) == 1 and tasks[0]['seq'] < success[0]['seq'] < plan['seq']
           and success[0]['data'].get('structured', {}).get('sessionId') == attribution.get('authorSessionID')
           and success[0]['data'].get('structured', {}).get('parentSessionId') == b.SID,
           'Actual native Archie Task must complete before the plan')
    b.need(context['type'] == 'maestro.context.recorded.2' and c.get('id') == context['id']
           and type(context['id']) is str and re.fullmatch(r'evt_maestro_context_[a-f0-9]{64}', context['id'])
           and c.get('sessionID') == b.SID and c.get('projectID') == b.PROJECT
           and c.get('planRevisionID') == plan['id'] and c.get('planRevisionHash') == p['revisionHash']
           and c.get('directory') == b.CASE and c.get('mode') == 'GROUNDED'
           and c.get('status') == 'CURRENT' and b.digest(c.get('contextHash')),
           'Actual grounded CURRENT must bind the new native plan')
    b.need(admission['seq'] < plan['seq'] < context['seq'], 'Native admission, plan and CURRENT ordering differs')
    plan_calls = [e for e in calls if e['data'].get('tool') == 'maestro_record_plan_revision']
    context_calls = [e for e in calls if e['data'].get('tool') == 'maestro_record_context']
    b.need(len(plan_calls) == len(context_calls) == 1
           and plan_calls[0]['data'].get('input', {}).get('admissionMessageID') == a.get('messageID')
           and plan_calls[0]['data'].get('input', {}).get('workflow') == {
               'documentID': publication['documentID'], 'parameters': binding['parameters'],
               'writePaths': binding['writePaths']}
           and context_calls[0]['data'].get('input', {}).get('planRevisionID') == plan['id']
           and plan_calls[0]['seq'] < plan['seq'] < context_calls[0]['seq'] < context['seq'],
           'Exactly the observed plan and context calls are allowed')
    upstream = plan_calls[0]['data']['input'].get('upstream', {})
    b.need(all(upstream.get(key) == attribution.get(key) for key in
               ('parentMessageID', 'parentCallID', 'authorSessionID', 'authorMessageID', 'logicalTaskID'))
           and upstream.get('dispatchKind', 'orchestra-task') == 'orchestra-task',
           'Plan call must name the actual native Archie attribution')
    forbidden = ('maestro_present_approval', 'maestro_record_approval', 'maestro_grant_authorization', 'maestro_arsenal_execute')
    b.need(not any(e['type'].startswith(('maestro.approval.', 'maestro.authorization.', 'maestro.dispatch.'))
                   for e in events) and not any(e['data'].get('tool') in forbidden for e in calls),
           'Addendum cannot create owner approval, execution authority or product dispatch')
    return {'planRevisionID': plan['id'], 'contextRecordID': context['id'],
            'revisionHash': p['revisionHash'], 'contextHash': c['contextHash'], 'methodVersion': p['methodVersion']}


def check_live_records(db, events, child_events, plan, context, original_prefix, current_prefix, guard):
    """Compare captured rows and prefixes to the actual read-only SQLite snapshot."""
    import json
    b.need(guard.prefix(db, b.BASELINE) == original_prefix
           and guard.prefix(db, current_prefix['throughSequence']) == current_prefix
           and guard.events_after(db, b.BASELINE, current_prefix['throughSequence']) == events,
           'Actual sealed parent prefixes or raw event tail differ')
    for event in events:
        guard.native_record(db, event)
    b.need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1",
                      (b.SID,)).fetchone() == (plan['id'],)
           and db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.context.recorded.%' ORDER BY seq DESC LIMIT 1",
                          (b.SID,)).fetchone() == (context['id'],), 'New native plan or CURRENT is stale')
    author = plan['data']['upstreamAttribution']['authorSessionID']
    b.need(db.execute('SELECT project_id,parent_id FROM session WHERE id=?', (author,)).fetchone()
           == (b.PROJECT, b.SID), 'Actual Archie child placement differs')
    b.need(type(child_events) is list and child_events, 'Retained actual Archie child evidence required')
    for record in child_events:
        b.need(type(record) is dict and set(record) == {'id', 'seq', 'type', 'data'}, 'Exact child event required')
        row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?', (author, record['id'])).fetchone()
        b.need(row is not None and row[:2] == (record['seq'], record['type']) and json.loads(row[2]) == record['data'],
               'Actual retained Archie child evidence differs')
    bound = _one(child_events, 'maestro.task.bound.1', 'Actual Archie logical Task binding required')['data']
    attr = plan['data']['upstreamAttribution']
    b.need(bound.get('taskId') == attr.get('logicalTaskID') and bound.get('projectID') == b.PROJECT
           and bound.get('memberID') == 'archie' and bound.get('executionSessionID') == author
           and bound.get('authoritySessionID') == b.SID, 'Actual Archie logical Task identity differs')
    b.need(any(e['type'] == 'session.next.step.started.1'
               and e['data'].get('assistantMessageID') == attr.get('authorMessageID')
               and e['data'].get('agent') == 'archie' for e in child_events)
           and any(e['type'] == 'session.next.step.ended.2'
                   and e['data'].get('assistantMessageID') == attr.get('authorMessageID')
                   and e['data'].get('finish') == 'stop' for e in child_events),
           'Actual Archie author message must be a completed child step')


PROOF_SCHEMA = 'sol-native-control-addendum-proof-r15'
PROOF_ASSETS = ('proposal', 'sourceQualification', 'watcher', 'initialDraft', 'draft', 'preview',
                'publication', 'catalog', 'admission', 'plan', 'context', 'parentEvents',
                'childEvents', 'originalPrefix', 'currentPrefix', 'ownerAuthorization', 'ownerMessage')
OWNER_AUTHORIZATION_SHA256 = '4dfac73df016c9bbcaef6d0bff65fdee4b0ed215474cbe6f267fd0d1900c90d4'
CONTROL_SOURCE_DIRECTORY = b.ROOT + '/operator/control-addendum-source-r15'
BASELINE_PATH = b.ROOT + '/operator/control-addendum-r15/owner-baseline.json'
WATCH_PATH = b.ROOT + '/operator/control-addendum-r15/ignored-watch.json'
SOCKET_PATH = b.ROOT + '/operator/control-addendum-r15/ignored-watch.sock'
PUBLIC_INSTALL_PATH = b.ROOT + '/operator/control-addendum-r15/public-install-receipt.json'


def check_public_install(snapshot, host, env):
    import os
    import re
    descriptor = snapshot.get('publicReceipt')
    b.need(type(descriptor) is dict and set(descriptor) == {'path', 'sha256', 'bytes'}
           and descriptor['path'] == PUBLIC_INSTALL_PATH and b.digest(descriptor['sha256'])
           and type(descriptor['bytes']) is int and 0 < descriptor['bytes'] <= b.PRIVATE_LIMIT,
           'Exact independently indexed public install receipt required')
    raw = env['readControlPublicInstall'](descriptor)
    b.need(type(raw) is bytes and len(raw) == descriptor['bytes'] and b.sha(raw) == descriptor['sha256'],
           'Public install receipt bytes differ')
    receipt = env['controlSource']['support'].exact_json(raw)
    b.need(type(receipt) is dict and set(receipt) == {'schema', 'worktree', 'cohort', 'executionHost',
               'caseCommit', 'lockfile', 'preCold', 'records'}
           and receipt['schema'] == 'sol-public-install-r15' and receipt['preCold'] is True
           and receipt['executionHost'] == host and receipt['worktree'] == snapshot['worktree']
           and receipt['cohort'] == snapshot['cohort']
           and receipt['caseCommit'] == '3c199f8ba92a808da542b387ef869dacf73cf9a2'
           and env['controlSource']['manifest'].get('caseLockSHA256') ==
               '1bc72336a288b1f28dbe6c6e2ba5cc291ad8bca50563c44dfcb12141945bf4fa'
           and receipt['lockfile'] == {'path': 'bun.lock', 'sha256': env['controlSource']['manifest']['caseLockSHA256']}
           and type(receipt['records']) is dict, 'Public install receipt host, case, lock or cohort differs')
    entries = {entry['path']: entry for entry in snapshot['entries']}
    required = set()
    secret = env['controlSnapshot'].SECRET
    source_files = env['controlSource']['files']
    catalog_raw = source_files['workspace_catalog_3c.json']
    b.need(b.sha(catalog_raw) == '7fdef53e6d3599d64a7f1a1a9c17582f8d5a0e21fba9b7602c9057610475e45f',
           'Exact qualified frozen workspace catalog required')
    catalog = env['controlSource']['support'].exact_json(catalog_raw)
    b.need(type(catalog) is dict and set(catalog) == {'schema', 'caseCommit', 'rootManifest', 'patterns', 'packages'}
           and catalog['schema'] == 'sol-frozen-workspace-catalog-r15'
           and catalog['caseCommit'] == '3c199f8ba92a808da542b387ef869dacf73cf9a2'
           and type(catalog['patterns']) is list and type(catalog['packages']) is list,
           'Exact frozen workspace catalog schema and commit required')
    patterns = catalog['patterns']; packages = catalog['packages']
    b.need(patterns and all(type(pattern) is str and pattern and not pattern.startswith('/')
           and all(part not in ('', '.', '..') and ('*' not in part or part == '*') for part in pattern.split('/'))
           for pattern in patterns), 'Only frozen one-segment workspace patterns are permitted')
    workspace = {}
    roots = set()
    for package in packages:
        b.need(type(package) is dict and set(package) == {'name', 'path', 'manifestGitBlob', 'manifestSHA256'}
               and type(package['name']) is str and re.fullmatch(r'(?:@[A-Za-z0-9._-]+/)?[A-Za-z0-9._-]+', package['name'])
               and type(package['path']) is str and not package['path'].startswith('/')
               and all(part not in ('', '.', '..') for part in package['path'].split('/'))
               and re.fullmatch(r'[a-f0-9]{40}', package['manifestGitBlob'])
               and b.digest(package['manifestSHA256']) and package['name'] not in workspace and package['path'] not in roots,
               'Unique frozen tracked workspace name and root required')
        parts = package['path'].split('/')
        b.need(any(len(parts) == len(pattern.split('/')) and
                   all(want == '*' or want == got for want, got in zip(pattern.split('/'), parts))
                   for pattern in patterns), 'Frozen workspace root must match a declared pattern')
        workspace[package['name']] = b.CASE + '/' + package['path']; roots.add(package['path'])
    for name, entry in entries.items():
        cohort_root = next((key for key in snapshot['cohort'] if name == key or name.startswith(key + '/')), None)
        b.need(cohort_root is not None, 'Public snapshot path must stay in the declared cohort')
        suffix = name[len(cohort_root):].lstrip('/')
        expected_path = os.path.join(snapshot['cohort'][cohort_root], suffix) if suffix else snapshot['cohort'][cohort_root]
        record = receipt['records'].get(name, {})
        physical = record.get('physicalPath', '') if type(record) is dict else ''
        alias_name = (name.rsplit('/node_modules/', 1)[1] if '/node_modules/' in name else
                      name[len('node_modules/'):] if name.startswith('node_modules/') else '')
        alias_path = workspace.get(alias_name)
        link_target = (snapshot['cohort'][cohort_root] if entry['kind'] == 'link' and name == cohort_root else
                       os.path.normpath(os.path.join(os.path.dirname(expected_path), entry['target']))
                       if entry['kind'] == 'link' else '')
        is_workspace_alias = bool(alias_path and link_target == alias_path
                                  and not any(alias_path == root or alias_path.startswith(root + '/')
                                              for root in snapshot['cohort'].values()))
        if entry['kind'] == 'link':
            b.need(is_workspace_alias or any(link_target == root or link_target.startswith(root + '/')
                                             for root in snapshot['cohort'].values()),
                   'A public link must stay within a declared cohort or match its frozen workspace name')
        if (is_workspace_alias or secret.search(name) or secret.search(expected_path)
                or secret.search(physical) or (entry['kind'] == 'link' and secret.search(entry['target']))):
            current = name
            while True:
                required.add(current)
                if current == cohort_root: break
                current = current.rsplit('/', 1)[0]
    b.need(set(receipt['records']) == required, 'Public receipt must identify every sensitive path and ancestor')
    identity_keys = {'device', 'inode', 'mode', 'uid', 'gid', 'nlink', 'size', 'mtime_ns', 'ctime_ns'}
    for name, record in receipt['records'].items():
        b.need(name in entries and type(record) is dict and set(record) == {'physicalPath', 'identity', 'physicalIdentity'}
               and type(record['physicalPath']) is str and record['physicalPath'].startswith('/')
               and type(record['identity']) is dict and set(record['identity']) == identity_keys
               and type(record['physicalIdentity']) is dict and set(record['physicalIdentity']) == identity_keys
               and all(type(value) is int and value >= 0 for value in record['identity'].values())
               and all(type(value) is int and value >= 0 for value in record['physicalIdentity'].values())
               and all(entries[name].get(key) == value for key, value in record['identity'].items()),
               'Public pre-COLD metadata must match the captured baseline')
        root = next(key for key in snapshot['cohort'] if name == key or name.startswith(key + '/'))
        physical_root = snapshot['cohort'][root]
        allowed_roots = snapshot['cohort'].values() if entries[name]['kind'] == 'link' else (physical_root,)
        alias_name = (name.rsplit('/node_modules/', 1)[1] if '/node_modules/' in name else
                      name[len('node_modules/'):] if name.startswith('node_modules/') else '')
        b.need(any(record['physicalPath'] == path or record['physicalPath'].startswith(path + '/') for path in allowed_roots)
               or (entries[name]['kind'] == 'link' and alias_name in workspace
                   and record['physicalPath'] == workspace[alias_name]),
               'Public receipt physical paths must remain within the authorized cohort union')
        if entries[name]['kind'] != 'link':
            suffix = name[len(root):].lstrip('/')
            expected_path = os.path.join(physical_root, suffix) if suffix else physical_root
            b.need(record['physicalPath'] == expected_path and record['physicalIdentity'] == record['identity'],
                   'Public non-link physical identity must match the captured entry')
    return descriptor['sha256']


def check_proof(proof_raw, env):
    """Reconstruct the addendum from qualified source and retained native readbacks.

    This is an offline reconstruction. Live admission separately calls
    check_live_records and the installed-source, host, process and custody guards.
    """
    import json
    value = b.parsed(proof_raw)
    if value.get('schema') == 'sol-mac-control-continuation-r15-v1':
        import mac_control_r15
        return mac_control_r15.check(proof_raw, env)
    b.need(set(value) == {'schema', 'executionHost', 'baseline', *PROOF_ASSETS} and value['schema'] == PROOF_SCHEMA,
           'Complete explicit control-addendum proof required')
    host = b.host(value['executionHost'])
    b.need(host == env['campaign']['restoration']['executionHost'],
           'Control proof and restored executor must be the same actual host')
    raws = {name: b.unpack(value[name]) for name in PROOF_ASSETS}
    baseline = value['baseline']
    b.need(type(baseline) is dict and set(baseline) == {'path', 'sha256', 'bytes'}
           and baseline['path'] == BASELINE_PATH
           and b.digest(baseline['sha256']) and type(baseline['bytes']) is int
           and 0 < baseline['bytes'] <= b.PRIVATE_LIMIT, 'Exact independent baseline reference required')
    raws['baseline'] = env['readControlBaseline'](baseline)
    b.need(type(raws['baseline']) is bytes and len(raws['baseline']) == baseline['bytes']
           and b.sha(raws['baseline']) == baseline['sha256'], 'Resolved owner baseline differs')
    source = env['controlSource']; coercion = env['controlCoercion']; factory = env['controlFactory']
    source['support'].recheck(source['records'])
    decoded = {name: source['support'].exact_json(raw) for name, raw in raws.items()}
    pin = env['manifest'].get('controlAddendumSourceManifestSHA256')
    b.need(b.digest(pin) and source['manifestSHA256'] == pin, 'Qualified control source pin differs')
    qualification = coercion.bound_qualification(source, decoded['sourceQualification'])
    b.need(qualification['sourceManifestSHA256'] == pin, 'Control qualification source differs')
    b.need(b.sha(raws['ownerAuthorization']) == OWNER_AUTHORIZATION_SHA256,
           'Exact original owner authorization required')
    owner = decoded['ownerAuthorization']
    b.need(owner.get('schema') == 'uva123-control-addendum-owner-authorization'
           and owner.get('originalsRemainImmutable') is True
           and owner.get('nativeApprovalCreated') is False
           and owner.get('productWritePaths') == ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'],
           'Owner authorization scope differs')
    base = decoded['baseline']; base_binding = base.get('binding', {})
    env['controlSnapshot'].compare(base['snapshot'], base['snapshot'])
    public_install_sha = check_public_install(base['snapshot'], host, env)
    b.need(set(base) == {'schema', 'binding', 'snapshot', 'watcher'} and base['schema'] == 'sol-ignored-baseline-r15'
           and set(base_binding) == {'executionHost', 'taskIntentSHA256', 'caseCommit', 'caseIdentity',
                                     'sourceManifestSHA256', 'hostJobStartedAtEpoch', 'deadlineEpoch'}
           and type(base_binding['hostJobStartedAtEpoch']) in (int, float)
           and type(base_binding['deadlineEpoch']) in (int, float)
           and base_binding['hostJobStartedAtEpoch'] < base_binding['deadlineEpoch']
               <= base_binding['hostJobStartedAtEpoch'] + 16200
           and base_binding.get('executionHost') == host and base_binding.get('sourceManifestSHA256') == pin
           and base_binding.get('taskIntentSHA256') == factory.TASK_INTENT
           and base_binding.get('caseCommit') == '3c199f8ba92a808da542b387ef869dacf73cf9a2'
           and base_binding.get('caseIdentity') == base.get('snapshot', {}).get('worktree'),
           'Owner baseline must bind this source, host, case and original intent')
    proposal = decoded['proposal']
    b.need(type(proposal) is dict and set(proposal) == {'binding', 'document'}, 'Exact factory input and proposal required')
    binding = proposal['binding']
    b.need(binding.get('sourceDirectory') == CONTROL_SOURCE_DIRECTORY and binding.get('sourceManifestSHA256') == pin
           and binding.get('baseline') == baseline['path']
           and binding.get('baselineSHA256') == b.sha(raws['baseline'])
           and binding.get('baselineBytes') == len(raws['baseline'])
           and binding.get('executionHost') == host and binding.get('taskIntentSHA256') == factory.TASK_INTENT
           and binding.get('caseIdentity') == base_binding['caseIdentity']
           and binding.get('worktree') == b.CASE and binding.get('watchState') == WATCH_PATH
           and base['watcher'].get('statePath') == WATCH_PATH and base['watcher'].get('socketPath') == SOCKET_PATH,
           'Proposed controls must pin actual baseline, source, watcher and host')
    original = json.loads(source['files']['fixtures/original-relay-workflow.json'])
    document = factory.derive(original, binding)
    b.need(proposal['document'] == document, 'Actual proposed graph differs from qualified deterministic factory')
    watch = decoded['watcher']
    b.need(type(watch) is dict and set(watch) == {'before', 'after', 'snapshotCompletedMonotonicNS'}
           and type(watch['snapshotCompletedMonotonicNS']) is int,
           'Actual guard watcher progress receipt required')
    for state in (watch['before'], watch['after']):
        b.need(type(state) is dict and state.get('schema') == 'sol-ignored-watch-r15' and state.get('dirty') is False
               and state.get('baselineSHA256') == b.sha(raws['baseline'])
               and state.get('sourceManifestSHA256') == pin and state.get('worktree') == b.CASE
               and state.get('nonce') == base['watcher'].get('nonce')
               and state.get('pid') == base['watcher'].get('pid')
               and state.get('startTicks') == base['watcher'].get('startTimeTicks')
               and state.get('socketPath') == SOCKET_PATH
               and state.get('socketIdentity') == base['watcher'].get('socketIdentity')
               and (state.get('worktreeDevice'), state.get('worktreeInode')) ==
                   (base_binding['caseIdentity']['device'], base_binding['caseIdentity']['inode'])
               and (state.get('jobStart'), state.get('deadline')) ==
                   (base_binding['hostJobStartedAtEpoch'], base_binding['deadlineEpoch'])
               and type(state.get('sequence')) is int and type(state.get('drainedMonotonicNS')) is int,
               'Actual owner watcher evidence differs from immutable baseline')
    b.need(watch['after']['sequence'] > watch['before']['sequence']
           and watch['after']['drainedMonotonicNS'] > watch['snapshotCompletedMonotonicNS']
           and watch['after']['drainedMonotonicNS'] >= watch['before']['drainedMonotonicNS'],
           'Watcher must drain after completed baseline comparison')
    initial = decoded['initialDraft']; draft = decoded['draft']; published = decoded['publication']; preview = decoded['preview']
    b.need(type(draft) is dict and type(published) is dict and type(preview) is dict
           and all(draft.get(key) == document[key] for key in document if key != 'meta')
           and draft.get('active') is False and draft.get('activeVersionId') is None
           and preview.get('refusal') is None and type(preview.get('sprint')) is dict
           and draft.get('meta') == published.get('meta')
           and published.get('active') is True and published.get('isArchived') is False
           and published.get('id') == draft.get('id') and published.get('id') != original['documentID']
           and published.get('versionId') == draft.get('versionId') == published.get('activeVersionId')
           and all(published.get(key) == document[key] for key in document if key != 'meta'),
           'Actual preview, draft and published document must preserve the exact derived graph')
    require_factory_document(draft, document, initial)
    require_factory_document(published, document, initial)
    expected_packages = document['meta']['relay']['sprint']['work_packages']
    actual_packages = preview['sprint'].get('work_packages')
    b.need(type(actual_packages) is list and len(actual_packages) == len(expected_packages)
           and all(actual.get('id') == expected.get('id') and type(actual.get('checklist', [])) is list
                   and actual.get('checklist', []) == expected.get('checklist', [])
                   for actual, expected in zip(actual_packages, expected_packages)),
           'Actual compiled preview must retain every derived work-package control')
    version = published.get('activeVersion')
    b.need(type(version) is dict and version.get('workflowId') == draft['id'] == version.get('id')
           and version.get('versionId') == published['activeVersionId']
           and all(version.get(key) == document[key] for key in document if key != 'meta'),
           'Actual immutable published version differs from the derived graph')
    children = decoded['childEvents']
    b.need(type(initial) is dict and initial.get('id') == draft['id']
           and initial.get('active') is False and initial.get('activeVersionId') is None
           and type(initial.get('versionId')) is str and initial['versionId'] != draft['versionId']
           and type(initial.get('versionCounter')) is int and draft.get('versionCounter') == initial['versionCounter'] + 1
           and published.get('versionCounter') == draft.get('versionCounter')
           and initial.get('createdAt') == draft.get('createdAt')
           and type(children) is list, 'Actual original Archie draft and later owner-patched revision required')
    draft_body = {key: item for key, item in draft.items() if key not in ('checksum', 'activeVersion', 'runnable')}
    version_body = {key: item for key, item in version.items() if key != 'workflowId'}
    b.need(version_body == draft_body, 'Published immutable version must be the complete owner-patched draft')
    draft_calls = [event for event in children if event.get('type') == 'session.next.tool.called.1'
                   and event.get('data', {}).get('tool') == 'archie_draft_workflow']
    b.need(len(draft_calls) == 1 and type(draft_calls[0]['data'].get('input', {}).get('sprint')) is str,
           'One actual Archie draft tool call required')
    draft_call = draft_calls[0]
    b.need(source['support'].exact_json(draft_call['data']['input']['sprint'].encode()) ==
           document['meta']['relay']['sprint'], 'Actual Archie-authored sprint differs from the factory sprint')
    draft_success = [event for event in children if event.get('type') == 'session.next.tool.success.1'
                     and event.get('data', {}).get('callID') == draft_call['data'].get('callID')
                     and event.get('data', {}).get('assistantMessageID') == draft_call['data'].get('assistantMessageID')]
    b.need(len(draft_success) == 1 and draft_success[0]['seq'] > draft_call['seq']
           and len(draft_success[0]['data'].get('content', [])) == 1,
           'Actual successful Archie draft result required')
    draft_result = source['support'].exact_json(draft_success[0]['data']['content'][0]['text'].encode())
    b.need(draft_result.get('id') == initial['id'] and draft_result.get('published') is False,
           'Archie draft result must name the same new unpublished document')
    checksum = b.sha(json.dumps(version, sort_keys=True, ensure_ascii=False).encode())
    live = {key: item for key, item in published.items() if key not in ('checksum', 'activeVersion', 'runnable')}
    b.need(not live['tags'] and b.sha(json.dumps(live, sort_keys=True, ensure_ascii=False).encode()) == published.get('checksum'),
           'Live publication checksum differs from its actual document readback')
    publication = {'projectID': b.PROJECT, 'documentID': draft['id'], 'activeVersionID': version['versionId'],
                   'immutableVersionBodyChecksum': checksum, 'livePublicationChecksum': published.get('checksum')}
    events, admission, plan, context = (decoded[key] for key in ('parentEvents', 'admission', 'plan', 'context'))
    bindings = native_chain(events, admission, plan, context, publication=publication,
                            original_prefix=decoded['originalPrefix'], current_prefix=decoded['currentPrefix'])
    materialization = plan['data']['workflowBinding'].get('materialization')
    b.need(type(materialization) is dict and set(materialization) == {'schemaIdentifier', 'digest', 'byteLength'}
           and materialization.get('schemaIdentifier') == 'RelaySprint.Sprint' and b.digest(materialization.get('digest'))
           and type(materialization.get('byteLength')) is int and materialization['byteLength'] > 0,
           'Actual native materialization identity required')
    authored_sprint_sha = b.sha(json.dumps(preview['sprint'], sort_keys=True, ensure_ascii=False,
                                          separators=(',', ':')).encode())
    messages = [event for event in events if event['type'] == 'session.next.prompted.1'
                and event['seq'] < admission['seq']]
    message = decoded['ownerMessage']
    b.need(messages and messages[-1] == message and message['data'].get('messageID') == admission['data']['messageID']
           and owner['verbatim'] in message['data'].get('prompt', {}).get('text', ''),
           'Actual admitted direct owner message must carry the authorized addendum')
    catalog = decoded['catalog']
    b.need(type(catalog) is dict and set(catalog) == {'call', 'success', 'beforeSequence', 'beforePrefix', 'attempt'}
           and type(catalog['beforeSequence']) is int and catalog['beforeSequence'] >= b.BASELINE
           and catalog['beforePrefix'].get('throughSequence') == catalog['beforeSequence']
           and catalog['beforePrefix'].get('eventCount') == catalog['beforeSequence'] + 1
           and b.digest(catalog['beforePrefix'].get('rawEventsSHA256'))
           and b.digest(catalog['beforePrefix'].get('lastSealHash'))
           and catalog['call'] in events and catalog['success'] in events
           and catalog['call'].get('type') == 'session.next.tool.called.1'
           and catalog['call']['data'].get('tool') == 'maestro_workflows'
           and catalog['call']['data'].get('input') == {'workflow': draft['id']}
           and catalog['success'].get('type') == 'session.next.tool.success.1'
           and catalog['success']['data'].get('callID') == catalog['call']['data'].get('callID')
           and catalog['beforeSequence'] < catalog['call']['seq'] < catalog['success']['seq'] < plan['seq'],
           'Actual successful workflow catalog lookup required before native planning')
    catalog_attempt = b.parsed(b.unpack(catalog['attempt']))
    b.need(catalog_attempt.get('schema') == 'sol-native-control-plan-phase-r15-attempt'
           and catalog_attempt.get('phase') == 'catalog' and catalog_attempt.get('state') == 'attempted'
           and catalog_attempt.get('executionHost') == host
           and catalog_attempt.get('sourceManifestSHA256') == env['manifestSHA256']
           and catalog_attempt.get('beforeSequence') == catalog['beforeSequence']
           and catalog_attempt.get('before', {}).get('prefix') == catalog['beforePrefix']
           and catalog_attempt.get('automaticRetryAllowed') is False,
           'Actual exclusive catalog attempt and its pre-admission prefix required')
    content = catalog['success']['data'].get('content', [])
    b.need(type(content) is list and len(content) == 1 and content[0].get('type') == 'text',
           'Actual catalog response text required')
    catalog_value = json.loads(content[0]['text'])
    workflows = catalog_value.get('workflows', [])
    b.need(catalog_value.get('projectID') == b.PROJECT and catalog_value.get('unavailable') == []
           and type(workflows) is list and len(workflows) == 1
           and workflows[0].get('id') == draft['id'] and workflows[0].get('publishedVersionID') == version['versionId']
           and workflows[0].get('parameters') == factory.PARAMETERS,
           'Actual catalog must return this published version and original six parameters')
    b.need(decoded['originalPrefix'] == env['campaign']['restoration']['sharedSealedAncestor'],
           'Original 7756 sealed history must remain unchanged')
    return {'proofSHA256': b.sha(proof_raw), 'executionHost': host, 'sourceManifestSHA256': pin,
            'qualificationSHA256': b.sha(raws['sourceQualification']), 'documentID': draft['id'],
            'publishedVersionID': version['versionId'], 'publication': publication,
            'authoredSprintSHA256': authored_sprint_sha, 'materialization': materialization,
            'catalogAfterSeq': catalog['beforeSequence'], 'catalogCallEventID': catalog['call']['id'],
            'publicInstallSHA256': public_install_sha, **bindings}


def live_guard(proof_raw, transport, env, *, expected=None, idle=True, admission=False):
    """Recheck the qualified addendum against current Linux custody and SQLite."""
    import json
    import sys
    import types
    from pathlib import Path
    b.need(sys.platform.startswith('linux') and env.get('controlInstalled') is True,
           'Actual installed qualified Linux control sources required')
    checked = env['checkControlAddendumProof'](proof_raw)
    proof = b.parsed(proof_raw)
    values = {name: json.loads(b.unpack(proof[name])) for name in
              ('proposal', 'plan', 'context', 'parentEvents', 'childEvents', 'originalPrefix', 'currentPrefix', 'catalog')}
    binding = values['proposal']['binding']
    b.need(binding['sourceDirectory'] == str(env['controlSource']['directory']), 'Installed control source location differs')
    env['controlSource']['support'].recheck(env['controlSource']['records'])
    current = env['restore'].load_context(Path(transport), env['campaign']['restoration']['transportPins'])
    b.need(current['proof'] == env['campaign']['restoration'], 'Current restoration changed')
    helper = env['restore']
    helper._filesystem.host_readback(helper, current['binding'])
    filesystem = helper.verify_cohort_files(current['binding'])
    state = helper.state(current['binding'], False)
    credential, credential_proof = env['guard'].current_credential(env['campaign'], env, require_valid=admission)
    b.need(credential['executionHost'] == checked['executionHost']
           and credential['gateSHA256'] == env['campaign']['cold']['gateSHA256'],
           'Current credential is not bound to the same actual executor')
    env['nativeModules']['permissions_v11'].new_arm_absent(env['nativeModules']['continuation_r11'])
    args = types.SimpleNamespace(source_directory=binding['sourceDirectory'], source_manifest_sha256=checked['sourceManifestSHA256'],
        baseline=binding['baseline'], baseline_sha256=proof['baseline']['sha256'], baseline_bytes=proof['baseline']['bytes'],
        watch_state=binding['watchState'], phase='wp0', worktree=b.CASE)
    watch = env['controlGuard'].verify(args)
    b.need(type(watch) is dict and set(watch) == {'before', 'after', 'snapshotCompletedMonotonicNS'},
           'Actual watcher progress receipt required')
    g = env['guard']
    with g.database() as db:
        preserved = helper.verify_preserved_prefixes(db, current['binding'])
        check_live_records(db, values['parentEvents'], values['childEvents'], values['plan'], values['context'],
                           values['originalPrefix'], values['currentPrefix'], g)
        b.need(g.prefix(db, values['catalog']['beforeSequence']) == values['catalog']['beforePrefix'],
               'Actual native catalog admission prefix differs')
        b.need(g.regular(Path(b.ROOT) / 'operator/native-control-addendum-r15/catalog/attempt.json', mode=0o600)
               == b.unpack(values['catalog']['attempt']), 'Actual exclusive catalog attempt changed')
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (b.SID,)).fetchone()[0]
        b.need(type(head) is int and (expected is None or head == expected)
               and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (b.SID,)).fetchone() == (head,),
               'Actual parent head changed')
        b.need(db.execute('SELECT project_id,parent_id,directory FROM session WHERE id=?', (b.SID,)).fetchone()
               == (b.PROJECT, None, b.CASE), 'Parent session placement changed')
        tail = g.events_after(db, values['currentPrefix']['throughSequence'])
        forbidden = ('task', 'Task', 'maestro_record_plan_revision', 'maestro_record_context',
                     'maestro_present_approval', 'maestro_record_approval', 'maestro_grant_authorization', 'maestro_arsenal_execute')
        b.need(not any(e['type'].startswith(('maestro.approval.', 'maestro.authorization.', 'maestro.dispatch.'))
                       for e in tail) and not any(e['type'] == 'session.next.tool.called.1'
                       and e['data'].get('tool') in forbidden for e in tail),
               'Unexpected new plan, Task or execution authority after addendum')
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        b.need(db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
               and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,),
               'Native scheduler is active')
        if idle:
            b.need(pending == 0 and b.native_terminal(g.parent_tail(db, head)), 'Actual idle terminal boundary required')
    q = env['nativeModules']['continuation_r11']
    active = q.get_data('/api/session/active')
    if idle:
        b.need(active == {}, 'Native runtime is active')
    info = q.get_data('/api/session/' + b.SID)
    b.need(info.get('id') == b.SID and info.get('projectID') == b.PROJECT and info.get('parentID') is None
           and info.get('agent') == 'maestro' and info.get('location', {}).get('directory') == b.CASE,
           'Native Session API identity differs')
    b.need(q.get_data('/api/session/' + b.SID + '/permission-rules') == env['campaign']['restoration']['currentPolicy']['rules'],
           'Actual original permission rules differ')
    return {'schema': 'sol-native-control-addendum-live-guard-r15', 'executionHost': checked['executionHost'],
            'sourceManifestSHA256': env['manifestSHA256'], 'controlSourceManifestSHA256': checked['sourceManifestSHA256'],
            'proofSHA256': checked['proofSHA256'], 'parentHead': head, 'baselinePrefix': values['originalPrefix'],
            'currentRestoration': {'proof': current['proof'], 'currentState': state, 'filesystem': filesystem,
                                   'nativeBoundary': preserved},
            'credentialCurrent': credential, 'credentialEvidence': credential_proof,
            'watcher': watch, 'active': active, 'pendingInputs': pending,
            **({'continuationWindow': env['captureContinuationState'](),
                'continuationWindowProgress': env['continuationWindowProgress']}
               if 'continuationWindowProgress' in env else {}),
            'nativeInputSubmitted': False, 'executionAuthorityCreated': False}


RETAINED_AUTHORING_SOURCE_SHA256 = '3fb7f1cd8a14eb1a20611abcc064e11ae1bcab634c921e3d56b5079b4a14adcb'


def prepare_authoring(campaign_raw, prelude_raw, env, manifest, expected, *, retained=False):
    """Prepare the first native authoring turn, without submitting it."""
    import json
    b.need(manifest == env['manifestSHA256'] or retained is True and manifest == RETAINED_AUTHORING_SOURCE_SHA256,
           'New authoring preparation must use current qualified source or known retained producer')
    p = env['prepare']
    campaign = p.campaign(campaign_raw, env); env['campaign'] = campaign
    prelude = b.parsed(prelude_raw)
    keys = {'schema', 'executionHost', 'proposal', 'sourceQualification', 'baseline', 'watcher', 'ownerAuthorization'}
    b.need(set(prelude) == keys and prelude['schema'] == 'sol-native-control-addendum-prelude-r15'
           and prelude['executionHost'] == campaign['restoration']['executionHost']
           and type(expected) is int and expected >= b.BASELINE, 'Explicit first-phase host and prelude required')
    source = env['controlSource']; factory = env['controlFactory']
    source['support'].recheck(source['records'])
    raws = {name: b.unpack(prelude[name]) for name in ('proposal', 'sourceQualification', 'watcher', 'ownerAuthorization')}
    values = {name: source['support'].exact_json(raw) for name, raw in raws.items()}
    pin = env['manifest']['controlAddendumSourceManifestSHA256']
    qualified = env['controlCoercion'].bound_qualification(source, values['sourceQualification'])
    b.need(qualified['sourceManifestSHA256'] == pin == source['manifestSHA256'], 'Qualified control source differs')
    b.need(b.sha(raws['ownerAuthorization']) == OWNER_AUTHORIZATION_SHA256, 'Exact owner authorization required')
    owner = values['ownerAuthorization']; descriptor = prelude['baseline']
    b.need(type(descriptor) is dict and set(descriptor) == {'path', 'sha256', 'bytes'}
           and descriptor.get('path') == BASELINE_PATH and b.digest(descriptor['sha256']) and type(descriptor['bytes']) is int
           and 0 < descriptor['bytes'] <= b.PRIVATE_LIMIT, 'Independent owner baseline reference required')
    raw = env['readControlBaseline'](descriptor)
    b.need(len(raw) == descriptor['bytes'] and b.sha(raw) == descriptor['sha256'], 'Owner baseline changed')
    baseline = source['support'].exact_json(raw); binding = baseline['binding']
    env['controlSnapshot'].compare(baseline['snapshot'], baseline['snapshot'])
    check_public_install(baseline['snapshot'], prelude['executionHost'], env)
    b.need(baseline.get('schema') == 'sol-ignored-baseline-r15'
           and binding.get('executionHost') == prelude['executionHost']
           and binding.get('sourceManifestSHA256') == pin and binding.get('taskIntentSHA256') == factory.TASK_INTENT
           and binding.get('caseCommit') == '3c199f8ba92a808da542b387ef869dacf73cf9a2'
           and binding.get('caseIdentity') == baseline['snapshot'].get('worktree'), 'Exact owner baseline binding required')
    proposal = values['proposal']; b.need(set(proposal) == {'binding', 'document'}, 'Exact factory proposal required')
    args = proposal['binding']
    b.need(args.get('sourceDirectory') == CONTROL_SOURCE_DIRECTORY and args.get('baseline') == descriptor['path']
           and args.get('baselineSHA256') == descriptor['sha256']
           and args.get('baselineBytes') == descriptor['bytes'] and args.get('executionHost') == prelude['executionHost']
           and args.get('sourceManifestSHA256') == pin and args.get('caseIdentity') == binding['caseIdentity']
           and args.get('watchState') == WATCH_PATH and baseline['watcher']['statePath'] == WATCH_PATH
           and baseline['watcher'].get('socketPath') == SOCKET_PATH, 'Factory must bind actual baseline and watcher')
    original = source['support'].exact_json(source['files']['fixtures/original-relay-workflow.json'])
    b.need(proposal['document'] == factory.derive(original, args), 'Actual authoring proposal differs from qualified factory')
    watch = values['watcher']
    b.need(set(watch) == {'before', 'after', 'snapshotCompletedMonotonicNS'}
           and watch['after']['sequence'] > watch['before']['sequence']
           and watch['after']['drainedMonotonicNS'] > watch['snapshotCompletedMonotonicNS']
           and all(item.get('dirty') is False and item.get('baselineSHA256') == descriptor['sha256']
                   and item.get('sourceManifestSHA256') == pin and item.get('nonce') == baseline['watcher']['nonce']
                   and item.get('pid') == baseline['watcher']['pid']
                   and item.get('startTicks') == baseline['watcher']['startTimeTicks']
                   and item.get('socketPath') == SOCKET_PATH
                   and item.get('socketIdentity') == baseline['watcher']['socketIdentity']
                   and item.get('worktree') == b.CASE for item in (watch['before'], watch['after'])),
           'Actual watcher progress required before authoring')
    text = (owner['verbatim'] + '\n\nPrepare only the separately versioned Relay control addendum below. '
            'Use exactly one foreground native task with subagent_type archie to author this proposal; '
            'the child may use only the required skill loading and archie_draft_workflow, without shell or Git. '
            'Pass exactly the provided sprint JSON to archie_draft_workflow. The owner will separately patch '
            'the same unpublished draft to the complete proposed graph. Return the actual '
            'draft and native task records, then stop. Do not publish, change permissions, approve, grant, arm, '
            'dispatch a product Task, modify product files, or fabricate any native result.\n\n'
            'Exact archie_draft_workflow input:\n' + b.encoded({
                'name': proposal['document']['name'], 'description': proposal['document']['description'],
                'sprint': b.encoded(proposal['document']['meta']['relay']['sprint']).decode()}).decode())
    request = b.encoded({'prompt': {'text': text}, 'delivery': 'queue', 'resume': True})
    return {'schema': 'sol-native-control-authoring-preparation-r15', 'phase': 'authoring',
            'executionHost': prelude['executionHost'], 'sourceManifestSHA256': manifest,
            'campaign': campaign['descriptor'], 'prelude': b.asset(prelude_raw),
            'expectedSequence': expected, 'request': b.asset(request),
            'nativeInputSubmitted': False, 'executionAuthorityCreated': False}


def authoring_execute(mode, campaign_raw, prepared_raw, transport, env, *, inspection_raw=None, retained_observe=False):
    """One exclusive authoring attempt; an uncertain response can only be observed."""
    import json
    import os
    import stat
    import types
    from pathlib import Path
    b.need(mode in ('inspect', 'admit', 'observe') and env.get('controlInstalled') is True,
           'Actual installed control source and explicit authoring mode required')
    b.need(not retained_observe or mode == 'observe', 'Retained producer preparation is observation-only')
    prepared = b.parsed(prepared_raw)
    rebuilt = prepare_authoring(campaign_raw, b.unpack(prepared['prelude']), env,
                                  prepared['sourceManifestSHA256'], prepared['expectedSequence'],
                                  retained=retained_observe)
    b.need(prepared == rebuilt and (prepared['sourceManifestSHA256'] == env['manifestSHA256']
           or retained_observe and mode == 'observe'
           and prepared['sourceManifestSHA256'] == RETAINED_AUTHORING_SOURCE_SHA256),
           'Authoring preparation differs from qualified prelude')
    prelude = b.parsed(b.unpack(prepared['prelude']))
    proposal = b.parsed(b.unpack(prelude['proposal'])); binding = proposal['binding']
    b.need(binding['sourceDirectory'] == str(env['controlSource']['directory']), 'Installed control source location differs')
    g = env['guard']; helper = env['restore']; root = Path(b.ROOT) / 'operator' / 'native-control-addendum-r15'
    folder = root / 'authoring'; context = helper.load_context(Path(transport), env['campaign']['restoration']['transportPins'])
    if mode == 'observe':
        attempt_raw = g.regular(folder / 'attempt.json', mode=0o600); attempt = b.parsed(attempt_raw)
        b.need(attempt.get('schema') == 'sol-native-control-authoring-attempt-r15'
               and attempt.get('state') == 'attempted' and attempt.get('executionHost') == prepared['executionHost']
               and attempt.get('sourceManifestSHA256') == prepared['sourceManifestSHA256']
               and attempt.get('beforeSequence') == prepared['expectedSequence']
               and attempt.get('automaticRetryAllowed') is False
               and attempt['preparationSHA256'] == b.sha(prepared_raw) and attempt['requestSHA256'] == prepared['request']['sha256'],
               'Actual original authoring attempt required')
        b.need(context['proof'] == env['campaign']['restoration'], 'Actual current restoration changed')
        helper._filesystem.host_readback(helper, context['binding'])
        filesystem = helper.verify_cohort_files(context['binding'])
        credential, credential_proof = g.current_credential(env['campaign'], env, require_valid=False)
        b.need(credential['executionHost'] == prepared['executionHost']
               and credential['gateSHA256'] == env['campaign']['cold']['gateSHA256'],
               'Observed credential and executor changed')
        watcher = env['controlGuard'].verify(types.SimpleNamespace(
            source_directory=binding['sourceDirectory'], source_manifest_sha256=binding['sourceManifestSHA256'],
            baseline=prelude['baseline']['path'], baseline_sha256=prelude['baseline']['sha256'],
            baseline_bytes=prelude['baseline']['bytes'], watch_state=binding['watchState'], phase='wp0', worktree=b.CASE))
        b.need(type(watcher) is dict and set(watcher) == {'before', 'after', 'snapshotCompletedMonotonicNS'}
               and watcher['before']['nonce'] == attempt['watcher']['after']['nonce']
               and watcher['before']['sequence'] >= attempt['watcher']['after']['sequence'],
               'Post-authoring watcher must preserve the actual pre-admission identity and progress')
        with g.database() as db:
            preserved = helper.verify_preserved_prefixes(db, context['binding'])
            baseline = g.prefix(db, b.BASELINE)
            b.need(baseline == env['campaign']['restoration']['sharedSealedAncestor'], 'Original prefix changed')
            head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (b.SID,)).fetchone()[0]
            events = g.events_after(db, prepared['expectedSequence'], head)
            pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
            event_prefix = g.prefix(db, head)
        active = env['nativeModules']['continuation_r11'].get_data('/api/session/active')
        response_path = folder / 'response.json'
        response = None
        if os.path.lexists(response_path):
            response_raw = g.regular(response_path, mode=0o600); response_value = b.parsed(response_raw)
            b.need(response_value.get('state') in ('admitted', 'response-uncertain')
                   and all(response_value.get(key) == attempt[key] for key in
                           ('preparationSHA256', 'requestSHA256', 'inspectionSHA256', 'beforeSequence',
                            'executionHost', 'sourceManifestSHA256', 'automaticRetryAllowed')),
                   'Actual authoring response must bind the original exclusive attempt')
            response = b.asset(response_raw)
        return {'schema': 'sol-native-control-authoring-observation-r15', 'executionHost': prepared['executionHost'],
                'sourceManifestSHA256': env['manifestSHA256'],
                'producerSourceManifestSHA256': prepared['sourceManifestSHA256'], 'preparationSHA256': b.sha(prepared_raw),
                'attemptSHA256': b.sha(attempt_raw), 'parentHead': head, 'eventPrefix': event_prefix,
                'events': events, 'active': active, 'pendingInputs': pending, 'restoredNativePrefixes': preserved,
                'filesystem': filesystem, 'credentialCurrent': credential, 'credentialEvidence': credential_proof,
                'watcher': watcher, 'response': response,
                'nativeInputSubmittedByObserver': False, 'executionAuthorityCreated': False}
    legacy = env['prepare'].prepare_plan(campaign_raw, env['manifestSHA256'], env)
    legacy['expectedSequence'] = prepared['expectedSequence']
    def current_guard():
        result = g.guard(legacy, context, env, expected=prepared['expectedSequence'], idle=True, admission=True)
        receipt = env['controlGuard'].verify(types.SimpleNamespace(
            source_directory=binding['sourceDirectory'], source_manifest_sha256=binding['sourceManifestSHA256'],
            baseline=prelude['baseline']['path'], baseline_sha256=prelude['baseline']['sha256'],
            baseline_bytes=prelude['baseline']['bytes'], watch_state=binding['watchState'], phase='wp0', worktree=b.CASE))
        b.need(type(receipt) is dict and set(receipt) == {'before', 'after', 'snapshotCompletedMonotonicNS'},
               'Actual pre-authoring watcher comparison required')
        return result, receipt
    before, watcher = current_guard()
    b.need(not any(os.path.lexists(folder / name) for name in ('attempt.json', 'response.json')),
           'Original authoring already attempted; observe without another POST')
    inspection = {'schema': 'sol-native-control-authoring-inspection-r15', 'state': 'inspected',
        'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
        'preparationSHA256': b.sha(prepared_raw), 'requestSHA256': prepared['request']['sha256'],
        'beforeSequence': prepared['expectedSequence'], 'before': before, 'watcher': watcher,
        'nativeInputSubmitted': False, 'executionAuthorityCreated': False}
    if mode == 'inspect':
        return inspection
    supplied = b.parsed(inspection_raw)
    for name in ('schema', 'state', 'executionHost', 'sourceManifestSHA256', 'preparationSHA256',
                 'requestSHA256', 'beforeSequence', 'nativeInputSubmitted', 'executionAuthorityCreated'):
        b.need(supplied.get(name) == inspection[name], 'Matching actual authoring inspection required')
    b.need(supplied['before']['baselinePrefix'] == before['baselinePrefix'], 'Original prefix changed after inspection')
    for directory in (root, folder):
        if not os.path.lexists(directory):
            os.mkdir(directory, 0o700)
        info = directory.lstat()
        b.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
               and directory.resolve(strict=True) == directory, 'Private new control namespace required')
    def exclusive(path, raw):
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(fd)
        finally: os.close(fd)
    exclusive(folder / 'prepared.json', prepared_raw)
    request_raw = b.unpack(prepared['request']); exclusive(folder / 'request.json', request_raw)
    before, watcher = current_guard()
    attempt = {'schema': 'sol-native-control-authoring-attempt-r15', 'state': 'attempted',
               'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
               'preparationSHA256': b.sha(prepared_raw), 'requestSHA256': b.sha(request_raw),
               'inspectionSHA256': b.sha(inspection_raw), 'beforeSequence': prepared['expectedSequence'],
               'before': before, 'watcher': watcher, 'automaticRetryAllowed': False}
    exclusive(folder / 'attempt.json', b.encoded(attempt))
    try:
        response = env['engine'].post(request_raw, env['io'])
        b.need(response.get('httpStatus') == 200, 'Only actual HTTP 200 confirms native admission')
        result = dict(attempt, state='admitted', nativeInputSubmitted=True, **response)
    except Exception as error:
        result = dict(attempt, state='response-uncertain', nativeInputSubmitted='unknown', errorType=type(error).__name__)
    exclusive(folder / 'response.json', b.encoded(result))
    return result


def stage_c6_adapter(proof_raw, transport, env, *, expected):
    """Materialize only the source-attributed, reversible new C6 fixture copies."""
    import os
    import stat
    import subprocess
    from pathlib import Path
    b.need(env.get('controlInstalled') is True, 'Installed qualified control source required')
    checked = env['checkControlAddendumProof'](proof_raw)
    b.need(expected == b.parsed(b.unpack(b.parsed(proof_raw)['currentPrefix']))['throughSequence'],
           'C6 stage must begin at the exact observed control terminal prefix')
    before = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    runtime = Path(b.ROOT) / 'runtime'
    b.need(runtime.resolve(strict=True) == runtime, 'Canonical exact runtime required')
    head = subprocess.run(['git', '-C', str(runtime), 'rev-parse', 'HEAD'], check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30).stdout.decode().strip()
    adapter = env['controlC6Adapter']
    original_dir = runtime / 'modules/maestro/coordination/test/fixture'
    originals = {name: env['guard'].regular(original_dir / name) for name in adapter.SOURCE_PINS}
    bundle = adapter.build_c6_adapter(head, originals, checked)
    b.need(adapter.reverse_c6_adapter(bundle) == originals, 'Actual C6 adapter must reverse to pinned originals')
    root = Path(b.ROOT) / 'operator/native-control-addendum-r15'
    target = root / 'c6-adapter'; fixture = target / 'modules/maestro/coordination/test/fixture'
    b.need(not os.path.lexists(target), 'One exclusive C6 adapter per native control namespace')
    for directory in (root, target, target/'modules', target/'modules/maestro', target/'modules/maestro/coordination',
                      target/'modules/maestro/coordination/test', fixture):
        if not os.path.lexists(directory): os.mkdir(directory, 0o700)
        info = directory.lstat()
        b.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
               and directory.resolve(strict=True) == directory, 'Private C6 adapter tree required')
    for name, raw in bundle['files'].items():
        fd = os.open(fixture / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    manifest_raw = env['nativeFiles']['historical-c6-manifest-v11.json']
    fd = os.open(target / 'case-manifest.json', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(manifest_raw); stream.flush(); os.fsync(stream.fileno())
    for link, destination in ((target/'modules/maestro/coordination/src', runtime/'modules/maestro/coordination/src'),
                              (target/'node_modules', runtime/'node_modules')):
        b.need(destination.resolve(strict=True) == destination, 'Canonical installed runtime dependency required')
        os.symlink(str(destination), link)
    directory_fd = os.open(fixture, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(directory_fd)
    finally: os.close(directory_fd)
    after = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    return {'schema': 'sol-control-addendum-c6-adapter-stage-r15', 'proofSHA256': checked['proofSHA256'],
            'adapterSHA256': bundle['adapterSHA256'], 'metadata': bundle['metadata'],
            'fixtureDirectory': str(fixture), 'caseManifestSHA256': b.sha(manifest_raw),
            'sourceManifestSHA256': env['manifestSHA256'],
            'before': before, 'after': after,
            'nativeInputSubmitted': False, 'executionAuthorityCreated': False}


def bind_c6_readback(readback_raw, proof_raw, originals, adapter_metadata, env, *, mac_fixture=None):
    """Replay the old C6 assertions with only the qualified derived fixture hashes."""
    import copy
    import json
    import types
    checked = env['checkControlAddendumProof'](proof_raw)
    if checked['executionHost'].get('kind') == 'mac-local':
        import mac_c6_r15
        import mac_host_r15
        host = mac_host_r15.validate_host(checked['executionHost'])
        b.need(type(mac_fixture) is dict and set(mac_fixture) == {'result', 'run', 'job'},
               'Exact authenticated Linux fixture result, run and job required')
        result = mac_fixture['result']
        mac_c6_r15.check_hosted_job(result, mac_fixture['run'], mac_fixture['job'], result['runtimeCommit'])
        b.need(result.get('schema') == 'sol-mac-c6-linux-result-r15-v1'
               and result.get('fixtureStatus') == 'PASS' and result.get('nativeEventsCreated') is False
               and result.get('executionPlatform') == 'linux' and result.get('macHostID') == host['hostID']
               and result.get('planID') == checked['planRevisionID']
               and result.get('contextID') == checked['contextRecordID']
               and result.get('runtimeCommit') == host['runtimeCommit']
               and result.get('readbackSHA256') == b.sha(readback_raw),
               'Actual Linux fixture and Mac native boundary differ')
        bundle = mac_c6_r15.derive(originals, checked, host['caseWorktree'], result['runtimeCommit'])
        b.need(mac_c6_r15.reverse(bundle) == originals and bundle['metadata'] == adapter_metadata
               and bundle['adapterSHA256'] == result['adapterSHA256'], 'Mac C6 source adapter differs')
        proof = b.parsed(proof_raw); catalog = json.loads(b.unpack(proof['catalog']))
        bindings = {'sessionID': b.SID, 'projectID': b.PROJECT, 'runtimeRevision': result['runtimeCommit'],
                    'planRevisionID': checked['planRevisionID'], 'contextRecordID': checked['contextRecordID'],
                    'revisionHash': checked['revisionHash'], 'contextHash': checked['contextHash'],
                    'catalogAfterSeq': checked['catalogAfterSeq'], 'catalogCallEventID': catalog['call']['id'],
                    'catalogSuccessEventID': catalog['success']['id'], 'c6ReadbackSHA256': b.sha(readback_raw),
                    'reviewerReadableOutputDirectory': host['profileRoot'] + '/data/orchestra/tool-output',
                    'hostRun': result['runID'], 'hostJob': result['jobID'], 'hostAttempt': result['attempt']}
        original = env['nativeModules']['c6_evidence_v5']
        namespace = dict(vars(original))
        namespace['SOURCE_PINS'] = {name: (field, bundle['sha256'][name])
                                    for name, (field, _) in original.SOURCE_PINS.items()}
        function = original.validate_readback
        validator = types.FunctionType(function.__code__, namespace, function.__name__,
                                       function.__defaults__, function.__closure__)
        observed = validator(readback_raw, bindings, '3c199f8ba92a808da542b387ef869dacf73cf9a2',
                             'e31ac27d009ee9112a62ebce499f7f0b12225614')
        return {'schema': 'sol-mac-c6-readback-binding-r15-v1', 'proofSHA256': checked['proofSHA256'],
                'executionHost': host, 'fixtureHostActions': {'runID': result['runID'], 'jobID': result['jobID'],
                                                               'attempt': result['attempt']},
                'adapterSHA256': bundle['adapterSHA256'], 'originalSourceSHA256': dict(original.SOURCE_PINS),
                'derivedSourceSHA256': bundle['sha256'], 'bindings': bindings,
                'readbackSHA256': b.sha(readback_raw), 'result': observed['result'],
                'oldSourceRelabeled': False, 'executionAuthorityCreated': False}
    b.need(mac_fixture is None, 'Mac fixture evidence cannot be used for a legacy Linux proof')
    adapter = env['controlC6Adapter']
    bundle = adapter.build_c6_adapter(adapter.RUNTIME_HEAD, originals, checked)
    b.need(adapter.reverse_c6_adapter(bundle) == originals and bundle['metadata'] == adapter_metadata,
           'Exact reversible C6 adapter provenance required')
    proof = b.parsed(proof_raw); catalog = json.loads(b.unpack(proof['catalog']))
    host = checked['executionHost']
    bindings = {'sessionID': b.SID, 'projectID': b.PROJECT, 'runtimeRevision': b.RUNTIME,
                'planRevisionID': checked['planRevisionID'], 'contextRecordID': checked['contextRecordID'],
                'revisionHash': checked['revisionHash'], 'contextHash': checked['contextHash'],
                'catalogAfterSeq': checked['catalogAfterSeq'], 'catalogCallEventID': catalog['call']['id'],
                'catalogSuccessEventID': catalog['success']['id'], 'c6ReadbackSHA256': b.sha(readback_raw),
                'reviewerReadableOutputDirectory': b.ROOT + '/data/orchestra/tool-output',
                'hostRun': host['runID'], 'hostJob': host['jobID'], 'hostAttempt': host['attempt']}
    original = env['nativeModules']['c6_evidence_v5']
    source_pins = copy.deepcopy(original.SOURCE_PINS)
    b.need(set(source_pins) == set(bundle['sha256']), 'Exact historical C6 source roster required')
    for name, (field, original_sha) in source_pins.items():
        b.need(original_sha == adapter.SOURCE_PINS[name], 'Original C6 checker pin differs')
        source_pins[name] = (field, bundle['sha256'][name])
    namespace = dict(vars(original)); namespace['SOURCE_PINS'] = source_pins
    validator = types.FunctionType(original.validate_readback.__code__, namespace,
                                   original.validate_readback.__name__, original.validate_readback.__defaults__,
                                   original.validate_readback.__closure__)
    result = validator(readback_raw, bindings, '3c199f8ba92a808da542b387ef869dacf73cf9a2',
                       'e31ac27d009ee9112a62ebce499f7f0b12225614')
    return {'schema': 'sol-control-addendum-c6-readback-binding-r15',
            'proofSHA256': checked['proofSHA256'], 'adapterSHA256': bundle['adapterSHA256'],
            'originalSourceSHA256': dict(adapter.SOURCE_PINS), 'derivedSourceSHA256': bundle['sha256'],
            'bindings': bindings, 'readbackSHA256': b.sha(readback_raw), 'result': result['result'],
            'oldSourceRelabeled': False, 'executionAuthorityCreated': False}


def c6_launch(proof_raw, transport, env, *, expected):
    b.need(expected == b.parsed(b.unpack(b.parsed(proof_raw)['currentPrefix']))['throughSequence'],
           'C6 launch must begin at the exact observed control terminal prefix')
    before = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    process = before['credentialCurrent']['process']
    identity = {key: process[key] for key in env['launch'].IDENTITY}
    b.need(type(identity['startTimeTicks']) is int and identity['startTimeTicks'] > 0,
           'Actual process start ticks required')
    identity['startTimeTicks'] = str(identity['startTimeTicks'])
    return env['launch'].capture(identity, before['executionHost'])


def execute_c6(proof_raw, stage_raw, launch_raw, transport, env, *, expected):
    """Execute the qualified derived C6 at most once and retain both live guards."""
    import json
    import os
    import signal
    import stat
    import subprocess
    from pathlib import Path
    b.need(env.get('controlInstalled') is True, 'Installed source required')
    checked = env['checkControlAddendumProof'](proof_raw); stage = b.parsed(stage_raw)
    b.need(expected == b.parsed(b.unpack(b.parsed(proof_raw)['currentPrefix']))['throughSequence'],
           'C6 must execute at the exact observed control terminal prefix')
    b.need(stage.get('schema') == 'sol-control-addendum-c6-adapter-stage-r15'
           and stage.get('proofSHA256') == checked['proofSHA256']
           and stage.get('sourceManifestSHA256') == env['manifestSHA256']
           and stage.get('nativeInputSubmitted') is False and stage.get('executionAuthorityCreated') is False,
           'Exact qualified C6 adapter stage required')
    runtime = Path(b.ROOT) / 'runtime'; fixture = Path(stage['fixtureDirectory'])
    wanted = Path(b.ROOT) / 'operator/native-control-addendum-r15/c6-adapter/modules/maestro/coordination/test/fixture'
    b.need(fixture == wanted and fixture.resolve(strict=True) == fixture, 'Exact private adapter location required')
    adapter = env['controlC6Adapter']; original_dir = runtime / 'modules/maestro/coordination/test/fixture'
    originals = {name: env['guard'].regular(original_dir / name) for name in adapter.SOURCE_PINS}
    actual_head = subprocess.run(['git', '-C', str(runtime), 'rev-parse', 'HEAD'], check=True,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30).stdout.decode().strip()
    bundle = adapter.build_c6_adapter(actual_head, originals, checked)
    b.need(adapter.reverse_c6_adapter(bundle) == originals and bundle['metadata'] == stage['metadata']
           and bundle['adapterSHA256'] == stage['adapterSHA256'], 'Derived adapter no longer matches its stage')
    for name, raw in bundle['files'].items():
        b.need(env['guard'].regular(fixture / name, mode=0o400) == raw, 'Derived C6 fixture changed')
    adapter_root = Path(b.ROOT) / 'operator/native-control-addendum-r15/c6-adapter'
    links = ((adapter_root / 'modules/maestro/coordination/src', runtime / 'modules/maestro/coordination/src'),
             (adapter_root / 'node_modules', runtime / 'node_modules'))
    for link, destination in links:
        b.need(link.is_symlink() and os.readlink(link) == str(destination)
               and destination.resolve(strict=True) == destination, 'Exact runtime adapter link required')
    manifest_path = Path(b.ROOT) / 'operator/native-control-addendum-r15/c6-adapter/case-manifest.json'
    b.need(env['guard'].regular(manifest_path, mode=0o400) == env['nativeFiles']['historical-c6-manifest-v11.json']
           and b.sha(env['nativeFiles']['historical-c6-manifest-v11.json']) == stage['caseManifestSHA256'],
           'C6 case manifest changed')
    wrapper = env['sourceDirectory'] / 'run_c6_control_addendum_r15.sh'
    b.need(env['guard'].regular(wrapper, mode=0o400) == env['files']['run_c6_control_addendum_r15.sh'],
           'Qualified C6 caller changed')
    before = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    launch = b.parsed(launch_raw); process = before['credentialCurrent']['process']
    identity = {key: process[key] for key in env['launch'].IDENTITY}
    b.need(type(identity['startTimeTicks']) is int and identity['startTimeTicks'] > 0, 'Actual C6 process ticks required')
    identity['startTimeTicks'] = str(identity['startTimeTicks'])
    launch_env = env['launch'].validate(launch, identity, checked['executionHost'])
    archived_plan = env['prepare'].prepare_plan(env['campaign']['raw'], env['manifestSHA256'], env)
    c2_delivery = env['engine'].c2_delivery(archived_plan, env['nativeModules'], create=True)
    root = Path(b.ROOT) / 'operator/native-control-addendum-r15'; folder = root / 'c6'
    b.need(not os.path.lexists(folder), 'C6 already attempted or staged; inspect retained evidence')
    os.mkdir(folder, 0o700)
    info = folder.lstat()
    b.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
           and folder.resolve(strict=True) == folder, 'Private C6 namespace required')
    def exclusive(name, raw):
        fd = os.open(folder / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'wb') as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
        try: os.fsync(fd)
        finally: os.close(fd)
    proof = b.parsed(proof_raw); catalog = json.loads(b.unpack(proof['catalog']))
    before_again = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    env['launch'].validate(launch, identity, checked['executionHost'])
    attempt = {'schema': 'sol-control-addendum-c6-attempt-r15', 'state': 'attempted',
        'executionHost': checked['executionHost'], 'sourceManifestSHA256': env['manifestSHA256'],
        **{key: checked['executionHost'][key] for key in ('runID', 'jobID', 'attempt')},
        'controlProofSHA256': checked['proofSHA256'], 'adapterStageSHA256': b.sha(stage_raw),
        'adapterSHA256': bundle['adapterSHA256'], 'wrapperSHA256': b.sha(env['files']['run_c6_control_addendum_r15.sh']),
        'launchSHA256': b.sha(launch_raw), 'planRevisionID': checked['planRevisionID'],
        'catalogCallEventID': catalog['call']['id'], 'catalogAfterSeq': checked['catalogAfterSeq'],
        'beforeSequence': expected, 'before': before_again,
        'automaticRetryAllowed': False}
    exclusive('attempt.json', b.encoded(attempt))
    process = None
    try:
        process = subprocess.Popen(['bash', str(wrapper), b.ROOT, checked['planRevisionID'], catalog['call']['id'],
             str(fixture), bundle['sha256']['verify-sol-materialization-case.sh'], stage['caseManifestSHA256'],
             str(checked['catalogAfterSeq'])], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
             env=launch_env, start_new_session=True)
        stdout, stderr = process.communicate(timeout=900)
        result = subprocess.CompletedProcess(process.args, process.returncode, stdout, stderr)
    except BaseException as error:
        if process is not None:
            try: os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                b.need(process.poll() is not None, 'C6 process group missing while child remains active')
            process.communicate(timeout=10)
        result = None
        exclusive('finished.json', b.encoded(dict(attempt, state='uncertain', errorType=type(error).__name__)))
    if result is None:
        return dict(attempt, state='uncertain', executionAuthorityCreated=False)
    exclusive('stdout.private.json', result.stdout); exclusive('stderr.private.log', result.stderr)
    finished = dict(attempt, state='driver-exit-success' if result.returncode == 0 else 'failed',
                    returnCode=result.returncode, endedAt=env['guard'].now())
    exclusive('finished.json', b.encoded(finished))
    if result.returncode != 0:
        return dict(finished, executionAuthorityCreated=False)
    output = json.loads(result.stdout)
    readback_path = Path(output['readback']); parent = readback_path.parent
    b.need(readback_path.name == 'readback.json' and parent.parent == root and parent.name.startswith('c6-output.')
           and readback_path.resolve(strict=True) == readback_path, 'Actual private C6 readback path required')
    readback = env['guard'].regular(readback_path)
    b.need(output.get('schema') == 'sol-control-addendum-c6-run-r15' and output.get('result') == 'PASS'
           and output.get('nativePlanCompared') == checked['planRevisionID']
           and output.get('catalogCallEventID') == catalog['call']['id']
           and output.get('readbackSHA256') == b.sha(readback), 'Actual C6 output differs')
    bound = bind_c6_readback(readback, proof_raw, originals, stage['metadata'], env)
    for link, destination in links:
        b.need(link.is_symlink() and os.readlink(link) == str(destination)
               and destination.resolve(strict=True) == destination, 'Runtime adapter link changed during C6')
    delivery = stage_c6_delivery(readback_path, folder / 'finished.json', bound['bindings'],
                                 bundle['sha256'], expected, env)
    control_delivery = stage_control_reviewer(proof_raw, env)
    after = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    b.need(after['credentialCurrent']['process'] == before_again['credentialCurrent']['process'],
           'Actual current process changed during C6')
    response = {'schema': 'sol-control-addendum-c6-response-r15', 'state': 'passed',
        'executionHost': checked['executionHost'], 'sourceManifestSHA256': env['manifestSHA256'],
        'controlProofSHA256': checked['proofSHA256'], 'attemptSHA256': b.sha(b.encoded(attempt)),
        'adapterStageSHA256': b.sha(stage_raw), 'adapterSHA256': bundle['adapterSHA256'],
        'launchSHA256': b.sha(launch_raw), 'parentHead': expected, 'readback': b.asset(readback), 'binding': bound,
        'c2Delivery': c2_delivery,
        'delivery': b.asset(b.encoded(delivery)), 'finished': b.asset(b.encoded(finished)),
        'controlReviewerDelivery': control_delivery,
        'attempt': b.asset(b.encoded(attempt)), 'adapterStage': b.asset(stage_raw),
        'launchEnvironment': b.asset(launch_raw), 'stdout': b.asset(result.stdout),
        'originalFixtures': {name: b.asset(raw) for name, raw in originals.items()},
        'before': before, 'beforeAttempt': before_again, 'after': after,
        'executionAuthorityCreated': False, 'nativeInputSubmitted': False}
    check_c6_response(b.encoded(response), proof_raw, env)
    exclusive('response.json', b.encoded(response))
    return response


def observe_c6(proof_raw, stage_raw, launch_raw, transport, env, *, expected):
    """Observe an already successful C6 attempt; never run the driver again."""
    import json
    from pathlib import Path
    root = Path(b.ROOT) / 'operator/native-control-addendum-r15'
    folder = root / 'c6'
    guard = env['guard']
    checked = env['checkControlAddendumProof'](proof_raw)
    stage = b.parsed(stage_raw)
    launch = b.parsed(launch_raw)
    b.need(env.get('controlInstalled') is True
           and stage.get('schema') == 'sol-control-addendum-c6-adapter-stage-r15'
           and stage.get('sourceManifestSHA256') == RECOVERED_C6_PRODUCER
           and stage.get('proofSHA256') == checked['proofSHA256']
           and stage.get('nativeInputSubmitted') is False and stage.get('executionAuthorityCreated') is False,
           'Original qualified C6 adapter stage required')
    attempt_raw = guard.regular(folder / 'attempt.json', mode=0o600)
    finished_raw = guard.regular(folder / 'finished.json', mode=0o600)
    stdout_raw = guard.regular(folder / 'stdout.private.json', mode=0o600)
    guard.regular(folder / 'stderr.private.log', mode=0o600)
    attempt = b.parsed(attempt_raw)
    finished = b.parsed(finished_raw)
    b.need(b.sha(attempt_raw) == RECOVERED_C6_ATTEMPT and b.sha(finished_raw) == RECOVERED_C6_FINISHED
           and b.sha(stdout_raw) == RECOVERED_C6_STDOUT, 'Only the exact retained successful C6 attempt can be recovered')
    b.need(not (folder / 'response.json').exists(), 'Existing C6 response requires reconciliation')
    b.need(attempt_raw == b.encoded(attempt) and finished_raw == b.encoded(finished)
           and attempt.get('schema') == 'sol-control-addendum-c6-attempt-r15'
           and attempt.get('state') == 'attempted' and attempt.get('automaticRetryAllowed') is False
           and attempt.get('sourceManifestSHA256') == RECOVERED_C6_PRODUCER
           and attempt.get('controlProofSHA256') == checked['proofSHA256']
           and attempt.get('adapterStageSHA256') == b.sha(stage_raw)
           and attempt.get('launchSHA256') == b.sha(launch_raw)
           and attempt.get('beforeSequence') == expected
           and expected == b.parsed(b.unpack(b.parsed(proof_raw)['currentPrefix']))['throughSequence']
           and finished.get('state') == 'driver-exit-success' and finished.get('returnCode') == 0
           and all(finished.get(key) == value for key, value in attempt.items() if key != 'state'),
           'Actual retained successful attempt and finished evidence required')
    output = json.loads(stdout_raw)
    readback_path = Path(output['readback'])
    b.need(readback_path.name == 'readback.json' and readback_path.parent.parent == root
           and readback_path.parent.name.startswith('c6-output.') and readback_path.resolve(strict=True) == readback_path,
           'Actual original C6 output path required')
    readback = guard.regular(readback_path)
    b.need(output.get('schema') == 'sol-control-addendum-c6-run-r15' and output.get('result') == 'PASS'
           and output.get('readbackSHA256') == b.sha(readback) == RECOVERED_C6_READBACK, 'Retained original C6 output differs')
    adapter = env['controlC6Adapter']
    fixture = root / 'c6-adapter/modules/maestro/coordination/test/fixture'
    original_dir = Path(b.ROOT) / 'runtime/modules/maestro/coordination/test/fixture'
    originals = {name: guard.regular(original_dir / name) for name in adapter.SOURCE_PINS}
    bundle = adapter.build_c6_adapter(adapter.RUNTIME_HEAD, originals, checked)
    b.need(adapter.reverse_c6_adapter(bundle) == originals and bundle['metadata'] == stage['metadata']
           and bundle['adapterSHA256'] == stage['adapterSHA256'] == attempt['adapterSHA256'],
           'Original derived adapter differs')
    for name, raw in bundle['files'].items():
        b.need(guard.regular(fixture / name, mode=0o400) == raw, 'Installed derived fixture changed')
    rebound = bind_c6_readback(readback, proof_raw, originals, stage['metadata'], env)
    before = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    b.need(before['credentialCurrent']['process'] == attempt['before']['credentialCurrent']['process'],
           'Actual process changed since original C6 attempt')
    process = before['credentialCurrent']['process']
    identity = {key: process[key] for key in env['launch'].IDENTITY}
    b.need(type(identity['startTimeTicks']) is int and identity['startTimeTicks'] > 0,
           'Actual current process start ticks required')
    identity['startTimeTicks'] = str(identity['startTimeTicks'])
    env['launch'].validate(launch, identity, checked['executionHost'])
    archived_plan = env['prepare'].prepare_plan(env['campaign']['raw'], env['manifestSHA256'], env)
    c2_delivery = env['engine'].c2_delivery(archived_plan, env['nativeModules'], create=False)
    delivery = stage_c6_delivery(readback_path, folder / 'finished.json', rebound['bindings'],
                                 bundle['sha256'], expected, env)
    control_delivery = stage_control_reviewer(proof_raw, env)
    after = live_guard(proof_raw, transport, env, expected=expected, idle=True, admission=True)
    response = {'schema': 'sol-control-addendum-c6-response-r15', 'state': 'passed',
        'executionHost': checked['executionHost'], 'sourceManifestSHA256': env['manifestSHA256'],
        'controlProofSHA256': checked['proofSHA256'], 'attemptSHA256': b.sha(attempt_raw),
        'adapterStageSHA256': b.sha(stage_raw), 'adapterSHA256': bundle['adapterSHA256'],
        'launchSHA256': b.sha(launch_raw), 'parentHead': expected, 'readback': b.asset(readback), 'binding': rebound,
        'c2Delivery': c2_delivery, 'delivery': b.asset(b.encoded(delivery)), 'finished': b.asset(finished_raw),
        'controlReviewerDelivery': control_delivery, 'attempt': b.asset(attempt_raw), 'adapterStage': b.asset(stage_raw),
        'launchEnvironment': b.asset(launch_raw), 'stdout': b.asset(stdout_raw),
        'originalFixtures': {name: b.asset(raw) for name, raw in originals.items()},
        'before': before, 'beforeAttempt': attempt['before'], 'after': after,
        'recoveryObservation': {'schema': 'sol-control-c6-recovery-observation-r15',
            'producerSourceManifestSHA256': attempt['sourceManifestSHA256'],
            'observerSourceSHA256': b.sha(env['files']['bridge_control_addendum_r15.py']),
            'originalBeforeGuardRetained': False, 'beforeIsNewObserverGuard': True,
            'driverRerun': False, 'attemptOverwritten': False},
        'executionAuthorityCreated': False, 'nativeInputSubmitted': False}
    encoded = b.encoded(response)
    check_c6_response(encoded, proof_raw, env)
    import os
    fd = os.open(folder / 'response.json', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(encoded); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return response


def current_qualifier(env):
    """Isolate the exact old qualification checker with one new-generation branch pin."""
    import types
    raw = env['nativeFiles']['qualified_qualification_r13.py']
    b.need(b.sha(raw) == b.QUALIFIER_SHA256
           and b.digest(env['manifest'].get('controlAddendumSourceManifestSHA256')),
           'Exact historical qualifier and new control source pin required')
    original = raw.decode()
    old = 'run.get("head_branch") == "sol-v11-operators"'
    branches = env['manifest'].get('macQualificationBranches')
    if branches is None:
        new = 'run.get("head_branch") == "sol-control-adendo"'
    else:
        expected = ('sol-mac-native', 'mac-tail-fix', 'mac-operator-fix')
        b.need(type(branches) is list and len(branches) == len(expected) and set(branches) == set(expected),
               'Exact manifest-pinned Mac qualification branch set required')
        allowed = ('sol-control-adendo', *sorted(branches))
        new = 'run.get("head_branch") in ' + repr(allowed)
    b.need(original.count(old) == 1 and new not in original, 'Unique historical branch qualification anchor required')
    changed = original.replace(old, new, 1)
    b.need(changed.replace(new, old, 1) == original, 'Qualifier branch adapter must reverse exactly')
    module = types.ModuleType('r15_control_generation_qualifier')
    exec(compile(changed, '<verified-control-qualification-adapter>', 'exec'), module.__dict__)
    module.adapterProvenance = {'originalSHA256': b.sha(raw), 'adapterSHA256': b.sha(changed.encode()),
        **({'requiredBranch': 'sol-control-adendo'} if branches is None else {'allowedBranches': list(allowed)}),
        'historicalSourceChanged': False}
    return module


def check_c6_response(response_raw, proof_raw, env):
    """Replay the distinct C6 receipt without relabeling the historical fixture source."""
    import json
    import types
    value = b.parsed(response_raw); checked = env['checkControlAddendumProof'](proof_raw)
    b.need(value.get('schema') == 'sol-control-addendum-c6-response-r15' and value.get('state') == 'passed'
           and value.get('executionHost') == checked['executionHost']
           and value.get('sourceManifestSHA256') == env['manifestSHA256']
           and value.get('controlProofSHA256') == checked['proofSHA256']
           and value.get('executionAuthorityCreated') is False and value.get('nativeInputSubmitted') is False,
           'Exact passed new-generation C6 receipt required')
    archived_plan = env['prepare'].prepare_plan(env['campaign']['raw'], env['manifestSHA256'], env)
    env['contract'].check_c2_delivery(value['c2Delivery'], env['prepare'].documentary_plan(archived_plan, env))
    recovery = value.get('recoveryObservation')
    if recovery is not None:
        b.need(recovery.get('schema') == 'sol-control-c6-recovery-observation-r15'
               and recovery.get('producerSourceManifestSHA256') == RECOVERED_C6_PRODUCER
               and recovery.get('originalBeforeGuardRetained') is False
               and recovery.get('beforeIsNewObserverGuard') is True
               and recovery.get('driverRerun') is False and recovery.get('attemptOverwritten') is False
               and recovery.get('observerSourceSHA256') == b.sha(env['files']['bridge_control_addendum_r15.py']),
               'Exact qualified C6 recovery observation required')
    attempt_raw = b.unpack(value['attempt']); attempt = b.parsed(attempt_raw)
    stage_raw = b.unpack(value['adapterStage']); stage = b.parsed(stage_raw)
    launch_raw = b.unpack(value['launchEnvironment']); launch = b.parsed(launch_raw)
    stdout = json.loads(b.unpack(value['stdout'])); readback = b.unpack(value['readback'])
    b.need(value['attemptSHA256'] == b.sha(attempt_raw) and value['adapterStageSHA256'] == b.sha(stage_raw)
           and value['launchSHA256'] == b.sha(launch_raw)
           and attempt.get('schema') == 'sol-control-addendum-c6-attempt-r15' and attempt.get('state') == 'attempted'
           and attempt.get('automaticRetryAllowed') is False and attempt.get('executionHost') == checked['executionHost']
           and attempt.get('sourceManifestSHA256') == (RECOVERED_C6_PRODUCER if recovery is not None else env['manifestSHA256'])
           and (recovery is None or b.sha(attempt_raw) == RECOVERED_C6_ATTEMPT)
           and attempt.get('controlProofSHA256') == checked['proofSHA256']
           and attempt.get('adapterStageSHA256') == value['adapterStageSHA256']
           and attempt.get('adapterSHA256') == stage.get('adapterSHA256') == value['adapterSHA256']
           and attempt.get('wrapperSHA256') == b.sha(env['files']['run_c6_control_addendum_r15.sh'])
           and attempt.get('launchSHA256') == value['launchSHA256']
           and attempt.get('planRevisionID') == checked['planRevisionID']
           and attempt.get('catalogAfterSeq') == checked['catalogAfterSeq']
           and attempt.get('catalogCallEventID') == checked['catalogCallEventID']
           and attempt.get('beforeSequence') == b.parsed(b.unpack(b.parsed(proof_raw)['currentPrefix']))['throughSequence']
           and value.get('parentHead') == attempt.get('beforeSequence')
           and attempt.get('before') == value['beforeAttempt'], 'Actual exclusive C6 attempt bindings differ')
    b.need(launch.get('schema') == 'sol-c6-launch-environment-r14'
           and launch.get('executionHost') == checked['executionHost']
           and launch.get('processBefore') == launch.get('processAfter')
           and launch.get('environmentSHA256') == b.sha(env['launch'].canonical(launch['environment'])),
           'Qualified C6 launch evidence differs')
    guards = (value['before'], value['beforeAttempt'], value['after'])
    for index, guard in enumerate(guards):
        b.need(guard.get('schema') == 'sol-native-control-addendum-live-guard-r15'
               and guard.get('executionHost') == checked['executionHost']
               and guard.get('sourceManifestSHA256') == (RECOVERED_C6_PRODUCER if recovery is not None and index == 1 else env['manifestSHA256'])
               and guard.get('controlSourceManifestSHA256') == checked['sourceManifestSHA256']
               and guard.get('proofSHA256') == checked['proofSHA256']
               and guard.get('parentHead') == attempt['beforeSequence']
               and guard.get('active') == {} and guard.get('pendingInputs') == 0,
               'Each C6 boundary must retain its actual guarded host and idle prefix')
    before_process = value['beforeAttempt']['credentialCurrent']['process']
    after_process = value['after']['credentialCurrent']['process']
    b.need(before_process == after_process and all(str(before_process[key]) == str(launch['processBefore'][key])
           for key in env['launch'].IDENTITY), 'C6 must retain the same actual current process')
    b.need(stdout.get('schema') == 'sol-control-addendum-c6-run-r15' and stdout.get('result') == 'PASS'
           and stdout.get('nativePlanCompared') == checked['planRevisionID']
           and stdout.get('catalogCallEventID') == attempt['catalogCallEventID']
           and stdout.get('readbackSHA256') == b.sha(readback), 'C6 driver output differs from retained readback')
    originals = {name: b.unpack(asset) for name, asset in value['originalFixtures'].items()}
    rebound = bind_c6_readback(readback, proof_raw, originals, stage['metadata'], env)
    b.need(rebound == value['binding'] and rebound['adapterSHA256'] == value['adapterSHA256'],
           'C6 readback and reversed source adapter differ')
    finished_raw = b.unpack(value['finished']); finished = b.parsed(finished_raw); delivery = b.parsed(b.unpack(value['delivery']))
    if recovery is not None:
        b.need(b.sha(finished_raw) == RECOVERED_C6_FINISHED and b.sha(b.unpack(value['stdout'])) == RECOVERED_C6_STDOUT
               and b.sha(readback) == RECOVERED_C6_READBACK, 'Exact retained C6 success assets required')
    b.need(finished.get('state') == 'driver-exit-success' and finished.get('returnCode') == 0
           and all(finished.get(key) == item for key, item in attempt.items() if key != 'state')
           and type(finished.get('endedAt')) is str, 'Actual completed C6 attempt differs')
    original_raw = env['external']['historicalHandoff'][2]['qualified/c6_evidence_v5.py']
    documentary = original_raw.decode()
    changes = (
        ("fixture = ROOT / 'runtime/modules/maestro/coordination/test/fixture'",
         "fixture = ROOT / 'operator/native-control-addendum-r15/c6-adapter/modules/maestro/coordination/test/fixture'"),
        ("'operator/c6-evidence-stage.lock'", "'operator/control-c6-evidence-stage.lock'"),
        ("prefix = 'sol-c6-'", "prefix = 'sol-c6-control-'"),
        ("attempt.get('state') == 'passed'", "attempt.get('state') == 'driver-exit-success'"),
        ("Exact existing driver output and source copies; not a new native review or qualification receipt.",
         "Exact derived control driver output and source copies; not a native review or qualification receipt."),
    )


    for old, new in changes:
        b.need(documentary.count(old) == 1 and new not in documentary, 'Unique documentary source seam required')
        documentary = documentary.replace(old, new, 1)
    b.need(delivery.get('documentaryAdapter') == {'originalSHA256': b.sha(original_raw),
           'adapterSHA256': b.sha(documentary.encode()), 'historicalSourceChanged': False},
           'Actual documentary adapter provenance differs')
    bindings = delivery['bindings']
    b.need(all(bindings.get(key) == item for key, item in rebound['bindings'].items()),
           'Reviewer delivery must retain the actual checked C6 bindings')
    original = env['nativeModules']['c6_evidence_v5']; namespace = dict(vars(original))
    pins = {name: (field, rebound['derivedSourceSHA256'][name])
            for name, (field, _) in original.SOURCE_PINS.items()}
    namespace['SOURCE_PINS'] = pins
    for name in ('validate_readback', 'checked_stage'):
        function = getattr(original, name)
        namespace[name] = types.FunctionType(function.__code__, namespace, function.__name__,
                                             function.__defaults__, function.__closure__)
    head, tree = '3c199f8ba92a808da542b387ef869dacf73cf9a2', 'e31ac27d009ee9112a62ebce499f7f0b12225614'
    namespace['checked_stage'](delivery['stage'], readback, bindings, head, tree)
    env['nativeModules']['c6_readable_v11'].checked_c6_readable(
        b.encoded(delivery['readable']), bindings, readback)
    check_control_reviewer(value['controlReviewerDelivery'], proof_raw, env)
    return rebound


def stage_c6_delivery(readback_path, finished_path, bindings, adapter_hashes, expected_head, env):
    """Stage reviewer-readable C6 using an isolated, reversible documentary adapter."""
    import types
    from pathlib import Path
    files = env['external']['historicalHandoff'][2]
    original_raw = files['qualified/c6_evidence_v5.py']
    readable_raw = files['qualified/c6_readable_v11.py']
    source = original_raw.decode()
    edits = (
        ("fixture = ROOT / 'runtime/modules/maestro/coordination/test/fixture'",
         "fixture = ROOT / 'operator/native-control-addendum-r15/c6-adapter/modules/maestro/coordination/test/fixture'"),
        ("'operator/c6-evidence-stage.lock'", "'operator/control-c6-evidence-stage.lock'"),
        ("prefix = 'sol-c6-'", "prefix = 'sol-c6-control-'"),
        ("attempt.get('state') == 'passed'", "attempt.get('state') == 'driver-exit-success'"),
        ("Exact existing driver output and source copies; not a new native review or qualification receipt.",
         "Exact derived control driver output and source copies; not a native review or qualification receipt."),
    )
    adapted = source
    for before, after in edits:
        b.need(adapted.count(before) == 1 and after not in adapted, 'Unique documentary C6 adapter seam required')
        adapted = adapted.replace(before, after, 1)
    restored = adapted
    for before, after in reversed(edits):
        b.need(restored.count(after) == 1, 'Documentary C6 adapter reverse seam differs')
        restored = restored.replace(after, before, 1)
    b.need(restored == source, 'Documentary C6 adapter must reverse exactly')
    original = types.ModuleType('control_c6_documentary_adapter')
    original.__file__ = '<qualified-control-c6-documentary>'
    exec(compile(adapted, original.__file__, 'exec'), original.__dict__)
    pins = dict(original.SOURCE_PINS)
    b.need(set(pins) == set(adapter_hashes), 'Complete derived C6 source pins required')
    for name, (field, old_sha) in pins.items():
        b.need(old_sha == env['controlC6Adapter'].SOURCE_PINS[name], 'Original C6 documentary source pin changed')
        pins[name] = (field, adapter_hashes[name])
    original.SOURCE_PINS = pins
    head, tree = '3c199f8ba92a808da542b387ef869dacf73cf9a2', 'e31ac27d009ee9112a62ebce499f7f0b12225614'
    stage = original.stage({'bindings': bindings, 'caseHead': head, 'caseTree': tree,
                            'readbackPath': str(readback_path), 'attemptPath': str(finished_path),
                            'expectedHead': expected_head})
    readable = types.ModuleType('control_c6_readable')
    readable.__file__ = '<qualified-control-c6-readable>'
    exec(compile(readable_raw, readable.__file__, 'exec'), readable.__dict__)
    def access(paths):
        destination, rules = original.registered_permissions()
        b.need(str(destination) == readable.DIRECTORY, 'Existing reviewer-readable directory changed')
        for path in paths:
            b.need(original.effect(rules, 'read', path) == 'allow'
                   and original.effect(rules, 'external_directory', path) == 'allow',
                   'Existing reviewer permissions do not permit C6 readback')
        return True
    def install(target, data):
        import os
        fd = original.destination_fd(Path(readable.DIRECTORY))
        try:
            original.install(fd, Path(target).name, data); os.fsync(fd)
        finally: os.close(fd)
    readable._c6_access = access; readable._c6_install = install
    derivatives = readable.remote_stage({'bindings': bindings, 'originalStage': stage})
    derivative_raw = readable.encoded(derivatives)
    bindings = dict(bindings, c6ReviewerReadbackPath=stage['manifest']['readbackPath'],
        c6StageManifestPath=stage['manifestFile']['path'], c6StageManifestSHA256=stage['manifestFile']['sha256'],
        c6ReadableStageReadbackSHA256=b.sha(derivative_raw), c6ReadableJSONPath=derivatives['files'][0]['path'],
        c6ReadableFieldsPath=derivatives['files'][1]['path'])
    raw = env['guard'].regular(readback_path)
    original.checked_stage(stage, raw, bindings, head, tree)
    readable.checked_c6_readable(derivative_raw, bindings, raw)
    return {'bindings': bindings, 'stage': stage, 'readable': derivatives,
            'documentaryAdapter': {'originalSHA256': b.sha(original_raw), 'adapterSHA256': b.sha(adapted.encode()),
                                   'historicalSourceChanged': False}}


def prepare_control_plan(campaign_raw, proof_raw, env, manifest, expected):
    """Construct a plan evidence reference from the actual new native records."""
    campaign = env['prepare'].campaign(campaign_raw, env); env['campaign'] = campaign
    checked = env['checkControlAddendumProof'](proof_raw); proof = b.parsed(proof_raw)
    events = b.parsed(b.unpack(proof['parentEvents']))
    calls = [event for event in events if event['type'] == 'session.next.tool.called.1'
             and event['data'].get('tool') == 'maestro_record_plan_revision']
    mac = proof.get('schema') == 'sol-mac-control-continuation-r15-v1'
    actual_host = b.parsed(b.unpack(proof['macBinding']))['executionHost'] if mac else campaign['restoration']['executionHost']
    b.need(len(calls) == 1 and checked['executionHost'] == actual_host
           and type(expected) is int and expected == b.parsed(b.unpack(proof['currentPrefix']))['throughSequence'],
           'Actual new control plan call and current executor required')
    current_input = calls[0]['data']['input']; historical_input = campaign['archivedPlan']['actualInput']
    for key in ('acceptance', 'scope', 'constraints'):
        previous = [item.get('value') for item in historical_input[key]]
        present = [item.get('value') for item in current_input.get(key, [])]
        b.need(all(value in present for value in previous), 'Original ' + key + ' must remain in the new plan')
    b.need(current_input['constraints'][-1].get('value') == historical_input['constraints'][-1].get('value'),
           'Original mandatory C2 constraint must remain the final constraint')
    result = env['prepare'].base_preparation('plan', current_input, campaign, manifest, expected,
                                             {'controlProof': b.asset(proof_raw)}, env)
    if mac:
        result['executionHost'] = dict(actual_host)
    result['planCurrentOrigin'] = dict(checked['planCurrentOrigin'] if mac else checked['executionHost'])
    result['c2Qualification'] = campaign['history']['plan']['c2Qualification']
    return result


def bind_control_plan(plan, observed, env):
    proof_raw = b.unpack(plan['sources']['controlProof'])
    b.need(b.encoded(observed) == proof_raw, 'Actual control plan proof must be retained as its observation')
    checked = env['checkControlAddendumProof'](proof_raw); proof = b.parsed(proof_raw)
    catalog = b.parsed(b.unpack(proof['catalog'])); host = checked['executionHost']
    if host.get('kind') == 'mac-local':
        import mac_host_r15
        mac_host_r15.validate_host(host)
        return {'sessionID': b.SID, 'projectID': b.PROJECT, 'runtimeRevision': host['runtimeCommit'],
                'planRevisionID': checked['planRevisionID'], 'contextRecordID': checked['contextRecordID'],
                'revisionHash': checked['revisionHash'], 'contextHash': checked['contextHash'],
                'catalogAfterSeq': checked['catalogAfterSeq'], 'catalogCallEventID': catalog['call']['id'],
                'catalogSuccessEventID': catalog['success']['id'], 'executionHost': host}
    return {'sessionID': b.SID, 'projectID': b.PROJECT, 'runtimeRevision': b.RUNTIME,
            'planRevisionID': checked['planRevisionID'], 'contextRecordID': checked['contextRecordID'],
            'revisionHash': checked['revisionHash'], 'contextHash': checked['contextHash'],
            'catalogAfterSeq': checked['catalogAfterSeq'], 'catalogCallEventID': catalog['call']['id'],
            'catalogSuccessEventID': catalog['success']['id'], 'hostRun': host['runID'],
            'hostJob': host['jobID'], 'hostAttempt': host['attempt']}


def control_check_c6(report, plan, observed, modules, env):
    import types
    proof_raw = b.unpack(plan['sources']['controlProof'])
    b.need(b.encoded(observed) == proof_raw, 'C6 must use the actual new-plan evidence')
    if report.get('schema') == 'sol-mac-c6-composite-r15-v1':
        checked = env['checkControlAddendumProof'](proof_raw)
        return env['controlC6Adapter'].validate_mac_composite(report, checked, env['nativeModules'])
    verified = check_c6_response(b.encoded(report), proof_raw, env)
    delivery = b.parsed(b.unpack(report['delivery'])); bindings = delivery['bindings']
    original = env['nativeModules']['c6_evidence_v5']; namespace = dict(vars(original))
    hashes = verified['derivedSourceSHA256']
    b.need(report['adapterSHA256'] == verified['adapterSHA256']
           and report['binding']['derivedSourceSHA256'] == hashes,
           'C6 derived source pins must be rebuilt from the checked proof and original fixtures')
    namespace['SOURCE_PINS'] = {name: (field, hashes[name]) for name, (field, _) in original.SOURCE_PINS.items()}
    for name in ('validate_readback', 'checked_stage'):
        function = getattr(original, name)
        namespace[name] = types.FunctionType(function.__code__, namespace, function.__name__,
                                             function.__defaults__, function.__closure__)
    head, tree = '3c199f8ba92a808da542b387ef869dacf73cf9a2', 'e31ac27d009ee9112a62ebce499f7f0b12225614'
    staged, stage_text = namespace['checked_stage'](delivery['stage'], b.unpack(report['readback']), bindings, head, tree)
    readable, readable_text = env['nativeModules']['c6_readable_v11'].checked_c6_readable(
        b.encoded(delivery['readable']), bindings, b.unpack(report['readback']))
    text = ('## New qualified control C6 source attribution\n\n'
            'This C6 uses reversible new publication and graph substitutions in a separately qualified adapter. '
            'The archived C6 and original source remain historical evidence. Adapter SHA-256: '
            + report['adapterSHA256'] + '.\n\n' + stage_text + '\n\n' + readable_text)
    return bindings, staged, readable, text


def prepare_control_validation(campaign_raw, plan_raw, proof_raw, c6_raw, manifest, env, *, additive_round_raw):
    """Derive fresh VALID using the frozen card compiler and actual addendum C6."""
    import ast
    env['campaign'] = env['prepare'].campaign(campaign_raw, env)
    source = env['files']['bridge_contract_r15.py'].decode()
    nodes = [node for node in ast.parse(source).body if isinstance(node, ast.FunctionDef)
             and node.name == 'prepare_validation']
    b.need(len(nodes) == 1, 'Unique current VALID compiler required')
    original = ast.get_source_segment(source, nodes[0]); adapted = original
    is_mac = b.parsed(c6_raw).get('schema') == 'sol-mac-c6-composite-r15-v1'
    changes = (
        ("plan = validate_preparation(campaign_raw, plan, plan['sourceManifestSHA256'], env)",
         "plan = _control_validate_plan(campaign_raw, plan, plan['sourceManifestSHA256'], env)"),
        ("checked_observation(plan, observed, env)", "_control_validate_observation(plan, observed, env)"),
        ("bindings, delivery, readable, c6_text = check_c6(report, plan, observed, env['nativeModules'], env)",
         "bindings, delivery, readable, c6_text = _control_check_c6(report, plan, observed, env['nativeModules'], env)"),
        ("card = env['documents'].card_text(documentary_plan(plan, env), bindings, c6_text, report['c2Delivery'])",
         "card = env['documents'].card_text(documentary_plan(plan, env), bindings, c6_text, report['c2Delivery'])\n    b.need(card.count('exact afterSequence ' + str(b.CATALOG_BASELINE) + '.') == 1, 'Unique historical catalog text required')\n    card = card.replace('exact afterSequence ' + str(b.CATALOG_BASELINE) + '.', 'exact afterSequence ' + str(bindings['catalogAfterSeq']) + '.', 1)"),
        ("'The original plan and grounded CURRENT were recorded on Actions '",
         "'The historical plan and grounded CURRENT were recorded on Actions '"),
        ("planCurrentOrigin=dict(b.PLAN_SOURCE_HOST),",
         "planCurrentOrigin=dict(plan['planCurrentOrigin'])," if is_mac else "planCurrentOrigin=dict(plan['executionHost']),"),
        ("artifact_dir = '/validation-c2-additive'", "artifact_dir = '/control-addendum-validation'"),
        ("full_card = card.encode()", "card += _control_card_text\n    full_card = card.encode()"),
        ("result.update(state=state, c2Qualification=plan['c2Qualification'])",
         "state['controlAddendum'] = plan['sources']['controlProof']\n    state['controlPlanMethodVersion'] = _control_method\n    result.update(state=state, c2Qualification=plan['c2Qualification'])"),
    )
    for old, new in changes:
        b.need(adapted.count(old) == 1, 'Unique control VALID compiler seam required')
        adapted = adapted.replace(old, new, 1)
    restored = adapted
    for old, new in reversed(changes):
        b.need(restored.count(new) == 1, 'Control VALID compiler reverse seam differs')
        restored = restored.replace(new, old, 1)
    b.need(restored == original, 'Original VALID compiler must remain byte-identical')
    space = dict(vars(env['prepare']))
    if is_mac:
        old = "The current host above produced fresh C6. "
        new = "The current Mac executor and independently qualified Linux fixture produced fresh composite C6. "
        b.need(adapted.count(old) == 1 and new not in adapted, 'Unique Mac C6 provenance sentence required')
        prior = adapted
        adapted = adapted.replace(old, new, 1)
        b.need(adapted.replace(new, old, 1) == prior, 'Mac provenance sentence changed other compiler source')
        old = "card = card.replace('exact afterSequence ' + str(b.CATALOG_BASELINE) + '.', 'exact afterSequence ' + str(bindings['catalogAfterSeq']) + '.', 1)"
        new = (old + "\n    b.need(card.count('Actual current Actions: ') == 1, 'Unique hosted fixture label required')"
               + "\n    card = card.replace('Actual current Actions: ', 'Actual hosted Linux C6 fixture Actions: ', 1)"
               + "\n    card = card.replace('. Runtime ' + b.RUNTIME + '; case ', '. Historical Mac plan runtime ' + b.RUNTIME + '; case ', 1)")
        b.need(adapted.count(old) == 1 and new not in adapted, 'Unique Mac documentary label seam required')
        prior = adapted
        adapted = adapted.replace(old, new, 1)
        b.need(adapted.replace(new, old, 1) == prior, 'Mac documentary label changed other compiler source')
        nodes = [node for node in ast.parse(source).body if isinstance(node, ast.FunctionDef)
                 and node.name == 'compact_work_card']
        b.need(len(nodes) == 1, 'Unique compact card compiler required')
        compact = ast.get_source_segment(source, nodes[0])
        old_label = 'Fresh Actions executor {host}. C6 SHA-256'
        new_label = 'Mac native executor; Linux C6 fixture Actions {host}. C6 SHA-256'
        b.need(compact.count(old_label) == 1 and new_label not in compact, 'Unique compact C6 provenance required')
        composed = compact.replace(old_label, new_label, 1)
        b.need(composed.replace(new_label, old_label, 1) == compact, 'Compact card must reverse exactly')
        exec(compile(composed, '<mac-control-compact-card>', 'exec'), space)
    def valid_plan(campaign_bytes, plan, source_sha, actual_env):
        proof = b.unpack(plan['sources']['controlProof'])
        rebuilt = prepare_control_plan(campaign_bytes, proof, actual_env, source_sha, plan['expectedSequence'])
        b.need(rebuilt == plan, 'New control plan evidence differs')
        return plan
    checked = env['checkControlAddendumProof'](proof_raw); proof = b.parsed(proof_raw)
    if is_mac:
        import mac_control_r15
        checked_delivery = mac_control_r15.check_reviewer(b.parsed(c6_raw)['controlReviewerDelivery'], proof_raw)
    else:
        checked_delivery = check_control_reviewer(b.parsed(c6_raw)['controlReviewerDelivery'], proof_raw, env)
    reviewer_lines = ''.join('\n- ' + item['path'] + ' ; SHA-256 ' + item['sha256']
                             + ' ; ' + str(item['bytes']) + ' bytes.' for item in checked_delivery['files'])
    if is_mac:
        result = b.parsed(c6_raw)['linuxResult']
        card_text = ('\n\n## Mac continuation and fresh C6 evidence\n\n'
            'The prior Linux control proof and its watcher remain historical. The current Mac Session retains '
            'the same immutable published workflow, original six parameters and exact two write paths. '
            'The original non-Error and TypeError C2 gates remain mandatory at both held-candidate boundaries. '
            'The owner collector checked the sealed history and actual Mac records; its observation is the trust boundary. '
            'The independently qualified Linux C6 fixture ran in Actions run ' + result['runID'] + ', job '
            + result['jobID'] + ', attempt ' + result['attempt'] + ', source ' + result['runtimeCommit']
            + ', reversible adapter SHA-256 ' + result['adapterSHA256'] + '. Historical Linux C6 was not relabeled. '
            'The following immutable files are available through the existing reviewer permissions:' + reviewer_lines + '\n')
    else:
        card_text = ('\n\n## Current control addendum and independent review\n\n'
            'The active native plan ' + checked['planRevisionID'] + ' and grounded CURRENT ' + checked['contextRecordID']
            + ' bind separately published Relay document ' + checked['documentID'] + ' version '
            + checked['publishedVersionID'] + '. The original plan, CURRENT, workflow and all refusals remain historical. '
            'The new workflow retains the original six parameters, thirteen native permissions and two product write paths; '
            'the operator retains immutable owner-baseline and ignored-path watcher observations as source and custody evidence only, '
            'without adding their four verification commands to the product checklist. '
            'The original blocking judge has explicit coercion and getter requirements; both original and TypeError C2 gates '
            'remain mandatory before signing and before publication of the actual held candidate. '
            'The baseline SHA-256 is ' + proof['baseline']['sha256'] + '; the qualified control source SHA-256 is '
            + checked['sourceManifestSHA256'] + '; public-install provenance SHA-256 is ' + checked['publicInstallSHA256']
            + '. The independent reviewer must assess the actual published graph, custody, fresh C6 and all retained '
            'findings; no approval, Task execution or product result is implied by source qualification. '
            'The following immutable files are available through the existing reviewer permissions:' + reviewer_lines + '\n')
        if b.parsed(c6_raw).get('schema') == 'sol-mac-c6-composite-r15-v1':
            result = b.parsed(c6_raw)['linuxResult']
            card_text += ('\n\n## Mac native C6 with independent Linux fixture\n\n'
                'The original native Session, current plan and grounded CURRENT were observed on the Mac. '
                'The qualified owner collector re-read the original Mac stores around the projection and checked '
                'the sealed native prefix; it is the trust boundary for those observations. '
                'The independent Linux fixture ran in Actions run ' + result['runID'] + ', job ' + result['jobID']
                + ', attempt ' + result['attempt'] + ', source ' + result['runtimeCommit'] + ', adapter SHA-256 '
                + result['adapterSHA256'] + '. The archived Linux C6 was not relabeled.\n')
    continuation = b.parsed(c6_raw).get('after', {}).get('continuationWindow')
    if continuation is not None:
        env['continuationWindow'].check_state({'continuationWindow': continuation}, env)
        card_text += ('\n\n## Owner-authorized continuation window\n\n'
            'The original deadline and expired watcher remain retained evidence. The owner separately authorized '
            'the same executor through 23:55 Brasilia on 2026-12-04 with the existing Mac credential refreshed '
            'through the unchanged native Credential.Service.update API. A separate watcher compares the original '
            'protected snapshot and records the pre-start coverage gap. The original plan, CURRENT and successful '
            'C6 driver are preserved; the C6 receipt is recovered without rerunning that driver. '
            'The exact authorization, credential transition and watcher staging receipts are bound in '
            'state.continuationWindow; all remaining validation, review, approval, Task and C2 gates remain mandatory.\n')
        card_text += env['continuationReviewer'].stage({'continuationWindow': continuation}, env)['text']
    space.update(_control_validate_plan=valid_plan, _control_validate_observation=bind_control_plan,
                 _control_check_c6=control_check_c6, _control_card_text=card_text,
                 _control_method=checked['methodVersion'])
    exec(compile(adapted, '<control-valid-compiler>', 'exec'), space)
    result = space['prepare_validation'](campaign_raw, plan_raw, proof_raw, c6_raw, manifest, env,
                                         additive_round_raw=additive_round_raw)
    if continuation is not None:
        result['state']['continuationWindow'] = continuation
    result['controlValidationAdapter'] = {'originalSHA256': b.sha(original.encode()),
        'adapterSHA256': b.sha(adapted.encode()), 'historicalSourceChanged': False}
    return result


def validation_guard(prepared, context, env, *, expected=None, idle=False, admission=False):
    """Live fresh VALID/review guard for the separately qualified control branch."""
    from pathlib import Path
    p, g = env['prepare'], env['guard']
    state = prepared['state']; proof_raw = b.unpack(state['controlAddendum'])
    checked = env['checkControlAddendumProof'](proof_raw)
    b.need(prepared['phase'] in ('validation', 'review') and prepared['sourceManifestSHA256'] == env['manifestSHA256']
           and prepared['executionHost'] == checked['executionHost']
           and prepared['campaign'] == env['campaign']['descriptor']
           and b.checkpoint_lineage(prepared) == b.checkpoint_lineage(env['campaign']['restoration'])
           and state['planRevisionID'] == checked['planRevisionID'] and state['contextRecordID'] == checked['contextRecordID']
           and state['revisionHash'] == checked['revisionHash'] and state['contextHash'] == checked['contextHash']
           and context['proof'] == env['campaign']['restoration'], 'Fresh VALID/review must bind the current control plan')
    if b.parsed(proof_raw).get('schema') == 'sol-mac-control-continuation-r15-v1':
        import mac_control_r15
        proof = b.parsed(proof_raw)
        binding = b.parsed(b.unpack(proof['macBinding']))
        live = mac_control_r15.live(proof_raw, env, expected_sequence=expected, idle=idle)
        validation = p.validation_of(prepared)
        b.need(validation['state'] == state, 'Review must preserve exact Mac control validation state')
        c6_raw = b.unpack(validation['sources']['c6'])
        path = Path(binding['executionHost']['profileRoot']) / 'operator/native-control-addendum-r15/mac-c6/response.json'
        b.need(g.regular(path, mode=0o600) == c6_raw, 'Actual Mac C6 composite changed')
        report = b.parsed(c6_raw)
        plan = b.parsed(b.unpack(validation['sources']['planPreparation']))
        control_check_c6(report, plan, proof, env['nativeModules'], env)
        env['contract'].check_c2_delivery(report['c2Delivery'], p.documentary_plan(plan, env))
        reviewer = mac_control_r15.verify_reviewer_live(
            proof_raw, report['controlReviewerDelivery'], binding, env['nativeModules'])
        if prepared['phase'] == 'review':
            b.need(g.regular(g.ROUND / p.phase_dir(validation) / 'prepared.json', mode=0o600) == b.encoded(validation),
                   'Actual fresh Mac VALID preparation changed')
            observed = b.parsed(b.unpack(prepared['sources']['validationObservation']))
            env['contract'].bind_validation(validation, observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
            with g.database() as db:
                g.check_observation_records(db, observed)
        current = live['after']
        return {'schema': 'sol-native-mac-control-validation-guard-r15-v1', 'observedAt': g.now(),
                'executionHost': checked['executionHost'], 'planCurrentOrigin': checked['planCurrentOrigin'],
                'sourceManifestSHA256': prepared['sourceManifestSHA256'], 'parentHead': current['parentHead'],
                'baselinePrefix': checked['originalPrefix'], 'originalPrefix': checked['originalPrefix'],
                'macBaselinePrefix': checked['macBaselinePrefix'],
                'currentPrefix': current['parentPrefix'], 'credentialCurrent': current['credentialCurrent'],
                'credentialEvidence': current['credentialEvidence'], 'active': current['active'],
                'pendingInputs': current['pendingInputs'], 'controlAddendumProofSHA256': checked['proofSHA256'],
                'controlLiveGuard': live, 'controlReviewerDelivery': reviewer,
                'nativeInputSubmitted': False, 'canonicalIndexWritten': False,
                'historicalEvidenceRelabeled': False, 'executionAuthorityCreated': False}
    live = live_guard(proof_raw, Path(b.ROOT) / 'operator/transport-r15', env,
                      expected=expected, idle=idle, admission=admission)
    if 'continuationWindow' in state:
        b.need(live.get('continuationWindow') == state['continuationWindow'],
               'Current continuation authorization, credential or watcher staging changed')
        env['continuationReviewer'].verify(state, env)
    validation = p.validation_of(prepared)
    b.need(validation['state'] == state, 'Review must preserve exact control validation state')
    c6_raw = b.unpack(validation['sources']['c6'])
    b.need(g.regular(Path(b.ROOT) / 'operator/native-control-addendum-r15/c6/response.json', mode=0o600) == c6_raw,
           'Actual new control C6 receipt changed')
    check_c6_response(c6_raw, proof_raw, env)
    reviewer_delivery = verify_control_reviewer_live(b.parsed(c6_raw)['controlReviewerDelivery'], proof_raw, env)
    if prepared['phase'] == 'review':
        b.need(g.regular(g.ROUND / p.phase_dir(validation) / 'prepared.json', mode=0o600) == b.encoded(validation),
               'Actual fresh control VALID preparation changed')
        observed = b.parsed(b.unpack(prepared['sources']['validationObservation']))
        env['contract'].bind_validation(validation, observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
        with g.database() as db:
            g.check_observation_records(db, observed)
    return {'schema': 'sol-native-recovery-guard-r15', 'observedAt': g.now(),
            'executionHost': prepared['executionHost'], 'checkpointSourceHost': dict(b.SOURCE_HOST),
            'historicalNativeProofHost': dict(b.SOURCE_HOST), **b.checkpoint_lineage(prepared),
            'sourceManifestSHA256': prepared['sourceManifestSHA256'], 'parentHead': live['parentHead'],
            'baselinePrefix': live['baselinePrefix'], 'currentRestoration': live['currentRestoration'],
            'credentialCurrent': live['credentialCurrent'], 'credentialEvidence': live['credentialEvidence'],
            'active': live['active'], 'pendingInputs': live['pendingInputs'],
            'controlAddendumProofSHA256': checked['proofSHA256'], 'controlLiveGuard': live,
            'controlReviewerDelivery': reviewer_delivery,
            'nativeInputSubmitted': False, 'canonicalIndexWritten': False,
            'historicalEvidenceRelabeled': False, 'executionAuthorityCreated': False}


def control_reviewer_materials(proof_raw, env):
    """Build nonsecret exact graph and public qualification material for the reviewer."""
    checked = env['checkControlAddendumProof'](proof_raw); proof = b.parsed(proof_raw)
    catalog = b.parsed(b.unpack(proof['catalog']))
    source = env['controlSource']; support = source['support']
    baseline_raw = env['readControlBaseline'](proof['baseline'])
    b.need(len(baseline_raw) == proof['baseline']['bytes'] and b.sha(baseline_raw) == proof['baseline']['sha256'],
           'Reviewer baseline summary source changed')
    baseline = support.exact_json(baseline_raw)
    public_raw = env['readControlPublicInstall'](baseline['snapshot']['publicReceipt'])
    b.need(len(public_raw) == baseline['snapshot']['publicReceipt']['bytes']
           and b.sha(public_raw) == baseline['snapshot']['publicReceipt']['sha256'],
           'Reviewer public-install summary source changed')
    public = support.exact_json(public_raw)
    qualification_raw = b.unpack(proof['sourceQualification']); qualification = support.exact_json(qualification_raw)
    qualification_proof = env['controlCoercion'].bound_qualification(source, qualification)
    run = support.exact_json(b.unpack(qualification['run']))
    jobs = support.exact_json(b.unpack(qualification['jobs']))
    selected = [job for job in jobs['jobs'] if job.get('id') == qualification_proof['jobID']]
    b.need(len(selected) == 1, 'Exact qualified Actions job required')
    job = selected[0]
    summary = {'schema': 'sol-control-addendum-reviewer-summary-r15', 'proofSHA256': checked['proofSHA256'],
        'executionHost': checked['executionHost'], 'sourceManifestSHA256': checked['sourceManifestSHA256'],
        'qualificationSHA256': checked['qualificationSHA256'], 'publicInstallSHA256': checked['publicInstallSHA256'],
        'baseline': proof['baseline'], 'publication': checked['publication'],
        'planRevisionID': checked['planRevisionID'], 'contextRecordID': checked['contextRecordID'],
        'revisionHash': checked['revisionHash'], 'contextHash': checked['contextHash'],
        'catalogAfterSeq': checked['catalogAfterSeq'], 'catalogCallEventID': checked['catalogCallEventID'],
        'baselineEntryCount': len(baseline['snapshot']['entries']),
        'baselineCohortCount': len(baseline['snapshot']['cohort']), 'publicMetadataCount': len(public['records']),
        'caseCommit': public['caseCommit'], 'caseLockSHA256': public['lockfile']['sha256'],
        'actualRun': {key: run[key] for key in ('id', 'run_attempt', 'head_sha', 'head_branch', 'path', 'status', 'conclusion')},
        'actualJob': {key: job[key] for key in ('id', 'run_id', 'run_attempt', 'head_sha', 'status', 'conclusion', 'labels')},
        'nativeApprovalCreated': False, 'productResultClaimed': False}
    materials = {'proposal.json': b.unpack(proof['proposal']), 'initial-draft.json': b.unpack(proof['initialDraft']),
        'published-draft.json': b.unpack(proof['draft']), 'publication.json': b.unpack(proof['publication']),
        'preview.json': b.unpack(proof['preview']), 'plan.json': b.unpack(proof['plan']),
        'context.json': b.unpack(proof['context']),
        'catalog.json': b.encoded({'call': catalog['call'], 'success': catalog['success'],
                                   'beforeSequence': catalog['beforeSequence'], 'beforePrefix': catalog['beforePrefix']}),
        'qualification-readback.json': b.unpack(qualification['readback']), 'summary.json': b.encoded(summary),
        'source-manifest.json': source['manifestRaw']}
    for path, raw in source['files'].items():
        name = 'source.' + path.replace('/', '__')
        b.need(name not in materials, 'Distinct flattened control source filenames required')
        materials[name] = raw
    materials['delivery-manifest.json'] = b.encoded({'schema': 'sol-control-addendum-reviewer-roster-r15',
        'proofSHA256': checked['proofSHA256'], 'files': [
            {'file': name, 'sha256': b.sha(raw), 'bytes': len(raw)} for name, raw in sorted(materials.items())]})
    return checked, materials


def stage_control_reviewer(proof_raw, env):
    """Install immutable copies only where the existing reviewer can already read them."""
    import os
    import stat
    checked, materials = control_reviewer_materials(proof_raw, env)
    original = env['nativeModules']['c6_evidence_v5']; parent, rules = original.registered_permissions()
    b.need(str(parent) == b.ROOT + '/data/orchestra/tool-output', 'Existing reviewer output directory required')
    directory = parent / 'native-control-addendum-r15'
    parent_fd = original.destination_fd(parent)
    try:
        try: os.mkdir(directory.name, 0o700, dir_fd=parent_fd)
        except FileExistsError:
            b.need(directory.is_dir(), 'Reviewer delivery path is not an existing directory')
    finally: os.close(parent_fd)
    info = directory.lstat()
    b.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
           and directory.resolve(strict=True) == directory, 'Private canonical reviewer delivery directory required')
    prefix = 'sol-control-addendum-' + checked['proofSHA256'][:16] + '.'
    names = {prefix + name: raw for name, raw in materials.items()}
    for name in names:
        path = str(directory / name)
        b.need(original.effect(rules, 'read', path) == 'allow'
               and original.effect(rules, 'external_directory', path) == 'allow',
               'Existing reviewer permissions must already allow each control evidence file')
    fd = original.destination_fd(directory)
    try:
        ordered = [name for name in names if not name.endswith('.delivery-manifest.json')]
        ordered.extend(name for name in names if name.endswith('.delivery-manifest.json'))
        rows = [{**original.install(fd, name, names[name]), 'path': str(directory / name), 'nlink': 1}
                for name in ordered]
        os.fsync(fd)
    finally: os.close(fd)
    return {'schema': 'sol-control-addendum-reviewer-delivery-r15', 'proofSHA256': checked['proofSHA256'],
            'sourceManifestSHA256': checked['sourceManifestSHA256'], 'files': rows,
            'permissionChanges': False, 'nativeEventsCreated': False}


def check_control_reviewer(delivery, proof_raw, env):
    checked, materials = control_reviewer_materials(proof_raw, env)
    b.need(type(delivery) is dict and set(delivery) == {'schema', 'proofSHA256', 'sourceManifestSHA256',
               'files', 'permissionChanges', 'nativeEventsCreated'}
           and delivery['schema'] == 'sol-control-addendum-reviewer-delivery-r15'
           and delivery['proofSHA256'] == checked['proofSHA256']
           and delivery['sourceManifestSHA256'] == checked['sourceManifestSHA256']
           and delivery['permissionChanges'] is False and delivery['nativeEventsCreated'] is False,
           'Exact control reviewer delivery required')
    prefix = 'sol-control-addendum-' + checked['proofSHA256'][:16] + '.'
    rows = delivery['files']; b.need(type(rows) is list and len(rows) == len(materials), 'Complete reviewer evidence roster required')
    by_name = {row['file']: row for row in rows}
    b.need(len(by_name) == len(rows) and set(by_name) == {prefix + name for name in materials},
           'Exact reviewer evidence filenames required')
    for name, raw in materials.items():
        item = by_name[prefix + name]
        b.need(item.get('path') == b.ROOT + '/data/orchestra/tool-output/native-control-addendum-r15/' + prefix + name
               and item.get('sha256') == b.sha(raw) and item.get('bytes') == len(raw)
               and item.get('regular') is True and item.get('nlink') == 1 and item.get('mode') == '0400',
               'Reviewer evidence bytes or metadata differ: ' + name)
    return delivery


def verify_control_reviewer_live(delivery, proof_raw, env):
    checked = check_control_reviewer(delivery, proof_raw, env)
    _, materials = control_reviewer_materials(proof_raw, env)
    original = env['nativeModules']['c6_evidence_v5']; parent, rules = original.registered_permissions()
    prefix = 'sol-control-addendum-' + checked['proofSHA256'][:16] + '.'
    by_name = {item['file']: item for item in checked['files']}
    for name, raw in materials.items():
        item = by_name[prefix + name]
        b.need(original.effect(rules, 'read', item['path']) == 'allow'
               and original.effect(rules, 'external_directory', item['path']) == 'allow'
               and env['guard'].regular(item['path'], mode=0o400) == raw,
               'Actual reviewer-readable control evidence changed: ' + name)
    return checked
