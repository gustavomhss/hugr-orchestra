#!/usr/bin/env python3
"""Build private V11 plan inputs from actual permission evidence. No native calls."""
import argparse
import base64
import copy
import hashlib
import json
import os
from pathlib import Path

from v11_plan_support import (SID, PROJECT, HOST, RUNTIME, CASE_HEAD, CASE_TREE, INTENT_SHA,
    V10_INTENT_SHA, HISTORICAL_BINDINGS_SHA, HISTORICAL_STAGE_SHA, HISTORICAL_MAPS,
    MAP_SHA, BOOTSTRAP_SHA, BINDING_SHA, RESTORE_HELPER_SHA, OLD_PLAN, checked_intent,
    checked_delta, transport_binding, need, sha)

SOURCE_PLAN_SHA = 'da560f16351dbdf4c498aa013fe8d55b6741ea57620a1e9afb712e09b94f1287'
AUTHORITY_BINDING_SHA = '67be4d7b392e3402f36405f438a2f203679c5f813d89a265ec467c9db4ef5b11'
READABLE_BINDING_SHA = '661fedcf6567c6e064b4691524e9b80dee19a60820c537f8902750e5b1e89694'
METHOD = 'sol-recovery-20261202-v11'
CARD = 'sol-native-scope-recovery-v11'
LABEL = 'SOL native TUI C7 correction v11 541ca9da'


def regular(path, digest=None):
    path = Path(path)
    need(path.is_absolute() and path.is_file() and not path.is_symlink(), 'Absolute regular input required')
    raw = path.read_bytes()
    if digest:
        need(sha(raw) == digest, 'Pinned input bytes differ: ' + path.name)
    return raw


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def checked_permission(permission_raw):
    permission = json.loads(permission_raw)
    applied = (permission.get('schema') == 'sol-v11-permission-operation' and
               permission.get('state') == 'permissions-confirmed' and permission.get('postAttempted') is True)
    reconciled = (permission.get('schema') == 'sol-v11-permission-reconciliation' and
                  permission.get('state') == 'exact-update-observed' and permission.get('postAttempted') is False and
                  permission.get('automaticRetryPermitted') is False and
                  isinstance(permission.get('originalAttempt'), dict) and
                  isinstance(permission.get('reconciledAt'), str))
    need((applied or reconciled) and permission.get('executionHost') == HOST and permission.get('sessionID') == SID,
         'Actual confirmed or separately reconciled V11 permission application is required')
    need(permission.get('ownerApprovalSHA256') == 'fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6',
         'Explicit owner authorization binding differs')
    event = permission.get('permissionEvent', {})
    need(event.get('seq') == 7494 and isinstance(event.get('id'), str) and event['id'].startswith('evt_') and
         permission.get('after', {}).get('head') == 7494 and permission['after']['currentPlan'] == OLD_PLAN,
         'Actual post-permission boundary differs')
    need(permission.get('requestSHA256') == '0beec4e5844cc8255b8c2c723a3c4c40247651742d522c80343f3633ae1dcecc',
         'Approved permission request differs')
    return permission, event


