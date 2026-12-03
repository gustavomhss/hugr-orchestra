"""Pure R15 credential evidence. Source, checkpoint and execution hosts stay distinct."""
import base64
import datetime
import hashlib
import json
from pathlib import PurePosixPath
import re
import types

SCHEMA = 'sol-native-credential-cold-rehydration-r15'
BUNDLE_SCHEMA = 'sol-native-credential-evidence-bundle-r15'
SOURCE_SCHEMA = 'sol-native-credentials-source-r15'
WORKFLOW = '.github/workflows/sol-native-recovery-r15.yml'
ROOT = '/home/runner/work/_temp/sol-native-recovery'
OUT = ROOT + '/operator/credential-cold-r15'
GATE_PATH = OUT + '/cold-bootstrap-complete-r15.json'
CID = 'cred_2342217a90011cSCOUs58E33uJ'
LABEL = 'sol-native-tutubom-46773168140'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
RUNTIME_TREE = '5151455c82e888bcfdfd019fb46870326bf9de59'
SOURCE_HOST = {'runID': 47037069403, 'jobID': 144015895933, 'attempt': 1,
               'workflowSource': '6a3a5dad5f08d86f5e8cdc3df70fce67182f8b09', 'branch': 'sol-v10-transport'}
HISTORICAL_EXECUTION_HOST = {'runID': 47108146458, 'jobID': 144259511930, 'attempt': 1,
                             'workflowSource': '09a08c5117aa7d38f77421ea154aa46afe97d308', 'branch': 'sol-v10-transport'}
SHARED_SEALED_ANCESTOR = {
    'throughSequence': 7756, 'eventCount': 7757, 'lastEventID': 'evt_23a4a8bea001pDxmUd0tNgclcf',
    'lastSealHash': 'b0514de0c885fedb88ce789f95d300458d46d327ac5e5a7d9a68bb38cf6d5e24',
    'rawEventsSHA256': '0d93caeabbaea241e21663ecd18c788494594a8ed4f784dc2132ba7c8a489b40',
}
HISTORICAL_CHECKPOINT_ID = '6249583c4c1245118bc9277594d6fcb8'
HISTORICAL_INVENTORY_SHA256 = 'f186b24bafe00aa15b90e630f5a453878fcdd7d1ed7e60becc1455f600f52f0f'
HISTORICAL_FACTS_SHA256 = '313dcf15ca624ff4269a294107aab4ab54d335abbbc38d54c1125c1b77314570'
HISTORICAL_PREFIX_SHA256 = '8ffc3f09068d0f230c9b143cf9cdca3f1b4496d8e4e921f43d314423606babfe'
CHECKPOINT = {'checkpointID': 'd45fa3d57a29444688b5c46f6d12e781',
              'receiptSHA256': 'a1da5a5997f3183b77e9a903ca411508b44879aa071d0b93f9418caaf5090512',
              'ciphertextSHA256': '0127070f8ab34417647db5e2f92764f54203203a2798efe22aaf53cb1038339e',
              'ciphertextBytes': 978132146}
RETIRED_RUNS = frozenset((46773168140, 46811122274, 46860061545, 46870857460, 46952562052,
                         SOURCE_HOST['runID'], HISTORICAL_EXECUTION_HOST['runID']))
