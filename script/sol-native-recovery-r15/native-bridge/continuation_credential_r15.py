"""Pure replay for the separately authorized same-host continuation credential."""
import hashlib
import importlib
import json
import math
import os
import re
import sqlite3
import stat
import subprocess
import time
from pathlib import Path

ROOT = '/home/runner/work/_temp/sol-native-recovery'
OUT = ROOT + '/operator/continuation-window-r15/credential'
RECEIPT_PATH = OUT + '/receipt.json'
SCHEMA = 'sol-continuation-credential-receipt-r15'
RENEWAL_SCHEMA = 'sol-continuation-credential-renewal-r15'
STATE = 'refreshed-existing-id'
CID = 'cred_2342217a90011cSCOUs58E33uJ'
LABEL = 'sol-native-tutubom-46773168140'
GATE_SHA = '3b3dc42588d4b5c224d09cc8e517ba29fc3bed03dfc07ed0789ef295d33de679'
BASE_SHA = 'd336d782f6e0832105c5b8807331de29ecead761ffe4d4f4594d923adcb112c8'
DEADLINE = 1796439300
MIN_EXPIRY = DEADLINE + 240
MIN_VALIDITY = 3600
DATABASE = Path(ROOT) / 'orchestra.sqlite'
RUNTIME = Path(ROOT) / 'runtime'
INSPECTION_PATH = OUT + '/inspection.json'
ATTEMPT_PATH = OUT + '/apply-attempt.json'
NATIVE_SOURCE = 'native_refresh_continuation_r15.ts'
STABLE_CURRENT = ('executionHost', 'transportPins', 'gateSHA256', 'receiptSHA256', 'inspectionSHA256',
                  'runtime', 'process', 'cipherFile', 'nativeBinary', 'baselineArtifact', 'hostedReview',
                  'configurationSHA256')
AUTHORING_DB = Path(ROOT) / 'data/orchestra/relay/6d2de99a197af9c167f4291bc31321b4dd341c0c/authoring.sqlite3'


