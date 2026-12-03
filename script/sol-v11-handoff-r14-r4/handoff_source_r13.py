"""Immutable historical definitions and explicit current R14 authority adapters."""
import ast
import hashlib
import json
from pathlib import Path
import types
import sys
import handoff_authority_r14 as authority

ACTIVE_REVIEW_R14 = authority.ACTIVE_REVIEW_PATH
CURRENT_SOURCE_DIRECTORY = authority.CURRENT_SOURCE_DIRECTORY

COLD_MANIFEST = 'c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523'
PLAN_MANIFEST = 'a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71'
EXECUTION_MANIFEST = '9e830fa73d45435d9e5ae9d3b1df985af0cbe0a7ba3daceb7b1c2cfc2756bb5c'
POST_MANIFEST = 'c2444b12922a425638cd49619f44b06eb56cb4287f3294a855716f85442644b3'
RECOVERY_MANIFEST = 'a0bb18a05e7b6b2dc9c0e2b8cb276764099a71b875c5c302444b72b9a8f92f53'
NATIVE_RECOVERY_ADAPTER_MANIFEST = '0cbd66843db8835dc0216b0e8d2a3e6755aaf82be680f365c7ad2e0f42c6f889'
NATIVE_VIEW_HELPER_SHA256 = '9a17b0fe51da7b5a3606d8feb9bcae4ffbf0a009f4858c494b5d7f11f2e9ba68'
NATIVE_OBSERVATION_ADAPTER_MANIFEST = 'd1892b9f9310d32bb2bb816335a98f97d6c32fa0972792975b14272db66a6d8c'
INDEX_EPOCH_HELPER_SHA256 = '7b9a9481b409bd84f97a239eaaf1a067e082bf3a7cf7e8d2c3b6081df122e454'
ORDER = (
    'runtime_authority_v5', 'readable_evidence_v5b', 'historical_evidence_v9',
    'c6_evidence_v5', 'c6_readable_v11', 'runtime_delta_v10', 'qualified_adapt_delta',
    'v11_plan_support', 'native_v11_common', 'generate_native_finish_v11',
    'execution_support_v11', 'v11_post_support', 'held_candidate_v11',
    'continuation_r11', 'permissions_v11', 'native_recovery_contract_r13',
)

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def replace_once(source, old, new, label):
    need(source.count(old) == 1, 'Qualified source anchor differs: ' + label)
    return source.replace(old, new, 1)

def definition(source, name):
    nodes = [node for node in ast.parse(source).body if isinstance(node, ast.FunctionDef) and node.name == name]
    need(len(nodes) == 1 and not nodes[0].decorator_list, 'Expected one plain qualified definition: ' + name)
    node = nodes[0]
    return '\n'.join(source.splitlines()[node.lineno - 1:node.end_lineno]) + '\n'

def literal(source, name):
    matches = [node.value for node in ast.parse(source).body if isinstance(node, ast.Assign)
               and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name)
               and node.targets[0].id == name]
    need(len(matches) == 1, 'Expected one qualified literal: ' + name)
    value = ast.literal_eval(matches[0])
    need(isinstance(value, str), 'Qualified remote must be text')
    return value

def load_bytes(name, raw, path, expected_sha=None):
    need(isinstance(raw, bytes) and (expected_sha is None or sha(raw) == expected_sha),
         'Module bytes differ: ' + name)
    module = types.ModuleType(name)
    module.__file__ = str(path)
    module.__r13_source_sha256__ = sha(raw)
    sys.modules[name] = module
    try:
        exec(compile(raw, str(path), 'exec'), module.__dict__)
    except BaseException:
        sys.modules.pop(name, None)
        raise
    return module

