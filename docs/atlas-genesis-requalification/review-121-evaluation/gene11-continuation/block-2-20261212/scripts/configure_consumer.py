#!/usr/bin/env python3
"""Freeze one real consumer handle and the existing bounded Atlas bridge settings."""
import argparse
import hashlib
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent
FROZEN = Path('/workspace/scratch/da364b89d40c/block-2-recovery/frozen')
ROOT = Path('/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation')
RUNTIME = Path('/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed')

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('case')
    parser.add_argument('handle')
    args=parser.parse_args()
    state=json.loads((FROZEN/'block1-execution-state.json').read_text())
    result=json.loads((BASE/'restoration-operations/admit-restore-01/stdout-original.json').read_text())
    assert result['emission']['ok'] is True and result['emission']['data']['emitted'] is True
    manifest=state['ownership_manifest']
    assert result['ownership']==manifest
    plan=json.loads((FROZEN/'evaluation-plan.json').read_text())
    case=next(c for c in json.loads((FROZEN/'consumer-dispatch-preparation.json').read_text())['cases'] if c['id']==args.case)
    assert args.case in plan['consumer_ids'] and args.handle.startswith('/root/')
    candidate=json.loads((BASE/'restored-prepared.json').read_text())['candidate']
    # Exact label shape from the pinned ownershipEvaluationLabel implementation.
    evaluation={**candidate['evaluation'],'evaluationCandidate':state['candidate_id'],'generation':state['generation'],'manifest':manifest}
    settings={'schema':'genesis.consumer-bridge-settings/v1','runtime':str(RUNTIME/'bin/bun'),'runtime_sha256':sha(RUNTIME/'bin/bun'),'entrypoint':str(RUNTIME/'modules/atlas/scripts/genesis-evaluation.ts'),'entrypoint_sha256':sha(RUNTIME/'modules/atlas/scripts/genesis-evaluation.ts'),'execution_cwd':str(RUNTIME/'modules/atlas'),'carrier':str(ROOT),'output_directory':str(BASE/'traces'),'scope':'orchestra.s1','operator_actor':'/root','candidate_id':state['candidate_id'],'manifest':manifest,'evaluation':evaluation,'cases':[{'id':args.case,'consumer':args.handle,'mode':plan['consumer_modes'][args.case],'budget':case['limits']}]}
    directory=BASE/'consumer-settings';directory.mkdir(exist_ok=True)
    settings_path=directory/(args.case+'.json')
    with settings_path.open('x') as f:f.write(json.dumps(settings,ensure_ascii=False,indent=2)+'\n')
    policy=json.loads((ROOT/'.atlas/evaluation-policy.json').read_text())
    assert policy['evaluationCandidate']==state['candidate_id'] and policy['generation']==state['generation']
    policy['operations']=['index','read'];policy['consumer']={'id':args.case,'mode':plan['consumer_modes'][args.case]}
    (ROOT/'.atlas/evaluation-policy.json').write_text(json.dumps(policy,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'case':args.case,'consumer':args.handle,'settings':str(settings_path),'settings_sha256':sha(settings_path),'budget':case['limits']}))

if __name__=='__main__':main()
