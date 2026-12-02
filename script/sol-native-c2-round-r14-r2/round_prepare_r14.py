"""Pure deterministic R14 card/phase generation from actual preserved native evidence."""
import copy
import json
import round_contract_r14 as c

def plan_of(prepared):
    if prepared['phase'] == 'plan':
        return prepared
    return json.loads(c.unpack(prepared['sources']['planPreparation']))

def check_c6(report, plan, observed, modules):
    bindings = c.bind_plan(plan, observed)
    c.need(report.get('schema') == 'sol-native-c2-round-c6-r14'
           and report.get('executionHost') == plan['executionHost']
           and report.get('sourceManifestSHA256') == plan['sourceManifestSHA256']
           and report.get('planPreparationSHA256') == c.sha(c.encoded(plan))
           and report.get('planObservationSHA256') == c.sha(c.encoded(observed))
           and report.get('parentHead') == observed['parentHead']
           and report.get('nativeInputSubmitted') is False,
           'Actual new bound C6 result required')
    raw = c.unpack(report['readback'])
    stage_raw = c.unpack(report['stage'])
    readable_raw = c.unpack(report['readable'])
    attempt_raw = c.unpack(report['attempt'])
    attempt = json.loads(attempt_raw)
    c.need(attempt['schema'] == 'sol-native-c2-round-c6-attempt-r14'
           and attempt['state'] == 'passed' and attempt['returnCode'] == 0
           and attempt['sourceManifestSHA256'] == plan['sourceManifestSHA256']
           and attempt['wrapperSHA256'] == c.C6_WRAPPER_SHA256
           and attempt['planRevisionID'] == bindings['planRevisionID']
           and attempt['catalogAfterSeq'] == c.BASELINE
           and attempt['catalogCallEventID'] == bindings['catalogCallEventID']
           and tuple(attempt[k] for k in ('runID', 'jobID', 'attempt')) ==
               tuple(plan['executionHost'][k] for k in ('runID', 'jobID', 'attempt')),
           'New actual C6 execution metadata differs')
    stage = json.loads(stage_raw); readable = json.loads(readable_raw)
    bindings.update(c6ReadbackSHA256=c.sha(raw),
                    c6ReviewerReadbackPath=stage['manifest']['readbackPath'],
                    c6StageManifestPath=stage['manifestFile']['path'],
                    c6StageManifestSHA256=stage['manifestFile']['sha256'],
                    c6ReadableStageReadbackSHA256=c.sha(readable_raw),
                    c6ReadableJSONPath=readable['files'][0]['path'],
                    c6ReadableFieldsPath=readable['files'][1]['path'])
    c.need(report['bindings'] == bindings, 'C6 bindings differ from actual catalog/plan/CURRENT')
    delivery, stage_text = modules['c6_evidence_v5'].checked_stage(stage, raw, bindings, c.HEAD, c.TREE)
    actual_attempt = [row for row in stage['manifest']['files'] if row['file'].endswith('.attempt.json')]
    c.need(len(actual_attempt) == 1 and actual_attempt[0]['sha256'] == c.sha(attempt_raw)
           and actual_attempt[0]['bytes'] == len(attempt_raw), 'C6 staged attempt differs')
    readable_evidence, readable_text = modules['c6_readable_v11'].checked_c6_readable(readable_raw, bindings, raw)
    return bindings, delivery, readable_evidence, stage_text + '\n\n' + readable_text