PREDECESSOR_COLD = {
    'executionHost': SOURCE_HOST,
    'sourceManifestSHA256': 'c8ae82fc1df4b2f34abf39e6ed41aa310b0c9c8642a4009d9186e9f3a92b2229',
    'gateSHA256': '3cd0cb05a0a237b71e66a1a8e43bc662573c11ef03127361b8b70e0fc5c313db',
    'receiptSHA256': 'ef8047e61aa4c3ece4778a0927cf84a795a35ecea241250919553768e8a807f9',
    'bundleSHA256': 'adbd4df1ef2c6970b0c782a0baf77ff35d45c9681d5a4c77c55469f0c4b0815a',
    'historicalOnly': True,
}
HISTORICAL_EXECUTION_COLD = {
    'executionHost': HISTORICAL_EXECUTION_HOST,
    'sourceManifestSHA256': '3b8049ca564413caf1067e17f4fe8d87dfad15619a1999b73efe6c684759c3db',
    'gateSHA256': '2128efd417cfb82cc25298bb819cc62053a18fe4867bdaf4788f3e62939b9d57',
    'receiptSHA256': '0a77e9f4a9b63f4c4f354d9bbdca7ead7702d9e4384c81aba1f5b78b824f14a0',
    'bundleSHA256': '568a20101d4e8718c03cdab3e1a7e91ddf65e2bc80fcb4e31e0d8ef08128ec04',
    'sameIDRenewal': {
        'sourceManifestSHA256': '7937df78f081c1dc676321d288a2539c7cf8af7ed24ae06166e5b7b754aa231f',
        'receiptSHA256': '62ae3c842a41a6e95b98cbbf11e90fabdfbcc7f0fd06f64d74b97298ef374b01',
        'qualificationSHA256': 'e5822ba139417be3749c1a88a4a2fad298b9cf80de9706522d2485cca8d5e38c'},
    'historicalOnly': True,
}
HISTORY = {'coldSourceManifestSHA256': 'c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523',
           'coldReceiptSHA256': 'e9076df12a3579e8a5a6514c1b25cb18f93572c853570524827e3f7edfe71b76',
           'coldGateSHA256': 'e7d820e5f1110c7e3ff52e9d4db4ee3e8eb73c696fa7142f2fe90e100975cf56',
           'refreshReceiptSHA256': '13c1e02dfec41373a3bd95070011da5402de19497652cf9dce20d870ccb70382',
           'refreshSourceManifestSHA256': '4afbabd5ab2a3e06bf7329a5f775a1ef41768a63066151b8b1c88d421e63d1d7'}
PINS = {
    'historical/qualified_credential_r12.py': '89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55',
    'historical/transport_contract_r13.py': '5cb7951cf20603f9b766e02082e654f99b8ee85d8694d4a0fa2dba3b4d376d6b',
    'historical/credential_cold_remote_r13.py': 'f6798c550c8d6cdc1f5751eba1654d70092f1893cf8c03ace7e2f213ad588af3',
    'historical/credential-native-v10.ts': '2076457e7f6b2db73e98c93db32116777a5204d70ef3accd3447f773579390ad',
    'historical/initialize-credential-cold-r13.ts': '21b7fef69fa19fbf3c983747655a7711abdbd1f988b4e47e1c22687cd00ae79a',
    'historical/source-manifest.json': HISTORY['coldSourceManifestSHA256'],
    'qualified_owner_r12.py': '24d1df1bb15d7e205a9ea365359796e118a2534c195298981efa20635d630c79',
    'source-proof-v9.json': 'c54b7b59c7cb4ea2ebc052fbc8161bf71a43c3facfbb75d7f6fb2356835a66a5',
    'historical-key-metadata-proof.json': 'd8024fb91723551cf8e9667a27cf9cc3b766a0a05cfda00632de4c724edb8419',
    'qualified_qualification_r13.py': '549f74a8e4ff2b83cce4ae7d144c4967594b96442a1176319fc6717161e0ae3c',
    'custody_scheduler_r15.py': '33dd2ea6752b87fb87e3a9dbe133791aaa3ada3699af3f941bfe59588aea7867',
    'custody_watch_r11.py': 'e07e1ed2123faa89cf3866599481f9a724430ebad85263e80a88960be51a1ba5',
    'custody_receive_r15.py': 'c8bbdb3ae3d442af7acfaf4cbf9fcd4303c3ab6add41d15ed9bad13800454851',
    'custody_ssh_r11.py': '29e30904151abf812179a159f8eb9fa499601fde6e21fd529cfea9a003ffe7d5',
}
MIN_VALIDITY = 3600
POLICY = {'intervalSeconds': 180, 'maxRuntimeSeconds': 18000,
          'maxConsecutiveFailures': 3, 'nativeAckMaxAgeSeconds': 900}

def need(ok, message):
    if not ok:
        raise ValueError('R15 credential evidence: ' + message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def digest(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, indent=2) + '\n').encode()

def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(',', ':')).encode()

