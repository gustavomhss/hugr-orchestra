"""One explicitly qualified six-byte Markdown reconciliation; never rewrite a native input or record."""
import json
from pathlib import PurePosixPath
import re

import round_contract_r14 as c

PLAN_SOURCE_MANIFEST = '0cff74ae4b890bfe81d6316c960fe02c762f339497eb0966e7b92cfab1fc17e1'
PLAN_PREPARATION_SHA256 = 'cf7838cc97b7786dc741951213a7b709379006f2b434b412d327c25ea298f92a'
PLAN_OBSERVATION_SHA256 = '5ea5b76e6f6a1a704e69edec592ee1e7f2c2eb8538241b5b4fd899f036887e5c'
PLAN_MARKER_SHA256 = 'ec0e672eabb8c0885fd925d9cba3c8cc88882476e8e10973597aa26571146050'
PLAN_REQUEST_SHA256 = 'e8fb1681ebc69f5edabb11ab64860081a06657d1bd098a93aec0c87a92bd1502'
EXPECTED_INPUT_SHA256 = 'dc7e652d7f8243e17d19200536589961c53bf48918d3ef2013e7779e7d8a847a'
ACTUAL_INPUT_SHA256 = 'b3c48be260d309a0c7996a4934e999b740148898b7079a986c3d13a3b2e9becc'
EXPECTED_CONSTRAINT_SHA256 = 'd7ea3fc48a1a835eb371e9368c7711a954a1b628b951ceb481b214f680484c9f'
ACTUAL_CONSTRAINT_SHA256 = '3212605200d42504d02ad6642f745b4b67295366ede7047fa94016cbd3d74886'
PLAN_ID = 'evt_maestro_plan_revision_6b920292bfe97fa4f9e95a306ca157c0d84d5aff64f22ab0116426dc6824e530'
CONTEXT_ID = 'evt_maestro_context_212424867570fed341aa8c2471a8dfb198661248d6a9ebbad86c8f38bcb1e81a'
ORIGINAL_NAMESPACE = c.ROOT + '/operator/native-c2-round-r14'
RECONCILIATION_DIRECTORY = ORIGINAL_NAMESPACE + '/reconciliation-r5'
ENVIRONMENT_SHA256 = 'f2371efa1cf861dd6b4d94ebdee49146fdf7deb0300394fc8166f5d7b865ed1f'
ENVIRONMENT_HELPER_SHA256 = '2b35ee6ea5b667c15d06cc0e2047ea0fc8cc0630974822a6cf2de2e9f612d904'
FAILED_OBSERVER_SHA256 = 'a93c8a74a346f6825c16c209506bdd70d19722ace0da465eb28a0adeccf18c27'
DELETION = b' --- |'
OFFSET = 5001

def validate_pair(expected_input, actual_input):
    c.need(isinstance(expected_input, dict) and isinstance(actual_input, dict)
           and set(expected_input) == set(actual_input), 'Exact expected and actual input objects required')
    c.need(c.sha(c.encoded(expected_input)) == EXPECTED_INPUT_SHA256
           and c.sha(c.encoded(actual_input)) == ACTUAL_INPUT_SHA256, 'Acquired expected/actual input pins differ')
    c.need(all(expected_input[k] == actual_input[k] for k in expected_input if k != 'constraints'),
           'Non-constraint native input field changed')
    expected = expected_input['constraints']; actual = actual_input['constraints']
    c.need(isinstance(expected, list) and isinstance(actual, list) and len(expected) == len(actual) == 15,
           'Exact fifteen-constraint input roster required')
    c.need(all(expected[i] == actual[i] for i in range(15) if i != 10),
           'A different native constraint changed')
    left, right = expected[10], actual[10]
    c.need(isinstance(left, dict) and isinstance(right, dict) and set(left) == set(right) == {'source', 'value'}
           and left['source'] == right['source'] == 'stakeholder'
           and type(left['value']) is str and type(right['value']) is str, 'Historical constraint metadata differs')
    wanted = left['value'].encode(); observed = right['value'].encode()
    c.need(len(wanted) == 7224 and len(observed) == 7218
           and c.sha(wanted) == EXPECTED_CONSTRAINT_SHA256 and c.sha(observed) == ACTUAL_CONSTRAINT_SHA256,
           'Only the acquired historical table values may be reconciled')
    c.need(wanted[OFFSET:OFFSET + len(DELETION)] == DELETION
           and wanted[:OFFSET] == observed[:OFFSET]
           and wanted[OFFSET + len(DELETION):] == observed[OFFSET:],
           'Only the exact six ASCII divider bytes at the fixed offset may differ')
    return {'schema': 'sol-native-plan-input-reconciliation-r14',
            'expectedInputSHA256': EXPECTED_INPUT_SHA256, 'actualInputSHA256': ACTUAL_INPUT_SHA256,
            'expectedConstraintSHA256': EXPECTED_CONSTRAINT_SHA256,
            'actualConstraintSHA256': ACTUAL_CONSTRAINT_SHA256,
            'field': 'constraints[10].value', 'operation': 'delete', 'expectedRange': [5001, 5007],
            'actualRange': [5001, 5001], 'deletedASCII': DELETION.decode(), 'deletedBytes': 6,
            'expectedConstraintBytes': 7224, 'actualConstraintBytes': 7218,
            'otherInputFieldsUnchanged': True, 'nativeInputsEqual': False,
            'nativeRecordsRewritten': False, 'oldObserverReclassified': False,
            'newPlanAdmissionPermitted': False}

