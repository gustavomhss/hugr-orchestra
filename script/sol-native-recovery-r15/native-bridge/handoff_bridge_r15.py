"""Fresh R15 handoff over frozen native owner/Task predicates; no action on import.

The restored plan and CURRENT retain their archived executor. Fresh validation,
review and owner/Task operations use the current executor. Preparation and
reconstruction are pure; the explicit execute entry performs operations.
"""
import argparse
import ast
import base64
import builtins
import contextlib
import copy
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import time
import types

import bridge_common_r15 as b

HISTORICAL_HANDOFF = '0872cf97567541edf7949dcd5c2db8287b31ef2ada2467b7e8737937b8760b97'
HISTORICAL_HANDOFF_SCHEMA = 'sol-native-handoff-source-r14'
BUNDLE_SCHEMA = 'sol-native-handoff-authority-bundle-r15'
CURRENT_PHASES = ('validation', 'review')
NAMESPACE = b.ROOT + '/operator/native-c2-handoff-r15'
CURRENT_SOURCE_DIRECTORY = NAMESPACE + '/native-inputs'
ROUND_DIRECTORY = b.ROOT + '/operator/native-c2-round-r15'
ACTIVE_REVIEW_PATH = ROUND_DIRECTORY + '/review/active-review.json'
WORKFLOW = '.github/workflows/sol-native-recovery-r15.yml'
WRITE_PATHS = ('packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts')
POST_EXCLUSIONS = sorted([b.CASE + '/.git/index', *(b.CASE + '/' + p for p in WRITE_PATHS)])
PHASES = ('presentation-inspect', 'presentation-apply', 'presentation-verify',
          'owner-inspect', 'owner-apply', 'dispatch-observe',
          'fallback-inspect', 'fallback-apply', 'held-observe')
INLINE_PACKET_SCHEMA = 'sol-native-handoff-operation-r15'
REFERENCE_PACKET_SCHEMA = 'sol-native-handoff-operation-preparation-ref-r15'
PREPARATION_REFERENCE_SCHEMA = 'sol-native-handoff-preparation-reference-r15'
PREPARATION_DIRECTORY = Path(b.ROOT) / 'operator/handoff-preparations-r15'

