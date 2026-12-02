"""Data-only preparations for presentation, delegated reply, fallback and observations."""
import base64
import contextlib
import io
import json
from pathlib import Path
import re
from types import SimpleNamespace

from handoff_io_r13 import encoded, need, output, regular, sha
from handoff_source_r13 import (COLD_MANIFEST, PLAN_MANIFEST, EXECUTION_MANIFEST, POST_MANIFEST,
    RECOVERY_MANIFEST, bind_function, checked_inputs, definition, replace_once, native_adapter_provenance,
    observation_adapter_provenance)

CONTEXT_FILES = {'binding.json': 'bindingSHA256', 'map.json': 'transportMapSHA256',
                 'restoration-readback.json': 'restorationReadbackSHA256'}
SOURCE_FILES = ('preparation-state.json', 'work-card.txt', 'execution-intent.txt', 'frozen-test.ts')
PHASES = ('presentation-inspect', 'presentation-apply', 'presentation-verify',
          'owner-inspect', 'owner-apply', 'dispatch-observe', 'fallback-inspect', 'fallback-apply', 'held-observe')

def b64(raw):
    return base64.b64encode(raw).decode()

def unb64(value):
    need(isinstance(value, str), 'Base64 text required')
    return base64.b64decode(value, validate=True)

def context_inputs(raws, cold):
    need(set(raws) == set(CONTEXT_FILES) | {'cold-bootstrap-complete-r13.json'},
         'Four actual r13 transport/cold observations required')
    hashes = {key: sha(raws[name]) for name, key in CONTEXT_FILES.items()}
    binding, mapping, restoration = (json.loads(raws[name]) for name in CONTEXT_FILES)
    cold.t.validate_binding(binding)
    cold.t.validate_restoration(mapping['executionHost'], mapping, restoration, binding,
                                hashes['transportMapSHA256'], hashes['bindingSHA256'])
    gate_raw = raws['cold-bootstrap-complete-r13.json']; gate = json.loads(gate_raw)
    need(gate['schema'] == 'sol-native-credential-cold-bootstrap-complete-r13'
         and gate['executionHost'] == mapping['executionHost'] and gate['sourceHost'] == cold.t.SOURCE_HOST
         and all(gate[key] == value for key, value in hashes.items())
         and gate['sourcePins']['sourceManifestSHA256'] == COLD_MANIFEST
         and gate['allNonCredentialTablesUnchanged'] is True and gate['nativeInputsPreserved'] is True
         and gate['nativeTerminalityClaimed'] is False and gate['nativeUpdateCount'] == 1,
         'Observed cold completion provenance differs')
    return {'binding': binding, 'mapping': mapping, 'restoration': restoration,
            'hashes': hashes, 'coldGateSHA256': sha(gate_raw)}

def source_state(raws, modules):
    return modules['native_recovery_contract_r13'].check_source_state(*(raws[name] for name in SOURCE_FILES))

def provenance(context, modules, files, manifest_sha, operator_sha):
    native = modules['native_recovery_contract_r13']
    host = context['mapping']['executionHost']
    need(re.fullmatch('[a-f0-9]{64}', manifest_sha) and re.fullmatch('[a-f0-9]{64}', operator_sha),
         'Actual adapter source pins required')
    oracle = json.loads(files['qualified-oracles.json'])
    return {'schema': 'sol-v11-handoff-r13-provenance', 'executionHost': host,
            'v11SourceHost': native.SOURCE_HOST, 'runtimeDeltaSourceHost': native.DELTA_SOURCE_HOST,
            'sourceStateSHA256': native.STATE_SHA, **context['hashes'],
            'coldGateSHA256': context['coldGateSHA256'], 'adapterManifestSHA256': manifest_sha,
            'operatorSourceSHA256': operator_sha,
            'qualifiedDependencies': {item['path']: item['sha256'] for item in oracle['files']},
            'qualifiedManifests': {'plan': PLAN_MANIFEST, 'execution': EXECUTION_MANIFEST,
                'postHold': POST_MANIFEST, 'cold': COLD_MANIFEST, 'nativeRecovery': RECOVERY_MANIFEST},
            'nativeRecoveryAdapter': native_adapter_provenance(files),
            'observationAdapter': observation_adapter_provenance(files),
            'historicalEvidenceRelabeled': False}

def check_provenance(value, expected, execution=False):
    wanted = dict(value)
    operation = wanted.pop('operationSourceSHA256', None)
    if execution:
        need(isinstance(operation, str) and re.fullmatch('[a-f0-9]{64}', operation),
             'Actual composed execution source pin required')
    else:
        need(operation is None, 'Data-only preparation cannot claim a composed native operation')
    need(wanted == expected, 'r13 source/transport provenance differs')

