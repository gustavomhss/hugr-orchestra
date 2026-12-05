"""Reversible Mac parameter transport for the source-qualified Linux C6 fixtures.

This module composes source only. It does not produce native observations or
claim that a fixture, hosted job, plan, or publication passed.
"""
import hashlib
import json
import re
import sqlite3
import time
from pathlib import PurePosixPath

import c6_control_addendum_r15 as legacy

SCHEMA = 'sol-mac-c6-source-adapter-r15-v1'
WORKTREE_ANCHOR = b'  SOL_WORKTREE: worktree,\n'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def need(value, reason):
    if not value:
        raise ValueError('Mac C6: ' + reason)


def derive(originals, proof, mac_worktree, runtime_commit):
    """Bind the actual Mac workflow parameter while retaining Linux Git checks.

    The runtime fixture source is still authenticated against all four original
    pins. The original adaptation owns publication values; this adapter changes
    only the acquired SOL_WORKTREE parameter and the runtime source checkout pin.
    """
    need(isinstance(mac_worktree, str) and mac_worktree.startswith('/Users/')
         and str(PurePosixPath(mac_worktree)) == mac_worktree and '\n' not in mac_worktree
         and '..' not in PurePosixPath(mac_worktree).parts
         and '\r' not in mac_worktree and '\x00' not in mac_worktree,
         'actual canonical Mac worktree required')
    need(isinstance(runtime_commit, str) and re.fullmatch('[a-f0-9]{40}', runtime_commit),
         'actual qualified Linux runtime commit required')
    base = legacy.build_c6_adapter(legacy.RUNTIME_HEAD, originals, proof)
    need(legacy.reverse_c6_adapter(base) == originals, 'legacy fixture source reversal differs')
    fixtures = dict(base['files'])
    verifier = fixtures['verify-sol-materialization.ts']
    replacement = ('  SOL_WORKTREE: ' + json.dumps(mac_worktree, ensure_ascii=True) + ',\n').encode()
    need(verifier.count(WORKTREE_ANCHOR) == 1 and replacement not in verifier,
         'unique Mac parameter anchor required')
    fixtures['verify-sol-materialization.ts'] = verifier.replace(WORKTREE_ANCHOR, replacement, 1)
    # The driver guard authenticates the qualified runtime checkout and every fixture.
    # Rebuild that guard with the Mac-parameter fixture hash, then change only its
    # runtime HEAD comparison to the actual qualified Linux checkout commit.
    driver = fixtures['verify-sol-materialization-case.sh']
    old_guard = legacy._case_guard(base['sha256'])
    new_hashes = {name: sha(raw) for name, raw in fixtures.items()}
    new_guard = legacy._case_guard(new_hashes)
    old_head = ('[[ $runtime_head == ' + legacy.RUNTIME_HEAD + ' ]]').encode()
    new_head = ('[[ $runtime_head == ' + runtime_commit + ' ]]').encode()
    need(new_guard.count(old_head) == 1, 'runtime checkout anchor differs')
    new_guard = new_guard.replace(old_head, new_head, 1)
    need(driver.count(old_guard) == 1, 'unique qualified driver guard required')
    fixtures['verify-sol-materialization-case.sh'] = driver.replace(old_guard, new_guard, 1)
    hashes = {name: sha(raw) for name, raw in fixtures.items()}
    metadata = {'schema': SCHEMA, 'macWorktree': mac_worktree, 'runtimeCommit': runtime_commit,
                'originalPins': dict(legacy.SOURCE_PINS), 'baseAdapter': base['metadata'],
                'baseAdapterSHA256': base['adapterSHA256'], 'baseSHA256': base['sha256'],
                'derivedSHA256': hashes, 'oldGuardSHA256': sha(old_guard),
                'newGuardSHA256': sha(new_guard), 'nativeAuthorityCreated': False}
    return {'files': fixtures, 'metadata': metadata, 'sha256': hashes,
            'adapterSHA256': sha(canonical({'metadata': metadata, 'files': hashes}))}


