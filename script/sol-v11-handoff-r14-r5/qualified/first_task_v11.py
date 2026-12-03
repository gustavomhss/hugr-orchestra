#!/usr/bin/env python3
"""Observe native V11 execution or prepare its first dispatch only if still unused.

Observation never calls the pre-dispatch arm/index/case guard. Preparation is
data-only; inspect/apply execute their guarded native work only on Actions Linux.
The ordinary owner reply may already dispatch, in which case apply is forbidden.
"""
import argparse
import base64
import json
import os
from pathlib import Path
from execution_support_v11 import *


def source_pins():
    directory = Path(__file__).resolve().parent
    return {name: sha(regular(directory / name)) for name in
            ('execution_support_v11.py', 'execution_remote_v11.py', 'owner_reply_v11.py', 'first_task_v11.py')}


def remote_source():
    constants = {k: globals()[k] for k in ('SID', 'PROJECT', 'HOST', 'INTENT_SHA', 'INTENT_HASH', 'INTENT_BYTES',
                                         'OWNER_SHA', 'TOKEN', 'LABEL', 'PARAMETERS', 'WRITE_PATHS', 'CASE_DIR', 'OLD_GRANT')}
    constants['ARM_INPUT'] = arm_input()
    return '\n'.join(name + ' = ' + repr(value) for name, value in constants.items()) + '\n' + regular(
        Path(__file__).resolve().parent / 'execution_remote_v11.py').decode() + '\n'


def owner_preparation(path, expected_sha):
    raw = regular(path)
    need(sha(raw) == expected_sha, 'Exact private owner preparation digest required')
    value = json.loads(raw)
    need(value['schema'] == 'sol-delegated-owner-v11-prepared-v1' and value['executionHost'] == HOST
         and value['ownerApprovalSHA256'] == OWNER_SHA and value['helperManifestSHA256'] == PLAN_MANIFEST_SHA,
         'Owner preparation provenance differs')
    checked_intent(value['input']['intent']['prompt'].encode())
    need(value['state']['intentSHA256'] == INTENT_SHA and value['state']['workCardID'] == 'sol-native-scope-recovery-v11',
         'Owner preparation does not bind the authorized V11 scope')
    return value


def observation_payload(owner, owner_sha):
    return {'executionState': owner['state'], 'v11Bindings': owner['state'],
            'executionHost': HOST, 'expectedPlan': owner['state']['planRevisionID'],
            'expectedSequence': owner['expectedSequence'], 'ownerExpectedSequence': owner['expectedSequence'],
            'ownerPreparationSHA256': owner_sha, 'ownerApprovalSHA256': OWNER_SHA,
            'validationRecordID': owner['validationRecordID'], 'activeReviewGuard': owner['activeReviewGuard'],
            'input': owner['input'], 'records': owner['records'],
            'operatorSourceSHA256': sha(regular(Path(__file__).resolve())), 'operatorSourcePins': source_pins()}


def prepare_dispatch(owner, owner_sha, observation_raw, expected_head):
    observed = json.loads(observation_raw)
    need(observed['schema'] == 'sol-v11-execution-progress-observation'
         and observed['state'] == 'grant-idle-no-dispatch-observed' and observed['snapshotStable'] is True
         and observed['active'] == {} and observed['pendingInputs'] == 0
         and observed['parentHead'] == expected_head and observed['preparationSHA256'] == owner_sha,
         'Actual observed unused idle V11 grant required; existing dispatches are never repeated')
    need(observed['executionHost'] == HOST and observed['sessionID'] == SID and observed['intentSHA256'] == INTENT_SHA
         and observed['taskIntentHash'] == INTENT_HASH and observed['planRevisionID'] == owner['state']['planRevisionID']
         and observed['contextRecordID'] == owner['state']['contextRecordID']
         and observed['validationRecordID'] == owner['validationRecordID']
         and observed['workCardHash'] == owner['state']['workCardHash'] and observed['authority']['replyCount'] == 1,
         'Actual native authorization observation binding differs')
    grant_id = observed['authorizationID']
    need(observed['authority']['authorization']['id'] == grant_id and observed['taskCalls'] == []
         and observed['reservations'] == [] and observed['armFacts'] == [] and observed['armCalls'] == []
         and observed.get('childHead') is None,
         'An arm, Task, reservation or child already exists')
    task = task_input(owner['input']['intent']['prompt'].encode(), grant_id, owner['state']['planRevisionID'])
    request = dispatch_request(task); raw = encoded(request)
    return {'schema': 'sol-v11-first-task-preparation', 'executionHost': HOST, 'ownerPreparationSHA256': owner_sha,
            'ownerApprovalSHA256': OWNER_SHA, 'expectedSequence': expected_head,
            'authorizationID': grant_id, 'executionSessionID': observed['executionSessionID'], 'token': TOKEN,
            'task': task, 'dispatchRequest': request, 'requestB64': base64.b64encode(raw).decode(), 'requestSHA256': sha(raw),
            'observationSHA256': sha(observation_raw), 'authority': observed['authority'],
            'operatorSourceSHA256': sha(regular(Path(__file__).resolve())), 'operatorSourcePins': source_pins()}


