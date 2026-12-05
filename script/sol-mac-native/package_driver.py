#!/usr/bin/env python3
"""Owner-side one-shot dispatcher and verifier for the Linux SOL package worker."""
import base64
import hashlib
import io
import json
import os
import posixpath
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
import time
import zipfile

SCHEMA = 'sol-native-package-request-v1'
RESULT = 'sol-native-package-result-v1'
REPOSITORY = 'gustavomhss/hugr-orchestra'
REPOSITORY_ID = 1405035578
WORKFLOW = '.github/workflows/sol-native-package-mac.yml'
REF = 'sol-mac-native'
CASE_HEAD = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_TREE = 'e31ac27d009ee9112a62ebce499f7f0b12225614'
SESSION = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
WRITE_PATHS = ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']
TEST_PATHS = set(WRITE_PATHS[1:])
LIMIT_REQUEST = 60000
LIMIT_REPORT = 512 * 1024
LIMIT_ARCHIVE = 2 * 1024 * 1024
HOLD_SECONDS = 1200


def need(value, message):
    if not value:
        raise ValueError('SOL package driver: ' + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()


def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()


def valid_oid(value):
    return isinstance(value, str) and re.fullmatch(r'[a-f0-9]{40}', value) is not None


def validate_request(value):
    keys = {'schema', 'requestID', 'repository', 'repositoryID', 'workflowSource', 'workflowRef', 'workflowPath',
            'snapshotCommit', 'candidateTree', 'baseHead', 'sourceBlobs', 'writePaths', 'expectedCases', 'identity'}
    need(type(value) is dict and set(value) == keys and value.get('schema') == SCHEMA, 'exact request schema required')
    request_id = value['requestID']
    unsigned = dict(value); unsigned.pop('requestID')
    need(isinstance(request_id, str) and sha(canonical(unsigned)) == request_id, 'request digest differs')
    need(value['repository'] == REPOSITORY and value['repositoryID'] == REPOSITORY_ID,
         'repository identity required')
    need(valid_oid(value['workflowSource']) and value['workflowRef'] == REF and value['workflowPath'] == WORKFLOW,
         'qualified workflow source and ref required')
    need(valid_oid(value['snapshotCommit']) and valid_oid(value['candidateTree'])
         and value['baseHead'] == CASE_HEAD, 'official snapshot identity and held base required')
    need(value['writePaths'] == WRITE_PATHS, 'ordered two-path scope differs')
    blobs = value['sourceBlobs']
    need(type(blobs) is dict and set(blobs) == set(WRITE_PATHS)
         and all(valid_oid(blob) for blob in blobs.values()), 'exact candidate blob map required')
    cases = value['expectedCases']
    need(type(cases) is list and cases and len(cases) <= 4096
         and all(type(row) is dict and set(row) == {'file', 'name'} and row['file'] in TEST_PATHS
                 and isinstance(row['name'], str) and row['name'] for row in cases), 'exact accepted test cases required')
    case_pairs = [(row['file'], row['name']) for row in cases]
    need(len(case_pairs) == len(set(case_pairs)) and {row['file'] for row in cases} == TEST_PATHS,
         'one or more exact cases for the sole scoped test file required')
    identity = value['identity']
    need(type(identity) is dict and set(identity) == {'executionSessionID', 'assistantMessageID', 'tokenSHA256',
        'expected', 'reviewID', 'hostedChecksDigest', 'holdChallenge'}, 'exact native settlement identity required')
    need(isinstance(identity['executionSessionID'], str)
         and re.fullmatch(r'ses_[A-Za-z0-9]{20,40}', identity['executionSessionID'])
         and isinstance(identity['assistantMessageID'], str)
         and identity['assistantMessageID'] and re.fullmatch(r'[a-f0-9]{64}', identity['tokenSHA256'] or '')
         and isinstance(identity['reviewID'], str) and identity['reviewID']
         and re.fullmatch(r'[a-f0-9]{64}', identity['hostedChecksDigest'] or '')
         and re.fullmatch(r'[a-f0-9]{32}', identity['holdChallenge'] or ''), 'native identity digest or position differs')
    expected = identity['expected']
    need(type(expected) is dict and set(expected) == {'position', 'attempt', 'ledgerSeq'}
         and isinstance(expected['position'], str) and expected['position']
         and type(expected['attempt']) is int and expected['attempt'] >= 0
         and type(expected['ledgerSeq']) is int and expected['ledgerSeq'] >= -1,
         'native expected position differs')
    return value


def parse_report(raw, expected_cases, *, runner_cwd, runner_worktree):
    import xml.etree.ElementTree as ET
    need(type(raw) is bytes and 0 < len(raw) <= LIMIT_REPORT, 'bounded raw JUnit report required')
    root = ET.fromstring(raw)
    suites = [root] if root.tag == 'testsuite' else list(root.findall('testsuite'))
    need(root.tag in ('testsuite', 'testsuites') and suites, 'JUnit suite root required')
    cases = []
    for suite in suites:
        for case in suite.iter('testcase'):
            need(case.get('file') and case.get('name'), 'JUnit cases require file and name')
            reported_path = case.get('file')
            need(isinstance(reported_path, str) and '\x00' not in reported_path,
                 'JUnit testcase path must be a Linux path string')
            worktree_root = posixpath.normpath(runner_worktree)
            working_directory = posixpath.normpath(runner_cwd)
            need(worktree_root.startswith('/') and worktree_root == runner_worktree
                 and working_directory.startswith('/') and working_directory == runner_cwd
                 and posixpath.commonpath((worktree_root, working_directory)) == worktree_root,
                 'worker Linux paths are not canonical or contained')
            resolved = posixpath.normpath(reported_path if reported_path.startswith('/')
                                          else posixpath.join(working_directory, reported_path))
            need(posixpath.commonpath((worktree_root, resolved)) == worktree_root and resolved != worktree_root,
                 'JUnit testcase path escaped worker worktree')
            cases.append({'file': posixpath.relpath(resolved, worktree_root), 'name': case.get('name')})
    need(cases and len(cases) == len({(row['file'], row['name']) for row in cases}), 'unique test cases required')
    need(not any(case.find('failure') is not None or case.find('error') is not None or
                 case.find('skipped') is not None for suite in suites for case in suite.iter('testcase')),
         'all package cases must pass without skips')
    actual = sorted(cases, key=lambda row: (row['file'], row['name']))
    expected = sorted(expected_cases, key=lambda row: (row['file'], row['name']))
    need(actual == expected, 'raw JUnit case set differs from request')
    def suite_counts(suite):
        own = list(suite.findall('testcase'))
        nested = list(suite.findall('testsuite'))
        nested_cases = [case for child in nested for case in suite_counts(child)]
        selected = own + nested_cases
        failures = sum(case.find('failure') is not None or case.find('error') is not None for case in selected)
        errors = sum(case.find('error') is not None for case in selected)
        skipped = sum(case.find('skipped') is not None for case in selected)
        assertions = sum(int(case.get('assertions', '0')) for case in selected)
        need(all(key in suite.attrib for key in ('tests', 'assertions', 'failures', 'errors', 'skipped'))
             and int(suite.get('tests', '-1')) == len(selected)
             and int(suite.get('assertions', '0')) == assertions
             and int(suite.get('failures', '0')) == failures
             and int(suite.get('errors', '0')) == errors
             and int(suite.get('skipped', '0')) == skipped, 'JUnit suite counters contradict cases')
        return selected
    for suite in suites: suite_counts(suite)
    if root.tag == 'testsuites':
        flattened = [case for suite in suites for case in suite.iter('testcase')]
        need(all(key in root.attrib for key in ('tests', 'assertions', 'failures', 'errors', 'skipped'))
             and int(root.get('tests', '-1')) == len(flattened)
             and int(root.get('assertions', '0')) == sum(int(case.get('assertions', '0')) for case in flattened)
             and int(root.get('failures', '0')) == sum(case.find('failure') is not None for case in flattened)
             and int(root.get('errors', '0')) == sum(case.find('error') is not None for case in flattened)
             and int(root.get('skipped', '0')) == sum(case.find('skipped') is not None for case in flattened),
             'JUnit root counters contradict suites')
    return actual


def validate_proof(proof, request, *, repository_id, workflow_source, snapshot_tree, run_id, attempt):
    keys = {'schema', 'requestID', 'repository', 'repositoryID', 'workflowSource', 'snapshotCommit',
            'snapshotTree', 'candidateTree', 'baseHead', 'sourceBlobs', 'writePaths', 'runnerWorktree',
            'runnerCwd', 'testFiles', 'platform', 'githubActions', 'ci', 'runnerOS', 'runnerName',
            'runID', 'runAttempt', 'leaseExpiresAt', 'reportSHA256', 'testCases', 'outcome',
            'omniEnabled', 'authorizedCommand'}
    need(type(proof) is dict and set(proof) == keys and proof.get('schema') == 'sol-native-package-worker-v1'
         and proof.get('requestID') == request['requestID']
         and proof.get('workflowSource') == workflow_source
         and proof.get('repository') == request['repository'] and proof.get('repositoryID') == repository_id,
         'worker source or repository proof differs')
    need(proof.get('snapshotCommit') == request['snapshotCommit']
         and proof.get('candidateTree') == request['candidateTree']
         and proof.get('baseHead') == request['baseHead']
         and proof.get('sourceBlobs') == request['sourceBlobs']
         and proof.get('writePaths') == request['writePaths']
         , 'worker target identity differs')
    need(proof.get('snapshotTree') == snapshot_tree
         and isinstance(proof.get('runnerWorktree'), str) and proof['runnerWorktree'].startswith('/')
         and proof['runnerWorktree'] != '/'
         and proof.get('runnerCwd') == posixpath.join(proof.get('runnerWorktree', ''), 'packages/tui')
         and posixpath.normpath(proof['runnerWorktree']) == proof['runnerWorktree']
         and proof.get('testFiles') == sorted({row['file'] for row in request['expectedCases']})
         and proof.get('runID') == str(run_id) and proof.get('runAttempt') == str(attempt)
         and proof.get('runnerOS') == 'Linux' and proof.get('platform') == 'linux'
         and proof.get('githubActions') is True and proof.get('ci') is True
         and proof.get('omniEnabled') is True and proof.get('authorizedCommand')
         and proof.get('outcome') == {'status': 'pass', 'exitCode': 0}
         and type(proof.get('leaseExpiresAt')) is int and proof['leaseExpiresAt'] >= (time.time() + 90) * 1000,
         'actual Linux worker, Omni, passing report and active lease proof required')
    return proof


def gh(args, *, input_bytes=None, output=None, timeout=30):
    result = subprocess.run(['gh', 'api', *args], input=input_bytes, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, timeout=timeout)
    need(result.returncode == 0 and len(result.stdout) <= 8 * 1024 * 1024, 'authenticated GitHub API operation failed')
    if output is not None:
        Path(output).write_bytes(result.stdout)
        return result.stdout
    try:
        return json.loads(result.stdout)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return result.stdout


def git(args, *, cwd):
    result = subprocess.run(['git', '-C', str(cwd), *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    need(result.returncode == 0 and len(result.stdout) < 1024 * 1024, 'local held-tree verification failed')
    return result.stdout.decode().strip()


def read_request():
    raw = __import__('sys').stdin.buffer.read(LIMIT_REQUEST + 1)
    need(0 < len(raw) <= LIMIT_REQUEST, 'bounded request on stdin required')
    def pairs(items):
        result = {}
        for key, value in items:
            need(key not in result, 'duplicate request JSON key')
            result[key] = value
        return result
    value = json.loads(raw, object_pairs_hook=pairs)
    need(len(base64.b64encode(raw)) <= LIMIT_REQUEST, 'dispatch request exceeds workflow input bound')
    return validate_request(value), raw


def state_directory(request):
    configured = os.environ.get('ORCHESTRA_SOL_PACKAGE_STATE')
    need(configured and os.path.isabs(configured), 'private outside-Case state path required')
    binding_path = os.environ.get('ORCHESTRA_SOL_MAC_BINDING')
    need(binding_path and os.path.isabs(binding_path), 'actual Mac binding path required')
    binding_raw = Path(binding_path).read_bytes()
    binding_info = Path(binding_path).lstat()
    expected_binding_sha = os.environ.get('ORCHESTRA_SOL_MAC_BINDING_SHA256', '')
    need(Path(binding_path).resolve(strict=True) == Path(binding_path) and stat.S_ISREG(binding_info.st_mode)
         and binding_info.st_nlink == 1 and stat.S_IMODE(binding_info.st_mode) in (0o400, 0o600)
         and sha(binding_raw) == expected_binding_sha and re.fullmatch(r'[a-f0-9]{64}', expected_binding_sha),
         'exact native binding required')
    binding = json.loads(binding_raw)
    need(binding.get('schema') == 'sol-mac-binding-r15-v1'
         and binding.get('executionHost', {}).get('kind') == 'mac-local'
         and binding.get('sessionID') == SESSION, 'actual native Mac binding differs')
    case = Path(binding['executionHost']['caseWorktree']).resolve(strict=True)
    path = Path(configured)
    need(not path.is_relative_to(case) and path.parent.resolve(strict=True) == path.parent,
         'operation state must remain outside the Case')
    if not path.exists():
        path.mkdir(mode=0o700)
    info = path.lstat()
    need(stat.S_ISDIR(info.st_mode) and not path.is_symlink() and info.st_uid == os.getuid()
         and stat.S_IMODE(info.st_mode) == 0o700, 'owner-only physical state directory required')
    return path, binding, case


def archive_payload(raw):
    need(type(raw) is bytes and 0 < len(raw) <= LIMIT_ARCHIVE, 'bounded artifact archive required')
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        infos = archive.infolist()
        expected = {'request.json', 'proof.json', 'package-report.xml'}
        need(len(infos) == 3 and {info.filename for info in infos} == expected
             and all(not info.is_dir() and info.file_size <= LIMIT_REPORT for info in infos),
             'artifact must contain exactly three bounded files')
        contents = {}
        for info in infos:
            mode = info.external_attr >> 16
            mode_type = stat.S_IFMT(mode)
            need(mode_type in (0, stat.S_IFREG) and info.filename in expected,
                 'artifact entry must be a regular file at an exact path')
            contents[info.filename] = archive.read(info)
    return contents


def persist_new(path, raw):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)


def state_result(path, request):
    attempt_path = path / (request['requestID'] + '.attempt.json')
    completed_path = path / (request['requestID'] + '.result.json')
    need(not attempt_path.is_symlink() and not completed_path.is_symlink(), 'state marker symlink forbidden')
    if completed_path.exists():
        raw = completed_path.read_bytes()
        info = completed_path.lstat()
        need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
             and stat.S_IMODE(info.st_mode) == 0o600, 'result marker permissions differ')
        value = json.loads(raw)
        need(type(value) is dict and value.get('schema') == RESULT
             and value.get('requestID') == request['requestID'], 'existing result belongs to another request')
        return value
    return None


def validate_attempt(marker, request_raw, request_id):
    keys = {'schema', 'requestID', 'requestSHA256', 'createdAtEpoch', 'repository', 'workflowSource',
            'workflowRef', 'dispatchMayHaveOccurred', 'actor', 'snapshotTree', 'workflowID'}
    need(type(marker) is dict and set(marker) == keys and marker.get('schema') == 'sol-native-package-attempt-v1'
         and marker.get('requestID') == request_id and marker.get('requestSHA256') == sha(request_raw)
         and marker.get('repository') == REPOSITORY and marker.get('workflowRef') == REF
         and valid_oid(marker.get('workflowSource')) and valid_oid(marker.get('snapshotTree'))
         and isinstance(marker.get('createdAtEpoch'), (int, float)) and marker['createdAtEpoch'] > 0
         and marker.get('dispatchMayHaveOccurred') is True and isinstance(marker.get('actor'), str)
         and marker['actor'] and type(marker.get('workflowID')) is int and marker['workflowID'] > 0,
         'existing operation marker differs; never redispatch')
    return marker


def run_is_pending(status):
    need(status in ('queued', 'requested', 'waiting', 'pending', 'in_progress'),
         'matching workflow run is terminal or has an unknown state')
    return status != 'in_progress'


def require_operation_state(observe_only, marker_exists, cached_result):
    need(not observe_only or marker_exists, 'observe-only requires the original dispatch marker')
    need(not cached_result or marker_exists, 'cached result has no original dispatch marker')


def slot_record(request):
    identity = request['identity']
    stable = {'executionSessionID': identity['executionSessionID'], 'tokenSHA256': identity['tokenSHA256'],
              'expected': identity['expected']}
    slot_id = sha(canonical(stable))
    return {'schema': 'sol-native-package-slot-v1', 'slotID': slot_id, 'requestID': request['requestID']}


def validate_slot(value, request):
    need(type(value) is dict and value == slot_record(request),
         'Task operation slot is already bound to a different immutable request')
    return value


def claim_operation_slot(state, request, *, observe_only):
    expected = slot_record(request)
    slot_path = state / (expected['slotID'] + '.slot.json')
    need(not slot_path.is_symlink(), 'operation slot symlink forbidden')
    if slot_path.exists():
        info = slot_path.lstat()
        need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
             and stat.S_IMODE(info.st_mode) == 0o600, 'operation slot permissions differ')
        return validate_slot(json.loads(slot_path.read_bytes()), request)
    need(not observe_only, 'observe-only operation slot is absent')
    try:
        persist_new(slot_path, encoded(expected))
    except FileExistsError:
        info = slot_path.lstat()
        need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
             and stat.S_IMODE(info.st_mode) == 0o600, 'operation slot permissions differ')
        return validate_slot(json.loads(slot_path.read_bytes()), request)
    return expected


