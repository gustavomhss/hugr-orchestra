"""R15 cold producer and current readback. Only qualified native primitives mutate credentials."""
import contextlib
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import time

import credentials_r15 as c

ROOT = Path(c.ROOT)
OUT = Path(c.OUT)
TRANSPORT = ROOT / 'operator/transport-r15'
GATE_FILE = Path(c.GATE_PATH)
DB = ROOT / 'orchestra.sqlite'
RUNTIME = ROOT / 'runtime'
need = c.need

def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def installed_identity(context):
    q = context['q']; host = context['restorationProof']['executionHost']
    actual = c.decode(q.regular(TRANSPORT / 'execution-source.json', limit=16384)[0])
    need(actual == {key: host[key] for key in ('runID', 'attempt', 'workflowSource', 'branch')}
         and q.regular(TRANSPORT / 'actions-job-id', limit=100)[0].decode().strip() == str(host['jobID']),
         'actual execution host differs')
    for filename, key in (('binding.json', 'bindingSHA256'), ('map.json', 'transportMapSHA256'),
                           ('restoration-readback.json', 'restorationReadbackSHA256')):
        raw = q.regular(TRANSPORT / filename, True, 8 * 1024 * 1024)[0]
        need(c.sha(raw) == context['hashes'][key], 'installed restoration bytes differ')
    raw = q.regular(TRANSPORT / 'database-inventory.json', True, 8 * 1024 * 1024)[0]
    need(c.sha(raw) == context['restorationProof']['transportPins']['sourceDatabaseInventorySHA256'],
         'installed source inventory differs')

def runtime_readback(context):
    q, cold, helper = (context[name] for name in ('q', 'cold', 'helper'))
    proof = c.decode(context['files']['source-proof-v9.json'])
    need(proof['runtimeRevision'] == c.RUNTIME and proof['runtimeTree'] == c.RUNTIME_TREE,
         'qualified runtime proof differs')
    for item in proof['files']:
        raw = q.regular(RUNTIME / item['path'], limit=1024 * 1024)[0]
        need(c.sha(raw) == item['sha256'] and len(raw) == item['bytes'], 'runtime source differs')
    need(helper.git(RUNTIME, 'rev-parse', 'HEAD').decode().strip() == c.RUNTIME
         and helper.git(RUNTIME, 'rev-parse', 'HEAD^{tree}').decode().strip() == c.RUNTIME_TREE
         and helper.git(RUNTIME, 'status', '--porcelain=v1', '--untracked-files=all') == b'', 'runtime tree changed')
    binary = cold.hash_file(context['mapping']['nativeBinary']['path'], 512 * 1024 * 1024)
    need(binary == context['mapping']['nativeBinary'] and os.access(binary['path'], os.X_OK),
         'actual Bun binary differs')
    return binary

def custody(context):
    raw = context['q'].regular(ROOT / 'checkpoint-ack.json', limit=16384)[0]
    value = c.decode(raw)
    c.ack(value, time.time())
    return value

def baseline(context):
    q = context['q']
    need((ROOT / 'restore-verified').is_file() and (ROOT / 'baseline-accepted.json').is_file(),
         'actual restoration and baseline must be complete')
    value = c.decode(q.regular(ROOT / 'baseline-accepted.json', limit=16384)[0])
    need(set(value) == {'artifactID', 'artifactDigest', 'qualificationReceipt'}
         and value['qualificationReceipt'] is False and isinstance(value['artifactID'], str)
         and value['artifactID'].isdigit() and int(value['artifactID']) > 0 and c.digest(value['artifactDigest']),
         'actual new-host baseline artifact required')
    return value

def hosted(context):
    q, restore = context['q'], context['restorer']
    value = context['binding']['hostedReview']
    restore.hosted_files(context['binding'])
    configuration = q.regular(ROOT / 'config/orchestra/orchestra.json', limit=200000)[0]
    need(c.sha(configuration) == context['binding']['configuration']['sha256'], 'effective configuration changed')
    return value, c.sha(configuration)

