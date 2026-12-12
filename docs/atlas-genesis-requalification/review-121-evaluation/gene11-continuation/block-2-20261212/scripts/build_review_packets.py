#!/usr/bin/env python3
"""Freeze literal packets from native reader responses and captured final answers."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
BASE=Path(__file__).resolve().parent
OLD=Path('/workspace/scratch/da364b89d40c/block-2-recovery')
OUT=BASE/'judging'/'packets'
def sha(data):return hashlib.sha256(data).hexdigest()
def fmt(value):return json.dumps(value,ensure_ascii=False,indent=2)
def main():
    OUT.mkdir(parents=True,exist_ok=True)
    public=json.loads((OLD/'frozen/consumer-dispatch-preparation.json').read_text())['cases']
    raw=(OLD/'library/private-opaque/s1-04-oracle-reserved.json').read_bytes()
    assert sha(raw)=='d6966c3eb500b6c2061cef8ced0cb57de3ab253bc1744ee83cf1489f3ad63023'
    oracle={c['id']:c for c in json.loads(raw)['cases']};bodies={};traces={}
    fields=['case','consumer','operation','request_origin','candidate_id','expected_manifest','observed_manifest','observed_evaluation','started_at_utc','completed_at_utc','exit_code','stdout_bytes','stdout_sha256','response_kind','returned_body_bytes','budget','used_after','within_budget','product_tests']
    for case in public:
        cid=case['id'];traces[cid]=[]
        for p in sorted((BASE/'traces'/cid).glob('call-*/stdout.json')):
            response=json.loads(p.read_text());receipt=json.loads((p.parent/'receipt.json').read_text())
            assert sha(p.read_bytes())==receipt['stdout_sha256']
            assert receipt['observed_evaluation']==receipt['expected_evaluation']
            assert receipt['observed_manifest']==receipt['expected_manifest']
            assert receipt['within_budget'] and receipt['exit_code']==0
            item={k:receipt[k] for k in fields}
            item.update(request=json.loads((p.parent/'consumer-request.json').read_text()),call=p.parent.name,original_receipt_sha256=sha((p.parent/'receipt.json').read_bytes()),response_key=response.get('key'))
            if response.get('kind')=='ready':
                key=response['key']
                if key in bodies:assert bodies[key][1]['body']==response['body']
                else:bodies[key]=(p,response)
                item['body_sha256']=sha(response['body'].encode())
            else:item['full_index_or_refusal']=response
            traces[cid].append(item)
    common=['# Shared literal reader evidence\n\nExact body strings from actual native responses and explicitly selected metadata. Full original JSON remains in the trace archive. A consumer may rely only on the keys its own trace shows.\n']
    authority_keys=['kind','current_source_baseline','body_sha256','effective_validity_scope','documentary_review_state','applicable_documentary_criteria','current_semantic_reference_meaning','r3_consolidated_axes_as_record','r3_process_decisions_as_record','operational_status','campaign_status','r3_operational_and_campaign_decision','operational_scope_note','native_admission_status','native_admissions','scope_limit']
    for key,(p,r) in sorted(bodies.items()):
        a=json.loads(r['knowledge']['authority']['basis'])
        m={k:r[k] for k in ['kind','manifest','artifact','result','key','scope','title','layer','need','historical','evaluation']}
        m.update(original_response=str(p.relative_to(BASE)),original_response_sha256=sha(p.read_bytes()),body_sha256=sha(r['body'].encode()),validity=r['knowledge']['validity'],gaps=r['knowledge']['gaps'],selected_authority_fields={k:a[k] for k in authority_keys if k in a})
        common+=['\n## '+key+'\n\nSelected original metadata:\n```json\n'+fmt(m)+'\n```\n\nBEGIN EXACT READER BODY\n',r['body'],'\nEND EXACT READER BODY\n']
    (OUT/'00-reader-evidence.md').write_text(''.join(common))
    completed=[]
    for c in public:
        cid=c['id'];p=BASE/'results'/cid/'answer-original.md'
        if not p.exists():continue
        answer=p.read_bytes()
        packet='# Consumer case '+cid+'\n\n## Frozen original oracle\n```json\n'+fmt(oracle[cid])+'\n```\n\n## Actual trace: exact selected receipt fields\n```json\n'+fmt(traces[cid])+'\n```\n\n## Original final answer\nSHA-256: '+sha(answer)+'; bytes: '+str(len(answer))+'. Visible captured final text; no provider host-byte attestation.\n\nBEGIN EXACT CONSUMER ANSWER\n'+answer.decode()+'\nEND EXACT CONSUMER ANSWER\n'
        process=BASE/'results'/cid/'process-receipt.md'
        if process.exists():packet+='\n## Subsequent original process declaration (not a revised answer)\n\n'+process.read_text()
        (OUT/(cid+'.md')).write_text(packet);completed.append(cid)
    manifest={'schema':'genesis.block2-review-packet-manifest/v1','generated_at_utc':datetime.now(timezone.utc).isoformat(),'state':'FROZEN_COMPLETE' if len(completed)==len(public) else 'PARTIAL_NOT_DISPATCHABLE','oracle_sha256':sha(raw),'required_cases':[c['id'] for c in public],'captured_cases':completed,'reader_body_count':len(bodies),'files':[]}
    for p in sorted(OUT.glob('*.md')):manifest['files'].append({'path':str(p.relative_to(BASE)),'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())})
    (BASE/'judging/packet-manifest.json').write_text(fmt(manifest)+'\n')
    print(fmt({'state':manifest['state'],'captured_cases':len(completed),'bodies':len(bodies),'total_packet_bytes':sum(x['bytes'] for x in manifest['files'])}))
if __name__=='__main__':main()
