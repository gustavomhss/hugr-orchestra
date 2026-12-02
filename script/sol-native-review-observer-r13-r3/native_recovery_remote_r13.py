"""Bounded normal prompt recovery; no SQL writes and no review verdict synthesis."""
import base64
import contextlib
import datetime
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import sys
import time
import urllib.request

import native_recovery_contract_r13 as c

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
NATIVE = ROOT / 'operator/native-inputs-v11'
OPERATION = ROOT / 'operator/native-recovery-r13'
FILES = ('preparation-state.json', 'work-card.txt', 'execution-intent.txt', 'frozen-test.ts',
         'review-input.json', 'active-review.json')

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def regular(path, limit=4 * 1024 * 1024):
    c.need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical source path required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        c.need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
               and before.st_size <= limit, 'Owned bounded regular file required')
        raw = stream.read()
        after = os.fstat(stream.fileno())
    c.need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
           (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns), 'Source changed while reading')
    return raw

def save_exclusive(path, value):
    raw = c.encoded(value)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as output:
        output.write(raw); output.flush(); os.fsync(output.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return raw

def durable_result(path, value):
    target = path.with_name(path.name + '.result')
    save_exclusive(target, value)
    os.replace(target, path)
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def opened_database():
    db = sqlite3.connect((ROOT / 'orchestra.sqlite').as_uri() + '?mode=ro', uri=True)
    db.execute('PRAGMA query_only=ON')
    db.execute('BEGIN')
    return db

def custody():
    ack = json.loads(regular(ROOT / 'checkpoint-ack.json', 16384))
    baseline = json.loads(regular(ROOT / 'baseline-accepted.json', 16384))
    received = ack.get('receivedAt')
    age = time.time() - received if type(received) in (int, float) else -1
    c.need(ack.get('operatorFilesDurable') is True and 0 <= age <= 900
           and isinstance(ack.get('checkpointID'), str) and re.fullmatch('[a-f0-9]{32}', ack['checkpointID'])
           and isinstance(ack.get('ciphertextSHA256'), str) and re.fullmatch('[a-f0-9]{64}', ack['ciphertextSHA256'])
           and type(ack.get('ciphertextBytes')) is int and ack['ciphertextBytes'] > 0, 'Fresh actual durable custody required')
    c.need(isinstance(baseline.get('artifactID'), str) and re.fullmatch('[1-9][0-9]*', baseline['artifactID'])
           and isinstance(baseline.get('artifactDigest'), str) and re.fullmatch('[a-f0-9]{64}', baseline['artifactDigest'])
           and baseline.get('qualificationReceipt') is False, 'Actual new-host baseline artifact required')
    return {'checkpointID': ack['checkpointID'], 'ciphertextSHA256': ack['ciphertextSHA256'],
            'ciphertextBytes': ack['ciphertextBytes'], 'receivedAt': received, 'ageSeconds': age,
            'baselineArtifactID': baseline['artifactID'], 'baselineArtifactDigest': baseline['artifactDigest']}

def original_files(payload):
    c.need(set(payload['nativeFiles']) == set(FILES), 'Frozen native file roster differs')
    raw = {}
    for name in FILES:
        decoded = base64.b64decode(payload['nativeFiles'][name], validate=True)
        path = ROOT / 'operator/active-review.json' if name == 'active-review.json' else NATIVE / name
        c.need(regular(path) == decoded, 'Installed V11 source bytes changed: ' + name)
        raw[name] = decoded
    state = c.check_source_state(raw['preparation-state.json'], raw['work-card.txt'],
                                 raw['execution-intent.txt'], raw['frozen-test.ts'])
    c.need(state == payload['state'], 'Source preparation payload differs')
    review_input = json.loads(raw['review-input.json'])
    c.check_review_input(review_input)
    pointer = json.loads(raw['active-review.json'])
    c.need(pointer['validationRecordID'] == c.VALIDATION and pointer['workCardHash'] == c.CARD_SHA
           and pointer['runtimeRevision'] == c.RUNTIME
           and regular(ROOT / 'operator/active-review.json') == raw['active-review.json'], 'Original review pointer changed')
    return raw, state, review_input

def attempt_readback():
    path = OPERATION / 'review-recovery-attempt.json'
    return json.loads(regular(path)) if path.exists() else None

def execute(payload, context, cold, report, qualified_globals, observer_source):
    """One caller owns admission. Observers only read actual runtime state."""
    c.need(sys.platform.startswith('linux'), 'Native execution requires Actions Linux')
    c.need(payload['phase'] in ('inspect', 'admit', 'observe'), 'Unknown native recovery phase')
    host = context['mapping']['executionHost']
    c.need(payload['executionHost'] == host, 'Actual r13 host differs')
    c.need(context['binding']['sourceDatabaseInventorySHA256'] == c.INVENTORY_SHA, 'Final checkpoint inventory differs')
    raw, state, review_input = original_files(payload)
    provenance = c.check_three_provenances(host, state)
    c.need(regular(ROOT / 'operator/actions-job-id', 100).decode().strip() == str(host['jobID'])
           and os.environ.get('GITHUB_RUN_ID') == str(host['runID'])
           and os.environ.get('GITHUB_RUN_ATTEMPT') == str(host['attempt']), 'Actual mandatory Actions identity differs')
    c.need((ROOT / 'runtime-ready').is_file() and not (ROOT / 'runtime-ready').is_symlink(), 'Native runtime is not ready')
    receipt = cold.completed_evidence(context['binding'], context['mapping'], context['restoration'],
                                     source_manifest_sha=payload['credentialManifestSHA256'], hashes=context['hashes'])
    before = opened_database()
    try:
        prefixes = c.verify_preserved_prefixes(before, context['binding'])
        source_call = c.verify_original_call(before, review_input, require_source_head=payload['phase'] != 'observe')
    finally:
        before.close()
    base = {'schema': 'sol-native-review-recovery-r13', 'observedAt': now(), **provenance,
            'sessionID': c.SID, 'sourceCheckpointID': c.CHECKPOINT, 'sourceDatabaseInventorySHA256': c.INVENTORY_SHA,
            'transportPins': context['hashes'], 'credentialGateSHA256': receipt['gateSHA256'],
            'nativeSourceManifestSHA256': payload['nativeManifestSHA256'],
            'qualifiedV11ManifestSHA256': c.QUALIFIED_MANIFEST_SHA, 'preservedPrefixes': prefixes,
            'qualificationReport': report, 'originalCall': source_call, 'nativeTerminalityClaimed': False}
    if payload['phase'] == 'observe':
        current_files = cold.transport_readback(host, context['binding'], context['mapping'], context['proof'], context['helper'])
        sink = io.StringIO()
        with contextlib.redirect_stdout(sink):
            exec(compile(observer_source, '<qualified-v11-review-observer>', 'exec'), qualified_globals)
        result = json.loads(sink.getvalue())
        result['r13Recovery'] = {**base, 'currentTransport': current_files, 'attempt': attempt_readback()}
        return result
    # This complete post-COLD baseline comparison applies only before the single new input.
    cold.guard_cold_completed(context['binding'], context['mapping'], context['restoration'],
                             context['proof'], context['helper'],
                             source_manifest_sha=payload['credentialManifestSHA256'], hashes=context['hashes'],
                             require_server_absent=False)
    c.need(qualified_globals['active_sessions']() == {}, 'Native process has active work; reconcile first')
    c.need(not os.path.lexists(OPERATION / 'review-recovery-attempt.json'), 'Recovery attempt exists; do not resubmit')
    body = json.loads(base64.b64decode(payload['requestB64'], validate=True))
    c.validate_request(body, raw['review-input.json'])
    request_raw = base64.b64decode(payload['requestB64'], validate=True)
    c.need(c.sha(request_raw) == payload['requestSHA256'], 'Prepared recovery request bytes differ')
    current_custody = custody()
    # Re-read the native boundary immediately before creating an exclusive durable marker.
    db = opened_database()
    try:
        c.verify_original_call(db, review_input, require_source_head=True)
    finally:
        db.close()
    c.need(qualified_globals['active_sessions']() == {}, 'Native work started during inspection')
    if payload['phase'] == 'inspect':
        return {**base, 'state': 'inspected-not-admitted', 'custody': current_custody,
                'requestSHA256': c.sha(request_raw), 'nativeInputCreated': False}
    OPERATION.mkdir(mode=0o700, exist_ok=True)
    c.need(OPERATION.resolve(strict=True) == OPERATION and stat.S_IMODE(OPERATION.stat().st_mode) == 0o700,
           'Private physical recovery directory required')
    marker = OPERATION / 'review-recovery-attempt.json'
    meta = {**base, 'state': 'attempted', 'attemptedAt': now(), 'beforeSequence': c.SOURCE_HEAD,
            'requestSHA256': c.sha(request_raw), 'promptSHA256': c.sha(body['prompt']['text'].encode()),
            'custody': current_custody, 'nativeInputCreated': 'response-pending'}
    save_exclusive(marker, meta)
    try:
        password = regular(ROOT / 'server-password', 16384).decode().strip()
        auth = base64.b64encode(('orchestra:' + password).encode()).decode()
        request = urllib.request.Request('http://127.0.0.1:1456/api/session/' + c.SID + '/prompt',
                  data=request_raw, headers={'Authorization': 'Basic ' + auth, 'Content-Type': 'application/json'}, method='POST')
        with urllib.request.urlopen(request, timeout=60) as response:
            response_raw = response.read()
            meta.update(state='admitted', httpStatus=response.status, response=json.loads(response_raw) if response_raw else None,
                        nativeInputCreated=True, responseObservedAt=now())
    except Exception as error:
        meta.update(state='response-uncertain', errorType=type(error).__name__, nativeInputCreated='unknown',
                    responseObservedAt=now())
    durable_result(marker, meta)
    return meta
