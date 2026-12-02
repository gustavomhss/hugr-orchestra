"""Pinned V11 definitions and explicit r13 adaptations; no operation on import."""
import ast
import hashlib
import json
from pathlib import Path
import types
import sys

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
    return result

def adapted_checked_inputs(source):
    code = definition(source, 'checked_inputs')
    code = replace_once(code, 'def checked_inputs(raws, state):',
                        'def checked_inputs(raws, state, execution_host):', 'owner input signature')
    return replace_once(code,
        "all(handoff[k] == HOST[k] for k in ('runID', 'jobID', 'attempt'))",
        "all(handoff[k] == execution_host[k] for k in ('runID', 'jobID', 'attempt'))",
        'actual handoff host; original state host stays unchanged')

def adapted_dispatch_check(source):
    code = definition(source, 'checked_dispatch_observation')
    code = replace_once(code, 'def checked_dispatch_observation(raw, expected_sha, state):',
                        'def checked_dispatch_observation(raw, expected_sha, state, execution_host):',
                        'dispatch observation signature')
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
    return replace_once(code, old, new, 'source state versus actual held transport')

def adapted_held_remote(source):
    code = literal(source, 'REMOTE')
    old = """    for state_key, payload_key in [('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt')]:
        _hc_need(str(state[state_key]) == str(payload[payload_key]), 'host binding differs: ' + state_key)"""
    return replace_once(code, old, '    _r13_check_h3_hosts(state)',
                        'H3 current execution host checked separately from original state')

def adapted_owner_remote(source):
    code = literal(source, 'REMOTE')
    old = "need(payload['executionHost'] == {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2, 'workflowSource': '646d10c2def2a1df74e8d4ca8f839abcd464b8e2', 'branch': 'sol-v10-transport'}, 'Pinned current host differs')"
    code = replace_once(code, old,
        "need(payload['executionHost'] == _r13_context['mapping']['executionHost'], 'Actual r13 execution host differs')",
        'owner execution host')
    code = replace_once(code, definition(code, 'check_history'), """def check_history(db):
    return r13_native_preservation(db)
""", 'owner historical record guard')
    return replace_once(code, definition(code, 'check_old_arm'), """def check_old_arm():
    return r13_historical_files()
""", 'owner historical file guard')

def bind_function(code, namespace, name):
    local = dict(namespace)
    exec(compile(code, '<sol-r13-adapted-definition>', 'exec'), local)
    return local[name]

def checked_inputs(modules, files, raws, state, host):
    function = bind_function(adapted_checked_inputs(files['qualified/execution_support_v11.py'].decode()),
                             vars(modules['execution_support_v11']), 'checked_inputs')
    return function(raws, state, host)

def checked_dispatch(modules, files, raw, expected_sha, state, host):
    function = bind_function(adapted_dispatch_check(files['qualified/v11_post_support.py'].decode()),
                             vars(modules['v11_post_support']), 'checked_dispatch_observation')
    return function(raw, expected_sha, state, host)

def checked_held(modules, files, raw, state, host):
    function = bind_function(adapted_checked_held(files['qualified/held_candidate_v11.py'].decode()),
                             vars(modules['held_candidate_v11']), 'checked_held')
    return function(raw, state, host)

def evidence_program(modules, host, state, include_c6):
    common = modules['native_v11_common'].REMOTE_COMMON
    if not include_c6:
        return common
    original = modules['native_recovery_contract_r13'].compose_evidence(
        common, modules['qualified_adapt_delta'].adapt_delta,
        modules['runtime_delta_v10'].REMOTE_RUNTIME_DELTA,
        modules['historical_evidence_v9'].remote_historical_readable_preflight,
        modules['c6_readable_v11'].REMOTE_C6_READABLE, host, state)
    return modules['historical_readonly_view_r13'].adapt_composition(original)

def dispatch_definitions(files):
    source = files['qualified/execution_remote_v11.py'].decode()
    names = [node.name for node in ast.parse(source).body if isinstance(node, ast.FunctionDef)]
    need('execution_preservation' in names, 'Qualified execution guard absent')
    return '\n'.join(definition(source, name) for name in names if name != 'execution_preservation')

def qualified_handoff_function(files):
    source = literal(files['qualified/verify-native-handoff-v11.py'].decode(), 'REMOTE')
    last = "print(json.dumps({'report': report, 'presentation': presentation, 'rendered': rendered}, ensure_ascii=False))"
    source = replace_once(source, last,
                          "return {'report': report, 'presentation': presentation, 'rendered': rendered}",
                          'qualified handoff return adapter')
    return 'def verified_handoff():\n' + ''.join('    ' + line + '\n' for line in source.splitlines())
