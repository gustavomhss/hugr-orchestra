"""Remote read-only preflight; executed only by an explicit later launch call."""
from pathlib import Path
import hashlib
import json
import os
import sqlite3
import stat
import subprocess
import sys


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def regular(path):
    assert path.is_absolute() and path.resolve(strict=True) == path
    info = path.lstat()
    assert stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
    return path


def git(directory, *args):
    value = subprocess.run(['git', '--no-optional-locks', '--no-replace-objects', '-C', str(directory), *args],
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30,
                           env=dict(os.environ, GIT_OPTIONAL_LOCKS='0', GIT_NO_REPLACE_OBJECTS='1'))
    assert value.returncode == 0
    return value.stdout.decode().strip()


def inspect(mapping):
    root = Path(mapping['hostRoot']); host = mapping['executionHost']
    assert root.resolve(strict=True) == root
    assert regular(root / 'operator/actions-job-id').read_text().strip() == str(host['jobID'])
    execution_source = json.loads(regular(root / 'operator/execution-source.json').read_bytes())
    assert execution_source == {key: host[key] for key in ('runID', 'attempt', 'workflowSource', 'branch')}
    flags = {name: (root / name).is_file() for name in ['restore-verified', 'baseline-accepted.json', 'runtime-ready']}
    result = {'schema': 'sol-custody-baseline-preflight-r11', 'executionHost': host,
              'flags': flags, 'nativeInputsCreated': False, 'caseAPICalled': False, 'runtimeStarted': False}
    if not (flags['restore-verified'] and flags['baseline-accepted.json']):
        return result
    assert not flags['runtime-ready'] and not (root / 'orchestra.pid').exists()
    baseline = json.loads(regular(root / 'baseline-accepted.json').read_bytes())
    assert set(baseline) == {'artifactID', 'artifactDigest', 'qualificationReceipt'} and baseline['qualificationReceipt'] is False
    assert sha(regular(root / 'operator/sol-native-checkpoint.py').read_bytes()) == '9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986'
    assert regular(root / 'operator/checkpoint-operator-revision').read_text().strip() == 'd32765ac6e1884554709de78fe5308ae236ae257'
    assert sha(regular(root / 'operator/current-state-restoration-bootstrap-r11.json').read_bytes()) == mapping['bootstrapControllerReadbackSHA256']
    assert sha(regular(root / 'operator/rehost-binding-r11.json').read_bytes()) == mapping['bindingSHA256']
    assert sha(regular(root / 'operator/sol-native-transport-recovery-r11.py').read_bytes()) == mapping['helperSHA256']
    for name in ['operator/orchestra.json', 'config/orchestra/orchestra.json']:
        assert sha(regular(root / name).read_bytes()) == mapping['configuration']['sha256']
    assert git(root / 'runtime', 'rev-parse', 'HEAD') == mapping['runtime']['commit']
    assert git(root / 'runtime', 'rev-parse', 'HEAD^{tree}') == mapping['runtime']['tree']
    db = sqlite3.connect(regular(root / 'orchestra.sqlite').as_uri() + '?mode=ro', uri=True)
    db.execute('PRAGMA query_only=ON'); version = db.execute('PRAGMA data_version').fetchone()[0]; db.execute('BEGIN')
    sessions = []
    try:
        for expected in mapping['boundary']['sessions']:
            rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq', (expected['id'],)).fetchall()
            assert rows
            checksum = hashlib.sha256()
            for row in rows:
                checksum.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
            last = rows[-1]
            observed = {'id': expected['id'], 'head': last[1], 'headEventID': last[0], 'eventCount': len(rows),
                        'rawEventsSHA256': checksum.hexdigest(), 'encoding': 'canonical-json-array-id-seq-type-raw-data-lf',
                        'sealHash': last[4], 'headRawDataSHA256': sha(last[3].encode())}
            assert observed == expected
            assert db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (expected['id'],)).fetchone() == (last[1],)
            sessions.append(observed)
        assert db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,)
        assert db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
        assert db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,)
        assert db.execute('SELECT count(*) FROM credential').fetchone() == (9,)
        assert db.execute("SELECT count(*) FROM credential WHERE value='{}'").fetchone() == (9,)
        db.rollback()
        assert db.execute('PRAGMA data_version').fetchone()[0] == version
    finally:
        db.close()
    result.update(baseline=baseline, sessions=sessions, sourceCheckpoint=mapping['pairedCheckpoint'],
                  configurationSHA256=mapping['configuration']['sha256'], credentialsRedacted=True,
                  credentialIdentities=9, pendingInputs=0, enabledSchedules=0, runningScheduledTasks=0)
    return result


if __name__ == '__main__':
    try:
        print(json.dumps(inspect(json.load(sys.stdin))), flush=True)
    except Exception:
        print('Next-host read-only baseline preflight refused; no launch or automatic retry.', file=sys.stderr)
        raise SystemExit(2)