def prepare_presentation(native_dir, out, validation_record, validation_bindings, review_record,
                         context, modules, files, manifest_sha, operator_sha, expected_head):
    native_dir, out = Path(native_dir), Path(out)
    raws = {name: regular(native_dir / name) for name in SOURCE_FILES}
    state = source_state(raws, modules)
    modules['native_recovery_contract_r13'].check_three_provenances(context['mapping']['executionHost'], state)
    need(type(expected_head) is int and expected_head > 7574, 'Use the actual recovered review terminal head')
    for name, raw in raws.items():
        output(out, name, raw)
    records = {}
    for name, path in (('native-plan.json', native_dir / 'native-plan.json'),
                       ('native-context.json', native_dir / 'native-context.json'),
                       ('native-validation.json', Path(validation_record)),
                       ('native-review.json', Path(review_record))):
        raw = regular(path); records[name] = json.loads(raw); output(out, name, raw)
    pointer = regular(native_dir / 'active-review.json'); output(out, 'active-review.json', pointer)
    args = SimpleNamespace(validation_record=str(validation_record), validation_bindings=str(validation_bindings),
                           review_record=str(review_record))
    # Only the byte-exact data transformation 'present', never its prepare/review or any CLI.
    with contextlib.redirect_stdout(io.StringIO()):
        modules['generate_native_finish_v11'].present(args, out)
    names = ('presentation-input.json', 'presentation-request-inline.json', 'presentation-prompt-inline.txt',
             *SOURCE_FILES)
    staged = {name: regular(out / name) for name in names}
    request = staged['presentation-request-inline.json']; body = json.loads(request)
    value = json.loads(staged['presentation-input.json'])
    need(body == {'prompt': {'text': staged['presentation-prompt-inline.txt'].decode()}, 'delivery': 'queue', 'resume': True}
         and body['prompt']['text'].endswith(staged['presentation-input.json'].decode())
         and value['intent']['prompt'].encode() == raws['execution-intent.txt'], 'Prepared native presentation request differs')
    return {'schema': 'sol-v11-presentation-prepared-r13', 'executionHost': context['mapping']['executionHost'],
            'state': state, 'expectedSequence': expected_head, 'records': records, 'input': value,
            'tool': 'maestro_present_approval', 'requestB64': b64(request), 'requestSHA256': sha(request),
            'files': {name: b64(raw) for name, raw in staged.items()},
            'activeReviewGuard': modules['v11_plan_support'].review_guard(state, pointer),
            'r13Provenance': provenance(context, modules, files, manifest_sha, operator_sha)}

def owner_from_raws(raws, owner_scope, context, modules, files, manifest_sha, operator_sha, expected_head):
    support = modules['execution_support_v11']
    need(set(raws) == set(support.INPUT_FILES) | {'frozen-test.ts'}, 'Actual owner preparation roster differs')
    state = source_state(raws, modules)
    host = context['mapping']['executionHost']
    modules['native_recovery_contract_r13'].check_three_provenances(host, state)
    records, expected, handoff, validation_id = checked_inputs(modules, files,
        {name: raws[name] for name in support.INPUT_FILES}, state, host)
    need(sha(owner_scope) == support.OWNER_SHA and expected_head == handoff['terminalSequence'],
         'Exact retained owner scope and actual handoff terminal head required')
    active_review = modules['v11_plan_support'].review_guard(state, raws['active-review.json'])
    need(active_review['validationID'] == validation_id, 'Actual VALID pointer differs')
    request = b'{"prompt":{"text":"aprovo"},"delivery":"queue","resume":true}'
    delegation = {'schema': 'explicit-owner-delegation-v1', 'ownerInstructionExact': 'faz voce pra mim ai',
        'authorizedText': 'aprovo', 'userAuthorizedDelegatedSubmission': True, 'physicalUserTyping': False,
        'operator': 'ChatGPT assistant acting under the retained explicit owner delegation',
        'context': 'Fresh normal reply to the verified V11 presentation in the same recovered campaign.',
        'currentScopeAuthorizationSHA256': support.OWNER_SHA, 'nativeProtocolChanged': False,
        'nativeAuthoritySource': 'The unchanged native runtime evaluates this input and must issue its own decisions.'}
    return {'schema': 'sol-delegated-owner-v11-prepared-v1', 'executionHost': host, 'state': state,
        'expectedSequence': expected_head, 'records': records, 'input': expected, 'handoff': handoff,
        'rendered': raws['presentation-rendered.txt'].decode(), 'validationRecordID': validation_id,
        'activeReviewGuard': active_review, 'ownerApprovalSHA256': support.OWNER_SHA, 'delegation': delegation,
        'requestB64': b64(request), 'requestSHA256': sha(request),
        'sourcePins': {name: sha(raw) for name, raw in raws.items()},
        'sourceFilesB64': {name: b64(raw) for name, raw in raws.items()},
        'ownerScopeB64': b64(owner_scope), 'helperManifestSHA256': PLAN_MANIFEST,
        'helperPins': {item['path']: item['sha256'] for item in json.loads(files['qualified-oracles.json'])['files']
                       if item['path'].startswith('qualified/')},
        'scriptSHA256': operator_sha,
        'r13Provenance': provenance(context, modules, files, manifest_sha, operator_sha)}