def verify_local_target(request, case):
    need(git(['rev-parse', 'HEAD'], cwd=case) == request['baseHead'], 'held Case HEAD differs')
    need(git(['rev-parse', 'HEAD^{tree}'], cwd=case) == CASE_TREE, 'held Case tree differs')
    candidate_tree = request['candidateTree']
    need(git(['cat-file', '-t', candidate_tree], cwd=case) == 'tree', 'candidate tree object unavailable')
    rows = git(['ls-tree', '-z', candidate_tree, *WRITE_PATHS], cwd=case)
    entries = {}
    for entry in rows.split('\0'):
        if not entry: continue
        meta, name = entry.split('\t', 1)
        mode, kind, blob = meta.split()
        need(kind == 'blob' and mode in ('100644', '100755') and name in WRITE_PATHS, 'candidate source path differs')
        entries[name] = blob
    need(entries == request['sourceBlobs'], 'source blob map differs from held candidate tree')
    return entries


def api_identity(request):
    repo = gh(['repos/' + REPOSITORY])
    need(repo.get('full_name', '').lower() == REPOSITORY and repo.get('id') == request['repositoryID'],
         'authenticated GitHub repository id differs')
    ref = gh(['repos/' + REPOSITORY + '/git/ref/heads/' + REF])
    need(ref.get('object', {}).get('sha') == request['workflowSource'], 'qualified workflow ref moved')
    commit = gh(['repos/' + REPOSITORY + '/commits/' + request['snapshotCommit']])
    need(commit.get('sha') == request['snapshotCommit'], 'official C snapshot commit identity differs')
    snapshot_tree = commit.get('commit', {}).get('tree', {}).get('sha')
    need(valid_oid(snapshot_tree), 'snapshot tree identity missing')
    workflows = gh(['repos/' + REPOSITORY + '/actions/workflows?per_page=100'])
    matched = [item for item in workflows.get('workflows', [])
               if item.get('path') == WORKFLOW and item.get('state') == 'active']
    need(len(matched) == 1 and type(matched[0].get('id')) is int and matched[0]['id'] > 0,
         'one active qualified workflow required')
    user = gh(['user'])
    need(isinstance(user.get('login'), str) and user['login'], 'authenticated dispatch actor required')
    return repo, user['login'], snapshot_tree, matched[0]['id']


