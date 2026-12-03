"""Restore the closed plan as evidence and keep its origin separate from fresh C6."""
import json

import bridge_common_r15 as b

PINS = {
    'preparation': '740042ab370d048e14807120a2b619ec26722a05b4a59bd05e500caf8f2e5ea1',
    'admission': '8ad8615c56181ccbed2e4ad624e9b1aa4ac7d749761bc5c50fef00ac87b29f8b',
    'diagnostic': 'cc2591ec7601d23a3324e7d0d4d6a0edbb69dd4cb4d9816dc4cbf25b205d23c6',
    'observerStderr': '1b258125182048845e418a4936132b7b631415aca676b4644bb85d14d45466d8',
    'receipt': '339a4ef19dbe2fa1f182dad6c94d56497552d662e493e1da0db0f00dfa148634',
    'boundary': '44464c113263f1e3b6e60783690ff70f60fee0693171c185693e6d933e283fb5',
}
PLAN_CALL = 'evt_23a49f379001CgVl5zodtZWUNc'
TERMINAL = 'evt_23a4a8bea001pDxmUd0tNgclcf'
PREFIX_SHA256 = '0d93caeabbaea241e21663ecd18c788494594a8ed4f784dc2132ba7c8a489b40'


def bind_assets(bundle, restoration, no_execution):
    b.need(set(bundle) == set(PINS), 'Complete archived plan, observer refusal and reconciliation required')
    raw = {name: b.unpack(asset) for name, asset in bundle.items()}
    b.need(all(b.sha(data) == PINS[name] for name, data in raw.items()), 'Archived source bytes differ')
    b.need(b'ValueError: Complete native plan input differs' in raw['observerStderr'],
           'Original observer refusal must accompany the reconciliation')
    values = {name: json.loads(data) for name, data in raw.items() if name != 'observerStderr'}
    prep, admission, diagnostic, receipt, boundary = (
        values[name] for name in ('preparation', 'admission', 'diagnostic', 'receipt', 'boundary'))
    b.need(all(value['executionHost'] == b.PLAN_SOURCE_HOST for value in (prep, admission, diagnostic, receipt))
           and boundary['historicalExecutionHost'] == b.PLAN_SOURCE_HOST
           and boundary['historicalClosedCheckpointID'] == b.PLAN_CHECKPOINT_ID,
           'Archived plan and checkpoint must identify the same closed executor')
    b.need(receipt['disposition'] == 'archived-plan-and-current-reconciled-for-evidence'
           and receipt['nativeInputResubmitted'] is False and receipt['nativeRecordsRewritten'] is False
           and receipt['currentExecutionAuthorityCreated'] is False
           and receipt['originalObserverVerdict'] == restoration['originalObserverVerdict']
           and restoration['originalObserverStderrSHA256'] == PINS['observerStderr']
           and restoration['archivedPlanPrefixSHA256'] == PREFIX_SHA256
           and boundary['terminalPrefix'] == restoration['sharedSealedAncestor']
           and boundary['originalFinalCustodyFailureRetained'] is True
           and boundary['reconciliationSHA256'] == PINS['receipt'],
           'Reconciliation must preserve both original refusals and create no authority')
    b.need(admission['httpStatus'] == 200 and admission['state'] == 'admitted'
           and admission['preparationSHA256'] == PINS['preparation']
           and admission['requestSHA256'] == prep['request']['sha256']
           and admission['inputSHA256'] == receipt['originalExpectedInputSHA256'],
           'Original one-shot plan input admission differs')
    rows = diagnostic['events']
    b.need(diagnostic['readOnly'] is True and diagnostic['nativeInputSubmittedByReadback'] is False
           and diagnostic['afterSequence'] == b.CATALOG_BASELINE
           and diagnostic['parentHead'] == b.PLAN_BASELINE
           and [event['seq'] for event in rows] == list(range(b.CATALOG_BASELINE + 1, b.PLAN_BASELINE + 1)),
           'Complete archived plan event window required')
    by_seq = {event['seq']: event for event in rows}
    actual = json.loads(by_seq[7731]['rawData'])['input']
    b.need(by_seq[7731]['id'] == PLAN_CALL
           and by_seq[7734]['id'] == b.SOURCE_PLAN_ID
           and by_seq[7747]['id'] == b.SOURCE_CONTEXT_ID
           and by_seq[7756]['id'] == TERMINAL
           and b.sha(b.encoded(actual)) == receipt['actualNativeInputSHA256'],
           'Archived native input, plan or CURRENT differs')
    events = [{'id': row['id'], 'seq': row['seq'], 'type': row['type'], 'data': json.loads(row['rawData'])}
              for row in rows]
    no_execution(events)
    b.need(events[-1]['type'] == 'session.next.step.ended.2' and events[-1]['data']['finish'] == 'stop',
           'Original plan turn did not finish at its archived terminal boundary')
    return dict(values, actualInput=actual, events=events, observerStderrSHA256=PINS['observerStderr'])


def observation(archive):
    return {'schema': 'sol-restored-native-plan-evidence-7756',
            'executionHost': dict(b.PLAN_SOURCE_HOST), 'checkpointID': b.PLAN_CHECKPOINT_ID,
            'parentHead': b.PLAN_BASELINE, 'eventPrefix': archive['boundary']['terminalPrefix'],
            'events': archive['events'], 'nativeInputSubmitted': False,
            'reconciliationSHA256': PINS['receipt'], 'observerStderrSHA256': PINS['observerStderr'],
            'executionAuthorityCreated': False}


def c6_bindings(prepared, observed, bound):
    b.need(prepared['phase'] == 'plan' and prepared['planCurrentOrigin'] == b.PLAN_SOURCE_HOST
           and prepared['input'] == bound['archivedPlan']['actualInput']
           and observed == observation(bound['archivedPlan'])
           and prepared['executionHost'] == bound['restoration']['executionHost'],
           'Match the original plan and CURRENT to the actual successor restoration first')
    bindings = bound['archivedPlan']['receipt']['planBindings']
    return dict(bindings, hostRun=prepared['executionHost']['runID'],
                hostJob=prepared['executionHost']['jobID'], hostAttempt=prepared['executionHost']['attempt'])
