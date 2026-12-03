#!/usr/bin/env python3
"""Cold r13 credential operator and read-only recovery guards.

Only initialize-credential-cold-r13.ts and the byte-exact native v10 primitive
can write credentials. This module uses read-only SQLite, preserves the complete
non-credential baseline, and never starts serve, wakes a Session or posts input.
"""
import base64
import contextlib
import datetime
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import sys
import time

import qualified_credential_r12 as q
import transport_contract_r13 as t

ROOT = q.ROOT
DB = ROOT / 'orchestra.sqlite'
AUTHORING = ROOT / 'authoring.sqlite3'
RUNTIME = ROOT / 'runtime'
OUT = ROOT / 'operator/credential-rehydration-v10'
TRANSPORT = ROOT / 'operator/transport-r13'
GATE = ROOT / 'operator/credential-rehydration-r13'
GATE_FILE = GATE / 'cold-bootstrap-complete-r13.json'
QUALIFIED_SHA = '89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55'
INITIALIZATION_SHA = '21b7fef69fa19fbf3c983747655a7711abdbd1f988b4e47e1c22687cd00ae79a'
METADATA_PROOF_SHA = 'd8024fb91723551cf8e9667a27cf9cc3b766a0a05cfda00632de4c724edb8419'
INIT_TAG = b'SOL_CREDENTIAL_COLD_INITIALIZATION_R13='
SCHEMA = 'sol-native-credential-cold-rehydration-r13'
need = q.need
sha = q.sha


def snapshot(path, proof, binding):
    """Complete semantic snapshot; credential plaintext/ciphertext is never returned."""
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'database-placement')
    with contextlib.closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        version = db.execute('PRAGMA data_version').fetchone()[0]
        db.execute('BEGIN')
        journal_mode = db.execute('PRAGMA journal_mode').fetchone()[0]
        need(db.execute('PRAGMA quick_check').fetchall() == [('ok',)], 'database-integrity')
        names = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        tables = {name: q.table_digest(db, name) for name in names if name != 'credential'}
        schema = list(db.execute('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name'))
        cursor = db.execute('SELECT * FROM credential ORDER BY id')
        columns = [column[0] for column in cursor.description]
        credentials = []
        for values in cursor:
            row = dict(zip(columns, values)); value = row.pop('value')
            need(isinstance(value, str), 'credential-value-shape')
            credentials.append({**row, 'valueClass': 'placeholder' if value == '{}' else 'sealed' if value.startswith('enc:v1:') else 'other',
                                'valueSHA256': sha(value.encode())})
        need(len(credentials) == 9 and len({row['id'] for row in credentials}) == 9, 'credential-roster-count')
        target = [row for row in credentials if row['id'] == q.CID]
        need(len(target) == 1 and target[0]['integration_id'] == 'xai' and target[0]['label'] == q.LABEL
             and all(target[0].get(key) is None for key in ('connector_id', 'method_id', 'active')),
             'existing-credential-identity')
        sessions = t.verify_native(db, binding)
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        enabled = db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone()[0]
        running = db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()[0]
        need(enabled == 0 and running == 0, 'scheduled-native-work')
        journal = list(db.execute('SELECT id,time_completed FROM migration ORDER BY id'))
        applied = {row[0] for row in journal}; required = set(proof['migrationIDs'])
        need(required <= applied <= required | {'20260530232709_lovely_romulus'}, 'pending-native-migration')
        if '__drizzle_migrations' in names:
            cursor = db.execute('SELECT * FROM __drizzle_migrations')
            legacy_names = [column[0] for column in cursor.description]
            for values in cursor:
                item = dict(zip(legacy_names, values)); identity = item.get('name')
                if identity is None:
                    timestamp = item.get('created_at')
                    need(type(timestamp) in (int, float), 'legacy-migration-date-unrecognized')
                    prefix = datetime.datetime.fromtimestamp(timestamp / 1000, datetime.timezone.utc).strftime('%Y%m%d%H%M%S')
                    matches = [name for name in applied if name.startswith(prefix + '_')]
                    need(len(matches) == 1, 'legacy-migration-map-unrecognized'); identity = matches[0]
                need(identity in applied, 'legacy-migration-journal-would-change')
        db.rollback()
        need(db.execute('PRAGMA data_version').fetchone()[0] == version, 'database-changed-during-snapshot')
    return {'journalMode': journal_mode, 'schemaSHA256': sha(q.canonical(schema)),
            'nonCredentialTables': tables, 'migrationJournalSHA256': sha(q.canonical(journal)),
            'credentials': credentials, 'sessions': sessions, 'pendingInputs': pending,
            'enabledSchedules': enabled, 'runningScheduledTasks': running}