def dispatch_or_observe(request, request_raw, state, case, *, observe_only):
    claim_operation_slot(state, request, observe_only=observe_only)
    attempt_path = state / (request['requestID'] + '.attempt.json')
    existing = state_result(state, request)
    require_operation_state(observe_only, attempt_path.exists(), existing is not None)
    marker = {'schema': 'sol-native-package-attempt-v1', 'requestID': request['requestID'],
              'requestSHA256': sha(request_raw), 'createdAtEpoch': time.time(),
              'repository': REPOSITORY, 'workflowSource': request['workflowSource'],
              'workflowRef': request['workflowRef'], 'dispatchMayHaveOccurred': True}
    if not attempt_path.exists():
        _, actor, snapshot_tree, workflow_id = api_identity(request)
        verify_local_target(request, case)
        marker['actor'] = actor
        marker['snapshotTree'] = snapshot_tree
        marker['workflowID'] = workflow_id
        persist_new(attempt_path, encoded(marker))
        request_b64 = base64.b64encode(request_raw).decode()
        need(len(request_b64) <= LIMIT_REQUEST, 'dispatch payload exceeds GitHub input bound')
        payload = {'ref': REF, 'inputs': {'request_id': request['requestID'],
                                          'request_b64': request_b64,
                                          'snapshot_commit': request['snapshotCommit']}}
        subprocess.run(['gh', 'api', '--method', 'POST', 'repos/' + REPOSITORY + '/actions/workflows/' + str(workflow_id) + '/dispatches',
                        '--input', '-'], input=canonical(payload), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       timeout=30, check=True)
    else:
        marker = validate_attempt(json.loads(attempt_path.read_bytes()), request_raw, request['requestID'])
        need(marker.get('repository') == REPOSITORY and marker.get('workflowSource') == request['workflowSource']
             and marker.get('workflowRef') == request['workflowRef'], 'attempt marker source differs')
    result = observe(request, request_raw, state, marker)
    if existing:
        same_prior = existing.get('actionsRunID') == result['actionsRunID']
        same_prior = same_prior and existing.get('actionsJobID') == result['actionsJobID']
        same_prior = same_prior and existing.get('actionsRunAttempt') == result['actionsRunAttempt']
        same_prior = same_prior and existing.get('artifact', {}).get('id') == result['artifact'].get('id')
        same_prior = same_prior and existing.get('artifact', {}).get('digest') == result['artifact'].get('digest')
        same_prior = same_prior and existing.get('artifact', {}).get('archiveSHA256') == result['artifact'].get('archiveSHA256')
        same_prior = same_prior and existing.get('proof') == result['proof']
        same_prior = same_prior and existing.get('reportB64') == result['reportB64']
        need(same_prior, 'fresh readback differs from the immutable prior package receipt')
        return result
    persist_new(state / (request['requestID'] + '.result.json'), encoded(result))
    return result


