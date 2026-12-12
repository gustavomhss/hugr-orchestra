#!/usr/bin/env python3
"""Account for captured native operations and consumer outputs; never run product code."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json

BASE = Path(__file__).resolve().parent
FROZEN = Path('/workspace/scratch/da364b89d40c/block-2-recovery/frozen')

def sha(data):
    return hashlib.sha256(data).hexdigest()

def main():
    cases = json.loads((FROZEN/'consumer-dispatch-preparation.json').read_text())['cases']
    rows = []
    errors = []
    for case in cases:
        cid = case['id']
        row = {'case':cid, 'public_case':case, 'state':'NOT_DISPATCHED', 'calls':[]}
        sp = BASE/'consumer-settings'/f'{cid}.json'
        if sp.exists():
            settings = json.loads(sp.read_text())
            row.update(state='DISPATCHED', consumer=settings['cases'][0]['consumer'], settings_sha256=sha(sp.read_bytes()))
            used = {'index_calls':0, 'read_calls':0, 'body_bytes':0}
            for call in sorted((BASE/'traces'/cid).glob('call-*')):
                rp = call/'receipt.json'
                if not rp.exists():
                    row['calls'].append({'call':call.name,'state':'INCOMPLETE'})
                    continue
                receipt = json.loads(rp.read_text())
                stdout = (call/'stdout.json').read_bytes()
                stderr = (call/'stderr.txt').read_bytes()
                for ok, label in [(sha(stdout)==receipt['stdout_sha256'],'stdout hash'), (sha(stderr)==receipt['stderr_sha256'],'stderr hash'), (receipt['settings_sha256']==row['settings_sha256'],'settings hash'), (receipt['consumer']==row['consumer'],'consumer handle'), (receipt['candidate_id']==settings['candidate_id'],'candidate'), (receipt['expected_evaluation']==settings['evaluation'],'expected evaluation')]:
                    if not ok: errors.append(f'{cid}/{call.name}: {label} mismatch')
                request = json.loads((call/'consumer-request.json').read_text())
                used[receipt['operation']+'_calls'] += 1
                used['body_bytes'] += receipt['returned_body_bytes']
                if used != receipt['used_after']: errors.append(f'{cid}/{call.name}: cumulative budget mismatch')
                response = json.loads(stdout)
                body = response.get('body','')
                body_hash = sha(body.encode('utf-8')) if isinstance(body,str) else None
                row['calls'].append({'call':call.name,'request':request,'response_kind':receipt['response_kind'],'exit_code':receipt['exit_code'],'returned_body_bytes':receipt['returned_body_bytes'],'body_sha256':body_hash,'stdout_bytes':len(stdout),'stdout_sha256':sha(stdout),'receipt_sha256':sha(rp.read_bytes()),'within_budget':receipt['within_budget'],'observed_manifest':receipt['observed_manifest'],'observed_evaluation':receipt['observed_evaluation']})
            row['used_after'] = used
            if row['calls']: row['state']='NATIVE_QUERIES_EXECUTED'
        answer = BASE/'results'/cid/'answer-original.md'
        if answer.exists():
            row['state']='ANSWER_CAPTURED_AWAITING_PAIRED_REVIEW'
            row['answer']={'path':str(answer.relative_to(BASE)), 'bytes':answer.stat().st_size,'sha256':sha(answer.read_bytes()),'capture':'Visible final-answer text, newline-terminated UTF-8; not provider host-byte attestation'}
        rows.append(row)
    result={'schema':'genesis.block2-observed-progress/v1','recorded_at_utc':datetime.now(timezone.utc).isoformat(),'dispatched':sum(r['state']!='NOT_DISPATCHED' for r in rows),'answers_captured':sum('answer' in r for r in rows),'planned_cases':len(cases),'native_calls':sum(len(r['calls']) for r in rows),'mechanical_integrity_errors':errors,'product_tests':'NOT_RUN','paired_review':'NOT_INFERRED_FROM_MECHANICAL_CHECKS','cases':rows}
    (BASE/'observed-progress.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({k:v for k,v in result.items() if k!='cases'},ensure_ascii=False))

if __name__=='__main__':main()