def need(ok, message):
    if not ok:
        raise ValueError('R15 handoff: ' + message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return b.encoded(value)

def preparation_reference(raw):
    need(type(raw) is bytes and 0 < len(raw) <= b.PRIVATE_LIMIT, 'Bounded preparation bytes required')
    return {'schema': PREPARATION_REFERENCE_SCHEMA, 'bytes': len(raw), 'sha256': sha(raw)}

def checked_preparation_reference(value):
    need(type(value) is dict and set(value) == {'schema', 'bytes', 'sha256'}
         and value['schema'] == PREPARATION_REFERENCE_SCHEMA
         and type(value['bytes']) is int and 0 < value['bytes'] <= b.PRIVATE_LIMIT
         and b.digest(value['sha256']), 'Exact bounded preparation reference required')
    return value

def compact_packet(phase, raw, expected_head=None, inspection_raw=None, dispatch_raw=None):
    need(phase in PHASES, 'Unknown handoff phase')
    packet = {'schema': REFERENCE_PACKET_SCHEMA, 'phase': phase, 'preparation': preparation_reference(raw)}
    if expected_head is not None:
        need(type(expected_head) is int and expected_head > b.BASELINE, 'Actual observed parent head required')
        packet['expectedSequence'] = expected_head
    for name, item in (('inspection', inspection_raw), ('firstDispatch', dispatch_raw)):
        if item is not None:
            packet[name] = {'sha256': sha(item), 'base64': base64.b64encode(item).decode('ascii')}
    need(len(encoded(packet)) <= b.PRIVATE_LIMIT, 'Bounded compact packet required')
    return packet

def packet_preparation(packet, prep, raw=None):
    if packet.get('schema') == INLINE_PACKET_SCHEMA:
        need(raw is None, 'Inline packet cannot claim an external preparation')
        return prep.unpack(packet, 'preparation')
    need(packet.get('schema') == REFERENCE_PACKET_SCHEMA
         and packet.get('phase') in PHASES
         and set(packet) <= {'schema', 'phase', 'preparation', 'expectedSequence', 'inspection', 'firstDispatch'},
         'Exact preparation reference packet required')
    reference = checked_preparation_reference(packet['preparation'])
    need(raw is not None and reference == preparation_reference(raw), 'Preparation bytes, length or SHA256 differ')
    return raw, b.parsed(raw)

def installed_preparation(packet, guard):
    if packet.get('schema') != REFERENCE_PACKET_SCHEMA:
        return None
    reference = checked_preparation_reference(packet['preparation'])
    path = PREPARATION_DIRECTORY / (reference['sha256'] + '.json')
    return guard.regular(path, limit=reference['bytes'], mode=0o400)

def check_owner_preparation_reference(result, owner_raw):
    if 'handoffPreparationReference' not in result:
        return None
    reference = checked_preparation_reference(result['handoffPreparationReference'])
    need(reference == preparation_reference(owner_raw), 'Handoff result references different owner preparation bytes')
    return reference

def definition(source, name):
    nodes = [node for node in ast.parse(source).body
             if isinstance(node, ast.FunctionDef) and node.name == name]
    need(len(nodes) == 1 and not nodes[0].decorator_list, 'One plain source definition required: ' + name)
    node = nodes[0]
    return '\n'.join(source.splitlines()[node.lineno - 1:node.end_lineno]) + '\n'

def once(source, old, new, label):
    need(source.count(old) == 1, 'Frozen source anchor differs: ' + label)
    return source.replace(old, new, 1)

def replace_definition(source, name, replacement):
    return once(source, definition(source, name), replacement, name)

def qualified_files(files, manifest_raw):
    need(sha(manifest_raw) == HISTORICAL_HANDOFF, 'Frozen Handoff 0872 manifest differs')
    manifest = json.loads(manifest_raw)
    need(manifest['schema'] == HISTORICAL_HANDOFF_SCHEMA
         and manifest['entrypoint'] == 'handoff_r14.py' and manifest['testCount'] == 46,
         'Frozen Handoff source identity differs')
    rows = manifest['files']
    need(len(rows) == 119 and len({row['path'] for row in rows}) == 119
         and set(files) == {row['path'] for row in rows}, 'Complete frozen Handoff roster required')
    for row in rows:
        p = PurePosixPath(row['path'])
        need(not p.is_absolute() and '..' not in p.parts and str(p) == row['path'],
             'Unsafe frozen source member')
        raw = files[row['path']]
        need(type(row['bytes']) is int and len(raw) == row['bytes'] and sha(raw) == row['sha256'],
             'Frozen Handoff member changed: ' + row['path'])
    return manifest

def source_qualification(value, env, manifest_sha):
    need(isinstance(value, dict) and set(value) == {'jobID', 'evidence'}
         and type(value['jobID']) is int, 'Actual current source qualification required')
    raw_manifest = env['manifestRaw']
    need(sha(raw_manifest) == manifest_sha, 'Current Handoff/native source manifest differs')
    manifest = json.loads(raw_manifest)
    rows = {row['path']: row for row in manifest['files']}
    need(len(rows) == len(manifest['files'])
         and sha(env['files']['handoff_bridge_r15.py']) == rows['handoff_bridge_r15.py']['sha256'],
         'Current Handoff member is not in the qualified source')
    raw = {name: b.unpack(asset) for name, asset in value['evidence'].items()}
    need(set(raw) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'},
         'Complete acquired Linux qualification required')
    raw['manifest'] = raw_manifest
    class V:
        InvalidReturn = ValueError
        need = staticmethod(need)
        digest = staticmethod(b.digest)
        oid = staticmethod(lambda x: isinstance(x, str) and re.fullmatch('[a-f0-9]{40}', x) is not None)
        @staticmethod
        def relative_path(value):
            p = PurePosixPath(value)
            need(not p.is_absolute() and '..' not in p.parts and str(p) == value, 'Unsafe qualification path')
    class E:
        def require(self, name):
            need(name in raw, 'Missing qualification evidence')
            return name
        def hash(self, name):
            return sha(raw[self.require(name)])
        def json(self, name):
            return json.loads(raw[self.require(name)])
    evidence = E(); evidence.raw = raw
    refs = {name: name for name in raw}; refs['jobID'] = value['jobID']
    policy = {'manifest': manifest_sha, 'tests': manifest['testCount'], 'format': 'r13-handoff-results',
        'rosterSchema': 'sol-r13-source-roster', 'workflow': WORKFLOW,
        'modules': {'handoff_bridge_r15.py': rows['handoff_bridge_r15.py']['sha256']}}
    if b.digest(manifest.get('controlAddendumSourceManifestSHA256')):
        qualifier = env['controlAddendum'].current_qualifier(env)
        result = qualifier.check(V, refs, evidence, policy, 'r15NativeAndHandoff')
        return dict(result, qualificationAdapter=qualifier.adapterProvenance)
    return env['qualifier'].check(V, refs, evidence, policy, 'r15NativeAndHandoff')

def checked_current_state(state, env, manifest_sha):
    need(isinstance(state, dict), 'Actual current state required')
    c = env['contract']
    control = None
    if 'controlAddendum' in state:
        if state.get('macExecution') is not None:
            need('macControl' in env, 'Qualified Mac control continuation checker required')
            control = env['macControl'].check(b.unpack(state['controlAddendum']), env)
        else:
            need('checkControlAddendumProof' in env, 'Qualified control proof checker required')
            control = env['checkControlAddendumProof'](b.unpack(state['controlAddendum']))
        plan_origin = control['planCurrentOrigin'] if state.get('macExecution') is not None else control['executionHost']
        need(state.get('r15SourceManifestSHA256') == manifest_sha
             and state.get('planCurrentOrigin') == plan_origin
             and state.get('controlPlanMethodVersion') == control['methodVersion'],
             'New control state must name the actual current executor and source')
    for key, wanted in (('sessionID', b.SID), ('projectID', b.PROJECT), ('runtimeRevision', b.RUNTIME),
                         ('methodVersion', b.METHOD),
                         ('catalogAfterSeq', control['catalogAfterSeq'] if control else b.CATALOG_BASELINE),
                         ('planRevisionID', control['planRevisionID'] if control else b.SOURCE_PLAN_ID),
                         ('contextRecordID', control['contextRecordID'] if control else b.SOURCE_CONTEXT_ID),
                         ('planCurrentOrigin', control['executionHost'] if control else b.PLAN_SOURCE_HOST)):
        need(state.get(key) == wanted, 'Current R15 state differs: ' + key)
    if control:
        need(state.get('revisionHash') == control['revisionHash'] and state.get('contextHash') == control['contextHash'],
             'Current control plan/context hashes differ from actual qualified proof')
    p = env['prepare']; card = state.get('workCardID')
    validation_manifest = state.get('r15SourceManifestSHA256')
    need(card in (b.CARD, p.additive.CARD, p.additive.SUCCESSOR_CARD), 'Exact qualified R15 work card required')
    need(state.get('nativeArtifactDirectory') == str(phase_directory(dict(phase='validation', state=state), env)),
         'The work card must retain its own native validation directory')
    if card == b.CARD:
        need(validation_manifest in (manifest_sha, p.PRIOR_VALIDATION_MANIFEST)
             and not {'priorNativeRound', 'additiveC2', 'closedExecutorRound'}.intersection(state),
             'The original card must use its own qualified validation source')
    else:
        prior = state.get('priorNativeRound', {})
        qualification = state.get('additiveC2', {}).get('qualification', {})
        need(validation_manifest == manifest_sha
             and prior.get('validationRecordID') == p.additive.VALIDATION_ID
             and prior.get('validationSequence') == p.additive.VALIDATION_SEQUENCE
             and prior.get('reviewTerminalSequence') == p.additive.HEAD
             and prior.get('reviewOutcome') == 'terminal-without-review-receipt'
             and prior.get('recorderRefusalSHA256') == p.additive.PINS['recorderRefusal']
             and qualification.get('sourceManifestSHA256') == env['manifest'].get('additiveC2ManifestSHA256')
             and b.digest(qualification.get('sourceManifestSHA256')),
             'The additive card must preserve its exact prior refusal and qualified source')
        identity = tuple(state.get(key) for key in ('hostRun', 'hostJob', 'hostAttempt'))
        prior_identity = tuple(p.additive.HOST[key] for key in ('runID', 'jobID', 'attempt'))
        if card == p.additive.CARD:
            need(identity == prior_identity and 'closedExecutorRound' not in state,
                 'The historical additive card belongs to its original executor')
        else:
            closed = state.get('closedExecutorRound', {})
            need(identity[0] not in (b.SOURCE_HOST['runID'], b.HISTORICAL_EXECUTION_HOST['runID'])
                 and 'credentialRenewal' not in state
                 and closed.get('executionHost') == b.HISTORICAL_EXECUTION_HOST
                 and closed.get('historicalOnly') is True
                 and closed.get('terminalPrefix', {}).get('throughSequence') == b.HISTORICAL_EXECUTION_BASELINE
                 and state.get('historicalExecutionCheckpoint', {}).get('checkpointSourceHost')
                    == b.HISTORICAL_EXECUTION_HOST
                 and state.get('historicalExecutionCheckpoint', {}).get('historicalOnly') is True
                 and state.get('sharedSealedAncestor', {}).get('throughSequence') == b.BASELINE,
                 'The successor card must retain the closed executor as a separate historical branch')
    need(state.get('intentSHA256') == c.INTENT_SHA
         and state.get('frozenTestSHA256') == c.FIXED_ASSETS['frozenN'],
         'Exact original worker intent and frozen N required')
    if state.get('macExecution') is not None:
        need('campaign' in env and env['campaign'].get('macExecution') is not None
             and state['macExecution'] == env['campaign']['macExecution'],
             'Mac execution-state asset map differs from the qualified campaign')
        env['macCampaign'].check_execution_state(state['macExecution'],
            env['campaign']['restoration']['executionHost'], manifest_sha)
        need(not {'hostRun', 'hostJob', 'hostAttempt'} & set(state),
             'Mac execution cannot invent Actions host identifiers')
    else:
        for key in ('hostRun', 'hostJob', 'hostAttempt'):
            need(type(state.get(key)) is int and state[key] > 0, 'Actual current host identity required')
    for key in ('workCardHash', 'contextHash', 'revisionHash', 'campaignSHA256'):
        need(b.digest(state.get(key)), 'Current authority hash required: ' + key)
    return state

def phase_directory(prepared, env):
    return Path(ROUND_DIRECTORY) / env['prepare'].phase_dir(prepared)


def active_review_path(state, env):
    return str(phase_directory(dict(phase='review', state=state), env) / 'active-review.json')


def reconstruct(bundle, env, manifest_sha):
    """Reconstruct the archived plan and the two live native admissions."""
    need(isinstance(bundle, dict) and set(bundle) == {'schema', 'authority', 'qualification', 'phaseAttempts'}
         and bundle['schema'] == BUNDLE_SCHEMA, 'Complete current Handoff authority bundle required')
    qualified = source_qualification(bundle['qualification'], env, manifest_sha)
    authority_raw = b.unpack(bundle['authority']); value = b.parsed(authority_raw)
    need(authority_raw == encoded(value), 'Canonical actual authority export required')
    campaign_raw = b.unpack(value['sources']['campaign'])
    native_env = env.get('handoffCampaignEnvironment', env)
    campaign = native_env['prepare'].campaign(campaign_raw, native_env)
    need(campaign['descriptor'] == value['campaign'], 'Qualified campaign differs from the authority export')
    # The qualified plan binder closes over the native factory environment.
    native_env['campaign'] = env['campaign'] = campaign
    env['prepare'].check_authority(value, manifest_sha, env)
    need(value['readyForPresentation'] is True and value['result']['state'] == 'actual-approve'
         and value['result']['review']['data']['verdict'] == 'APPROVE'
         and value['historicalR14PlanC6ValidationReusedAsCurrent'] is False,
         'Fresh actual new-host Standard APPROVE is required')
    state = checked_current_state(value['state'], env, manifest_sha)
    need(state['r15SourceManifestSHA256'] == value['validationSourceManifestSHA256'],
         'The state must retain its actual validation admission source')
    host = value['executionHost']
    control_proof = b.parsed(b.unpack(state['controlAddendum'])) if 'controlAddendum' in state else None
    if host.get('kind') == 'mac-local':
        need('macExecution' in state and 'macExecution' in campaign
             and state['macExecution'] == campaign['macExecution'],
             'Mac authority must carry its exact execution-state asset map')
        env['macCampaign'].check_execution_state(state['macExecution'], host, manifest_sha)
        need(not {'hostRun', 'hostJob', 'hostAttempt'} & set(state),
             'Mac execution cannot invent Actions host identifiers')
    else:
        need(all(state[key] == host[name] for key, name in (
             ('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt'))),
             'Current state and execution host differ')
    archived = campaign['archivedPlan']
    plan_origin = (env['macControl'].check(b.unpack(state['controlAddendum']), env)['planCurrentOrigin']
                   if control_proof and host.get('kind') == 'mac-local'
                   else host if control_proof else b.PLAN_SOURCE_HOST)
    need(value['checkpointSourceHost'] == value['historicalNativeProofHost'] == b.SOURCE_HOST
         and value['planCurrentOrigin'] == state['planCurrentOrigin'] == plan_origin
         and value['c6ValidationReviewHost'] == host and host not in (b.SOURCE_HOST, b.HISTORICAL_EXECUTION_HOST)
         and value['archivedObserverStderrSHA256'] == archived['observerStderrSHA256'],
         'Archived plan provenance and current C6/VALID/review executor must match their sources')
    additive = env['prepare'].additive
    proof = campaign['restoration']
    need(state['workCardID'] == additive.SUCCESSOR_CARD
         and b.checkpoint_lineage(value) == b.checkpoint_lineage(state) == b.checkpoint_lineage(proof)
         and value['closedExecutorRound'] == state['closedExecutorRound'] == proof['closedExecutorRound']
         and proof['activeSourceCheckpoint'] == proof['checkpoint']
         and proof['historicalExecutionCheckpoint']['terminalPrefix'] == proof['closedExecutorRound']['terminalPrefix']
         and proof['historicalExecutionCheckpoint']['historicalOnly'] is True,
         'Current Handoff requires the restored active branch and the exact sealed historical sibling')
    review_raw = b.unpack(value['sources']['reviewPreparation'])
    review_observed_raw = b.unpack(value['sources']['reviewObservation'])
    review = b.parsed(review_raw); review_observed = b.parsed(review_observed_raw)
    validation_raw = b.unpack(review['sources']['validationPreparation'])
    validation_observed_raw = b.unpack(review['sources']['validationObservation'])
    validation = b.parsed(validation_raw); validation_observed = b.parsed(validation_observed_raw)
    need(validation['state'] == review['state'] == state
         and validation['input']['workCardID'] == review['activeReview']['workCardID'] == state['workCardID']
         and ('additiveRound' in validation['sources']) == (state['workCardID'] in (additive.CARD, additive.SUCCESSOR_CARD)),
         'Current Handoff must bind exactly the approved work card and its validation lineage')
    plan_raw = b.unpack(validation['sources']['planPreparation'])
    plan_observed_raw = b.unpack(validation['sources']['planObservation'])
    plan = b.parsed(plan_raw); plan_observed = b.parsed(plan_observed_raw)
    env['prepare'].checked_observation(plan, plan_observed, env)
    preparations = {'validation': validation, 'review': review}
    preparation_raws = {'validation': validation_raw, 'review': review_raw}
    observations = {'validation': validation_observed, 'review': review_observed}
    need(set(bundle['phaseAttempts']) == set(CURRENT_PHASES), 'Only current VALID and review attempts are required')
    baseline = proof['terminalPrefix']
    plan_prefix = b.parsed(b.unpack(control_proof['originalPrefix'])) if control_proof else plan_observed['eventPrefix']
    need(baseline == proof['sharedSealedAncestor'] == plan_prefix,
         'The current restored prefix must end at the exact common sealed ancestor')
    attempts = {}
    for phase in CURRENT_PHASES:
        prepared = preparations[phase]; observed = observations[phase]
        attempt_raw = b.unpack(bundle['phaseAttempts'][phase]); attempt = b.parsed(attempt_raw)
        need(attempt_raw == encoded(attempt) and attempt.get('schema') == 'sol-native-recovery-attempt-r15'
             and attempt.get('phase') == phase and attempt.get('state') == 'attempted'
             and attempt.get('executionHost') == host and attempt.get('sourceManifestSHA256') == prepared['sourceManifestSHA256']
             and attempt.get('checkpointSourceHost') == attempt.get('historicalNativeProofHost') == b.SOURCE_HOST
             and attempt.get('campaignSHA256') == value['campaign']['sha256']
             and attempt.get('beforeSequence') == prepared['expectedSequence']
             and attempt.get('preparationSHA256') == sha(preparation_raws[phase])
             and attempt.get('requestSHA256') == prepared['request']['sha256'] == observed.get('requestSHA256')
             and attempt.get('inputSHA256') == sha(encoded(prepared['input']))
             and observed.get('attemptSHA256') == sha(attempt_raw)
             and attempt.get('automaticRetryAllowed') is False and b.digest(attempt.get('inspectionSHA256')),
             'Actual new phase attempt/preparation/observation differs: ' + phase)
        need(attempt['baselinePrefix'] == attempt['before']['baselinePrefix']
             == observed['guard']['baselinePrefix'] == baseline
             and baseline.get('throughSequence') == b.BASELINE and baseline.get('eventCount') == b.BASELINE + 1
             and b.digest(baseline.get('rawEventsSHA256')), 'Restored full native prefix differs: ' + phase)
        attempts[phase] = attempt
    c = env['contract']
    valid = c.bind_validation(validation, validation_observed, env['nativeModules']['generate_native_finish_v11'].CHECKS)
    plan_record = (b.parsed(b.unpack(control_proof['plan'])) if control_proof else
                   c.one([e for e in plan_observed['events'] if e['id'] == state['planRevisionID']], 'one restored plan record'))
    context_record = (b.parsed(b.unpack(control_proof['context'])) if control_proof else
                      c.one([e for e in plan_observed['events'] if e['id'] == state['contextRecordID']], 'one restored CURRENT record'))
    need(plan_record['id'] == state['planRevisionID'] and context_record['id'] == state['contextRecordID'],
         'Actual active plan and CURRENT records differ')
    records = {'native-plan.json': plan_record, 'native-context.json': context_record,
        'native-validation.json': valid['record'], 'native-review.json': value['result']['review']}
    need(records['native-validation.json']['id'] != proof['closedExecutorRound']['validation']['id']
         and records['native-review.json']['id'] != proof['closedExecutorRound']['approvedReview']['id'],
         'Archived VALID or Standard APPROVE cannot supply current Handoff authority')
    original_sources = campaign['history']['plan']['sources']
    current_raws = {'preparation-state.json': encoded(state),
        'work-card.txt': validation['input']['workCard'].encode(),
        'execution-intent.txt': b.unpack(original_sources['originalIntent']),
        'frozen-test.ts': b.unpack(original_sources['frozenN']),
        'active-review.json': encoded(value['activeReview']),
        **{name: encoded(record) for name, record in records.items()}}
    need(sha(current_raws['preparation-state.json']) == value['stateSHA256']
         and sha(current_raws['work-card.txt']) == state['workCardHash']
         and sha(current_raws['execution-intent.txt']) == c.INTENT_SHA
         and sha(current_raws['frozen-test.ts']) == c.FIXED_ASSETS['frozenN'],
         'Current readonly source material does not match authority')
    return {'authority': value, 'authorityRaw': authority_raw, 'qualification': qualified, 'state': state,
        'campaign': campaign, 'campaignRaw': campaign_raw,
        'records': records, 'currentRaws': current_raws, 'plan': plan, 'validation': validation, 'review': review,
        'planPreparationRaw': plan_raw, 'planObservationRaw': plan_observed_raw, 'planObservation': plan_observed,
        'preparations': preparations, 'preparationRaws': preparation_raws, 'observations': observations,
        'attempts': attempts, 'baselinePrefix': baseline,
        'c6': b.parsed(b.unpack(validation['sources']['c6']))}

def validate(bundle, env, manifest_sha):
    bound = reconstruct(bundle, env, manifest_sha); value = bound['authority']
    return {'schema': 'sol-native-handoff-authority-verification-r15',
        'sourceManifestSHA256': manifest_sha, 'qualification': bound['qualification'],
        'bundleSHA256': sha(encoded(bundle)), 'authoritySHA256': sha(bound['authorityRaw']),
        'authorityBytes': len(bound['authorityRaw']), 'stateSHA256': value['stateSHA256'],
        'executionHost': value['executionHost'], 'checkpointSourceHost': value['checkpointSourceHost'],
        'historicalNativeProofHost': value['historicalNativeProofHost'],
        'transportPins': value['transportPins'], 'bindings': value['bindings'],
        'parentTerminalSequence': value['parentTerminalSequence'],
        'activeReviewPath': active_review_path(bound['state'], env),
        'reviewRecordID': bound['records']['native-review.json']['id'],
        'reviewRecordSHA256': sha(encoded(bound['records']['native-review.json'])),
        'campaignSHA256': value['campaign']['sha256'], 'c2Qualification': value['c2Qualification'],
        'historyProof': value['historyProof'], 'restorationProof': value['restorationProof'],
        'coldProof': value['coldProof'],
        'planCurrentOrigin': value['planCurrentOrigin'], 'c6ValidationReviewHost': value['c6ValidationReviewHost'],
        **b.checkpoint_lineage(value), 'closedExecutorRound': value['closedExecutorRound'],
        'archivedPlanReceiptSHA256': value['archivedPlanReceiptSHA256'],
        'archivedObserverStderrSHA256': value['archivedObserverStderrSHA256'],
        'phaseAttemptSHA256': {phase: bundle['phaseAttempts'][phase]['sha256'] for phase in CURRENT_PHASES},
        'nativeInputsCreatedByConsumer': False, 'ownerConsentCreatedByConsumer': False,
        'historicalEvidenceRelabeled': False}

def review_guard(state, pointer_raw, authority, env, manifest_sha):
    checked_current_state(state, env, manifest_sha); pointer = b.parsed(pointer_raw)
    wanted = dict(authority['state'])
    if 'validationRecordID' in state:
        wanted['validationRecordID'] = authority['bindings']['validationRecordID']
    need(state == wanted and pointer_raw == encoded(authority['activeReview'])
         and pointer == authority['activeReview']
         and pointer['validationRecordID'] == authority['bindings']['validationRecordID']
         and pointer['workCardID'] == state['workCardID'] and pointer['workCardHash'] == state['workCardHash'],
         'Actual R15 review pointer differs')
    return {'historicalBackupPath': b.ROOT + '/operator/active-review.json',
        'current': {'path': active_review_path(state, env),
                    'bytes': len(pointer_raw), 'sha256': sha(pointer_raw), 'mode': 0o600},
        'expectedValue': pointer, 'validationID': pointer['validationRecordID'],
        'contextRecordID': state['contextRecordID'], 'contextHash': state['contextHash'],
        'historicalPointerRewritten': False}

def report_readback(state, observed, bundle, env, manifest_sha):
    bound = reconstruct(bundle, env, manifest_sha); wanted = dict(bound['state'])
    if 'validationRecordID' in state:
        wanted['validationRecordID'] = bound['authority']['bindings']['validationRecordID']
    need(state == wanted and observed['executionHost'] == bound['authority']['executionHost']
         and observed['sourceStateSHA256'] == bound['authority']['stateSHA256'],
         'Evidence report differs from actual current authority/guard')
    c6 = bound['c6']; raw = b.unpack(c6['readback'])
    return {'schema': 'sol-native-handoff-evidence-readback-r15',
        'executionHost': bound['authority']['executionHost'],
        'checkpointSourceHost': b.SOURCE_HOST, 'historicalNativeProofHost': b.SOURCE_HOST,
        'sourceStateSHA256': bound['authority']['stateSHA256'], 'r15AuthoritySHA256': sha(bound['authorityRaw']),
        'nativeRoundQualification': bound['qualification'],
        'currentC6': {'readbackSHA256': sha(raw), 'readbackBytes': len(raw), 'readback': json.loads(raw),
                      'bindings': c6['bindings'], 'sourceManifestSHA256': c6['sourceManifestSHA256'],
                      'c6Reexecuted': False},
        'historyProof': bound['authority']['historyProof'], 'c2Qualification': bound['authority']['c2Qualification'],
        'liveGuard': observed, 'historicalEvidenceRelabeled': False, 'c6Reexecuted': False}

def context_for_bundle(bundle, env, manifest_sha):
    bound = reconstruct(bundle, env, manifest_sha)
    campaign = bound['campaign']; proof = campaign['restoration']
    if proof['executionHost'].get('kind') == 'mac-local':
        sources = campaign['macSources']['values']
        execution = campaign['macExecution']
        values = {'binding': sources['binding'], 'mapping': sources['mapping'],
                  'restoration': sources['restoration'], 'inventory': sources['inventory'],
                  'facts': sources['facts'], 'macExecution': execution,
                  'hashes': {key: proof['transportPins'][key] for key in
                      ('bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256')},
                  'restorationProof': proof, 'coldGateSHA256': campaign['cold']['gateSHA256'],
                  'helper': env['restore']}
        return values
    raw = b.parsed(b.unpack(campaign['bundle']['restoration']))
    values = {name: b.parsed(b.unpack(raw['assets'][name])) for name in ('binding', 'mapping', 'restoration', 'inventory', 'facts')}
    values.update(hashes={key: proof['transportPins'][key] for key in
        ('bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256')},
        restorationProof=proof, coldGateSHA256=campaign['cold']['gateSHA256'], helper=env['restore'])
    return values

def verify_c6_files(bound, reader):
    state = bound['state']
    delivery = state['c6EvidenceDelivery']; readable = state['c6ReadableEvidence']
    manifest = delivery['manifest']; manifest_file = delivery['manifestFile']
    need(manifest['readbackSHA256'] == state['c6ReadbackSHA256']
         and manifest_file['sha256'] == state['c6StageManifestSHA256']
         and manifest_file['path'] == state['c6StageManifestPath'], 'Current C6 physical delivery differs')
    rows = manifest['files'] + [manifest_file] + readable['files']
    need(len(rows) == 9 and len({item['path'] for item in rows}) == 9, 'Current C6 physical roster differs')
    for item in rows:
        path = Path(item['path'])
        need(str(path.parent) == b.ROOT + '/data/orchestra/tool-output'
             and path.name == item['file'], 'Current C6 file is outside its reviewed directory')
        raw = reader(path, mode=0o400)
        need(len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'Actual current C6 file changed')
    return {'schema': 'sol-native-handoff-current-c6-files-r15', 'members': 9,
            'readbackSHA256': state['c6ReadbackSHA256'], 'files': rows, 'c6Reexecuted': False}

def predispatch_control_tasks(current_events, control):
    authorized = [event for event in b.parsed(b.unpack(control['parentEvents']))
                  if event['type'] == 'session.next.tool.called.1'
                  and event['data'].get('tool') in ('task', 'Task')]
    actual = [event for event in current_events if event['type'] == 'session.next.tool.called.1'
              and event['data'].get('tool') in ('task', 'Task')]
    need(len(authorized) == 1 and actual == authorized,
         'Before dispatch only the verified completed Archie authoring Task is permitted')


def native_preservation(db, context, payload, bound, env, modules, *, pre_dispatch=None):
    """Only the restored prefixes plus captured new authority; Task is separately checked."""
    g = env['guard']; value = bound['authority']; state = bound['state']
    mac = bound['authority']['executionHost'].get('kind') == 'mac-local'
    if mac:
        observation = env['macHost'].observe(context['binding'],
            accepted_case=payload.get('r15AcceptedCase'))
        need(observation['executionHost'] == bound['authority']['executionHost']
             and observation['preservedPrefixes'] == context['macObservation']['preservedPrefixes'],
             'Current Mac host or preserved native prefixes changed')
        env['macHost'].check_pair(context['macObservation'], observation)
        preserved = observation['preservedPrefixes']
    else:
        preserved = env['restore'].verify_preserved_prefixes(db, context['binding'])
    if 'continuationWindow' in state:
        env['continuationWindow'].check_state(state, env)
        need(env['captureContinuationState']() == state['continuationWindow'],
             'Handoff continuation authorization, credential or watcher staging changed')
        env['continuationReviewer'].verify(state, env)
    need(g.prefix(db, b.BASELINE) == bound['baselinePrefix'], 'Full restored native prefix/seals changed')
    plan_dir = Path(ROUND_DIRECTORY) / 'plan'
    control = b.parsed(b.unpack(state['controlAddendum'])) if 'controlAddendum' in state else None
    control_watcher = None
    mac_control = None
    if control:
        need(env.get('controlInstalled') is True, 'Installed qualified control source required for live Handoff')
        if mac:
            control_raw = b.unpack(state['controlAddendum'])
            mac_control = env['macControl'].check(control_raw, env)
            live_control = env['macControl'].live(control_raw, env, expected_sequence=observation['parentHead'], idle=False)
            need(mac_control['proofSHA256'] == b.sha(control_raw)
                 and live_control['proofSHA256'] == b.sha(control_raw)
                 and mac_control['executionHost'] == live_control['executionHost'] == value['executionHost'],
                 'Actual Mac control continuation or host changed')
            control_watcher = {'schema': 'sol-mac-control-custody-readback-r15',
                'before': context['macObservation']['lease'], 'after': observation['lease'],
                'snapshotCompletedMonotonicNS': observation['observedMonotonicNS']}
        else:
            proposal = b.parsed(b.unpack(control['proposal'])); binding = proposal['binding']
            need(binding['sourceDirectory'] == str(env['controlSource']['directory']), 'Installed control source location differs')
            control_watcher = env['controlGuard'].verify(types.SimpleNamespace(
                source_directory=binding['sourceDirectory'], source_manifest_sha256=binding['sourceManifestSHA256'],
                baseline=control['baseline']['path'], baseline_sha256=control['baseline']['sha256'],
                baseline_bytes=control['baseline']['bytes'], watch_state=binding['watchState'], phase='wp0', worktree=b.CASE))
            need(type(control_watcher) is dict and set(control_watcher) == {'before', 'after', 'snapshotCompletedMonotonicNS'},
                 'Actual Handoff control watcher progress required')
        if not mac:
            need(bound['planObservationRaw'] == b.unpack(state['controlAddendum']), 'Exact new control proof required')
        if not mac:
            env['controlAddendum'].check_live_records(db, b.parsed(b.unpack(control['parentEvents'])),
                b.parsed(b.unpack(control['childEvents'])), bound['records']['native-plan.json'],
                bound['records']['native-context.json'], b.parsed(b.unpack(control['originalPrefix'])),
                b.parsed(b.unpack(control['currentPrefix'])), g)
        if not mac:
            catalog = b.parsed(b.unpack(control['catalog']))
            need(g.prefix(db, catalog['beforeSequence']) == catalog['beforePrefix']
                 and g.regular(Path(b.ROOT) / 'operator/native-control-addendum-r15/catalog/attempt.json', mode=0o600)
                     == b.unpack(catalog['attempt']), 'Actual control catalog attempt or prefix changed')
    else:
        need(g.regular(plan_dir / 'prepared.json', mode=0o600) == bound['planPreparationRaw']
             and g.regular(plan_dir / 'source-readback.json', mode=0o600) == bound['planObservationRaw'],
             'The current executor must retain the exact restored plan and CURRENT readback')
        need(not any(os.path.lexists(plan_dir / name) for name in ('attempt.json', 'response.json')),
             'The restored plan has no current admission')
        g.check_observation_records(db, bound['planObservation'])
    if 'additiveRound' in bound['validation']['sources']:
        g.verify_additive_history(bound['validation'], bound['campaign']['restoration'])
    for phase in CURRENT_PHASES:
        prepared = bound['preparations'][phase]
        folder = phase_directory(prepared, env)
        need(g.regular(folder / 'prepared.json', mode=0o600) == bound['preparationRaws'][phase]
             and g.regular(folder / 'input.json', mode=0o600) == encoded(prepared['input'])
             and g.regular(folder / 'request.json', mode=0o600) == b.unpack(prepared['request'])
             and g.regular(folder / 'attempt.json', mode=0o600) == b.unpack(payload['r15Authority']['phaseAttempts'][phase]),
             'Immutable current native phase evidence changed: ' + phase)
        g.check_observation_records(db, bound['observations'][phase])
    c6_path = (Path(b.ROOT) / 'operator/native-control-addendum-r15/c6/response.json'
               if control else Path(ROUND_DIRECTORY) / 'c6/response.json')
    need(g.regular(c6_path, mode=0o600) ==
         b.unpack(bound['validation']['sources']['c6']), 'Actual new-host C6 changed')
    if control and not mac:
        c6 = b.parsed(b.unpack(bound['validation']['sources']['c6']))
        env['controlAddendum'].verify_control_reviewer_live(c6['controlReviewerDelivery'],
                                                            b.unpack(state['controlAddendum']), env)
    if control and mac:
        c6 = b.parsed(b.unpack(bound['validation']['sources']['c6']))
        env['macControl'].verify_reviewer_live(b.unpack(state['controlAddendum']),
            c6['controlReviewerDelivery'], context['binding'], modules)
    for name in ('native-plan.json', 'native-context.json', 'native-validation.json'):
        event = bound['records'][name]
        latest = db.execute('SELECT id FROM event WHERE aggregate_id=? AND type=? ORDER BY seq DESC LIMIT 1',
                            (b.SID, event['type'])).fetchone()
        need(latest == (event['id'],), 'Current native authority superseded: ' + name)
    event_baseline = mac_control['macBaselinePrefix']['throughSequence'] if mac else b.BASELINE
    current_events = g.events_after(db, event_baseline)
    if control:
        permitted = [event for event in b.parsed(b.unpack(control['parentEvents']))
                     if event['type'] == 'session.next.tool.called.1'
                     and event['data'].get('tool') in ('maestro_record_plan_revision', 'maestro_record_context')]
        actual = [event for event in current_events if event['type'] == 'session.next.tool.called.1'
                  and event['data'].get('tool') in ('maestro_record_plan_revision', 'maestro_record_context')]
        need(actual == permitted, 'Only the exact verified control plan and CURRENT calls are allowed')
        if pre_dispatch is True or (pre_dispatch is None and payload.get('firstDispatch') is None):
            predispatch_control_tasks(current_events, control)
    else:
        need(not any(event['type'] == 'session.next.tool.called.1'
                 and event['data'].get('tool') in ('maestro_record_plan_revision', 'maestro_record_context')
                 for event in current_events), 'The successor cannot admit a replacement plan or CURRENT')
    reviews = [event for event in current_events
               if event['type'].startswith('maestro.review.received.')
               and event['data'].get('validationRecordID') == value['bindings']['validationRecordID']
               and event['data'].get('stage', 'plan') == 'plan']
    need(reviews == [bound['records']['native-review.json']], 'Fresh plan review is no longer unique')
    pointer = g.regular(active_review_path(state, env), mode=0o600)
    review = review_guard(state, pointer, value, env, value['sourceManifestSHA256'])
    if payload.get('activeReviewGuard') is not None:
        need(payload['activeReviewGuard'] == review, 'Prepared current pointer differs')
    for saved in payload.get('records', {}).values():
        g.native_record(db, saved)
    need(db.execute('SELECT project_id,parent_id,directory FROM session WHERE id=?', (b.SID,)).fetchone()
         == (b.PROJECT, None, b.CASE), 'Original parent placement changed')
    head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (b.SID,)).fetchone()[0]
    need(type(head) is int and head >= value['parentTerminalSequence']
         and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (b.SID,)).fetchone() == (head,),
         'Current native head regressed or projection differs')
    links = None
    if payload.get('firstDispatch') is not None:
        dispatch = payload['firstDispatch']
        need(head >= dispatch['parentHead'], 'Native parent regressed behind dispatch')
        links = env['handoffGuardLegacy'].verify_dispatch_links(db, dispatch, modules)
    return {'schema': 'sol-native-handoff-preserved-authority-r15',
        'restoredNativePrefixes': preserved, 'baselinePrefix': bound['baselinePrefix'],
        'currentPlanRevisionID': state['planRevisionID'], 'planCurrentOrigin': value['planCurrentOrigin'],
        'validationRecordID': value['bindings']['validationRecordID'],
        'currentReviewRecordID': bound['records']['native-review.json']['id'],
        'r15AuthoritySHA256': sha(bound['authorityRaw']), 'firstDispatchLinks': links,
        'historicalFixFirstSHA256': value['historicalFixFirstSHA256'],
        **({'controlWatcher': control_watcher} if control else {})}