def need(ok, message):
    if not ok:
        raise ValueError('continuation credential: ' + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None


def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()


def canonical(raw):
    value = json.loads(raw)
    need(type(value) is dict and encoded(value) == raw, 'canonical receipt required')
    return value


def changed_rows(before, after):
    need(type(before) is list and type(after) is list and len(before) == len(after) == 9,
         'exact nine credential rows required')
    left = {row.get('id'): row for row in before}
    right = {row.get('id'): row for row in after}
    need(len(left) == len(right) == 9 and left.keys() == right.keys() and CID in left
         and [row.get('id') for row in after] == sorted(right), 'credential identities changed')
    need(all(row.get('valueClass') == 'sealed' and digest(row.get('valueSHA256'))
             and type(row.get('time_updated')) is int for row in (*before, *after)), 'sealed projection required')
    need(all(left[key] == right[key] for key in left if key != CID), 'unrelated credential changed')
    old, new = left[CID], right[CID]
    delta = {key for key in old.keys() | new.keys() if old.get(key) != new.get(key)}
    need(delta == {'time_updated', 'valueSHA256'} and new['time_updated'] > old['time_updated']
         and new.get('integration_id') == 'xai' and new.get('label') == LABEL
         and all(new.get(key) is None for key in ('connector_id', 'method_id', 'active')),
         'same-ID credential delta differs')


def check_receipt(receipt, authorization_raw, native_manifest_sha256, cold):
    host = cold['executionHost']
    need(digest(native_manifest_sha256) and type(receipt) is dict
         and receipt.get('schema') == SCHEMA and receipt.get('state') == STATE
         and receipt.get('sourceManifestSHA256') == native_manifest_sha256
         and receipt.get('executionHost') == host
         and receipt.get('originalColdGateSHA256') == cold['gateSHA256'] == GATE_SHA
         and receipt.get('authorizationSHA256') == sha(authorization_raw)
         and receipt.get('baselineSHA256') == BASE_SHA
         and receipt.get('credentialID') == CID
         and receipt.get('changedCredentialColumns') == ['value', 'time_updated'],
         'receipt lineage or identity differs')
    need(all(receipt.get(key) is False for key in ('nativeInputSubmitted', 'providerTurnSubmitted', 'runtimeRestarted')),
         'continuation must not submit model input or restart runtime')
    for key in ('nativeInspection', 'nativeUpdate', 'nativeVerify'):
        need(type(receipt.get(key)) is dict, 'native ' + key + ' proof required')
    need(receipt['nativeInspection'].get('mode') == 'inspect'
         and receipt['nativeUpdate'].get('mode') == 'apply'
         and receipt['nativeVerify'].get('mode') == 'verify', 'native operation phases differ')
    before, after = receipt.get('beforeCurrent'), receipt.get('afterCurrent')
    need(type(before) is dict and type(after) is dict, 'before and after current snapshots required')
    need(before.get('executionHost') == after.get('executionHost') == host
         and before.get('gateSHA256') == after.get('gateSHA256') == cold['gateSHA256']
         and before.get('receiptSHA256') == after.get('receiptSHA256') == cold['receiptSHA256']
         and before.get('transportPins') == after.get('transportPins') == cold['transportPins'],
         'original COLD and transport binding changed')
    need({key: before.get(key) for key in ('runtime', 'process', 'cipherFile', 'nativeBinary',
             'baselineArtifact', 'hostedReview', 'configurationSHA256')}
         == {key: after.get(key) for key in ('runtime', 'process', 'cipherFile', 'nativeBinary',
             'baselineArtifact', 'hostedReview', 'configurationSHA256')},
         'runtime, process, cipher or host binding changed')
    need(type(receipt.get('boundaryBefore')) is dict
         and receipt['boundaryBefore'] == receipt.get('boundaryAfter'),
         'native history, authoring or protected cohort changed')
    boundary = receipt['boundaryBefore']
    need(set(boundary) == {'current', 'database', 'authoring', 'protectedCohortSHA256'}
         and boundary['current'] == {key: before.get(key) for key in STABLE_CURRENT}
         == {key: after.get(key) for key in STABLE_CURRENT}
         and before['credentials'] == cold['credentials']
         and digest(boundary['protectedCohortSHA256'])
         and type(boundary['database']) is dict and type(boundary['authoring']) is dict
         and boundary['database'].get('pendingInputs') == 0
         and boundary['database'].get('enabledSchedules') == 0
         and boundary['database'].get('runningScheduledTasks') == 0
         and boundary['database'].get('preservedPrefixes')
         and boundary['database'].get('aggregateHeads')
         and digest(boundary['database'].get('schemaSHA256'))
         and boundary['database'].get('nonCredentialTables')
         and digest(boundary['authoring'].get('schemaSHA256'))
         and boundary['authoring'].get('tables'), 'complete preserved native and authoring boundary required')
    changed_rows(before.get('credentials'), after.get('credentials'))
    expiry = receipt.get('candidateExpiresAtEpoch')
    need(type(expiry) in (int, float) and math.isfinite(expiry) and expiry >= MIN_EXPIRY
         and receipt['nativeVerify'].get('candidateExpiresAtEpoch') == expiry,
         'candidate does not cover the authorized window')
    for field, mode in (('nativeInspection', 'inspect'), ('nativeUpdate', 'apply'), ('nativeVerify', 'verify')):
        expected = {'schema': 'sol-native-continuation-credential-api-r15', 'mode': mode,
            'credentialID': CID, 'providerID': 'xai', 'label': LABEL,
            'metadataSHA256': 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1',
            'rawCredentialCount': 9, 'otherEncryptedPlaceholderCount': 8,
            'targetBeforeDecodedKey': True, 'targetAfterDecodedKey': True,
            'otherCredentialCiphertextsUnchanged': True, 'identityPreserved': True,
            'storedKeyMatchesCandidate': mode != 'inspect', 'nativeUpdateCount': int(mode == 'apply')}
        if mode != 'inspect':
            expected['candidateExpiresAtEpoch'] = expiry
        need(receipt[field] == expected, 'actual native update proof differs')
    need(receipt.get('providerProbe') == {'url': 'https://api.x.ai/v1/models', 'httpStatus': 200,
         'model': 'grok-4.7', 'modelPresent': True}, 'actual candidate model-presence probe required')
    return expiry


def verify_current(credential_contract, cold_bundle, restoration_proof, live_current, raw_receipt, *,
                   authorization_raw, native_manifest_sha256, cold_manifest_sha256,
                   qualifier, now, require_valid):
    """Replay immutable COLD proof and bind the new nine-row projection to its receipt."""
    need(type(now) in (int, float) and math.isfinite(now) and type(require_valid) is bool,
         'explicit current time and validity policy required')
    receipt = canonical(raw_receipt)
    cold = credential_contract.validate_bundle(cold_bundle, restoration_proof,
        source_manifest_sha=cold_manifest_sha256, qualifier=qualifier)
    importlib.import_module('continuation_window_r15').owner_authorization(
        authorization_raw, cold['executionHost'], now)
    expiry = check_receipt(receipt, authorization_raw, native_manifest_sha256, cold)
    after = receipt['afterCurrent']
    need(live_current.get('credentials') == after.get('credentials')
         and all(live_current.get(key) == after.get(key) for key in STABLE_CURRENT),
         'live current state differs from exact post-update readback')
    historical = {**live_current, 'credentials': cold['credentials']}
    checked = credential_contract.verify_current(cold_bundle, restoration_proof, historical,
        now=now, require_valid=False, source_manifest_sha=cold_manifest_sha256, qualifier=qualifier)
    credential_contract.credentials(live_current['credentials'], sealed=True)
    if require_valid:
        need(expiry - now >= MIN_VALIDITY, 'continuation credential validity insufficient')
    return {**checked, 'current': live_current, 'credentials': live_current['credentials'],
            'candidateExpiresAtEpoch': expiry,
            'originalCandidateExpiresAtEpoch': cold['candidateExpiresAtEpoch'],
            'remainingValiditySeconds': expiry - now,
            'requiredValiditySeconds': MIN_VALIDITY if require_valid else 0,
            'continuationRenewal': {'schema': RENEWAL_SCHEMA, 'receiptSHA256': sha(raw_receipt),
                'sourceManifestSHA256': native_manifest_sha256,
                'authorizationSHA256': sha(authorization_raw),
                'originalColdGateSHA256': cold['gateSHA256'], 'executionHost': cold['executionHost']}}


def _private_file(guard, path, mode):
    return guard.regular(Path(path), mode=mode)


def _context(env, transport):
    need(Path(transport) == Path(ROOT) / 'operator/transport-r15', 'exact original transport path required')
    campaign = env['campaign']
    bundle = env['common'].parsed(env['common'].unpack(campaign['bundle']['cold']))
    restoration_bundle = env['common'].parsed(env['common'].unpack(campaign['bundle']['restoration']))
    restoration = campaign['restoration']
    directories = env['directories']
    context = env['credentialsEntry'].context_from_bundle(bundle, restoration_bundle,
        directories['credentials'], env['dependencyPins']['credentials'], directories['restorer'],
        env['dependencyPins']['restorer'], directories['legacyRestorer'])
    need(context['restorationProof'] == restoration, 'original restoration proof differs')
    return bundle, restoration, context


def _identity(path):
    info = Path(path).lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, 'physical database identity required')
    return {key: getattr(info, key) for key in ('st_dev', 'st_ino', 'st_mode', 'st_uid', 'st_gid')}