def validate_owner(owner, context, modules, files, manifest_sha, operator_sha):
    need(owner.get('schema') == 'sol-delegated-owner-v11-prepared-v1', 'Retained owner preparation required')
    raws = {name: unb64(value) for name, value in owner['sourceFilesB64'].items()}
    recreated = owner_from_raws(raws, unb64(owner['ownerScopeB64']), context, modules, files,
                                manifest_sha, operator_sha, owner['expectedSequence'])
    need(recreated == owner, 'Owner preparation differs from its exact native source files')
    return owner

def prepare_fallback(owner_raw, observation_raw, expected_head, context, modules, files, manifest_sha, operator_sha):
    owner = validate_owner(json.loads(owner_raw), context, modules, files, manifest_sha, operator_sha)
    observed = json.loads(observation_raw)
    need(observed.get('operatorSourceSHA256') == operator_sha, 'Actual r13 observer source differs')
    check_provenance(observed['r13Provenance'], provenance(context, modules, files, manifest_sha, operator_sha), True)
    source = definition(files['qualified/first_task_v11.py'].decode(), 'prepare_dispatch')
    source = replace_once(source, 'def prepare_dispatch(owner, owner_sha, observation_raw, expected_head):',
        'def prepare_dispatch(owner, owner_sha, observation_raw, expected_head, execution_host, operator_sha, operator_pins):',
        'fallback preparation signature')
    source = replace_once(source, "observed['executionHost'] == HOST", "observed['executionHost'] == execution_host",
                          'fallback actual observed host')
    source = replace_once(source, "'executionHost': HOST", "'executionHost': execution_host", 'fallback prepared host')
    source = replace_once(source, "sha(regular(Path(__file__).resolve()))", 'operator_sha', 'fallback actual adapter source')
    source = replace_once(source, 'source_pins()', 'operator_pins', 'fallback actual adapter members')
    function = bind_function(source, vars(modules['execution_support_v11']), 'prepare_dispatch')
    pins = {name: sha(raw) for name, raw in files.items()}
    value = function(owner, sha(owner_raw), observation_raw, expected_head, context['mapping']['executionHost'],
                     operator_sha, pins)
    value.update(ownerPreparationB64=b64(owner_raw), observationB64=b64(observation_raw),
                 r13Provenance=provenance(context, modules, files, manifest_sha, operator_sha))
    return value

def packet(phase, prepared_raw, expected_head=None, inspection_raw=None, dispatch_raw=None):
    need(phase in PHASES, 'Unknown handoff phase')
    need(isinstance(prepared_raw, bytes) and prepared_raw, 'Exact preparation bytes required')
    value = {'schema': 'sol-v11-handoff-r13-operation', 'phase': phase,
             'preparation': {'sha256': sha(prepared_raw), 'base64': b64(prepared_raw)}}
    if expected_head is not None:
        need(type(expected_head) is int and expected_head > 7574, 'Actual observed parent head required')
        value['expectedSequence'] = expected_head
    for name, raw in (('inspection', inspection_raw), ('firstDispatch', dispatch_raw)):
        if raw is not None:
            value[name] = {'sha256': sha(raw), 'base64': b64(raw)}
    return value

def unpack(packet, name):
    part = packet[name]
    need(set(part) == {'sha256', 'base64'}, 'Exact evidence descriptor required')
    raw = unb64(part['base64'])
    need(sha(raw) == part['sha256'], 'Private evidence digest differs: ' + name)
    return raw, json.loads(raw)

def validate_presentation(prepared, context, modules, files, manifest_sha, operator_sha):
    need(prepared.get('schema') == 'sol-v11-presentation-prepared-r13'
         and prepared['executionHost'] == context['mapping']['executionHost'], 'r13 presentation preparation required')
    check_provenance(prepared['r13Provenance'], provenance(context, modules, files, manifest_sha, operator_sha))
    raws = {name: unb64(raw) for name, raw in prepared['files'].items()}
    need(set(raws) == set(SOURCE_FILES) | {'presentation-input.json', 'presentation-request-inline.json',
                                         'presentation-prompt-inline.txt'}, 'Presentation staging roster differs')
    state = source_state(raws, modules)
    need(state == prepared['state'], 'Original V11 state differs')
    raw = unb64(prepared['requestB64'])
    body = json.loads(raw)
    need(raw == raws['presentation-request-inline.json'] and sha(raw) == prepared['requestSHA256']
         and body == {'prompt': {'text': raws['presentation-prompt-inline.txt'].decode()}, 'delivery': 'queue', 'resume': True}
         and body['prompt']['text'].endswith(raws['presentation-input.json'].decode())
         and 'Call maestro_present_approval with this exact JSON object unchanged:\n' in body['prompt']['text'],
         'Exact prepared presentation request differs')
    expected = json.loads(raws['presentation-input.json'])
    need(expected == prepared['input'] and expected['intent']['prompt'].encode() == raws['execution-intent.txt']
         and expected['validationRecordID'] == modules['native_recovery_contract_r13'].VALIDATION,
         'Prepared presentation scope differs')
    return prepared
