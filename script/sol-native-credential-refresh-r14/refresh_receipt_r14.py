"""Pure same-ID refresh proof validation. No I/O, clock lookup, native call or secret decoding."""
import copy
import datetime
import hashlib
import json
import math
import re

SCHEMA = 'sol-native-credential-refresh-r14'
API_SCHEMA = 'sol-native-credential-refresh-api-r14'
COLD_SCHEMA = 'sol-native-credential-cold-rehydration-r13'
COLD_MANIFEST = 'c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523'
CID = 'cred_2342217a90011cSCOUs58E33uJ'
LABEL = 'sol-native-tutubom-46773168140'
METADATA_SHA256 = 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1'
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
STATE_SHA256 = '808f40a7993ee827f467626861e45ce38fef82c397265820c5efd68b76bf3f92'
MIN_VALIDITY = 3600
SOURCE_PINS = {
    'qualifiedCredentialHelperSHA256': '89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55',
    'originalNativeSourceSHA256': '2076457e7f6b2db73e98c93db32116777a5204d70ef3accd3447f773579390ad',
    'nativeRefreshSourceSHA256': '01be74ec35bda818e94a81c2924f0b25dce0d5a08ef30dea5f819e87b9ae16bc',
    'handoffManifestSHA256': '5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be',
    'coldManifestSHA256': COLD_MANIFEST,
}

def need(ok, message):
    if not ok:
        raise ValueError('Qualified credential refresh: ' + message)

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, indent=2) + '\n').encode()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None

def numeric(value):
    return type(value) in (int, float) and math.isfinite(value)

def object_value(value, label):
    """Bytes are required to be canonical; dicts support the writer's pre-save pure gate."""
    if isinstance(value, bytes):
        result = json.loads(value)
        need(isinstance(result, dict) and encoded(result) == value, label + ' raw canonical bytes differ')
        return result, value
    need(isinstance(value, dict), label + ' object or exact canonical bytes required')
    return value, encoded(value)

def host_identity(host):
    need(isinstance(host, dict) and set(host) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'}
         and all(type(host[k]) is int and host[k] > 0 for k in ('runID', 'jobID', 'attempt'))
         and isinstance(host['workflowSource'], str) and re.fullmatch('[a-f0-9]{40}', host['workflowSource'])
         and host['branch'] == 'sol-v10-transport', 'actual execution host identity differs')

def rows(value):
    need(isinstance(value, list) and len(value) == 9, 'exact nine credential rows required')
    need(all(isinstance(row, dict) and isinstance(row.get('id'), str) for row in value), 'credential row shape differs')
    result = {row['id']: row for row in value}
    need(len(result) == 9 and CID in result, 'credential identity roster differs')
    need([row['id'] for row in value] == sorted(result), 'credential projection order differs')
    for row in value:
        need('value' not in row and 'key' not in row and row.get('valueClass') == 'sealed'
             and digest(row.get('valueSHA256')), 'only sealed credential descriptors may be retained')
    target = result[CID]
    need(target.get('integration_id') == 'xai' and target.get('label') == LABEL
         and all(target.get(key) is None for key in ('connector_id', 'method_id', 'active')),
         'original same-ID credential identity differs')
    return result

def custody(value, now):
    need(isinstance(value, dict) and value.get('operatorFilesDurable') is True
         and numeric(value.get('receivedAt')) and 0 <= now - value['receivedAt'] <= 900,
         'actual durable custody is stale or absent')
    need(isinstance(value.get('checkpointID'), str) and re.fullmatch('[a-f0-9]{32}', value['checkpointID'])
         and digest(value.get('ciphertextSHA256')) and type(value.get('ciphertextBytes')) is int
         and value['ciphertextBytes'] > 0, 'durable checkpoint identity is absent')
    return value