def hash_file(path, limit=2 * 1024**3):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'physical-file-required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and not stat.S_IMODE(before.st_mode) & 0o022 and 0 < before.st_size <= limit, 'owned-bounded-file-required')
        checksum = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            checksum.update(block)
        after = os.fstat(stream.fileno())
    need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns)
         == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'source-file-changed')
    return {'path': str(path), 'bytes': before.st_size, 'sha256': checksum.hexdigest(), 'mode': stat.S_IMODE(before.st_mode)}


def process_absent():
    """Technical process/port absence only; never a native terminality claim."""
    need(sys.platform.startswith('linux'), 'linux-required')
    need(not os.path.lexists(ROOT / 'orchestra.pid') and not os.path.lexists(ROOT / 'runtime-ready'),
         'serve-marker-present-before-cold-operation')
    for entry in Path('/proc').iterdir():
        if not entry.name.isdigit():
            continue
        try:
            args = (entry / 'cmdline').read_bytes().split(b'\0')
        except (FileNotFoundError, ProcessLookupError):
            continue
        need(not (b'serve' in args and any(arg.endswith(b'apps/cli/src/index.ts') for arg in args)),
             'serve-process-present-before-cold-operation')
    for path in (Path('/proc/net/tcp'), Path('/proc/net/tcp6')):
        if not path.exists():
            continue
        for line in path.read_text().splitlines()[1:]:
            fields = line.split()
            need(not (len(fields) > 3 and fields[3] == '0A' and fields[1].rsplit(':', 1)[-1] == '05B0'),
                 'native-port-listening-before-cold-operation')
    return {'serverProcessAbsent': True, 'nativePortNotListening': True, 'nativeTerminalityClaimed': False}


def cipher_metadata():
    path = ROOT / 'data/orchestra/credential.key'
    if not os.path.lexists(path):
        return {'present': False}
    raw, info = q.regular(path, True, 4096)
    need(stat.S_IMODE(info.st_mode) == 0o600, 'cipher-file-mode')
    return {'present': True, 'bytes': len(raw), 'sha256': sha(raw),
            'inode': info.st_ino, 'device': info.st_dev, 'mode': 0o600}


def native_environment(binding, host):
    public = t.hosted_files(binding)
    env = {key: os.environ[key] for key in ('HOME', 'PATH') if key in os.environ}
    env.update(XDG_DATA_HOME=str(ROOT / 'data'), XDG_CONFIG_HOME=str(ROOT / 'config'),
               XDG_STATE_HOME=str(ROOT / 'state'), XDG_CACHE_HOME=str(ROOT / 'cache'),
               ORCHESTRA_DB=str(DB), ORCHESTRA_INHERIT_CREDENTIALS='0',
               ORCHESTRA_CONFIG_DIR=str(ROOT / 'config/orchestra'),
               ORCHESTRA_CREDENTIAL_KEY_FILE=str(ROOT / 'data/orchestra/credential.key'),
               GITHUB_RUN_ID=str(host['runID']), GITHUB_RUN_ATTEMPT=str(host['attempt']), NO_COLOR='1')
    env.update(binding['hostedReview']['env'])
    env['ORCHESTRA_REVIEW_CI_PUBLIC_KEY'] = public.decode().rstrip('\n')
    env['ORCHESTRA_REVIEW_CI_JOB_ID'] = str(host['jobID'])
    return env