def validate_sources(prepared, observed):
    c.need(prepared.get('sourceManifestSHA256') == PLAN_SOURCE_MANIFEST
           and c.sha(c.encoded(prepared)) == PLAN_PREPARATION_SHA256
           and prepared.get('phase') == 'plan' and prepared.get('expectedSequence') == c.BASELINE,
           'Exact original qualified R4 plan preparation required')
    c.need(c.sha(c.encoded(observed)) == PLAN_OBSERVATION_SHA256
           and observed.get('sourceManifestSHA256') == PLAN_SOURCE_MANIFEST
           and observed.get('attemptSHA256') == PLAN_MARKER_SHA256
           and observed.get('requestSHA256') == prepared['request']['sha256'] == PLAN_REQUEST_SHA256,
           'Exact acquired unbound R4 observation required')
    c.need('phaseBindings' not in observed and observed.get('nativeInputSubmitted') is False
           and observed.get('executionAuthorityCreated') is False,
           'A refused original observation cannot be relabeled as an R4 bound result')

def bind_plan(prepared, observed):
    validate_sources(prepared, observed)
    c.need(prepared['phase'] == 'plan', 'Original new plan preparation required')
    events = c.observation_events(prepared, observed)
    wanted = prepared['input']
    plan = c.one([e for e in events if e['type'] == 'maestro.plan_revision.recorded.3'], 'One actual fresh plan required')
    context = c.one([e for e in events if e['type'] == 'maestro.context.recorded.2'], 'One actual fresh CURRENT context required')
    call = c.one([e for e in events if e['type'] == 'session.next.tool.called.1' and
                e['data'].get('tool') == c.TOOLS['plan']], 'One exact native plan call required')
    actual_input = call['data'].get('input')
    validate_pair(wanted, actual_input)
    p, ctx = plan['data'], context['data']
    c.need(plan['id'] == p['id'] != c.HISTORICAL_PLAN and p['sessionID'] == c.SID
         and re.fullmatch('evt_maestro_plan_revision_[a-f0-9]{64}', plan['id'])
         and p['revisionHash'] == plan['id'].removeprefix('evt_maestro_plan_revision_'), 'Fresh plan identity differs')
    for key in ('admissionMessageID', 'methodVersion', 'goal', 'acceptance', 'scope', 'constraints',
                'reviewRequirement', 'assumptions', 'risks'):
        target = actual_input[key] if key == 'constraints' else wanted[key]
        c.need(p[key] == target, 'Fresh native plan field differs: ' + key)
    upstream = dict(wanted['upstream'], schema='maestro-upstream-attribution-v1', projectID=c.PROJECT,
                    memberID='archie', profile='upstream', parentSessionID=c.SID)
    c.need(p['grounding']['units'] == wanted['units'] and p['upstreamAttribution'] == upstream,
         'Fourteen Own units or original Archie attribution differ')
    w = p['workflowBinding']; expected = wanted['workflow']
    c.need(w['publication']['projectID'] == c.PROJECT and w['publication']['documentID'] == expected['documentID']
         and w['publication']['activeVersionID'] == 'ccb17349-52dd-41a1-ab0b-a87e673b80c4'
         and w['parameters'] == expected['parameters'] and w['writePaths'] == expected['writePaths'],
         'Unchanged workflow publication, six parameters or writes differ')
    c.need(context['id'] == ctx['id'] != c.HISTORICAL_CONTEXT and ctx['sessionID'] == c.SID and ctx['projectID'] == c.PROJECT
         and ctx['planRevisionID'] == plan['id'] and ctx['planRevisionHash'] == p['revisionHash']
         and ctx['status'] == 'CURRENT' and ctx['mode'] == 'GROUNDED' and ctx['headSHA'] == c.HEAD and ctx['directory'] == c.CASE
         and re.fullmatch('evt_maestro_context_[a-f0-9]{64}', ctx['id']) and c.digest(ctx['contextHash']),
         'Fresh actual CURRENT grounding differs')
    catalog = c.one([e for e in events if e['type'] == 'session.next.tool.called.1' and
                   e['data'].get('tool') == 'maestro_workflows'], 'One fresh real catalog call required')
    c.need(catalog['data']['input'] == {'workflow': expected['documentID']}, 'Exact catalog input differs')
    success = c.one([e for e in events if e['data'].get('callID') == catalog['data']['callID'] and
                   e['type'] in ('session.next.tool.success.1', 'session.next.tool.failed.1', 'session.next.tool.failure.1')],
                  'Unique actual catalog outcome required')
    c.need(success['type'] == 'session.next.tool.success.1'
         and c.BASELINE < catalog['seq'] < success['seq'] < call['seq'] < plan['seq'] < context['seq'],
         'Fresh catalog, plan and CURRENT ordering differs')
    c.need(not any(e['type'].startswith(('maestro.validation.', 'maestro.review.')) for e in events),
         'Planning turn advanced beyond CURRENT')
    c.need(plan['id'] == PLAN_ID and context['id'] == CONTEXT_ID
           and plan['seq'] == 7620 and context['seq'] == 7633 and observed['parentHead'] == 7642,
           'Only the acquired exact plan/context/terminal boundary can be reconciled')
    host = prepared['executionHost']
    return {'sessionID': c.SID, 'projectID': c.PROJECT, 'runtimeRevision': c.RUNTIME,
            'hostRun': host['runID'], 'hostJob': host['jobID'], 'hostAttempt': host['attempt'],
            'planRevisionID': plan['id'], 'revisionHash': p['revisionHash'], 'contextRecordID': context['id'],
            'contextHash': ctx['contextHash'], 'catalogAfterSeq': c.BASELINE, 'catalogCallEventID': catalog['id'],
            'catalogSuccessEventID': success['id'], 'nativePlanSequence': plan['seq'], 'nativeContextSequence': context['seq'],
            'observedPlanTurnHead': observed['parentHead'],
            'reviewerReadableOutputDirectory': c.ROOT + '/data/orchestra/tool-output'}

