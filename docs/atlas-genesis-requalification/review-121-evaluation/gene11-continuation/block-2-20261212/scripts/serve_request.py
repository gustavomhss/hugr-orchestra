#!/usr/bin/env python3
"""Relay exactly one independent consumer request through the frozen Atlas bridge."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

BASE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation')
BRIDGE=Path('/workspace/scratch/da364b89d40c/block-2-recovery/frozen/query-atlas.py')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('case');p.add_argument('request')
    args=p.parse_args();request=json.loads(args.request)
    settings_path=BASE/'consumer-settings'/(args.case+'.json')
    settings=json.loads(settings_path.read_text());case=settings['cases'][0]
    assert case['id']==args.case
    policy_path=ROOT/'.atlas/evaluation-policy.json';policy=json.loads(policy_path.read_text())
    assert policy['evaluationCandidate']==settings['candidate_id']
    assert all(policy[k]==settings['evaluation'][k] for k in ['evaluationPlan','obligationSet','generation'])
    policy['operations']=['index','read'];policy['consumer']={'id':case['id'],'mode':case['mode']}
    policy_path.write_text(json.dumps(policy,ensure_ascii=False,indent=2)+'\n')
    proc=subprocess.run([sys.executable,str(BRIDGE),'--settings',str(settings_path),'--case',args.case,'--request',args.request],capture_output=True)
    output=BASE/'relay-results'/args.case;output.mkdir(parents=True,exist_ok=True)
    calls=sorted((BASE/'traces'/args.case).glob('call-*'))
    target=output/(calls[-1].name if calls else 'preflight-failure')
    target.mkdir(exist_ok=False)
    (target/'bridge-stdout.json').write_bytes(proc.stdout);(target/'bridge-stderr.txt').write_bytes(proc.stderr)
    if proc.stdout:
        result=json.loads(proc.stdout)
        print(json.dumps({'case':args.case,'call':calls[-1].name if calls else None,'response_kind':result['receipt']['response_kind'],'exit_code':result['receipt']['exit_code'],'body_bytes':result['receipt']['returned_body_bytes'],'used_after':result['receipt']['used_after'],'within_budget':result['receipt']['within_budget'],'raw_response':str(calls[-1]/'stdout.json'),'receipt':str(calls[-1]/'receipt.json')}))
    sys.stderr.buffer.write(proc.stderr)
    raise SystemExit(proc.returncode)

if __name__=='__main__':main()