def native_adapter_provenance(files):
    raw = files['native-recovery-adapter-manifest.json']
    need(sha(raw) == NATIVE_RECOVERY_ADAPTER_MANIFEST, 'Qualified native recovery adapter manifest differs')
    manifest = json.loads(raw)
    need(manifest.get('schema') == 'sol-native-review-recovery-source-r13-r2'
         and manifest.get('entrypoint') == 'native_recovery_r13.py'
         and manifest.get('testCount') == 42
         and manifest.get('historicalSourceManifestSHA256') == RECOVERY_MANIFEST,
         'Qualified native recovery adapter identity differs')
    rows = {row['path']: row for row in manifest['files']}
    need(len(rows) == len(manifest['files']), 'Native recovery adapter roster differs')
    contract = rows['native_recovery_contract_r13.py']['sha256']
    remote = rows['native_recovery_remote_r13.py']['sha256']
    need(contract == '1926983315adc13ab57f560c82601070de4b440d935a2a3d2c2d43b0e19983f3'
         and remote == '8a449a9897716133670d0704a84b078e50b6f5a381d4e28ddae6aa60d51a8035'
         and sha(files['qualified/native_recovery_contract_r13.py']) == contract,
         'Historical native recovery authority changed')
    helper = files['historical_readonly_view_r13.py']
    need(len(helper) == rows['historical_readonly_view_r13.py']['bytes']
         and sha(helper) == rows['historical_readonly_view_r13.py']['sha256'] == NATIVE_VIEW_HELPER_SHA256,
         'Qualified historical view helper changed')
    return {'sourceManifestSHA256': NATIVE_RECOVERY_ADAPTER_MANIFEST,
            'historicalSourceManifestSHA256': RECOVERY_MANIFEST,
            'entrypoint': 'native_recovery_r13.py', 'contractSHA256': contract, 'remoteSHA256': remote,
            'viewHelperSHA256': NATIVE_VIEW_HELPER_SHA256, 'testCount': 42}

def observation_adapter_provenance(files):
    raw = files['native-observation-adapter-manifest.json']
    need(sha(raw) == NATIVE_OBSERVATION_ADAPTER_MANIFEST, 'Qualified readonly observer manifest differs')
    manifest = json.loads(raw)
    need(manifest.get('schema') == 'sol-native-review-observer-source-r13-r3'
         and manifest.get('entrypoint') == 'native_observer_r13.py' and manifest.get('testCount') == 66
         and manifest.get('nativeAdmissionSourceManifestSHA256') == NATIVE_RECOVERY_ADAPTER_MANIFEST,
         'Qualified readonly observer identity differs')
    rows = {row['path']: row for row in manifest['files']}
    need(len(rows) == len(manifest['files']), 'Qualified observer source roster differs')
    helper = files['index_stat_epoch_r13.py']
    need(len(helper) == rows['index_stat_epoch_r13.py']['bytes']
         and sha(helper) == rows['index_stat_epoch_r13.py']['sha256'] == INDEX_EPOCH_HELPER_SHA256,
         'Qualified index epoch helper differs')
    native_rows = {row['path']: row for row in json.loads(files['native-recovery-adapter-manifest.json'])['files']}
    need(all(rows[name] == native_rows[name] for name in (
         'native_recovery_r13.py', 'native_recovery_contract_r13.py',
         'native_recovery_remote_r13.py', 'historical_readonly_view_r13.py')),
         'Observer relabeled or changed an original native admission dependency')
    return {'sourceManifestSHA256': NATIVE_OBSERVATION_ADAPTER_MANIFEST,
        'entrypoint': 'native_observer_r13.py', 'testCount': 66,
        'indexEpochHelperSHA256': INDEX_EPOCH_HELPER_SHA256,
        'nativeAdmissionSourceManifestSHA256': NATIVE_RECOVERY_ADAPTER_MANIFEST,
        'originalIndexSHA256': manifest['indexEpoch']['originalSHA256'],
        'observedIndexSHA256': manifest['indexEpoch']['observedSHA256'],
        'normalizedIndexSHA256': manifest['indexEpoch']['normalizedSHA256']}

def load_qualified(files, directory):
    oracle = json.loads(files['qualified-oracles.json'])
    need(oracle['schema'] == 'sol-r13-handoff-qualified-dependencies', 'Qualified oracle schema differs')
    entries = {item['path']: item for item in oracle['files']}
    need(len(entries) == len(oracle['files']) and set(entries) == {
        name for name in files if name.startswith('qualified/')}, 'Qualified source roster differs')
    for name, item in entries.items():
        raw = files[name]
        need(len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'Qualified source changed: ' + name)
    result = {}
    for name in ORDER:
        relative = 'qualified/' + name + '.py'
        result[name] = load_bytes(name, files[relative], Path(directory) / relative, entries[relative]['sha256'])
    native_adapter_provenance(files)
    result['historical_readonly_view_r13'] = load_bytes('historical_readonly_view_r13',
        files['historical_readonly_view_r13.py'], Path(directory) / 'historical_readonly_view_r13.py',
        NATIVE_VIEW_HELPER_SHA256)
    observation_adapter_provenance(files)
    result['index_stat_epoch_r13'] = load_bytes('index_stat_epoch_r13',
        files['index_stat_epoch_r13.py'], Path(directory) / 'index_stat_epoch_r13.py',
        INDEX_EPOCH_HELPER_SHA256)
    result['handoff_authority_r14'] = authority
    result['handoff_source_r14'] = sys.modules[__name__]
    return result

