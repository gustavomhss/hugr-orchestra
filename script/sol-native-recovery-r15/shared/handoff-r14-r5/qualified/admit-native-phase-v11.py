#!/usr/bin/env python3
"""Admit one already-prepared phase once. Execution sends one real parent prompt."""
import base64
import json

from native_v11_common import INTENT_SHA, METHOD, RUNTIME, load_state, parser, prepare_args, read_json, remote, require, save, sha
from v11_plan_support import review_guard

REMOTE = "\nphase = payload['phase']\nexpected = payload['expectedSequence']\nstate = payload.get('state')\nneed(phase in ('plan', 'validation', 'review', 'presentation'), 'Unknown phase')\nneed((root/'runtime-ready').is_file() and not (root/'runtime-ready').is_symlink(), 'Runtime is not ready')\ndef read_custody():\n    ack_path = root/'checkpoint-ack.json'\n    baseline_path = root/'baseline-accepted.json'\n    need(ack_path.is_file() and not ack_path.is_symlink(), 'Checkpoint acknowledgment is not a regular file')\n    need(baseline_path.is_file() and not baseline_path.is_symlink(), 'Accepted baseline custody is missing')\n    acknowledgment = json.loads(ack_path.read_text())\n    baseline = json.loads(baseline_path.read_text())\n    need(acknowledgment.get('operatorFilesDurable') is True, 'Operator has not acknowledged durable checkpoint files')\n    need(isinstance(acknowledgment.get('checkpointID'), str) and re.fullmatch(r'[a-f0-9]{32}', acknowledgment['checkpointID']) is not None\n         and isinstance(acknowledgment.get('ciphertextSHA256'), str) and re.fullmatch(r'[a-f0-9]{64}', acknowledgment['ciphertextSHA256']) is not None\n         and type(acknowledgment.get('ciphertextBytes')) is int and acknowledgment['ciphertextBytes'] > 0,\n         'Custody acknowledgment lacks an exact checkpoint identity')\n    received = acknowledgment.get('receivedAt')\n    need(type(received) in (int, float), 'Checkpoint acknowledgment receivedAt is not numeric')\n    age = datetime.datetime.now(datetime.timezone.utc).timestamp() - received\n    need(0 <= age <= 900, 'Operator checkpoint acknowledgment is stale or future-dated')\n    need(isinstance(baseline.get('artifactID'), str) and re.fullmatch(r'[1-9][0-9]*', baseline['artifactID']) is not None\n         and isinstance(baseline.get('artifactDigest'), str) and re.fullmatch(r'[a-f0-9]{64}', baseline['artifactDigest']) is not None,\n         'Accepted baseline lacks its actual artifact identity/digest')\n    return {'checkpointID': acknowledgment['checkpointID'], 'ciphertextSHA256': acknowledgment['ciphertextSHA256'],\n            'ciphertextBytes': acknowledgment['ciphertextBytes'], 'operatorFilesDurable': True,\n            'receivedAt': received, 'ageSeconds': age, 'baselineArtifactID': baseline['artifactID'],\n            'baselineArtifactDigest': baseline['artifactDigest']}\nread_custody()\nv11_preflight()\nneed(job_checked, 'Actual Actions job marker is missing')\noperator = root/'operator'\nmarker = operator/('recovery-v11-'+phase+'-admission.json')\nneed(not marker.exists(), 'Admission attempt already exists; reconcile without resubmitting')\nneed(not (operator/'recovery-v11-presentation-admission.json').exists(), 'Presentation boundary already reached')\nraw = base64.b64decode(payload['requestB64'], validate=True)\nneed(hashlib.sha256(raw).hexdigest() == payload['requestSHA256'], 'Prepared request hash differs')\nbody = json.loads(raw)\nneed(body['delivery'] == 'queue' and body['resume'] is True and isinstance(body['prompt']['text'], str), 'Wrong delivery')\nneed(active_sessions() == {}, 'Native runtime is active')\nevidence = report_readback(state) if state else {'historicalRuntimeAuthority': authority_readback(payload['runtimeAuthorityEvidence']),\n    'runtimeDelta': runtime_delta_observation, 'historicalReadableEvidence': readable_evidence_observation}\nwith database() as db:\n    current = db.execute('SELECT MAX(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone()[0]\n    need(current == expected, 'Unexpected original Session sequence')\n    need(db.execute('SELECT COUNT(*) FROM session_input WHERE session_id=? AND promoted_seq IS NULL', (sid,)).fetchone()[0] == 0, 'Pending input exists')\n    events = events_after(db, sid, payload['afterSequence'])\n    need(not any(e['type'] == 'maestro.approval.presented.1' for e in events), 'Actual presentation already exists')\n    for event in events:\n        data = event['data']\n        if event['type'] != 'session.next.tool.called.1' or data.get('tool') != payload['tool']:\n            continue\n        if data.get('input') == payload['input']:\n            raise SystemExit('This exact native phase was already called; reconcile without resubmitting')\n    if phase in ('review', 'presentation'):\n        validation_id = payload['input']['validationRecordID']\n        rows = db.execute('SELECT data FROM event WHERE aggregate_id=? AND id=?', (sid, validation_id)).fetchall()\n        need(len(rows) == 1, 'Missing unique actual VALID')\n        valid = json.loads(rows[0][0])\n        need(valid['outcome'] == 'VALID' and valid['workCardID'] == state['workCardID'] and valid['workCardHash'] == state['workCardHash'], 'Native VALID/card binding differs')\n        for key in ('planRevisionID', 'contextRecordID', 'contextHash'):\n            need(valid[key] == state[key], 'Native VALID binding differs: '+key)\n    if phase == 'review':\n        pointer = payload['activeReview']\n        need(pointer['runtimeRevision'] == runtime and pointer['validationRecordID'] == validation_id, 'Active review pointer differs')\n        need(pointer['workCardID'] == state['workCardID'] and pointer['workCardHash'] == state['workCardHash'], 'Active review card differs')\n    if phase == 'presentation':\n        reviews = [e for e in events if e['type'].startswith('maestro.review.received.') and e['data'].get('validationRecordID') == validation_id]\n        need(len(reviews) == 1, 'Missing unique actual native review receipt')\n        review = reviews[0]['data']\n        need(review['verdict'] == 'APPROVE' and review['stage'] == 'plan' and review['reviewMethodVersion'] == 'review-v2/plan/standard', 'No actual Standard plan APPROVE')\n        need(review['workCardHash'] == state['workCardHash'] and review['artifact']['workCardHash'] == state['workCardHash'], 'Approved card differs')\nartifact = pathlib.Path(state['nativeArtifactDirectory']) if state else operator/'native-revision-v11'\nneed(artifact.is_absolute() and artifact == operator/('native-revision-v11' if phase == 'plan' else 'native-inputs-v11'), 'Prepared artifact directory differs from selected host root')\nartifact.mkdir(exist_ok=True, mode=0o700)\nfor name, encoded in payload['files'].items():\n    need('/' not in name and name not in ('.', '..'), 'Unexpected prepared filename')\n    data = base64.b64decode(encoded, validate=True)\n    target = artifact/name\n    if target.exists():\n        need(target.is_file() and not target.is_symlink() and target.read_bytes() == data, 'Different prepared file: '+name)\n    else:\n        with target.open('xb') as output:\n            output.write(data)\nif phase == 'review':\n    target = operator/'active-review.json'\n    if target.exists():\n        need(not target.is_symlink() and json.loads(target.read_text()) == pointer, 'Different active review pointer exists')\n    else:\n        with target.open('x') as output:\n            output.write(json.dumps(pointer)+'\\n')\n# Re-read immediately before the attempt marker; earlier preflight work cannot age the ACK past its limit.\ncustody = read_custody()\nv11_preflight()\nmeta = {**host_identity(), 'sessionID': sid, 'phase': phase, 'beforeSequence': current,\n        'requestSHA256': payload['requestSHA256'], 'promptSHA256': hashlib.sha256(body['prompt']['text'].encode()).hexdigest(),\n        'qualificationReport': evidence, 'custody': custody, 'attemptedAt': observed_at(), 'state': 'attempted'}\nif phase == 'plan':\n    meta['catalogAfterSeq'] = current\n# Exclusive, durable attempt marker is written before the sole POST. Never remove it on failure.\nwith marker.open('x') as output:\n    output.write(json.dumps(meta)+'\\n')\n    output.flush()\n    os.fsync(output.fileno())\ntry:\n    password = (root/'server-password').read_text().strip()\n    auth = base64.b64encode(('orchestra:'+password).encode()).decode()\n    request = urllib.request.Request('http://127.0.0.1:1456/api/session/'+sid+'/prompt', data=raw,\n        headers={'Authorization': 'Basic '+auth, 'Content-Type': 'application/json'}, method='POST')\n    with urllib.request.urlopen(request, timeout=60) as response:\n        response_raw = response.read()\n        meta.update(httpStatus=response.status, state='admitted', response=json.loads(response_raw) if response_raw else None)\nexcept Exception as error:\n    meta.update(state='response-uncertain', errorType=type(error).__name__)\nmarker.write_text(json.dumps(meta, ensure_ascii=False)+'\\n')\nprint(json.dumps(meta, ensure_ascii=False))\n"


