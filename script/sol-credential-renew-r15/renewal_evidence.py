"""Pure proof for one same-ID renewal on the active R15 executor."""
from datetime import datetime
import hashlib
import json
import math
from pathlib import PurePosixPath
import re

ROOT = '/home/runner/work/_temp/sol-native-recovery'
SOURCE = ROOT + '/operator/credential-renew-source-r15'
OUT = ROOT + '/operator/credential-refresh-r14'
RECEIPT = OUT + '/refresh-readback.json'
WORKFLOW = '.github/workflows/sol-credential-renew-r15.yml'
SCHEMA = 'sol-credential-renew-r15'
SOURCE_SCHEMA = 'sol-credential-renew-source-r15'
COLD_MANIFEST = '3b8049ca564413caf1067e17f4fe8d87dfad15619a1999b73efe6c684759c3db'
RESTORE_MANIFEST = 'a965c77b8a98dc5186f8034acef2a2a1a917a325e4c7ee7c46701f6b3bd39107'
GATE_SHA = '2128efd417cfb82cc25298bb819cc62053a18fe4867bdaf4788f3e62939b9d57'
COLD_RECEIPT_SHA = '0a77e9f4a9b63f4c4f354d9bbdca7ead7702d9e4384c81aba1f5b78b824f14a0'
COLD_EXPIRY = 1796316544.848581
COLD_BUNDLE_SHA = '568a20101d4e8718c03cdab3e1a7e91ddf65e2bc80fcb4e31e0d8ef08128ec04'
RESTORATION_BUNDLE_SHA = 'b22f87f965e88be591a1db8b48839cda4a5e7f4e345f4e0c3ae24ce1a710ae1f'
NATIVE_SHA = '01be74ec35bda818e94a81c2924f0b25dce0d5a08ef30dea5f819e87b9ae16bc'
QUALIFIER_SHA = '549f74a8e4ff2b83cce4ae7d144c4967594b96442a1176319fc6717161e0ae3c'
OWNER_SHA = '24d1df1bb15d7e205a9ea365359796e118a2534c195298981efa20635d630c79'
HOST = {'runID': 47108146458, 'jobID': 144259511930, 'attempt': 1,
        'workflowSource': '09a08c5117aa7d38f77421ea154aa46afe97d308', 'branch': 'sol-v10-transport'}
PREFIX = {'throughSequence': 7799, 'eventCount': 7800,
          'lastEventID': 'evt_23c6e34e2001SqfnDhV7FI9s5E',
          'lastSealHash': 'f72c7246f90348f3ccb6d924da5339d7a732699559f29038d2523eb46009ef07',
          'rawEventsSHA256': '8b763f072275d59173632c6238487a91bd26ee027945af4408aa802dee07f534'}
ARCHIVED_ASSETS = {
    'authority': '90b0b58c34df0400b8312d64a51de8c5f59f8884efd1e2794f97146827d7c7b2',
    'observation': '6c7e06bc7a02cf15174decbdeb880eab9816ffd8e2e618666516b3c04e406493',
    'refusal': 'a7c091bb58a9c3d0ca97b1625076620380453d29bc08258d49a2d261aa7e7575',
}
VALIDATION = 'evt_maestro_validation_3148b3cee3518b88f4600ef8ab1cddae75b5e4845068fa74e7418dfa2586cf1c'
CID = 'cred_2342217a90011cSCOUs58E33uJ'
LABEL = 'sol-native-tutubom-46773168140'
META_SHA = 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1'
MIN_VALIDITY = 3600
PROBE = {'url': 'https://api.x.ai/v1/models', 'httpStatus': 200, 'model': 'grok-4.7', 'modelPresent': True}
LIVE_STABLE = ('executionHost', 'transportPins', 'gateSHA256', 'receiptSHA256', 'inspectionSHA256',
               'runtime', 'process', 'cipherFile', 'nativeBinary', 'baselineArtifact', 'hostedReview',
               'configurationSHA256')


def need(condition, label):
    if not condition:
        raise ValueError(label)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None


def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()


def canonical(raw):
    value = json.loads(raw)
    need(type(value) is dict and encoded(value) == raw, 'Exact canonical renewal object required')
    return value


def safe_relative(name):
    path = PurePosixPath(name)
    need(not path.is_absolute() and str(path) == name and '.' != name and '..' not in path.parts,
         'Unsafe renewal source member')