def adapted_checked_inputs(source):
    code = definition(source, 'checked_inputs')
    code = replace_once(code, 'def checked_inputs(raws, state):',
                        'def checked_inputs(raws, state, execution_host):', 'current owner input signature')
    code = replace_once(code, "state['workCardID'] == 'sol-native-scope-recovery-v11'",
                        "state['workCardID'] == 'sol-native-scope-recovery-r14-c2'", 'current qualified card')
    code = replace_once(code, "state['methodVersion'] == 'sol-recovery-20261202-v11'",
                        "state['methodVersion'] == 'sol-recovery-20261202-r14-c2'", 'current qualified method')
    code = replace_once(code, "{k: HOST[k] for k in ('runID', 'jobID', 'attempt')}",
                        "{k: execution_host[k] for k in ('runID', 'jobID', 'attempt')}", 'current state host')
    return replace_once(code,
        "all(handoff[k] == HOST[k] for k in ('runID', 'jobID', 'attempt'))",
        "all(handoff[k] == execution_host[k] for k in ('runID', 'jobID', 'attempt'))",
        'actual fresh handoff host')


def adapted_dispatch_check(source):
    code = definition(source, 'checked_dispatch_observation')
    code = replace_once(code, 'def checked_dispatch_observation(raw, expected_sha, state):',
                        'def checked_dispatch_observation(raw, expected_sha, state, execution_host):',
                        'dispatch observation signature')
    code = replace_once(code, 'checked_current_bindings(state)', '_r14_checked_current_state(state)',
                        'explicit current authority boundary')
    return replace_once(code, "value.get('executionHost') == HOST",
                        "value.get('executionHost') == execution_host", 'actual dispatch host')


def adapted_checked_held(source):
    code = definition(source, 'checked_held')
    code = replace_once(code, 'def checked_held(raw: bytes, state: dict) -> dict:',
                        'def checked_held(raw: bytes, state: dict, execution_host: dict) -> dict:',
                        'held observation signature')
    old = """    for left, right in [('runID', 'hostRun'), ('jobID', 'hostJob'), ('attempt', 'hostAttempt')]:
        _need(str(host[left]) == str(state[right]), 'host binding differs: ' + left)"""
    new = """    for name in ('runID', 'jobID', 'attempt'):
        _need(str(host[name]) == str(execution_host[name]), 'actual r13 host binding differs: ' + name)"""
    code = replace_once(code, old, new, 'source state versus actual held transport')
    return replace_once(code, "held['workCardID'] == CARD", "held['workCardID'] == 'sol-native-scope-recovery-r14-c2'",
                        'qualified current held card')


def adapted_held_remote(source):
    code = literal(source, 'REMOTE')
    old = """    for state_key, payload_key in [('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt')]:
        _hc_need(str(state[state_key]) == str(payload[payload_key]), 'host binding differs: ' + state_key)"""
    code = replace_once(code, old, '    _r13_check_h3_hosts(state)', 'actual current H3 state/host')
    pointer = "root / 'operator/active-review.json'"
    need(code.count(pointer) == 2, 'Exactly two qualified H3 pointer reads required')
    code = code.replace(pointer, 'pathlib.Path(' + repr(ACTIVE_REVIEW_R14) + ')')
    return replace_once(code, "subprocess.run(['bun', '--eval', _HC_NATIVE_READER]",
        "subprocess.run([_r14_native_bun(), '--eval', _HC_NATIVE_READER]", 'qualified actual Bun path')


def adapted_owner_remote(source):
    code = literal(source, 'REMOTE')
    old = "need(payload['executionHost'] == {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2, 'workflowSource': '646d10c2def2a1df74e8d4ca8f839abcd464b8e2', 'branch': 'sol-v10-transport'}, 'Pinned current host differs')"
    code = replace_once(code, old,
        "need(payload['executionHost'] == _r13_context['mapping']['executionHost'], 'Actual R14 execution host differs')",
        'owner execution host')
    code = replace_once(code, definition(code, 'check_history'),
                        'def check_history(db):\n    return r13_native_preservation(db)\n',
                        'owner historical and current native record guard')
    code = replace_once(code, definition(code, 'check_old_arm'),
                        'def check_old_arm():\n    return r13_historical_files()\n',
                        'owner historical file guard')
    code = replace_once(code, "operator = root/'operator'",
                        "operator = pathlib.Path(" + repr(authority.NAMESPACE) + ")", 'fresh owner namespace')
    code = replace_once(code, "tutubom-delegated-owner-v11-attempt.json", "owner-attempt.json", 'fresh owner attempt')
    code = replace_once(code, "tutubom-delegated-owner-v11-result.json", "owner-result.json", 'fresh owner result')
    return code