def observe(request, request_raw, state, marker):
    deadline = time.monotonic() + 600
    run = None
    while time.monotonic() < deadline:
        data = gh(['repos/' + REPOSITORY + '/actions/workflows/' + str(marker['workflowID']) + '/runs?branch=' + REF + '&event=workflow_dispatch&per_page=100'])
        candidates = [item for item in data.get('workflow_runs', [])
            if item.get('head_sha') == request['workflowSource'] and item.get('head_branch') == REF
            and item.get('display_title') == request['requestID']
            and item.get('created_at', '') >= time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(marker['createdAtEpoch'] - 3))]
        need(len(candidates) <= 1, 'ambiguous matching workflow dispatch; do not retry')
        if candidates:
            run = candidates[0]
            break
        time.sleep(5)
    need(run is not None, 'same-request workflow run not observed; dispatch was not repeated')
    matched_run_id = run.get('id')
    need(type(matched_run_id) is int and matched_run_id > 0, 'matching workflow run ID is invalid')
    while run_is_pending(run.get('status')):
        need(time.monotonic() < deadline, 'matching workflow run stayed pending past observation deadline')
        time.sleep(5)
        run = gh(['repos/' + REPOSITORY + '/actions/runs/' + str(matched_run_id)])
        need(run.get('id') == matched_run_id, 'workflow run readback changed identity')
    need(run.get('id') == matched_run_id and run.get('event') == 'workflow_dispatch' and run.get('head_sha') == request['workflowSource']
         and run.get('head_branch') == REF and run.get('display_title') == request['requestID'],
         'workflow run source or request identity differs')
    need(run.get('repository', {}).get('id') == request['repositoryID']
         and run.get('repository', {}).get('full_name', '').lower() == request['repository'].lower()
         and run.get('status') == 'in_progress'
         and run.get('path', '').split('@', 1)[0] == request['workflowPath'],
         'actual workflow run repository, path or status differs')
    attempt_marker = validate_attempt(json.loads((state / (request['requestID'] + '.attempt.json')).read_bytes()),
                                      request_raw, request['requestID'])
    need(run.get('actor', {}).get('login') == attempt_marker.get('actor'), 'dispatch actor differs from authenticated owner')
    repository_id = request['repositoryID']
    job = None
    while time.monotonic() < deadline and job is None:
        jobs = gh(['repos/' + REPOSITORY + '/actions/runs/' + str(run['id']) + '/jobs?per_page=100'])
        job_candidates = [item for item in jobs.get('jobs', []) if item.get('name') == 'verify-package']
        need(len(job_candidates) <= 1, 'duplicate package verification jobs')
        if job_candidates:
            candidate_job = job_candidates[0]
            need(candidate_job.get('status') in ('queued', 'in_progress'), 'package job ended before verification')
            if candidate_job.get('status') == 'in_progress':
                job = candidate_job
        if job is None: time.sleep(5)
    need(job is not None and job.get('run_id') == run['id'] and job.get('run_attempt') == run['run_attempt']
         and job.get('runner_name') and job.get('runner_group_name') == 'GitHub Actions'
         and any(re.fullmatch(r'ubuntu-(?:latest|[0-9]+\.[0-9]+)', label)
                 for label in job.get('labels', []) if isinstance(label, str)), 'actual active Linux job required')
    expected_name = 'native-package-' + request['requestID']
    matches = []
    while time.monotonic() < deadline and not matches:
        artifacts = gh(['repos/' + REPOSITORY + '/actions/runs/' + str(run['id']) + '/artifacts?per_page=100'])
        matches = [item for item in artifacts.get('artifacts', [])
                   if item.get('name') == expected_name and not item.get('expired')]
        if not matches:
            jobs = gh(['repos/' + REPOSITORY + '/actions/runs/' + str(run['id']) + '/jobs?per_page=100'])
            current_job = [item for item in jobs.get('jobs', []) if item.get('id') == job.get('id')]
            need(len(current_job) == 1 and current_job[0].get('status') == 'in_progress',
                 'verification job ended before artifact became available')
            time.sleep(5)
    need(matches, 'worker artifact not published; dispatch will not be repeated')
    need(len(matches) == 1, 'unique worker artifact required')
    artifact = matches[0]
    with tempfile.TemporaryDirectory(prefix='sol-native-package-') as temporary:
        archive = Path(temporary) / 'artifact.zip'
        gh(['repos/' + REPOSITORY + '/actions/artifacts/' + str(artifact['id']) + '/zip'], output=archive)
        archive_raw = archive.read_bytes()
        advertised = artifact.get('digest', '')
        need(advertised == 'sha256:' + sha(archive_raw), 'authenticated artifact digest differs')
        contents = archive_payload(archive_raw)
    need(contents['request.json'] == request_raw, 'worker retained request bytes differ')
    proof = json.loads(contents['proof.json'])
    validate_proof(proof, request, repository_id=repository_id, workflow_source=request['workflowSource'],
                   snapshot_tree=attempt_marker['snapshotTree'], run_id=run['id'], attempt=run['run_attempt'])
    cases = parse_report(contents['package-report.xml'], request['expectedCases'],
                         runner_cwd=proof['runnerCwd'], runner_worktree=proof['runnerWorktree'])
    need(proof.get('testCases') == cases and proof.get('reportSHA256') == sha(contents['package-report.xml']),
         'proof does not bind exact raw JUnit result')
    need(time.time() * 1000 < proof['leaseExpiresAt'] and job.get('status') == 'in_progress',
         'Linux verification job left its active hold window')
    need(proof.get('runnerName') == job.get('runner_name'), 'actual runner identity differs')
    fresh_jobs = gh(['repos/' + REPOSITORY + '/actions/runs/' + str(run['id']) + '/jobs?per_page=100'])
    fresh_job = [item for item in fresh_jobs.get('jobs', []) if item.get('id') == job['id']]
    need(len(fresh_job) == 1 and fresh_job[0].get('status') == 'in_progress'
         and fresh_job[0].get('runner_name') == proof['runnerName']
         and fresh_job[0].get('runner_group_name') == 'GitHub Actions',
         'job ended or runner changed before Mac readback')
    need(artifact.get('workflow_run', {}).get('id') == run['id']
         and artifact.get('workflow_run', {}).get('head_sha') == request['workflowSource'],
         'artifact workflow lineage differs')
    artifact_result = {**artifact, 'archiveSHA256': sha(archive_raw)}
    result = {'schema': RESULT, 'requestID': request['requestID'],
        'actionsRunID': str(run['id']), 'actionsJobID': str(job['id']),
        'actionsRunAttempt': str(run['run_attempt']), 'job': job, 'run': run,
        'artifact': artifact_result,
        'proof': proof, 'reportB64': base64.b64encode(contents['package-report.xml']).decode(),
        'reportSHA256': sha(contents['package-report.xml'])}
    return result