def stable_guard(value, host, head, now):
    need(value.get('schema') == 'sol-v11-handoff-r13-phase-readback'
         and value.get('executionHost') == host and value.get('parentHead') == head
         and value.get('sourceStateSHA256') == STATE_SHA256
         and value.get('postTask') is False and value.get('idleRequired') is True
         and value.get('terminalRequired') is True and value.get('nativeAuthorityCreated') is False,
         'original pre-R14 idle authority guard differs')
    need(digest(value.get('coldGateSHA256')), 'immutable historical COLD gate reference absent')
    result = copy.deepcopy(value)
    custody(result['runtime']['custody'], now)
    del result['runtime']['custody']
    return result

def api_readback(value, mode, count):
    need(isinstance(value, dict) and value.get('schema') == API_SCHEMA and value.get('mode') == mode
         and value.get('credentialID') == CID and value.get('providerID') == 'xai' and value.get('label') == LABEL
         and value.get('metadataSHA256') == METADATA_SHA256
         and type(value.get('rawCredentialCount')) is int and value['rawCredentialCount'] == 9
         and type(value.get('otherEncryptedPlaceholderCount')) is int and value['otherEncryptedPlaceholderCount'] == 8
         and type(value.get('nativeUpdateCount')) is int and value['nativeUpdateCount'] == count,
         'actual native credential API identity/count differs')
    need(all(value.get(key) is True for key in (
        'targetBeforeDecodedKey', 'targetAfterDecodedKey', 'otherCredentialCiphertextsUnchanged',
        'identityPreserved', 'storedKeyMatchesCandidate')), 'actual native same-ID key verification absent')