def bind_function(code, namespace, name):
    local = dict(namespace)
    exec(compile(code, '<sol-r13-adapted-definition>', 'exec'), local)
    return local[name]

def checked_inputs(modules, files, raws, state, host):
    authority.checked_current_state(state)
    function = bind_function(adapted_checked_inputs(files['qualified/execution_support_v11.py'].decode()),
                             vars(modules['execution_support_v11']), 'checked_inputs')
    return function(raws, state, host)

def checked_dispatch(modules, files, raw, expected_sha, state, host):
    authority.checked_current_state(state)
    namespace = dict(vars(modules['v11_post_support']), _r14_checked_current_state=authority.checked_current_state)
    function = bind_function(adapted_dispatch_check(files['qualified/v11_post_support.py'].decode()),
                             namespace, 'checked_dispatch_observation')
    return function(raw, expected_sha, state, host)


def checked_held(modules, files, raw, state, host):
    authority.checked_current_state(state)
    namespace = dict(vars(modules['held_candidate_v11']), checked_held_dispatch=checked_held_dispatch)
    function = bind_function(adapted_checked_held(files['qualified/held_candidate_v11.py'].decode()),
                             namespace, 'checked_held')
    return function(raw, state, host)


def evidence_program(modules, host, state, include_c6=True, *, include_historical=None,
                     authority_bundle=None, files=None):
    if include_historical is not None:
        need(type(include_historical) is bool, 'Explicit historical evidence policy required')
        include_c6 = include_historical
    common = modules['native_v11_common'].REMOTE_COMMON
    if not include_c6:
        return common
    need(authority_bundle is not None and files is not None, 'Separate current authority required for historical composition')
    bound = authority.reconstruct(authority_bundle, files, modules)
    expected = dict(bound['state'])
    if 'validationRecordID' in state:
        expected['validationRecordID'] = bound['authority']['bindings']['validationRecordID']
    need(state == expected and host == bound['authority']['executionHost'], 'Current evidence state differs')
    original = modules['native_recovery_contract_r13'].compose_evidence(
        common, modules['qualified_adapt_delta'].adapt_delta,
        modules['runtime_delta_v10'].REMOTE_RUNTIME_DELTA,
        modules['historical_evidence_v9'].remote_historical_readable_preflight,
        modules['c6_readable_v11'].REMOTE_C6_READABLE, host, bound['historicalState'])
    # Historical runtime/readable evidence uses original808f. report_readback(state)
    # separately verifies the current, actually executed R14 C6 and its own bindings.
    return modules['historical_readonly_view_r13'].adapt_composition(original)


def dispatch_definitions(files):
    source = files['qualified/execution_remote_v11.py'].decode()
    names = [node.name for node in ast.parse(source).body if isinstance(node, ast.FunctionDef)]
    need('execution_preservation' in names, 'Qualified execution guard absent')
    code = '\n'.join(definition(source, name) for name in names if name != 'execution_preservation')
    code = replace_once(code, "root / ('operator/tutubom-delegated-owner-v11-' + name + '.json')",
        "pathlib.Path(" + repr(authority.NAMESPACE) + ") / ('owner-' + name + '.json')", 'fresh owner marker reader')
    code = replace_once(code, "operator = root / 'operator'",
                        "operator = pathlib.Path(" + repr(authority.NAMESPACE) + ")", 'fresh fallback namespace')
    code = replace_once(code, "marker = operator / 'tutubom-first-task-v11-attempt.json'",
        "marker = pathlib.Path(" + repr(authority.NAMESPACE + '/first-task-attempt.json') + ")", 'fresh fallback attempt')
    code = replace_once(code, "result_path = operator / 'tutubom-first-task-v11-result.json'",
        "result_path = pathlib.Path(" + repr(authority.NAMESPACE + '/first-task-result.json') + ")", 'fresh fallback result')
    return replace_once(code, "operator / 'tutubom-first-task-v11-response.private.json'",
                        "operator / 'first-task-response.private.json'", 'fresh fallback raw response')


def qualified_handoff_function(files):
    source = literal(files['qualified/verify-native-handoff-v11.py'].decode(), 'REMOTE')
    last = "print(json.dumps({'report': report, 'presentation': presentation, 'rendered': rendered}, ensure_ascii=False))"
    source = replace_once(source, last,
                          "return {'report': report, 'presentation': presentation, 'rendered': rendered}",
                          'qualified handoff return adapter')
    return 'def verified_handoff():\n' + ''.join('    ' + line + '\n' for line in source.splitlines())