def verify_qualification(files, expected_manifest_sha, qualification, qualifier, unpack):
    raw = files['source-manifest.json']
    need(digest(expected_manifest_sha) and sha(raw) == expected_manifest_sha, 'Renewal manifest differs')
    manifest = canonical(raw)
    need(manifest['schema'] == SOURCE_SCHEMA and manifest['entrypoint'] == 'credential_renew_r15.py'
         and manifest['nativeSourceSHA256'] == NATIVE_SHA, 'Wrong renewal source generation')
    members = {row['path']: row for row in manifest['files']}
    need(len(members) == len(manifest['files']) and set(files) == {'source-manifest.json', *members},
         'Complete exact renewal roster required')
    for name, row in members.items():
        safe_relative(name)
        need(type(row['bytes']) is int and len(files[name]) == row['bytes']
             and sha(files[name]) == row['sha256'], 'Renewal member changed')
    need(sha(files['native_refresh_r14.ts']) == NATIVE_SHA, 'Exact qualified native update source required')
    need(set(qualification) == {'schema', 'jobID', 'evidence'}
         and qualification['schema'] == 'sol-r15-source-qualification-input'
         and set(qualification['evidence']) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'},
         'Actual Linux renewal qualification packet required')
    assets = {key: unpack(asset) for key, asset in qualification['evidence'].items()}
    assets['manifest'] = raw

    class Validation:
        InvalidReturn = ValueError
        need = staticmethod(need)
        relative_path = staticmethod(safe_relative)
        digest = staticmethod(digest)
        oid = staticmethod(lambda value: isinstance(value, str) and re.fullmatch('[a-f0-9]{40}', value))

    class Evidence:
        def require(self, key):
            need(key in assets, 'Qualification asset missing')
            return key

        def hash(self, key):
            return sha(assets[self.require(key)])

        def json(self, key):
            return json.loads(assets[self.require(key)])

    Evidence.raw = assets
    refs = {key: key for key in assets}
    refs['jobID'] = qualification['jobID']
    policy = {'manifest': expected_manifest_sha, 'tests': manifest['testCount'], 'format': 'r13-handoff-results',
              'rosterSchema': 'sol-r13-source-roster', 'workflow': WORKFLOW,
              'modules': {name: members[name]['sha256'] for name in ('credential_renew_r15.py',
                          'renewal_evidence.py', 'native_refresh_r14.ts')}}
    return qualifier.check(Validation, refs, Evidence(), policy, 'credentialRenewalR15')


def api_readback(result, mode):
    expected = {'schema': 'sol-native-credential-refresh-api-r14', 'mode': mode,
                'credentialID': CID, 'providerID': 'xai', 'label': LABEL, 'metadataSHA256': META_SHA,
                'rawCredentialCount': 9, 'otherEncryptedPlaceholderCount': 8,
                'targetBeforeDecodedKey': True, 'targetAfterDecodedKey': True,
                'otherCredentialCiphertextsUnchanged': True, 'identityPreserved': True,
                'storedKeyMatchesCandidate': mode != 'inspect', 'nativeUpdateCount': int(mode == 'apply')}
    need(encoded(result) == encoded(expected), 'Actual native same-ID update readback differs')


def changed_rows(before, after):
    expected = {row['id']: row for row in before}
    actual = {row['id']: row for row in after}
    need(len(before) == len(after) == len(expected) == len(actual) == 9
         and expected.keys() == actual.keys() and CID in expected
         and [row['id'] for row in after] == sorted(actual), 'Original nine credential identities required')
    need(all('value' not in row and 'key' not in row and row['valueClass'] == 'sealed'
             and digest(row['valueSHA256']) for row in (*before, *after)), 'Sealed metadata required')
    need(all(expected[key] == actual[key] for key in expected if key != CID), 'An unrelated credential changed')
    left, right = expected[CID], actual[CID]
    changed = {key for key in left.keys() | right.keys() if left.get(key) != right.get(key)}
    need(changed == {'time_updated', 'valueSHA256'} and type(right['time_updated']) is int
         and right['time_updated'] > left['time_updated']
         and right['integration_id'] == 'xai' and right['label'] == LABEL
         and all(right.get(key) is None for key in ('connector_id', 'method_id', 'active')),
         'Same-ID renewal changed other fields')


def stable_snapshot(value):
    return ({key: value['live'][key] for key in LIVE_STABLE}, value['semantic'], value['protected'])


