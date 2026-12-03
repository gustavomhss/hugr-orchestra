"""Fresh R15 plan/C6/VALID/review; prior R14 authority remains immutable history."""
import copy
import json
import re
from pathlib import PurePosixPath

import bridge_archived_plan_r15 as archived
import bridge_common_r15 as b

def native_qualification(value, env):
    b.need(isinstance(value, dict) and set(value) == {'jobID', 'evidence'}
           and value['jobID'] == b.NATIVE_QUALIFICATION['jobID'], 'Actual qualified R6 job required')
    raws = {key: b.unpack(item) for key, item in value['evidence'].items()}
    b.need(set(raws) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'},
           'Complete qualified R6 evidence required')
    raws['manifest'] = env['nativeManifestRaw']
    b.need(b.sha(raws['manifest']) == b.NATIVE_MANIFEST, 'Frozen R6 manifest differs')
    class V:
        InvalidReturn = ValueError
        need = staticmethod(b.need)
        digest = staticmethod(b.digest)
        oid = staticmethod(lambda value: isinstance(value, str) and re.fullmatch('[a-f0-9]{40}', value) is not None)
        @staticmethod
        def relative_path(value):
            p = PurePosixPath(value)
            b.need(not p.is_absolute() and '..' not in p.parts and str(p) == value, 'Unsafe source path')
    class E:
        raw = raws
        def require(self, ref):
            b.need(ref in raws, 'Missing original qualification evidence')
            return ref
        def hash(self, ref):
            return b.sha(raws[self.require(ref)])
        def json(self, ref):
            return json.loads(raws[self.require(ref)])
    refs = {key: key for key in raws}; refs['jobID'] = value['jobID']
    policy = {'manifest': b.NATIVE_MANIFEST, 'tests': 26, 'format': 'r13-handoff-results',
              'rosterSchema': 'sol-r13-source-roster',
              'workflow': '.github/workflows/sol-native-c2-round-r14-r6.yml',
              'modules': {'native_c2_round_r14.py':
                          'abf83ffdc8da3d7b3417f22c9355bb19a0fbf0dd44376391ab35173a4d21c6dc'}}
    result = env['qualifier'].check(V, refs, E(), policy, 'historicalR6ValidationVerifier')
    b.need(result['sourceManifestSHA256'] == b.NATIVE_MANIFEST
           and all(result[key] == expected for key, expected in b.NATIVE_QUALIFICATION.items()),
           'Original real R6 qualification identity differs')
    return result