def guard(context, modules, files, payload, env, manifest_sha, *,
          post_task, require_idle=False, require_terminal=False, expected_head=None, verify_staged=True,
          readback_only=False, accepted_case=None):
    mac = bool(os.environ.get('ORCHESTRA_SOL_MAC_BINDING'))
    need((sys.platform == 'darwin' and mac) or (sys.platform.startswith('linux') and not mac),
         'Actual qualified Mac host or Actions Linux required')
    need(all(type(x) is bool for x in (post_task, require_idle, require_terminal, verify_staged, readback_only)),
         'Explicit Handoff boundary policy required')
    bound = reconstruct(payload['r15Authority'], env, manifest_sha)
    env['campaign'] = bound['campaign']
    proof = bound['campaign']['restoration']; state = bound['state']; g = env['guard']
    need(context['restorationProof'] == proof and context['mapping']['executionHost'] == proof['executionHost']
         and dict(context['hashes']) == {key: proof['transportPins'][key] for key in
             ('bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256')},
         'Current installed transport differs from current authority')
    supplied = payload.get('executionState') or payload.get('state')
    wanted = dict(state)
    if supplied is not None and 'validationRecordID' in supplied:
        wanted['validationRecordID'] = bound['authority']['bindings']['validationRecordID']
    need(supplied == wanted, 'Operation state differs from fresh reconstructed authority')
    phase = payload.get('r15OperationPhase')
    need(phase in PHASES, 'Explicit Handoff operation phase required')
    require_valid = not readback_only and not post_task and phase in ('presentation-inspect', 'presentation-apply', 'owner-inspect',
                              'owner-apply', 'fallback-inspect', 'fallback-apply')
    renewal = state.get('credentialRenewal')
    if mac:
        binding = context['binding']
        current_binding = env['macHost'].read_binding(os.environ['ORCHESTRA_SOL_MAC_BINDING'],
                                                      os.environ.get('ORCHESTRA_SOL_MAC_BINDING_SHA256'))
        need(current_binding == binding, 'Owner Mac binding changed since campaign preparation')
        need(binding['executionHost'] == proof['executionHost']
             and state['macExecution'] == bound['campaign']['macExecution'],
             'Mac execution binding differs from fresh authority')
        observation = env['macHost'].observe(binding, expected_sequence=expected_head, idle=require_idle,
                                             accepted_case=accepted_case)
        context['macObservation'] = observation
        credential = observation['credentialCurrent']
        lineage = b.parsed(b.unpack(state['macExecution']['runtimeLineage']))
        native_binary = lineage.get('nativeBinary')
        need(isinstance(native_binary, dict) and native_binary.get('path')
             and b.digest(native_binary.get('sha256')), 'Qualified Mac runtime binary lineage required')
        current = {'executionHost': observation['executionHost'], 'gateSHA256': credential['gateSHA256'],
            'process': {'pid': observation['executionHost']['runtimePID'],
                        'startTime': observation['executionHost']['runtimeStartedAt'],
                        'executableSHA256': native_binary['sha256']},
            'nativeBinary': native_binary, 'custody': observation['lease'],
            'credentialEvidence': observation['credentialEvidence']}
    else:
        current, credential = g.current_credential(bound['campaign'], env, require_valid=require_valid,
                                                   **({'renewal': renewal} if renewal is not None else {}))
    need(current['executionHost'] == proof['executionHost']
         and current['gateSHA256'] == context['coldGateSHA256'], 'Current credential/custody host differs')
    if post_task and not mac:
        filesystem = env['restore'].verify_protected_cohort(context['binding'])
        need(filesystem['excludedCurrentTaskPaths'] == POST_EXCLUSIONS,
             'Post-Task filesystem exclusions must be exactly index plus the two approved writes')
        git = env['handoffGuardLegacy'].held_git(modules['held_candidate_v11'], files)
        case = env['handoffGuardLegacy'].post_case(context, git)
        restoration = {'proof': proof, 'postTaskProtectedCohort': filesystem,
                       'preTaskCleanCaseClaimed': False}
    elif not post_task:
        if mac:
            restoration = {'proof': proof, 'macObservation': observation, 'preTaskCleanCaseClaimed': True}
            case = {'filesystem': observation['filesystem'], 'parentPrefix': observation['parentPrefix'],
                    'parentHead': observation['parentHead']}
            filesystem = {'preTaskCurrentRestoration': restoration, 'excludedCurrentTaskPaths': []}
            modules['permissions_v11'].new_arm_absent(modules['continuation_r11'])
        else:
            if 'controlAddendum' in state:
                helper = env['restore']
                fresh = helper.load_context(Path(b.ROOT) / 'operator/transport-r15', proof['transportPins'])
                need(fresh['proof'] == proof and fresh['binding'] == context['binding'],
                     'Current control transport and restored host differ')
                helper._filesystem.host_readback(helper, fresh['binding'])
                with g.database() as db:
                    boundary = helper.verify_preserved_prefixes(db, fresh['binding'])
                restoration = {'proof': fresh['proof'], 'currentState': helper.state(fresh['binding'], False),
                               'filesystem': helper.verify_cohort_files(fresh['binding']), 'nativeBoundary': boundary}
            else:
                restoration = g.verified_restoration(context, env, idle=require_idle)
            need(restoration['proof'] == proof, 'Current pre-Task restoration differs')
            case = restoration['currentState']
            filesystem = {'preTaskCurrentRestoration': restoration, 'excludedCurrentTaskPaths': []}
            modules['permissions_v11'].new_arm_absent(modules['continuation_r11'])
    else:
        accepted_case = payload.get('r15AcceptedCase') if mac else None
        observation = env['macHost'].observe(context['binding'], idle=False, accepted_case=accepted_case)
        restoration = {'proof': proof, 'macObservation': observation, 'preTaskCleanCaseClaimed': False}
        case = {'filesystem': observation['filesystem'], 'parentPrefix': observation['parentPrefix'],
                'parentHead': observation['parentHead']}
        filesystem = {'postTaskCurrentObservation': restoration,
                      'excludedCurrentTaskPaths': sorted([str(Path(b.CASE) / '.git/index'),
                          *(str(Path(b.CASE) / path) for path in WRITE_PATHS)])}
    pointer = g.regular(active_review_path(state, env), mode=0o600)
    review_guard(state, pointer, bound['authority'], env, manifest_sha)
    validation = bound['validation']
    for name in ('preparation-state.json', 'work-card.txt'):
        need(g.regular(phase_directory(validation, env) / name, mode=0o600) == bound['currentRaws'][name],
             'Current native validation source changed: ' + name)
    if 'additiveRound' in validation['sources']:
        env['prepare'].additive.stage_reviewer_files(validation, env, create=False)
    if verify_staged:
        for name, expected in dict(bound['currentRaws'],
                                   **{'r15-authority-bundle.json': encoded(payload['r15Authority'])}).items():
            need(g.regular(Path(CURRENT_SOURCE_DIRECTORY) / name, mode=0o400) == expected,
                 'Current readonly handoff source changed: ' + name)
    c6_files = verify_c6_files(bound, g.regular)
    with g.database() as db:
        preservation = native_preservation(db, context, payload, bound, env, modules, pre_dispatch=not post_task)
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (b.SID,)).fetchone()[0]
        if expected_head is not None:
            need(type(expected_head) is int and head == expected_head, 'Explicit current parent head changed')
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        need(db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
             and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,),
             'Native scheduler active')
        if require_idle:
            need(pending == 0, 'Native input is pending')
        if require_terminal:
            need(b.native_terminal(g.parent_tail(db, head)), 'Actual parent stop required')
    q = modules['continuation_r11']; active = q.get_data('/api/session/active')
    if require_idle:
        need(active == {}, 'Native runtime is active')
    info = q.get_data('/api/session/' + b.SID)
    need(info.get('id') == b.SID and info.get('projectID') == b.PROJECT and info.get('parentID') is None
         and info.get('agent') == 'maestro' and info.get('location', {}).get('directory') == b.CASE,
         'Actual native Session placement differs')
    need(q.get_data('/api/session/' + b.SID + '/permission-rules') == proof['currentPolicy']['rules'],
         'Actual thirteen permission rules differ')
    return {'schema': 'sol-native-handoff-phase-readback-r15', 'executionHost': proof['executionHost'],
        'checkpointSourceHost': b.SOURCE_HOST, 'historicalNativeProofHost': b.SOURCE_HOST,
        'sourceStateSHA256': bound['authority']['stateSHA256'], 'r15AuthoritySHA256': sha(bound['authorityRaw']),
        'coldGateSHA256': credential['gateSHA256'], 'contextHashes': proof['transportPins'],
        'nativePreservation': preservation, 'filesystem': filesystem, 'case': case,
        'runtime': {'process': current['process'], 'nativeBinary': current['nativeBinary'],
                    'executionHost': current['executionHost'], 'custody': current['custody']},
        'credential': credential, 'currentRestoration': restoration, 'currentC6Files': c6_files,
        'parentHead': head, 'postTask': post_task, 'idleRequired': require_idle,
        'terminalRequired': require_terminal, 'nativeAuthorityCreated': False,
        'historicalEvidenceRelabeled': False}

