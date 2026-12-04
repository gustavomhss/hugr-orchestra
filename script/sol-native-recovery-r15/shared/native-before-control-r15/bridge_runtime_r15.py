"""R15 one-attempt native engine; inspection and observation never submit an input."""
import json
import os
from pathlib import Path
import time

import bridge_common_r15 as b
import bridge_contract_r15 as p
import bridge_guard_r15 as g

def output(env, directory, name, raw):
    path = Path(directory) / name
    b.need(Path(name).name == name and name not in ('.', '..'), 'Safe current phase filename required')
    if os.path.lexists(path):
        b.need(g.regular(path, mode=0o600) == raw, 'Existing phase output differs; do not overwrite')
    else:
        env['engine'].exclusive(path, raw)
    return path

def packet_preparation(packet, env, manifest):
    b.need(isinstance(packet, dict) and packet.get('schema') == b.PACKET_SCHEMA
           and packet.get('mode') in ('inspect', 'admit', 'observe', 'c6-environment', 'c6'),
           'Explicit qualified R15 packet required')
    mode = packet['mode']
    required = {'schema', 'mode', 'campaign', 'preparation'}
    if mode == 'admit':
        required.add('inspection')
    if mode in ('c6-environment', 'c6'):
        required.add('observation')
    if mode == 'c6':
        required.add('launchEnvironment')
    b.need(set(packet) == required, 'Unexpected current operation fields')
    campaign_raw = b.unpack(packet['campaign'])
    bound = p.campaign(campaign_raw, env)
    env['campaign'] = bound
    prepared_raw = b.unpack(packet['preparation'])
    prepared = p.validate_preparation(campaign_raw, b.parsed(prepared_raw), manifest, env)
    b.need(prepared['campaign'] == bound['descriptor'], 'Current packet campaign differs')
    b.need((prepared['phase'] == 'plan') == (mode in ('c6-environment', 'c6')),
           'The archived plan may be used only for fresh C6. It cannot submit native input.')
    return prepared_raw, prepared

def provenance(prepared):
    return {'schema': 'sol-native-recovery-observation-provenance-r15',
            'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
            'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
            'campaign': prepared['campaign'], **b.checkpoint_lineage(prepared),
            'oldPlanC6ValidationRelabeled': False,
            'nativeInputSubmittedByObserver': False}

def environment(packet, prepared, context, env):
    observed = b.parsed(b.unpack(packet['observation']))
    p.checked_observation(prepared, observed, env)
    env['contract'].bind_plan(prepared, observed)
    before = g.guard(prepared, context, env, expected=prepared['expectedSequence'], idle=True,
                     plan_observation=observed)
    current = before['credentialCurrent']['process']
    expected = {key: current[key] for key in env['launch'].IDENTITY}
    b.need(type(expected['startTimeTicks']) is int and expected['startTimeTicks'] > 0,
           'Current source process tick type differs')
    expected['startTimeTicks'] = str(expected['startTimeTicks'])
    return env['launch'].capture(expected, prepared['executionHost'])

def observe(prepared_raw, prepared, context, env):
    value = env['engine'].phase_observe(prepared_raw, prepared, context, env)
    value['r15Provenance'] = provenance(prepared)
    p.checked_observation(prepared, value, env, terminal=False)
    return value

