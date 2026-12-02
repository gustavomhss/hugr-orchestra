#!/usr/bin/env python3
"""Prepare or submit the one retained delegated owner reply after the real V11 handoff.

Preparation transforms data only. Inspect/apply run on the actual Actions Linux
host through the previously qualified transport. An uncertain apply is observed,
never repeated. Native Maestro may proceed directly from approval to dispatch.
"""
import argparse
import base64
import copy
import json
import os
from pathlib import Path
from execution_support_v11 import *


def prepare_bundle(args, common, pins):
    native = Path(args.native_dir)
    state_args = copy.copy(args); state_args.out = native
    state = common.load_state(state_args)
    need(args.host_root == ROOT and args.case_directory == CASE_DIR, 'Actual pinned host paths required')
    need(args.after_seq == state['catalogAfterSeq'] and args.after_seq >= 7494, 'Use actual V11 catalog boundary')
    raws = {name: regular(native / name) for name in INPUT_FILES}
    records, expected, handoff, validation_id = checked_inputs(raws, state)
    need(args.expected_seq == handoff['terminalSequence'], 'Use actual verified presentation terminal head')
    owner_raw = regular(Path(args.owner_approval))
    need(sha(owner_raw) == OWNER_SHA, 'Exact current owner scope authorization required')
    from v11_plan_support import review_guard
    active_review = review_guard(state, raws['active-review.json'])
    need(active_review['validationID'] == validation_id, 'Pointer and actual VALID differ')
    request = b'{"prompt":{"text":"aprovo"},"delivery":"queue","resume":true}'
    delegation = {'schema': 'explicit-owner-delegation-v1', 'ownerInstructionExact': 'faz voce pra mim ai',
                  'authorizedText': 'aprovo', 'userAuthorizedDelegatedSubmission': True, 'physicalUserTyping': False,
                  'operator': 'ChatGPT assistant acting under the retained explicit owner delegation',
                  'context': 'Fresh normal reply to the verified V11 presentation in the same recovered campaign.',
                  'currentScopeAuthorizationSHA256': OWNER_SHA, 'nativeProtocolChanged': False,
                  'nativeAuthoritySource': 'The unchanged native runtime evaluates this input and must issue its own decisions.'}
    return {'schema': 'sol-delegated-owner-v11-prepared-v1', 'executionHost': HOST, 'state': state,
            'expectedSequence': args.expected_seq, 'records': records, 'input': expected, 'handoff': handoff,
            'rendered': raws['presentation-rendered.txt'].decode(), 'validationRecordID': validation_id,
            'activeReviewGuard': active_review, 'ownerApprovalSHA256': OWNER_SHA, 'delegation': delegation,
            'requestB64': base64.b64encode(request).decode(), 'requestSHA256': sha(request),
            'sourcePins': {name: sha(raw) for name, raw in raws.items()}, 'helperPins': pins,
            'helperManifestSHA256': PLAN_MANIFEST_SHA, 'scriptSHA256': sha(regular(Path(__file__).resolve()))}, request


