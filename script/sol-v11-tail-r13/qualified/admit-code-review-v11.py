#!/usr/bin/env python3
"""Admit the already prepared first code review once, after fresh native/C readback."""
import base64
import json

from native_post_v11_common import parser, prepare_args, remote, require, save, sha
from code_review_v11 import (
    CODE_DIRECTORY, MARKER_FILE, PREPARED_NAMES, encoded, load_prepared,
    read_regular, remote_candidate_preflight,
)

REMOTE_GUARDS = r'''
state = payload['state']
expected_sequence = payload['expectedSequence']
operator = root/'operator'
marker = operator/payload['markerFile']
need(payload['markerFile'] == 'recovery-v11-code-review-admission.json', 'Unexpected admission marker')
need(job_checked, 'Actual Actions job marker is missing')
need((root/'runtime-ready').is_file() and not (root/'runtime-ready').is_symlink(), 'Runtime is not ready')
need(not marker.exists() and not marker.is_symlink(), 'Code review admission was already attempted; reconcile without resubmitting')
def read_custody():
    ack_path, baseline_path = root/'checkpoint-ack.json', root/'baseline-accepted.json'
    need(ack_path.is_file() and not ack_path.is_symlink(), 'Durable checkpoint ACK is missing')
    need(baseline_path.is_file() and not baseline_path.is_symlink(), 'Accepted baseline custody is missing')
    acknowledgment, baseline = json.loads(ack_path.read_bytes()), json.loads(baseline_path.read_bytes())
    need(acknowledgment.get('operatorFilesDurable') is True, 'Operator checkpoint files are not durably acknowledged')
    need(isinstance(acknowledgment.get('checkpointID'), str)
         and re.fullmatch(r'[a-f0-9]{32}', acknowledgment['checkpointID'])
         and isinstance(acknowledgment.get('ciphertextSHA256'), str)
         and re.fullmatch(r'[a-f0-9]{64}', acknowledgment['ciphertextSHA256'])
         and type(acknowledgment.get('ciphertextBytes')) is int and acknowledgment['ciphertextBytes'] > 0,
         'Checkpoint ACK has no exact durable ciphertext identity')
    received = acknowledgment.get('receivedAt')
    need(type(received) in (int, float), 'Checkpoint ACK timestamp is absent')
    age = datetime.datetime.now(datetime.timezone.utc).timestamp() - received
    need(0 <= age <= 900, 'Checkpoint ACK is stale or future-dated')
    need(isinstance(baseline.get('artifactID'), str) and re.fullmatch(r'[1-9][0-9]*', baseline['artifactID'])
         and isinstance(baseline.get('artifactDigest'), str) and re.fullmatch(r'[a-f0-9]{64}', baseline['artifactDigest']),
         'Accepted baseline lacks actual artifact/digest provenance')
    return {'checkpointID': acknowledgment['checkpointID'], 'ciphertextSHA256': acknowledgment['ciphertextSHA256'],
            'ciphertextBytes': acknowledgment['ciphertextBytes'], 'operatorFilesDurable': True,
            'receivedAt': received, 'ageSeconds': age,
            'baselineArtifactID': baseline['artifactID'], 'baselineArtifactDigest': baseline['artifactDigest']}
def unchanged_idle_boundary():
    need(active_sessions() == {}, 'Native runtime is active')
    with database() as db:
        current = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]
        need(current == expected_sequence, 'Original Session advanced after the observed boundary')
        need(db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0] == 0,
             'A native input is still pending')
        for event in events_after(db, sid, 0):
            data = event['data']
            if event['type'].startswith('maestro.review.received.') and data.get('stage') == 'code' and \
                    data.get('validationRecordID') == state['validationRecordID']:
                raise SystemExit('A code review receipt already exists for this validation')
            if event['type'] == 'session.next.tool.called.1' and data.get('tool') == 'maestro_request_review':
                value = data.get('input', {})
                if isinstance(value, dict) and value.get('stage') == 'code' and \
                        value.get('validationRecordID') == state['validationRecordID']:
                    raise SystemExit('The first code review was already called; reconcile without resubmitting')
    return current
read_custody()
unchanged_idle_boundary()
raw = base64.b64decode(payload['requestB64'], validate=True)
need(hashlib.sha256(raw).hexdigest() == payload['requestSHA256'], 'Prepared request hash differs')
body = json.loads(raw)
need(body['delivery'] == 'queue' and body['resume'] is True and isinstance(body['prompt']['text'], str), 'Unexpected native delivery')
need(payload['input']['stage'] == 'code' and payload['input']['profile'] == 'code'
     and payload['input']['tier'] == 'standard' and payload['input']['reviewMethodVersion'] == 'review-v1',
     'This helper admits only the first Standard code review')
need(payload['input']['validationRecordID'] == state['validationRecordID']
     and hashlib.sha256(payload['input']['workCard'].encode()).hexdigest() == state['workCardHash'],
     'Native code request changed the VALID/card binding')
evidence = report_readback(state)
pointer_path = operator/'active-review.json'
pointer_observed = pointer_path.exists()
if pointer_observed:
    need(pointer_path.is_file() and not pointer_path.is_symlink(), 'Active-review pointer is not a regular file')
    pointer = json.loads(pointer_path.read_bytes())
    for key in ('validationRecordID', 'workCardID', 'workCardHash', 'runtimeRevision'):
        need(pointer.get(key) == state[key], 'A different active-review pointer exists: '+key)
'''

