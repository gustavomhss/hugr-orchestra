#!/usr/bin/env python3
"""Bind observed native plan/CURRENT/catalog records; never create native IDs."""
import argparse
import copy
import json
import os
import re
from pathlib import Path
from v11_plan_support import SID, PROJECT, HOST, RUNTIME, CASE_HEAD, OLD_PLAN, checked_current_bindings, need, sha


def unique(items, message):
    need(len(items) == 1, message)
    return items[0]


def bind_values(before, prepared, observation):
    checked_current_bindings(before)
    need(before['catalogAfterSeq'] == 7494 and prepared['methodVersion'] == 'sol-recovery-20261202-v11',
         'Wrong V11 preparation boundary')
    need(tuple(observation.get(k) for k in ('runID', 'jobID', 'attempt')) ==
         tuple(HOST[k] for k in ('runID', 'jobID', 'attempt')) and observation.get('runtimeRevision') == RUNTIME,
         'Observation belongs to a different host/runtime')
    need(observation.get('active') == {} and observation.get('pendingInputs') == 0, 'Native plan turn is not idle')
    events = observation['events']
    need(events and [e['seq'] for e in events] == list(range(7495, observation['parentHead'] + 1)) and
         len({e['id'] for e in events}) == len(events), 'Incomplete or duplicate native event window')
    plan = unique([e for e in events if e['type'] == 'maestro.plan_revision.recorded.3'], 'Need one actual new plan')
    context = unique([e for e in events if e['type'] == 'maestro.context.recorded.2'], 'Need one actual new context')
    call = unique([e for e in events if e['type'] == 'session.next.tool.called.1' and
                   e['data'].get('tool') == 'maestro_record_plan_revision'], 'Need one exact plan tool call')
    need(call['data'].get('input') == prepared, 'Actual recorded plan call differs from complete prepared input')
    p, c = plan['data'], context['data']
    need(plan['id'] == p['id'] != OLD_PLAN and p['sessionID'] == SID and
         re.fullmatch('evt_maestro_plan_revision_[a-f0-9]{64}', plan['id']) and
         p['revisionHash'] == plan['id'].removeprefix('evt_maestro_plan_revision_'), 'Actual plan identity differs')
    for key in ('admissionMessageID', 'methodVersion', 'goal', 'acceptance', 'scope', 'constraints',
                'reviewRequirement', 'assumptions', 'risks'):
        need(p[key] == prepared[key], 'Native plan data differs: ' + key)
    upstream = {**prepared['upstream'], 'schema': 'maestro-upstream-attribution-v1', 'projectID': PROJECT,
                'memberID': 'archie', 'profile': 'upstream', 'parentSessionID': SID}
    need(p['grounding']['units'] == prepared['units'] and p['upstreamAttribution'] == upstream,
         'Native Own units/upstream attribution differ')
    workflow = p['workflowBinding']
    need(workflow['publication']['projectID'] == PROJECT and
         workflow['publication']['documentID'] == prepared['workflow']['documentID'] and
         workflow['publication']['activeVersionID'] == 'ccb17349-52dd-41a1-ab0b-a87e673b80c4' and
         workflow['parameters'] == prepared['workflow']['parameters'] and
         workflow['writePaths'] == prepared['workflow']['writePaths'], 'Native workflow binding differs')
    need(c['id'] == context['id'] and c['sessionID'] == SID and c['projectID'] == PROJECT and
         c['planRevisionID'] == plan['id'] and c['planRevisionHash'] == p['revisionHash'] and
         c['status'] == 'CURRENT' and c['mode'] == 'GROUNDED' and c['headSHA'] == CASE_HEAD and
         c['directory'] == '/home/runner/work/hugr-orchestra/hugr-orchestra' and
         re.fullmatch('evt_maestro_context_[a-f0-9]{64}', context['id']) and
         re.fullmatch('[a-f0-9]{64}', c['contextHash']), 'Actual CURRENT grounded context differs')
    catalog = unique([e for e in events if e['type'] == 'session.next.tool.called.1' and
                      e['data'].get('tool') == 'maestro_workflows'], 'Need one fresh native catalog call')
    need(catalog['data']['input'] == {'workflow': prepared['workflow']['documentID']}, 'Catalog input differs')
    outcomes = [e for e in events if e['data'].get('callID') == catalog['data']['callID'] and
                e['type'] in ('session.next.tool.success.1', 'session.next.tool.failed.1', 'session.next.tool.failure.1')]
    success = unique(outcomes, 'Ambiguous native catalog outcome')
    need(success['type'] == 'session.next.tool.success.1' and
         7494 < catalog['seq'] < success['seq'] < call['seq'] < plan['seq'] < context['seq'],
         'Catalog, plan and CURRENT event ordering differs')
    need(not any(e['type'].startswith(('maestro.validation.', 'maestro.review.', 'maestro.approval.',
                                      'maestro.authorization.', 'maestro.dispatch.')) for e in events),
         'Planning turn unexpectedly created later authority or dispatch')
    result = copy.deepcopy(before)
    result.update(planRevisionID=plan['id'], revisionHash=p['revisionHash'], contextRecordID=context['id'],
                  contextHash=c['contextHash'], catalogCallEventID=catalog['id'],
                  catalogSuccessEventID=success['id'], nativePlanSequence=plan['seq'],
                  nativeContextSequence=context['seq'], observedPlanTurnHead=observation['parentHead'])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('before', 'plan-input', 'observation', 'out'):
        parser.add_argument('--' + name, required=True, type=Path)
    args = parser.parse_args(); os.umask(0o077)
    raws = []
    for path in (args.before, args.plan_input, args.observation):
        need(path.is_absolute() and path.is_file() and not path.is_symlink(), 'Regular absolute input required')
        raws.append(path.read_bytes())
    result = bind_values(*(json.loads(raw) for raw in raws))
    result['nativeObservationSHA256'] = sha(raws[2])
    need(args.out.is_absolute() and not args.out.exists(), 'Use a new absolute binding file')
    with args.out.open('x') as output:
        json.dump(result, output, ensure_ascii=False, indent=2); output.write('\n'); output.flush(); os.fsync(output.fileno())
    print(json.dumps({k: result[k] for k in ('planRevisionID', 'contextRecordID', 'contextHash',
                                            'catalogCallEventID', 'observedPlanTurnHead')}))


if __name__ == '__main__':
    main()