def _snapshot_db(context, env):
    q = context['q']
    with sqlite3.connect(DATABASE.as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON')
        data_version = db.execute('PRAGMA data_version').fetchone()[0]
        db.execute('BEGIN')
        need(db.execute('PRAGMA quick_check').fetchall() == [('ok',)], 'database integrity changed')
        journal_mode = db.execute('PRAGMA journal_mode').fetchone()[0]
        tables = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        schema = list(db.execute('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name'))
        noncredential = {name: q.table_digest(db, name) for name in tables if name != 'credential'}
        cursor = db.execute('SELECT * FROM credential ORDER BY id')
        columns = [column[0] for column in cursor.description]
        credential_rows = []
        for values in cursor:
            row = dict(zip(columns, values)); ciphertext = row.pop('value')
            need(isinstance(ciphertext, str) and ciphertext.startswith('enc:v1:'), 'sealed credential projection required')
            credential_rows.append({**row, 'valueClass': 'sealed', 'valueSHA256': sha(ciphertext.encode())})
        env['credentials'].credentials(credential_rows, sealed=True)
        preserved = context['restorer'].verify_preserved_prefixes(db, context['binding'])
        aggregate_heads = []
        for (aggregate,) in db.execute('SELECT DISTINCT aggregate_id FROM event ORDER BY aggregate_id'):
            head = db.execute('SELECT id,seq,type,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 1',
                              (aggregate,)).fetchone()
            if head:
                aggregate_heads.append({'aggregateID': aggregate, 'eventID': head[0], 'sequence': head[1],
                                        'type': head[2], 'sealHash': head[3]})
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        enabled = db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone()[0]
        running = db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()[0]
        need(pending == 0 and enabled == 0 and running == 0, 'pending native work is present')
        snapshot = {'schemaSHA256': sha(q.canonical(schema)), 'nonCredentialTables': noncredential,
            'credentials': credential_rows, 'journalMode': journal_mode,
            'aggregateHeads': aggregate_heads, 'preservedPrefixes': preserved,
            'pendingInputs': pending, 'enabledSchedules': enabled, 'runningScheduledTasks': running}
        db.rollback()
        need(db.execute('PRAGMA data_version').fetchone()[0] == data_version, 'database changed during read')
    snapshot['identity'] = _identity(DATABASE)
    return snapshot


def _snapshot_authoring(q):
    with sqlite3.connect(AUTHORING_DB.as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        need(db.execute('PRAGMA quick_check').fetchall() == [('ok',)], 'authoring database integrity changed')
        schema = list(db.execute('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name'))
        tables = {name: q.table_digest(db, name) for (name,) in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")}
    return {'identity': _identity(AUTHORING_DB), 'schemaSHA256': sha(q.canonical(schema)), 'tables': tables}


def _current(env, bundle, restoration, context, *, expected=None):
    context['q'].idle()
    env['credentialRuntime'].installed_identity(context)
    current = env['credentialRuntime'].capture_current(bundle, restoration, context)
    if expected is not None:
        need(all(current.get(key) == expected.get(key) for key in STABLE_CURRENT)
             and current['credentials'] == expected['credentials'], 'current native boundary changed')
    env['credentials'].verify_current(bundle, restoration,
        {**current, 'credentials': env['credentials'].validate_bundle(bundle, restoration,
            source_manifest_sha=env['dependencyPins']['credentials'], qualifier=env['qualifier'])['credentials']},
        now=time.time(), require_valid=False, source_manifest_sha=env['dependencyPins']['credentials'],
        qualifier=env['qualifier'])
    return current


def _boundary(current, database, authoring):
    return {'current': {key: current[key] for key in STABLE_CURRENT},
            'database': {key: value for key, value in database.items() if key != 'credentials'},
            'authoring': authoring}

def _captures(env, bundle, restoration, context, *, expected=None):
    current = _current(env, bundle, restoration, context, expected=expected)
    database = _snapshot_db(context, env)
    need(database['credentials'] == current['credentials'], 'credential snapshot changed during capture')
    authoring = _snapshot_authoring(context['q'])
    boundary = _boundary(current, database, authoring)
    boundary['protectedCohortSHA256'] = sha(encoded(context['restorer'].verify_cohort_files(context['binding'])))
    return current, database, boundary


def _native(env, context, current, mode, *, key=None, expiry=None, inspection_sha=None):
    source = env['files'][NATIVE_SOURCE]
    binary = current['nativeBinary']['path']
    native_env = context['cold'].native_environment(context['binding'], context['restorationProof']['executionHost'])
    target = next(row for row in current['credentials'] if row['id'] == CID)
    request = {'mode': mode, 'credentialID': CID, 'providerID': 'xai', 'label': LABEL,
        'keyMetadata': {'type': 'key'}, 'metadataSHA256': 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1',
        'beforeCiphertextSHA256': target['valueSHA256']}
    if key is not None:
        request.update(key=key, expiresAtEpoch=expiry)
    if inspection_sha is not None:
        request['inspectionSHA256'] = inspection_sha
    result = subprocess.run([binary, '--eval', source.decode()], cwd=RUNTIME / 'packages/core', env=native_env,
        input=context['q'].canonical(request), stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
    prefix = b'SOL_CONTINUATION_CREDENTIAL_R15='
    rows = [line[len(prefix):] for line in result.stdout.splitlines() if line.startswith(prefix)]
    need(result.returncode == 0 and len(rows) == 1 and len(rows[0]) < 16384, 'native continuation operation uncertain')
    value = json.loads(rows[0])
    expected = {'schema': 'sol-native-continuation-credential-api-r15', 'mode': mode,
        'credentialID': CID, 'providerID': 'xai', 'label': LABEL,
        'metadataSHA256': 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1',
        'rawCredentialCount': 9, 'otherEncryptedPlaceholderCount': 8,
        'targetBeforeDecodedKey': True, 'targetAfterDecodedKey': True,
        'otherCredentialCiphertextsUnchanged': True, 'identityPreserved': True,
        'storedKeyMatchesCandidate': mode != 'inspect', 'nativeUpdateCount': int(mode == 'apply')}
    if mode != 'inspect':
        expected['candidateExpiresAtEpoch'] = expiry
    need(value == expected, 'native continuation readback differs')
    return value


def _make_directory(guard):
    path = Path(OUT)
    if not os.path.lexists(path):
        path.mkdir(mode=0o700)
        fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    info = path.lstat()
    need(path.resolve(strict=True) == path and path.is_dir() and info.st_nlink == 2
         and info.st_uid == os.getuid() and (info.st_mode & 0o777) == 0o700,
         'exclusive private continuation output directory required')


def _exclusive(path, value):
    raw = encoded(value)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return raw


def inspect(env, authorization_raw, transport):
    window = env['continuationWindow']
    checked = window._owner(env, authorization_raw)
    bundle, restoration, context = _context(env, transport)
    current, before_database, before_boundary = _captures(env, bundle, restoration, context)
    need(current['credentials'] == env['campaign']['cold']['credentials'],
         'Continuation must begin with the original nine COLD credential rows')
    need(current['executionHost'] == checked['executionHost'], 'authorized host differs from COLD host')
    _make_directory(env['guard'])
    inspection = {'schema': SCHEMA, 'state': 'inspected-not-applied',
        'sourceManifestSHA256': env['manifestSHA256'], 'executionHost': current['executionHost'],
        'originalColdGateSHA256': current['gateSHA256'], 'authorizationSHA256': sha(authorization_raw),
        'baselineSHA256': BASE_SHA, 'beforeCurrent': current, 'boundaryBefore': before_boundary,
        'nativeInspection': _native(env, context, current, 'inspect'),
        'nativeInputSubmitted': False, 'providerTurnSubmitted': False, 'runtimeRestarted': False}
    after, after_database, after_boundary = _captures(env, bundle, restoration, context, expected=current)
    inspection['afterCurrent'] = after
    inspection['boundaryAfter'] = after_boundary
    need(before_database == after_database, 'native read-only inspection changed database')
    need(inspection['boundaryBefore'] == inspection['boundaryAfter'], 'read-only inspection changed current boundary')
    raw = _exclusive(Path(INSPECTION_PATH), inspection)
    return inspection


def apply(env, authorization_raw, transport, inspection_raw, key, expiry):
    window = env['continuationWindow']
    checked = window._owner(env, authorization_raw)
    bundle, restoration, context = _context(env, transport)
    need(type(key) is str and 0 < len(key) < 16384 and not any(ord(ch) < 32 or ord(ch) == 127 for ch in key)
         and type(expiry) in (int, float) and math.isfinite(expiry) and expiry >= MIN_EXPIRY,
         'bounded candidate with approved expiry required')
    inspection_path = Path(INSPECTION_PATH)
    need(_private_file(env['guard'], inspection_path, 0o600) == inspection_raw
         and sha(inspection_raw) == sha(encoded(canonical(inspection_raw))), 'exact physical inspection required')
    inspection = canonical(inspection_raw)
    need(inspection.get('schema') == SCHEMA and inspection.get('state') == 'inspected-not-applied'
         and inspection.get('sourceManifestSHA256') == env['manifestSHA256']
         and inspection.get('executionHost') == checked['executionHost']
         and inspection.get('originalColdGateSHA256') == env['campaign']['cold']['gateSHA256']
         and inspection.get('authorizationSHA256') == sha(authorization_raw), 'approved exact inspection lineage required')
    need(not os.path.lexists(ATTEMPT_PATH), 'continuation apply already attempted; reconcile receipt')
    before, before_database, before_boundary = _captures(env, bundle, restoration, context,
                                                         expected=inspection['afterCurrent'])
    need(before_boundary == inspection['boundaryAfter'], 'native boundary changed after inspection')
    probe = context['q'].probe(key, expiry)
    window._owner(env, authorization_raw)
    attempt = {'schema': SCHEMA, 'state': 'attempted', 'sourceManifestSHA256': env['manifestSHA256'],
        'executionHost': before['executionHost'], 'inspectionSHA256': sha(inspection_raw),
        'authorizationSHA256': sha(authorization_raw), 'nativeUpdateCount': 1,
        'nativeInputSubmitted': False, 'providerTurnSubmitted': False, 'automaticRetryPermitted': False}
    attempt_raw = _exclusive(Path(ATTEMPT_PATH), attempt)
    updated = _native(env, context, before, 'apply', key=key, expiry=expiry,
                      inspection_sha=sha(inspection_raw))
    after_update = _current(env, bundle, restoration, context)
    need(all(before.get(name) == after_update.get(name) for name in STABLE_CURRENT)
         and after_update['credentials'] != before['credentials'], 'credential update changed unrelated state')
    verified = _native(env, context, after_update, 'verify', key=key, expiry=expiry)
    after, after_database, after_boundary = _captures(env, bundle, restoration, context, expected=after_update)
    columns = context['q'].same_id_delta(before_database, after_database)
    need(columns == ['value', 'time_updated'], 'same-ID update changed unexpected credential fields')
    receipt = {'schema': SCHEMA, 'state': STATE, 'sourceManifestSHA256': env['manifestSHA256'],
        'executionHost': after['executionHost'], 'originalColdGateSHA256': after['gateSHA256'],
        'baselineSHA256': BASE_SHA, 'authorizationSHA256': sha(authorization_raw), 'credentialID': CID,
        'candidateExpiresAtEpoch': expiry, 'beforeCurrent': before, 'afterCurrent': after,
        'boundaryBefore': before_boundary, 'boundaryAfter': after_boundary,
        'providerProbe': probe,
        'nativeInspection': inspection['nativeInspection'], 'nativeUpdate': updated, 'nativeVerify': verified,
        'applyAttemptSHA256': sha(attempt_raw), 'changedCredentialColumns': columns,
        'nativeInputSubmitted': False, 'providerTurnSubmitted': False, 'runtimeRestarted': False}
    check_receipt(receipt, authorization_raw, env['manifestSHA256'], env['campaign']['cold'])
    raw = _exclusive(Path(RECEIPT_PATH), receipt)
    return receipt