def isolated_module(name, source, imports):
    module = types.ModuleType(name); module.__file__ = '<r15-composition/' + name + '.py>'
    original_import = builtins.__import__
    def importing(key, globals=None, locals=None, fromlist=(), level=0):
        if level == 0 and key in imports:
            return imports[key]
        return original_import(key, globals, locals, fromlist, level)
    module.__dict__['__builtins__'] = dict(vars(builtins), __import__=importing)
    exec(compile(source, module.__file__, 'exec'), module.__dict__)
    module.__r15_composition_sha256__ = sha(source.encode() if isinstance(source, str) else source)
    return module

def rename_current(source):
    """Only new-composition identifiers; never edit a historical module or native record."""
    for old, new in (('r14Authority', 'r15Authority'), ('r14OperationPhase', 'r15OperationPhase'),
                     ('r14SourceFiles', 'r15SourceFiles'), ('r13Provenance', 'r15Provenance'),
                     ('r14-authority-bundle.json', 'r15-authority-bundle.json'),
                     ('sol-native-presentation-prepared-r14', 'sol-native-presentation-prepared-r15'),
                     ('sol-delegated-owner-r14-prepared-v1', 'sol-delegated-owner-r15-prepared-v1'),
                     ('sol-native-handoff-operation-r14', 'sol-native-handoff-operation-r15'),
                     ('sol-native-handoff-source-staging-r14', 'sol-native-handoff-source-staging-r15')):
        source = source.replace(old, new)
    return source

