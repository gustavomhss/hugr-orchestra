"""Source-only r11 bridge for preserved V10 evidence and the current transport.

No work occurs on import. Source composition never performs SSH or native calls.
Historical preparation/C6/map bytes remain unchanged; current host checks use
the independently verified first-dispatch preparation and r11 restoration map.
"""
import ast
import base64
import copy
import hashlib
import importlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
REMOTE_PACKAGE = ROOT / 'operator/post-hold-r11/source'
SOURCE_HOST = {'runID': 46811122274, 'jobID': 143221740085, 'attempt': 1}
STATE_SHA = '95ff8ed9821d3635e67da32c3641a58d1517eee9ba68be95cbb88614185be9c6'
POINTER_SHA = 'f4df7364ef41d542ad36015518bcad2cf0559f775e60115933363c2bc43fdad1'
PINS = {
    'qualified-source/continuation_r11.py': 'f1e10a8007f87a0f1dae82509e00720fa113eaa45e8b46c9e0e45db6ed1e7ee6',
    'qualified-source/held_candidate_v10.py': '0865af9b3c814adce31426633c763b133dcbf84273f9a05c4533fe44e53a41e3',
    'qualified-source/native_v10_common.py': '01304f4720ffd9d1d5bc802d191f72d73cdf2fb521ec7d4bdd2bbd5e5cf40ae7',
    'qualified-source/runtime_delta_v10.py': '28dee740d413800e30cb7d0c4a59252e47195a906c2c596528b9f660c34752f5',
    'qualified-source/historical_evidence_v9.py': '3c0c1b3febcd4f72b6c9dd33388368d38420e2e4ddb3766f309830ceae8358ae',
    'qualified-source/readable_evidence_v5b.py': '1e124190a6b27247fca87b28946125b0f5541511859e7cd41e50de6e5f085faa',
    'qualified-source/runtime_authority_v5.py': '0dcb674ea7c3af2b54660f5c003be327a0462f9fa9e7b17884e69309cfb36716',
    'qualified-source/c6_readable_v10.py': 'e5a7c358922bd999f175a1a4d194edf653be15dc658db0d79f18ca7ff87ee5e5',
    'historical-data/transport-map.json': '8845a7a38dea9776c7f8f7190aa97eb7f9eee249ac9cb2853f191384c930505f',
    'historical-data/historical-transport-map-v9.json': '0add8aa8a402d7ab11e139e9f835ba19790bc66df3bb7c482144a63ab0760b5d',
}