def reverse(adapter):
    need(type(adapter) is dict and set(adapter) == {'files', 'metadata', 'sha256', 'adapterSHA256'}, 'exact adapter required')
    meta = adapter['metadata']
    need(meta.get('schema') == SCHEMA and meta.get('originalPins') == legacy.SOURCE_PINS
         and sha(canonical({'metadata': meta, 'files': adapter['sha256']})) == adapter['adapterSHA256'],
         'adapter metadata changed')
    files = dict(adapter['files'])
    need(set(files) == set(legacy.SOURCE_PINS) and all(sha(raw) == adapter['sha256'][name] == meta['derivedSHA256'][name]
         for name, raw in files.items()), 'derived fixture bytes changed')
    path = meta['macWorktree']
    replacement = ('  SOL_WORKTREE: ' + json.dumps(path, ensure_ascii=True) + ',\n').encode()
    verifier = files['verify-sol-materialization.ts']
    need(verifier.count(replacement) == 1, 'derived Mac parameter changed')
    files['verify-sol-materialization.ts'] = verifier.replace(replacement, WORKTREE_ANCHOR, 1)
    base_hashes = meta['baseSHA256']
    old_guard = legacy._case_guard(base_hashes)
    modified_hashes = dict(base_hashes, **{'verify-sol-materialization.ts': adapter['sha256']['verify-sol-materialization.ts']})
    new_guard = legacy._case_guard(modified_hashes).replace(
        ('[[ $runtime_head == ' + legacy.RUNTIME_HEAD + ' ]]').encode(),
        ('[[ $runtime_head == ' + meta['runtimeCommit'] + ' ]]').encode(), 1)
    driver = files['verify-sol-materialization-case.sh']
    need(sha(old_guard) == meta['oldGuardSHA256'] and sha(new_guard) == meta['newGuardSHA256']
         and driver.count(new_guard) == 1, 'driver guard reversal differs')
    files['verify-sol-materialization-case.sh'] = driver.replace(new_guard, old_guard, 1)
    return legacy.reverse_c6_adapter({'files': files, 'sha256': base_hashes, 'metadata': meta['baseAdapter'],
                                      'adapterSHA256': meta['baseAdapterSHA256']})


def check_original_rows(binding, projection):
    """Re-read each exact projected row against the original Mac stores."""
    for path, schemas, tables, rows in (
        (binding['database'], projection['nativeSchema'], ('event', 'event_sequence', 'session'), projection['nativeRows']),
        (binding['authoringDatabase'], projection['authoringSchema'], ('documents', 'versions', 'scopes'), projection['authoringRows']),
    ):
        need(set(schemas) == set(rows) == set(tables), 'exact native table namespace required')
        from pathlib import Path
        db = sqlite3.connect(Path(path).as_uri() + '?mode=ro', uri=True)
        try:
            db.execute('PRAGMA query_only=ON')
            db.execute('BEGIN')
            for table in tables:
                actual_schema = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone()
                need(actual_schema == (schemas[table],), 'original table schema differs: ' + table)
                columns = db.execute('PRAGMA table_info("' + table + '")').fetchall()
                names = [item[1] for item in columns]
                primary = sorted((item[5], item[1]) for item in columns if item[5])
                part = rows[table]
                need(primary and type(part) is dict and set(part) == {'columns', 'rows'}
                     and part['columns'] == names and type(part['rows']) is list, 'original row columns differ')
                clauses = ' AND '.join('"' + name.replace('"', '""') + '" = ?' for _, name in primary)
                for record in part['rows']:
                    need(type(record) is list and len(record) == len(names), 'original row shape differs')
                    values = [record[names.index(name)] for _, name in primary]
                    observed = db.execute('SELECT * FROM "' + table + '" WHERE ' + clauses, values).fetchone()
                    need(observed is not None and list(observed) == record, 'original native row changed: ' + table)
            if 'event' in tables:
                for kind, identity in (('maestro.plan_revision.recorded.%', projection['planID']),
                                       ('maestro.context.recorded.%', projection['contextID'])):
                    latest = db.execute('SELECT id FROM event WHERE aggregate_id=? AND type LIKE ? ORDER BY seq DESC LIMIT 1',
                                        (projection['sessionID'], kind)).fetchone()
                    need(latest == (identity,), 'native plan or CURRENT superseded')
        finally:
            db.close()


def check_projection(binding, projection, *, expected_sequence):
    """Validate the actual native snapshots at capture, immediately before dispatch."""
    import mac_host_r15
    need(projection.get('schema') == 'sol-mac-c6-projection-r15-v1'
         and projection.get('executionHost') == binding.get('executionHost'), 'Mac projection host differs')
    receipt = projection['sourceReceipt']
    need(receipt.get('executionHost') == binding['executionHost'] and receipt.get('readOnly') is True
         and receipt.get('nativeEventsCreated') is False, 'actual source receipt required')
    need(all(type(snapshot.get('observedAtEpoch')) in (int, float)
             and abs(time.time() - snapshot['observedAtEpoch']) <= 15
             for snapshot in (receipt['before'], receipt['after'])), 'fresh Mac source snapshots required')
    mac_host_r15.check_snapshot(receipt['before'], binding, expected_sequence=expected_sequence, idle=True)
    mac_host_r15.check_snapshot(receipt['after'], binding, expected_sequence=expected_sequence, idle=True)
    check_original_rows(binding, projection)
    mac_host_r15.check_snapshot(receipt['after'], binding, expected_sequence=expected_sequence, idle=True)
    request_id = sha(canonical({key: value for key, value in projection.items() if key != 'requestID'}))
    need(projection.get('requestID') == request_id, 'native projection digest differs')
    return request_id


