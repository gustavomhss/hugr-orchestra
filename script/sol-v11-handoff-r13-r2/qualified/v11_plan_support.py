"""V11 evidence attribution and guarded source composition; no operation on import."""
import base64
import hashlib
import json
from pathlib import Path

import runtime_delta_v10 as historical
from qualified_adapt_delta import adapt_delta

SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
CASE_HEAD = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_TREE = 'e31ac27d009ee9112a62ebce499f7f0b12225614'
HOST = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2,
        'workflowSource': '646d10c2def2a1df74e8d4ca8f839abcd464b8e2', 'branch': 'sol-v10-transport'}
SOURCE_HOST = {'runID': 46811122274, 'jobID': 143221740085, 'attempt': 1}
OLD_PLAN = 'evt_maestro_plan_revision_a1faf4f63f5fd5d5c1078ee440770361966820e6a504ac92182a2c9828bcc701'
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
INTENT_BYTES = 23842
V10_INTENT_SHA = '29aca99641d3f1e0829f29b2db3ccb33e84129dd252769a4b401e5abeabdc932'
HISTORICAL_BINDINGS_SHA = 'f81cd01e5846ff946cf3c10d2d7c87dcbd0e147fd95356a45f47e5e90892184e'
HISTORICAL_STAGE_SHA = '7dea30390473b4cb59604c7ddada186c8283ba4c6082962d08fcba77cec7ce0c'
MAP_SHA = '0a3763214d478393f2ac264257d497019eb4ce80c523a96c687a2674c862ee2c'
BOOTSTRAP_SHA = 'f677cfeabb97556832f6b6ec645205784843700eb0da187e5f896832b5fd8a1f'
BINDING_SHA = 'fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09'
RESTORE_HELPER_SHA = '2e931071b34bb85145d1fb193827816906be5b0cb0ce0a574bab3713dabc1bd2'
INDEX_SHA = '8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992'
ROOT = '/home/runner/work/_temp/sol-native-recovery'
SOURCE_CARD_SHA = 'a61ec8b58049064be766ab3152c5c4abb346e20d46caa06d02825ba5932f58ac'
OLD_REVIEW_SHA = 'f4df7364ef41d542ad36015518bcad2cf0559f775e60115933363c2bc43fdad1'
HISTORICAL_MAPS = {
    'transport-map.json': '8845a7a38dea9776c7f8f7190aa97eb7f9eee249ac9cb2853f191384c930505f',
    'historical-transport-map-v9.json': '0add8aa8a402d7ab11e139e9f835ba19790bc66df3bb7c482144a63ab0760b5d',
}


def need(value, message):
    if not value:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def checked_intent(raw):
    need(isinstance(raw, bytes) and len(raw) == INTENT_BYTES and sha(raw) == INTENT_SHA,
         'Exact owner-reviewed V11 intent is required')
    need(sha(raw[:5681]) == V10_INTENT_SHA, 'V10 intent prefix was changed')
    return raw


def transport_binding():
    return {'schema': 'sol-v11-current-transport-binding', 'executionHost': dict(HOST),
            'sourceHost': dict(SOURCE_HOST), 'mappingSHA256': MAP_SHA,
            'bootstrapSHA256': BOOTSTRAP_SHA, 'restorationBindingSHA256': BINDING_SHA,
            'restoreHelperSHA256': RESTORE_HELPER_SHA, 'preExecutionIndexSHA256': INDEX_SHA,
            'historicalEvidenceRelabeled': False, 'freshNativeC6Required': True}