PRELUDE = r'''
_v11_q = _r13_modules['continuation_r11']
_r14_authority = _r13_modules['handoff_authority_r14']
_r14_source = _r13_modules['handoff_source_r14']
HOST = _r13_context['mapping']['executionHost']
_r13_last_guard = None
def _r13_run_guard(post_task, idle=False, terminal=False, expected=None, accepted_case=None):
    global _r13_last_guard
    _r13_last_guard = _r13_guard.guard(_r13_context, _r13_cold, _r13_modules, _r13_files, payload,
        post_task=post_task, require_idle=idle, require_terminal=terminal, expected_head=expected,
        accepted_case=accepted_case)
    need(_r13_last_guard['coldGateSHA256'] == payload['r15Provenance']['coldGateSHA256'],
         'Actual new COLD gate changed')
    return _r13_last_guard
def v11_preflight():
    return _r13_run_guard(False, True, True, payload['expectedSequence'])
def v11_postflight(accepted_case=None):
    return _r13_run_guard(True, True, False, payload['expectedSequence'], accepted_case)
def r13_native_preservation(db):
    return _r13_guard.native_preservation(db, _r13_context, _r13_modules, payload,
        payload.get('executionState') or payload['state'], _r13_files)
def r13_historical_files():
    return _r13_guard.preserved_files(_r13_context, True)
def execution_preservation():
    return _r13_run_guard(True)['runtime']['custody']
def _r13_check_h3_hosts(state):
    bound = _r14_authority.reconstruct(payload['r15Authority'], _r13_files, _r13_modules)
    wanted = dict(bound['state'], validationRecordID=bound['authority']['bindings']['validationRecordID'])
    need(state == wanted and HOST == bound['authority']['executionHost'], 'Actual R15 H3 authority differs')
    if HOST.get('kind') == 'mac-local':
        need(not {'runID', 'jobID', 'attempt'} & set(payload),
             'Mac H3 cannot claim Actions transport identifiers')
    else:
        need(all(payload[name] == HOST[name] for name in ('runID', 'jobID', 'attempt')),
             'Actual H3 transport differs')
def v11_held_dispatch_readback(value):
    return _r14_source.checked_held_dispatch(value, payload['state'], payload['firstDispatch'])
def _r15_active_review_path(state):
    return pathlib.Path(_r13_guard.active_review_path(state))
def _r14_native_bun():
    need(_r13_last_guard is not None, 'Fresh current runtime guard required before native reader')
    binary = _r13_last_guard['runtime']['nativeBinary']
    need(binary['sha256'] == _r13_last_guard['runtime']['process']['executableSHA256'],
         'Actual native reader binary differs from current serve')
    return binary['path']
def _r14_verify_staged_presentation():
    directory = pathlib.Path(_r14_authority.CURRENT_SOURCE_DIRECTORY)
    for name, encoded in payload['files'].items():
        raw, mode = _v11_q.regular(directory / name, 128 * 1024 * 1024)
        need(raw == base64.b64decode(encoded, validate=True) and mode == 0o400,
             'Actual staged current presentation bytes differ: ' + name)
def _r14_save_result(path, value):
    raw = _r14_authority.encoded(value)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
def report_readback(state):
    post = payload.get('r15OperationPhase') in ('dispatch-observe', 'held-observe')
    observed = _r13_run_guard(post, not post, not post, None if post else payload['expectedSequence'])
    return _r14_authority.report_readback(state, observed, payload['r15Authority'], _r13_files, _r13_modules)
'''

