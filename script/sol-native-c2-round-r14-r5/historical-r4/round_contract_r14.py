"""Pure, explicit new planning authority. Historical inputs are never overwritten."""
import base64
import copy
import hashlib
import json
from pathlib import PurePosixPath
import re
import types
import credential_renewal_evidence_r14 as renewal

ROOT = '/home/runner/work/_temp/sol-native-recovery'
CASE = '/home/runner/work/hugr-orchestra/hugr-orchestra'
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
HEAD = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
TREE = 'e31ac27d009ee9112a62ebce499f7f0b12225614'
BASE = 'a20cdb9e3cdb60c1dba51cd525b1666c59d27a07'
BASELINE = 7596
METHOD = 'sol-recovery-20261202-r14-c2'
CARD = 'sol-native-scope-recovery-r14-c2'
NAMESPACE = ROOT + '/operator/native-c2-round-r14'
HISTORICAL_PLAN = 'evt_maestro_plan_revision_e53807abc04a6c7c7f4ef177f9dca01a7e6ab17ecf0bcc66d04846b87714dfea'
HISTORICAL_CONTEXT = 'evt_maestro_context_9fa217ea2c6e4f21188fb3f250145b053df8237da23566d51fa0430c52b8e8bc'
HISTORICAL_VALID = 'evt_maestro_validation_4c78ef078fcf8073389be7a23bd04eff4c04062da95296aa4690474dfad1322c'
FIX_FIRST_ID = 'evt_maestro_review_dc299561b7dbdac33d816fced7f03ed81cdfba766aaa8ffcbedb892e1c1e3637'
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
TASK_INTENT = 'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26'
TOKEN = 'arm-8c5fdaa34bd75d22f966839ebe46f64e'
LABEL = 'SOL native TUI C7 correction v11 541ca9da'
HOSTED_DIGEST = 'ee6907dbc7a64d4562443c5d571571a395ecf24fe58cb647cde121d2a40f8699'
FIXED_ASSETS = {
    'originalState': '808f40a7993ee827f467626861e45ce38fef82c397265820c5efd68b76bf3f92',
    'originalCard': '6a469778c160615ffaae6187a4f904577fc0e50ee0c6e060957fba6812c22f15',
    'originalIntent': INTENT_SHA,
    'frozenN': 'fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d',
    'originalPlan': '8abadcf3746180de58e9bba4096af70651dcf66cd45554fd9822698d58526a6d',
    'fixFirst': '60ff5e60bec97d12e2100299eaad9e92fdfadb04ef078508d058a4d49b02a823',
    'ownerScope': 'fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6',
}
DEPENDENCIES = {
    'handoff': '5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be',
    'cold': 'c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523',
    'originalAdmission': '0cbd66843db8835dc0216b0e8d2a3e6755aaf82be680f365c7ad2e0f42c6f889',
    'indexObserver': 'd1892b9f9310d32bb2bb816335a98f97d6c32fa0972792975b14272db66a6d8c',
    'indexHelper': '7b9a9481b409bd84f97a239eaaf1a067e082bf3a7cf7e8d2c3b6081df122e454',
}
C2_MANIFEST = 'ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b'
C6_WRAPPER_SHA256 = '252edcc13295899f9857640b9abb1b7e8d6def6a157b169ff7a369a7e1548bbb'
C2_WORKFLOW = '.github/workflows/sol-c2-supplement-r14.yml'
PHASES = ('plan', 'validation', 'review')
TOOLS = {'plan': 'maestro_record_plan_revision', 'validation': 'maestro_record_validation', 'review': 'maestro_request_review'}
LATER_PREFIXES = ('maestro.approval.', 'maestro.authorization.', 'maestro.dispatch.')
FORBIDDEN_TOOLS = ('task', 'Task', 'maestro_present_approval', 'maestro_record_approval',
                   'maestro_grant_authorization', 'maestro_arsenal_execute')

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + '\n').encode()

def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None

def asset(raw):
    need(isinstance(raw, bytes), 'Exact raw input bytes required')
    return {'sha256': sha(raw), 'bytes': len(raw), 'dataB64': base64.b64encode(raw).decode()}

def unpack(value):
    need(isinstance(value, dict) and set(value) == {'sha256', 'bytes', 'dataB64'}
         and type(value['bytes']) is int and value['bytes'] >= 0 and digest(value['sha256']),
         'Bound raw asset required')
    raw = base64.b64decode(value['dataB64'], validate=True)
    need(len(raw) == value['bytes'] and sha(raw) == value['sha256'], 'Raw asset bytes differ')
    return raw