def main():
    cli = parser(__doc__)
    cli.add_argument("phase", choices=("plan", "validation", "review", "presentation"))
    cli.add_argument("--expected-seq", required=True, type=int)
    args = prepare_args(cli.parse_args())
    phase = args.phase
    require(args.expected_seq >= args.after_seq if phase in ("plan", "validation") else args.expected_seq > args.after_seq,
            "Observe the actual current phase boundary")
    state = None if phase == "plan" else load_state(args)
    request_name = "maestro-plan-context-request.json" if phase == "plan" else phase + "-request-inline.json"
    prompt_name = "maestro-plan-context-prompt.txt" if phase == "plan" else phase + "-prompt-inline.txt"
    names = ["plan-input.json", "actual-bindings-before-plan.json", "runtime-authority-binding.json", "runtime-delta-binding.json", "historical-readable-binding.json", request_name, prompt_name] if phase == "plan" else [
        phase + "-input.json", request_name, prompt_name,
        "work-card.txt", "preparation-state.json", "execution-intent.txt", "frozen-test.ts"]
    files = {}
    for name in names:
        path = args.out / name
        require(path.is_file() and not path.is_symlink(), "Missing regular prepared file: " + name)
        files[name] = path.read_bytes()
    raw = files[request_name]
    body = json.loads(raw)
    require(body["prompt"]["text"].encode() == files[prompt_name], "Request differs from prepared prompt")
    require(body["delivery"] == "queue" and body["resume"] is True, "Wrong prepared delivery")
    value = json.loads(files[phase + "-input.json"])
    tool = {"plan": "maestro_record_plan_revision", "validation": "maestro_record_validation", "review": "maestro_request_review", "presentation": "maestro_present_approval"}[phase]
    if phase == "plan":
        prompt = body["prompt"]["text"]
        require(prompt.count("BEGIN EXACT PLAN INPUT\n") == 1 and prompt.count("\nEND EXACT PLAN INPUT") == 1,
                "Prepared plan delimiter differs")
        embedded = prompt.split("BEGIN EXACT PLAN INPUT\n", 1)[1].split("\nEND EXACT PLAN INPUT", 1)[0]
        require(json.loads(embedded) == value and value.get("methodVersion") == METHOD and RUNTIME in prompt,
                "Prepared v5 plan input/runtime differs")
    else:
        require(body["prompt"]["text"].endswith(files[phase + "-input.json"].decode()), "Request lacks exact prepared native input")
        require("Call " + tool + " with this exact JSON object unchanged:\n" in body["prompt"]["text"], "Prepared native tool differs")
        require(sha(files["execution-intent.txt"]) == state["intentSHA256"] == INTENT_SHA, "Frozen intent bytes differ")
        require(sha(files["frozen-test.ts"]) == state["frozenTestSHA256"], "Frozen test bytes differ")
    payload = {"phase": phase, "expectedSequence": args.expected_seq, "state": state, "input": value, "tool": tool,
               "requestB64": base64.b64encode(raw).decode(), "requestSHA256": sha(raw),
               "files": {name: base64.b64encode(data).decode() for name, data in files.items()}}
    if phase == "plan":
        payload["v11Bindings"] = json.loads(files["actual-bindings-before-plan.json"])
        payload["runtimeAuthorityEvidence"] = json.loads(files["runtime-authority-binding.json"])
        payload["runtimeDeltaEvidence"] = json.loads(files["runtime-delta-binding.json"])
        payload["historicalReadableEvidence"] = json.loads(files["historical-readable-binding.json"])
    if phase == "validation":
        require(value["workCardID"] == state["workCardID"] and sha(value["workCard"].encode()) == state["workCardHash"], "Validation card differs")
    if phase == "review":
        payload["activeReview"] = read_json(args.out / "active-review.json")
        require(value["stage"] == "plan" and value["profile"] == "plan" and value["tier"] == "standard", "Not the bounded Standard plan review")
        require(sha(value["workCard"].encode()) == state["workCardHash"], "Review card differs")
    if phase == "presentation":
        require(value["intent"]["prompt"].encode() == files["execution-intent.txt"], "Presentation intent differs")
    if phase in ("review", "presentation"):
        payload["activeReviewGuard"] = review_guard(state, (args.out / "active-review.json").read_bytes())
        require(payload["activeReviewGuard"]["validationID"] == value["validationRecordID"], "Active review VALID differs")
    value = remote(args, REMOTE, payload, label=phase + "-admission", timeout=110)
    save(args, phase + "-admission-readback.json", value)
    summary = {k: v for k, v in value.items() if k != "response"}
    response = value.get("response")
    summary["responseKeys"] = list(response) if isinstance(response, dict) else None
    print(json.dumps(summary, ensure_ascii=False))
    if value.get("state") != "admitted":
        raise SystemExit("Admission outcome uncertain; observe and reconcile. Never submit this phase again automatically.")


if __name__ == "__main__":
    main()