def validate_receipt(value, original_cold_receipt, expected_manifest_sha, expected_host, now, require_valid=True):
    """Return the proved new sealed projection and expiry; never relabel historical COLD."""
    value, raw = object_value(value, 'refresh receipt')
    cold, cold_raw = object_value(original_cold_receipt, 'original COLD receipt')
    need(digest(expected_manifest_sha) and numeric(now) and type(require_valid) is bool,
         'exact qualified source, current time and explicit validity mode required')
    host_identity(expected_host)
    need(value.get('schema') == SCHEMA and value.get('state') == 'refreshed-existing-id'
         and value.get('sourceManifestSHA256') == expected_manifest_sha
         and value.get('executionHost') == expected_host
         and value.get('oldColdReceiptSHA256') == sha(cold_raw)
         and value.get('credentialID') == CID and value.get('providerID') == 'xai'
         and value.get('label') == LABEL and value.get('metadataSHA256') == METADATA_SHA256,
         'qualified refresh identity or historical raw link differs')
    need(cold.get('schema') == COLD_SCHEMA and cold.get('state') == 'cold-rehydrated-existing-id'
         and cold.get('sourcePins', {}).get('sourceManifestSHA256') == COLD_MANIFEST
         and cold.get('executionHost') == expected_host and cold.get('credentialID') == CID
         and cold.get('nativeUpdateCount') == 1, 'original qualified COLD receipt differs')
    need(value.get('sourcePins') == SOURCE_PINS, 'exact qualified source composition pins differ')
    head = value.get('expectedParentHead')
    need(type(head) is int and head == 7596, 'this source revision only permits the actual pre-R14 terminal7596')
    before, after = value['before'], value['after']
    need(digest(value.get('originalColdGateSHA256'))
         and value['originalColdGateSHA256'] == before['guard']['coldGateSHA256'] == after['guard']['coldGateSHA256'],
         'separate immutable original COLD gate link differs')
    need(set(before) == set(after) == {'guard', 'process', 'database'}, 'complete before/after boundary required')
    bdb, adb = before['database'], after['database']
    need(isinstance(bdb, dict) and isinstance(adb, dict)
         and {key: item for key, item in bdb.items() if key != 'credentials'} ==
             {key: item for key, item in adb.items() if key != 'credentials'},
         'unrelated native database state changed')
    need(not any(key in bdb or key in adb for key in ('parentHead', 'currentChildHead', 'oldChildHead'))
         and bdb.get('sessionHeads', {}).get(SID) == head and bdb.get('pendingInputs') == 0
         and digest(bdb.get('schemaSHA256')) and digest(bdb.get('migrationJournalSHA256'))
         and isinstance(bdb.get('nonCredentialTables'), dict) and bdb['nonCredentialTables'],
         'complete current native database projection required')
    need(bdb['credentials'] == cold['after']['database']['credentials'],
         'before credentials are not exactly the retained original COLD after projection')
    old, new = rows(bdb['credentials']), rows(adb['credentials'])
    need(set(old) == set(new) and all(old[key] == new[key] for key in old if key != CID),
         'another credential row changed')
    changed = sorted(key for key in set(old[CID]) | set(new[CID]) if old[CID].get(key) != new[CID].get(key))
    need(changed == ['time_updated', 'valueSHA256'] and value.get('changedCredentialColumns') == ['value', 'time_updated'],
         'only native value/time_updated may change')
    try:
        completed = datetime.datetime.fromisoformat(value['completedAt'])
    except (ValueError, TypeError, KeyError):
        raise ValueError('Qualified credential refresh: actual completion timestamp required') from None
    need(completed.tzinfo is not None and completed.timestamp() <= now, 'completion timestamp is naive or future')
    completed_at = completed.timestamp()
    need(type(new[CID].get('time_updated')) is int and type(old[CID].get('time_updated')) is int
         and old[CID]['time_updated'] < new[CID]['time_updated'] <= int(completed_at * 1000) + 1000,
         'native update time differs')
    expiry, prior = value.get('candidateExpiresAtEpoch'), value.get('previousCandidateExpiresAtEpoch')
    need(numeric(expiry) and numeric(prior) and prior == cold.get('candidateExpiresAtEpoch')
         and expiry > prior and expiry - completed_at >= MIN_VALIDITY
         and type(value.get('minimumRemainingValiditySeconds')) is int
         and value['minimumRemainingValiditySeconds'] == MIN_VALIDITY,
         'actual renewed candidate expiry does not meet the qualified policy')
    if require_valid:
        need(expiry - now >= MIN_VALIDITY, 'renewed credential has insufficient current admission validity')
    need(before['process'] == after['process'] == before['guard']['runtime']['process'] == after['guard']['runtime']['process'],
         'existing native server process was restarted or changed')
    need(stable_guard(before['guard'], expected_host, head, completed_at) ==
         stable_guard(after['guard'], expected_host, head, completed_at), 'noncustody authority/host boundary changed')
    need(value.get('providerProbe') == {'url': 'https://api.x.ai/v1/models', 'httpStatus': 200,
         'model': 'grok-4.7', 'modelPresent': True}, 'actual independent provider model probe differs')
    api_readback(value['nativeUpdateReadback'], 'apply', 1)
    api_readback(value['freshProcessReadback'], 'verify', 0)
    need(type(value.get('nativeUpdateCount')) is int and value['nativeUpdateCount'] == 1
         and all(value.get(key) is True for key in (
             'otherCredentialRowsUnchanged', 'unrelatedDatabaseTablesUnchanged', 'nativeHistoryUnchanged'))
         and all(value.get(key) is False for key in (
             'nativeInputSubmitted', 'providerTurnSubmitted', 'runtimeRestarted', 'coldReceiptRewritten')),
         'refresh preservation flags differ')
    return {'schema': 'sol-native-credential-refresh-validated-r14',
        'sourceManifestSHA256': expected_manifest_sha, 'executionHost': copy.deepcopy(expected_host),
        'refreshReceiptSHA256': sha(raw), 'oldColdReceiptSHA256': sha(cold_raw),
        'credentialID': CID, 'credentials': copy.deepcopy(adb['credentials']),
        'candidateExpiresAtEpoch': expiry, 'previousCandidateExpiresAtEpoch': prior,
        'minimumRemainingValiditySeconds': MIN_VALIDITY, 'remainingValiditySeconds': expiry - now,
        'validityRequired': require_valid, 'expectedParentHead': head, 'completedAt': value['completedAt'],
        'originalColdReceiptPreserved': True, 'nativeInputSubmitted': False,
        'nativeHistoryUnchanged': True, 'runtimeRestarted': False, 'credentialValueDisclosed': False}