def check_hosted_job(result, run, job, workflow_source):
    """Check authenticated Actions metadata against the worker receipt."""
    need(type(run) is dict and type(job) is dict and run.get('id') == int(result['runID'])
         and run.get('run_attempt') == int(result['attempt']) and run.get('head_sha') == workflow_source
         and run.get('event') == 'workflow_dispatch' and run.get('head_branch') == 'sol-mac-native'
         and run.get('path', '').split('@', 1)[0] == '.github/workflows/sol-mac-c6.yml'
         and run.get('repository', {}).get('id') == 1405035578
         and run.get('status') == 'completed' and run.get('conclusion') == 'success'
         and job.get('id') == int(result['jobID']) and job.get('run_id') == run['id']
         and job.get('run_attempt') == int(result['attempt']) and job.get('name') == 'Mac C6'
         and isinstance(job.get('runner_name'), str) and bool(job['runner_name'])
         and isinstance(job.get('labels'), list) and any(label.startswith('ubuntu-') for label in job['labels'] if isinstance(label, str))
         and job.get('status') == 'completed' and job.get('conclusion') == 'success',
         'authenticated Actions run or job differs')


def check_result(binding, projection, result, run, job, *, expected_sequence, workflow_source, live_before, live_after):
    """Bind a hosted digest-only result to actual native snapshots and REST records.

    Caller must obtain run/job over authenticated GitHub REST; this pure checker
    cannot establish authenticity of arbitrary caller-provided dictionaries.
    """
    import mac_host_r15
    need(type(projection) is dict and projection.get('schema') == 'sol-mac-c6-projection-r15-v1'
         and projection.get('executionHost') == binding.get('executionHost'), 'Mac projection host differs')
    request_id = sha(canonical({key: value for key, value in projection.items() if key != 'requestID'}))
    need(projection.get('requestID') == request_id and type(result) is dict
         and result.get('schema') == 'sol-mac-c6-linux-result-r15-v1'
         and result.get('requestID') == request_id and result.get('projectionSHA256') == sha(canonical(projection))
         and result.get('macHostID') == binding['executionHost']['hostID']
         and result.get('planID') == projection.get('planID') and result.get('contextID') == projection.get('contextID')
         and result.get('fixtureStatus') == 'PASS'
         and result.get('negativeControls') == ['judge-lost-blocking', 'judge-lost-diff', 'judge-context-changed', 'terminal-command-swapped']
         and result.get('sessionControl') == 'REJECTED_AT_SESSION_SCOPED_LOOKUP'
         and result.get('bindingControl') == 'REJECTED_AT_NATIVE_BINDING_COMPARISON'
         and result.get('catalogCallControl') == result.get('catalogSequenceControl') == 'REJECTED_AT_PINNED_CATALOG_WINDOW'
         and result.get('nativeEventsCreated') is False
         and result.get('executionPlatform') == 'linux' and result.get('runtimeCommit') == workflow_source,
         'actual hosted C6 result differs')
    for name in ('adapterSHA256', 'readbackSHA256', 'projectionCipherSHA256', 'sourceReceiptSHA256'):
        need(isinstance(result.get(name), str) and re.fullmatch('[a-f0-9]{64}', result[name]), 'actual result digest absent')
    receipt = projection['sourceReceipt']
    need(result['sourceReceiptSHA256'] == sha(canonical(receipt)) and receipt.get('executionHost') == binding['executionHost']
         and receipt.get('readOnly') is True and receipt.get('nativeEventsCreated') is False,
         'native source receipt differs')
    need(receipt['before'].get('executionHost') == binding['executionHost']
         and receipt['after'].get('executionHost') == binding['executionHost']
         and receipt['before'].get('parentHead') == expected_sequence == receipt['after'].get('parentHead'),
         'historical projection observation differs')
    need(all(type(snapshot.get('observedAtEpoch')) in (int, float)
             and abs(time.time() - snapshot['observedAtEpoch']) <= 15
             for snapshot in (live_before, live_after)), 'fresh result-bound Mac snapshots required')
    mac_host_r15.check_snapshot(live_before, binding, expected_sequence=expected_sequence, idle=True)
    check_original_rows(binding, projection)
    mac_host_r15.check_snapshot(live_after, binding, expected_sequence=expected_sequence, idle=True)
    check_hosted_job(result, run, job, workflow_source)
    return {'schema': 'sol-mac-c6-validated-r15-v1', 'requestID': request_id,
            'executionHost': binding['executionHost'], 'planID': projection['planID'], 'contextID': projection['contextID'],
            'sourceReceiptSHA256': result['sourceReceiptSHA256'], 'readbackSHA256': result['readbackSHA256'],
            'linuxRunID': result['runID'], 'linuxJobID': result['jobID'], 'linuxRunAttempt': result['attempt'],
            'nativeEventsCreated': False, 'historicalC6Relabeled': False}
