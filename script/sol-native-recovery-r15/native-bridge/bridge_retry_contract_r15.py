"""Pure provenance and policy checks for the single bounded review retry."""
import copy
import json
from pathlib import Path
import subprocess
import sys

import bridge_common_r15 as b

PREPARATION_SCHEMA = 'sol-native-review-retry-preparation-r15'
OBSERVATION_SCHEMA = 'sol-native-review-retry-observation-r15'
AUTHORITY_SCHEMA = 'sol-native-review-retry-authority-r15'
POLICY = 'aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5'
FIRST_PREPARATION = 'b1cfc1bb04f26d0f4c51414df724d795276ca6e63e8c70c923732c0e6bb56697'
FIRST_OBSERVATION = '8173660cfec2ae18b368a2da9711c7225fd7ead83aa9b1abab43a6f6817a8f88'
FIRST_RESPONSE = 'c6af6d09fa98baef15255e18ab8398c10f06ed8581366aba76d15642e332c55f'
FIRST_MARKER = '0492a3061762c444a44f46578af51c457cf0d5f1bf983496d5eeae39080a4458'
CARD = 'bf6f846729c08f0caf9bbb4cbfcf9263c9f744dfb9487f2bb5415e1d935d819c'
VALID = 'evt_maestro_validation_47a84e982f09463ac42ac53eb98a1e14fa69c9cdfef4fff15284242b4321929b'


