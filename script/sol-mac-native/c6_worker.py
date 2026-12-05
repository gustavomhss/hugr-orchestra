"""Hosted Linux C6 worker; private projection arrives only as age ciphertext."""
import argparse
import base64
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

MAX_RAW = 8 * 1024 * 1024
MAX_CIPHER = 8 * 1024 * 1024
CASE_HEAD = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_TREE = 'e31ac27d009ee9112a62ebce499f7f0b12225614'
SESSION = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
REPOSITORY = 'gustavomhss/hugr-orchestra'
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')


def need(ok, message):
    if not ok:
        raise ValueError('Mac C6 worker: ' + message)


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def actual_runner():
    need(sys.platform.startswith('linux') and os.environ.get('GITHUB_ACTIONS') == 'true'
         and os.environ.get('RUNNER_OS') == 'Linux' and os.environ.get('GITHUB_REPOSITORY') == REPOSITORY,
         'actual Linux Actions job required')
    for name in ('GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT'):
        need(re.fullmatch('[1-9][0-9]*', os.environ.get(name, '')) is not None, 'actual job identity required')
    need(os.environ.get('GITHUB_REPOSITORY_ID') == '1405035578', 'actual public repository ID differs')


def keygen(output, nonce):
    actual_runner()
    need(re.fullmatch('[a-f0-9]{32}', nonce) is not None, 'exact nonce required')
    output = Path(output)
    need(output.is_absolute() and not output.exists(), 'fresh private key path required')
    process = subprocess.run(['age-keygen', '-o', str(output)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    os.chmod(output, 0o600)
    recipient = subprocess.run(['age-keygen', '-y', str(output)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True).stdout.decode().strip()
    need(re.fullmatch('age1[0-9a-z]{58}', recipient) is not None, 'actual age recipient required')
    return {'schema': 'sol-mac-c6-recipient-r15-v1', 'nonce': nonce, 'recipient': recipient,
            'repositoryID': 1405035578, 'runID': os.environ['GITHUB_RUN_ID'], 'attempt': os.environ['GITHUB_RUN_ATTEMPT']}


def fetch(nonce, timeout):
    token = os.environ.get('GH_TOKEN')
    need(token and '\n' not in token and re.fullmatch('[a-f0-9]{32}', nonce), 'read-only CI transport required')
    ref = 'mac-c6-' + nonce[:12]
    url = ('https://api.github.com/repos/' + REPOSITORY + '/contents/projection.age?ref=' + urllib.parse.quote(ref))
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        request = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token,
            'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'})
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                raw = response.read(MAX_CIPHER * 2 + 1)
        except urllib.error.HTTPError as error:
            if error.code == 404:
                time.sleep(5)
                continue
            raise
        need(len(raw) <= MAX_CIPHER * 2, 'ciphertext response too large')
        item = json.loads(raw)
        need(item.get('type') == 'file' and item.get('path') == 'projection.age'
             and item.get('encoding') == 'base64' and type(item.get('size')) is int
             and 0 < item['size'] <= MAX_CIPHER, 'exact ciphertext object required')
        cipher = base64.b64decode(item['content'].replace('\n', ''), validate=True)
        need(len(cipher) == item['size'], 'ciphertext size differs')
        return cipher, ref
    raise ValueError('Mac C6 worker: ciphertext did not arrive; reconcile without redispatch')


def projection(cipher, key_path, request_id):
    need(re.fullmatch('[a-f0-9]{64}', request_id) is not None, 'exact request digest required')
    process = subprocess.run(['age', '--decrypt', '-i', str(key_path)], input=cipher,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=60)
    need(len(process.stdout) <= MAX_CIPHER, 'compressed projection too large')
    with gzip.GzipFile(fileobj=io.BytesIO(process.stdout)) as stream:
        raw = stream.read(MAX_RAW + 1)
    need(len(raw) <= MAX_RAW, 'projection too large')
    return validate_projection(json.loads(raw), request_id)


def validate_projection(value, request_id):
    required = {'schema', 'requestID', 'executionHost', 'planID', 'contextID', 'sessionID', 'comparisonSessionID',
                'currentCatalogCallID', 'afterSeq', 'nativeSchema', 'nativeRows', 'authoringSchema', 'authoringRows',
                'sourceReceipt', 'caseManifest', 'publication', 'ownerAgeRecipient'}
    need(type(value) is dict and set(value) == required and value['schema'] == 'sol-mac-c6-projection-r15-v1',
         'exact projection schema required')
    need(isinstance(value.get('ownerAgeRecipient'), str)
         and re.fullmatch('age1[0-9a-z]{58}', value['ownerAgeRecipient']), 'owner transport recipient required')
    need(value['requestID'] == request_id == sha(canonical({key: item for key, item in value.items() if key != 'requestID'})),
         'projection digest differs')
    need(value['sessionID'] == SESSION and value['comparisonSessionID'] != SESSION
         and type(value['afterSeq']) is int and value['afterSeq'] > 0, 'actual session and catalog window required')
    host = value['executionHost']
    need(type(host) is dict and host.get('kind') == 'mac-local'
         and isinstance(host.get('caseWorktree'), str) and host['caseWorktree'].startswith('/Users/'), 'actual Mac host required')
    host_id = host.get('hostID')
    need(host_id == sha(canonical({key: item for key, item in host.items() if key != 'hostID'})), 'Mac host identity differs')
    receipt = value['sourceReceipt']
    need(type(receipt) is dict and receipt.get('executionHost') == host
         and receipt.get('readOnly') is True and receipt.get('nativeEventsCreated') is False
         and receipt.get('planID') == value['planID'] and receipt.get('contextID') == value['contextID'],
         'actual Mac read-only source receipt required')
    names = ('nativeSchema', 'nativeRows', 'authoringSchema', 'authoringRows')
    need(receipt.get('projectionHashes') == {name: sha(canonical(value[name])) for name in names},
         'actual native projection hashes differ')
    return value


def materialize(path, schemas, rows, tables):
    need(type(schemas) is dict and set(schemas) == set(tables) and type(rows) is dict and set(rows) == set(tables),
         'exact projection table roster required')
    db = sqlite3.connect(path)
    try:
        for table in tables:
            sql = schemas[table]
            need(type(sql) is str and re.match(r'^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["`\[]?' + table + r'\b', sql, re.I)
                 and ';' not in sql and not re.search(r'\b(ATTACH|PRAGMA|TRIGGER|VIRTUAL|SELECT)\b', sql, re.I),
                 'invalid native table definition')
            db.execute(sql)
            entry = rows[table]
            need(type(entry) is dict and set(entry) == {'columns', 'rows'} and type(entry['columns']) is list
                 and type(entry['rows']) is list and len(entry['rows']) <= 10000, 'bounded raw rows required')
            columns = [row[1] for row in db.execute('PRAGMA table_info("' + table + '")')]
            need(entry['columns'] == columns and all(type(row) is list and len(row) == len(columns) for row in entry['rows']),
                 'native column order differs')
            db.executemany('INSERT INTO "' + table + '" VALUES (' + ','.join('?' for _ in columns) + ')', entry['rows'])
        db.commit()
        need(db.execute('PRAGMA quick_check').fetchone() == ('ok',), 'private projection integrity failed')
    finally:
        db.close()


def verify_rows(path, expected, tables):
    db = sqlite3.connect(Path(path).as_uri() + '?mode=ro', uri=True)
    try:
        for table in tables:
            actual = [list(row) for row in db.execute('SELECT * FROM "' + table + '" ORDER BY rowid')]
            need(actual == expected[table]['rows'], 'projected rows changed: ' + table)
    finally:
        db.close()


def _job_id():
    token = os.environ['GH_TOKEN']
    url = ('https://api.github.com/repos/' + REPOSITORY + '/actions/runs/' + os.environ['GITHUB_RUN_ID'] +
           '/attempts/' + os.environ['GITHUB_RUN_ATTEMPT'] + '/jobs?per_page=100')
    request = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'})
    with urllib.request.urlopen(request, timeout=20) as response:
        data = json.load(response)
    jobs = [job for job in data['jobs'] if job.get('name') == 'Mac C6' and job.get('runner_name') == os.environ.get('RUNNER_NAME')]
    need(len(jobs) == 1 and type(jobs[0].get('id')) is int and jobs[0]['id'] > 0
         and jobs[0].get('run_id') == int(os.environ['GITHUB_RUN_ID']), 'actual hosted job identity differs')
    return str(jobs[0]['id'])


def execute(value, ref, cipher_sha):
    actual_runner()
    runtime = Path(os.environ['MAC_C6_RUNTIME']).resolve(strict=True)
    need(runtime.is_absolute() and CASE.resolve(strict=True) == CASE, 'physical qualified runtime and canonical Case required')
    def git(directory, *args):
        return subprocess.run(['git', '-C', str(directory), *args], stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, check=True, timeout=60).stdout.decode().strip()
    runtime_head = git(runtime, 'rev-parse', 'HEAD')
    need(runtime_head == os.environ.get('GITHUB_SHA') == value['executionHost'].get('runtimeCommit')
         and git(runtime, 'rev-parse', 'HEAD^{tree}') == value['executionHost'].get('runtimeTree')
         and git(CASE, 'rev-parse', 'HEAD') == CASE_HEAD
         and git(CASE, 'rev-parse', 'HEAD^{tree}') == CASE_TREE, 'qualified source, Mac lineage or immutable Case differs')
    manifest = value['caseManifest']
    need(type(manifest) is dict and manifest == {'head': CASE_HEAD, 'tree': CASE_TREE,
         'originalSource': 'e1efeec56ffc06ecfadfd902911f1a42d6de13fd',
         'originalTest': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
         'guardBase': 'd9785b747627c52e97b7647e94872973fb840c80',
         'worktree': value['executionHost']['caseWorktree']}, 'actual Mac case manifest differs')
    temporary = Path(os.environ['RUNNER_TEMP']) / ('mac-c6-' + value['requestID'])
    temporary.mkdir(mode=0o700)
    native = temporary / 'native.sqlite'
    authoring = temporary / 'authoring'
    authoring.mkdir(mode=0o700)
    materialize(native, value['nativeSchema'], value['nativeRows'], ('event', 'event_sequence', 'session'))
    materialize(authoring / 'authoring.sqlite3', value['authoringSchema'], value['authoringRows'], ('documents', 'versions', 'scopes'))
    verify_rows(native, value['nativeRows'], ('event', 'event_sequence', 'session'))
    verify_rows(authoring / 'authoring.sqlite3', value['authoringRows'], ('documents', 'versions', 'scopes'))
    with sqlite3.connect(native.as_uri() + '?mode=ro', uri=True) as db:
        plan = db.execute('SELECT type,data FROM event WHERE aggregate_id=? AND id=?', (SESSION, value['planID'])).fetchone()
        context = db.execute('SELECT type,data FROM event WHERE aggregate_id=? AND id=?', (SESSION, value['contextID'])).fetchone()
        current = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?', (SESSION, value['currentCatalogCallID'])).fetchone()
        other = db.execute('SELECT project_id FROM session WHERE id=?', (value['comparisonSessionID'],)).fetchone()
        need(plan is not None and plan[0] == 'maestro.plan_revision.recorded.3' and context is not None
             and context[0].startswith('maestro.context.recorded.') and current is not None
             and current[1].startswith('session.next.tool.called.') and current[0] > value['afterSeq']
             and other == (PROJECT,), 'actual projected plan, context, catalog or comparison session differs')
        plan_body = json.loads(plan[1])
        context_body = json.loads(context[1])
        need(context_body.get('id') == value['contextID'] and context_body.get('sessionID') == SESSION
             and context_body.get('projectID') == PROJECT and context_body.get('planRevisionID') == value['planID']
             and context_body.get('status') == 'CURRENT' and context_body.get('directory') == manifest['worktree']
             and context_body.get('contextHash') == value['publication'].get('contextHash')
             and plan_body.get('revisionHash') == value['publication'].get('revisionHash')
             and value['publication'].get('planRevisionID') == value['planID']
             and value['publication'].get('contextRecordID') == value['contextID'],
             'actual native plan and CURRENT differ')
        need(plan_body.get('id') == value['planID'] and plan_body.get('sessionID') == SESSION
             and plan_body['workflowBinding']['parameters']['SOL_WORKTREE'] == manifest['worktree'],
             'actual native plan binding differs')
    sys.path.insert(0, str(runtime / 'script/sol-native-recovery-r15/native-bridge'))
    import mac_c6_r15
    import mac_host_r15
    mac_host_r15.validate_host(value['executionHost'])
    fixture_source = runtime / 'modules/maestro/coordination/test/fixture'
    originals = {name: (fixture_source / name).read_bytes() for name in mac_c6_r15.legacy.SOURCE_PINS}
    adapter = mac_c6_r15.derive(originals, value['publication'], manifest['worktree'], runtime_head)
    need(mac_c6_r15.reverse(adapter) == originals, 'qualified source reversal differs')
    adapter_root = temporary / 'adapter'
    fixture = adapter_root / 'modules/maestro/coordination/test/fixture'
    fixture.mkdir(parents=True, mode=0o700)
    for name, raw in adapter['files'].items():
        (fixture / name).write_bytes(raw)
    (fixture.parent.parent / 'src').symlink_to(runtime / 'modules/maestro/coordination/src', target_is_directory=True)
    (adapter_root / 'node_modules').symlink_to(runtime / 'node_modules', target_is_directory=True)
    manifest_path = temporary / 'case-manifest.json'
    manifest_path.write_bytes(canonical(dict(manifest, worktree=str(CASE))))
    job = _job_id()
    environment = dict(os.environ, ORCHESTRA_SOL_C6_RUNTIME=str(runtime), ORCHESTRA_REVIEW_CI_JOB_ID=job,
        ORCHESTRA_SOL_CATALOG_AFTER_SEQ=str(value['afterSeq']), ORCHESTRA_SOL_CATALOG_CALL_EVENT=value['currentCatalogCallID'],
        GIT_OPTIONAL_LOCKS='0', ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER='strict')
    for key in ('GH_TOKEN', 'GITHUB_TOKEN'):
        environment.pop(key, None)
    run = subprocess.run(['bash', str(fixture / 'verify-sol-materialization-case.sh'), str(manifest_path),
        '6a7e94fe555c6a52f88a949d7572ab6b3d5ca34f', str(authoring), str(native), value['planID'], SESSION],
        env=environment, cwd=runtime, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=900)
    need(run.returncode == 0 and len(run.stdout) <= MAX_RAW, 'qualified Linux C6 fixture failed')
    verify_rows(native, value['nativeRows'], ('event', 'event_sequence', 'session'))
    verify_rows(authoring / 'authoring.sqlite3', value['authoringRows'], ('documents', 'versions', 'scopes'))
    result = json.loads(run.stdout)
    need(result.get('result') == 'PASS' and result.get('nativePlanCompared') == value['planID']
         and result.get('nativeSessionCompared') == SESSION
         and result.get('negativeControls') == ['judge-lost-blocking', 'judge-lost-diff', 'judge-context-changed', 'terminal-command-swapped'],
         'qualified C6 positive or negative results differ')
    control = result['manifestControl']
    need(control['runtimeHead'] == runtime_head and control['current'] == {'head': CASE_HEAD, 'tree': CASE_TREE}
         and tuple(str(control['actions'][key]) for key in ('run', 'job', 'attempt')) ==
         (os.environ['GITHUB_RUN_ID'], job, os.environ['GITHUB_RUN_ATTEMPT']), 'actual Linux result identity differs')
    need(result['nativeCatalogDiscovery']['callEventID'] == value['currentCatalogCallID']
         and result['nativeCatalogDiscovery']['afterSeq'] == value['afterSeq'], 'actual catalog pin differs')
    private_raw = canonical({'schema': 'sol-mac-c6-private-r15-v1', 'requestID': value['requestID'],
                             'readbackB64': base64.b64encode(run.stdout).decode()})
    encrypted = subprocess.run(['age', '--encrypt', '--recipient', value['ownerAgeRecipient']],
        input=private_raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=60).stdout
    need(encrypted and len(encrypted) <= MAX_RAW * 2, 'bounded encrypted result required')
    private_path = Path(os.environ['RUNNER_TEMP']) / 'mac-c6-transfer/result.age'
    fd = os.open(private_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(encrypted); stream.flush(); os.fsync(stream.fileno())
    return {'schema': 'sol-mac-c6-linux-result-r15-v1', 'requestID': value['requestID'],
            'projectionCipherSHA256': cipher_sha, 'transportRef': ref, 'projectionSHA256': sha(canonical(value)),
            'privateCipherSHA256': sha(encrypted), 'privatePlainSHA256': sha(private_raw),
            'sourceReceiptSHA256': sha(canonical(value['sourceReceipt'])), 'macHostID': value['executionHost']['hostID'],
            'planID': value['planID'], 'contextID': value['contextID'], 'executionPlatform': 'linux',
            'runID': os.environ['GITHUB_RUN_ID'], 'jobID': job, 'attempt': os.environ['GITHUB_RUN_ATTEMPT'],
            'runtimeCommit': runtime_head, 'adapterSHA256': adapter['adapterSHA256'],
            'readbackSHA256': sha(run.stdout), 'fixtureStatus': 'PASS',
            'negativeControls': result['negativeControls'],
            'sessionControl': result['nativeSessionLookupControl']['result'],
            'bindingControl': result['syntheticNativeBindingControl']['result'],
            'catalogCallControl': result['nativeCatalogPinControls']['changedCallEvent']['result'],
            'catalogSequenceControl': result['nativeCatalogPinControls']['changedAfterSeq']['result'],
            'nativeEventsCreated': False}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=('keygen', 'run'))
    parser.add_argument('--nonce', required=True)
    parser.add_argument('--key', required=True, type=Path)
    parser.add_argument('--request-id')
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    actual_runner()
    if args.command == 'keygen':
        result = keygen(args.key, args.nonce)
    else:
        cipher, ref = fetch(args.nonce, 900)
        value = projection(cipher, args.key, args.request_id)
        result = execute(value, ref, sha(cipher))
    args.out.write_bytes(canonical(result) + b'\n')


if __name__ == '__main__':
    main()