def card_text(plan, bindings, c6_text, c2_delivery):
    c2 = plan['c2Qualification']
    c.check_c2_delivery(c2_delivery, plan)
    c.need(c2_delivery.get('schema') == 'sol-c2-reviewer-delivery-r14'
           and c2_delivery.get('sourceManifestSHA256') == c2['sourceManifestSHA256']
           and c2_delivery.get('qualification') == c2
           and c2_delivery.get('originalFixFirstSHA256') == c.FIXED_ASSETS['fixFirst']
           and c2_delivery.get('permissionChanges') is False
           and c2_delivery.get('nativeEventsCreated') is False, 'Actual separate C2 reviewer delivery required')
    old = c.unpack(plan['sources']['originalCard']).decode()
    fixed = c.unpack(plan['sources']['fixFirst']).decode()
    text = (
        '## Current R14 authority and C2 control\n\n'
        'This separately identified work card adopts the exact same product intent and historical case evidence. '
        'The following current bindings govern this new independent planning review; the complete V11 card at '
        'the end is retained verbatim as history. No previous VALID, APPROVE, owner reply or grant authorizes '
        'this round. No future worker, candidate, C, code verdict, landing or Atlas result is claimed.\n\n'
        'Work card: ' + c.CARD + '. Method: ' + c.METHOD + '.\n'
        'Actual plan: ' + bindings['planRevisionID'] + '; revisionHash ' + bindings['revisionHash'] + '.\n'
        'Actual grounded CURRENT context: ' + bindings['contextRecordID'] + '; contextHash ' + bindings['contextHash'] + '.\n'
        'Actual catalog call: ' + bindings['catalogCallEventID'] + '; successful result ' +
        bindings['catalogSuccessEventID'] + '; exact afterSequence ' + str(c.BASELINE) + '.\n'
        'Actual current Actions: ' + str(bindings['hostRun']) + '/' + str(bindings['hostJob']) + '/' +
        str(bindings['hostAttempt']) + '. Runtime ' + c.RUNTIME + '; case ' + c.HEAD + '/' + c.TREE + '.\n'
        'Original admission/Session/project, fourteen Own units, six parameters and two ordered writes remain '
        'unchanged. Complete execution intent SHA256 ' + c.INTENT_SHA + ', taskIntent ' + c.TASK_INTENT +
        ', frozen N SHA256 ' + c.FIXED_ASSETS['frozenN'] + ', original diagnostic SHA256 '
        'e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a remain exact. '
        'The thirteen rules and unused ' + c.TOKEN + ' / label ' + c.LABEL + ' / retryBudget3 remain the same. '
        'The full intent remains verbatim; its embedded V11 proposal names are historical delivery provenance, '
        'not authority for the fresh plan and card above.\n\n'
        '## Mandatory separate C2 candidate evidence\n\n' + plan['input']['constraints'][-1]['value'] + '\n\n'
        'The new C2 oracle tests top-level and nested nonenumerable message getters which throw a unique sentinel. '
        'The same sentinel must escape without any coercion call. A whole-function catch that returns errorFormat '
        'must fail this control. The qualified source control result is operator evidence; it is not a new case '
        'test, replacement frozen N, changed e599 diagnostic, candidate PASS or native verdict.\n\n'
        'After the exact original Task hold, unchanged diagnostic and raw error/record/frozen-N parity, '
        'the operator must execute the qualified readonly C2 candidate probe at that exact held tree. Immediately '
        'before publishing C, require_before_publication must compare the actual receipt with the original and '
        'fresh current H3 plus actual attestation and qualified source pins under current custody. '
        'Absence, mismatch, a swallowed sentinel or any coercion blocks C. Then all existing C/native-code-review/'
        'blocking-judge/settlement/integration/Atlas gates still apply.\n\n'
        'C2 source manifest ' + c2['sourceManifestSHA256'] + '; actual qualification ' +
        str(c2['runID']) + '/' + str(c2['jobID']) + '/' + str(c2['attempt']) +
        ', commit ' + c2['sourceCommit'] + ', ' + str(c2['testsRun']) + ' tests PASS. '
        'These source controls qualify the new oracle only. The independent reviewer must evaluate whether this '
        'mandatory gate resolves C2. C4 remains OPEN/P2: the preexisting invoke defect-to-Held classification '
        'lies outside the authorized two product writes. It is neither corrected nor waived by this work card; '
        'the full previous finding is included below. C22 remains deferred, and C5P2 cleanup remains open.\n\n'
        '## Reviewer-readable C2 source and actual qualification evidence\n\n'
    )
    for item in c2_delivery['files']:
        text += '- ' + item['path'] + ' ; SHA256 ' + item['sha256'] + ' ; ' + str(item['bytes']) + ' bytes.\n'
    fence = chr(96) * 3
    text += ('\nThe original failed review is preserved verbatim below; its findings are not rewritten.\n\n' +
             fence + 'json\n' + fixed + fence + '\n\n' + c6_text +
             '\n\n## Verbatim historical V11 work card\n\n'
             'BEGIN HISTORICAL V11 CARD SHA256 ' + c.FIXED_ASSETS['originalCard'] + '\n\n' + old +
             '\nEND HISTORICAL V11 CARD\n')
    return text