def decode(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            need(key not in result, 'duplicate JSON key')
            result[key] = value
        return result
    def nonfinite(value):
        raise ValueError('Nonfinite JSON value: ' + value)
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=nonfinite)

def asset(raw):
    return {'sha256': sha(raw), 'bytes': len(raw), 'dataB64': base64.b64encode(raw).decode()}

def unpack(value):
    need(isinstance(value, dict) and set(value) == {'sha256', 'bytes', 'dataB64'}
         and type(value['bytes']) is int and 0 <= value['bytes'] <= 16 * 1024 * 1024
         and digest(value['sha256']) and isinstance(value['dataB64'], str), 'exact bounded raw asset required')
    raw = base64.b64decode(value['dataB64'], validate=True)
    need(len(raw) == value['bytes'] and sha(raw) == value['sha256'], 'raw asset bytes differ')
    return raw

def when(value):
    need(isinstance(value, str), 'timestamp required')
    result = datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
    need(result.tzinfo is not None, 'timestamp timezone required')
    return result.timestamp()

def actual_host(host):
    need(isinstance(host, dict) and set(host) == set(SOURCE_HOST)
         and all(type(host[k]) is int and host[k] > 0 for k in ('runID', 'jobID', 'attempt'))
         and isinstance(host['workflowSource'], str) and re.fullmatch('[a-f0-9]{40}', host['workflowSource'])
         and host['branch'] == 'sol-v10-transport'
         and host['runID'] not in RETIRED_RUNS,
         'distinct actual execution host required')

def native_source(original):
    need(sha(original) == PINS['historical/credential-native-v10.ts'], 'original native primitive differs')
    before = b'const OUT = ROOT + "/operator/credential-rehydration-v10"'
    after = b'const OUT = ROOT + "/operator/credential-cold-r15"'
    need(original.count(before) == 1, 'one native namespace anchor required')
    return original.replace(before, after, 1)

def load_primitive(raw, name):
    module = types.ModuleType(name)
    module.__file__ = '<qualified-' + name + '>'
    exec(compile(raw, module.__file__, 'exec'), module.__dict__)
    return module

def source_pins(files, manifest_sha):
    need(digest(manifest_sha), 'source manifest pin required')
    for name, expected in PINS.items():
        need(name in files and sha(files[name]) == expected, 'immutable primitive differs: ' + name)
    derived = native_source(files['historical/credential-native-v10.ts'])
    need(files['native_credential_r15.ts'] == derived, 'native composition is not the exact namespace-only derivation')
    return {'sourceManifestSHA256': manifest_sha,
            'operatorSourceSHA256': sha(files['credential_runtime_r15.py']),
            'qualifiedCredentialHelperSHA256': PINS['historical/qualified_credential_r12.py'],
            'originalColdOperatorSHA256': PINS['historical/credential_cold_remote_r13.py'],
            'originalNativeProgramSHA256': PINS['historical/credential-native-v10.ts'],
            'nativeProgramSHA256': sha(derived),
            'initializationSourceSHA256': PINS['historical/initialize-credential-cold-r13.ts'],
            'runtimeProofSHA256': PINS['source-proof-v9.json']}

def package(files, expected):
    raw = files['source-manifest.json']
    need(sha(raw) == expected, 'source manifest bytes differ')
    manifest = decode(raw)
    need(manifest.get('schema') == SOURCE_SCHEMA and manifest.get('entrypoint') == 'credential_cold_r15.py'
         and type(manifest.get('testCount')) is int and manifest['testCount'] > 0
         and manifest.get('custodyPolicy') == POLICY, 'source identity or custody policy differs')
    rows = manifest['files']
    need(rows and len(rows) == len({row['path'] for row in rows})
         and set(files) == {'source-manifest.json', *(row['path'] for row in rows)}, 'exact source roster required')
    for row in rows:
        path = PurePosixPath(row['path'])
        need(not path.is_absolute() and '..' not in path.parts and str(path) == row['path'], 'unsafe source member')
        need(type(row['bytes']) is int and len(files[row['path']]) == row['bytes']
             and sha(files[row['path']]) == row['sha256'], 'source member differs')
    source_pins(files, expected)
    historical = decode(files['historical/source-manifest.json'])
    need(digest(manifest.get('qualifiedWatcherSHA256'))
         and manifest['qualifiedWatcherSHA256'] == historical['qualifiedWatcherSHA256'],
         'qualified watcher projection differs')
    need(manifest.get('predecessorColdEvidence') == PREDECESSOR_COLD
         and manifest.get('historicalExecutionColdEvidence') == HISTORICAL_EXECUTION_COLD,
         'historical COLD lineage differs')
    return manifest