def presentation_terminal_source(source):
    source = once(source, "    stop = events[-1]\n",
                  "    stop = events[-3] if completed_terminal_compaction(events) else events[-1]\n",
                  "presentation stops before its optional completed compaction")
    return once(source, "'terminalSequence': stop['seq'],",
                "'terminalSequence': stop['seq'], 'settledParentSequence': events[-1]['seq'],",
                "preserve both actual native stop and settled frontier")


def bootstrap_handoff(env, source_manifest_sha, *, handoff_directory=None):
    """Per-instance composition; no historical module globals or sys.modules are changed."""
    need(sha(env['manifestRaw']) == source_manifest_sha, 'Current qualified package must already be loaded')
    directory = Path(handoff_directory or env['directories']['handoff'])
    selected = dict(env['handoffFiles'])
    manifest_raw = selected.pop('source-manifest.json', None)
    if manifest_raw is None:
        manifest_raw = env['external']['handoff'][0]
    qualified_files(selected, manifest_raw)
    files = selected
    operator_sha = sha(env['files']['handoff_bridge_r15.py'])
    environment = dict(env)
    environment['handoffCampaignEnvironment'] = env
    authority = types.SimpleNamespace(
        NAMESPACE=NAMESPACE, CURRENT_SOURCE_DIRECTORY=CURRENT_SOURCE_DIRECTORY,
        ROUND_DIRECTORY=ROUND_DIRECTORY, ACTIVE_REVIEW_PATH=ACTIVE_REVIEW_PATH, BUNDLE_SCHEMA=BUNDLE_SCHEMA,
        encoded=encoded, sha=sha, asset=b.asset, unpack=b.unpack,
        checked_current_state=lambda state: checked_current_state(state, environment, source_manifest_sha),
        reconstruct=lambda bundle, files, modules: reconstruct(bundle, environment, source_manifest_sha),
        validate=lambda bundle, files, modules: validate(bundle, environment, source_manifest_sha),
        review_guard=lambda state, raw, value: review_guard(state, raw, value, environment, source_manifest_sha),
        report_readback=lambda state, observed, bundle, files, modules:
            report_readback(state, observed, bundle, environment, source_manifest_sha))
    imports = {'handoff_authority_r14': authority}
    io_module = isolated_module('handoff_io_r13', files['handoff_io_r13.py'], imports)
    imports['handoff_io_r13'] = io_module
    source_text = files['handoff_source_r13.py'].decode()
    need(source_text.count("'sol-native-scope-recovery-r14-c2'") == 4
         and source_text.count("'sol-recovery-20261202-r14-c2'") == 1, 'Frozen current card/method anchors differ')
    for before, after, label in (
        ("def checked_inputs(raws, state, execution_host):", "def checked_inputs(raws, state, execution_host, work_card_id):",
         "validated work card parameter"),
        ("state['workCardID'] == 'sol-native-scope-recovery-r14-c2'", "state['workCardID'] == work_card_id",
         "check exact validated card on owner input"),
        ("    authority.checked_current_state(state)\n    function = bind_function(adapted_checked_inputs",
         "    work_card_id = authority.checked_current_state(state)['workCardID']\n    function = bind_function(adapted_checked_inputs",
         "resolve work card from validated state"),
        ("return function(raws, state, host)", "return function(raws, state, host, work_card_id)",
         "carry exact validated state card into qualified code"),
        ('"held[\'workCardID\'] == \'sol-native-scope-recovery-r14-c2\'"',
         '"held[\'workCardID\'] == state[\'workCardID\']"', "compare held card to validated state"),
        ("    need(held['workCardID'] == 'sol-native-scope-recovery-r14-c2' and",
         "    authority.checked_current_state(state)\n    need(held['workCardID'] == state['workCardID'] and",
         "bind checked held intent to the exact validated card"),
        ("_HC_CARD = 'sol-native-scope-recovery-r14-c2'", "_HC_CARD = payload['state']['workCardID']",
         "current H3 card from the verified operation"),
        ("'pathlib.Path(' + repr(ACTIVE_REVIEW_R14) + ')'", "'_r15_active_review_path(state)'",
         "current H3 pointer from validated state"),
        ("'sol-recovery-20261202-r14-c2'", repr(b.METHOD), "unchanged method"),
    ):
        source_text = once(source_text, before, after, label)
    source_text = replace_definition(source_text, 'evidence_program', """def evidence_program(modules, host, state, include_c6=True, *, include_historical=None,
                     authority_bundle=None, files=None):
    need(type(include_c6) is bool and (include_historical is None or type(include_historical) is bool),
         'Explicit documentary phase policy required')
    bound = authority.reconstruct(authority_bundle, files, modules)
    wanted = dict(bound['state'])
    if 'validationRecordID' in state:
        wanted['validationRecordID'] = bound['authority']['bindings']['validationRecordID']
    need(state == wanted and host == bound['authority']['executionHost'], 'Current evidence state/host differs')
    # Definitions and immutable runtime/config checks only. The new PRELUDE replaces
    # report_readback and checks the actual new C6; no old live inode/epoch guard runs.
    return modules['native_v11_common'].REMOTE_COMMON
""")
    source = isolated_module('handoff_source_r13', rename_current(source_text), imports)
    verifier = source.literal(files['qualified/verify-native-handoff-v11.py'].decode(), 'REMOTE')
    source.presentation_terminal_readback = presentation_terminal_source(verifier)
    old_handoff_function = source.qualified_handoff_function
    def current_handoff_function(files):
        return presentation_terminal_source(old_handoff_function(files))
    source.qualified_handoff_function = current_handoff_function
    old_owner_remote = source.adapted_owner_remote
    def current_owner_remote(raw):
        value = old_owner_remote(raw)
        value = once(value, "report['terminalSequence'] == expected",
                     "report['settledParentSequence'] == expected", "owner checks the settled native frontier")
        return once(value, "'terminalSequence','renderedSHA256'", "'terminalSequence','settledParentSequence','renderedSHA256'",
                    "owner preserves the exact observed stop and settled frontier")
    source.adapted_owner_remote = current_owner_remote
    imports['handoff_source_r13'] = source
    modules = {}
    for name in source.ORDER:
        modules[name] = isolated_module(name, files['qualified/' + name + '.py'], modules)
    modules.update(handoff_authority_r14=authority, handoff_source_r14=source)
    legacy_guard = isolated_module('historical_handoff_guard_r13', files['handoff_guard_r13.py'], imports)
    environment['handoffGuardLegacy'] = legacy_guard
    def provenance(context, modules, files, manifest_sha, supplied_operator, bundle):
        need(manifest_sha == source_manifest_sha and supplied_operator == operator_sha,
             'Current Handoff source/entry pins differ')
        result = validate(bundle, environment, manifest_sha); value = reconstruct(bundle, environment, manifest_sha)['authority']
        proof = value['restorationProof']
        need(context['mapping']['executionHost'] == result['executionHost']
             and context['restorationProof'] == proof
             and context['coldGateSHA256'] == result['transportPins']['coldGateSHA256'],
             'Current Handoff transport differs')
        oracle = json.loads(files['qualified-oracles.json']); native = modules['native_recovery_contract_r13']
        return {'schema': 'sol-native-handoff-provenance-r15', 'executionHost': result['executionHost'],
            'checkpointSourceHost': b.SOURCE_HOST, 'historicalNativeProofHost': b.SOURCE_HOST,
            'v11SourceHost': native.SOURCE_HOST, 'runtimeDeltaSourceHost': native.DELTA_SOURCE_HOST,
            'sourceStateSHA256': result['stateSHA256'], 'historicalV11StateSHA256': native.STATE_SHA,
            **proof['transportPins'], 'coldGateSHA256': context['coldGateSHA256'],
            'adapterManifestSHA256': manifest_sha, 'operatorSourceSHA256': supplied_operator,
            'qualifiedDependencies': {item['path']: item['sha256'] for item in oracle['files']},
            'historicalQualifiedManifests': {'handoff': HISTORICAL_HANDOFF, 'plan': source.PLAN_MANIFEST,
                'execution': source.EXECUTION_MANIFEST, 'postHold': source.POST_MANIFEST,
                'cold': source.COLD_MANIFEST, 'nativeRecovery': source.RECOVERY_MANIFEST},
            'nativeRecoveryAdapter': source.native_adapter_provenance(files),
            'observationAdapter': source.observation_adapter_provenance(files),
            'currentDependencies': dict(environment['dependencyPins']),
            'r15Authority': result, 'historicalEvidenceRelabeled': False}
    prep_text = files['handoff_prepare_r13.py'].decode()
    prep_text = replace_definition(prep_text, 'context_inputs',
        "def context_inputs(*args, **kwargs):\n    raise ValueError('Use the verified R15 campaign/restoration context')\n")
    prep_text = replace_definition(prep_text, 'provenance',
        "def provenance(context, modules, files, manifest_sha, operator_sha, authority_bundle):\n" +
        "    return _r15_provenance(context, modules, files, manifest_sha, operator_sha, authority_bundle)\n")
    prep_text = once(prep_text, "expected_head > 7596", "expected_head > " + str(b.BASELINE),
                     'new source native boundary')
    prep_text = prep_text.replace('verified R14 presentation', 'verified R15 presentation')
    prep_text = once(prep_text, "expected_head == handoff['terminalSequence']",
                     "expected_head == handoff.get('settledParentSequence', handoff['terminalSequence'])",
                     "owner preparation checks the settled presentation frontier")
    prep = isolated_module('handoff_prepare_r13', rename_current(prep_text), imports)
    prep.__dict__['_r15_provenance'] = provenance
    imports['handoff_prepare_r13'] = prep
    def current_guard(context, cold, modules, files, payload, **policy):
        return guard(context, modules, files, payload, environment, source_manifest_sha, **policy)
    def preserved(context, post_task):
        need(post_task is True, 'This facade is the protected post-Task cohort only')
        result = environment['restore'].verify_protected_cohort(context['binding'])
        need(result['excludedCurrentTaskPaths'] == POST_EXCLUSIONS, 'Post-Task exclusion set differs')
        return result
    guard_module = types.SimpleNamespace(
        guard=current_guard, preserved_files=preserved,
        active_review_path=lambda state: active_review_path(checked_current_state(state, environment, source_manifest_sha),
                                                           environment),
        native_preservation=lambda db, context, modules, payload, state, files:
            native_preservation(db, context, payload, reconstruct(payload['r15Authority'], environment,
                source_manifest_sha), environment, modules),
        verify_dispatch_links=legacy_guard.verify_dispatch_links)
    imports['handoff_guard_r13'] = guard_module
    old_runtime = files['handoff_runtime_r13.py'].decode()
    body = old_runtime[:old_runtime.index('PRELUDE = r')]
    body += '\nROOT = ' + repr(b.ROOT) + '\nCASE = ' + repr(b.CASE) + '\n'
    terminal_source = '\n'.join(definition(env['files']['bridge_common_r15.py'].decode(), name)
                                for name in ('stopped', 'completed_terminal_compaction'))
    body += 'PRELUDE = ' + repr(PRELUDE + '\nSID = ' + repr(b.SID) + '\n' + terminal_source) + '\n'
    body += 'PRESENTATION_INSPECT = ' + repr(source.literal(old_runtime, 'PRESENTATION_INSPECT')) + '\n'
    for name in ('host_payload', 'check_inspection', 'checked_fallback', 'build', 'stage_current_sources'):
        value = definition(old_runtime, name)
        if name == 'host_payload':
            value = once(value, "**{k: host[k] for k in ('runID', 'jobID', 'attempt')}",
                "**({k: host[k] for k in ('runID', 'jobID', 'attempt')} if host.get('kind') != 'mac-local' else {})",
                'Mac execution identity never fabricates Actions host IDs')
        if name == 'build':
            value = once(value,
                'v11_postflight()\nheld_candidate_observation = _hc_acquire(payload[\'state\'], None, True)\nv11_held_dispatch_readback(held_candidate_observation)\nv11_postflight()\nprint(json.dumps(held_candidate_observation, ensure_ascii=False))',
                'if HOST.get(\'kind\') == \'mac-local\':\n    held_candidate_observation = _hc_acquire(payload[\'state\'], None, True)\n    held_raw = json.dumps(held_candidate_observation, ensure_ascii=False).encode()\n    held_checked = _r14_source.checked_held(_r13_modules, _r13_files, held_raw, payload[\'state\'], HOST)\n    v11_held_dispatch_readback(held_checked)\n    payload[\'r15AcceptedCase\'] = {\'taskID\': held_checked[\'taskID\'], \'baseHead\': held_checked[\'artifact\'][\'baseSHA\'], \'resultTree\': held_checked[\'artifact\'][\'resultTree\'], \'writePaths\': held_checked[\'taskCall\'][\'data\'][\'input\'][\'writePaths\']}\n    v11_postflight(payload[\'r15AcceptedCase\'])\nelse:\n    v11_postflight()\n    held_candidate_observation = _hc_acquire(payload[\'state\'], None, True)\n    v11_held_dispatch_readback(held_candidate_observation)\n    v11_postflight()\nprint(json.dumps({\'heldCandidate\': held_candidate_observation, \'acceptedCase\': payload.get(\'r15AcceptedCase\')} if HOST.get(\'kind\') == \'mac-local\' else held_candidate_observation, ensure_ascii=False))',
                'derive same-Task Mac postflight case only from the actual checked native held receipt')
            value = once(value, "source.literal(files['qualified/verify-native-handoff-v11.py'].decode(), 'REMOTE')",
                         "source.presentation_terminal_readback", "presentation uses the qualified terminal predicate")
            value = once(value, 'def build(packet, context, modules, files, manifest_sha, operator_sha):',
                         'def build(packet, context, modules, files, manifest_sha, operator_sha, *, preparation_raw=None):',
                         'pure preparation reference input')
            value = once(value, "packet.get('schema') == 'sol-native-handoff-operation-r14'",
                         "packet.get('schema') in (_inline_packet_schema, _reference_packet_schema)",
                         'current preparation reference packet schema')
            value = once(value, "prep.unpack(packet, 'preparation')",
                         "_packet_preparation(packet, prep, preparation_raw)",
                         'validate preparation without base64 in the transport packet')
        body += '\n' + value
    runtime = isolated_module('handoff_runtime_r13', rename_current(body), imports)
    runtime.__dict__.update(_packet_preparation=packet_preparation, _inline_packet_schema=INLINE_PACKET_SCHEMA,
                            _reference_packet_schema=REFERENCE_PACKET_SCHEMA)
    runtime.execute = lambda packet, context, cold, modules, files, manifest_sha, operator_sha: execute(
        packet, context, environment, bridge)
    bridge = {'files': files, 'source': source, 'modules': modules, 'prep': prep, 'runtime': runtime,
        'guard': guard_module, 'io': io_module, 'authority': authority, 'env': environment,
        'manifestSHA256': source_manifest_sha, 'operatorSHA256': operator_sha,
        'activeReviewPath': ACTIVE_REVIEW_PATH, 'currentSourceDirectory': CURRENT_SOURCE_DIRECTORY,
        'compositionSHA256': {'source': source.__r15_composition_sha256__,
                             'prepare': prep.__r15_composition_sha256__,
                             'runtime': runtime.__r15_composition_sha256__},
        'checkOwnerPreparationReference': check_owner_preparation_reference,
        'context': lambda bundle: context_for_bundle(bundle, environment, source_manifest_sha),
        'report_readback': lambda state, observed, bundle: report_readback(
            state, observed, bundle, environment, source_manifest_sha)}
    return bridge