def load_helper(mapping):
    path = TRANSPORT / 'restore_helper_r13.py'
    raw = q.regular(path, limit=1024 * 1024)[0]
    need(sha(raw) == mapping['helperSHA256'], 'restoration-helper-source-changed')
    spec = importlib.util.spec_from_file_location('bound_restore_helper_r13', path)
    module = importlib.util.module_from_spec(spec)
    exec(compile(raw, str(path), 'exec'), module.__dict__)
    return module


def read_context(expected, proof_raw):
    """Load explicitly pinned context; no implicit source or application execution."""
    need(set(expected) == {'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256'}
         and all(t.digest(value) for value in expected.values()), 'three-explicit-context-pins-required')
    files = (('binding.json', 'bindingSHA256'), ('map.json', 'transportMapSHA256'),
             ('restoration-readback.json', 'restorationReadbackSHA256'))
    parsed = []
    for filename, key in files:
        raw = q.regular(TRANSPORT / filename, True, 4 * 1024 * 1024)[0]
        need(sha(raw) == expected[key], 'installed-context-bytes-changed')
        parsed.append(json.loads(raw))
    binding, mapping, restored = parsed
    need(isinstance(proof_raw, bytes) and sha(proof_raw) == q.PROOF_SHA, 'qualified-runtime-proof-required')
    proof = json.loads(proof_raw)
    need(proof['runtimeRevision'] == q.REV and proof['runtimeTree'] == q.TREE, 'qualified-runtime-proof-differs')
    t.validate_binding(binding)
    t.validate_restoration(mapping['executionHost'], mapping, restored, binding,
                           expected['transportMapSHA256'], expected['bindingSHA256'])
    helper = load_helper(mapping); helper.validate_binding(binding)
    return {'binding': binding, 'mapping': mapping, 'restoration': restored, 'proof': proof, 'helper': helper,
            'hashes': dict(expected)}


def inventory(binding):
    raw = q.regular(TRANSPORT / 'database-inventory.json', True, 4 * 1024 * 1024)[0]
    need(sha(raw) == binding['sourceDatabaseInventorySHA256'] == t.SOURCE_INVENTORY_SHA256,
         'actual-complete-source-inventory-changed')
    value = json.loads(raw)
    need(value['kind'] == 'sol-r13-read-only-final-checkpoint-inventory'
         and value['databaseOpenedReadOnly'] is True and value['providerExecutionStarted'] is False
         and value['digestAlgorithmSourceSHA256'] == QUALIFIED_SHA
         and {key: value['sourceHost'][key] for key in ('runID', 'jobID', 'attempt')} == t.SOURCE_HOST,
         'source-inventory-provenance-differs')
    return value


def verify_source_snapshot(binding, observed, original):
    for name in ('schemaSHA256', 'migrationJournalSHA256', 'nonCredentialTables', 'credentials', 'journalMode', 'pendingInputs'):
        need(observed[name] == original[name], 'source-inventory-semantic-baseline-differs')
    need(observed['enabledSchedules'] == original['enabledScheduledTasks']
         and observed['runningScheduledTasks'] == original['runningScheduledTasks'], 'source-scheduling-baseline-differs')
    for name, field in (('orchestra.sqlite', 'database'), ('authoring.sqlite3', 'authoringDatabase')):
        actual = hash_file(ROOT / name)
        pin = binding['pairedCheckpoint']['pairedFiles'][name]
        need({key: actual[key] for key in ('bytes', 'sha256')} == pin
             == {key: original[field][key] for key in ('bytes', 'sha256')}, 'actual-restored-pair-differs')
    need(all(row['valueClass'] == 'placeholder' for row in observed['credentials']), 'nine-source-placeholders-required')