def source_qualification(bundle, files, manifest, qualifier, expected):
    raw = {key: unpack(value) for key, value in bundle['evidence'].items()}
    need(set(raw) == {'run', 'jobs', 'roster', 'runMetadata', 'results', 'log'}
         and type(bundle['jobID']) is int, 'actual Linux qualification evidence required')
    raw['manifest'] = files['source-manifest.json']
    class V:
        InvalidReturn = ValueError
        need = staticmethod(need)
        digest = staticmethod(digest)
        oid = staticmethod(lambda value: isinstance(value, str) and re.fullmatch('[a-f0-9]{40}', value) is not None)
        @staticmethod
        def relative_path(value):
            path = PurePosixPath(value)
            need(not path.is_absolute() and '..' not in path.parts and str(path) == value, 'unsafe evidence path')
    class E:
        def require(self, ref):
            need(ref in raw, 'missing qualification evidence')
            return ref
        def hash(self, ref):
            return sha(raw[self.require(ref)])
        def json(self, ref):
            return decode(raw[self.require(ref)])
    E.raw = raw
    refs = {key: key for key in raw}; refs['jobID'] = bundle['jobID']
    policy = {'manifest': expected, 'tests': manifest['testCount'], 'format': 'r13-handoff-results',
              'rosterSchema': 'sol-r13-source-roster', 'workflow': WORKFLOW,
              'modules': {name: sha(files[name]) for name in
                          ('credentials_r15.py', 'credential_runtime_r15.py', 'credential_cold_r15.py',
                           'native_credential_r15.ts', 'custody_common_r11.py')}}
    return qualifier.check(V, refs, E(), policy, 'credentialColdR15'), {key: sha(data) for key, data in raw.items()}

def restoration(value):
    need(value.get('schema') == 'sol-transport-restoration-proof-r15'
         and value.get('checkpointSourceHost') == SOURCE_HOST and value.get('nativeProofHost') == SOURCE_HOST,
         'checkpoint source and native proof hosts differ')
    actual_host(value['executionHost'])
    active = value['activeSourceCheckpoint']
    closed = value['historicalExecutionCheckpoint']
    archived_round = value['closedExecutorRound']
    need(value['checkpoint'] == active and all(active.get(key) == pin for key, pin in CHECKPOINT.items())
         and value['terminalPrefix'] == value['sharedSealedAncestor'] == SHARED_SEALED_ANCESTOR
         and value['sealedParentPrefixSHA256'] == SHARED_SEALED_ANCESTOR['rawEventsSHA256']
         and value['originalReviewAbsent'] is True, 'active 7756 checkpoint differs')
    need(closed['checkpointSourceHost'] == archived_round['executionHost'] == HISTORICAL_EXECUTION_HOST
         and closed['checkpoint']['checkpointID'] == HISTORICAL_CHECKPOINT_ID
         and closed['sourceDatabaseInventorySHA256'] == HISTORICAL_INVENTORY_SHA256
         and closed['nativeBoundaryFactsSHA256'] == HISTORICAL_FACTS_SHA256
         and closed['terminalPrefix'] == archived_round['terminalPrefix']
         and closed['terminalPrefix']['throughSequence'] == 7911
         and closed['terminalPrefix']['rawEventsSHA256'] == HISTORICAL_PREFIX_SHA256
         and closed['historicalOnly'] is True and archived_round['historicalOnly'] is True
         and value['archivedReviewObserved'] is True and value['historicalAuthorityPortable'] is False,
         'closed sibling execution and its COLD remain historical')
    pins = value['transportPins']
    need({'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256',
          'sourceDatabaseInventorySHA256', 'nativeBoundaryFactsSHA256'} <= set(pins)
         and all(digest(pin) for pin in pins.values()), 'complete restoration pins required')
    need(set(value['runtime']) == {'commit', 'tree', 'nativeBinary'}
         and value['runtime']['commit'] == RUNTIME and value['runtime']['tree'] == RUNTIME_TREE
         and digest(value['runtime']['nativeBinary'].get('sha256')), 'qualified runtime differs')
    need(value['restoredCredentials'] == {'count': 9, 'nonPlaceholderValues': 0, 'activeCredentialID': CID},
         'restored nine placeholders with original ID required')
    return value