def prepare_validation(plan_raw, observed_raw, c6_raw, manifest, modules, qualifier):
    plan = validate_preparation(json.loads(plan_raw), manifest, modules, qualifier)
    c.need(plan['phase'] == 'plan', 'Fresh plan preparation required')
    observed = json.loads(observed_raw); report = json.loads(c6_raw)
    bindings, delivery, readable, c6_text = check_c6(report, plan, observed, modules)
    card = card_text(plan, bindings, c6_text, report['c2Delivery'])
    old = json.loads(c.unpack(plan['sources']['originalState']))
    state = copy.deepcopy(old)
    state.update(bindings)
    state.update(workCardID=c.CARD, workCardHash=c.sha(card.encode()), methodVersion=c.METHOD,
                 nativeArtifactDirectory=c.NAMESPACE + '/validation',
                 c6EvidenceDelivery=delivery, c6ReadableEvidence=readable,
                 historicalV11StateSHA256=c.FIXED_ASSETS['originalState'],
                 historicalV11WorkCardSHA256=c.FIXED_ASSETS['originalCard'],
                 historicalV11C6ReadbackSHA256=old['c6ReadbackSHA256'],
                 historicalFixFirstSHA256=c.FIXED_ASSETS['fixFirst'],
                 c2SupplementQualification=plan['c2Qualification'],
                 c2ReviewerDelivery=report['c2Delivery'],
                 r14SourceManifestSHA256=manifest)
    if 'credentialRenewalEvidence' in plan:
        state['credentialRenewalEvidence'] = copy.deepcopy(plan['credentialRenewalEvidence'])
    value = {'planRevisionID': bindings['planRevisionID'], 'contextRecordID': bindings['contextRecordID'],
             'contextHash': bindings['contextHash'], 'projectID': c.PROJECT, 'workCardID': c.CARD,
             'workCard': card, 'routedMemberID': 'backend', 'validatorVersion': c.METHOD,
             'checks': copy.deepcopy(modules['generate_native_finish_v11'].CHECKS)}
    sources = {'planPreparation': c.asset(plan_raw), 'planObservation': c.asset(observed_raw), 'c6': c.asset(c6_raw)}
    result = c.base_preparation('validation', value, plan['executionHost'], plan['transportPins'], manifest,
                                observed['parentHead'], sources)
    result.update(state=state, c2Qualification=plan['c2Qualification'])
    return result

def prepare_review(validation_raw, observed_raw, manifest, modules, qualifier):
    validation = validate_preparation(json.loads(validation_raw), manifest, modules, qualifier)
    c.need(validation['phase'] == 'validation', 'Actual new validation preparation required')
    observed = json.loads(observed_raw)
    bound = c.bind_validation(validation, observed, modules['generate_native_finish_v11'].CHECKS)
    record = bound['record']['data']; state = validation['state']
    value = {'validationRecordID': record['id'], 'workCard': record['workCard'],
             'reviewMethodVersion': 'review-v1', 'stage': 'plan', 'profile': 'plan', 'tier': 'standard'}
    plan_raw = c.unpack(validation['sources']['planPreparation'])
    result = c.base_preparation('review', value, validation['executionHost'], validation['transportPins'], manifest,
                                observed['parentHead'], {
                                    'planPreparation': c.asset(plan_raw), 'validationPreparation': c.asset(validation_raw),
                                    'validationObservation': c.asset(observed_raw)})
    result.update(state=state, c2Qualification=validation['c2Qualification'], validationBindings=bound['bindings'],
        activeReview={'schema': 'sol-native-c2-round-active-review-r14',
                      'validationRecordID': record['id'], 'workCardID': state['workCardID'],
                      'workCardHash': state['workCardHash'], 'runtimeRevision': c.RUNTIME,
                      'historicalCardSHA256': c.FIXED_ASSETS['originalCard'],
                      'sourceManifestSHA256': manifest})
    return result