def transport_readback(host, binding, mapping, proof, helper):
    """Read-only host/files/custody evidence, valid before or after serve."""
    need(sys.platform.startswith('linux'), 'linux-required')
    t.validate_host(host); t.validate_binding(binding)
    actual = json.loads(q.regular(TRANSPORT / 'execution-source.json', limit=16384)[0])
    need(actual == {key: host[key] for key in ('runID', 'attempt', 'workflowSource', 'branch')}
         and q.regular(TRANSPORT / 'actions-job-id', limit=100)[0].decode().strip() == str(host['jobID']),
         'actual-new-host-mismatch')
    need((ROOT / 'restore-verified').is_file() and (ROOT / 'baseline-accepted.json').is_file(), 'restore-baseline-not-ready')
    baseline = json.loads(q.regular(ROOT / 'baseline-accepted.json', limit=16384)[0])
    need(set(baseline) == {'artifactID', 'artifactDigest', 'qualificationReceipt'}
         and baseline['qualificationReceipt'] is False
         and re.fullmatch('[1-9][0-9]*', baseline['artifactID']) and t.digest(baseline['artifactDigest']),
         'new-host-baseline-artifact-missing')
    ack = json.loads(q.regular(ROOT / 'checkpoint-ack.json', limit=16384)[0])
    age = time.time() - ack.get('receivedAt', 0)
    need(ack.get('operatorFilesDurable') is True and 0 <= age <= 900, 'owner-custody-not-current')
    need(not os.path.lexists(str(DB) + '.migration-backups.json') and not os.path.lexists(str(DB) + '.migration-work'),
         'pending-migration-recovery')
    for item in proof['files']:
        raw = q.regular(RUNTIME / item['path'], limit=1024 * 1024)[0]
        need(sha(raw) == item['sha256'] and len(raw) == item['bytes'], 'qualified-runtime-source-changed')
    need(helper.git(RUNTIME, 'rev-parse', 'HEAD').decode().strip() == q.REV
         and helper.git(RUNTIME, 'rev-parse', 'HEAD^{tree}').decode().strip() == q.TREE
         and helper.git(RUNTIME, 'status', '--porcelain=v1', '--untracked-files=all') == b'', 'qualified-runtime-changed')
    filesystem, cohort = q.filesystem_readback(helper, binding)
    need(sha(q.regular(ROOT / 'config/orchestra/orchestra.json', limit=200000)[0]) == binding['configuration']['sha256'],
         'effective-config-changed')
    binary = hash_file(mapping['nativeBinary']['path'], 512 * 1024 * 1024)
    need(binary == mapping['nativeBinary'] and os.access(binary['path'], os.X_OK), 'actual-native-binary-differs')
    t.hosted_files(binding)
    return {'filesystem': filesystem, 'cohort': cohort, 'authoringDatabase': hash_file(AUTHORING),
            'cipherFile': cipher_metadata(), 'nativeBinary': binary, 'baselineArtifact': baseline,
            'hostedReview': binding['hostedReview'],
            'custody': {'checkpointID': ack.get('checkpointID'), 'receivedAt': ack['receivedAt'], 'ageSeconds': age}}


def preflight(host, binding, mapping, proof, helper):
    absence = process_absent()
    value = transport_readback(host, binding, mapping, proof, helper)
    value.update(database=snapshot(DB, proof, binding), processAbsence=absence)
    process_absent()
    return value, mapping['nativeBinary']['path'], native_environment(binding, host)


def stable(value):
    return {key: item for key, item in value.items() if key != 'custody'}


def initialize(source, binary, env):
    need(sha(source) == INITIALIZATION_SHA, 'qualified-cold-initializer-changed')
    run = subprocess.run([binary, '--eval', source.decode()], cwd=RUNTIME / 'packages/core', env=env,
                         input=q.canonical({'mode': 'initialize', 'credentialID': q.CID}), capture_output=True, timeout=120)
    rows = [line[len(INIT_TAG):] for line in run.stdout.splitlines() if line.startswith(INIT_TAG)]
    need(run.returncode == 0 and len(rows) == 1, 'cold-initialization-uncertain')
    value = json.loads(rows[0])
    need(value == {'schema': 'sol-native-credential-cold-initialization-r13', 'mode': 'initialize',
                   'credentialID': q.CID, 'rawCredentialCount': 9, 'sealedPlaceholderCount': 9,
                   'placeholderPlaintextsVerified': True, 'identityPreserved': True,
                   'explicitCredentialUpdateCount': 0, 'sessionServiceConstructed': False},
         'cold-initialization-readback-differs')
    return value