def credentials(rows, *, sealed):
    need(isinstance(rows, list) and len(rows) == 9 and len({row['id'] for row in rows}) == 9
         and rows == sorted(rows, key=lambda row: row['id']), 'nine ordered distinct credential identities required')
    for row in rows:
        need(row.get('valueClass') == ('sealed' if sealed else 'placeholder')
             and digest(row.get('valueSHA256')) and type(row.get('time_updated')) is int,
             'credential projection differs')
        if not sealed:
            need(row['valueSHA256'] == sha(b'{}'), 'placeholder raw hash differs')
    target = [row for row in rows if row['id'] == CID]
    need(len(target) == 1 and target[0].get('integration_id') == 'xai' and target[0].get('label') == LABEL
         and all(target[0].get(key) is None for key in ('connector_id', 'method_id', 'active')),
         'existing credential identity differs')

def stable(value):
    return {key: item for key, item in value.items() if key != 'custody'}

def ack(value, now):
    need(value.get('format') == 'orchestra-checkpoint-custody-v1'
         and isinstance(value.get('checkpointID'), str) and re.fullmatch('[a-f0-9]{32}', value['checkpointID'])
         and digest(value.get('ciphertextSHA256')) and type(value.get('ciphertextBytes')) is int
         and value['ciphertextBytes'] > 0 and value.get('operatorFilesDurable') is True
         and type(value.get('receivedAt')) in (int, float) and 0 <= now - value['receivedAt'] <= 900,
         'current durable custody acknowledgment required')

def native_readback(value, mode):
    need(value.get('schema') == 'sol-native-credential-rehydration-api-v10' and value.get('mode') == mode
         and value.get('credentialID') == CID and value.get('providerID') == 'xai' and value.get('label') == LABEL
         and value.get('metadataSHA256') == 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1'
         and type(value.get('rawCredentialCount')) is int and value['rawCredentialCount'] == 9
         and type(value.get('otherEncryptedPlaceholderCount')) is int and value['otherEncryptedPlaceholderCount'] == 8
         and type(value.get('nativeUpdateCount')) is int and value['nativeUpdateCount'] == (1 if mode == 'apply' else 0)
         and value.get('otherCredentialCiphertextsUnchanged') is True and value.get('identityPreserved') is True,
         'qualified native primitive readback differs')
    need(value.get('targetBeforeUndecodablePlaceholder') is (mode != 'verify')
         and value.get('targetAfterUndecodablePlaceholder') is (mode == 'inspect')
         and value.get('sealedPlaceholdersVerifiedBeforeUpdate') is (mode != 'verify')
         and value.get('sourceMetadataReconstituted') is (mode != 'inspect')
         and value.get('storedKeyMatchesCandidate') is (mode != 'inspect'), 'native same-ID mode proof differs')