def execute(packet, context, env, bridge):
    """One explicit native phase. Frozen remote controls own each irreversible admission."""
    mac = bool(os.environ.get('ORCHESTRA_SOL_MAC_BINDING'))
    need((sys.platform == 'darwin' and mac) or (sys.platform.startswith('linux') and not mac),
         'Actual qualified Mac host or Actions Linux required')
    runtime, prep, modules, files = (bridge[key] for key in ('runtime', 'prep', 'modules', 'files'))
    manifest, operator = bridge['manifestSHA256'], bridge['operatorSHA256']
    program, payload, provenance = runtime.build(packet, context, modules, files, manifest, operator,
                                                 preparation_raw=installed_preparation(packet, env['guard']))
    bound = reconstruct(payload['r15Authority'], env, manifest)
    allow_create = packet['phase'] in ('presentation-inspect', 'owner-inspect')
    # No namespace write occurs until the full current guard passes.
    observing = packet['phase'] == 'dispatch-observe'
    held = packet['phase'] == 'held-observe'
    if not (mac and held):
        guard(context, modules, files, payload, env, manifest, post_task=observing or held,
              require_idle=not observing, require_terminal=not (observing or held),
              expected_head=None if observing else payload['expectedSequence'], verify_staged=not allow_create)
    elif mac:
        binding = context['binding']
        need(env['macHost'].read_binding(os.environ['ORCHESTRA_SOL_MAC_BINDING'],
            os.environ.get('ORCHESTRA_SOL_MAC_BINDING_SHA256')) == binding,
            'Owner Mac binding changed before held-task acquisition')
    staged = runtime.stage_current_sources(bound, payload, modules, allow_create=allow_create)
    namespace = {'__name__': 'sol_native_handoff_r15_operation', '_r13_context': context,
        '_r13_cold': None, '_r13_modules': modules, '_r13_files': files, '_r13_guard': bridge['guard']}
    stdin = io.TextIOWrapper(io.BytesIO(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode()), encoding='utf-8')
    previous = sys.stdin; captured = io.StringIO()
    try:
        sys.stdin = stdin
        with contextlib.redirect_stdout(captured):
            exec(compile(program, '<source-qualified-handoff-r15>', 'exec'), namespace)
    finally:
        sys.stdin = previous; stdin.close()
    value = json.loads(captured.getvalue())
    need(isinstance(value, dict), 'Qualified native phase must return a JSON object')
    post = packet['phase'] in ('owner-apply', 'fallback-apply', 'dispatch-observe', 'held-observe')
    # A native Task can begin immediately after owner/apply. Never use the clean
    # pre-Task restorer guard after that POST, even if the first observer is early.
    held_checked = None
    if packet['phase'] == 'held-observe':
        if mac:
            need(type(value) is dict and set(value) == {'heldCandidate', 'acceptedCase'},
                 'Mac first held observation must return its exact validated receipt and same-Task case')
            accepted_case = value['acceptedCase']; value = value['heldCandidate']
        held_checked = bridge['source'].checked_held(modules, files, json.dumps(value).encode(), payload['state'],
                                                     bound['authority']['executionHost'])
        need(isinstance(held_checked, dict) and held_checked.get('firstHoldVerified') is True,
             'Actual qualified native held Task must verify before Mac filesystem readback')
        derived_case = {'taskID': held_checked['taskID'],
            'baseHead': held_checked['artifact']['baseSHA'], 'resultTree': held_checked['artifact']['resultTree'],
            'writePaths': held_checked['taskCall']['data']['input']['writePaths']}
        if mac:
            need(accepted_case == derived_case, 'Native pre-observation case differs from the checked held receipt')
            payload['r15AcceptedCase'] = derived_case
    after = guard(context, modules, files, payload, env, manifest, post_task=post,
                  require_idle=False, require_terminal=False, expected_head=None, verify_staged=True, readback_only=True,
                  accepted_case=payload.get('r15AcceptedCase') if mac else None)
    proof = dict(provenance, operationSourceSHA256=sha(program.encode()))
    value.update(r15Provenance=proof, operatorSourceSHA256=operator,
        executionHost=bound['authority']['executionHost'],
        r15AuthoritySHA256=sha(bound['authorityRaw']),
        r15AuthorityBundleSHA256=sha(encoded(payload['r15Authority'])),
        r15SourceFiles=staged, r15CurrentGuard=after)
    if packet['schema'] == REFERENCE_PACKET_SCHEMA:
        value['handoffPreparationReference'] = packet['preparation']
    if isinstance(value.get('report'), dict):
        value['report'].update(r15Provenance=proof, operatorSourceSHA256=operator,
            r15AuthoritySHA256=sha(bound['authorityRaw']),
            r15AuthorityBundleSHA256=sha(encoded(payload['r15Authority'])),
            r15CurrentGuard=after)
    if packet['phase'] == 'held-observe':
        value['r15AcceptedCase'] = payload['r15AcceptedCase']
    return value