def main():
    os.umask(0o077)
    initial = argparse.ArgumentParser(add_help=False)
    initial.add_argument('--helper-dir', required=True)
    found, rest = initial.parse_known_args()
    helper = Path(found.helper_dir)
    common, pins = load_common(helper)
    cli = common.parser(__doc__)
    cli.add_argument('mode', choices=('prepare', 'inspect', 'apply'))
    cli.add_argument('--native-dir', required=True)
    cli.add_argument('--owner-approval', required=True)
    cli.add_argument('--expected-seq', required=True, type=int)
    cli.add_argument('--inspection-sha256')
    args = common.prepare_args(cli.parse_args(rest))
    bundle, request = prepare_bundle(args, common, pins)
    prepared_raw = encoded(bundle); prepared_path = args.out / 'prepared-reply.json'
    if args.mode == 'prepare':
        write_once(args.out / 'owner-delegation.json', encoded(bundle['delegation']))
        write_once(args.out / 'request.json', request)
        write_once(prepared_path, prepared_raw)
        print(json.dumps({'state': 'prepared-offline', 'nativeInputSubmitted': False,
                          'preparedSHA256': sha(prepared_raw), 'expectedSequence': args.expected_seq,
                          'presentationID': bundle['records']['native-presentation.json']['id']}))
        return
    need(regular(prepared_path) == prepared_raw and regular(args.out / 'request.json') == request,
         'Prepared owner input changed')
    if args.mode == 'apply':
        inspection_raw = regular(args.out / 'inspection-readback.json')
        inspected = json.loads(inspection_raw)
        need(args.inspection_sha256 == sha(inspection_raw) and inspected['state'] == 'inspected'
             and inspected['mode'] == 'inspect' and inspected['preparedSHA256'] == sha(prepared_raw)
             and inspected['beforeSequence'] == args.expected_seq, 'Exact matching inspection required')
        attempt = args.out / 'apply-attempt.json'
        need(not attempt.exists() and not attempt.is_symlink(), 'Owner reply already attempted; observe without resubmitting')
        write_once(attempt, encoded({'state': 'attempted', 'preparedSHA256': sha(prepared_raw),
                   'inspectionSHA256': sha(inspection_raw), 'expectedSequence': args.expected_seq,
                   'nativeSubmissionOutcome': 'unknown-until-readback'}))
    payload = dict(bundle, mode=args.mode, preparedSHA256=sha(prepared_raw), inspectionSHA256=args.inspection_sha256)
    result = common.remote(args, handoff_source(helper) + REMOTE, payload,
                           label='delegated-owner-v11-' + args.mode, timeout=180)
    destination = args.out / ('inspection-readback.json' if args.mode == 'inspect' else 'delegated-approval-readback.json')
    raw = encoded(result); write_once(destination, raw)
    print(json.dumps({'state': result['state'], 'receipt': str(destination), 'receiptSHA256': sha(raw),
                      'beforeSequence': result['beforeSequence'], 'nativeInputSubmitted': result['nativeInputSubmitted'],
                      'inputID': result.get('inputID'), 'admittedSequence': result.get('admittedSequence'),
                      'physicalUserTyping': False}, ensure_ascii=False))
    if args.mode == 'apply':
        need(result['state'] == 'admitted', 'Submission uncertain; use read-only execution observation and never repeat')