def historical(bundle, env):
    b.need(isinstance(bundle, dict) and set(bundle) ==
           {'schema', 'validationPreparation', 'validationEnvelope', 'nativeQualification'}
           and bundle['schema'] == 'sol-native-review-bridge-history-r15',
           'Exact retained native-history bundle required')
    validation_raw = b.unpack(bundle['validationPreparation'])
    b.need(b.sha(validation_raw) == b.VALIDATION_PREPARATION_SHA256,
           'Original admitted validation preparation changed')
    validation = b.parsed(validation_raw)
    envelope_raw = b.unpack(bundle['validationEnvelope'])
    envelope = b.parsed(envelope_raw)
    qualified = native_qualification(bundle['nativeQualification'], env)
    p, c, ve, modules = (env[key] for key in ('historicalPrepare', 'historicalContract', 'validationEnvelope', 'nativeModules'))
    proof = ve.validate_bundle(envelope, modules, env['qualifier'], p,
                               modules['r14ValidationManifest'], prepared=validation)
    observed_raw = b.unpack(envelope['observation'])
    observed = b.parsed(observed_raw)
    bound = c.bind_validation(validation, observed, modules['generate_native_finish_v11'].CHECKS)
    plan = p.plan_of(validation)
    c6_raw = b.unpack(validation['sources']['c6']); c6 = b.parsed(c6_raw)
    state = validation['state']
    b.need(validation['executionHost'] == plan['executionHost'] == c6['executionHost'] == b.HISTORICAL_VALIDATION_HOST
           and validation['sourceManifestSHA256'] == state['r14SourceManifestSHA256'] == b.VALIDATION_MANIFEST
           and plan['sourceManifestSHA256'] == b.PLAN_MANIFEST,
           'Native source/proof hosts or original operation generations changed')
    b.need(bound['record']['id'] == b.VALIDATION_RECORD_ID
           and bound['record']['seq'] == b.VALIDATION_SEQUENCE
           and observed['parentHead'] == b.TERMINAL_SEQUENCE
           and state['workCardHash'] == b.WORK_CARD_SHA256
           and b.sha(bound['record']['data']['workCard'].encode()) == b.WORK_CARD_SHA256,
           'Exact current native VALID/card/terminal boundary required')
    b.need((state['hostRun'], state['hostJob'], state['hostAttempt']) ==
           tuple(b.HISTORICAL_VALIDATION_HOST[key] for key in ('runID', 'jobID', 'attempt')),
           'Historical state was relabeled as the new execution host')
    value = {'validationRecordID': bound['record']['id'],
             'workCard': bound['record']['data']['workCard'],
             'reviewMethodVersion': 'review-v1', 'stage': 'plan', 'profile': 'plan', 'tier': 'standard'}
    return {'validation': validation, 'validationRaw': validation_raw, 'envelope': envelope,
            'envelopeRaw': envelope_raw, 'observation': observed, 'validationBound': bound,
            'plan': plan, 'c6': c6, 'c6Raw': c6_raw, 'state': state,
            'input': value, 'requestRaw': c.request('review', value),
            'proof': {'schema': 'sol-native-review-bridge-history-proof-r15',
                      'nativeVerifierSourceManifestSHA256': b.NATIVE_MANIFEST,
                      'nativeVerifierQualification': qualified,
                      'originalPlanSourceManifestSHA256': b.PLAN_MANIFEST,
                      'c6SourceManifestSHA256': b.VALIDATION_MANIFEST,
                      'validationAdmissionSourceManifestSHA256': b.VALIDATION_MANIFEST,
                      'validationEnvelope': proof, 'validationPreparationSHA256': b.sha(validation_raw),
                      'validationObservationSHA256': b.sha(observed_raw),
                      'c6ResponseSHA256': b.sha(c6_raw), 'historicalStateSHA256': b.sha(b.encoded(state)),
                      'workCardSHA256': b.WORK_CARD_SHA256, 'nativeProofHost': dict(b.HISTORICAL_VALIDATION_HOST),
                      'historicalFixFirstSHA256': b.FIX_FIRST_SHA256,
                      'historicalEvidenceRelabeled': False, 'planResubmitted': False,
                      'validationResubmitted': False, 'c6Reexecuted': False}}

def restoration(bundle, env):
    proof = env['restore'].validate_bundle(bundle)
    b.need(proof.get('schema') == 'sol-transport-restoration-proof-r15',
           'Qualified R15 restoration proof required')
    b.exact_hosts(proof)
    b.need(proof['checkpoint']['checkpointID'] == b.CHECKPOINT_ID,
           'Exact final source checkpoint required')
    pins = proof.get('transportPins')
    b.need(isinstance(pins, dict) and set(pins) ==
           {'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256',
            'sourceDatabaseInventorySHA256', 'nativeBoundaryFactsSHA256'}
           and all(b.digest(value) for value in pins.values()), 'Full current restoration pins required')
    return proof


def campaign(campaign_raw, env):
    value = b.parsed(campaign_raw)
    b.need(isinstance(value, dict) and set(value) ==
           {'schema', 'history', 'archivedPlan', 'restoration', 'cold'}
           and value['schema'] == 'sol-native-recovery-campaign-r15', 'Complete successor campaign bundle required')
    history = historical(b.parsed(b.unpack(value['history'])), env)
    restored = restoration(b.parsed(b.unpack(value['restoration'])), env)
    pins = restored['transportPins']
    b.need(pins['sourceDatabaseInventorySHA256'] == b.SOURCE_INVENTORY_SHA256
           and pins['nativeBoundaryFactsSHA256'] == b.SOURCE_FACTS_SHA256,
           'Exact 7756 source inventory and native boundary facts required')
    archived_plan = archived.bind_assets(b.parsed(b.unpack(value['archivedPlan'])),
        restored, env['contract'].no_execution)
    cold = env['credentials'].validate_bundle(b.parsed(b.unpack(value['cold'])), restored,
        source_manifest_sha=env['dependencyPins']['credentials'], qualifier=env['qualifier'])
    b.need(cold['executionHost'] == restored['executionHost'] and b.digest(cold['gateSHA256']),
           'Successor executor requires fresh COLD evidence')
    return {'raw': campaign_raw, 'bundle': value, 'history': history, 'archivedPlan': archived_plan,
            'restoration': restored, 'cold': cold,
            'descriptor': {'bytes': len(campaign_raw), 'sha256': b.sha(campaign_raw)}}