def qualification(bundle, qualifier, manifest_raw):
    c.need(set(bundle) == {'jobID', 'evidence'} and type(bundle['jobID']) is int,
           'Actual original R4 qualification required')
    evidence = {key: c.unpack(value) for key, value in bundle['evidence'].items()}
    c.need(set(evidence) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'},
           'Complete original R4 qualification evidence roster required')
    evidence['manifest'] = manifest_raw
    c.need(c.sha(manifest_raw) == PLAN_SOURCE_MANIFEST, 'Original R4 manifest changed')
    manifest = json.loads(manifest_raw)
    c.need(manifest['schema'] == 'sol-native-c2-round-source-r14' and manifest['testCount'] == 75,
           'Original R4 source identity differs')
    class V:
        InvalidReturn = ValueError
        need = staticmethod(c.need)
        digest = staticmethod(c.digest)
        oid = staticmethod(lambda v: isinstance(v, str) and re.fullmatch('[a-f0-9]{40}', v) is not None)
        @staticmethod
        def relative_path(value):
            p = PurePosixPath(value)
            c.need(not p.is_absolute() and '..' not in p.parts and str(p) == value, 'Unsafe qualified source path')
    class E:
        raw = evidence
        def require(self, ref):
            c.need(ref in evidence, 'Missing original qualification evidence')
            return ref
        def hash(self, ref):
            return c.sha(evidence[self.require(ref)])
        def json(self, ref):
            return json.loads(evidence[self.require(ref)])
    refs = {key: key for key in evidence}; refs['jobID'] = bundle['jobID']
    policy = {'manifest': PLAN_SOURCE_MANIFEST, 'tests': 75, 'format': 'r13-handoff-results',
        'rosterSchema': 'sol-r13-source-roster', 'workflow': '.github/workflows/sol-native-c2-round-r14-r4.yml',
        'modules': {'native_c2_round_r14.py': 'dc1aeba0a9066559197e57dc0de3216fd41981a1dbb335c67506d4ed73e091b7'}}
    return qualifier.check(V, refs, E(), policy, 'originalR4Admission')