REMOTE = '\nimport stat\nmode = payload[\'mode\']\nneed(mode in (\'inspect\', \'apply\'), \'Unknown owner operation\')\nstate = payload[\'state\']\nneed(sys.platform == \'linux\', \'Native owner operation requires the actual Actions Linux host\')\nexpected = payload[\'expectedSequence\']\noperator = root/\'operator\'\nmarker = operator/\'tutubom-delegated-owner-v11-attempt.json\'\nresult_path = operator/\'tutubom-delegated-owner-v11-result.json\'\nneed(job_checked, \'Actual Actions job marker is missing\')\nneed((root/\'runtime-ready\').is_file() and not (root/\'runtime-ready\').is_symlink(), \'Runtime is not ready\')\nneed(str(root) == \'/home/runner/work/_temp/sol-native-recovery\', \'Pinned host placement differs\')\nneed(payload[\'executionHost\'] == {\'runID\': 46870857460, \'jobID\': 143434617692, \'attempt\': 2, \'workflowSource\': \'646d10c2def2a1df74e8d4ca8f839abcd464b8e2\', \'branch\': \'sol-v10-transport\'}, \'Pinned current host differs\')\nneed(not marker.exists() and not marker.is_symlink() and not result_path.exists() and not result_path.is_symlink(),\n     \'A delegated reply was already attempted; reconcile without resubmitting\')\n\ndef git(directory, *arguments):\n    return subprocess.check_output([\'git\',\'--no-optional-locks\',\'-C\',str(directory),*arguments], text=True).strip()\n\ndef placements():\n    v11_preflight()\n\ndef canonical(value):\n    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(\',\', \':\')).encode()\n\ndef raw_regular(path):\n    need(path.is_absolute() and path.resolve(strict=True) == path, \'Canonical physical file required\')\n    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)\n    with os.fdopen(descriptor, \'rb\') as stream:\n        info = os.fstat(stream.fileno())\n        need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid(), \'Unexpected operator file identity\')\n        return stream.read()\n\ndef custody():\n    acknowledgment = json.loads(raw_regular(root/\'checkpoint-ack.json\'))\n    baseline = json.loads(raw_regular(root/\'baseline-accepted.json\'))\n    need(acknowledgment.get(\'operatorFilesDurable\') is True, \'No durable checkpoint acknowledgment\')\n    for key in (\'checkpointID\', \'ciphertextSHA256\'):\n        pattern = \'[a-f0-9]{32}\' if key == \'checkpointID\' else \'[a-f0-9]{64}\'\n        need(isinstance(acknowledgment.get(key), str) and re.fullmatch(pattern, acknowledgment[key]), \'Incomplete custody identity\')\n    need(type(acknowledgment.get(\'ciphertextBytes\')) is int and acknowledgment[\'ciphertextBytes\'] > 0, \'Incomplete custody size\')\n    received = acknowledgment.get(\'receivedAt\')\n    need(type(received) in (int, float), \'Missing custody timestamp\')\n    age = datetime.datetime.now(datetime.timezone.utc).timestamp() - received\n    need(0 <= age <= 900, \'Checkpoint acknowledgment is stale or future-dated\')\n    need(isinstance(baseline.get(\'artifactID\'), str) and re.fullmatch(\'[1-9][0-9]*\', baseline[\'artifactID\'])\n         and isinstance(baseline.get(\'artifactDigest\'), str) and re.fullmatch(\'[a-f0-9]{64}\', baseline[\'artifactDigest\']), \'Incomplete baseline identity\')\n    return {\'checkpointID\': acknowledgment[\'checkpointID\'], \'ciphertextSHA256\': acknowledgment[\'ciphertextSHA256\'],\n            \'ciphertextBytes\': acknowledgment[\'ciphertextBytes\'], \'receivedAt\': received, \'ageSeconds\': age,\n            \'operatorFilesDurable\': True, \'baselineArtifactID\': baseline[\'artifactID\'], \'baselineArtifactDigest\': baseline[\'artifactDigest\']}\n\ndef check_history(db):\n    _v11_permissions.preserved_records(_v11_q, db, _v11_boundary)\n    _v11_permissions.verify_active_review_record(_v11_q, db, payload[\'activeReviewGuard\'], state[\'planRevisionID\'])\n    return {\'historicalPrefixesPreserved\': True, \'v10ChildHead\': 20, \'v10EscalationEvents\': len(_v11_boundary[\'eventPins\'])}\n\ndef check_old_arm():\n    _v11_permissions.preserved_files(_v11_q, _v11_bundle, _v11_boundary, payload[\'activeReviewGuard\'])\n    return {\'historicalFilesPreserved\': True, \'v10ArmPreserved\': True, \'v10ArmState\': \'awaiting-human\'}\n\ndef boundary():\n    placements()\n    need(active_sessions() == {}, \'Native runtime is active\')\n    verified = verified_handoff()\n    report = verified[\'report\']\n    need(verified[\'presentation\'] == payload[\'records\'][\'native-presentation.json\'], \'Actual presentation differs from preparation\')\n    need(verified[\'rendered\'] == payload[\'rendered\'], \'Actual rendered presentation differs\')\n    stable_keys = (\'sessionID\',\'presentationEventID\',\'presentationID\',\'presentationSequence\',\'toolCallEventID\',\'toolSuccessEventID\',\n                   \'toolAssistantMessageID\',\'finalAssistantMessageID\',\'terminalSequence\',\'renderedSHA256\',\'renderedBytes\',\n                   \'completedToolVisible\',\'verbatimFinalSameTurn\',\'ownerFirstReplyPending\',\'noExecutionAuthority\',\'readOnlyRecoveryCallIDs\')\n    need(all(report.get(key) == payload[\'handoff\'].get(key) for key in stable_keys), \'Actual handoff boundary changed\')\n    need(report[\'terminalSequence\'] == expected, \'Presentation terminal sequence changed\')\n    with database() as db:\n        need(db.execute(\'SELECT max(seq) FROM event WHERE aggregate_id=?\', (sid,)).fetchone() == (expected,), \'Parent head advanced\')\n        need(db.execute(\'SELECT seq FROM event_sequence WHERE aggregate_id=?\', (sid,)).fetchone() == (expected,), \'Parent event projection differs\')\n        need(db.execute(\'SELECT count(*) FROM session_input WHERE promoted_seq IS NULL\').fetchone() == (0,), \'A native input is pending\')\n        need(db.execute(\'SELECT count(*) FROM scheduled_task WHERE enabled=1\').fetchone() == (0,) and\n             db.execute("SELECT count(*) FROM scheduled_task_run WHERE state=\'running\'").fetchone() == (0,), \'Scheduler is active\')\n        for name, event in payload[\'records\'].items():\n            row = db.execute(\'SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?\', (sid,event[\'id\'])).fetchone()\n            need(row is not None and row[:2] == (event[\'seq\'],event[\'type\']) and json.loads(row[2]) == event[\'data\'], \'Actual bound native record differs: \'+name)\n            if name in (\'native-plan.json\',\'native-context.json\',\'native-validation.json\',\'native-presentation.json\'):\n                newest = db.execute(\'SELECT id FROM event WHERE aggregate_id=? AND type=? ORDER BY seq DESC LIMIT 1\', (sid,event[\'type\'])).fetchone()\n                need(newest == (event[\'id\'],), \'A newer native record supersedes \'+name)\n        reviews = [event for event in events_after(db,sid,payload[\'afterSequence\'])\n                   if event[\'type\'].startswith(\'maestro.review.received.\') and event[\'data\'].get(\'validationRecordID\') == payload[\'validationRecordID\']]\n        need(reviews == [payload[\'records\'][\'native-review.json\']], \'Expected exactly the bound native review\')\n        presentation = payload[\'records\'][\'native-presentation.json\']\n        need(presentation[\'data\'][\'validationRecordID\'] == payload[\'validationRecordID\'], \'Presentation validation binding changed\')\n        preserved = check_history(db)\n    return {\'head\':expected,\'handoff\':report,\'eventPrefixes\':preserved,\'oldArm\':check_old_arm()}\n\nraw = base64.b64decode(payload[\'requestB64\'], validate=True)\nneed(hashlib.sha256(raw).hexdigest() == payload[\'requestSHA256\'] and\n     json.loads(raw) == {\'prompt\': {\'text\': \'aprovo\'}, \'delivery\': \'queue\', \'resume\': True}, \'Only the delegated approval word is permitted\')\ndelegation = payload[\'delegation\']\nneed(delegation[\'ownerInstructionExact\'] == \'faz voce pra mim ai\' and delegation[\'authorizedText\'] == \'aprovo\'\n     and delegation[\'userAuthorizedDelegatedSubmission\'] is True and delegation[\'physicalUserTyping\'] is False, \'Delegation provenance differs\')\ncustody()\nbefore = boundary()\nqualification = report_readback(state)\nbefore = boundary()\nmeta = {**host_identity(), \'schema\':\'sol-explicit-delegated-owner-v11-v1\', \'mode\':mode, \'observedAt\':observed_at(),\n        \'sessionID\':sid,\'beforeSequence\':expected,\'state\':\'inspected\',\'delegation\':delegation,\n        \'preparedSHA256\':payload[\'preparedSHA256\'],\'requestSHA256\':payload[\'requestSHA256\'],\'ownerApprovalSHA256\':payload[\'ownerApprovalSHA256\'],\'operatorSourceSHA256\':payload[\'scriptSHA256\'],\'guardPreparationSHA256\':state[\'v11Guard\'][\'preparationSHA256\'],\n        \'presentationID\':payload[\'records\'][\'native-presentation.json\'][\'id\'],\'validationRecordID\':payload[\'validationRecordID\'],\n        \'workCardHash\':state[\'workCardHash\'],\'boundary\':before,\'custody\':custody(),\n        \'nativeApprovalFabricated\':False,\'qualificationEvidenceVerified\':True,\'nativeInputSubmitted\':False}\nif mode == \'inspect\':\n    print(json.dumps(meta, ensure_ascii=False))\nelse:\n    meta.update(state=\'attempted\',attemptedAt=observed_at(),inspectionSHA256=payload[\'inspectionSHA256\'])\n    # Durable immutable intent precedes the sole POST. No failure path removes it.\n    with marker.open(\'x\') as output:\n        output.write(json.dumps(meta, ensure_ascii=False)+\'\\n\'); output.flush(); os.fsync(output.fileno())\n    descriptor = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)\n    try:\n        os.fsync(descriptor)\n    finally:\n        os.close(descriptor)\n    # One last live boundary check after the marker; refusal consumes this attempt.\n    boundary()\n    meta[\'custody\'] = custody()\n    try:\n        password = (root/\'server-password\').read_text().strip()\n        auth = base64.b64encode((\'orchestra:\'+password).encode()).decode()\n        request = urllib.request.Request(\'http://127.0.0.1:1456/api/session/\'+sid+\'/prompt\', data=raw,\n                  headers={\'Authorization\':\'Basic \'+auth,\'Content-Type\':\'application/json\'}, method=\'POST\')\n        meta[\'nativeInputSubmitted\'] = None  # A transport failure cannot establish non-admission.\n        with urllib.request.urlopen(request, timeout=60) as response:\n            reply = response.read()\n            value = json.loads(reply) if reply else None\n            meta.update(httpStatus=response.status,response=value)\n            admitted = value.get(\'data\') if isinstance(value,dict) else None\n            need(isinstance(admitted,dict) and admitted.get(\'sessionID\') == sid and isinstance(admitted.get(\'id\'),str)\n                 and admitted[\'id\'] and admitted.get(\'prompt\',{}).get(\'text\') == \'aprovo\'\n                 and admitted.get(\'delivery\') == \'queue\' and type(admitted.get(\'admittedSeq\')) is int\n                 and admitted[\'admittedSeq\'] > expected, \'Native admission response requires reconciliation\')\n            meta.update(state=\'admitted\',nativeInputSubmitted=True,inputID=admitted[\'id\'],admittedSequence=admitted[\'admittedSeq\'])\n            with database() as db:\n                preserved_after = check_history(db)\n            meta[\'postSubmissionPreservation\'] = {\'eventPrefixes\':preserved_after, \'oldArm\':check_old_arm()}\n    except BaseException as error:\n        meta.update(state=\'response-uncertain\',errorType=type(error).__name__)\n    with result_path.open(\'x\') as output:\n        output.write(json.dumps(meta,ensure_ascii=False)+\'\\n\'); output.flush(); os.fsync(output.fileno())\n    descriptor = os.open(operator, os.O_RDONLY | os.O_DIRECTORY)\n    try:\n        os.fsync(descriptor)\n    finally:\n        os.close(descriptor)\n    print(json.dumps(meta,ensure_ascii=False))\n'

if __name__ == '__main__':
    main()