def base_preparation(phase, native_input, bound, manifest, expected, sources, env):
    b.need(phase in b.PHASES and b.digest(manifest) and type(expected) is int and expected >= b.BASELINE,
           'Explicit current source, phase and real native boundary required')
    return {'schema': b.PREPARATION_SCHEMA, 'phase': phase,
            'executionHost': copy.deepcopy(bound['restoration']['executionHost']),
            'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
            'sourceManifestSHA256': manifest, 'qualifiedDependencies': dict(env['dependencyPins']),
            'campaign': bound['descriptor'],
            'transportPins': dict(bound['restoration']['transportPins'], coldGateSHA256=bound['cold']['gateSHA256']),
            'expectedSequence': expected, 'input': native_input,
            **({'request': b.asset(env['contract'].request(phase, native_input))} if phase != 'plan' else {}),
            'sources': sources,
            'nativeInputSubmitted': False, 'ownerConsentCreated': False,
            'executionAuthorityCreated': False, 'taskCreated': False}

def prepare_plan(campaign_raw, manifest, env):
    bound = campaign(campaign_raw, env)
    env['campaign'] = bound
    result = base_preparation('plan', bound['archivedPlan']['actualInput'], bound, manifest, b.BASELINE, {}, env)
    result['planCurrentOrigin'] = dict(b.SOURCE_HOST)
    result['c2Qualification'] = copy.deepcopy(bound['history']['plan']['c2Qualification'])
    return result


def documentary_plan(plan, env):
    bound = env['campaign']
    history = bound['history']['plan']
    return {'input': plan['input'], 'sources': history['sources'],
            'c2Qualification': history['c2Qualification']}

def plan_of(prepared):
    if prepared['phase'] == 'plan':
        return prepared
    if prepared['phase'] == 'validation':
        return b.parsed(b.unpack(prepared['sources']['planPreparation']))
    validation = b.parsed(b.unpack(prepared['sources']['validationPreparation']))
    return b.parsed(b.unpack(validation['sources']['planPreparation']))

def check_launch(report, plan, env):
    raw = b.unpack(report['launchEnvironment'])
    launch = b.parsed(raw)
    attempt = b.parsed(b.unpack(report['attempt']))
    b.need(report['launchEnvironmentHelperSHA256'] == b.C6_ENVIRONMENT_HELPER_SHA256
           and attempt['launchEnvironmentSHA256'] == b.sha(raw)
           and launch['schema'] == 'sol-c6-launch-environment-r14'
           and launch['derivedFromQualifiedHelperSHA256'] ==
               '89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55'
           and launch['executionHost'] == plan['executionHost']
           and launch['processBefore'] == launch['processAfter']
           and launch['environment']['GITHUB_RUN_ID'] == str(plan['executionHost']['runID'])
           and launch['environment']['GITHUB_RUN_ATTEMPT'] == str(plan['executionHost']['attempt'])
           and launch['environment']['GITHUB_ACTIONS'] == 'true' and launch['environment']['RUNNER_OS'] == 'Linux'
           and launch['keyFileRead'] is False and launch['nativeInputSubmitted'] is False,
           'Fresh C6 must retain the actual new-host launch evidence')
    canonical = env['launch'].canonical(launch['environment'])
    b.need(launch['environmentSHA256'] == b.sha(canonical), 'Current C6 environment digest differs')
    for guard in (report['before'], report['after']):
        process = guard['credentialCurrent']['process']
        expected = {key: process[key] for key in env['launch'].IDENTITY}
        b.need(type(expected['startTimeTicks']) is int and expected['startTimeTicks'] > 0,
               'Current process stat field must be a positive integer')
        expected['startTimeTicks'] = str(expected['startTimeTicks'])
        b.need(expected == launch['processBefore'] and guard['executionHost'] == plan['executionHost'],
               'Actual C6 process does not match both current guard observations')
    return launch

