"""Pure r13 tail preparations from exact owner, dispatch, H3 and later observations."""
import base64
import hashlib
import json
from pathlib import Path
import re

import tail_source_r13 as source

ROOT = '/home/runner/work/_temp/sol-native-recovery'
KINDS = ('candidate', 'code', 'continuation')
PHASES = ('c-attest', 'c-gates', 'c-official', 'c-official-readback', 'c-publish',
          'code-admit', 'code-observe', 'continuation-admit', 'continuation-observe')

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()

def descriptor(raw):
    need(isinstance(raw, bytes) and raw, 'Exact nonempty evidence bytes required')
    return {'sha256': sha(raw), 'base64': base64.b64encode(raw).decode()}

def unpack(value, name):
    item = value[name]
    need(isinstance(item, dict) and set(item) == {'sha256', 'base64'}, 'Exact retained evidence descriptor required')
    raw = base64.b64decode(item['base64'], validate=True)
    need(raw and sha(raw) == item['sha256'], 'Retained evidence digest differs: ' + name)
    return raw, json.loads(raw)

def provenance(context, handoff, files, manifest_sha, operator_sha, dispatch_raw, held_raw):
    value = handoff['prep'].provenance(context, handoff['modules'], handoff['files'],
                                       source.HANDOFF_MANIFEST, source.HANDOFF_OPERATOR)
    value.update(schema='sol-v11-tail-r13-provenance', adapterManifestSHA256=manifest_sha,
                 operatorSourceSHA256=operator_sha, qualifiedDependencies=source.checked_sources(files, handoff),
                 handoffManifestSHA256=source.HANDOFF_MANIFEST,
                 handoffOperatorSourceSHA256=source.HANDOFF_OPERATOR,
                 firstDispatchSHA256=sha(dispatch_raw), heldObservationSHA256=sha(held_raw))
    return value

def check_provenance(value, expected, *, executed=False):
    need(isinstance(value, dict) and all(value.get(key) == item for key, item in expected.items()),
         'Tail provenance/source/host differs')
    extras = set(value) - set(expected)
    allowed = {'operationSourceSHA256', 'phase'} if executed else set()
    allowed |= {'completionObservationSHA256', 'completionRecordSHA256'} if executed else set()
    need(extras <= allowed, 'Unexpected tail provenance field')
    if executed:
        need(isinstance(value.get('operationSourceSHA256'), str)
             and re.fullmatch('[a-f0-9]{64}', value['operationSourceSHA256']), 'Actual composed operation digest required')

def checked_result(raw, phase, expected):
    value = json.loads(raw)
    need(value.get('schema') == 'sol-v11-tail-r13-operation-result' and value.get('phase') == phase
         and value.get('operatorAccepted') is True, 'Actual accepted tail result required')
    observation = value['observation']
    need(isinstance(observation, dict) and value['observationSHA256'] == sha(encoded(observation)),
         'Retained native observation digest differs')
    check_provenance(value['r13Provenance'], expected, executed=True)
    need(value['r13Provenance']['phase'] == phase, 'Observed phase differs')
    return observation

def original_chain(owner_raw, dispatch_raw, held_raw, context, handoff):
    hp, hs, hm, hf = (handoff[key] for key in ('prep', 'source', 'modules', 'files'))
    owner = hp.validate_owner(json.loads(owner_raw), context, hm, hf,
                              source.HANDOFF_MANIFEST, source.HANDOFF_OPERATOR)
    host = context['mapping']['executionHost']
    expected = hp.provenance(context, hm, hf, source.HANDOFF_MANIFEST, source.HANDOFF_OPERATOR)
    state = dict(owner['state'], validationRecordID=owner['validationRecordID'])
    dispatch = hs.checked_dispatch(hm, hf, dispatch_raw, sha(dispatch_raw), state, host)
    hp.check_provenance(dispatch['r13Provenance'], expected, True)
    need(dispatch['operatorSourceSHA256'] == source.HANDOFF_OPERATOR
         and dispatch['preparationSHA256'] == sha(owner_raw), 'First Task has another observed owner/source')
    held = hs.checked_held(hm, hf, held_raw, state, host)
    hp.check_provenance(held['r13Provenance'], expected, True)
    need(held.get('operatorSourceSHA256') == source.HANDOFF_OPERATOR
         and held.get('executionHost') == host, 'H3 observation has another r13 operator/host')
    hm['v11_post_support'].checked_held_dispatch(held, state, dispatch)
    need(dispatch.get('taskInput') == held['taskCall']['data']['input']
         and dispatch.get('taskInputSHA256') == sha(encoded_task_input(dispatch['taskInput'])),
         'H3 does not retain the exact observed first Task input')
    return owner, dispatch, held, state