def validate_preparation(value, manifest, modules, qualifier):
    c.need(value.get('schema') == 'sol-native-c2-round-preparation-r14'
           and value.get('sourceManifestSHA256') == manifest and value.get('phase') in c.PHASES,
           'Exact source-bound R14 preparation required')
    phase = value['phase']; sources = value['sources']
    if phase == 'plan':
        optional = {'credentialRenewal'} if 'credentialRenewal' in sources else set()
        c.need(set(sources) == set(c.FIXED_ASSETS) | {'c2Qualification'} | optional, 'Plan history roster differs')
        rebuilt = c.prepare_plan({name: c.unpack(sources[name]) for name in c.FIXED_ASSETS},
                                 json.loads(c.unpack(sources['c2Qualification'])),
                                 value['executionHost'], value['transportPins'], manifest,
                                 modules['native_recovery_contract_r13'], qualifier,
                                 json.loads(c.unpack(sources['credentialRenewal'])) if optional else None)
    elif phase == 'validation':
        c.need(set(sources) == {'planPreparation', 'planObservation', 'c6'}, 'Validation evidence roster differs')
        rebuilt = prepare_validation(*(c.unpack(sources[name]) for name in ('planPreparation', 'planObservation', 'c6')),
                                      manifest, modules, qualifier)
    else:
        c.need(set(sources) == {'planPreparation', 'validationPreparation', 'validationObservation'},
               'Review evidence roster differs')
        rebuilt = prepare_review(c.unpack(sources['validationPreparation']), c.unpack(sources['validationObservation']),
                                 manifest, modules, qualifier)
    c.need(rebuilt == value, 'Prepared R14 content differs from deterministic actual evidence')
    return value

def authority(prepared_raw, observation_raw, manifest, modules, qualifier):
    prepared = validate_preparation(json.loads(prepared_raw), manifest, modules, qualifier)
    observation = json.loads(observation_raw)
    result = c.bind_review(prepared, observation)
    validation_raw = c.unpack(prepared['sources']['validationPreparation'])
    validation = json.loads(validation_raw)
    plan_raw = c.unpack(validation['sources']['planPreparation'])
    plan_observed_raw = c.unpack(validation['sources']['planObservation'])
    plan = json.loads(plan_raw); plan_observed = json.loads(plan_observed_raw)
    bindings = c.bind_plan(plan, plan_observed)
    bound = c.bind_validation(validation, json.loads(c.unpack(prepared['sources']['validationObservation'])),
                              modules['generate_native_finish_v11'].CHECKS)
    return {'schema': 'sol-native-c2-round-authority-r14', 'sourceManifestSHA256': manifest,
        'qualifiedDependencies': dict(c.DEPENDENCIES), 'executionHost': prepared['executionHost'],
        'transportPins': prepared['transportPins'], 'state': prepared['state'],
        'stateSHA256': c.sha(c.encoded(prepared['state'])), 'bindings': dict(bindings, **bound['bindings']),
        'activeReview': prepared['activeReview'], 'c2Qualification': prepared['c2Qualification'],
        'result': result, 'readyForPresentation': result['state'] == 'actual-approve',
        'parentTerminalSequence': observation['parentHead'],
        'sources': {'reviewPreparation': c.asset(prepared_raw), 'reviewObservation': c.asset(observation_raw)},
        'rawInputSHA256': {'plan': c.sha(c.encoded(plan['input'])),
                          'validation': c.sha(c.encoded(validation['input'])),
                          'review': c.sha(c.encoded(prepared['input'])), 'workerIntent': c.INTENT_SHA,
                          'taskIntent': c.TASK_INTENT, 'frozenN': c.FIXED_ASSETS['frozenN']},
        **({'credentialRenewalEvidence': plan['credentialRenewalEvidence']}
           if 'credentialRenewalEvidence' in plan else {}),
        'historicalFixFirstSHA256': c.FIXED_ASSETS['fixFirst'],
        'historicalAdmissionSourceManifestSHA256': c.DEPENDENCIES['originalAdmission'],
        'originalAdmissionPreserved': True, 'ownerConsentCreated': False,
        'executionAuthorityCreated': False, 'taskCreated': False}