def check_c6(report, plan, observed, modules, env):
    result = env['documents'].check_c6(report, plan, observed, modules)
    check_launch(report, plan, env)
    b.need(report['campaign'] == plan['campaign'] and report['planCurrentOrigin'] == b.SOURCE_HOST
           and report['checkpointSourceHost'] == report['historicalNativeProofHost'] == b.SOURCE_HOST,
           'Fresh C6 source and historical evidence origins differ')
    return result

def prepare_validation(campaign_raw, plan_raw, observed_raw, c6_raw, manifest, env):
    bound = campaign(campaign_raw, env)
    env['campaign'] = bound
    plan = validate_preparation(campaign_raw, b.parsed(plan_raw), manifest, env)
    b.need(plan['phase'] == 'plan', 'Current R15 plan preparation required')
    observed = b.parsed(observed_raw); report = b.parsed(c6_raw)
    checked_observation(plan, observed, env)
    bindings, delivery, readable, c6_text = check_c6(report, plan, observed, env['nativeModules'], env)
    env['campaign'] = bound
    card = env['documents'].card_text(documentary_plan(plan, env), bindings, c6_text, report['c2Delivery'])
    card += ('\n\n## Checkpoint 7756 and successor execution\n\n'
             'The original plan and grounded CURRENT were recorded on Actions '
             + '/'.join(str(b.SOURCE_HOST[key]) for key in ('runID', 'jobID', 'attempt')) +
             ' before checkpoint ' + b.CHECKPOINT_ID + '. Their exact native records and catalog are preserved. '
             'The original complete-input observer refusal remains recorded with its exact six-byte reconciliation '
             + archived.PINS['receipt'] + '. The current host above produced fresh C6. '
             'The live COLD gate ' + bound['cold']['gateSHA256'] +
             ' and the exact successor restoration establish its execution identity. '
             'VALID and independent Standard review must be produced on this executor. '
             'The earlier R14 card ' + b.WORK_CARD_SHA256 + ' and VALID ' + b.VALIDATION_RECORD_ID +
             ' are archival evidence. Product scope and native permission rules carry forward.\n')
    old = b.parsed(b.unpack(bound['history']['plan']['sources']['originalState']))
    state = copy.deepcopy(old)
    state.update(bindings)
    state.update(workCardID=b.CARD, workCardHash=b.sha(card.encode()), methodVersion=b.METHOD,
        nativeArtifactDirectory=b.NAMESPACE + '/validation', c6EvidenceDelivery=delivery,
        c6ReadableEvidence=readable,
        historicalV11StateSHA256=env['contract'].FIXED_ASSETS['originalState'],
        historicalV11WorkCardSHA256=env['contract'].FIXED_ASSETS['originalCard'],
        historicalV11C6ReadbackSHA256=old['c6ReadbackSHA256'],
        historicalFixFirstSHA256=b.FIX_FIRST_SHA256,
        historicalR14StateSHA256=b.sha(b.encoded(bound['history']['state'])),
        historicalR14WorkCardSHA256=b.WORK_CARD_SHA256,
        historicalR14ValidationRecordID=b.VALIDATION_RECORD_ID,
        planCurrentOrigin=dict(b.SOURCE_HOST),
        archivedPlanReceiptSHA256=archived.PINS['receipt'],
        archivedObserverStderrSHA256=archived.PINS['observerStderr'],
        checkpointSourceHost=dict(b.SOURCE_HOST), historicalNativeProofHost=dict(b.SOURCE_HOST),
        r15SourceManifestSHA256=manifest, campaignSHA256=bound['descriptor']['sha256'],
        c2SupplementQualification=plan['c2Qualification'], c2ReviewerDelivery=report['c2Delivery'])
    value = {'planRevisionID': bindings['planRevisionID'], 'contextRecordID': bindings['contextRecordID'],
             'contextHash': bindings['contextHash'], 'projectID': b.PROJECT, 'workCardID': b.CARD,
             'workCard': card, 'routedMemberID': 'backend', 'validatorVersion': b.METHOD,
             'checks': copy.deepcopy(env['nativeModules']['generate_native_finish_v11'].CHECKS)}
    sources = {'planPreparation': b.asset(plan_raw), 'planObservation': b.asset(observed_raw), 'c6': b.asset(c6_raw)}
    result = base_preparation('validation', value, bound, manifest, observed['parentHead'], sources, env)
    result.update(state=state, c2Qualification=plan['c2Qualification'])
    return result