def checked_current_bindings(bindings):
    need(isinstance(bindings, dict), 'Current V11 bindings are required')
    for field, key in (('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt')):
        need(type(bindings.get(field)) is int and bindings[field] == HOST[key], 'Actual V11 host differs: ' + field)
    for key, value in (('sessionID', SID), ('projectID', PROJECT), ('runtimeRevision', RUNTIME),
                       ('caseHead', CASE_HEAD), ('caseTree', CASE_TREE), ('transportMapSHA256', MAP_SHA)):
        need(bindings.get(key) == value, 'Current V11 binding differs: ' + key)
    need(bindings.get('v11Transport') == transport_binding(), 'Explicit current transport binding differs')
    guard = bindings.get('v11Guard')
    need(isinstance(guard, dict) and set(guard) == {'sourceSHA256', 'preparationSHA256'} and
         all(isinstance(v, str) and len(v) == 64 and set(v) <= set('0123456789abcdef') for v in guard.values()),
         'Qualified V11 permission guard hashes are required')
    return bindings


def checked_delta(stage_raw, bindings):
    """Validate immutable historical evidence and label its old placement explicitly."""
    checked_current_bindings(bindings)
    need(isinstance(stage_raw, bytes) and sha(stage_raw) == HISTORICAL_STAGE_SHA,
         'Original V10 delta stage bytes changed')
    raw = base64.b64decode(bindings.get('historicalRuntimeDeltaBindingsBase64', ''), validate=True)
    need(sha(raw) == HISTORICAL_BINDINGS_SHA, 'Original historical binding bytes changed')
    original = json.loads(raw)
    evidence, supplement = historical.checked_delta(stage_raw, original)
    need(tuple(original[key] for key in ('hostRun', 'hostJob', 'hostAttempt')) ==
         tuple(SOURCE_HOST[key] for key in ('runID', 'jobID', 'attempt')), 'Historical host was relabeled')
    for key in ('sessionID', 'projectID', 'runtimeRevision', 'caseHead', 'caseTree'):
        need(original[key] == bindings[key], 'Historical/current identity differs: ' + key)
    introduction = (
        '## Historical runtime qualification and current V11 placement\n\n'
        'The unchanged stage below belongs to Linux Actions 46811122274/143221740085 attempt 1. '
        'Its phrase Actual host refers only to that original stage. Its receipts, maps, source pins and '
        'qualification results remain historical and are not reassigned.\n\n'
        'V11 runs on Linux Actions 46870857460/143434617692 attempt 2, workflow source '
        + HOST['workflowSource'] + ', branch ' + HOST['branch'] + '. The current transport map SHA-256 '
        + MAP_SHA + ' binds raw bootstrap ' + BOOTSTRAP_SHA + ', restoration binding ' + BINDING_SHA
        + ' and helper ' + RESTORE_HELPER_SHA + '. The guarded native admission rereads the actual '
        'host, preserved files and events, retained V10 arm/child, current index ' + INDEX_SHA
        + ', approved thirteen rules, idle state and fresh durable checkpoint. Fresh V11 C6 is '
        'separately bound to the actual new catalog, plan and current Actions job; this historical '
        'stage does not supply that C6 or any new authority.\n\n'
        '### Verbatim historical stage supplement\n\n')
    return evidence, introduction + supplement


REMOTE_RUNTIME_DELTA = (
    '_r11_execution_host = ' + repr(HOST) + '\n_r11_source_host = ' + repr(SOURCE_HOST)
    + '\n_r11_historical_directory = ' + repr(ROOT + '/operator/native-v11-historical') + '\n'
    + adapt_delta(historical.REMOTE_RUNTIME_DELTA)
)