def validate_bundle(bundle, modules, qualifier, prepare, original_manifest_raw):
    c.need(set(bundle) == {'schema', 'preparation', 'observation', 'attempt', 'expectedInput',
                          'actualInput', 'failedObserver', 'qualification'}
           and bundle['schema'] == 'sol-native-plan-reconciliation-bundle-r14',
           'Explicit complete reconciliation bundle required')
    raw = {key: c.unpack(bundle[key]) for key in ('preparation', 'observation', 'attempt', 'expectedInput', 'actualInput')}
    pins = {'preparation': PLAN_PREPARATION_SHA256, 'observation': PLAN_OBSERVATION_SHA256,
            'attempt': PLAN_MARKER_SHA256, 'expectedInput': EXPECTED_INPUT_SHA256, 'actualInput': ACTUAL_INPUT_SHA256}
    for key, expected in pins.items():
        c.need(c.sha(raw[key]) == expected, 'Original reconciliation raw pin differs: ' + key)
        c.need(raw[key] == c.encoded(json.loads(raw[key])), 'Canonical exact original raw JSON required: ' + key)
    prepared, observed, marker = (json.loads(raw[key]) for key in ('preparation', 'observation', 'attempt'))
    prepare.validate_preparation(prepared, PLAN_SOURCE_MANIFEST, modules, qualifier)
    bindings = bind_plan(prepared, observed)
    actual = c.one([e for e in observed['events'] if e['type'] == 'session.next.tool.called.1'
                    and e['data'].get('tool') == c.TOOLS['plan']], 'Unique actual plan call required')['data']['input']
    c.need(json.loads(raw['expectedInput']) == prepared['input'] and json.loads(raw['actualInput']) == actual,
           'Retained expected/actual raw inputs differ from preparation and actual native call')
    pair = validate_pair(prepared['input'], actual)
    c.need(marker.get('schema') == 'sol-native-c2-round-attempt-r14' and marker.get('phase') == 'plan'
           and marker.get('state') == 'attempted' and marker.get('sourceManifestSHA256') == PLAN_SOURCE_MANIFEST
           and marker.get('executionHost') == prepared['executionHost']
           and marker.get('preparationSHA256') == PLAN_PREPARATION_SHA256
           and marker.get('requestSHA256') == PLAN_REQUEST_SHA256
           and marker.get('inputSHA256') == EXPECTED_INPUT_SHA256
           and marker.get('beforeSequence') == c.BASELINE and marker.get('automaticRetryAllowed') is False
           and marker.get('baselinePrefix') == observed['guard']['baselinePrefix'],
           'Original one-shot plan admission provenance differs')
    failed_raw = c.unpack(bundle['failedObserver'])
    c.need(c.sha(failed_raw) == FAILED_OBSERVER_SHA256
           and b'Complete native plan input differs' in failed_raw,
           'Actual original observer refusal must remain distinct raw evidence')
    qualified = qualification(bundle['qualification'], qualifier, original_manifest_raw)
    return {'schema': 'sol-native-plan-reconciliation-evidence-r14',
            'originalPlanSourceManifestSHA256': PLAN_SOURCE_MANIFEST,
            'originalPlanQualification': qualified, 'originalPlanPreparationSHA256': PLAN_PREPARATION_SHA256,
            'actualUnboundObservationSHA256': PLAN_OBSERVATION_SHA256,
            'failedObserverSHA256': FAILED_OBSERVER_SHA256,
            'originalPlanAttemptSHA256': PLAN_MARKER_SHA256, 'originalPlanRequestSHA256': PLAN_REQUEST_SHA256,
            'bundleSHA256': c.sha(c.encoded(bundle)), 'bindings': bindings, 'pair': pair,
            'originalR4ObserverOutcome': 'refused-complete-native-plan-input-differs',
            'reconciliationIsSeparateQualifiedOperation': True, 'originalPlanResubmitted': False}

def environment(raw, execution_host):
    c.need(c.sha(raw) == ENVIRONMENT_SHA256, 'Exact retained public C6 environment proof required')
    value = json.loads(raw)
    c.need(value.get('schema') == 'sol-c6-launch-environment-r14' and value.get('executionHost') == execution_host,
           'C6 environment proof host differs')
    return value