def main():
    request, raw = read_request()
    state, binding, case = state_directory(request)
    need(os.environ.get('ORCHESTRA_SOL_PACKAGE_REPOSITORY') == request['repository']
         and os.environ.get('ORCHESTRA_SOL_PACKAGE_REPOSITORY_ID') == str(request['repositoryID'])
         and os.environ.get('ORCHESTRA_SOL_PACKAGE_REF') == request['workflowRef']
         and os.environ.get('ORCHESTRA_SOL_PACKAGE_SOURCE') == request['workflowSource'],
         'trusted package configuration differs from request')
    source = Path(os.environ['ORCHESTRA_SOL_PACKAGE_DRIVER']).resolve(strict=True)
    need(source == Path(__file__).resolve() and sha(source.read_bytes()) == os.environ['ORCHESTRA_SOL_PACKAGE_DRIVER_SHA256'],
         'qualified owner driver digest differs')
    observe_only = os.environ.get('ORCHESTRA_SOL_PACKAGE_OBSERVE_ONLY') == '1'
    need(os.environ.get('ORCHESTRA_SOL_PACKAGE_OBSERVE_ONLY') in (None, '0', '1'), 'observe-only flag malformed')
    result = dispatch_or_observe(request, raw, state, case, observe_only=observe_only)
    output = encoded(result)
    need(len(output) <= 2 * 1024 * 1024, 'bounded driver result required')
    __import__('sys').stdout.buffer.write(output)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('SOL package operation stopped; inspect the owner-only request state before any retry.') from None