def validate_receipts(inspection_raw, receipt_raw, gate_raw, inventory_raw, files, proof, source_manifest_sha):
    proof = restoration(proof)
    inspection, receipt, gate, inventory = [decode(raw) for raw in
                                           (inspection_raw, receipt_raw, gate_raw, inventory_raw)]
    need(all(raw == encoded(value) for raw, value in
             ((inspection_raw, inspection), (receipt_raw, receipt), (gate_raw, gate))),
         'canonical exclusive receipt bytes required')
    need(sha(inventory_raw) == proof['transportPins']['sourceDatabaseInventorySHA256'],
         'source inventory bytes differ')
    pins = source_pins(files, source_manifest_sha)
    common = {'checkpointSourceHost': SOURCE_HOST, 'nativeProofHost': SOURCE_HOST,
              'executionHost': proof['executionHost'], 'runtimeRevision': RUNTIME, 'runtimeTree': RUNTIME_TREE,
              'credentialID': CID, 'providerID': 'xai', 'label': LABEL,
              'transportPins': proof['transportPins'], 'sourceCheckpoint': proof['checkpoint'],
              'sourcePins': pins, 'historicalCredentialEvidence': HISTORY}
    for value in (inspection, receipt, gate):
        need(all(value.get(key) == item for key, item in common.items()), 'receipt origin or qualified source differs')
        need(all(value.get(key) is False for key in ('nativeInputSubmitted', 'providerTurnSubmitted',
             'nativeVerdictCreated', 'nativeTerminalityClaimed', 'sessionServiceConstructed', 'runtimeStarted')),
             'COLD cannot create native authority or start a Session')
    need(inspection['schema'] == receipt['schema'] == SCHEMA
         and inspection['state'] == 'cold-inspected-not-applied'
         and type(inspection['nativeUpdateCount']) is int and inspection['nativeUpdateCount'] == 0
         and receipt['state'] == 'cold-rehydrated-existing-id'
         and type(receipt['nativeUpdateCount']) is int and receipt['nativeUpdateCount'] == 1,
         'distinct initialization and same-ID update phases required')
    start = when(inspection['observedAt']); initialized_at = when(inspection['completedAt'])
    update_start = when(receipt['observedAt']); completed = when(receipt['completedAt'])
    need(start <= initialized_at <= update_start <= completed, 'phase chronology differs')
    need(receipt['inspectionSHA256'] == sha(inspection_raw)
         and stable(inspection['after']) == stable(receipt['before']), 'phase boundary differs')
    before = inspection['before']; initialized = inspection['after']; after = receipt['after']
    for value in (before, initialized, receipt['before'], after):
        need(value['processAbsence'] == {'serverProcessAbsent': True, 'nativePortNotListening': True,
                                         'nativeTerminalityClaimed': False}, 'serve must remain absent throughout bootstrap')
    for value, at in ((before, start), (initialized, initialized_at), (receipt['before'], update_start), (after, completed)):
        ack(value['custody'], at)
    need(before['nativeBinary'] == proof['runtime']['nativeBinary'], 'restored and initialized binary differ')
    original_db, initialized_db, final_db = before['database'], initialized['database'], after['database']
    for key in ('schemaSHA256', 'migrationJournalSHA256', 'nonCredentialTables', 'credentials', 'journalMode', 'pendingInputs'):
        need(original_db[key] == inventory[key], 'actual original inventory differs: ' + key)
    need(original_db['sessions'] == proof['sourceBoundary']['sessions']
         and original_db['pendingInputs'] == proof['sourceBoundary']['nativeInputsPending']
         and original_db['enabledSchedules'] == inventory['enabledScheduledTasks'] == 0
         and original_db['runningScheduledTasks'] == inventory['runningScheduledTasks'] == 0, 'native baseline differs')
    credentials(original_db['credentials'], sealed=False)
    credentials(initialized_db['credentials'], sealed=True)
    credentials(final_db['credentials'], sealed=True)
    primitive = load_primitive(files['historical/qualified_credential_r12.py'], 'credential_delta_r15')
    delta = primitive.initialization_delta(original_db, initialized_db)
    delta.update(source='actual restored pair compared with isolated Credential.node initialization before serve',
                 sealingAuthorNotSeparatelyInstrumented=False,
                 initializationSourceSHA256=PINS['historical/initialize-credential-cold-r13.ts'],
                 sessionServiceConstructed=False)
    need(inspection['nativeInitializationDelta'] == receipt['nativeInitializationDelta'] == delta,
         'isolated initialization delta differs')
    expected_init = {'schema': 'sol-native-credential-cold-initialization-r13', 'mode': 'initialize',
                     'credentialID': CID, 'rawCredentialCount': 9, 'sealedPlaceholderCount': 9,
                     'placeholderPlaintextsVerified': True, 'identityPreserved': True,
                     'explicitCredentialUpdateCount': 0, 'sessionServiceConstructed': False}
    need(inspection['nativeInitializationReadback'] == expected_init, 'isolated Credential.node proof differs')
    exempt = {'database', 'cipherFile'}
    need({key: value for key, value in stable(before).items() if key not in exempt}
         == {key: value for key, value in stable(initialized).items() if key not in exempt},
         'initialization changed unrelated host state')
    need(before['cipherFile'] == {'present': False} and initialized['cipherFile']['present'] is True
         and initialized['cipherFile']['mode'] == 0o600 and digest(initialized['cipherFile']['sha256'])
         and all(type(initialized['cipherFile'][key]) is int and initialized['cipherFile'][key] > 0
                 for key in ('mtimeNS', 'ctimeNS')),
         'fresh native cipher boundary required')
    need({key: value for key, value in stable(receipt['before']).items() if key != 'database'}
         == {key: value for key, value in stable(after).items() if key != 'database'},
         'same-ID update changed unrelated host state')
    clocked = types.FunctionType(primitive.same_id_delta.__code__,
                                 {**primitive.__dict__, 'time': types.SimpleNamespace(time=lambda: completed)})
    need(receipt['changedCredentialColumns'] == clocked(initialized_db, final_db) == ['value', 'time_updated'],
         'same-ID update delta differs')
    need({k: v for k, v in primitive.without_credentials(original_db).items() if k != 'journalMode'}
         == {k: v for k, v in primitive.without_credentials(final_db).items() if k != 'journalMode'},
         'source noncredential state changed')
    native_readback(inspection['nativeInspectionReadback'], 'inspect')
    native_readback(receipt['nativeUpdateReadback'], 'apply')
    native_readback(receipt['freshProcessReadback'], 'verify')
    need(receipt['providerProbe'] == {'url': 'https://api.x.ai/v1/models', 'httpStatus': 200,
                                     'model': 'grok-4.7', 'modelPresent': True}, 'actual model probe differs')
    expiry = receipt['candidateExpiresAtEpoch']
    need(type(expiry) in (int, float) and expiry - completed >= MIN_VALIDITY
         and receipt['minimumRemainingValiditySeconds'] == MIN_VALIDITY
         and receipt['remainingValiditySeconds'] >= MIN_VALIDITY, 'validity at bootstrap completion insufficient')
    for value in (inspection, receipt):
        need(value['allNonCredentialTablesUnchanged'] is True and value['nativeInputsPreserved'] is True,
             'bootstrap preservation flags differ')
    need(gate['schema'] == 'sol-native-credential-cold-bootstrap-complete-r15'
         and gate['inspectionSHA256'] == sha(inspection_raw) and gate['rehydrationReadbackSHA256'] == sha(receipt_raw)
         and gate['postCredentialDatabaseSHA256'] == sha(primitive.canonical(final_db))
         and gate['nativeInputsPending'] == final_db['pendingInputs']
         and gate['completedAt'] == receipt['completedAt']
         and type(gate['nativeUpdateCount']) is int and gate['nativeUpdateCount'] == 1
         and all(gate.get(key) is True for key in ('initializationCompleted', 'freshReadbackCompleted',
             'allNonCredentialTablesUnchanged', 'nativeInputsPreserved', 'serverProcessAbsent')),
         'new completion gate differs')
    return {'schema': 'sol-native-credential-cold-proof-r15', **common, 'gateSHA256': sha(gate_raw),
            'gatePath': GATE_PATH, 'inspectionSHA256': sha(inspection_raw), 'receiptSHA256': sha(receipt_raw),
            'sourceInventorySHA256': sha(inventory_raw), 'credentials': final_db['credentials'],
            'candidateExpiresAtEpoch': expiry, 'bootstrapCompletedAt': receipt['completedAt'],
            'bootstrapBoundary': after, 'providerProbe': receipt['providerProbe'],
            'nativeUpdateCount': 1, 'sessionServiceConstructed': False,
            'historicalColdReplayed': False, 'historicalRefreshRelabeled': False}