REMOTE_ADMIT = r'''
artifact = pathlib.Path(payload['artifactDirectory'])
need(artifact == root/'operator/native-code-review-v11' and artifact.is_absolute(), 'Code artifact directory differs')
need(artifact.parent.resolve(strict=True) == artifact.parent, 'Code operator directory is not canonical')
if artifact.exists():
    need(artifact.is_dir() and not artifact.is_symlink() and artifact.resolve(strict=True) == artifact,
         'Code artifact directory is not canonical')
else:
    artifact.mkdir(mode=0o700)
need(set(payload['files']) == set(payload['fileRoster']), 'Prepared file roster differs')
for name, item in payload['files'].items():
    need('/' not in name and name not in ('.', '..'), 'Unexpected code artifact name')
    data = base64.b64decode(item['base64'], validate=True)
    need(len(data) == item['bytes'] and hashlib.sha256(data).hexdigest() == item['sha256'],
         'Prepared artifact bytes differ: '+name)
    target = artifact/name
    if target.exists() or target.is_symlink():
        need(target.is_file() and not target.is_symlink() and target.read_bytes() == data,
             'Different staged code preparation exists: '+name)
    else:
        with target.open('xb') as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
# The actual native request will again evaluate its full host.current and hostedCodeReview gate.
# The operator preflight records the current pure native arm view, not a synthesized host.current result.
current = unchanged_idle_boundary()
custody = read_custody()
meta = {**host_identity(), 'schema': 'sol-code-review-admission-v1', 'sessionID': sid,
        'phase': 'code-review', 'beforeSequence': current, 'state': 'attempted', 'attemptedAt': observed_at(),
        'validationRecordID': state['validationRecordID'], 'workCardHash': state['workCardHash'],
        'holdEventID': held_candidate_observation['hold']['id'],
        'holdChallenge': held_candidate_observation['hold']['data']['challenge'],
        'resultTree': held_candidate_observation['artifact']['resultTree'],
        'payloadDigest': current_c_capture['digest'], 'envelopeSHA256': current_c_capture['envelopeSHA256'],
        'requestSHA256': payload['requestSHA256'],
        'promptSHA256': hashlib.sha256(body['prompt']['text'].encode()).hexdigest(),
        'custody': custody, 'qualificationReport': evidence,
        'activeReviewPointerObserved': pointer_observed,
        'nativeCurrentView': held_candidate_observation['current']}
# Exclusive, durable marker precedes the only POST and is never removed on failure.
with marker.open('x') as output:
    output.write(json.dumps(meta, ensure_ascii=False)+'\n')
    output.flush()
    os.fsync(output.fileno())
directory_fd = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)
try:
    os.fsync(directory_fd)
finally:
    os.close(directory_fd)
try:
    password = (root/'server-password').read_text().strip()
    auth = base64.b64encode(('orchestra:'+password).encode()).decode()
    request = urllib.request.Request('http://127.0.0.1:1456/api/session/'+sid+'/prompt', data=raw,
        headers={'Authorization': 'Basic '+auth, 'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(request, timeout=60) as response:
        response_raw = response.read()
        meta.update(httpStatus=response.status, state='admitted', response=json.loads(response_raw) if response_raw else None)
except Exception as error:
    meta.update(state='response-uncertain', errorType=type(error).__name__)
# Keep the existing attempted marker if this final update is interrupted.
temporary = marker.with_suffix('.result.tmp')
with temporary.open('x') as output:
    output.write(json.dumps(meta, ensure_ascii=False)+'\n')
    output.flush()
    os.fsync(output.fileno())
os.replace(temporary, marker)
directory_fd = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)
try:
    os.fsync(directory_fd)
finally:
    os.close(directory_fd)
print(json.dumps(meta, ensure_ascii=False))
'''


def main():
    cli = parser(__doc__)
    cli.add_argument("--expected-seq", type=int, required=True)
    args = prepare_args(cli.parse_args())
    require(args.expected_seq > args.after_seq, "Supply the actual observed post-hold parent sequence")
    state, held, publication, value, preparation, files = load_prepared(args)
    files["code-review-preparation.json"] = read_regular(args.out / "code-review-preparation.json")
    request_raw = files["code-review-request-inline.json"]
    payload = {
        "state": state, "input": value, "held": held, "publication": publication,
        "expectedSequence": args.expected_seq, "markerFile": MARKER_FILE,
        "artifactDirectory": CODE_DIRECTORY,
        "requestB64": base64.b64encode(request_raw).decode(), "requestSHA256": sha(request_raw),
        "files": {name: {"base64": base64.b64encode(raw).decode(), "bytes": len(raw), "sha256": sha(raw)}
                  for name, raw in files.items()},
        "fileRoster": list(PREPARED_NAMES) + ["code-review-preparation.json"],
    }
    source = (REMOTE_GUARDS + "\n" + remote_candidate_preflight(held, publication, require_no_code_review=True)
              + "\n" + REMOTE_ADMIT)
    observation = remote(args, source, payload, label="code-review-admission", timeout=180)
    save(args, "code-review-admission-readback.json", observation)
    summary = {key: val for key, val in observation.items()
               if key not in ("response", "nativeCurrentView", "qualificationReport")}
    summary["responseKeys"] = list(observation["response"]) if isinstance(observation.get("response"), dict) else None
    print(json.dumps(summary, ensure_ascii=False))
    require(observation.get("state") == "admitted",
            "Admission outcome is uncertain. Observe and reconcile; never repeat the POST automatically.")


if __name__ == "__main__":
    main()