def check_initialization(before, after):
    exempt = {'database', 'cipherFile'}
    need({key: value for key, value in stable(before).items() if key not in exempt}
         == {key: value for key, value in stable(after).items() if key not in exempt},
         'cold-initialization-changed-host-or-files')
    need(after['cipherFile']['present'] is True and
         (before['cipherFile']['present'] is False or before['cipherFile'] == after['cipherFile']),
         'cold-cipher-identity-changed')
    delta = q.initialization_delta(before['database'], after['database'])
    return {**delta, 'source': 'actual restored pair compared with isolated Credential.node initialization before serve',
            'sealingAuthorNotSeparatelyInstrumented': False,
            'initializationSourceSHA256': INITIALIZATION_SHA, 'sessionServiceConstructed': False}


def source_pins(payload):
    need(t.digest(payload['sourceManifestSHA256']) and t.digest(payload['remoteSourceSHA256']), 'reviewed-source-pins-required')
    return {'sourceManifestSHA256': payload['sourceManifestSHA256'], 'operatorSourceSHA256': payload['remoteSourceSHA256'],
            'qualifiedCredentialHelperSHA256': QUALIFIED_SHA, 'nativeProgramSHA256': q.NATIVE_SHA,
            'initializationSourceSHA256': INITIALIZATION_SHA, 'runtimeProofSHA256': q.PROOF_SHA}


def run_phase(mode, base, payload, binding, mapping, proof, helper, native_source, init_source):
    """One phase, no retry. Durable attempt markers are owned by main/native primitive."""
    host = base['executionHost']
    before, binary, env = preflight(host, binding, mapping, proof, helper)
    if mode == 'inspect':
        original = inventory(binding); verify_source_snapshot(binding, before['database'], original)
        q.save(OUT / 'cold-initialization-attempt-r13.json', {**base, 'state': 'initialization-attempted'})
        again, _, _ = preflight(host, binding, mapping, proof, helper)
        need(stable(before) == stable(again), 'boundary-changed-before-cold-initialization')
        initialized_readback = initialize(init_source, binary, env)
        initialized, _, _ = preflight(host, binding, mapping, proof, helper)
        delta = check_initialization(before, initialized)
        native_readback = q.native('inspect', native_source, binary, env)
        after, _, _ = preflight(host, binding, mapping, proof, helper)
        need(stable(initialized) == stable(after), 'native-inspection-changed-storage')
        return {**base, 'state': 'cold-inspected-not-applied', 'before': before, 'after': after,
                'nativeInitializationReadback': initialized_readback, 'nativeInitializationDelta': delta,
                'nativeInspectionReadback': native_readback, 'nativeUpdateCount': 0,
                'allNonCredentialTablesUnchanged': True, 'nativeInputsPreserved': True}
    raw = q.regular(OUT / 'cold-inspection-readback-r13.json', True, 4 * 1024 * 1024)[0]
    need(sha(raw) == payload['inspectionSHA256'], 'actual-cold-inspection-sha-required')
    inspection = json.loads(raw)
    need(inspection['state'] == 'cold-inspected-not-applied' and inspection['schema'] == SCHEMA
         and all(inspection[key] == base[key] for key in ('executionHost', 'bindingSHA256', 'sourcePins',
                                                        'transportMapSHA256', 'restorationReadbackSHA256'))
         and stable(inspection['after']) == stable(before), 'post-initialization-boundary-changed')
    need(not os.path.lexists(OUT / 'native-update-attempt.json') and not os.path.lexists(GATE),
         'update-or-cold-completion-already-attempted')
    provider = q.probe(payload['key'], payload['expiresAtEpoch'])
    again, _, _ = preflight(host, binding, mapping, proof, helper)
    need(stable(before) == stable(again) and payload['expiresAtEpoch'] - time.time() >= q.MIN_VALIDITY,
         'boundary-changed-before-native-update')
    updated = q.native('apply', native_source, binary, env, payload['inspectionSHA256'], payload['key'])
    verified = q.native('verify', native_source, binary, env, key=payload['key'])
    after, _, _ = preflight(host, binding, mapping, proof, helper)
    need({key: value for key, value in stable(before).items() if key != 'database'}
         == {key: value for key, value in stable(after).items() if key != 'database'}, 'host-or-filesystem-changed')
    columns = q.same_id_delta(before['database'], after['database'])
    source_without = {key: value for key, value in q.without_credentials(inspection['before']['database']).items() if key != 'journalMode'}
    actual_without = {key: value for key, value in q.without_credentials(after['database']).items() if key != 'journalMode'}
    need(source_without == actual_without, 'source-noncredential-state-changed')
    need(payload['expiresAtEpoch'] - time.time() >= q.MIN_VALIDITY, 'key-expiry-insufficient-after-update')
    return {**base, 'state': 'cold-rehydrated-existing-id', 'inspectionSHA256': payload['inspectionSHA256'],
            'nativeInitializationDelta': inspection['nativeInitializationDelta'], 'before': before, 'after': after,
            'providerProbe': provider, 'nativeUpdateReadback': updated, 'freshProcessReadback': verified,
            'changedCredentialColumns': columns, 'nativeUpdateCount': 1,
            'candidateExpiresAtEpoch': payload['expiresAtEpoch'], 'minimumRemainingValiditySeconds': q.MIN_VALIDITY,
            'remainingValiditySeconds': payload['expiresAtEpoch'] - time.time(),
            'allNonCredentialTablesUnchanged': True, 'nativeInputsPreserved': True,
            'credentialIDPreserved': True, 'labelPreserved': True, 'historicalKeyMetadataRestored': True,
            'otherCredentialRowsUnchangedSincePostSealingInspection': True,
            'runtimeStarted': False, 'sessionServiceConstructed': False}