def one(items, message):
    need(len(items) == 1, message)
    return items[0]

def no_execution(events):
    need(not any(e['type'].startswith(LATER_PREFIXES) for e in events), 'Planning created execution authority')
    need(not any(e['type'] == 'session.next.tool.called.1' and e['data'].get('tool') in FORBIDDEN_TOOLS for e in events),
         'Unexpected presentation, owner, arm or Task call')

def qualification(bundle, qualifier):
    need(set(bundle) == {'files', 'evidence', 'jobID', 'qualificationDescriptor'}, 'Complete C2 source and actual CI evidence required')
    files = {name: unpack(value) for name, value in bundle['files'].items()}
    raw = files['source-manifest.json']
    need(sha(raw) == C2_MANIFEST, 'Frozen C2 supplement manifest differs')
    manifest = json.loads(raw)
    need(manifest.get('schema') == 'sol-c2-supplement-source-r14', 'C2 source schema differs')
    rows = manifest['files']
    need(set(files) == {'source-manifest.json', *(row['path'] for row in rows)}
         and len(rows) == len({row['path'] for row in rows}), 'Exact C2 source roster required')
    for row in rows:
        name = row['path']; path = PurePosixPath(name)
        need(not path.is_absolute() and '..' not in path.parts and str(path) == name,
             'Unsafe C2 source member')
        need(len(files[name]) == row['bytes'] and sha(files[name]) == row['sha256'], 'C2 source member changed')
    evidence = {name: unpack(value) for name, value in bundle['evidence'].items()}
    wanted = {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'}
    need(set(evidence) == wanted and type(bundle['jobID']) is int, 'Actual C2 qualification evidence roster differs')
    evidence['manifest'] = raw
    class V:
        InvalidReturn = ValueError
        need = staticmethod(need)
        digest = staticmethod(digest)
        oid = staticmethod(lambda v: isinstance(v, str) and re.fullmatch('[a-f0-9]{40}', v) is not None)
        @staticmethod
        def relative_path(v):
            p = PurePosixPath(v)
            need(not p.is_absolute() and '..' not in p.parts and str(p) == v, 'Unsafe qualified source path')
    class E:
        raw = evidence
        def require(self, ref):
            need(ref in evidence, 'Qualification evidence missing')
            return ref
        def hash(self, ref):
            return sha(evidence[self.require(ref)])
        def json(self, ref):
            return json.loads(evidence[self.require(ref)])
    refs = {key: key for key in evidence}; refs['jobID'] = bundle['jobID']
    policy = {'manifest': C2_MANIFEST, 'tests': manifest['testCount'], 'format': 'r13-handoff-results',
              'rosterSchema': 'sol-r13-source-roster', 'workflow': C2_WORKFLOW,
              'modules': {manifest['entrypoint']: one([r for r in rows if r['path'] == manifest['entrypoint']],
                                                     'Unique C2 entrypoint required')['sha256']}}
    result = qualifier.check(V, refs, E(), policy, 'c2Supplement')
    descriptor_raw = unpack(bundle['qualificationDescriptor'])
    descriptor = json.loads(descriptor_raw)
    module = types.ModuleType('r14_qualified_c2_descriptor')
    module.__file__ = '<qualified-C2-qualification_r14.py>'
    exec(compile(files['qualification_r14.py'], module.__file__, 'exec'), module.__dict__)
    bound = module.validate(descriptor, C2_MANIFEST)
    need(all(bound[key] == result[key] for key in ('sourceManifestSHA256', 'sourceCommit', 'runID', 'jobID', 'attempt'))
         and bound['testCount'] == result['testsRun'] and bound['workflow'] == C2_WORKFLOW,
         'Actual C2 descriptor differs from independently retained qualification evidence')
    return dict(result, entrypoint=manifest['entrypoint'], workflow=C2_WORKFLOW,
                qualificationDescriptorSHA256=sha(descriptor_raw), qualifiedDescriptor=bound,
                rawEvidence={key: sha(value) for key, value in evidence.items()})

def original(raws, native):
    need(set(raws) == set(FIXED_ASSETS), 'Complete preserved history roster required')
    for name, expected in FIXED_ASSETS.items():
        need(sha(raws[name]) == expected, 'Historical raw input changed: ' + name)
    state = native.check_source_state(raws['originalState'], raws['originalCard'], raws['originalIntent'], raws['frozenN'])
    review = json.loads(raws['fixFirst'])
    need(review['id'] == FIX_FIRST_ID and review['seq'] == 7587
         and review['type'] == 'maestro.review.received.2'
         and review['data']['verdict'] == 'FIX_FIRST'
         and review['data']['validationRecordID'] == HISTORICAL_VALID
         and review['data']['workCardHash'] == FIXED_ASSETS['originalCard'], 'Actual old FIX_FIRST required')
    need(sha(('backend' + chr(0)).encode() + raws['originalIntent'] + bytes([0])) == TASK_INTENT,
         'Exact unchanged native Task intent hash differs')
    plan = json.loads(raws['originalPlan'])
    need(plan['methodVersion'] == 'sol-recovery-20261202-v11' and len(plan['constraints']) == 14,
         'Exact original fourteen-constraint V11 plan required')
    return state, plan

def amendment(host, c2):
    return (
        'Additive C2 evidence round ' + METHOD + ' in the same original campaign. '
        'Preserve all fourteen earlier constraints verbatim as historical provenance; this constraint identifies '
        'only the current planning/review and external quality-control bindings. The actual original native '
        'Standard receipt ' + FIX_FIRST_ID + ' at sequence7587 is FIX_FIRST, raw SHA256 ' + FIXED_ASSETS['fixFirst'] +
        '; the parent stopped at7596 with no presentation, grant or Task. Preserve the full receipt and its '
        'C2 P1 tests.weak-oracle and C4 P2 reliability.error-handling findings. C4 remains OPEN/P2, preexisting '
        'outside these two product writes; no correction, waiver or reviewer disposition is claimed here. '
        'C22 remains deferred and the prior C5P2 cleanup remains open. '
        'Execution host is actual Actions ' + str(host['runID']) + '/' + str(host['jobID']) + '/' + str(host['attempt']) +
        ', workflow source ' + host['workflowSource'] + ', runtime ' + RUNTIME + ', original Session ' + SID +
        ', project ' + PROJECT + ', clean case ' + HEAD + '/' + TREE + '. '
        'The historical index8172 is preserved in its original binding. The separately qualified readonly '
        'index epoch8172-to28fd changes only six first24-byte entry stat fields; no index rewrite is authorized. '
        'The exact worker intent remains ' + INTENT_SHA + ' (23842 bytes), taskIntent ' + TASK_INTENT +
        ', two ordered product writes and literal frozen N unchanged. The intent names the earlier V11 proposal; '
        'those embedded proposal/card/host references remain verbatim history and do not substitute for this '
        'new native plan, CURRENT context, fresh C6, VALID, independent Standard review, matching presentation '
        'and a new normal delegated first owner reply. No execution consent is claimed by this operator input. '
        'Keep the thirteen existing permission rules, arm label ' + LABEL + ', retryBudget3 metadata, token ' + TOKEN +
        ' unused, and published Sprint retry_budget0 unchanged. No new permission request is part of this round. '
        'C2 is a separate readonly operator quality gate for the already explicit ban on broad catch: '
        'top-level and nested nonenumerable message getters must propagate the exact thrown sentinel with zero '
        'coercion attempts. Qualification manifest ' + c2['sourceManifestSHA256'] + ' at source ' + c2['sourceCommit'] +
        ', actual Linux Actions ' + str(c2['runID']) + '/' + str(c2['jobID']) + '/' + str(c2['attempt']) +
        ' passed ' + str(c2['testsRun']) + ' source-control tests. Qualification proves this operator oracle, '
        'not a future product candidate. After the original Task hold and unchanged e599 diagnostic at the exact '
        'held tree, the qualified C2 candidate gate must separately PASS against actual error.ts, record.ts, frozen N '
        'and the original diagnostic/attestation, under current custody and H3 authority immediately before any C '
        'publication; missing/FAIL/mismatched evidence prevents C. Existing B/N/frozen N/e599 and official C '
        'qualification, native code review, blocking judge, settlement and Atlas remain mandatory. '
        'Do not alter worker tests, diagnostic, product scope, runtime or Relay publication to satisfy this control. '
        'This turn requests only one real maestro_workflows success, the full new native plan and its grounded '
        'CURRENT context in that order, then stops. C6 is a separate operator step afterward. Never invent, replay '
        'or relabel catalog, plan, context, C6, validation, review, owner, grant, Task or landing identifiers.'
    )

def request(phase, value):
    need(phase in PHASES, 'Unsupported native phase')
    if phase == 'plan':
        text = ('Continue only the new C2 planning round in the original Session. This is an operator quality '
                'instruction, not an owner execution reply. Call maestro_workflows with exactly '
                '{"workflow":"894f3fb3-d039-4286-95b0-bc612a133ea1"}. Require a successful actual catalog with '
                'unavailable [], published version ccb17349-52dd-41a1-ab0b-a87e673b80c4 and the unchanged six parameters. '
                'Then call maestro_record_plan_revision with the entire exact object below. Use its actual returned '
                'plan ID to call maestro_record_context, require CURRENT and GROUNDED, return the real records, '
                'and stop. Do not validate, review, present, authorize, change permissions, arm or execute a Task.\n\n')
    elif phase == 'validation':
        text = ('Continue only the prepared C2-round validation. Fresh native plan/CURRENT and separately bound '
                'actual Linux C6 are supplied. Call maestro_record_validation once with the entire exact object '
                'below, return its actual tool result and stop. Preserve original six historical case checks; '
                'do not rerun or relabel B/N. Do not review, present, approve, grant, change permissions, arm or Task.\n\n')
    else:
        text = ('Continue only this new independent native Standard plan review. Call maestro_request_review '
                'once with the exact object below, allow its own independent method to finish, return its actual '
                'receipt or exact technical refusal, and stop. Deliver the C2 supplemental control and the full '
                'previous FIX_FIRST to the reviewer. C4 remains OPEN/P2, not fixed or waived; C22 remains deferred. '
                'The independent reviewer owns disposition. Do not synthesize an outcome, manually drive reviewer '
                'children, rerun historical B/N, present approval, grant, change permissions, arm or execute a Task.\n\n')
    return encoded({'prompt': {'text': text + 'Exact native tool input:\n' + encoded(value).decode()},
                    'delivery': 'queue', 'resume': True})

def base_preparation(phase, value, host, pins, manifest, expected, sources):
    need(phase in PHASES and digest(manifest) and type(expected) is int and expected >= BASELINE,
         'Explicit new source, phase and observed sequence required')
    raw = request(phase, value)
    return {'schema': 'sol-native-c2-round-preparation-r14', 'phase': phase,
            'executionHost': host, 'transportPins': pins, 'sourceManifestSHA256': manifest,
            'qualifiedDependencies': dict(DEPENDENCIES), 'expectedSequence': expected,
            'input': value, 'request': asset(raw), 'sources': sources,
            'nativeInputSubmitted': False, 'executionAuthorityCreated': False}

def prepare_plan(raws, c2_bundle, host, pins, manifest, native, qualifier, renewal_bundle=None):
    native.check_three_provenances(host, json.loads(raws['originalState']))
    _, old = original(raws, native)
    c2 = qualification(c2_bundle, qualifier)
    need(set(pins) == {'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256', 'coldGateSHA256'}
         and all(digest(value) for value in pins.values()), 'Exact current transport proof pins required')
    value = copy.deepcopy(old)
    value['methodVersion'] = METHOD
    value['constraints'].append({'source': 'maestro', 'value': amendment(host, c2)})
    sources = {name: asset(raw) for name, raw in raws.items()}
    sources['c2Qualification'] = asset(encoded(c2_bundle))
    prepared = base_preparation('plan', value, host, pins, manifest, BASELINE, sources)
    prepared['c2Qualification'] = c2
    if renewal_bundle is not None:
        renewal_proof = renewal.validate_bundle(renewal_bundle, host, qualifier)
        need(renewal_proof['originalColdGateSHA256'] == pins['coldGateSHA256']
             and renewal_proof['observedBoundary']['originalBindingSHA256'] == pins['bindingSHA256'],
             'Renewal references a different immutable transport COLD gate or original binding')
        sources['credentialRenewal'] = asset(encoded(renewal_bundle))
        prepared['credentialRenewalEvidence'] = renewal_proof
        q = renewal_proof['qualification']
        value['constraints'][-1]['value'] += (
            ' Separately qualified credential renewal is historical transport evidence only: refresh source ' +
            renewal_proof['sourceManifestSHA256'] + ', actual Linux qualification ' + str(q['runID']) + '/' +
            str(q['jobID']) + '/' + str(q['attempt']) + ' at ' + q['sourceCommit'] +
            ', raw refresh receipt ' + renewal_proof['refreshReceiptSHA256'] +
            ', original immutable COLD receipt ' + renewal_proof['originalColdReceiptSHA256'] +
            ', separate full-thirteen-session boundary raw ' + renewal_proof['observedBoundaryRawSHA256'] +
            '. All thirteen original prefixes and exact pre-refresh current heads were checked; '
            'the three historical dispatch Sessions did not advance. The renewal changed the existing credential value/time_updated only while the parent stayed7596; '
            'it submitted no native input, provider turn, owner reply or Task and did not restart the runtime. '
            'The guard must still compare the actual current nine sealed rows and retained renewal receipt, '
            'and require at least3600 seconds current credential validity before each new native admission. '
            'Neither the old COLD proof nor original R14 source qualification is relabeled by this extension.')
        prepared['request'] = asset(request('plan', value))
    return prepared

def observation_events(prepared, observed, terminal=True):
    need(observed.get('schema') == 'sol-native-c2-round-observation-r14'
         and observed.get('executionHost') == prepared['executionHost']
         and observed.get('sourceManifestSHA256') == prepared['sourceManifestSHA256']
         and observed.get('preparationSHA256') == sha(encoded(prepared))
         and observed.get('phase') == prepared['phase'], 'Observation is not this prepared phase')
    events = observed['events']
    start = prepared['expectedSequence']
    need(type(observed.get('parentHead')) is int and observed['parentHead'] >= start
         and [e['seq'] for e in events] == list(range(start + 1, observed['parentHead'] + 1))
         and len({e['id'] for e in events}) == len(events), 'Incomplete or duplicate actual event window')
    no_execution(events)
    if terminal:
        need(events and observed.get('active') == {} and observed.get('pendingInputs') == 0
             and events[-1]['type'] == 'session.next.step.ended.2'
             and events[-1]['data'].get('finish') == 'stop', 'Actual terminal idle native phase required')
    return events

def bind_plan(prepared, observed):
    need(prepared['phase'] == 'plan', 'Original new plan preparation required')
    events = observation_events(prepared, observed)
    wanted = prepared['input']
    plan = one([e for e in events if e['type'] == 'maestro.plan_revision.recorded.3'], 'One actual fresh plan required')
    context = one([e for e in events if e['type'] == 'maestro.context.recorded.2'], 'One actual fresh CURRENT context required')
    call = one([e for e in events if e['type'] == 'session.next.tool.called.1' and
                e['data'].get('tool') == TOOLS['plan']], 'One exact native plan call required')
    need(call['data'].get('input') == wanted, 'Complete native plan input differs')
    p, c = plan['data'], context['data']
    need(plan['id'] == p['id'] != HISTORICAL_PLAN and p['sessionID'] == SID
         and re.fullmatch('evt_maestro_plan_revision_[a-f0-9]{64}', plan['id'])
         and p['revisionHash'] == plan['id'].removeprefix('evt_maestro_plan_revision_'), 'Fresh plan identity differs')
    for key in ('admissionMessageID', 'methodVersion', 'goal', 'acceptance', 'scope', 'constraints',
                'reviewRequirement', 'assumptions', 'risks'):
        need(p[key] == wanted[key], 'Fresh native plan field differs: ' + key)
    upstream = dict(wanted['upstream'], schema='maestro-upstream-attribution-v1', projectID=PROJECT,
                    memberID='archie', profile='upstream', parentSessionID=SID)
    need(p['grounding']['units'] == wanted['units'] and p['upstreamAttribution'] == upstream,
         'Fourteen Own units or original Archie attribution differ')
    w = p['workflowBinding']; expected = wanted['workflow']
    need(w['publication']['projectID'] == PROJECT and w['publication']['documentID'] == expected['documentID']
         and w['publication']['activeVersionID'] == 'ccb17349-52dd-41a1-ab0b-a87e673b80c4'
         and w['parameters'] == expected['parameters'] and w['writePaths'] == expected['writePaths'],
         'Unchanged workflow publication, six parameters or writes differ')
    need(context['id'] == c['id'] != HISTORICAL_CONTEXT and c['sessionID'] == SID and c['projectID'] == PROJECT
         and c['planRevisionID'] == plan['id'] and c['planRevisionHash'] == p['revisionHash']
         and c['status'] == 'CURRENT' and c['mode'] == 'GROUNDED' and c['headSHA'] == HEAD and c['directory'] == CASE
         and re.fullmatch('evt_maestro_context_[a-f0-9]{64}', c['id']) and digest(c['contextHash']),
         'Fresh actual CURRENT grounding differs')
    catalog = one([e for e in events if e['type'] == 'session.next.tool.called.1' and
                   e['data'].get('tool') == 'maestro_workflows'], 'One fresh real catalog call required')
    need(catalog['data']['input'] == {'workflow': expected['documentID']}, 'Exact catalog input differs')
    success = one([e for e in events if e['data'].get('callID') == catalog['data']['callID'] and
                   e['type'] in ('session.next.tool.success.1', 'session.next.tool.failed.1', 'session.next.tool.failure.1')],
                  'Unique actual catalog outcome required')
    need(success['type'] == 'session.next.tool.success.1'
         and BASELINE < catalog['seq'] < success['seq'] < call['seq'] < plan['seq'] < context['seq'],
         'Fresh catalog, plan and CURRENT ordering differs')
    need(not any(e['type'].startswith(('maestro.validation.', 'maestro.review.')) for e in events),
         'Planning turn advanced beyond CURRENT')
    host = prepared['executionHost']
    return {'sessionID': SID, 'projectID': PROJECT, 'runtimeRevision': RUNTIME,
            'hostRun': host['runID'], 'hostJob': host['jobID'], 'hostAttempt': host['attempt'],
            'planRevisionID': plan['id'], 'revisionHash': p['revisionHash'], 'contextRecordID': context['id'],
            'contextHash': c['contextHash'], 'catalogAfterSeq': BASELINE, 'catalogCallEventID': catalog['id'],
            'catalogSuccessEventID': success['id'], 'nativePlanSequence': plan['seq'], 'nativeContextSequence': context['seq'],
            'observedPlanTurnHead': observed['parentHead'],
            'reviewerReadableOutputDirectory': ROOT + '/data/orchestra/tool-output'}

def bind_validation(prepared, observed, checks):
    need(prepared['phase'] == 'validation', 'New validation preparation required')
    events = observation_events(prepared, observed)
    need(not any(e['type'].startswith(('maestro.plan_revision.', 'maestro.context.', 'maestro.review.')) for e in events),
         'Validation phase changed plan/context or started review')
    call = one([e for e in events if e['type'] == 'session.next.tool.called.1' and
                e['data'].get('tool') == TOOLS['validation']], 'One native validation call required')
    need(call['data'].get('input') == prepared['input'], 'Exact validation input differs')
    event = one([e for e in events if e['type'] == 'maestro.validation.recorded.3'], 'One actual fresh VALID required')
    v, state = event['data'], prepared['state']
    need(event['id'] == v['id'] != HISTORICAL_VALID and v['outcome'] == 'VALID' and v['sessionID'] == SID
         and re.fullmatch('evt_maestro_validation_[a-f0-9]{64}', v['id']), 'Fresh actual VALID identity differs')
    for key in ('planRevisionID', 'contextRecordID', 'contextHash', 'workCardID', 'workCardHash'):
        need(v[key] == state[key], 'Actual VALID binding differs: ' + key)
    need(v['workCard'] == prepared['input']['workCard'] and sha(v['workCard'].encode()) == state['workCardHash']
         and v['checks'] == prepared['input']['checks'] == checks and v['reviewBaseSHA'] == BASE, 'Actual VALID card/checks/base differs')
    success = one([e for e in events if e['data'].get('callID') == call['data']['callID'] and
                   e['type'] in ('session.next.tool.success.1', 'session.next.tool.failed.1', 'session.next.tool.failure.1')],
                  'One actual validation tool outcome required')
    need(success['type'] == 'session.next.tool.success.1' and call['seq'] < event['seq'] < success['seq'],
         'Validation result ordering differs')
    text = success['data'].get('structured', {}).get('value')
    prefix = 'VALID: ' + v['id'] + '\n\nBindings: '
    need(isinstance(text, str) and text.startswith(prefix) and text.count('\n\nBindings: ') == 1,
         'Actual native VALID binding text required')
    bindings = json.loads(text[len(prefix):])
    need(set(bindings) == {'validationRecordID', 'validationHash', 'policyHash', 'workCardHash', 'reviewBaseSHA'}
         and bindings['validationRecordID'] == v['id'] and bindings['workCardHash'] == state['workCardHash']
         and bindings['reviewBaseSHA'] == BASE and bindings['policyHash'] == v['reviewPolicyHash']
         and digest(bindings['validationHash']) and digest(bindings['policyHash']),
         'Native returned validation bindings differ')
    need(success['data'].get('content') == [{'type': 'text', 'text': text}],
         'Native VALID structured and visible result differ')
    return {'record': event, 'toolSuccess': success, 'bindings': bindings, 'state': state}

def bind_review(prepared, observed):
    need(prepared['phase'] == 'review', 'Fresh review preparation required')
    events = observation_events(prepared, observed)
    need(not any(e['type'].startswith(('maestro.plan_revision.', 'maestro.context.', 'maestro.validation.')) for e in events),
         'Review changed its plan/context/VALID')
    call = one([e for e in events if e['type'] == 'session.next.tool.called.1' and
                e['data'].get('tool') == TOOLS['review']], 'One new independent review call required')
    need(call['data'].get('input') == prepared['input'], 'Exact new review call differs')
    reviews = [e for e in events if e['type'].startswith('maestro.review.received.')]
    need(len(reviews) <= 1, 'Competing review receipts require reconciliation')
    if not reviews:
        return {'state': 'terminal-without-review-receipt', 'review': None, 'call': call,
                'executionAuthorityCreated': False}
    event = reviews[0]; v = event['data']; state = prepared['state']
    need(event['id'] != FIX_FIRST_ID and v['validationRecordID'] == prepared['input']['validationRecordID']
         and v['sessionID'] == SID and v['stage'] == 'plan'
         and v['reviewMethodVersion'] == 'review-v2/plan/standard'
         and v['workCardHash'] == state['workCardHash']
         and v['artifact']['workCardHash'] == state['workCardHash']
         and v['artifact']['headSHA'] == HEAD and v['artifact']['baseSHA'] == BASE
         and v['hostedChecksDigest'] == HOSTED_DIGEST and call['seq'] < event['seq'],
         'New review does not bind the actual current VALID/card/case')
    need(v['verdict'] in ('APPROVE', 'FIX_FIRST', 'REJECT'), 'Unrecognized actual native verdict')
    return {'state': 'actual-' + v['verdict'].lower(), 'review': event, 'call': call,
            'executionAuthorityCreated': False}

def c2_materials(plan):
    bundle = json.loads(unpack(plan['sources']['c2Qualification']))
    values = {'source.' + name.replace('/', '__'): unpack(value) for name, value in bundle['files'].items()}
    need(len(values) == len(bundle['files']), 'C2 flattened source names collide')
    values.update({'qualification.' + name + ('.log' if name == 'log' else '.json'): unpack(value)
                   for name, value in bundle['evidence'].items()})
    values['historical-fix-first.json'] = unpack(plan['sources']['fixFirst'])
    values['qualification-descriptor.json'] = unpack(bundle['qualificationDescriptor'])
    prefix = 'sol-c2-r14-' + C2_MANIFEST[:16] + '-' + plan['c2Qualification']['rawEvidence']['log'][:16] + '.'
    return {prefix + name: raw for name, raw in values.items()}

def check_c2_delivery(value, plan):
    need(value.get('schema') == 'sol-c2-reviewer-delivery-r14'
         and value.get('sourceManifestSHA256') == plan['c2Qualification']['sourceManifestSHA256'] == C2_MANIFEST
         and value.get('qualification') == plan['c2Qualification']
         and value.get('originalFixFirstSHA256') == FIXED_ASSETS['fixFirst']
         and value.get('permissionChanges') is False and value.get('nativeEventsCreated') is False,
         'Source-bound C2 reviewer delivery required')
    expected = c2_materials(plan); rows = value.get('files')
    need(isinstance(rows, list) and len(rows) == len(expected)
         and len({row['file'] for row in rows}) == len(rows), 'Exact C2 reviewer evidence roster required')
    need({row['file'] for row in rows} == set(expected), 'C2 delivery omitted or added evidence')
    for row in rows:
        raw = expected[row['file']]
        need(row['path'] == ROOT + '/data/orchestra/tool-output/' + row['file']
             and row['sha256'] == sha(raw) and type(row['bytes']) is int and row['bytes'] == len(raw)
             and row['regular'] is True and row['mode'] == '0400'
             and type(row['nlink']) is int and row['nlink'] == 1
             and type(row['ownerUID']) is int and row['ownerUID'] >= 0, 'C2 delivered evidence descriptor differs')
    return value