def cipher_snapshot(context):
    """Bootstrap may hash the key through the qualified reader; also bind immutable write timestamps."""
    path = ROOT / 'data/orchestra/credential.key'
    if not os.path.lexists(path):
        return {'present': False}
    before = cipher_stat()
    value = context['cold'].cipher_metadata()
    after = cipher_stat()
    need(before == after and value['present'] is True
         and all(value[key] == after[key] for key in ('bytes', 'inode', 'device', 'mode')),
         'native cipher changed during bootstrap readback')
    return {**value, **after}

def cold_preflight(context):
    q, cold = context['q'], context['cold']
    installed_identity(context)
    absence = cold.process_absent()
    need(not os.path.lexists(str(DB) + '.migration-backups.json')
         and not os.path.lexists(str(DB) + '.migration-work'), 'pending migration recovery')
    binary = runtime_readback(context)
    filesystem, cohort = q.filesystem_readback(context['helper'], context['binding'])
    public, configuration_sha = hosted(context)
    value = {'filesystem': filesystem, 'cohort': cohort,
             'authoringDatabase': cold.hash_file(ROOT / 'authoring.sqlite3'),
             'cipherFile': cipher_snapshot(context), 'nativeBinary': binary,
             'baselineArtifact': baseline(context), 'hostedReview': public,
             'configurationSHA256': configuration_sha, 'custody': custody(context),
             'processAbsence': absence,
             'database': cold.snapshot(DB, c.decode(context['files']['source-proof-v9.json']), context['binding'])}
    cold.process_absent()
    # This immutable primitive builds only the reviewed XDG/database/hosted environment.
    env = cold.native_environment(context['binding'], context['restorationProof']['executionHost'])
    return value, binary['path'], env

def source_baseline(context, before):
    inventory = context['inventory']; proof = context['restorationProof']
    database = before['database']
    for key in ('schemaSHA256', 'migrationJournalSHA256', 'nonCredentialTables', 'credentials', 'journalMode', 'pendingInputs'):
        need(database[key] == inventory[key], 'source inventory baseline differs: ' + key)
    need(database['sessions'] == proof['sourceBoundary']['sessions']
         and database['enabledSchedules'] == inventory['enabledScheduledTasks'] == 0
         and database['runningScheduledTasks'] == inventory['runningScheduledTasks'] == 0
         and before['cipherFile'] == {'present': False}, 'fresh placeholder/cipher/native baseline required')
    c.credentials(database['credentials'], sealed=False)
    for name, field in (('orchestra.sqlite', 'database'), ('authoring.sqlite3', 'authoringDatabase')):
        actual = context['cold'].hash_file(ROOT / name)
        pin = proof['checkpoint']['pairedFiles'][name]
        need({key: actual[key] for key in ('bytes', 'sha256')} == pin
             == {key: inventory[field][key] for key in ('bytes', 'sha256')}, 'actual restored pair differs')

def base(context, manifest_sha, files):
    proof = c.restoration(context['restorationProof'])
    return {'schema': c.SCHEMA, 'checkpointSourceHost': proof['checkpointSourceHost'],
            'nativeProofHost': proof['nativeProofHost'], 'executionHost': proof['executionHost'],
            'runtimeRevision': c.RUNTIME, 'runtimeTree': c.RUNTIME_TREE, 'credentialID': c.CID,
            'providerID': 'xai', 'label': c.LABEL, 'transportPins': proof['transportPins'],
            'sourceCheckpoint': proof['checkpoint'], 'sourcePins': c.source_pins(files, manifest_sha),
            'historicalCredentialEvidence': c.HISTORY, 'observedAt': utc(),
            'nativeInputSubmitted': False, 'providerTurnSubmitted': False, 'nativeVerdictCreated': False,
            'nativeTerminalityClaimed': False, 'sessionServiceConstructed': False, 'runtimeStarted': False}