def prepare_review(campaign_raw, validation_raw, observed_raw, manifest, env):
    bound = campaign(campaign_raw, env)
    validation = validate_preparation(campaign_raw, b.parsed(validation_raw), manifest, env)
    b.need(validation['phase'] == 'validation', 'Actual new-host R15 validation preparation required')
    observed = b.parsed(observed_raw)
    checked_observation(validation, observed, env)
    valid = env['contract'].bind_validation(validation, observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
    value = {'validationRecordID': valid['record']['id'], 'workCard': valid['record']['data']['workCard'],
             'reviewMethodVersion': 'review-v1', 'stage': 'plan', 'profile': 'plan', 'tier': 'standard'}
    result = base_preparation('review', value, bound, manifest, observed['parentHead'],
        {'validationPreparation': b.asset(validation_raw), 'validationObservation': b.asset(observed_raw)}, env)
    result.update(state=copy.deepcopy(validation['state']), c2Qualification=validation['c2Qualification'],
                  validationBindings=valid['bindings'],
                  activeReview={'schema': 'sol-native-c2-round-active-review-r15',
                    'validationRecordID': valid['record']['id'], 'workCardID': b.CARD,
                    'workCardHash': validation['state']['workCardHash'], 'runtimeRevision': b.RUNTIME,
                    'historicalCardSHA256': b.WORK_CARD_SHA256, 'sourceManifestSHA256': manifest})
    return result

def validate_preparation(campaign_raw, value, manifest, env):
    b.need(isinstance(value, dict) and value.get('schema') == b.PREPARATION_SCHEMA
           and value.get('phase') in b.PHASES and value.get('sourceManifestSHA256') == manifest,
           'Exact current R15 prepared phase required')
    sources = value.get('sources')
    b.need(isinstance(sources, dict), 'Explicit phase source roster required')
    if value['phase'] == 'plan':
        b.need(not sources, 'Plan cannot contain fabricated prior R15 phases')
        rebuilt = prepare_plan(campaign_raw, manifest, env)
    elif value['phase'] == 'validation':
        b.need(set(sources) == {'planPreparation', 'planObservation', 'c6'}, 'Validation source roster differs')
        rebuilt = prepare_validation(campaign_raw, *(b.unpack(sources[key]) for key in
            ('planPreparation', 'planObservation', 'c6')), manifest, env)
    else:
        b.need(set(sources) == {'validationPreparation', 'validationObservation'}, 'Review source roster differs')
        rebuilt = prepare_review(campaign_raw, b.unpack(sources['validationPreparation']),
                                 b.unpack(sources['validationObservation']), manifest, env)
    b.need(rebuilt == value, 'Prepared phase differs from exact native evidence and current host bindings')
    b.no_authority_flags(value)
    return value

def checked_observation(prepared, observed, env, *, terminal=True):
    if prepared['phase'] == 'plan':
        archived.c6_bindings(prepared, observed, env['campaign'])
        return observed
    env['contract'].observation_events(prepared, observed, terminal=terminal)
    expected = {'schema': 'sol-native-recovery-observation-provenance-r15',
                'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
                'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
                'campaign': prepared['campaign'], 'oldPlanC6ValidationRelabeled': False,
                'nativeInputSubmittedByObserver': False}
    b.need(observed.get('r15Provenance') == expected
           and observed['nativeInputSubmitted'] is False
           and observed['executionAuthorityCreated'] is False
           and observed['requestSHA256'] == prepared['request']['sha256']
           and b.digest(observed['attemptSHA256']), 'Actual R15 observer provenance differs')
    guard = observed['guard']
    b.need(guard['schema'] == 'sol-native-recovery-guard-r15'
           and guard['executionHost'] == prepared['executionHost']
           and guard['sourceManifestSHA256'] == prepared['sourceManifestSHA256']
           and guard['baselinePrefix']['throughSequence'] == b.BASELINE
           and guard['credentialCurrent']['gateSHA256'] == prepared['transportPins']['coldGateSHA256'],
           'Current observer guard differs')
    prefix = observed['eventPrefix']
    b.need(type(prefix['throughSequence']) is int and prefix['throughSequence'] == observed['parentHead']
           and type(prefix['eventCount']) is int and prefix['eventCount'] == observed['parentHead'] + 1
           and b.digest(prefix['rawEventsSHA256']) and b.digest(prefix['lastSealHash']),
           'Current complete native event/seal prefix required')
    if observed['events']:
        b.need(prefix['lastEventID'] == observed['events'][-1]['id'], 'Observed terminal event and prefix differ')
    return observed


def authority(campaign_raw, prepared_raw, observed_raw, manifest, env):
    prepared = validate_preparation(campaign_raw, b.parsed(prepared_raw), manifest, env)
    b.need(prepared['phase'] == 'review', 'Only an actual R15 review can be exported')
    observed = b.parsed(observed_raw)
    checked_observation(prepared, observed, env)
    result = env['contract'].bind_review(prepared, observed)
    bound = campaign(campaign_raw, env)
    validation_raw = b.unpack(prepared['sources']['validationPreparation'])
    validation = b.parsed(validation_raw)
    plan_raw = b.unpack(validation['sources']['planPreparation'])
    plan_observed_raw = b.unpack(validation['sources']['planObservation'])
    plan = b.parsed(plan_raw); plan_observed = b.parsed(plan_observed_raw)
    bindings = env['contract'].bind_plan(plan, plan_observed)
    valid = env['contract'].bind_validation(validation,
        b.parsed(b.unpack(prepared['sources']['validationObservation'])),
        env['nativeModules']['generate_native_finish_v11'].CHECKS)
    return {'schema': b.AUTHORITY_SCHEMA, 'sourceManifestSHA256': manifest,
        'qualifiedDependencies': dict(env['dependencyPins']),
        'executionHost': prepared['executionHost'], 'checkpointSourceHost': dict(b.SOURCE_HOST),
        'historicalNativeProofHost': dict(b.SOURCE_HOST), 'transportPins': prepared['transportPins'],
        'campaign': bound['descriptor'], 'historyProof': bound['history']['proof'],
        'restorationProof': bound['restoration'], 'coldProof': bound['cold'],
        'state': prepared['state'], 'stateSHA256': b.sha(b.encoded(prepared['state'])),
        'bindings': dict(bindings, **valid['bindings']), 'activeReview': prepared['activeReview'],
        'c2Qualification': prepared['c2Qualification'], 'result': result,
        'readyForPresentation': result['state'] == 'actual-approve',
        'parentTerminalSequence': observed['parentHead'],
        'sources': {'campaign': b.asset(campaign_raw), 'reviewPreparation': b.asset(prepared_raw),
                    'reviewObservation': b.asset(observed_raw)},
        'rawInputSHA256': {'plan': b.sha(b.encoded(plan['input'])),
            'validation': b.sha(b.encoded(validation['input'])), 'review': b.sha(b.encoded(prepared['input'])),
            'workerIntent': env['contract'].INTENT_SHA, 'taskIntent': env['contract'].TASK_INTENT,
            'frozenN': env['contract'].FIXED_ASSETS['frozenN']},
        'historicalFixFirstSHA256': b.FIX_FIRST_SHA256,
        'planCurrentOrigin': dict(b.SOURCE_HOST),
        'c6ValidationReviewHost': prepared['executionHost'],
        'archivedPlanReceiptSHA256': archived.PINS['receipt'],
        'archivedObserverStderrSHA256': archived.PINS['observerStderr'],
        'historicalR14PlanC6ValidationReusedAsCurrent': False,
        'ownerConsentCreated': False, 'executionAuthorityCreated': False, 'taskCreated': False}

def check_authority(value, manifest, env):
    b.need(value.get('schema') == b.AUTHORITY_SCHEMA
           and set(value.get('sources', {})) == {'campaign', 'reviewPreparation', 'reviewObservation'},
           'Complete actual R15 authority export required')
    raw = {key: b.unpack(asset) for key, asset in value['sources'].items()}
    b.need(value == authority(raw['campaign'], raw['reviewPreparation'], raw['reviewObservation'], manifest, env),
           'Authority differs from actual current native records and preserved history')
    return value