def completed_evidence(binding, mapping, restoration, *, source_manifest_sha, hashes):
    """Immutable cold proof only; usable after recovery has legitimately appended events."""
    t.validate_binding(binding)
    t.validate_restoration(mapping['executionHost'], mapping, restoration, binding,
                           hashes['transportMapSHA256'], hashes['bindingSHA256'])
    raw = q.regular(GATE_FILE, True, 4 * 1024 * 1024)[0]; gate = json.loads(raw)
    need(gate['schema'] == 'sol-native-credential-cold-bootstrap-complete-r13'
         and gate['sourceHost'] == t.SOURCE_HOST and gate['executionHost'] == mapping['executionHost']
         and gate['credentialID'] == q.CID and gate['runtimeRevision'] == q.REV
         and gate['bindingSHA256'] == hashes['bindingSHA256']
         and gate['transportMapSHA256'] == hashes['transportMapSHA256']
         and gate['restorationReadbackSHA256'] == hashes['restorationReadbackSHA256']
         and gate['finalCheckpointReceiptSHA256'] == binding['pairedCheckpoint']['receiptSHA256']
         and gate['sourceDatabaseInventorySHA256'] == binding['sourceDatabaseInventorySHA256'],
         'cold-gate-provenance-differs')
    pins = gate['sourcePins']
    need(pins['sourceManifestSHA256'] == source_manifest_sha and t.digest(source_manifest_sha)
         and pins['qualifiedCredentialHelperSHA256'] == QUALIFIED_SHA and pins['nativeProgramSHA256'] == q.NATIVE_SHA
         and pins['initializationSourceSHA256'] == INITIALIZATION_SHA and pins['runtimeProofSHA256'] == q.PROOF_SHA
         and t.digest(pins['operatorSourceSHA256']), 'cold-gate-qualified-source-differs')
    required_true = ('initializationCompleted', 'freshReadbackCompleted', 'allNonCredentialTablesUnchanged',
                     'nativeInputsPreserved', 'serverProcessAbsent')
    need(all(gate.get(name) is True for name in required_true) and gate['nativeUpdateCount'] == 1
         and gate['nativeTerminalityClaimed'] is False and gate['nativeInputsCreated'] is False
         and gate['nativeVerdictCreated'] is False, 'cold-gate-completion-flags-differ')
    readbacks = []
    for filename, key in (('cold-inspection-readback-r13.json', 'inspectionSHA256'),
                          ('cold-rehydration-readback-r13.json', 'rehydrationReadbackSHA256')):
        data = q.regular(OUT / filename, True, 4 * 1024 * 1024)[0]
        need(sha(data) == gate[key], 'cold-readback-bytes-differ')
        value = json.loads(data)
        need(value['schema'] == SCHEMA and value['sourcePins'] == pins
             and all(value[name] == gate[name] for name in ('executionHost', 'sourceHost', 'credentialID', 'runtimeRevision',
                                                          'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256',
                                                          'finalCheckpointReceiptSHA256', 'sourceDatabaseInventorySHA256')),
             'cold-readback-provenance-differs')
        readbacks.append(value)
    inspection, receipt = readbacks
    need(inspection['state'] == 'cold-inspected-not-applied' and inspection['nativeUpdateCount'] == 0
         and receipt['state'] == 'cold-rehydrated-existing-id' and receipt['nativeUpdateCount'] == 1
         and receipt['inspectionSHA256'] == gate['inspectionSHA256']
         and stable(inspection['after']) == stable(receipt['before']), 'cold-phase-chain-differs')
    check_initialization(inspection['before'], inspection['after'])
    q.same_id_delta(receipt['before']['database'], receipt['after']['database'])
    need(gate['postCredentialDatabaseSHA256'] == sha(q.canonical(receipt['after']['database']))
         and gate['nativeInputsPending'] == receipt['after']['database']['pendingInputs']
         and all(row['valueClass'] == 'sealed' for row in receipt['after']['database']['credentials']),
         'cold-completed-baseline-differs')
    return {'gate': gate, 'gateSHA256': sha(raw), 'inspection': inspection, 'receipt': receipt}