def phase(mode, payload, context):
    q, cold, files = (context[name] for name in ('q', 'cold', 'files'))
    need(mode in ('inspect', 'apply'), 'cold phase required')
    before, binary, env = cold_preflight(context)
    common = base(context, payload['sourceManifestSHA256'], files)
    native = files['native_credential_r15.ts']
    need(native == c.native_source(files['historical/credential-native-v10.ts']), 'native namespace composition differs')
    if mode == 'inspect':
        source_baseline(context, before)
        q.save(OUT / 'initialization-attempt-r15.json', {**common, 'state': 'initialization-attempted'})
        again, _, _ = cold_preflight(context)
        need(c.stable(before) == c.stable(again), 'boundary changed before initialization')
        initialized_readback = cold.initialize(files['historical/initialize-credential-cold-r13.ts'], binary, env)
        initialized, _, _ = cold_preflight(context)
        delta = cold.check_initialization(before, initialized)
        inspected = q.native('inspect', native, binary, env)
        after, _, _ = cold_preflight(context)
        need(c.stable(initialized) == c.stable(after), 'native inspection changed storage')
        return {**common, 'state': 'cold-inspected-not-applied', 'before': before, 'after': after,
                'nativeInitializationReadback': initialized_readback, 'nativeInitializationDelta': delta,
                'nativeInspectionReadback': inspected, 'nativeUpdateCount': 0,
                'allNonCredentialTablesUnchanged': True, 'nativeInputsPreserved': True}
    raw = q.regular(OUT / 'cold-inspection-readback-r15.json', True, 8 * 1024 * 1024)[0]
    need(c.sha(raw) == payload['inspectionSHA256'], 'actual new inspection hash required')
    inspection = c.decode(raw)
    need(inspection['schema'] == c.SCHEMA and inspection['state'] == 'cold-inspected-not-applied'
         and all(inspection[name] == common[name] for name in
                 ('checkpointSourceHost', 'nativeProofHost', 'executionHost', 'transportPins', 'sourcePins',
                  'sourceCheckpoint', 'historicalCredentialEvidence'))
         and c.stable(inspection['after']) == c.stable(before), 'post-initialization boundary changed')
    need(not os.path.lexists(OUT / 'native-update-attempt.json') and not os.path.lexists(GATE_FILE),
         'update or completion already attempted')
    provider = q.probe(payload['key'], payload['expiresAtEpoch'])
    again, _, _ = cold_preflight(context)
    need(c.stable(before) == c.stable(again) and payload['expiresAtEpoch'] - time.time() >= c.MIN_VALIDITY,
         'boundary changed before native update')
    updated = q.native('apply', native, binary, env, payload['inspectionSHA256'], payload['key'])
    verified = q.native('verify', native, binary, env, key=payload['key'])
    after, _, _ = cold_preflight(context)
    need({key: value for key, value in c.stable(before).items() if key != 'database'}
         == {key: value for key, value in c.stable(after).items() if key != 'database'},
         'same-ID update changed host files')
    columns = q.same_id_delta(before['database'], after['database'])
    need({key: value for key, value in q.without_credentials(inspection['before']['database']).items() if key != 'journalMode'}
         == {key: value for key, value in q.without_credentials(after['database']).items() if key != 'journalMode'},
         'source noncredential state changed')
    remaining = payload['expiresAtEpoch'] - time.time()
    need(remaining >= c.MIN_VALIDITY, 'credential expires too soon after native update')
    return {**common, 'state': 'cold-rehydrated-existing-id', 'inspectionSHA256': payload['inspectionSHA256'],
            'nativeInitializationDelta': inspection['nativeInitializationDelta'], 'before': before, 'after': after,
            'providerProbe': provider, 'nativeUpdateReadback': updated, 'freshProcessReadback': verified,
            'changedCredentialColumns': columns, 'nativeUpdateCount': 1,
            'candidateExpiresAtEpoch': payload['expiresAtEpoch'], 'minimumRemainingValiditySeconds': c.MIN_VALIDITY,
            'remainingValiditySeconds': remaining, 'allNonCredentialTablesUnchanged': True,
            'nativeInputsPreserved': True, 'credentialIDPreserved': True, 'labelPreserved': True,
            'historicalKeyMetadataRestored': True, 'otherCredentialRowsUnchangedSincePostSealingInspection': True}