def execute(packet, context, env, manifest):
    prepared_raw, prepared = packet_preparation(packet, env, manifest)
    mode = packet['mode']
    if mode == 'observe':
        return observe(prepared_raw, prepared, context, env)
    if mode == 'c6-environment':
        return environment(packet, prepared, context, env)
    if mode == 'c6':
        observed = b.parsed(b.unpack(packet['observation']))
        p.checked_observation(prepared, observed, env)
        return env['engine'].run_c6(packet, prepared_raw, prepared, context, env)
    before = g.guard(prepared, context, env, expected=prepared['expectedSequence'], idle=True, admission=True)
    evidence = g.historical_evidence(prepared, env, current=prepared['phase'] != 'plan')
    folder = g.ROUND / p.phase_dir(prepared)
    for name in ('attempt.json', 'response.json'):
        b.need(not os.path.lexists(folder / name), 'This phase already has an outcome/attempt; observe without another POST')
    with g.database() as db:
        calls = [event for event in g.events_after(db, prepared['expectedSequence'])
                 if event['type'] == 'session.next.tool.called.1'
                 and event['data'].get('tool') == env['contract'].TOOLS[prepared['phase']]]
        b.need(not calls, 'Actual native phase already called; reconcile without another POST')
    inspection = {'schema': 'sol-native-recovery-inspection-r15', 'state': 'inspected',
        'phase': prepared['phase'], 'executionHost': prepared['executionHost'],
        'sourceManifestSHA256': manifest, 'campaign': prepared['campaign'],
        'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
        **b.checkpoint_lineage(prepared),
        'preparationSHA256': b.sha(prepared_raw), 'requestSHA256': prepared['request']['sha256'],
        'beforeSequence': prepared['expectedSequence'], 'before': before, 'evidence': evidence,
        'nativeInputSubmitted': False, 'ownerConsentCreated': False,
        'executionAuthorityCreated': False, 'taskCreated': False}
    if mode == 'inspect':
        if prepared['phase'] != 'plan':
            delivery = env['engine'].c2_delivery(p.plan_of(prepared), env['nativeModules'], create=False)
            b.need(delivery == prepared['state']['c2ReviewerDelivery'], 'Current C2 delivery changed')
        if prepared['phase'] == 'review':
            p.additive.stage_reviewer_files(p.validation_of(prepared), env, create=False)
        return inspection
    supplied_raw = b.unpack(packet['inspection']); supplied = b.parsed(supplied_raw)
    for name in ('schema', 'state', 'phase', 'executionHost', 'sourceManifestSHA256', 'campaign',
                 'checkpointSourceHost', 'historicalNativeProofHost', 'preparationSHA256', 'requestSHA256',
                 'beforeSequence', 'nativeInputSubmitted', *b.LINEAGE_FIELDS):
        b.need(supplied.get(name) == inspection[name], 'Matching exact current inspection required')
    b.need(supplied['before']['baselinePrefix'] == before['baselinePrefix'], 'Source native prefix changed after inspection')
    env['engine'].directory(g.ROUND); env['engine'].directory(folder)
    output(env, g.ROUND, 'campaign.json', env['campaign']['raw'])
    output(env, folder, 'prepared.json', prepared_raw)
    output(env, folder, 'input.json', b.encoded(prepared['input']))
    request_raw = b.unpack(prepared['request'])
    output(env, folder, 'request.json', request_raw)
    if prepared['phase'] != 'plan':
        output(env, folder, 'preparation-state.json', b.encoded(prepared['state']))
        output(env, folder, 'work-card.txt', prepared['input']['workCard'].encode())
    if prepared['phase'] == 'review':
        output(env, folder, 'active-review.json', b.encoded(prepared['activeReview']))
    delivery = env['engine'].c2_delivery(p.plan_of(prepared), env['nativeModules'], create=True)
    if prepared['phase'] != 'plan':
        b.need(delivery == prepared['state']['c2ReviewerDelivery'], 'Actual C2 delivery no longer matches the current card')
        p.additive.stage_reviewer_files(p.validation_of(prepared), env, create=prepared['phase'] == 'validation')
    before = g.guard(prepared, context, env, expected=prepared['expectedSequence'], idle=True, admission=True)
    b.need(not any(os.path.lexists(folder / name) for name in ('attempt.json', 'response.json')),
           'Phase acquired an attempt/outcome while staging')
    attempt = {'schema': 'sol-native-recovery-attempt-r15', 'phase': prepared['phase'], 'state': 'attempted',
        'executionHost': prepared['executionHost'], 'sourceManifestSHA256': manifest,
        'checkpointSourceHost': dict(b.SOURCE_HOST), 'historicalNativeProofHost': dict(b.SOURCE_HOST),
        'campaignSHA256': prepared['campaign']['sha256'], 'beforeSequence': prepared['expectedSequence'],
        **b.checkpoint_lineage(prepared),
        'preparationSHA256': b.sha(prepared_raw), 'requestSHA256': b.sha(request_raw),
        'inputSHA256': b.sha(b.encoded(prepared['input'])), 'inspectionSHA256': b.sha(supplied_raw),
        'attemptedAt': g.now(), 'baselinePrefix': before['baselinePrefix'], 'before': before,
        'automaticRetryAllowed': False, 'executionAuthorityCreated': False}
    env['engine'].exclusive(folder / 'attempt.json', b.encoded(attempt))
    try:
        response = env['engine'].post(request_raw, env['io'])
        result = dict(attempt, state='admitted', nativeInputSubmitted=True, **response)
    except Exception as error:
        result = dict(attempt, state='response-uncertain', nativeInputSubmitted='unknown',
                      errorType=type(error).__name__)
    result.update(evidence=evidence, c2Delivery=delivery)
    env['engine'].exclusive(folder / 'response.json', b.encoded(result))
    return result