def prepare_values(source_plan_raw, historical_binding_raw, stage_raw, intent_raw, permission_raw,
                   map_raw, bootstrap_raw, binding_raw, restore_helper_raw, historical_maps):
    need(sha(source_plan_raw) == SOURCE_PLAN_SHA, 'Original V10 plan changed')
    need(sha(historical_binding_raw) == HISTORICAL_BINDINGS_SHA, 'Original historical binding changed')
    checked_intent(intent_raw)
    for raw, digest in ((map_raw, MAP_SHA), (bootstrap_raw, BOOTSTRAP_SHA),
                        (binding_raw, BINDING_SHA), (restore_helper_raw, RESTORE_HELPER_SHA)):
        need(sha(raw) == digest, 'Actual transport proof bytes differ')
    mapping, bootstrap = json.loads(map_raw), json.loads(bootstrap_raw)
    need(mapping['executionHost'] == HOST == bootstrap['executionHost'], 'Current transport host differs')
    permission, event = checked_permission(permission_raw)
    before = json.loads(historical_binding_raw)
    b = copy.deepcopy(before)
    b.update(hostRun=HOST['runID'], hostJob=HOST['jobID'], hostAttempt=HOST['attempt'],
        hostBranch=HOST['branch'], hostSourceCommit=HOST['workflowSource'], transportMapSHA256=MAP_SHA,
        catalogAfterSeq=7494, v11Transport=transport_binding(),
        v11Guard={'sourceSHA256': permission['operatorSourceSHA256'],
                  'preparationSHA256': permission['preparationSHA256']},
        historicalRuntimeDeltaBindingsBase64=base64.b64encode(historical_binding_raw).decode(),
        permissionEventBeforePlan=event, permissionApplicationSHA256=sha(permission_raw),
        permissionObservationKind=permission['schema'])
    need(set(historical_maps) == set(HISTORICAL_MAPS), 'Historical map roster differs')
    b['v11HistoricalMaps'] = {}
    for name, digest in HISTORICAL_MAPS.items():
        need(sha(historical_maps[name]) == digest, 'Historical map bytes changed')
        b['v11HistoricalMaps'][name] = base64.b64encode(historical_maps[name]).decode()
    delta, supplement = checked_delta(stage_raw, b)
    old_plan = json.loads(source_plan_raw)
    need(old_plan['methodVersion'] == 'sol-recovery-20261202-v10' and len(old_plan['constraints']) == 13,
         'Source plan revision or constraint count differs')
    need(old_plan['workflow']['writePaths'] == ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'],
         'Original ordered two write paths differ')
    c7 = intent_raw[4137:5681]
    need(sha(c7) == '7b8eddaaa42b23952640e263b3fb6a0185b83f0522b662281e2775255180bfb5',
         'C7 amendment bytes changed')
    adoption = (
        'Explicit new reviewed round ' + METHOD + ' for the same original SOL campaign. '
        'The owner has authorized the V11 proposal and exactly its three arm-specific permission additions. '
        'The actual permission event ' + event['id'] + ' at sequence7494 follows the preserved V10 terminal7493. '
        'This approval permits preparation; native execution still requires the new complete '
        'plan/CURRENT context, fresh C6, VALID, independent Standard APPROVE, rendered presentation, '
        'delegated first direct owner reply and new native grant. Preserve all prior13 constraints '
        'verbatim as historical provenance; only this additive round resolves its current operational bindings. '
        'Use actual Linux Actions 46870857460/143434617692 attempt2, runtime ' + RUNTIME
        + ', caseHEAD ' + CASE_HEAD + ', tree ' + CASE_TREE + ', original Session ' + SID
        + ', project ' + PROJECT + '. Keep goal, acceptance, fourteen Own units, original admission/upstream '
        'attribution, workflow publication, six parameters and ordered two write paths unchanged. '
        'Preserve V10 arm arm-9c59528e87ffa04cd249a27ec150be3d, its awaiting-human candidate.prepare '
        'disposition, all16files/ledger, exhausted Sprint retry_budget0, current child20, V9child125 '
        'and oldchild38. V10 made no product edits; its escalation is not the earlier V9 C7 diagnostic FAIL. '
        'Do not release, reset, replay or resume V10, reuse its reserved grant, or restore the bootstrap index. '
        'The current Task-pinned index is ' + transport_binding()['preExecutionIndexSHA256'] + '. '
        'The original V9 intent8861c75a0005483c19c362cb9ab5da2c8ca43f48820cb0116cb33e5b9c001146 '
        'and V10 intent' + V10_INTENT_SHA + ' remain historical. The exact new V11 intent is23842UTF-8bytes, '
        'SHA256 ' + INTENT_SHA + '; its5681-byte V10 prefix remains byte-identical. '
        'The new card, VALID, Standard review, presentation, consent and grant must bind this whole intent, '
        'including its literal B/N payload and signed envelope and exact frozen N input. The following '
        'unchanged delivery addendum is part of that intent. Existing B/N remain attributed to their '
        'original runs; no case repin or historical test rerun is requested. C22 remains deferred and C5P2 '
        'cleanup remains open. xAI/grok-4.7 Responses, output32768, votes1, absent variant remain unchanged. '
        'After fresh native authority only, use native relay-arm label ' + LABEL + ', contract retryBudget3 '
        'metadata while published Sprint retry_budget0 remains unchanged. The Task uses exactly six approved '
        'fields and the byte-exact full V11 prompt, without model/governed/task_id. Preserve the existing '
        'explicit delegation to submit literal aprovo only after the verified new matching presentation; '
        'physical user typing must not be claimed. Subsequent actual held candidate, C7 diagnostic, hosted C, '
        'native code review, blocking judge, Relay completion, TUI-only integration and landed Atlas readback '
        'remain mandatory and are not claimed by this preparation.\n\n'
        + c7.decode() + '\n' + intent_raw[5681:].decode() + '\n\n' + supplement)
    plan = copy.deepcopy(old_plan)
    plan['methodVersion'] = METHOD
    plan['constraints'].append({'value': adoption, 'source': 'maestro'})
    need(plan['constraints'][:-1] == old_plan['constraints'], 'Historical plan constraints changed')
    for key in old_plan:
        if key not in ('methodVersion', 'constraints'):
            need(plan[key] == old_plan[key], 'Original plan field changed: ' + key)
    instructions = (
        'Continue original Maestro Session ' + SID + '. Perform only fresh bounded planning; '
        'this is not an owner execution reply. The current pre-admission boundary is7494. '
        'The exact plan below preserves the original constraints and adopts the complete V11 intent '
        + INTENT_SHA + ' with its inline B/N delivery.\n\n'
        'Perform only this ordered native sequence:\n'
        '1. Call maestro_workflows with {"workflow":"894f3fb3-d039-4286-95b0-bc612a133ea1"}. '
        'Require real success for original project, version ccb17349-52dd-41a1-ab0b-a87e673b80c4, unavailable[], '
        'and exactly SOL_BASE_SOURCE_BLOB,SOL_BASE_TEST_BLOB,SOL_GUARD_BASE,SOL_PLAN_HEAD,SOL_PLAN_TREE,SOL_WORKTREE. '
        'Call/success must follow7494 and precede the new plan.\n'
        '2. Call maestro_record_plan_revision with the complete exact JSON below, without summarizing its strings.\n'
        '3. Use actual returned planRevisionID for maestro_record_context; require CURRENT for this exact plan/evidence.\n'
        '4. Return actual planRevisionID,revisionHash,contextRecordID,contextHash and mode; stop. '
        'Operator reads real catalog events.\n'
        'Do not validate, review, present, approve, grant, arm, dispatch, edit product files or mutate old events. '
        'On refusal return the actual refusal and already-created bindings, then stop.\n\n'
        'BEGIN EXACT PLAN INPUT\n' + encoded(plan).decode().rstrip('\n') + '\nEND EXACT PLAN INPUT\n\n')
    return plan, b, delta, instructions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('v10-directory', 'intent', 'permission-result', 'mapping', 'raw-bootstrap',
                 'restoration-binding', 'restore-helper', 'out'):
        parser.add_argument('--' + name, required=True, type=Path)
    args = parser.parse_args(); os.umask(0o077)
    base = args.v10_directory; revision = base / 'native-revision-v10'
    source = regular(revision/'plan-input.json', SOURCE_PLAN_SHA)
    historical_binding = regular(revision/'actual-bindings-before-plan.json', HISTORICAL_BINDINGS_SHA)
    stage = regular(revision/'runtime-delta-stage-readback.json', HISTORICAL_STAGE_SHA)
    maps = {'transport-map.json': regular(base/'transport-map-v10.json'),
            'historical-transport-map-v9.json': regular(base/'recovery-evidence/historical-transport-map-v9.json')}
    plan, bindings, delta, prompt = prepare_values(source, historical_binding, stage,
        regular(args.intent), regular(args.permission_result), regular(args.mapping), regular(args.raw_bootstrap),
        regular(args.restoration_binding), regular(args.restore_helper), maps)
    files = {'plan-input.json': encoded(plan), 'actual-bindings-before-plan.json': encoded(bindings),
        'runtime-delta-binding.json': encoded(delta), 'runtime-delta-stage-readback.json': stage,
        'runtime-authority-binding.json': regular(revision/'runtime-authority-binding.json', AUTHORITY_BINDING_SHA),
        'historical-readable-binding.json': regular(revision/'historical-readable-binding.json', READABLE_BINDING_SHA),
        'maestro-plan-context-prompt.txt': prompt.encode(),
        'maestro-plan-context-request.json': encoded({'prompt': {'text': prompt}, 'delivery': 'queue', 'resume': True})}
    need(args.out.is_absolute() and not args.out.exists() and not args.out.is_symlink(), 'Use a new absolute output directory')
    args.out.mkdir(parents=True, mode=0o700)
    for name, raw in files.items():
        with (args.out/name).open('xb') as output:
            output.write(raw); output.flush(); os.fsync(output.fileno())
    provenance = {'schema': 'sol-plan-preparation-v11', 'status': 'PREPARED_NOT_ADMITTED',
        'executionHost': HOST, 'catalogAfterSeq': 7494, 'intentSHA256': INTENT_SHA,
        'nativeEventsCreated': False, 'testsExecuted': False, 'files': [
        {'file': name, 'bytes': len(raw), 'sha256': sha(raw)} for name, raw in files.items()]}
    with (args.out/'preparation-provenance.json').open('xb') as output: output.write(encoded(provenance))
    print(json.dumps(provenance, ensure_ascii=False))


if __name__ == '__main__':
    main()