def validate_bundle(bundle, restoration_proof, *, source_manifest_sha, qualifier):
    need(isinstance(bundle, dict) and set(bundle) == {'schema', 'files', 'evidence', 'jobID',
         'inspection', 'receipt', 'gate', 'inventory', 'history'} and bundle['schema'] == BUNDLE_SCHEMA,
         'complete new COLD bundle required')
    files = {name: unpack(value) for name, value in bundle['files'].items()}
    manifest = package(files, source_manifest_sha)
    qualification, qualification_hashes = source_qualification(bundle, files, manifest, qualifier, source_manifest_sha)
    need(set(bundle['history']) == {'coldReceipt', 'coldGate', 'refreshReceipt'}, 'retained old credential receipts required')
    for name, key in (('coldReceipt', 'coldReceiptSHA256'), ('coldGate', 'coldGateSHA256'),
                      ('refreshReceipt', 'refreshReceiptSHA256')):
        need(sha(unpack(bundle['history'][name])) == HISTORY[key], 'historical credential receipt changed')
    value = validate_receipts(*(unpack(bundle[name]) for name in ('inspection', 'receipt', 'gate', 'inventory')),
                              files, restoration_proof, source_manifest_sha)
    return {**value, 'qualification': qualification, 'qualificationRawSHA256': qualification_hashes,
            'bundleSHA256': sha(encoded(bundle)), 'validationPerformedNoIO': True}