def need(ok, reason):
    if not ok:
        raise ValueError('R11 later transport: ' + reason)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def regular(path, limit=32 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'canonical physical file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and 0 <= before.st_size <= limit, 'bounded owner regular file required')
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    need(len(raw) == before.st_size and (before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns)
         == (after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'file changed during read')
    return raw


def parsed(raw):
    def pairs(values):
        result = {}
        for key, value in values:
            need(key not in result, 'duplicate JSON key')
            result[key] = value
        return result
    def constant(_):
        raise ValueError('Nonfinite JSON')
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=constant)


def validate_package(root, expected_manifest_sha256):
    root = Path(root)
    need(root.is_absolute() and root.resolve(strict=True) == root, 'source package must be canonical')
    raw = regular(root / 'source-manifest.json')
    need(re.fullmatch('[a-f0-9]{64}', expected_manifest_sha256 or '')
         and sha(raw) == expected_manifest_sha256, 'shared source manifest hash differs')
    manifest = parsed(raw)
    need(manifest.get('schema') == 'sol-post-hold-source-r11' and manifest.get('sourceOnly') is True,
         'wrong shared source package')
    rows = manifest.get('files')
    need(isinstance(rows, list) and len({row['path'] for row in rows}) == len(rows), 'duplicate source row')
    indexed = {row['path']: row for row in rows}
    need(set(PINS) <= set(indexed) and 'r11_later_transport.py' in indexed, 'shared source roster incomplete')
    for item in rows:
        relative = Path(item['path'])
        need(not relative.is_absolute() and '..' not in relative.parts and relative.as_posix() == item['path'], 'unsafe source row')
        value = regular(root / relative)
        need(len(value) == item['bytes'] and sha(value) == item['sha256'], 'shared source bytes changed: ' + item['path'])
        if item['path'] in PINS:
            need(item['sha256'] == PINS[item['path']], 'qualified source was repinned')
    return manifest


def _first_module():
    path = HERE / 'qualified-source/continuation_r11.py'
    need(sha(regular(path)) == PINS['qualified-source/continuation_r11.py'], 'first operator source changed')
    spec = importlib.util.spec_from_file_location('_r11_later_first_operator', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _vendors():
    directory = HERE / 'qualified-source'
    for name, expected in PINS.items():
        need(sha(regular(HERE / name)) == expected, 'pinned source or historical map changed: ' + name)
    sys.path.insert(0, str(directory))
    try:
        common = importlib.import_module('native_v10_common')
        held = importlib.import_module('held_candidate_v10')
    finally:
        sys.path.pop(0)
    for name in ('native_v10_common', 'held_candidate_v10', 'runtime_delta_v10', 'historical_evidence_v9',
                 'readable_evidence_v5b', 'runtime_authority_v5', 'c6_readable_v10'):
        module = sys.modules[name]
        expected = directory / (name + '.py')
        need(Path(module.__file__).resolve(strict=True) == expected, 'an unrelated module shadowed qualified source')
    return common, held


def load_context(first_bundle_path, first_bundle_sha256, native_state_path, active_review_path):
    """Offline only. Caller pins this package manifest before importing its factory."""
    manifest_raw = regular(HERE / 'source-manifest.json')
    manifest_sha = sha(manifest_raw)
    validate_package(HERE, manifest_sha)
    first = _first_module()
    bundle_raw = regular(first_bundle_path)
    need(sha(bundle_raw) == first_bundle_sha256, 'actual first-dispatch preparation hash differs')
    bundle = first.validate_bundle(parsed(bundle_raw))
    execution_host = copy.deepcopy(bundle['host'])
    mapping_descriptor = copy.deepcopy(bundle['sources']['mapping'])
    mapping_raw = base64.b64decode(mapping_descriptor['base64'], validate=True)
    mapping = parsed(mapping_raw)
    need(execution_host['runID'] not in (46773168140, 46811122274), 'retired host refused')
    original_raw = regular(native_state_path)
    pointer_raw = regular(active_review_path)
    need(len(original_raw) == 281608 and sha(original_raw) == STATE_SHA, 'historical preparation bytes changed')
    need(len(pointer_raw) == 410 and sha(pointer_raw) == POINTER_SHA, 'actual V10 pointer bytes changed')
    original = parsed(original_raw)
    pointer = parsed(pointer_raw)
    for old, key in (('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt')):
        need(original[old] == SOURCE_HOST[key], 'historical preparation host was relabeled')
    expected = {'sessionID': first.SID, 'projectID': first.PROJECT, 'runtimeRevision': first.RUNTIME,
                'planRevisionID': first.PLAN, 'contextRecordID': first.CONTEXT,
                'contextHash': 'f5b5922dddda40d74f2c49a64396252ee504088659d54bbbe3318ffd7ad45ce7',
                'workCardID': 'sol-native-scope-recovery-v10',
                'workCardHash': '56ae8723dc5ad649c61a19017aff723be8a12f93aecf52d19900983c54718e2b'}
    need(all(original.get(key) == value for key, value in expected.items()), 'native preparation authority differs')
    need(pointer.get('validationRecordID') == first.VALIDATION
         and all(pointer.get(key) == expected[key] for key in ('workCardID', 'workCardHash', 'runtimeRevision')),
         'native VALID/card pointer differs')
    stage = original['runtimeDeltaEvidence']['stage']
    old_map_raw = regular(HERE / 'historical-data/transport-map.json')
    need(stage['transportMapSHA256'] == sha(old_map_raw) and stage['transportMap'] == parsed(old_map_raw),
         'historical runtime stage transport map differs')
    for key, old in (('runID', 'hostRun'), ('jobID', 'hostJob'), ('attempt', 'hostAttempt')):
        need(stage['bindings'][old] == SOURCE_HOST[key], 'historical delta stage host was relabeled')
    native = Path(native_state_path).parent
    card = regular(native / 'work-card.txt')
    intent = regular(native / 'execution-intent.txt')
    need(sha(card) == original['workCardHash'] and sha(intent) == first.INTENT_SHA,
         'original card or frozen intent bytes changed')
    common, held_reader = _vendors()
    state = copy.deepcopy(original)
    state['validationRecordID'] = pointer['validationRecordID']
    return SimpleNamespace(first=first, bundle=bundle, bundle_raw=bundle_raw, bundle_sha256=first_bundle_sha256,
        historical_state_raw=original_raw, historical_state=original, state=state, card_raw=card,
        pointer_raw=pointer_raw, execution_host=execution_host,
        mapping=mapping, mapping_descriptor=mapping_descriptor, mapping_raw=mapping_raw,
        host={**{key: execution_host[key] for key in ('runID', 'jobID', 'attempt')}, 'runtimeRevision': first.RUNTIME},
        source_manifest_sha256=manifest_sha, common=common, held_reader=held_reader)


def transport_payload(context):
    common = context.common
    return {'hostRoot': str(ROOT), 'caseDirectory': str(context.first.CASE), 'sessionID': common.SID,
            'projectID': common.PROJECT, 'runtimeRevision': common.RUNTIME, 'workCardID': common.CARD_ID,
            'runID': context.host['runID'], 'jobID': context.host['jobID'], 'attempt': context.host['attempt'],
            'afterSequence': 7447, 'reportName': common.REPORT_NAME, 'reportSHA256': common.REPORT_SHA,
            'state': copy.deepcopy(context.state)}


def provenance(context):
    return {'schema': 'sol-held-current-transport-r11', 'executionHost': context.execution_host,
            'sourceHost': SOURCE_HOST, 'historicalStateSHA256': STATE_SHA,
            'mappingSHA256': context.bundle['sources']['mapping']['sha256'],
            'bootstrapProofSHA256': context.bundle['sources']['proof']['sha256'],
            'firstPreparationSHA256': context.bundle_sha256,
            'sharedPackageSHA256': context.source_manifest_sha256}


def replace_once(source, old, new, label):
    need(source.count(old) == 1, 'qualified source anchor differs: ' + label)
    return source.replace(old, new, 1)


def check_historical_inventory(first, bundle):
    """Post-dispatch preservation; the H3 reader owns the live Task.IndexPinned check."""
    for item in bundle['inventory']['files']:
        first.verify_file(item)
    binding = first.parse(base64.b64decode(bundle['sources']['binding']['base64'], validate=True))
    for name, digest in (('cohort-manifest.private.json', binding['cohort']['manifestSHA256']),
                         ('supplement-manifest.private.json', binding['supplement']['manifestSHA256'])):
        first.need(first.sha(first.regular(first.ROOT / 'operator/recovery-r11' / name)[0]) == digest,
                   'Installed source manifest changed')
    first.need(first.sha(first.git(first.CASE, 'show-ref', '--head')) == first.CASE_REFS_SHA, 'Approved case refs changed')
    for arm in bundle['inventory']['oldArms']:
        directory = first.ROOT / 'data/orchestra/relay' / first.PROJECT / 'arms' / arm['token']
        first.need(directory.resolve(strict=True) == directory, 'Historical arm directory changed')
        actual = sorted(path.relative_to(directory).as_posix() for path in directory.rglob('*')
                        if path.is_file() or path.is_symlink())
        first.need(actual == sorted(item['file'] for item in arm['files']), 'Historical arm inventory changed')
        for item in arm['files']:
            first.verify_file({**item, 'path': str(directory / item['file'])})


def _function_source(name):
    source = regular(Path(__file__).resolve()).decode()
    tree = ast.parse(source)
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == name)
    return ast.get_source_segment(source, function)


def adapt_delta(source):
    # Historical checked_host_api/stage/map/C6 identities remain untouched.
    source = replace_once(source, "directory = SPEC['root'] + '/operator/tutubom-recovery-v10'",
        "directory = _r11_historical_directory", 'historical map directory')
    source = replace_once(source, "SPEC['root'] + '/operator/rehost-v10/cohort-manifest.private.json'",
        "SPEC['root'] + '/operator/recovery-r11/cohort-manifest.private.json'", 'cohort manifest location')
    source = replace_once(source, "str(expected_identity['hostJob']), 'actual Actions job marker differs'",
        "str(_r11_execution_host['jobID']), 'actual Actions job marker differs'", 'current job marker')
    source = replace_once(source, "os.environ[variable] == str(expected_identity[key]), 'Actions environment differs'",
        "os.environ[variable] == str(_r11_execution_host[{'hostRun': 'runID', 'hostAttempt': 'attempt'}[key]]), 'Actions environment differs'",
        'current Actions environment')
    old = "            need(str(payload.get(key)) == str(stage['bindings'][bound]), 'actual v9 payload differs')"
    new = """            if key in ('runID', 'jobID', 'attempt'):
                need(str(stage['bindings'][bound]) == str(_r11_source_host[key]), 'historical delta host was relabeled')
                need(str(payload.get(key)) == str(_r11_execution_host[key]), 'actual r11 payload differs')
            else:
                need(str(payload.get(key)) == str(stage['bindings'][bound]), 'native runtime/session/project binding differs')"""
    return replace_once(source, old, new, 'historical versus current payload')


def adapt_held(source):
    old = "        _hc_need(str(state[state_key]) == str(payload[payload_key]), 'host binding differs: ' + state_key)"
    new = """        _hc_need(str(state[state_key]) == str(_r11_source_host[payload_key]), 'historical state host was relabeled: ' + state_key)
        _hc_need(str(payload[payload_key]) == str(_r11_execution_host[payload_key]), 'current r11 host differs: ' + payload_key)"""
    return replace_once(source, old, new, 'held reader current transport')


def checked_held(raw, context):
    """Same H3 validation, with current transport supplied separately from history."""
    source = regular(HERE / 'qualified-source/held_candidate_v10.py').decode()
    tree = ast.parse(source)
    function = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'checked_held')
    code = ast.get_source_segment(source, function)
    code = replace_once(code, 'str(host[left]) == str(state[right])',
                        'str(host[left]) == str(_r11_current_host[left])', 'saved held current host')
    namespace = {**vars(context.held_reader), '_r11_current_host': context.host}
    exec(compile(code, '<r11-held-current-host-validator>', 'exec'), namespace)
    held = namespace['checked_held'](raw, context.state)
    need(held.get('r11Transport') == provenance(context), 'held observation current transport proof differs')
    need(held['executionSessionID'] == context.first.NEW_CHILD and held['authorization']['id'] == context.first.GRANT
         and held['current']['token'] == context.first.TOKEN, 'held result is not the approved V10 dispatch')
    return held