def tail_bridge(env, source_manifest_sha, authority_bundle, context):
    bridge = bootstrap_handoff(env, source_manifest_sha)
    prep = bridge['prep']; source = bridge['source']
    provenance = prep.provenance(context, bridge['modules'], bridge['files'], source_manifest_sha,
                                 bridge['operatorSHA256'], authority_bundle)
    pointer = provenance['r15Authority']['activeReviewPath']
    prepared = types.SimpleNamespace(**vars(prep))
    prepared.provenance = lambda context, modules, files, manifest, operator: prep.provenance(
        context, modules, files, manifest, operator, authority_bundle)
    current_source = types.SimpleNamespace(**vars(source))
    current_source.evidence_program = lambda modules, host, state, include_c6=True, **options: source.evidence_program(
        modules, host, state, include_c6, authority_bundle=authority_bundle, files=bridge['files'], **options)
    return dict(bridge, prep=prepared, source=current_source, activeReviewPath=pointer)

def prepare_authority_bundle(authority_raw, qualification, attempts, env, manifest_sha):
    need(set(attempts) == set(CURRENT_PHASES), 'Current VALID and review attempts required')
    bundle = {'schema': BUNDLE_SCHEMA, 'authority': b.asset(authority_raw),
              'qualification': qualification,
              'phaseAttempts': {name: b.asset(raw) for name, raw in attempts.items()}}
    validate(bundle, env, manifest_sha)
    return bundle

def live_context(bundle, env, manifest_sha):
    offline = context_for_bundle(bundle, env, manifest_sha)
    if offline['restorationProof']['executionHost'].get('kind') == 'mac-local':
        binding = offline['binding']
        observation = env['macHost'].observe(binding)
        expected = b.parsed(b.unpack(offline['macExecution']['observation']))
        need(observation['executionHost'] == expected['executionHost']
             and observation['parentHead'] >= expected['parentHead']
             and observation['preservedPrefixes'] == expected['preservedPrefixes'],
             'Mac host identity or original preserved history changed')
        current = dict(offline, macObservation=observation)
        current.update(restorationProof=offline['restorationProof'],
                       coldGateSHA256=offline['coldGateSHA256'])
        return current
    current = env['restore'].load_context(Path(b.ROOT) / 'operator/transport-r15', offline['hashes'])
    need(all(current[key] == offline[key] for key in ('binding', 'mapping', 'restoration', 'hashes')),
         'Installed current transport differs from the complete bundle')
    current.update(restorationProof=offline['restorationProof'],
                   coldGateSHA256=offline['coldGateSHA256'])
    return current

def cli():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir', type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument('--source-manifest-sha256', required=True)
    for name in ('restorer', 'credentials', 'native', 'historical-handoff', 'handoff', 'legacy'):
        parser.add_argument('--' + name + '-directory', type=Path, required=True)
    for name in ('control', 'frozen', 'getter'):
        parser.add_argument('--' + name + '-directory', type=Path)
    commands = parser.add_subparsers(dest='command', required=True)
    def exact(command, *names):
        for name in names:
            command.add_argument('--' + name.replace('_', '-'), type=Path, required=True)
            command.add_argument('--' + name.replace('_', '-') + '-sha256', required=True)
    bundle = commands.add_parser('authority-bundle')
    exact(bundle, 'authority', 'qualification', 'validation_attempt', 'review_attempt')
    bundle.add_argument('--out', type=Path, required=True)
    presentation = commands.add_parser('prepare-presentation')
    exact(presentation, 'authority_bundle')
    presentation.add_argument('--expected-sequence', type=int, required=True)
    presentation.add_argument('--out', type=Path, required=True)
    owner = commands.add_parser('prepare-owner')
    exact(owner, 'authority_bundle', 'owner_scope')
    owner.add_argument('--raws-directory', type=Path, required=True)
    owner.add_argument('--expected-sequence', type=int, required=True)
    owner.add_argument('--out', type=Path, required=True)
    fallback = commands.add_parser('prepare-fallback')
    exact(fallback, 'owner_preparation', 'observation')
    fallback.add_argument('--expected-sequence', type=int, required=True)
    fallback.add_argument('--out', type=Path, required=True)
    packet = commands.add_parser('packet')
    packet.add_argument('--phase', choices=PHASES, required=True)
    exact(packet, 'preparation')
    packet.add_argument('--expected-sequence', type=int)
    for name in ('inspection', 'dispatch'):
        packet.add_argument('--' + name, type=Path)
        packet.add_argument('--' + name + '-sha256')
    packet.add_argument('--out', type=Path, required=True)
    run = commands.add_parser('run'); exact(run, 'packet')
    run.add_argument('--out', type=Path, required=True)
    return parser

def main():
    import native_bridge_r15 as entry
    args = cli().parse_args()
    env = entry.bootstrap(args.source_dir, args.source_manifest_sha256,
        restorer_directory=args.restorer_directory, credentials_directory=args.credentials_directory,
        native_directory=args.native_directory, historical_handoff_directory=args.historical_handoff_directory,
        handoff_directory=args.handoff_directory, legacy_directory=args.legacy_directory)
    control_dirs = (args.control_directory, args.frozen_directory, args.getter_directory)
    need(not any(control_dirs) or all(control_dirs), 'Control source requires all three qualified directories')
    if all(control_dirs):
        entry.configure_control(env, *control_dirs, require_installed=args.command == 'run')
    if args.command == 'run':
        entry.require_installed_sources(env, args.source_dir)
    need(entry.read(Path(__file__).resolve()) == env['files']['handoff_bridge_r15.py'],
         'Running Handoff source differs from qualified member')
    bridge = bootstrap_handoff(env, args.source_manifest_sha256)
    p, modules, files = (bridge[key] for key in ('prep', 'modules', 'files'))
    manifest, operator = bridge['manifestSHA256'], bridge['operatorSHA256']
    def raw(name):
        return entry.bound(args, name)
    def prepared_bundle(value, phase):
        if phase.startswith('fallback-'):
            value = json.loads(p.unb64(value['ownerPreparationB64']))
        return value['r15Authority']
    if args.command == 'authority-bundle':
        value = prepare_authority_bundle(raw('authority'), b.parsed(raw('qualification')),
            {name: raw(name + '_attempt') for name in CURRENT_PHASES}, env, manifest)
    elif args.command == 'prepare-presentation':
        authority_raw = raw('authority_bundle'); bundle = b.parsed(authority_raw)
        context = bridge['context'](bundle)
        value = p.prepare_presentation(authority_raw, args.out, context, modules, files,
                                       manifest, operator, args.expected_sequence)
        path = args.out / 'presentation-prepared.json'
        result = entry.save(path, encoded(value))
        print(json.dumps(result, ensure_ascii=False)); return
    elif args.command == 'prepare-owner':
        bundle = b.parsed(raw('authority_bundle')); context = bridge['context'](bundle)
        names = set(modules['execution_support_v11'].INPUT_FILES) | {'frozen-test.ts'}
        raws = {name: bridge['io'].regular(args.raws_directory / name) for name in names}
        value = p.owner_from_raws(raws, raw('owner_scope'), context, modules, files, manifest,
                                  operator, args.expected_sequence, bundle)
    elif args.command == 'prepare-fallback':
        owner_raw = raw('owner_preparation'); owner = b.parsed(owner_raw)
        context = bridge['context'](owner['r15Authority'])
        value = p.prepare_fallback(owner_raw, raw('observation'), args.expected_sequence, context,
                                    modules, files, manifest, operator)
    elif args.command == 'packet':
        inspection = raw('inspection') if args.inspection is not None else None
        dispatch = raw('dispatch') if args.dispatch is not None else None
        need((args.inspection is None) == (args.inspection_sha256 is None)
             and (args.dispatch is None) == (args.dispatch_sha256 is None), 'Paired raw path and digest required')
        preparation_raw = raw('preparation')
        value = compact_packet(args.phase, preparation_raw, args.expected_sequence, inspection, dispatch)
        _, prepared = packet_preparation(value, p, preparation_raw)
        bundle = prepared_bundle(prepared, args.phase)
        runtime_context = bridge['context'](bundle)
        # Data-only composition validates the complete packet before retention.
        bridge['runtime'].build(value, runtime_context, modules, files, manifest, operator,
                                preparation_raw=preparation_raw)
    else:
        packet = b.parsed(raw('packet'))
        preparation_raw = installed_preparation(packet, env['guard'])
        _, prepared = packet_preparation(packet, p, preparation_raw)
        bundle = prepared_bundle(prepared, packet['phase'])
        mac_first_hold = (packet['phase'] == 'held-observe'
            and b.parsed(b.unpack(bundle['authority']))['executionHost'].get('kind') == 'mac-local')
        context = (context_for_bundle(bundle, env, manifest) if mac_first_hold
                   else live_context(bundle, env, manifest))
        value = execute(packet, context, bridge['env'], bridge)
    result = entry.save(args.out, encoded(value))
    print(json.dumps(result, ensure_ascii=False))

if __name__ == '__main__':
    main()
