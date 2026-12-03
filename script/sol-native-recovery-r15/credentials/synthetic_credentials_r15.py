"""Explicit synthetic evidence for new R15 seams; never operational receipts or credentials."""
import copy
import datetime
import json
from pathlib import Path
import unittest.mock as mock

import credentials_r15 as c
import credential_cold_r15 as entry

HERE = Path(__file__).resolve().parent
NOW = 1800000000
HOST = {'runID': 59000000001, 'jobID': 59000000002, 'attempt': 1,
        'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}

def timestamp(epoch):
    return datetime.datetime.fromtimestamp(epoch, datetime.timezone.utc).isoformat()

def raw_asset(value):
    return c.asset(c.encoded(value))

class CredentialFixture:
    def __init__(self):
        raw = (HERE / 'source-manifest.json').read_bytes()
        self.manifest_sha = c.sha(raw)
        self.manifest, self.files = entry.read_package(HERE, self.manifest_sha)
        self.modules = entry.load_primitives(self.files)
        self.q = self.modules['q']; self.qualifier = self.modules['qualifier']; self.runtime = self.modules['runtime']
        self.history_raw = {name: c.encoded({'schema': 'synthetic-history-only', 'name': name})
                            for name in ('coldReceipt', 'coldGate', 'refreshReceipt')}
        self.history = dict(c.HISTORY)
        for name, key in (('coldReceipt', 'coldReceiptSHA256'), ('coldGate', 'coldGateSHA256'),
                          ('refreshReceipt', 'refreshReceiptSHA256')):
            self.history[key] = c.sha(self.history_raw[name])
        self.history_patch = mock.patch.dict(c.HISTORY, self.history)
        self.rows = [{'id': name, 'integration_id': 'xai' if name == c.CID else 'synthetic',
                      'label': c.LABEL if name == c.CID else 'synthetic-other',
                      'connector_id': None, 'method_id': None, 'active': None,
                      'time_created': (NOW - 100) * 1000, 'time_updated': (NOW - 10) * 1000,
                      'valueClass': 'placeholder', 'valueSHA256': c.sha(b'{}')}
                     for name in sorted([c.CID] + ['cred_synthetic_' + str(index) for index in range(8)])]
        self.sessions = [{'id': 'ses_synthetic_parent', 'head': 7756, 'headEventID': 'evt_synthetic_terminal',
                          'eventCount': 7757, 'rawEventsSHA256': '1' * 64,
                          'encoding': 'canonical-json-array-id-seq-type-raw-data-lf',
                          'sealHash': '2' * 64, 'headRawDataSHA256': '3' * 64, 'headType': 'step.ended'}]
        self.database = {'journalMode': 'delete', 'schemaSHA256': '4' * 64,
                         'migrationJournalSHA256': '5' * 64,
                         'nonCredentialTables': {'event': {'columns': ['id'], 'count': 7757, 'sha256': '6' * 64}},
                         'credentials': copy.deepcopy(self.rows), 'sessions': copy.deepcopy(self.sessions),
                         'pendingInputs': 0, 'enabledSchedules': 0, 'runningScheduledTasks': 0}
        self.inventory = {key: copy.deepcopy(self.database[key]) for key in
                          ('journalMode', 'schemaSHA256', 'migrationJournalSHA256', 'nonCredentialTables',
                           'credentials', 'pendingInputs')}
        self.inventory.update(enabledScheduledTasks=0, runningScheduledTasks=0,
                              database={'bytes': 1024, 'sha256': '7' * 64},
                              authoringDatabase={'bytes': 512, 'sha256': '8' * 64})
        self.inventory_raw = c.encoded(self.inventory)
        checkpoint = {**c.CHECKPOINT, 'pairedFiles': {
            'orchestra.sqlite': self.inventory['database'], 'authoring.sqlite3': self.inventory['authoringDatabase']}}
        pins = {'bindingSHA256': '9' * 64, 'transportMapSHA256': 'a' * 64,
                'restorationReadbackSHA256': 'b' * 64,
                'sourceDatabaseInventorySHA256': c.sha(self.inventory_raw), 'nativeBoundaryFactsSHA256': 'c' * 64}
        archive_prefix = {'throughSequence': 7911, 'rawEventsSHA256': c.HISTORICAL_PREFIX_SHA256}
        historical_checkpoint = {'checkpointSourceHost': copy.deepcopy(c.HISTORICAL_EXECUTION_HOST),
            'checkpoint': {'checkpointID': c.HISTORICAL_CHECKPOINT_ID},
            'sourceDatabaseInventorySHA256': c.HISTORICAL_INVENTORY_SHA256,
            'nativeBoundaryFactsSHA256': c.HISTORICAL_FACTS_SHA256,
            'terminalPrefix': archive_prefix, 'historicalOnly': True}
        self.proof = {'schema': 'sol-transport-restoration-proof-r15', 'checkpointSourceHost': dict(c.SOURCE_HOST),
                      'nativeProofHost': dict(c.SOURCE_HOST), 'executionHost': dict(HOST), 'transportPins': pins,
                      'checkpoint': checkpoint, 'activeSourceCheckpoint': copy.deepcopy(checkpoint),
                      'historicalExecutionCheckpoint': historical_checkpoint,
                      'sharedSealedAncestor': copy.deepcopy(c.SHARED_SEALED_ANCESTOR),
                      'terminalPrefix': copy.deepcopy(c.SHARED_SEALED_ANCESTOR),
                      'sealedParentPrefixSHA256': c.SHARED_SEALED_ANCESTOR['rawEventsSHA256'],
                      'closedExecutorRound': {'executionHost': copy.deepcopy(c.HISTORICAL_EXECUTION_HOST),
                                              'terminalPrefix': copy.deepcopy(archive_prefix), 'historicalOnly': True},
                      'originalReviewAbsent': True, 'archivedReviewObserved': True, 'historicalAuthorityPortable': False,
                      'sourceBoundary': {'sessions': copy.deepcopy(self.sessions), 'nativeInputsPending': 0},
                      'currentPolicy': {'synthetic': True}, 'nativeEvidence': [], 'case': {'synthetic': True},
                      'runtime': {'commit': c.RUNTIME, 'tree': c.RUNTIME_TREE}, 'filesystem': {'synthetic': True},
                      'restoredCredentials': {'count': 9, 'nonPlaceholderValues': 0, 'activeCredentialID': c.CID}}
        self.ack = {'format': 'orchestra-checkpoint-custody-v1', 'checkpointID': 'd' * 32,
                    'ciphertextSHA256': 'e' * 64, 'ciphertextBytes': 1024, 'operatorFilesDurable': True,
                    'receivedAt': NOW - 1}
        self.binary = {'path': '/synthetic/bun', 'bytes': 256, 'sha256': 'f' * 64, 'mode': 0o700}
        self.proof['runtime']['nativeBinary'] = copy.deepcopy(self.binary)
        boundary = {'filesystem': {'synthetic': True}, 'cohort': {'synthetic': True},
                    'authoringDatabase': {'path': c.ROOT + '/authoring.sqlite3', 'bytes': 512,
                                          'sha256': '8' * 64, 'mode': 0o600},
                    'cipherFile': {'present': False}, 'nativeBinary': self.binary,
                    'baselineArtifact': {'artifactID': '59000000003', 'artifactDigest': '1' * 64,
                                         'qualificationReceipt': False},
                    'hostedReview': {'synthetic': True}, 'configurationSHA256': '2' * 64,
                    'custody': self.ack, 'processAbsence': {'serverProcessAbsent': True,
                    'nativePortNotListening': True, 'nativeTerminalityClaimed': False},
                    'database': copy.deepcopy(self.database)}
        initialized = copy.deepcopy(boundary)
        initialized['cipherFile'] = {'present': True, 'bytes': 64, 'sha256': '3' * 64,
                                     'inode': 123, 'device': 456, 'mode': 0o600,
                                     'mtimeNS': 1800000001000000001, 'ctimeNS': 1800000001000000002}
        initialized['database']['journalMode'] = 'wal'
        for index, row in enumerate(initialized['database']['credentials']):
            row.update(valueClass='sealed', valueSHA256=c.sha(('synthetic-sealed-' + str(index)).encode()),
                       time_updated=(NOW + 1) * 1000)
        final = copy.deepcopy(initialized)
        target = next(row for row in final['database']['credentials'] if row['id'] == c.CID)
        target.update(valueSHA256=c.sha(b'synthetic-updated-target'), time_updated=(NOW + 4) * 1000)
        common = {'schema': c.SCHEMA, 'checkpointSourceHost': dict(c.SOURCE_HOST), 'nativeProofHost': dict(c.SOURCE_HOST),
                  'executionHost': dict(HOST), 'runtimeRevision': c.RUNTIME, 'runtimeTree': c.RUNTIME_TREE,
                  'credentialID': c.CID, 'providerID': 'xai', 'label': c.LABEL,
                  'transportPins': pins, 'sourceCheckpoint': checkpoint,
                  'sourcePins': c.source_pins(self.files, self.manifest_sha),
                  'historicalCredentialEvidence': dict(self.history), 'nativeInputSubmitted': False,
                  'providerTurnSubmitted': False, 'nativeVerdictCreated': False, 'nativeTerminalityClaimed': False,
                  'sessionServiceConstructed': False, 'runtimeStarted': False}
        delta = self.q.initialization_delta(boundary['database'], initialized['database'])
        delta.update(source='actual restored pair compared with isolated Credential.node initialization before serve',
                     sealingAuthorNotSeparatelyInstrumented=False,
                     initializationSourceSHA256=c.PINS['historical/initialize-credential-cold-r13.ts'],
                     sessionServiceConstructed=False)
        self.inspection = {**common, 'state': 'cold-inspected-not-applied', 'before': boundary, 'after': initialized,
                           'observedAt': timestamp(NOW), 'completedAt': timestamp(NOW + 2),
                           'nativeInitializationDelta': delta,
                           'nativeInitializationReadback': {'schema': 'sol-native-credential-cold-initialization-r13',
                            'mode': 'initialize', 'credentialID': c.CID, 'rawCredentialCount': 9,
                            'sealedPlaceholderCount': 9, 'placeholderPlaintextsVerified': True,
                            'identityPreserved': True, 'explicitCredentialUpdateCount': 0, 'sessionServiceConstructed': False},
                           'nativeInspectionReadback': self.native('inspect'), 'nativeUpdateCount': 0,
                           'allNonCredentialTablesUnchanged': True, 'nativeInputsPreserved': True}
        self.receipt = {**common, 'state': 'cold-rehydrated-existing-id',
                        'inspectionSHA256': c.sha(c.encoded(self.inspection)),
                        'nativeInitializationDelta': copy.deepcopy(delta), 'before': copy.deepcopy(initialized), 'after': final,
                        'observedAt': timestamp(NOW + 3), 'completedAt': timestamp(NOW + 5),
                        'providerProbe': {'url': 'https://api.x.ai/v1/models', 'httpStatus': 200,
                                          'model': 'grok-4.7', 'modelPresent': True},
                        'nativeUpdateReadback': self.native('apply'), 'freshProcessReadback': self.native('verify'),
                        'changedCredentialColumns': ['value', 'time_updated'], 'nativeUpdateCount': 1,
                        'candidateExpiresAtEpoch': NOW + 14400, 'minimumRemainingValiditySeconds': 3600,
                        'remainingValiditySeconds': 14395, 'allNonCredentialTablesUnchanged': True,
                        'nativeInputsPreserved': True, 'credentialIDPreserved': True, 'labelPreserved': True,
                        'historicalKeyMetadataRestored': True, 'otherCredentialRowsUnchangedSincePostSealingInspection': True}
        self.refresh_gate()
        self.qualification = self.make_qualification()
        self.bundle = entry.build_bundle(self.files, self.qualification, c.encoded(self.inspection),
                      c.encoded(self.receipt), c.encoded(self.gate), self.inventory_raw, self.history_raw)
        self.history_patch.start()

    def rebind_restoration(self, proof, inventory_raw):
        """Compose only synthetic restorer evidence with the real credential predicates."""
        self.proof = copy.deepcopy(proof)
        self.inventory_raw = inventory_raw
        self.inventory = c.decode(inventory_raw)
        c.restoration(self.proof)
        c.need(c.sha(inventory_raw) == proof['transportPins']['sourceDatabaseInventorySHA256'],
               'synthetic restoration/inventory mismatch')
        self.rows = copy.deepcopy(self.inventory['credentials'])
        self.sessions = copy.deepcopy(proof['sourceBoundary']['sessions'])
        self.database = {key: copy.deepcopy(self.inventory[key]) for key in
                         ('journalMode', 'schemaSHA256', 'migrationJournalSHA256',
                          'nonCredentialTables', 'credentials', 'pendingInputs')}
        self.database.update(sessions=copy.deepcopy(self.sessions),
            enabledSchedules=self.inventory['enabledScheduledTasks'],
            runningScheduledTasks=self.inventory['runningScheduledTasks'])
        self.binary = copy.deepcopy(proof['runtime']['nativeBinary'])
        before = copy.deepcopy(self.inspection['before'])
        before.update(database=copy.deepcopy(self.database), nativeBinary=copy.deepcopy(self.binary),
                      filesystem=copy.deepcopy(proof['case']), cohort=copy.deepcopy(proof['filesystem']))
        authoring = proof['checkpoint']['pairedFiles']['authoring.sqlite3']
        before['authoringDatabase'] = dict(authoring, path=c.ROOT + '/authoring.sqlite3', mode=0o600)
        initialized = copy.deepcopy(before)
        initialized['cipherFile'] = copy.deepcopy(self.inspection['after']['cipherFile'])
        initialized['database']['journalMode'] = 'wal'
        for index, row in enumerate(initialized['database']['credentials']):
            row.update(valueClass='sealed', valueSHA256=c.sha(('synthetic-sealed-' + str(index)).encode()),
                       time_updated=(NOW + 1) * 1000)
        final = copy.deepcopy(initialized)
        target = next(row for row in final['database']['credentials'] if row['id'] == c.CID)
        target.update(valueSHA256=c.sha(b'synthetic-updated-target'), time_updated=(NOW + 4) * 1000)
        common = {'executionHost': copy.deepcopy(proof['executionHost']),
                  'transportPins': copy.deepcopy(proof['transportPins']),
                  'sourceCheckpoint': copy.deepcopy(proof['checkpoint'])}
        self.inspection.update(common, before=before, after=initialized)
        self.receipt.update(common, before=copy.deepcopy(initialized), after=final)
        delta = self.q.initialization_delta(before['database'], initialized['database'])
        delta.update(source='actual restored pair compared with isolated Credential.node initialization before serve',
                     sealingAuthorNotSeparatelyInstrumented=False,
                     initializationSourceSHA256=c.PINS['historical/initialize-credential-cold-r13.ts'],
                     sessionServiceConstructed=False)
        self.inspection['nativeInitializationDelta'] = delta
        self.receipt['nativeInitializationDelta'] = copy.deepcopy(delta)
        self.bundle['inventory'] = c.asset(inventory_raw)
        self.sync()
        return self.check()

    @staticmethod
    def native(mode):
        return {'schema': 'sol-native-credential-rehydration-api-v10', 'mode': mode, 'credentialID': c.CID,
                'providerID': 'xai', 'label': c.LABEL,
                'metadataSHA256': 'dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1',
                'rawCredentialCount': 9, 'otherEncryptedPlaceholderCount': 8, 'nativeUpdateCount': int(mode == 'apply'),
                'otherCredentialCiphertextsUnchanged': True, 'identityPreserved': True,
                'targetBeforeUndecodablePlaceholder': mode != 'verify',
                'targetAfterUndecodablePlaceholder': mode == 'inspect',
                'sealedPlaceholdersVerifiedBeforeUpdate': mode != 'verify',
                'sourceMetadataReconstituted': mode != 'inspect', 'storedKeyMatchesCandidate': mode != 'inspect'}

    def refresh_gate(self):
        self.receipt['inspectionSHA256'] = c.sha(c.encoded(self.inspection))
        self.gate = self.runtime.make_gate(self.receipt, c.encoded(self.inspection), c.encoded(self.receipt))

    def sync(self):
        self.refresh_gate()
        for name in ('inspection', 'receipt', 'gate'):
            self.bundle[name] = raw_asset(getattr(self, name))

    def make_qualification(self):
        run = {'id': 59000000010, 'run_attempt': 1, 'status': 'completed', 'conclusion': 'success',
               'path': c.WORKFLOW, 'head_branch': 'sol-v11-operators', 'head_sha': 'a' * 40,
               'repository': {'full_name': 'gustavomhss/hugr-orchestra'}}
        job = {'id': 59000000011, 'run_id': run['id'], 'run_attempt': 1, 'head_sha': run['head_sha'],
               'status': 'completed', 'conclusion': 'success', 'labels': ['ubuntu-24.04'], 'name': 'credentials'}
        roster = {'schema': 'sol-r13-source-roster', 'sourceManifestSHA256': self.manifest_sha,
                  'status': 'PASS', 'files': copy.deepcopy(self.manifest['files'])}
        metadata = {'schema': 'sol-github-qualification-context-r13', 'workflow': c.WORKFLOW,
                    'runID': run['id'], 'attempt': 1, 'headSHA': run['head_sha'], 'jobID': job['id']}
        count = self.manifest['testCount']
        results = {'schema': 'sol-r13-unittest-results', 'expectedTests': count, 'discoveredTests': count,
                   'testsRun': count, 'successful': True, **{key: [] for key in
                   ('failures', 'errors', 'skipped', 'expectedFailures', 'unexpectedSuccesses')}}
        evidence = {name: raw_asset(value) for name, value in
                    (('run', run), ('jobs', {'jobs': [job]}), ('roster', roster),
                     ('runMetadata', metadata), ('results', results))}
        evidence['log'] = c.asset(('Ran ' + str(count) + ' tests in 0.001s\n\nOK\n').encode())
        return {'schema': 'sol-r15-source-qualification-input', 'jobID': job['id'], 'evidence': evidence}

    def check(self):
        return c.validate_bundle(self.bundle, self.proof, source_manifest_sha=self.manifest_sha, qualifier=self.qualifier)

    def current(self):
        value = self.check(); boundary = value['bootstrapBoundary']
        return {'schema': 'sol-native-credential-current-r15', 'executionHost': copy.deepcopy(self.proof['executionHost']),
                'transportPins': copy.deepcopy(value['transportPins']), 'gateSHA256': value['gateSHA256'],
                'receiptSHA256': value['receiptSHA256'], 'inspectionSHA256': value['inspectionSHA256'],
                'credentials': copy.deepcopy(value['credentials']), 'observedAtEpoch': NOW + 10,
                'custody': copy.deepcopy(self.ack), 'nativeBinary': copy.deepcopy(self.binary),
                'baselineArtifact': copy.deepcopy(boundary['baselineArtifact']),
                'hostedReview': copy.deepcopy(boundary['hostedReview']), 'configurationSHA256': '2' * 64,
                'runtime': {'commit': c.RUNTIME, 'tree': c.RUNTIME_TREE, 'sourceProofSHA256': c.PINS['source-proof-v9.json']},
                'cipherFile': {key: boundary['cipherFile'][key] for key in ('bytes', 'inode', 'device', 'mode', 'mtimeNS', 'ctimeNS')},
                'process': {'pid': 9001, 'startTimeTicks': 9002, 'executableSHA256': self.binary['sha256'],
                            'commandSHA256': '4' * 64, 'selectedEnvironmentSHA256': '5' * 64,
                            'cwdMatches': True, 'sameDatabaseAndCipherPaths': True},
                'credentialKeyContentsRead': False, 'providerProbePerformed': False,
                'nativeInputSubmitted': False, 'sessionServiceConstructed': False}

    def verify(self, current=None, now=NOW + 10, require_valid=True):
        return c.verify_current(self.bundle, self.proof, self.current() if current is None else current,
                                now=now, require_valid=require_valid, source_manifest_sha=self.manifest_sha,
                                qualifier=self.qualifier)

    def close(self):
        self.history_patch.stop()