REMOTE_GUARD = r'''
# Actual transport proof is independent of the historical V10 preparation.
import importlib.util as _r11_importlib
_r11_source_path = pathlib.Path(_r11_guard['firstSourcePath'])
need(_r11_source_path.resolve(strict=True) == _r11_source_path and
     hashlib.sha256(_r11_source_path.read_bytes()).hexdigest() == _r11_guard['firstSourceSHA256'],
     'Qualified r11 transport guard source differs')
_r11_spec = _r11_importlib.spec_from_file_location('_r11_preserved_first_operator', _r11_source_path)
_r11_first = _r11_importlib.module_from_spec(_r11_spec)
_r11_spec.loader.exec_module(_r11_first)
_r11_manifest_raw, _ = _r11_first.regular(pathlib.Path(_r11_guard['packagePath']) / 'source-manifest.json')
need(_r11_first.sha(_r11_manifest_raw) == _r11_guard['packageSHA256'], 'Installed shared source manifest differs')
_r11_manifest = _r11_first.parse(_r11_manifest_raw)
need(_r11_manifest.get('schema') == 'sol-post-hold-source-r11', 'Wrong installed shared source schema')
for _r11_row in _r11_manifest['files']:
    _r11_relative = pathlib.PurePosixPath(_r11_row['path'])
    need(not _r11_relative.is_absolute() and '..' not in _r11_relative.parts, 'Unsafe installed source path')
    _r11_first.verify_file({**_r11_row, 'path': str(pathlib.Path(_r11_guard['packagePath']) / _r11_relative)})
_r11_bundle_raw = base64.b64decode(_r11_guard['firstBundleBase64'], validate=True)
need(_r11_first.sha(_r11_bundle_raw) == _r11_guard['firstBundleSHA256'], 'First preparation bytes differ')
_r11_bundle = _r11_first.validate_bundle(_r11_first.parse(_r11_bundle_raw))
_r11_execution_host = _r11_bundle['host']
_r11_source_host = _r11_first.SOURCE_HOST
need(all(payload[key] == _r11_execution_host[key] for key in ('runID', 'jobID', 'attempt')), 'Current payload tuple differs')
need(payload['runtimeRevision'] == _r11_first.RUNTIME and payload['sessionID'] == _r11_first.SID
     and payload['projectID'] == _r11_first.PROJECT, 'Native runtime/session/project differs')
_r11_first.check_host(_r11_bundle)
check_historical_inventory(_r11_first, _r11_bundle)
_r11_first.custody()
_r11_state_raw, _ = _r11_first.regular(_r11_first.ROOT / 'operator/native-inputs-v10/preparation-state.json')
need(_r11_first.sha(_r11_state_raw) == _r11_guard['historicalStateSHA256'], 'Historical state file changed')
_r11_original_state = _r11_first.parse(_r11_state_raw)
need(payload['state'] == {**_r11_original_state, 'validationRecordID': _r11_first.VALIDATION},
     'Historical state or actual VALID was changed in transport')
with _r11_first.database() as _r11_db:
    _r11_first.check_records(_r11_db)
    if _r11_guard['idleRequired']:
        need(_r11_db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,), 'Native input pending')
        need(_r11_db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
             and _r11_db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,), 'Native schedule active')
    if 'expectedSequence' in payload:
        need(type(payload['expectedSequence']) is int and payload['expectedSequence'] > 7447
             and _r11_db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (_r11_first.SID,)).fetchone() == (payload['expectedSequence'],),
             'Actual parent head differs from supplied current boundary')
if _r11_guard['idleRequired']:
    need(_r11_first.get_data('/api/session/active') == {}, 'Native runtime is active')
_r11_historical_directory = str(pathlib.Path(_r11_guard['packagePath']) / 'historical-data')
'''