def main():
    os.umask(0o077)
    initial = argparse.ArgumentParser(add_help=False)
    initial.add_argument('--helper-dir', required=True)
    found, rest = initial.parse_known_args()
    helper = Path(found.helper_dir)
    common, pins = load_common(helper)
    cli = common.parser(__doc__)
    cli.add_argument('mode', choices=('observe', 'prepare', 'inspect', 'apply'))
    cli.add_argument('--owner-preparation', required=True)
    cli.add_argument('--owner-preparation-sha256', required=True)
    cli.add_argument('--observation')
    cli.add_argument('--observation-sha256')
    cli.add_argument('--expected-seq', type=int)
    cli.add_argument('--inspection-sha256')
    cli.add_argument('--result-name', default='execution-observation.json')
    args = common.prepare_args(cli.parse_args(rest))
    need(args.host_root == ROOT and args.case_directory == CASE_DIR, 'Actual pinned host paths required')
    owner = owner_preparation(Path(args.owner_preparation), args.owner_preparation_sha256)
    need(owner['helperPins'] == pins and args.after_seq == owner['state']['catalogAfterSeq'],
         'Qualified source/catalog origin differs')
    payload = observation_payload(owner, args.owner_preparation_sha256)
    source = remote_source()
    if args.mode == 'observe':
        need('/' not in args.result_name and args.result_name not in ('.', '..'), 'Use a new flat observation filename')
        result = common.remote(args, source + 'print(json.dumps(dispatch_observe(), ensure_ascii=False))\n', payload,
                               label='execution-v11-observe', timeout=180)
        destination = args.out / args.result_name
        raw = encoded(result); write_once(destination, raw)
        print(json.dumps({'schema': result['schema'], 'state': result['state'], 'parentHead': result['parentHead'],
                          'childSessionID': result.get('executionSessionID'), 'childHead': result.get('childHead'),
                          'receipt': str(destination), 'receiptSHA256': sha(raw), 'readOnly': True}))
        return
    need(args.expected_seq is not None and args.observation and args.observation_sha256,
         'Actual idle head and observed authorization receipt are required')
    observation_raw = regular(Path(args.observation))
    need(sha(observation_raw) == args.observation_sha256, 'Exact original observation digest required')
    bundle = prepare_dispatch(owner, args.owner_preparation_sha256, observation_raw, args.expected_seq)
    bundle_raw = encoded(bundle); prepared_path = args.out / 'first-task-preparation.json'
    if args.mode == 'prepare':
        write_once(prepared_path, bundle_raw)
        write_once(args.out / 'request.json', base64.b64decode(bundle['requestB64']))
        print(json.dumps({'state': 'prepared-offline', 'path': str(prepared_path), 'sha256': sha(bundle_raw),
                          'authorizationID': bundle['authorizationID'], 'nativeInputSubmitted': False}))
        return
    need(regular(prepared_path) == bundle_raw, 'Prepared first Task changed')
    if args.mode == 'apply':
        inspected_raw = regular(args.out / 'inspection-readback.json'); inspected = json.loads(inspected_raw)
        need(sha(inspected_raw) == args.inspection_sha256 and inspected['state'] == 'inspected'
             and inspected['preparationSHA256'] == sha(bundle_raw)
             and inspected['beforeSequence'] == args.expected_seq, 'Exact matching inspection required')
        marker = args.out / 'apply-attempt.json'
        need(not marker.exists() and not marker.is_symlink(), 'First Task already attempted; observe without resubmitting')
        write_once(marker, encoded({'state': 'attempted', 'preparationSHA256': sha(bundle_raw),
                   'inspectionSHA256': sha(inspected_raw), 'nativeSubmissionOutcome': 'unknown-until-readback'}))
    # Full current C6 checks are safe only in inspect/apply, where the new arm
    # must still be absent. Observation above deliberately omits this state key.
    payload.update(bundle, state=owner['state'], mode=args.mode, preparationSHA256=sha(bundle_raw),
                   inspectionSHA256=args.inspection_sha256)
    result = common.remote(args, source + 'print(json.dumps(dispatch_once(), ensure_ascii=False))\n', payload,
                           label='first-task-v11-' + args.mode, timeout=180)
    destination = args.out / ('inspection-readback.json' if args.mode == 'inspect' else 'first-task-result.json')
    raw = encoded(result); write_once(destination, raw)
    print(json.dumps({'state': result['state'], 'receipt': str(destination), 'receiptSHA256': sha(raw),
                      'postAttempted': result['postAttempted'], 'nativeInputSubmitted': result['nativeInputSubmitted']}))
    if args.mode == 'apply':
        need(result['state'] == 'native-input-admitted', 'Submission uncertain; observe actual history without another POST')


if __name__ == '__main__':
    main()
