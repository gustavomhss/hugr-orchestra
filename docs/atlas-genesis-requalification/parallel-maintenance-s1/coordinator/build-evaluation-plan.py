#!/usr/bin/env python3
"""Materialize the next finite evaluation plan from actual native preparation."""
from pathlib import Path
import argparse, copy, hashlib, json, shutil

BASE=Path('/workspace/scratch/0aad3fcda615/genesis-parallel')
OLD=Path('/workspace/scratch/0aad3fcda615/genesis-block2/repairs/candidate-02-evaluation')
UNIT=Path('/tmp/genesis-current-unit-0aad3fcda615')
PREFIX='evaluation-plan-stage2'
PACKAGE='genesis-stage2/native-package-domains-v1.json'
sha=lambda raw:hashlib.sha256(raw).hexdigest()
encode=lambda value:(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
def refpath(ref):
    # NativeReference.commit is provenance; the adapter reads the captured
    # bytes at ref.path. Historical archival input keys are separate.
    return ref['payload_path'] if 'payload_path' in ref else ref['path']

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--prepared',type=Path,required=True)
    ap.add_argument('--operation',type=Path,required=True)
    a=ap.parse_args()
    prepared_raw=a.prepared.read_bytes();prepared=json.loads(prepared_raw)
    receipt_raw=(a.operation/'receipt.json').read_bytes();receipt=json.loads(receipt_raw)
    stdout=(a.operation/'stdout-original.json').read_bytes()
    assert receipt['actor']=='/root' and receipt['operation']=='prepare' and receipt['phase']=='native'
    assert receipt['exit_code']==0 and receipt['automatic_retry'] is False
    assert sha(stdout)==receipt['stdout_sha256'] and json.loads(stdout)==prepared
    assert receipt['stderr_bytes']==0 and prepared['schema']=='genesis-native-prepared/v1'
    candidate=prepared['candidate'];assert candidate['repo_root']==str(UNIT/'source')
    assert candidate['source_revision']==candidate['observed_head']=='96f273df8a5896e6aef0343b60d5a424ba5e2f66'
    assert candidate['transport']['path']==PACKAGE
    release=json.loads((BASE/'coordinator/documentary-release.json').read_text())
    assert release['state']=='PAIRED_DOCUMENTARY_PASS' and release['predecessor_body_sha256']=='2cd8f486b5cd8bde088e92a5cd252eed45d88a281819eef8c8aac8495e4e3832'
    assert release['reviewers']==['/root/genesis_parallel_j1','/root/genesis_parallel_j2']
    source=UNIT/'source';root=UNIT/'baseline';assert not root.exists()
    package=json.loads((source/PACKAGE).read_text())
    assert next(e for e in package['artifacts'] if e['key']=='s1.subslice04.domains')['body']['sha256']==release['body_sha256']
    assert sha((source/PACKAGE).read_bytes())==candidate['transport']['sha256']
    assert len(candidate['entries'])==len(package['artifacts'])==10
    shutil.copytree(source,root,ignore=lambda path,names:['.atlas'] if Path(path)==source and '.atlas' in names else [],symlinks=True)
    assert not (root/'.atlas').exists()
    payloads={}
    def payload(name,raw):
        rel=f'{PREFIX}/{name}';assert not (root/rel).exists();payloads[rel]=raw
        return {'payload_path':rel,'sha256':sha(raw)}
    def preserve(ref):
        path=refpath(ref);dest=root/path
        if dest.exists():assert sha(dest.read_bytes())==ref['sha256']
        else:
            raw=(OLD/path).read_bytes();assert sha(raw)==ref['sha256'];dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw)
        return ref
    oldplan_raw=(OLD/'evaluation-plan-correction-02/plan.json').read_bytes();oldplan=json.loads(oldplan_raw)
    oldob_raw=(OLD/refpath(oldplan['obligations'])).read_bytes();oldob=json.loads(oldob_raw)
    assert sha(oldob_raw)==oldplan['obligations']['sha256']
    assert candidate['criteria']==oldob['criteria'] and candidate['contract']==oldob['original_contract']
    for ref in oldob['normative_refs']+oldob['oracle_refs']:preserve(ref)
    newprepared_ref=payload('native-prepared.json',prepared_raw)
    operation_ref=payload('native-prepare-receipt.json',receipt_raw)
    payload('native-prepare-stdout.json',stdout)
    oldplan_ref=payload('predecessors/correction-02-plan.json',oldplan_raw)
    oldob_ref=payload('predecessors/correction-02-obligations.json',oldob_raw)
    oldprepared_path=BASE.parent/'genesis-block2/repairs/successor-evaluation-02/prepared.json'
    oldprepared_raw=oldprepared_path.read_bytes();oldprepared=json.loads(oldprepared_raw)
    oldprepared_ref=payload('predecessors/correction-02-prepared.json',oldprepared_raw)
    controls_raw=(BASE/'coordinator/maintenance-case-plan.json').read_bytes();controls=json.loads(controls_raw)
    assert controls['source_root']==str(source) and controls['evaluation_root']==str(root)
    controls_ref=payload('maintenance-case-plan.json',controls_raw)
    expected_inputs_ref=payload('maintenance-expected-inputs.json',(BASE/'coordinator/maintenance-expected-inputs.json').read_bytes())
    original_public_raw=(BASE/'s1/first-unit/original/public-contract.json').read_bytes();original_public=json.loads(original_public_raw)
    original_public_ref=payload('api-production-contract-original.json',original_public_raw)
    original_d10=next(case for case in original_public['public_cases'] if case['id']=='S1-04-D10')
    d10=next(case for case in controls['consumer_cases'] if case['id']=='S1-04-D10')
    assert original_d10['question']==d10['question'] and original_d10['limits']=={'index_calls':2,'read_calls':3,'body_bytes':100000}
    selected_ref=payload('selected-original-d10.json',encode({'schema':'genesis.original-case-selection/v1','original_public_ref':original_public_ref,'case':original_d10,'selection_only':True}))
    custody_ref=payload('oracle-custody.json',(BASE/'coordinator/oracle-custody.json').read_bytes())
    release_ref=payload('documentary-release.json',(BASE/'coordinator/documentary-release.json').read_bytes())
    prior_entries={e['key']:e for e in oldprepared['candidate']['entries']}
    current_entries={e['key']:e for e in candidate['entries']}
    for key,prior in prior_entries.items():
        now=current_entries[key]
        assert now['artifact']['result']==prior['artifact']['result']
        for name in ['inputs','dependencies','inputs_id']:assert now[name]==prior[name],(key,name)
        for name in ['key','scope','title','layer','need','navigation']:assert now['artifact'][name]==prior['artifact'][name]
    preservation={'schema':'genesis.stage2-preservation/v1','relationship':'NEW_SEPARATELY_GOVERNED_CUMULATIVE_EVALUATION_UNIT','old_prepared_ref':oldprepared_ref,'old_plan_ref':oldplan_ref,'old_obligations_ref':oldob_ref,'old_candidate':oldprepared['candidate_id'],'actual_new_native_candidate':prepared['candidate_id'],'unchanged_predecessor_entries':list(prior_entries),'added_entry':'s1.subslice04.domains','body_and_complete_result_id_equality_verified':True,'old_native_calls':{'historical':40,'corrective':21,'reset_or_replay':False},'limits':'Preservation of the old nine and new bounded Domains content do not close remaining API layers, S1 population or campaign duties.'}
    preservation_ref=payload('predecessor-preservation.json',encode(preservation))
    obligations=copy.deepcopy(oldob);obligations['original_candidate']=prepared['candidate_id'];obligations['original_contract']=candidate['contract']
    obligations['normative_refs'] += [operation_ref,controls_ref,expected_inputs_ref,original_public_ref,selected_ref,custody_ref,release_ref,preservation_ref]
    assert obligations['status']=='PENDING_FINAL_EVIDENCE'
    obligations_ref=payload('obligations.json',encode(obligations))
    entries=copy.deepcopy(oldplan['entries'])
    for e in entries:
        for ref in e['semantic_refs']:preserve(ref)
    domains=next(e for e in package['artifacts'] if e['key']=='s1.subslice04.domains')
    assert domains['validity']=='supported' and len(domains['semantic_review_refs'])==2
    for ref in domains['semantic_review_refs']:assert sha((root/refpath(ref)).read_bytes())==ref['sha256']
    entries.append({'key':domains['key'],'semantic_refs':domains['semantic_review_refs'],'applicability':'Two actual current source-documentary reviews for exact body '+domains['body']['sha256']+'; 21 local documentary criteria only. Three exact required predecessor results preserved. Admission, consumers, current maintenance and final AC duties remain separate.','limits':json.dumps({'gaps':domains['gaps'],'phase':'evaluation only','global_acceptance':False},ensure_ascii=False)})
    for path,expected in oldplan['implementation'].items():
        dest=root/path
        if not dest.exists():
            raw=(OLD/path).read_bytes();assert sha(raw)==expected
            dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw)
        assert sha(dest.read_bytes())==expected
    cases=controls['consumer_cases'];ids=[case['id'] for case in cases];assert len(ids)==len(set(ids))
    plan={'schema':'genesis-evaluation-plan/v1','package_path':PACKAGE,'original_prepared':newprepared_ref,'obligations':obligations_ref,'entries':entries,'consumer_ids':ids,'consumer_modes':{case['id']:case['mode'] for case in cases},'read_limits':{'routine':{'index_calls':2,'read_calls':3,'body_bytes_total':30000},'deep':{'index_calls':2,'read_calls':3,'body_bytes_total':100000}},'maintenance':{'state':'NOT_EXECUTED','operations_requested_by_this_plan':[c['id'] for c in controls['controls']],'control_plan_ref':controls_ref,'original_public_contract_ref':original_public_ref,'selected_cases_ref':selected_ref,'predecessor_preservation_ref':preservation_ref,'authorization':'User-authorized parallel maintenance and remaining API/S1 work. Exact policy and new paired admission decisions are still required; plan itself grants no authority.','source_mutation_scope':'Isolated disposable current-unit control copies only; exact bounded changes in control plan.','read_budget_reset_authorized':False,'automatic_promotion':False,'production_activation':False,'remaining_duties':preservation['limits']},'implementation':copy.deepcopy(oldplan['implementation']),'isolation':{'root':str(root),'original_root':str(source)}}
    plan_raw=encode(plan);payload('plan.json',plan_raw)
    for rel,raw in payloads.items():
        dest=root/rel;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(raw)
    record={'schema':'genesis.stage2-plan-inputs/v1','state':'FROZEN_INPUTS_EVALUATION_NOT_PREPARED','native_candidate':prepared['candidate_id'],'source_root':str(source),'evaluation_root':str(root),'plan_path':f'{PREFIX}/plan.json','plan_sha256':sha(plan_raw),'entries':len(entries),'consumer_ids':ids,'preserved_nine_results':True,'native_operations_executed_by_builder':0,'files':[{'path':rel,'bytes':len(raw),'sha256':sha(raw)} for rel,raw in payloads.items()]}
    recordpath=BASE/'coordinator/evaluation-plan-inputs.json';assert not recordpath.exists();recordpath.write_bytes(encode(record))
    print(json.dumps({k:record[k] for k in ['state','native_candidate','plan_path','plan_sha256','entries','consumer_ids']}))

if __name__=='__main__':main()