def check_receipt(receipt, cold, expected_manifest_sha):
    need(digest(expected_manifest_sha) and receipt['schema'] == SCHEMA
         and receipt['state'] == 'refreshed-existing-id'
         and receipt['sourceManifestSHA256'] == expected_manifest_sha
         and receipt['executionHost'] == cold['executionHost'] == HOST
         and receipt['originalColdGateSHA256'] == cold['gateSHA256'] == GATE_SHA
         and receipt['originalColdReceiptSHA256'] == cold['receiptSHA256'] == COLD_RECEIPT_SHA
         and receipt['priorReviewEvidenceSHA256'] == ARCHIVED_ASSETS
         and receipt['parentPrefix'] == PREFIX
         and receipt['credentialID'] == CID and receipt['providerID'] == 'xai'
         and receipt['label'] == LABEL and receipt['metadataSHA256'] == META_SHA
         and receipt['nativeSourceSHA256'] == NATIVE_SHA
         and receipt['changedCredentialColumns'] == ['value', 'time_updated']
         and all(receipt[key] is False for key in ('nativeInputSubmitted', 'providerTurnSubmitted',
                   'runtimeRestarted', 'coldReceiptRewritten', 'automaticRetryPermitted')),
         'Renewal cannot supersede the original host, COLD or plan review evidence')
    need(receipt['providerProbe'] == PROBE and all(digest(receipt[key]) for key in
         ('inspectionSHA256', 'applyAttemptSHA256', 'nativeUpdateAttemptSHA256', 'qualificationSHA256')),
         'Actual provider and one-attempt proofs required')
    api_readback(receipt['nativeInspectionReadback'], 'inspect')
    api_readback(receipt['nativeUpdateReadback'], 'apply')
    api_readback(receipt['freshProcessReadback'], 'verify')
    before, after = receipt['before'], receipt['after']
    need(stable_snapshot(before) == stable_snapshot(after)
         and before['live']['executionHost'] == HOST and before['live']['gateSHA256'] == GATE_SHA
         and before['live']['receiptSHA256'] == COLD_RECEIPT_SHA
         and before['live']['transportPins'] == cold['transportPins']
         and before['live']['credentials'] == cold['credentials']
         and before['semantic']['parentPrefix'] == PREFIX and len(before['semantic']['sourceSessions']) == 13,
         'Renewal changed process, cipher, storage, review boundary or protected files')
    changed_rows(before['live']['credentials'], after['live']['credentials'])
    expiry = receipt['candidateExpiresAtEpoch']
    finished = datetime.fromisoformat(receipt['completedAt'])
    need(finished.tzinfo is not None and type(expiry) in (int, float) and math.isfinite(expiry)
         and receipt['previousCandidateExpiresAtEpoch'] == cold['candidateExpiresAtEpoch'] == COLD_EXPIRY
         and expiry > cold['candidateExpiresAtEpoch'] and expiry - finished.timestamp() >= MIN_VALIDITY,
         'A strictly newer candidate with the full validity window is required')
    return finished.timestamp(), expiry


def verify_current(credential_contract, cold_bundle, restoration_proof, live_current, raw_receipt, *,
                   receipt_sha256, renewal_manifest_sha256, cold_manifest_sha256, qualifier, now, require_valid):
    """Use the actual renewal receipt; apply the unmodified COLD checks to its historical projection."""
    need(digest(receipt_sha256) and sha(raw_receipt) == receipt_sha256,
         'Exact installed renewal receipt required')
    need(cold_manifest_sha256 == COLD_MANIFEST and type(now) in (int, float) and math.isfinite(now)
         and type(require_valid) is bool, 'Explicit real COLD source, time and validity mode required')
    receipt = canonical(raw_receipt)
    cold = credential_contract.validate_bundle(cold_bundle, restoration_proof,
        source_manifest_sha=cold_manifest_sha256, qualifier=qualifier)
    completed, expiry = check_receipt(receipt, cold, renewal_manifest_sha256)
    need(completed <= now and live_current['credentials'] == receipt['after']['live']['credentials']
         and all(live_current[key] == receipt['after']['live'][key] for key in LIVE_STABLE),
         'Actual enrolled rows, process or cipher differ from the installed renewal')
    checked = credential_contract.verify_current(cold_bundle, restoration_proof,
        {**live_current, 'credentials': cold['credentials']}, now=now, require_valid=False,
        source_manifest_sha=cold_manifest_sha256, qualifier=qualifier)
    credential_contract.credentials(live_current['credentials'], sealed=True)
    if require_valid:
        need(expiry - now >= MIN_VALIDITY, 'Renewed credential validity insufficient before admission')
    return {**checked, 'current': live_current, 'credentials': live_current['credentials'],
            'candidateExpiresAtEpoch': expiry, 'originalCandidateExpiresAtEpoch': cold['candidateExpiresAtEpoch'],
            'remainingValiditySeconds': expiry - now, 'requiredValiditySeconds': MIN_VALIDITY if require_valid else 0,
            'renewal': {'receiptSHA256': receipt_sha256, 'sourceManifestSHA256': renewal_manifest_sha256,
                        'originalColdGateSHA256': GATE_SHA, 'executionHost': HOST,
                        'qualificationSHA256': receipt['qualificationSHA256']}}