def guard_cold_completed(binding, mapping, restoration, proof, helper, *, source_manifest_sha, hashes,
                         require_server_absent=False):
    """Strict full baseline guard before the one recovery input, not an observer afterward."""
    evidence = completed_evidence(binding, mapping, restoration, source_manifest_sha=source_manifest_sha, hashes=hashes)
    if require_server_absent:
        process_absent()
    current = transport_readback(mapping['executionHost'], binding, mapping, proof, helper)
    current['database'] = snapshot(DB, proof, binding)
    expected = evidence['receipt']['after']
    need(current['database'] == expected['database'], 'completed-cold-database-baseline-changed')
    for name in ('filesystem', 'cohort', 'authoringDatabase', 'cipherFile', 'nativeBinary', 'baselineArtifact', 'hostedReview'):
        need(current[name] == expected[name], 'completed-cold-host-or-files-baseline-changed')
    need(evidence['receipt']['candidateExpiresAtEpoch'] - time.time() >= q.MIN_VALIDITY, 'credential-validity-insufficient-before-recovery')
    return {**evidence, 'current': current, 'nativeTerminalityClaimed': False}


def main():
    os.umask(0o077); payload = json.load(sys.stdin); mode = payload.get('mode')
    need(mode in ('inspect', 'apply'), 'mode-required')
    host = payload['executionHost']; t.validate_host(host)
    def asset(name):
        raw = base64.b64decode(payload[name + 'B64'], validate=True)
        need(sha(raw) == payload[name + 'SHA256'], 'prepared-input-changed'); return raw
    mapping_raw = asset('transportMap'); restored_raw = asset('restoration'); binding_raw = asset('binding')
    native_source = asset('nativeSource'); init_source = asset('initializationSource')
    proof_raw = asset('sourceProof'); metadata_raw = asset('metadataProof')
    need(sha(native_source) == q.NATIVE_SHA and sha(init_source) == INITIALIZATION_SHA
         and sha(proof_raw) == q.PROOF_SHA and sha(metadata_raw) == METADATA_PROOF_SHA, 'qualified-source-proof')
    metadata = json.loads(metadata_raw)
    need(metadata['sourceReceiptSHA256'] == q.HISTORICAL_RECEIPT_SHA and metadata['credentialID'] == q.CID
         and metadata['label'] == q.LABEL and metadata['metadata'] == {'type': 'key'}
         and metadata['metadataSHA256'] == sha(q.canonical(metadata['metadata'])) == q.META_SHA,
         'historical-key-metadata-not-proven')
    hashes = {'bindingSHA256': sha(binding_raw), 'transportMapSHA256': sha(mapping_raw),
              'restorationReadbackSHA256': sha(restored_raw)}
    context = read_context(hashes, proof_raw)
    binding, mapping, restored, proof, helper = (context[key] for key in ('binding', 'mapping', 'restoration', 'proof', 'helper'))
    need(mapping['executionHost'] == host and json.loads(mapping_raw) == mapping and json.loads(restored_raw) == restored
         and json.loads(binding_raw) == binding, 'provided-and-installed-context-differs')
    process_absent()
    need(OUT.parent.resolve(strict=True) == OUT.parent, 'operator-root-not-physical')
    if mode == 'inspect':
        OUT.mkdir(mode=0o700)
    need(OUT.resolve(strict=True) == OUT and OUT.is_dir() and stat.S_IMODE(OUT.stat().st_mode) == 0o700,
         'private-native-output-required')
    lock = os.open(OUT / 'operation.lock', os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    try:
        base = {'schema': SCHEMA, 'sourceHost': t.SOURCE_HOST, 'executionHost': host, 'runtimeRevision': q.REV,
                'runtimeTree': q.TREE, 'credentialID': q.CID, 'providerID': 'xai', 'label': q.LABEL,
                **hashes, 'sourcePins': source_pins(payload),
                'finalCheckpointReceiptSHA256': binding['pairedCheckpoint']['receiptSHA256'],
                'sourceDatabaseInventorySHA256': binding['sourceDatabaseInventorySHA256'],
                'sourceCheckpoint': binding['pairedCheckpoint'],
                'nativeTerminalityClaimed': False, 'nativeInputsCreated': False, 'nativeVerdictCreated': False,
                'observedAt': datetime.datetime.now(datetime.timezone.utc).isoformat()}
        q.save(OUT / (mode + '-attempt-r13.json'), {**base, 'mode': mode, 'state': 'attempted'})
        try:
            receipt = run_phase(mode, base, payload, binding, mapping, proof, helper, native_source, init_source)
            receipt['completedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
            name = 'cold-inspection-readback-r13.json' if mode == 'inspect' else 'cold-rehydration-readback-r13.json'
            raw = q.save(OUT / name, receipt)
            if mode == 'apply':
                process_absent()
                gate = {key: receipt[key] for key in ('sourceHost', 'executionHost', 'runtimeRevision', 'credentialID',
                         'bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256', 'sourcePins',
                         'finalCheckpointReceiptSHA256', 'sourceDatabaseInventorySHA256')}
                gate.update(schema='sol-native-credential-cold-bootstrap-complete-r13',
                            inspectionSHA256=receipt['inspectionSHA256'], rehydrationReadbackSHA256=sha(raw),
                            postCredentialDatabaseSHA256=sha(q.canonical(receipt['after']['database'])),
                            initializationCompleted=True, nativeUpdateCount=1, freshReadbackCompleted=True,
                            allNonCredentialTablesUnchanged=True, nativeInputsPreserved=True,
                            nativeInputsPending=receipt['after']['database']['pendingInputs'],
                            serverProcessAbsent=True, nativeTerminalityClaimed=False,
                            nativeInputsCreated=False, nativeVerdictCreated=False, completedAt=receipt['completedAt'])
                GATE.mkdir(mode=0o700)
                q.save(GATE_FILE, gate)
            print(json.dumps({'state': receipt['state'], 'receipt': receipt, 'receiptSHA256': sha(raw)}))
        except Exception as error:
            failure = {**base, 'mode': mode, 'state': 'stopped-reconcile-without-retry',
                       'errorCode': str(error) if isinstance(error, q.Refused) else 'private-processing-failure',
                       'initializationMarkerExists': os.path.lexists(OUT / 'cold-initialization-attempt-r13.json'),
                       'nativeUpdateMarkerExists': os.path.lexists(OUT / 'native-update-attempt.json')}
            q.save(OUT / (mode + '-failure-r13.json'), failure)
            print(json.dumps(failure)); raise SystemExit(2)
    finally:
        os.close(lock)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('{"state":"stopped-reconcile-without-retry","errorCode":"private-processing-failure"}')
        raise SystemExit(2)