def policy(mode, env, **values):
    request = {'mode': mode, 'priorDirectory': str(env['priorPolicyDirectory']),
               'directories': {key: str(value) for key, value in env['directories'].items()}, **values}
    helper = env['files']['bridge_retry_policy_r15.py'].decode('utf-8')
    run = subprocess.run([sys.executable, '-I', '-c', helper], input=b.encoded(request),
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    b.need(run.returncode == 0, 'Isolated prior policy failed: ' + run.stderr.decode(errors='replace')[-2000:])
    return b.parsed(run.stdout)



def prior_guard(prepared, env, transport_directory, *, expected=None, idle=False, admission=False):
    b.need(type(idle) is bool and type(admission) is bool and
           (expected is None or type(expected) is int), 'Explicit prior guard options required')
    result = policy('live-guard', env, campaign=prepared['campaign'],
        priorQualification=prepared['priorQualification'], policyPreparation=prepared['policyPreparation'],
        transportDirectory=str(transport_directory), expected=expected, idle=idle, admission=admission)
    b.need(result.get('schema') == 'sol-native-recovery-guard-r15'
           and result.get('sourceManifestSHA256') == POLICY
           and result.get('executionHost') == prepared['executionHost'],
           'Actual isolated prior policy guard provenance differs')
    return result


def prepare_retry(campaign_raw, validation_raw, validation_observation_raw, first_review_raw,
                  first_observation_raw, first_attempt_raw, manifest, env, *, prior_directory,
                  prior_qualification_raw, first_response_raw):
    b.need(b.digest(env.get('sourceUpgradeSHA256')) and b.sha(env['sourceUpgradeRaw']) == env['sourceUpgradeSHA256'],
           'Exact verified source upgrade required before preparing retry')
    b.need(b.digest(manifest) and manifest != POLICY and manifest == env['manifestSHA256'],
           'Explicit new executing source required')
    b.need(Path(prior_directory) == Path(env['priorPolicyDirectory']), 'Prior policy path differs')
    b.need(b.sha(first_review_raw) == FIRST_PREPARATION and b.sha(first_observation_raw) == FIRST_OBSERVATION,
           'Exact original failed review evidence required')
    b.need(b.sha(first_response_raw) == FIRST_RESPONSE and b.sha(first_attempt_raw) == FIRST_MARKER,
           'Exact original response and consumed attempt required')
    response = b.parsed(first_response_raw)
    marker = b.parsed(first_attempt_raw)
    b.need(response.get('state') == 'admitted' and response.get('httpStatus') == 200
           and response.get('nativeInputSubmitted') is True
           and all(response.get(key) == value for key, value in marker.items() if key != 'state'),
           'Original response must be definite and bind the consumed attempt')
    old = policy('prepare-review', env, campaign=b.asset(campaign_raw),
        validationPreparation=b.asset(validation_raw), validationObservation=b.asset(validation_observation_raw),
        firstPreparation=b.asset(first_review_raw), firstObservation=b.asset(first_observation_raw),
        firstAttempt=b.asset(first_attempt_raw), priorQualification=b.asset(prior_qualification_raw))
    first = old['preparation']; observed = b.parsed(first_observation_raw)
    validation = b.parsed(validation_raw)
    b.need(first['input']['validationRecordID'] == VALID and b.sha(first['input']['workCard'].encode()) == CARD
           and first['expectedSequence'] == 7778 and observed['parentHead'] == 7798
           and observed['active'] == {} and observed['pendingInputs'] == 0
           and old['originalResult']['state'] == 'terminal-without-review-receipt',
           'Original VALID, work card or terminal failure differs')
    retry_dir = b.ROOT + '/operator/native-review-retry-r15/' + b.sha(first_attempt_raw) + '/attempt-1'
    return {'schema': PREPARATION_SCHEMA, 'executionHost': copy.deepcopy(first['executionHost']),
        'sourceManifestSHA256': manifest, 'policySourceManifestSHA256': POLICY, 'retryOrdinal': 1,
        'sourceUpgradeSHA256': env['sourceUpgradeSHA256'],
        'campaign': b.asset(campaign_raw), 'previousAttempt': b.asset(first_attempt_raw),
        'previousResponse': b.asset(first_response_raw), 'requiresNativeCapacityConfirmation': True,
        'previousPreparation': b.asset(first_review_raw), 'terminalObservation': b.asset(first_observation_raw),
        'originalValidationPreparation': b.asset(validation_raw),
        'originalValidationObservation': b.asset(validation_observation_raw),
        'originalC6': validation['sources']['c6'], 'priorQualification': b.asset(prior_qualification_raw),
        'policyPreparation': first, 'originalPolicyResult': old['originalResult'],
        'policyQualification': old['qualification'], 'policyContext': old['policyContext'], 'expectedSequence': 7798,
        'input': copy.deepcopy(first['input']), 'request': copy.deepcopy(first['request']),
        'originalMarkerSHA256': b.sha(first_attempt_raw), 'retryDirectory': retry_dir}


def validate_retry_preparation(value, manifest, env):
    b.need(type(value) is dict and value.get('schema') == PREPARATION_SCHEMA, 'Retry preparation required')
    rebuilt = prepare_retry(*(b.unpack(value[key]) for key in ('campaign', 'originalValidationPreparation',
        'originalValidationObservation', 'previousPreparation', 'terminalObservation', 'previousAttempt')),
        manifest, env, prior_directory=env['priorPolicyDirectory'],
        prior_qualification_raw=b.unpack(value['priorQualification']),
        first_response_raw=b.unpack(value['previousResponse']))
    b.need(value == rebuilt, 'Retry preparation differs from its exact source evidence')
    return value


def validate_retry_observation(prepared, observed, env, *, terminal=True):
    b.need(type(observed) is dict and observed.get('schema') == OBSERVATION_SCHEMA
           and observed.get('executionHost') == prepared['executionHost']
           and observed.get('sourceManifestSHA256') == prepared['sourceManifestSHA256']
           and observed.get('policySourceManifestSHA256') == POLICY and observed.get('retryOrdinal') == 1
           and observed.get('preparationSHA256') == b.sha(b.encoded(prepared))
           and observed.get('requestSHA256') == prepared['request']['sha256']
           and b.digest(observed.get('attemptSHA256')), 'New retry observation provenance differs')
    inspection_raw = b.unpack(observed['inspection'])
    marker_raw = b.unpack(observed['attempt'])
    inspection = b.parsed(inspection_raw)
    marker = b.parsed(marker_raw)
    common = {'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
              'policySourceManifestSHA256': POLICY, 'retryOrdinal': 1,
              'preparationSHA256': b.sha(b.encoded(prepared)), 'requestSHA256': prepared['request']['sha256'],
              'originalMarkerSHA256': prepared['originalMarkerSHA256']}
    b.need(all(inspection.get(key) == value and marker.get(key) == value for key, value in common.items())
           and inspection.get('schema') == 'sol-native-review-retry-inspection-r15'
           and inspection.get('state') == 'inspected' and inspection.get('nativeInputSubmitted') is False
           and inspection.get('previousResponseSHA256') == prepared['previousResponse']['sha256']
           and marker.get('schema') == 'sol-native-review-retry-attempt-r15' and marker.get('state') == 'attempted'
           and marker.get('automaticRetryAllowed') is False and marker.get('beforeSequence') == 7798
           and marker.get('inputSHA256') == b.sha(b.encoded(prepared['input']))
           and marker.get('inspectionSHA256') == b.sha(inspection_raw)
           and observed['attemptSHA256'] == b.sha(marker_raw), 'Retry inspection or exclusive marker differs')
    if 'response' in observed:
        response = b.parsed(b.unpack(observed['response']))
        b.need(response.get('state') in ('admitted', 'response-uncertain')
               and all(response.get(key) == value for key, value in marker.items() if key != 'state')
               and ((response['state'] == 'admitted' and response.get('nativeInputSubmitted') is True
                     and type(response.get('httpStatus')) is int)
                    or (response['state'] == 'response-uncertain'
                        and response.get('nativeInputSubmitted') == 'unknown')),
               'Retry response differs from the exclusive marker')
    upgrade_raw = b.unpack(inspection['sourceUpgrade'])
    b.need(b.sha(upgrade_raw) == marker.get('sourceUpgradeSHA256') == prepared['sourceUpgradeSHA256']
           == env['sourceUpgradeSHA256'] and upgrade_raw == env['sourceUpgradeRaw'],
           'Inspection, attempt and preparation must bind the same qualified upgrade')
    env['upgradeContract'].check_upgrade(upgrade_raw, env, prepared['sourceManifestSHA256'])
    failure = inspection['firstFailure']
    latest = marker['firstFailure']
    b.need(all(failure.get(key) == latest.get(key) for key in failure if key != 'guard')
           and failure['terminalPrefix'] == b.parsed(b.unpack(prepared['terminalObservation']))['eventPrefix']
           and failure['originalMarkerSHA256'] == prepared['originalMarkerSHA256']
           and failure['originalResponseSHA256'] == prepared['previousResponse']['sha256']
           and len(failure['family']) == 9 and len(set(failure['family'])) == 9,
           'Original failed review family or prefix differs from admission')
    for guard in (failure['guard'], latest['guard']):
        b.need(guard['executionHost'] == prepared['executionHost'] and guard['parentHead'] == 7798
               and guard['baselinePrefix'] == prepared['policyPreparation']['sharedSealedAncestor']
               and guard['active'] == {} and guard['pendingInputs'] == 0,
               'Original failed review guard differs')
    b.need(isinstance(failure.get('childHeads'), dict)
           and set(failure['childHeads']) == set(failure['family'])
           and all(type(head) is int and head >= 0 for head in failure['childHeads'].values()),
           'Original descendant event boundaries required')
    original = b.parsed(b.unpack(prepared['terminalObservation']))
    call = original['phaseBindings']['call']
    failed_call = [event for event in original['events']
                   if event['type'] == 'session.next.tool.failed.1'
                   and event['data'].get('callID') == call['data']['callID']]
    b.need(call['type'] == 'session.next.tool.called.1'
           and call['data']['tool'] == 'maestro_request_review' and call['data']['input'] == prepared['input']
           and failure['reviewCallID'] == call['data']['callID'] and len(failed_call) == 1
           and failure['reviewLeadSessionID'] in failure['family'],
           'Original review call and descendant lead differ')
    parent_error = failed_call[0]['data'].get('error', {}).get('message', '')
    failed_child = 'ses_lucy_review_1beed28e3034c52115805c623852f04b1f3f33b6715268918d5463ca96b2b111'
    b.need(isinstance(parent_error, str) and failed_child in failure['family'],
           'Original failed review child missing')
    failures = failure['childFailures']
    b.need(isinstance(failures, list) and failures and any(row.get('classification') == 'capacity' for row in failures),
           'Original capacity failure required')
    b.need(any(row.get('sessionID') == failed_child and row.get('classification') == 'capacity'
               and json.loads(row['data']).get('error', {}).get('message', '') in parent_error
               for row in failures), 'Parent review failure must contain the actual child capacity error')
    for row in failures:
        message = json.loads(row['data']).get('error', {}).get('message')
        b.need(row['sessionID'] in failure['family'] and type(row.get('seq')) is int
               and 0 <= row['seq'] <= failure['childHeads'][row['sessionID']]
               and row['type'] == 'session.next.step.failed.2'
               and isinstance(message, str) and ((row['classification'] == 'capacity'
               and 'HTTP 429' in message and 'resource-exhausted' in message
               and 'model is currently at capacity' in message) or
               (row['classification'] == 'interrupted' and message == 'Provider turn interrupted')),
               'Unqualified original child failure')
    view = observed['policyObservation']
    b.need(all(observed.get(key) == view.get(key) for key in
               ('events', 'parentHead', 'eventPrefix', 'active', 'pendingInputs', 'requestSHA256', 'attemptSHA256')),
           'Actual retry observation and policy input differ')
    result = policy('authority-view' if terminal else 'guard', env, campaign=prepared['campaign'],
        priorQualification=prepared['priorQualification'], policyPreparation=prepared['policyPreparation'],
        policyObservation=view)
    b.need(result['policyOnly'] is True, 'Derived prior policy result required')
    return observed


def export_retry_authority(campaign_raw, prepared_raw, observed_raw, manifest, env):
    prepared = validate_retry_preparation(b.parsed(prepared_raw), manifest, env)
    b.need(b.unpack(prepared['campaign']) == campaign_raw, 'Exact retry campaign required')
    observed = validate_retry_observation(prepared, b.parsed(observed_raw), env)
    policy_result = policy('authority-view', env, campaign=prepared['campaign'],
        priorQualification=prepared['priorQualification'], policyPreparation=prepared['policyPreparation'],
        policyObservation=observed['policyObservation'])
    result = policy_result['result']
    b.need(result['state'] == 'actual-approve' and result['review'] is not None,
           'Actual native APPROVE required for authority')
    return {**prepared['policyContext'], 'schema': AUTHORITY_SCHEMA, 'executionHost': prepared['executionHost'],
        'sourceManifestSHA256': manifest, 'policySourceManifestSHA256': POLICY, 'retryOrdinal': 1,
        'campaign': {'bytes': len(campaign_raw), 'sha256': b.sha(campaign_raw)},
        'sources': {'campaign': b.asset(campaign_raw), 'retryPreparation': b.asset(prepared_raw),
                    'retryObservation': b.asset(observed_raw)},
        'originalPolicyResult': {'schema': 'sol-native-review-retry-original-policy-result-r15',
                                 'policyOnly': True, 'result': prepared['originalPolicyResult']},
        'retryPolicyResult': policy_result, 'result': result, 'readyForPresentation': True,
        'sourceUpgradeSHA256': prepared['sourceUpgradeSHA256'],
        'parentTerminalSequence': observed['parentHead'],
        'parentNativeStopSequence': observed['events'][-3 if b.completed_terminal_compaction(observed['events']) else -1]['seq'],
        'originalMarkerSHA256': prepared['originalMarkerSHA256'],
        'originalValidationSourceManifestSHA256': POLICY}


def is_retry_authority(value):
    return type(value) is dict and value.get('schema') == AUTHORITY_SCHEMA


def checked_authority(value, env):
    b.need(is_retry_authority(value) and set(value.get('sources', {})) ==
           {'campaign', 'retryPreparation', 'retryObservation'}, 'Complete retry authority required')
    raw = {key: b.unpack(asset) for key, asset in value['sources'].items()}
    b.need(value == export_retry_authority(raw['campaign'], raw['retryPreparation'], raw['retryObservation'],
                                          value['sourceManifestSHA256'], env), 'Retry authority differs')
    return value