def remote_prefix(context, held=None, *, require_no_code_review=True):
    """Pure source composition; exactly one legacy JSON stdin framing anchor."""
    need(type(require_no_code_review) is bool, 'explicit held review policy required')
    if held is not None:
        need(held.get('r11Transport') == provenance(context), 'held source belongs to another current context')
    guard = {'packagePath': str(REMOTE_PACKAGE), 'packageSHA256': context.source_manifest_sha256,
             'firstSourcePath': str(REMOTE_PACKAGE / 'qualified-source/continuation_r11.py'),
             'firstSourceSHA256': PINS['qualified-source/continuation_r11.py'],
             'firstBundleBase64': base64.b64encode(context.bundle_raw).decode(),
             'firstBundleSHA256': context.bundle_sha256, 'historicalStateSHA256': STATE_SHA,
             'idleRequired': require_no_code_review}
    common, reader = context.common, context.held_reader
    delta = adapt_delta(common.REMOTE_RUNTIME_DELTA)
    readable = common.remote_historical_readable_preflight(context.state['readableEvidence'])
    if held is None:
        held_source = reader.remote_held_observer()
    else:
        held_source = reader.remote_held_preflight(held, require_no_code_review=require_no_code_review)
    held_source = adapt_held(held_source)
    source = (common.REMOTE_COMMON + '\n' + _function_source('check_historical_inventory')
              + '\n_r11_guard = ' + repr(guard) + '\n' + REMOTE_GUARD
              + '\nos.environ["PATH"] = "/home/runner/.bun/bin:" + os.environ.get("PATH", "/usr/bin:/bin")\n'
              + delta + '\nruntime_delta_observation = runtime_delta_readback(payload["state"]["runtimeDeltaEvidence"])\n'
              + readable + '\n' + common.REMOTE_C6_READABLE + '\n' + held_source)
    need(source.count('payload = json.load(sys.stdin)') == 1, 'shared framing anchor changed')
    return source


def observer_source(context):
    tail = '\nheld_candidate_observation["r11Transport"] = ' + repr(provenance(context)) + '\n'
    tail += """need(held_candidate_observation['executionSessionID'] == _r11_first.NEW_CHILD
     and held_candidate_observation['authorization']['id'] == _r11_first.GRANT
     and held_candidate_observation['current']['token'] == _r11_first.TOKEN, 'Wrong first V10 held result')
need(held_candidate_observation['observation']['parentHead'] == payload['expectedSequence'], 'Parent advanced during held observation')
check_historical_inventory(_r11_first, _r11_bundle)
_r11_first.custody()
need(_r11_first.get_data('/api/session/active') == {}, 'Native runtime became active during held observation')
with _r11_first.database() as _r11_db:
    _r11_first.check_records(_r11_db)
    need(_r11_db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (_r11_first.SID,)).fetchone() == (payload['expectedSequence'],)
         and _r11_db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,),
         'Native boundary changed during held observation')
"""
    return remote_prefix(context) + tail