def encoded_task_input(value):
    # The first-dispatch operator hashes its compact canonical JSON representation.
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(',', ':')).encode()

def build(kind, links, context, handoff, modules, files, manifest_sha, operator_sha):
    need(kind in KINDS, 'Unknown tail preparation kind')
    required = {'ownerPreparation', 'firstDispatch', 'heldObservation'}
    if kind in ('code', 'continuation'):
        required.add('publicationResult')
    if kind == 'continuation':
        required.add('codeObservationResult')
    need(set(links) == required, 'Tail input evidence roster differs')
    raw_values = {name: unpack(links, name)[0] for name in required}
    owner_raw, dispatch_raw, held_raw = (raw_values[k] for k in ('ownerPreparation', 'firstDispatch', 'heldObservation'))
    owner, dispatch, held, state = original_chain(owner_raw, dispatch_raw, held_raw, context, handoff)
    host = context['mapping']['executionHost']
    proof = provenance(context, handoff, files, manifest_sha, operator_sha, dispatch_raw, held_raw)
    value = {'schema': 'sol-v11-tail-prepared-r13', 'kind': kind, 'links': dict(links),
             'executionHost': host, 'state': state, 'r13Provenance': proof,
             'nativeAuthorityCreated': False, 'nativeInputSubmitted': False}
    if kind == 'candidate':
        return value
    code = modules['code_review_v11']
    publication_result = checked_result(raw_values['publicationResult'], 'c-publish', proof)
    need(publication_result.get('kind') == 'sol-c-phase-result-v1'
         and publication_result.get('phase') == 'publish', 'Actual installed C phase result required')
    publication_raw = encoded(publication_result['result'])
    publication = source.checked_publication(files, modules, handoff, publication_raw, held, held_raw, state, host)
    copied = {name: base64.b64decode(owner['sourceFilesB64'][name], validate=True) for name in code.SOURCE_NAMES}
    need(json.loads(copied['preparation-state.json']) == owner['state'], 'Source state bytes were relabeled')
    plan = code.checked_plan(held, state)
    native = code.native_input(state, copied['work-card.txt'])
    prompt = code.native_prompt(native)
    copied.update({
        'held-candidate-observation.json': held_raw,
        'candidate-c-publication-readback.json': publication_raw,
        'code-review-input.json': encoded(native),
        'code-review-prompt-inline.txt': prompt,
        'code-review-request-inline.json': encoded({'prompt': {'text': prompt.decode()}, 'delivery': 'queue', 'resume': True}),
    })
    need(set(copied) == set(code.PREPARED_NAMES), 'Original code preparation roster differs')
    code_preparation = {
        'schema': code.PREPARATION_SCHEMA, 'host': source.current_host(host, state),
        'nativeSourceDirectory': ROOT + '/operator/native-inputs-v11',
        'nativeArtifactDirectory': code.CODE_DIRECTORY, 'nativeReviewMethod': code.CODE_METHOD,
        'validationRecordID': state['validationRecordID'], 'workCardHash': state['workCardHash'],
        'planReviewEventID': plan['id'], 'holdEventID': held['hold']['id'],
        'holdChallenge': held['hold']['data']['challenge'], 'resultTree': held['artifact']['resultTree'],
        'payloadDigest': publication['payloadDigest'], 'envelopePath': publication['envelopePath'],
        'envelopeSHA256': publication['envelopeSHA256'],
        'files': {name: {'bytes': len(raw), 'sha256': sha(raw)} for name, raw in copied.items()},
        'preparationOnly': True,
        'authority': 'Existing actual owner approval and native authorization in the held observation; no new authority created',
    }
    value.update(input=native, nativePreparation=code_preparation)
    copied['code-review-preparation.json'] = encoded(code_preparation)
    if kind == 'continuation':
        continuation = modules['task_continuation_v11']
        observed = checked_result(raw_values['codeObservationResult'], 'code-observe', proof)
        observation_raw = encoded(observed)
        observation, receipt = source.checked_code(files, modules, handoff, observation_raw,
                                                    state, held, publication, host)
        original, native = continuation.continuation_input(held)
        need(set(original) == {'description','prompt','subagent_type','authorizationID','workflow','writePaths'}
             and native == {**original, 'task_id': held['taskID']},
             'Only the observed logical task_id may be added')
        prompt = continuation.native_prompt(native, held, receipt)
        copied.update({
            'code-review-observation.json': observation_raw, 'approved-code-review.json': encoded(receipt),
            'original-task-input.json': encoded(original), 'task-continuation-input.json': encoded(native),
            'task-continuation-prompt.txt': prompt,
            'task-continuation-request.json': encoded({'prompt': {'text': prompt.decode()}, 'delivery': 'queue', 'resume': True}),
        })
        need(set(copied) == set(continuation.COPY_NAMES + continuation.EXTRA_NAMES), 'Original continuation roster differs')
        preparation = {
            'schema': continuation.SCHEMA, 'host': source.current_host(host, state),
            'codeSourceDirectory': code.CODE_DIRECTORY,
            'nativeArtifactDirectory': ROOT + '/operator/' + continuation.ARTIFACT_SUBDIRECTORY,
            'codeObservationParentHead': observation['parentHead'],
            **continuation.identities(state, held, publication, receipt),
            'inputRule': 'Only task_id selects the observed logical Task; all other original values are unchanged',
            'authorizedIntentHash': held['authorization']['data']['taskIntentHash'], 'retryBudget': 0,
            'files': {name: {'bytes': len(raw), 'sha256': sha(raw)} for name, raw in copied.items()},
            'preparationOnly': True, 'nativeInputSubmitted': False,
        }
        copied[continuation.MANIFEST] = encoded(preparation)
        value.update(input=native, nativePreparation=preparation, codeReceipt=receipt)
    value['files'] = {name: base64.b64encode(raw).decode() for name, raw in copied.items()}
    return value

