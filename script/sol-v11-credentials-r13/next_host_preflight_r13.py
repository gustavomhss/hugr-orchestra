"""Read-only prestart proof for the first watcher on a distinct actual r13 host."""
import contextlib
import json
import os
import sqlite3

import credential_cold_remote_r13 as cold
import transport_contract_r13 as t

CHECKPOINT_OPERATOR_SHA = '9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986'


def database_readback(path, binding):
    with contextlib.closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON'); version = db.execute('PRAGMA data_version').fetchone()[0]
        db.execute('BEGIN')
        sessions = t.verify_native(db, binding)
        cold.need(db.execute('SELECT count(*) FROM credential').fetchone() == (9,)
                  and db.execute("SELECT count(*) FROM credential WHERE value='{}'").fetchone() == (9,),
                  'nine-cold-placeholders-required')
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        enabled = db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone()[0]
        running = db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()[0]
        db.rollback()
        cold.need(db.execute('PRAGMA data_version').fetchone()[0] == version, 'database-changed-during-preflight')
    return {'sessions': sessions, 'pendingInputs': pending, 'enabledSchedules': enabled, 'runningScheduledTasks': running}


def inspect(mapping, hashes, proof_raw):
    host = mapping['executionHost']; t.validate_host(host); t.validate_source(mapping)
    root = cold.ROOT; transport = cold.TRANSPORT
    cold.need(root.resolve(strict=True) == root, 'physical-host-root-required')
    actual = json.loads(cold.q.regular(transport / 'execution-source.json', limit=16384)[0])
    cold.need(actual == {key: host[key] for key in ('runID', 'attempt', 'workflowSource', 'branch')}
              and cold.q.regular(transport / 'actions-job-id', limit=100)[0].decode().strip() == str(host['jobID']),
              'actual-new-host-mismatch')
    flags = {name: (root / name).is_file() for name in ('restore-verified', 'baseline-accepted.json', 'runtime-ready')}
    result = {'schema': 'sol-custody-baseline-preflight-r13', 'executionHost': host, 'sourceHost': t.SOURCE_HOST,
              'flags': flags, 'nativeInputsCreated': False, 'caseAPICalled': False,
              'runtimeStarted': False, 'nativeTerminalityClaimed': False}
    if not (flags['restore-verified'] and flags['baseline-accepted.json']):
        return result
    cold.process_absent()
    context = cold.read_context(hashes, proof_raw)
    cold.need(context['mapping'] == mapping, 'installed-map-differs')
    binding, helper = context['binding'], context['helper']
    baseline = json.loads(cold.q.regular(root / 'baseline-accepted.json', limit=16384)[0])
    cold.need(set(baseline) == {'artifactID', 'artifactDigest', 'qualificationReceipt'}
              and baseline['qualificationReceipt'] is False, 'actual-new-baseline-required')
    cold.need(cold.sha(cold.q.regular(root / 'operator/sol-native-checkpoint.py', limit=1024 * 1024)[0]) == CHECKPOINT_OPERATOR_SHA
              and cold.q.regular(root / 'operator/checkpoint-operator-revision', limit=100)[0].decode().strip()
              == 'd32765ac6e1884554709de78fe5308ae236ae257', 'qualified-checkpoint-operator-changed')
    original = cold.inventory(binding)
    for filename, field in (('orchestra.sqlite', 'database'), ('authoring.sqlite3', 'authoringDatabase')):
        actual_file = cold.hash_file(root / filename)
        pin = binding['pairedCheckpoint']['pairedFiles'][filename]
        cold.need({key: actual_file[key] for key in ('bytes', 'sha256')} == pin
                  == {key: original[field][key] for key in ('bytes', 'sha256')}, 'restored-source-pair-changed')
    for name in ('operator/orchestra.json', 'config/orchestra/orchestra.json'):
        cold.need(cold.sha(cold.q.regular(root / name, limit=200000)[0]) == binding['configuration']['sha256'],
                  'effective-configuration-changed')
    cold.need(helper.git(root / 'runtime', 'rev-parse', 'HEAD').decode().strip() == t.RUNTIME['commit']
              and helper.git(root / 'runtime', 'rev-parse', 'HEAD^{tree}').decode().strip() == t.RUNTIME['tree'],
              'runtime-revision-changed')
    cold.q.filesystem_readback(helper, binding)
    t.hosted_files(binding)
    binary = cold.hash_file(mapping['nativeBinary']['path'], 512 * 1024 * 1024)
    cold.need(binary == mapping['nativeBinary'] and os.access(binary['path'], os.X_OK), 'native-binary-observation-changed')
    database = database_readback(cold.DB, binding)
    sessions = database['sessions']; pending = database['pendingInputs']
    enabled = database['enabledSchedules']; running = database['runningScheduledTasks']
    cold.need(pending == original['pendingInputs'] and enabled == original['enabledScheduledTasks'] == 0
              and running == original['runningScheduledTasks'] == 0, 'source-scheduling-boundary-changed')
    cold.process_absent()
    result.update(baseline=baseline, sessions=sessions, sourceCheckpoint=binding['pairedCheckpoint'],
                  configurationSHA256=binding['configuration']['sha256'], credentialsRedacted=True,
                  credentialIdentities=9, pendingInputs=pending, enabledSchedules=enabled, runningScheduledTasks=running,
                  sourceDatabaseInventorySHA256=binding['sourceDatabaseInventorySHA256'])
    return result