REMOTE_GUARD = r'''
import importlib.util as _v11_importlib
_v11_guard = payload['v11Guard']
_v11_source = root / 'operator/permissions_v11.py'
if hashlib.sha256(_v11_source.read_bytes()).hexdigest() != _v11_guard['sourceSHA256']:
    raise SystemExit('Qualified V11 permission source bytes differ')
_v11_spec = _v11_importlib.spec_from_file_location('guarded_v11_permissions', _v11_source)
_v11_permissions = _v11_importlib.module_from_spec(_v11_spec)
_v11_spec.loader.exec_module(_v11_permissions)
_v11_q, _v11_bundle, _v11_boundary = _v11_permissions.load_context(
    root / 'operator/continuation_r11.py', root / 'operator/permissions-v11-preparation.json',
    _v11_guard['preparationSHA256'])

def v11_preflight(active_review=None):
    expected_plan = payload.get('expectedPlan')
    if expected_plan is None:
        expected_plan = payload['state']['planRevisionID'] if payload.get('state') else 'evt_maestro_plan_revision_a1faf4f63f5fd5d5c1078ee440770361966820e6a504ac92182a2c9828bcc701'
    return _v11_permissions.preflight(_v11_q, _v11_bundle, _v11_boundary,
        payload['expectedSequence'], True, expected_plan,
        active_review=payload.get('activeReviewGuard') if active_review is None else active_review)

def v11_stage_historical_maps():
    import stat as _v11_stat
    expected = {
      'transport-map.json': '8845a7a38dea9776c7f8f7190aa97eb7f9eee249ac9cb2853f191384c930505f',
      'historical-transport-map-v9.json': '0add8aa8a402d7ab11e139e9f835ba19790bc66df3bb7c482144a63ab0760b5d'}
    supplied = payload['v11HistoricalMaps']
    if set(supplied) != set(expected):
        raise SystemExit('Historical map roster differs')
    directory = root / 'operator/native-v11-historical'
    if directory.is_symlink():
        raise SystemExit('Historical map directory is a symlink')
    directory.mkdir(mode=0o700, exist_ok=True)
    if directory.resolve(strict=True) != directory or _v11_stat.S_IMODE(directory.stat().st_mode) != 0o700:
        raise SystemExit('Historical map directory is not canonical/private')
    for name, digest in expected.items():
        raw = base64.b64decode(supplied[name], validate=True)
        if hashlib.sha256(raw).hexdigest() != digest:
            raise SystemExit('Historical map source bytes differ')
        path = directory / name
        if not path.exists() and not path.is_symlink():
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
            with os.fdopen(fd, 'wb') as output:
                output.write(raw); output.flush(); os.fsync(output.fileno())
        actual, record = _v11_q.regular(path)
        if actual != raw or _v11_stat.S_IMODE(path.stat().st_mode) != 0o400:
            raise SystemExit('Historical map destination bytes/mode differ')
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
'''


def guard_payload(bindings):
    checked_current_bindings(bindings)
    maps = bindings.get('v11HistoricalMaps')
    need(isinstance(maps, dict) and set(maps) == set(HISTORICAL_MAPS), 'Historical map copies absent')
    for name, digest in HISTORICAL_MAPS.items():
        need(sha(base64.b64decode(maps[name], validate=True)) == digest, 'Historical map bytes differ: ' + name)
    return {'v11Guard': dict(bindings['v11Guard']), 'v11HistoricalMaps': dict(maps)}


def review_guard(state, pointer_raw):
    """Bind the separately installed pointer to the current native VALID and card."""
    checked_current_bindings(state)
    pointer = json.loads(pointer_raw)
    need(set(pointer) == {'validationRecordID', 'workCardID', 'workCardHash', 'sourceWorkCardHash', 'runtimeRevision'},
         'Unexpected active-review pointer fields')
    need(pointer['workCardID'] == 'sol-native-scope-recovery-v11' == state['workCardID'] and
         pointer['workCardHash'] == state['workCardHash'] and pointer['sourceWorkCardHash'] == SOURCE_CARD_SHA and
         pointer['runtimeRevision'] == RUNTIME, 'Active review pointer is not the exact current V11 card')
    need(isinstance(pointer['validationRecordID'], str) and pointer['validationRecordID'].startswith('evt_maestro_validation_'),
         'Actual VALID ID required')
    return {'historicalBackupPath': ROOT + '/operator/active-review-v10-before-v11.json',
            'current': {'path': ROOT + '/operator/active-review.json', 'bytes': len(pointer_raw),
                        'sha256': sha(pointer_raw), 'mode': 0o400},
            'expectedValue': pointer, 'validationID': pointer['validationRecordID'],
            'contextRecordID': state['contextRecordID'], 'contextHash': state['contextHash']}