def validate(prepared, context, handoff, modules, files, manifest_sha, operator_sha):
    need(prepared.get('schema') == 'sol-v11-tail-prepared-r13', 'Tail preparation schema differs')
    rebuilt = build(prepared['kind'], prepared['links'], context, handoff, modules, files, manifest_sha, operator_sha)
    need(rebuilt == prepared, 'Tail preparation is not the exact reconstruction of retained evidence')
    return prepared

def packet(phase, preparation_raw, expected_head=None, *, official=None):
    need(phase in PHASES, 'Unknown explicit tail phase')
    value = {'schema': 'sol-v11-tail-r13-operation', 'phase': phase,
             'preparation': descriptor(preparation_raw)}
    if phase not in ('code-observe', 'continuation-observe'):
        need(type(expected_head) is int and expected_head > 7574, 'Actual current parent head required')
        value['expectedSequence'] = expected_head
    else:
        need(expected_head is None, 'Read-only ongoing observation does not freeze a moving parent head')
    if phase == 'c-official-readback':
        need(isinstance(official, dict) and set(official) == {'runID','jobID','attempt'}
             and all(type(v) is int and v > 0 for v in official.values()), 'Actual official run/job/attempt required')
        value['official'] = official
    else:
        need(official is None, 'Official coordinates apply only to readback')
    return value