def verify_current(bundle, restoration_proof, current, *, now, require_valid=True, source_manifest_sha, qualifier):
    need(type(now) in (int, float) and type(require_valid) is bool, 'explicit current time and validity policy required')
    value = validate_bundle(bundle, restoration_proof, source_manifest_sha=source_manifest_sha, qualifier=qualifier)
    need(current['schema'] == 'sol-native-credential-current-r15'
         and current['executionHost'] == value['executionHost'] and current['transportPins'] == value['transportPins']
         and current['gateSHA256'] == value['gateSHA256'] and current['receiptSHA256'] == value['receiptSHA256']
         and current['inspectionSHA256'] == value['inspectionSHA256']
         and current['credentials'] == value['credentials'], 'current nine sealed rows or exclusive proof changed')
    credentials(current['credentials'], sealed=True)
    need(type(current['observedAtEpoch']) in (int, float) and 0 <= now - current['observedAtEpoch'] <= 30,
         'current credential readback is stale')
    ack(current['custody'], now)
    expected = value['bootstrapBoundary']
    for key in ('nativeBinary', 'baselineArtifact', 'hostedReview', 'configurationSHA256'):
        need(current[key] == expected[key], 'current host source differs: ' + key)
    need(current['runtime'] == {'commit': RUNTIME, 'tree': RUNTIME_TREE,
                               'sourceProofSHA256': PINS['source-proof-v9.json']}, 'current runtime differs')
    cipher = expected['cipherFile']
    need(current['cipherFile'] == {key: cipher[key] for key in ('bytes', 'inode', 'device', 'mode', 'mtimeNS', 'ctimeNS')}
         and current['cipherFile']['mode'] == 0o600, 'native cipher identity or metadata changed')
    process = current['process']
    need(type(process['pid']) is int and process['pid'] > 0 and type(process['startTimeTicks']) is int
         and process['startTimeTicks'] > 0 and process['executableSHA256'] == expected['nativeBinary']['sha256']
         and digest(process['commandSHA256']) and digest(process['selectedEnvironmentSHA256'])
         and process['cwdMatches'] is True and process['sameDatabaseAndCipherPaths'] is True,
         'actual serve process identity differs')
    need(current['credentialKeyContentsRead'] is False and current['providerProbePerformed'] is False
         and current['nativeInputSubmitted'] is False and current['sessionServiceConstructed'] is False,
         'current check must remain read-only and avoid provider execution')
    if require_valid:
        need(value['candidateExpiresAtEpoch'] - now >= MIN_VALIDITY, 'credential validity insufficient before admission')
    return {**value, 'current': current, 'requiredValiditySeconds': MIN_VALIDITY if require_valid else 0,
            'remainingValiditySeconds': value['candidateExpiresAtEpoch'] - now,
            'currentProcessBoundSeparatelyFromCold': True, 'fullNativeDatabaseEqualityRequired': False}
