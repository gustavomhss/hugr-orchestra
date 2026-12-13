#!/usr/bin/env python3
"""Extract a bounded, attributed admission packet from actual immutable objects."""
from pathlib import Path
import copy, hashlib, json

BASE=Path('/workspace/scratch/0aad3fcda615/genesis-parallel')
COORD=BASE/'coordinator'
OLD=Path('/workspace/scratch/0aad3fcda615/genesis-block2/repairs')
RUNTIME=Path('/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed')
ROOT=Path('/tmp/genesis-current-unit-0aad3fcda615/baseline')
OUT=COORD/'admission-01'
sha=lambda b:hashlib.sha256(b).hexdigest()
encode=lambda v:(json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
def cas(h): return json.loads((ROOT/'.atlas/cas'/h[:2]/h).read_bytes())
def refpath(r):return r.get('payload_path',r.get('path'))
def block(v):return '\n```json\n'+json.dumps(v,ensure_ascii=False,indent=2)+'\n```\n'

def main():
    assert not OUT.exists();OUT.mkdir()
    raw=(COORD/'evaluation-01/prepared.json').read_bytes();prepared=json.loads(raw);c=prepared['candidate']
    v1=json.loads((COORD/'native-01/prepared.json').read_text())
    old=json.loads((OLD/'successor-evaluation-02/prepared.json').read_text())
    oldplan=json.loads((OLD/'candidate-02-evaluation/evaluation-plan-correction-02/plan.json').read_text())
    plan_raw=(ROOT/c['plan_path']).read_bytes();plan=json.loads(plan_raw)
    package=json.loads((ROOT/c['transport']['path']).read_bytes())
    generation=json.loads((COORD/'generation-01.json').read_text())
    assert generation['candidate_id']==prepared['candidate_id']
    assert c['runtime_identity']==old['candidate']['runtime_identity']
    assert c['implementation']==old['candidate']['implementation']
    obs={i['key']:i for i in c['observations']}
    oldnative=json.loads((OLD/'successor-native-02/prepared.json').read_text())
    oldobs={i['key']:i for i in oldnative['candidate']['observations']}
    assert all(k in obs and obs[k]['version']==v['version'] for k,v in oldobs.items())
    for k,v in oldobs.items():
        if 'sha256' in v:assert sha((ROOT/k.removeprefix('file:')).read_bytes())==v['sha256']
    oldevalobs={i['key']:i for i in old['candidate']['observations']}
    replaced_plan_controls=[k for k in oldevalobs if k not in obs]
    for a,b in zip(plan['entries'][:9],oldplan['entries'],strict=True):assert a==b
    by_key={a['key']:a for a in package['artifacts']}
    proofs=[];tuples=[];semantic=[]
    for e in c['entries']:
        a=by_key[e['key']];result=cas(e['artifact']['result']);body=cas(result['body']);rawbody=bytes(body['bytes'])
        assert len(rawbody)==a['body']['byte_length'] and sha(rawbody)==a['body']['sha256']
        for k in ['authority','validity','gaps','evidence']:assert result[k]==a[k]
        for k in ['key','scope','title','layer','need','navigation']:assert e['artifact'][k]==a[k]
        assert e['dependencies']==[{'key':d['key'],'result':next(x for x in c['entries'] if x['key']==d['key'])['artifact']['result']} for d in a['build_dependencies']]
        for r in [a['recipe_ref'],a['producer_request_ref'],a['producer_response_ref'],*a['semantic_review_refs']]:assert sha((ROOT/refpath(r)).read_bytes())==r['sha256']
        if e['key']!='s1.subslice04.domains':
            previous=next(x for x in old['candidate']['entries'] if x['key']==e['key'])
            for k in ['artifact','inputs','dependencies','inputs_id','semanticEvidence']:assert e[k]==previous[k]
        tuples.append({'key':e['key'],'contract':e['contract'],'result':e['artifact']['result'],'inputs':e['inputs_id']})
        proofs.append({'key':e['key'],'body_bytes':len(rawbody),'body_sha256':sha(rawbody),'input_count':len(e['inputs']),'source_occurrences':len(a['source_refs']),'build_dependencies':e['dependencies'],'navigation':a['navigation'],'complete_result_metadata_equals_transport':True,'predecessor_equal':e['key']!='s1.subslice04.domains'})
        pe=next(x for x in plan['entries'] if x['key']==e['key'])
        semantic.append({'key':e['key'],'semantic_refs':pe['semantic_refs'],'semanticEvidence':e['semanticEvidence'],'exact_plan_entry_sha256':sha(encode(pe)),
            'applicability':pe['applicability'] if len(pe['applicability'])<1500 else 'Exact unchanged predecessor plan row. Bounded source-documentary support for 21 named documentary criteria; actual source scope/temporal limits and original decisions remain attributed in the immutable predecessor. The entire original row is retained without edits and its digest is above.',
            'current_full_result_gaps':a['gaps'],'authority_scope':a['authority']['scope'],'authority_basis_utf8_sha256':sha(a['authority']['basis'].encode()),
            'limits':'Native admission only; all original 51 final duties remain pending. Historical evidence is not a new vote, authentication or a production/consumer/maintenance PASS.'})
    obligation=cas(c['evaluation']['obligationSet']);oldob=json.loads((ROOT/refpath(plan['obligations'])).read_bytes())
    assert oldob['status']=='PENDING_FINAL_EVIDENCE' and len(oldob['criteria'])==51
    for phase in ['native','evaluation']:
        d=COORD/f'{phase}-01';r=json.loads((d/'operation/receipt.json').read_text())
        assert r['exit_code']==0 and r['stderr_bytes']==0 and json.loads((d/'operation/stdout-original.json').read_bytes())==json.loads((d/'prepared.json').read_bytes())
    policy={'schema':'ownership-evaluation-policy/v1','root':str(ROOT),'evaluationPlan':c['evaluation']['evaluationPlan'],'obligationSet':c['evaluation']['obligationSet'],'evaluationCandidate':prepared['candidate_id'],'generation':generation['generation'],'scope':c['scope'],'actor':'/root','operations':['admit'],'consumer':None}
    ordinary={'t0Heuristic':{'keywords':[]},'authz':{'scopes':{'orchestra.s1':['/root']}}}
    (OUT/'proposed-admit-policy.json').write_bytes(encode(policy));(OUT/'proposed-ordinary-policy.json').write_bytes(encode(ordinary))
    identities={'native_v1_candidate':v1['candidate_id'],'evaluation_v2_candidate':prepared['candidate_id'],'generation':generation['generation'],'evaluation':c['evaluation'],'source_C':c['source_revision'],'observed_head':c['observed_head'],'runtime_R':'34da8aa2aa2685324894aa3f8c52cfcf6d525b12','protocol':'ee2521a5b966bd505cc95bd1c733e09e12f33531','root':c['repo_root'],'original_root':'/tmp/genesis-current-unit-0aad3fcda615/source','transport':c['transport'],'prepared_sha256':sha(raw),'plan_file_sha256':sha(plan_raw),'original_contract':c['original_contract']}
    provenance={'schema':'genesis.actual-admission-mechanical-reconciliation/v1','identities':identities,'all_nine_prior_artifact_fields_inputs_dependencies_semantic_evidence_unchanged':True,'new_v2_contracts_expected_for_new_plan':True,'all_prior_native_source_observations_preserved':len(oldobs),'prior_evaluation_control_paths_replaced_by_new_plan':replaced_plan_controls,'prior_evaluation_control_disposition':'Exact old plan, obligations and prepared candidate retained as predecessor payloads by the new plan; old control paths are not falsely reported as current inputs. All original normative/oracle refs and 51 duties retained.','total_observations':len(obs),'additional_observations':len(obs)-len(oldobs),'runtime_identity_entries_equal':len(c['runtime_identity']),'adapter_implementation_map_equal':True,'native_prepares':2,'native_admissions':0,'consumer_calls':0,'final_criteria':oldob['criteria'],'obligation_status':oldob['status'],'proofs':proofs,'admission_tuples':tuples}
    (OUT/'mechanical-reconciliation.json').write_bytes(encode(provenance));(OUT/'exact-semantic-map.json').write_bytes(encode(semantic))
    historical=[]
    for j in [1,2]:
        f=OLD/f'admission-review-02/verdicts/J{j}-round02-original.json';d=json.loads(f.read_text())
        assert d['candidate_id']==old['candidate_id'] and d['overall_verdict']=='PASS'
        historical.append({'file':str(f),'sha256':sha(f.read_bytes()),'reviewer':d['reviewer'],'candidate':d['candidate_id'],'generation':d['generation'],'verdict':d['overall_verdict'],'criteria_order':d['criteria_order'],'limits':d['limits'],'decisive_evidence':d.get('decisive_evidence',d.get('reasoning_and_evidence'))})
    oldadmit=OLD/'successor-admit-02-complete-policy/stdout-original.json'
    if not oldadmit.exists():oldadmit=OLD/'successor-admit-02-complete-policy/operation/stdout-original.json'
    assert oldadmit.exists();oldout=json.loads(oldadmit.read_text())
    assert oldout['candidate_id']==old['candidate_id'] and oldout['emission']['ok'] is True and oldout['emission']['data']['emitted'] is True
    criteria=json.loads((ROOT/'evaluation-plan-payload/normative/evaluation-admission-criteria-v1.json').read_text())
    text='# Domains R2 cumulative isolated admission — actual candidate 01\n\n'
    text+='This is coordinator evidence extraction, not a vote. The same current pair independently reviews all ten exact tuples and all four fixed ADMIT criteria. Your own prior Domains R2 documentary review is reusable only within its stated scope. The old Block2 pair is different; their actual admission decisions below are attributed historical evidence and never counted as your new votes. No current-other-judge response body is included.\n\n'
    text+='The new current pair does not repeat the entire source review of nine unchanged accepted results merely because a cumulative evaluation unit adds Domains. Mechanical equality and the actual prior evidence bound that reuse. Any narrow missing evidence should be identified explicitly.\n\n## Exact subject\n'+block(identities)
    text+='\n## Independently chosen generation\n'+block(generation)
    text+='\n## Four unchanged admission criteria — original literal definitions\n'+block(criteria)
    text+='\n## Exact tuples — every required entry\n'+block(tuples)
    text+='\n## Actual transformation and capture proof\n'+block({k:v for k,v in provenance.items() if k not in ['identities','admission_tuples']})
    text+='\nCAS results were decoded mechanically; every body byte, authority, validity, gap, evidence item, title, scope, layer, need, navigation and build result was compared to its transport record. All nine predecessor full results and input/dependency identities remain exact. Domains has three actual build dependencies and all nine navigation edges; navigation does not create build dependency. Runtime identity and adapter maps are exactly equal to the previously admitted runtime, not a new build. The two actual prepare processes returned exit 0 with empty stderr; native preparation is CAS-only, not an admission.\n'
    text+='\n## Attributed prior admission and reuse limits\n'+block(historical)
    text+='\nPrior actual admission stdout SHA-256 '+sha(oldadmit.read_bytes())+'; candidate '+oldout['candidate_id']+'; ownership '+oldout['ownership']+'; generation '+oldout['generation']+'; governed emission.ok=true and emitted=true. All original 40 historical and 21 corrective calls remain untouched. No old read is repeated or charged here.\n'
    text+='\n## Per-entry actual semantic mapping and complete current result gaps\n'+block(semantic)
    text+='\nDomains R1 FIX-FIRST remains; R2 changed only endpoint count, factory initialization wording and removal of vendor verification. Both actual R2 reviews bind body a44e914acf45e985405a8dbde74eddc62b39cd7f123d5445a4e3ff679fea10f4, 43669 bytes, with the 21 documentary criteria and all other duties preserved. The new authority basis is an explicit bounded documentary record with the predecessor authority retained; it gives no native or operational authority. The new producer-request file transparently assembles the initial visible request and normalized corrective request; no host-byte attestation is claimed. Full R1 responses were retransmitted by their own authors and archived as retransmissions, not new votes.\n'
    text+='\nThe previously accepted schema body has its own inherited vendor-verification assertion/evidence scope. Domains R2 deliberately does not adopt that verification because its specific package did not supply the record. That is a difference in supplied evidence, not a claim that vendor verification is false or a silent reassessment of the immutable schema result.\n'
    text+='\n## Finite plan and proposed policy\n'+block({k:plan[k] for k in ['consumer_ids','consumer_modes','read_limits','maintenance','isolation']})
    text+='\nThe proposed initial policy, installed only after native CAS-only initialization and two current exact PASS decisions:\n'+block(policy)+'\nOrdinary scope authorization required by the unchanged governed writer:\n'+block(ordinary)
    text+='\nUser authorization is the existing “ok do it” for parallel maintenance and remaining API/S1. ROOT alone performs admission and finite policy transitions. A read policy names exactly one frozen case/mode with operations read/index; maintenance policy uses evaluation-maintenance, no consumer. The real strict loader verifies all identities, actual root device/inode, actor, operation and budgets. Marker and policy are not fabricated here. Initial admission and controls will run once in a fresh Linux CI host restored at these same portable roots; actual init-store will issue that host descriptor. There have been no local consumer calls and thus no budget clone/reset. Result capture always preserves cumulative counters and partial attempts.\n'
    text+='\n## Maintenance expectations and limits\n'
    control=json.loads((COORD/'maintenance-case-plan.json').read_text())
    text+=block({'controls':control['controls'],'independently_frozen_inputs':json.loads((COORD/'maintenance-expected-inputs.json').read_text())})
    text+='\nThe original M5-v1 same-candidate independent/historical READY expectation is known from static source inspection to conflict with the global current-observation check in frozen R. It remains recorded as an unmet/reconciliation-required expectation, not silently changed to PASS. Additional distinct-baseline and restored-historical checks have their own observations; final AC09 interpretation awaits actual evidence and the same pair. This admission authorizes a finite evaluation, not a maintenance verdict. The one-LF recipe adapter is bounded to SDK README plus exact equality of all other captured inputs, returns the original complete results, and makes no new semantic vote. New target preparation has no automatic admission; it requires new exact target decisions.\n'
    text+='\nThe 11 mechanism CI tests and typecheck passed in actual Linux run 49048943709/job150873070207 at e5ca77a8c494f9c3fe18b5c2e9b32c80fe4ffadb, runtime unchanged. They are fixture/mechanism evidence only; all current-unit controls and D10 remain NOT_RUN.\n'
    text+='\n## Original admission protocol — full literal\n\n'+(ROOT/'evaluation-plan-payload/normative/evaluation-admission.md').read_text()
    text+='\n## Decisive unchanged runtime code\n\nThese complete files are literal primary source from the installed qualified R. Their digests match the candidate runtime map where the map contains source; CLI and fixed criterion source are separately frozen. The broader supported-door proof is reused only by exact 1172-entry runtime equality and the attributed prior admission decisions, with no new operational door or runtime edit.\n'
    sources=['modules/atlas/packages/adapter-io/src/ownership-evaluation-policy.ts','modules/atlas/packages/adapter-io/src/evaluation-manifest-binding.ts','modules/atlas/packages/adapter-io/src/evaluation-read-budget.ts','modules/atlas/packages/adapter-io/src/evaluation-state-io.ts','modules/atlas/packages/adapter-io/src/genesis-evaluation-binding.ts']
    for path in sources:
        f=RUNTIME/path;rawsource=f.read_bytes();digest=sha(rawsource)
        assert digest in c['runtime_identity'].values() or digest in c['implementation'].values(),path
        text+='\n### '+path+'\n\n'+str(len(rawsource))+' UTF-8 bytes; SHA-256 '+digest+'. Full file.\n\n```typescript\n'+rawsource.decode()+'\n```\n'
    text+='\n## Requested decision\n\nIndependently assess all ten exact tuples against all four unchanged criteria. Return overall PASS/HOLD/FIX_FIRST/REQUEST_EVIDENCE, exact candidate/generation/plan/obligation identities, a ten-row table with four separate criterion verdicts explicitly bound to the full tuples above, reasons and narrow mandatory evidence requests if any. No prescribed verdict. Admission is prospective and does not discharge the 51 final obligations, execute D10, approve maintenance, or activate production. Do not consult the other current judge. No tools remain authorized for this review unless the user explicitly changes that restriction.\n\nEND_ADMISSION_PACKET\n'
    out=OUT/'review-packet.md';out.write_text(text)
    # Part boundaries are literal line boundaries; concatenation is exact.
    parts=[];chunks=[];current=''
    for line in text.splitlines(keepends=True):
        if current and len((current+line).encode())>18000:chunks.append(current);current=''
        current+=line
    if current:chunks.append(current)
    partdir=OUT/'parts';partdir.mkdir()
    for i,s in enumerate(chunks,1):
        f=partdir/f'part-{i:02d}.md';f.write_text(s);parts.append({'path':str(f),'bytes':len(s.encode()),'sha256':sha(s.encode())})
    assert b''.join(Path(x['path']).read_bytes() for x in parts)==out.read_bytes()
    index={'schema':'genesis.admission-literal-packet/v1','packet':str(out),'bytes':len(out.read_bytes()),'sha256':sha(out.read_bytes()),'candidate_id':prepared['candidate_id'],'reviewers':['/root/genesis_parallel_j1','/root/genesis_parallel_j2'],'tools_allowed':False,'parts':parts,'native_admission':False}
    (OUT/'index.json').write_bytes(encode(index));print(json.dumps(index))

if __name__=='__main__':main()