# The following qualified predicate is retained with only the explicit current card.
TOKEN = 'arm-8c5fdaa34bd75d22f966839ebe46f64e'
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
INTENT_BYTES = 23842
TASK_INTENT_HASH = 'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26'

def checked_held_dispatch(held, state, dispatch=None):
    """Additional V11 binding; the qualified H3 validator owns native hold/index/overlay checks."""
    need(held['workCardID'] == 'sol-native-scope-recovery-r14-c2' and held['current']['token'] == TOKEN and
         held['authorization']['data']['taskIntentHash'] == TASK_INTENT_HASH and
         held['reservation']['data']['taskIntentHash'] == TASK_INTENT_HASH, 'Held dispatch is not the authorized V11 intent/token')
    original = held['taskCall']['data']['input']
    need(set(original) == {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'} and
         original['subagent_type'] == 'backend' and isinstance(original['description'], str) and bool(original['description']),
         'Original V11 Task must retain exactly its six approved fields and backend seat')
    raw = original['prompt'].encode()
    need(len(raw) == INTENT_BYTES and sha(raw) == INTENT_SHA and
         sha(b'backend\0' + raw + b'\0') == TASK_INTENT_HASH, 'Actual held Task prompt bytes differ')
    need(original['authorizationID'] == held['authorization']['id'] and
         original['writePaths'] == ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'] and
         held['planRevisionID'] == state['planRevisionID'] and held['contextRecordID'] == state['contextRecordID'] and
         held['validationRecordID'] == state['validationRecordID'], 'Held authority/scope binding differs')
    if dispatch is not None:
        for key, actual in (('authorizationID', held['authorization']['id']),
                            ('executionSessionID', held['executionSessionID']), ('token', held['current']['token']),
                            ('taskCallEventID', held['taskCall']['id']), ('reservationID', held['reservation']['id'])):
            need(dispatch[key] == actual, 'Held result is not the observed first V11 Task: ' + key)
    return held

def held_remote_constants(modules):
    code = modules['held_candidate_v11']._remote_constants()
    return replace_once(code, "_HC_CARD = 'sol-native-scope-recovery-v11'",
                        "_HC_CARD = 'sol-native-scope-recovery-r14-c2'", 'explicit current held card constant')

def adapted_presentation_remote(files):
    code = literal(files['qualified/admit-native-phase-v11.py'].decode(), 'REMOTE')
    code = replace_once(code, "need(phase in ('plan', 'validation', 'review', 'presentation'), 'Unknown phase')",
                        "need(phase == 'presentation', 'Only current R14 presentation admission is allowed')",
                        'presentation-only boundary')
    code = replace_once(code, "operator = root/'operator'",
                        "operator = pathlib.Path(" + repr(authority.NAMESPACE) + ")", 'fresh presentation namespace')
    code = replace_once(code, "marker = operator/('recovery-v11-'+phase+'-admission.json')",
                        "marker = operator/'presentation-attempt.json'", 'fresh immutable presentation attempt')
    code = replace_once(code, "operator/'recovery-v11-presentation-admission.json'",
                        "operator/'presentation-result.json'", 'fresh presentation result boundary')
    start = "artifact = pathlib.Path(state['nativeArtifactDirectory']) if state else operator/'native-revision-v11'"
    end = '# Re-read immediately before the attempt marker; earlier preflight work cannot age the ACK past its limit.'
    need(code.count(start) == code.count(end) == 1, 'Qualified presentation staging anchors differ')
    before, rest = code.split(start, 1); _, after = rest.split(end, 1)
    code = before + '_r14_verify_staged_presentation()\n' + end + after
    code = replace_once(code, "# Exclusive, durable attempt marker is written before the sole POST. Never remove it on failure.",
        "meta.update(r14AuthoritySHA256=payload['r13Provenance']['r14Authority']['authoritySHA256'], " +
        "sourceManifestSHA256=payload['r13Provenance']['adapterManifestSHA256'], " +
        "operatorSourceSHA256=payload['operatorSourceSHA256'])\n" +
        "# Exclusive, durable attempt marker is written before the sole POST. Never remove it on failure.",
        'truthful current presentation source')
    code = replace_once(code, "    os.fsync(output.fileno())\ntry:",
        "    os.fsync(output.fileno())\ndescriptor = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)\n" +
        "try:\n    os.fsync(descriptor)\nfinally:\n    os.close(descriptor)\ntry:",
        'durable presentation attempt directory')
    return replace_once(code, "marker.write_text(json.dumps(meta, ensure_ascii=False)+'\\n')",
        "_r14_save_result(operator/'presentation-result.json', meta)", 'separate durable presentation result')