def make_gate(receipt, inspection_raw, receipt_raw):
    gate = {key: receipt[key] for key in ('checkpointSourceHost', 'nativeProofHost', 'executionHost',
             'runtimeRevision', 'runtimeTree', 'credentialID', 'providerID', 'label', 'transportPins',
             'sourceCheckpoint', 'sourcePins', 'historicalCredentialEvidence', 'nativeInputSubmitted',
             'providerTurnSubmitted', 'nativeVerdictCreated', 'nativeTerminalityClaimed', 'sessionServiceConstructed',
             'runtimeStarted')}
    gate.update(schema='sol-native-credential-cold-bootstrap-complete-r15',
                inspectionSHA256=c.sha(inspection_raw), rehydrationReadbackSHA256=c.sha(receipt_raw),
                postCredentialDatabaseSHA256=c.sha(c.canonical(receipt['after']['database'])),
                initializationCompleted=True, nativeUpdateCount=1, freshReadbackCompleted=True,
                allNonCredentialTablesUnchanged=True, nativeInputsPreserved=True,
                nativeInputsPending=receipt['after']['database']['pendingInputs'], serverProcessAbsent=True,
                completedAt=receipt['completedAt'])
    return gate

def run(payload, context):
    mode = payload.get('mode')
    need(mode in ('inspect', 'apply'), 'only cold inspect/apply are admitted')
    files, q = context['files'], context['q']
    c.package(files, payload['sourceManifestSHA256'])
    need(payload['sourceManifestSHA256'] == context['sourceManifestSHA256'], 'current package differs')
    installed_identity(context); context['cold'].process_absent()
    need(OUT.parent.resolve(strict=True) == OUT.parent, 'physical operator root required')
    if mode == 'inspect':
        OUT.mkdir(mode=0o700)
        fd = os.open(OUT.parent, os.O_RDONLY); os.fsync(fd); os.close(fd)
    need(OUT.resolve(strict=True) == OUT and OUT.is_dir() and stat.S_IMODE(OUT.stat().st_mode) == 0o700,
         'fresh private COLD namespace required')
    lock = os.open(OUT / 'operation.lock', os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    try:
        common = base(context, payload['sourceManifestSHA256'], files)
        q.save(OUT / (mode + '-attempt-r15.json'), {**common, 'mode': mode, 'state': 'attempted',
                                                  'automaticRetryPermitted': False})
        try:
            receipt = phase(mode, payload, context)
            receipt['completedAt'] = utc()
            name = 'cold-inspection-readback-r15.json' if mode == 'inspect' else 'cold-rehydration-readback-r15.json'
            raw = q.save(OUT / name, receipt)
            if mode == 'apply':
                context['cold'].process_absent()
                inspection_raw = q.regular(OUT / 'cold-inspection-readback-r15.json', True, 8 * 1024 * 1024)[0]
                gate = make_gate(receipt, inspection_raw, raw)
                c.validate_receipts(inspection_raw, raw, c.encoded(gate), context['inventoryRaw'], files,
                                    context['restorationProof'], payload['sourceManifestSHA256'])
                q.save(GATE_FILE, gate)
            return {'state': receipt['state'], 'receipt': receipt, 'receiptSHA256': c.sha(raw)}
        except Exception as error:
            failure = {**common, 'mode': mode, 'state': 'stopped-reconcile-without-retry',
                       'errorCode': str(error) if isinstance(error, (ValueError, q.Refused)) else 'private-processing-failure',
                       'initializationMarkerExists': os.path.lexists(OUT / 'initialization-attempt-r15.json'),
                       'nativeUpdateMarkerExists': os.path.lexists(OUT / 'native-update-attempt.json')}
            q.save(OUT / (mode + '-failure-r15.json'), failure)
            raise ValueError('Cold phase stopped; reconcile without retry') from None
    finally:
        os.close(lock)

def credential_rows():
    """Read ciphertext hashes only. A read transaction tolerates unrelated native event appends."""
    with contextlib.closing(sqlite3.connect(DB.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        cursor = db.execute('SELECT * FROM credential ORDER BY id')
        columns = [column[0] for column in cursor.description]
        rows = []
        for values in cursor:
            row = dict(zip(columns, values)); value = row.pop('value')
            need(isinstance(value, str) and value.startswith('enc:v1:'), 'current sealed credential required')
            rows.append({**row, 'valueClass': 'sealed', 'valueSHA256': c.sha(value.encode())})
        db.rollback()
    c.credentials(rows, sealed=True)
    return rows

def cipher_stat():
    """No read/open of key content. Stat the original native-created physical identity."""
    path = ROOT / 'data/orchestra/credential.key'
    need(path.resolve(strict=True) == path, 'physical native cipher required')
    info = path.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
         and stat.S_IMODE(info.st_mode) == 0o600 and 0 < info.st_size <= 4096, 'native cipher metadata differs')
    return {'bytes': info.st_size, 'inode': info.st_ino, 'device': info.st_dev, 'mode': 0o600,
            'mtimeNS': info.st_mtime_ns, 'ctimeNS': info.st_ctime_ns}

def process_readback(context, binary):
    q = context['q']; host = context['restorationProof']['executionHost']
    need((ROOT / 'runtime-ready').is_file(), 'native serve not ready')
    pid = int(q.regular(ROOT / 'orchestra.pid', limit=100)[0]); os.kill(pid, 0)
    proc = Path('/proc') / str(pid)
    need(os.readlink(proc / 'cwd') == str(RUNTIME), 'serve working directory differs')
    start = (proc / 'stat').read_text().rsplit(')', 1)[1].split()[19]
    allowed = {'HOME', 'PATH', 'XDG_DATA_HOME', 'XDG_CONFIG_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME',
               'ORCHESTRA_DB', 'ORCHESTRA_INHERIT_CREDENTIALS', 'ORCHESTRA_CONFIG_DIR', 'ORCHESTRA_CREDENTIAL_KEY_FILE',
               'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT', 'DBUS_SESSION_BUS_ADDRESS'}
    selected = {}
    for item in (proc / 'environ').read_bytes().split(b'\0'):
        key, sep, value = item.partition(b'=')
        if sep and key.decode(errors='replace') in allowed:
            selected[key.decode()] = value.decode()
    expected = {'XDG_DATA_HOME': str(ROOT / 'data'), 'XDG_CONFIG_HOME': str(ROOT / 'config'),
                'XDG_STATE_HOME': str(ROOT / 'state'), 'XDG_CACHE_HOME': str(ROOT / 'cache'),
                'ORCHESTRA_DB': str(DB), 'ORCHESTRA_INHERIT_CREDENTIALS': '0',
                'ORCHESTRA_CONFIG_DIR': str(ROOT / 'config/orchestra'),
                'ORCHESTRA_CREDENTIAL_KEY_FILE': str(ROOT / 'data/orchestra/credential.key'),
                'GITHUB_RUN_ID': str(host['runID']), 'GITHUB_RUN_ATTEMPT': str(host['attempt'])}
    need(all(selected.get(key) == value for key, value in expected.items())
         and not selected.get('DBUS_SESSION_BUS_ADDRESS'), 'serve environment differs')
    args = [item.decode() for item in (proc / 'cmdline').read_bytes().split(b'\0') if item]
    need(args[-6:] == ['apps/cli/src/index.ts', 'serve', '--hostname', '127.0.0.1', '--port', '1456'],
         'serve command differs')
    executable = Path(os.readlink(proc / 'exe'))
    need(str(executable) == binary['path']
         and context['cold'].hash_file(executable, 512 * 1024 * 1024) == binary,
         'actual serve binary differs')
    need(start == (proc / 'stat').read_text().rsplit(')', 1)[1].split()[19], 'serve PID identity changed')
    return {'pid': pid, 'startTimeTicks': int(start), 'executableSHA256': binary['sha256'],
            'commandSHA256': c.sha(c.canonical(args)), 'selectedEnvironmentSHA256': c.sha(c.canonical(selected)),
            'cwdMatches': True, 'sameDatabaseAndCipherPaths': True}

def capture_current(bundle, restoration_proof, context):
    """No provider call, key-content read, whole-database equality, or native service construction."""
    value = c.validate_bundle(bundle, restoration_proof, source_manifest_sha=context['sourceManifestSHA256'],
                              qualifier=context['qualifier'])
    need(context['restorationProof'] == restoration_proof, 'current restoration proof differs')
    installed_identity(context)
    q = context['q']
    for name, filename in (('gate', 'cold-bootstrap-complete-r15.json'),
                           ('receipt', 'cold-rehydration-readback-r15.json'),
                           ('inspection', 'cold-inspection-readback-r15.json')):
        need(q.regular(OUT / filename, True, 8 * 1024 * 1024)[0] == c.unpack(bundle[name]),
             'actual exclusive COLD evidence differs')
    before = credential_rows(); binary = runtime_readback(context)
    public, configuration_sha = hosted(context)
    process = process_readback(context, binary)
    current = {'schema': 'sol-native-credential-current-r15', 'executionHost': value['executionHost'],
               'transportPins': value['transportPins'], 'gateSHA256': value['gateSHA256'],
               'receiptSHA256': value['receiptSHA256'], 'inspectionSHA256': value['inspectionSHA256'],
               'credentials': before, 'runtime': {'commit': c.RUNTIME, 'tree': c.RUNTIME_TREE,
                                                  'sourceProofSHA256': c.PINS['source-proof-v9.json']},
               'process': process, 'cipherFile': cipher_stat(), 'custody': custody(context),
               'nativeBinary': binary, 'baselineArtifact': baseline(context), 'hostedReview': public,
               'configurationSHA256': configuration_sha, 'credentialKeyContentsRead': False,
               'providerProbePerformed': False, 'nativeInputSubmitted': False, 'sessionServiceConstructed': False}
    need(before == credential_rows(), 'credential rows changed during current readback')
    need(process == process_readback(context, binary), 'serve process changed during current readback')
    current['observedAtEpoch'] = time.time()
    return current

def verify_gate(context):
    q = context['q']; context['cold'].process_absent()
    raws = [q.regular(OUT / name, True, 8 * 1024 * 1024)[0] for name in
            ('cold-inspection-readback-r15.json', 'cold-rehydration-readback-r15.json',
             'cold-bootstrap-complete-r15.json')]
    proof = c.validate_receipts(*raws, context['inventoryRaw'], context['files'], context['restorationProof'],
                                context['sourceManifestSHA256'])
    current, _, _ = cold_preflight(context)
    need(c.stable(current) == c.stable(proof['bootstrapBoundary']), 'completed bootstrap boundary changed')
    need(proof['candidateExpiresAtEpoch'] - time.time() >= c.MIN_VALIDITY,
         'credential validity insufficient before serve')
    return {'schema': 'sol-native-credential-gate-verification-r15', 'executionHost': proof['executionHost'],
            'gateSHA256': proof['gateSHA256'], 'receiptSHA256': proof['receiptSHA256'],
            'serverProcessAbsent': True, 'fullBootstrapBoundaryUnchanged': True,
            'nativeInputSubmitted': False, 'sessionServiceConstructed': False, 'observedAt': utc()}
