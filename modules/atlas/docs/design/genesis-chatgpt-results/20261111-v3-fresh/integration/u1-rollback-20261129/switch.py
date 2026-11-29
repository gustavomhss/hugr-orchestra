from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from zoneinfo import ZoneInfo
import json,os,subprocess,time

w=Path('/private/tmp/genesis-change-work')
root=Path('/private/tmp/genesis-root-next/root')
native=Path('/private/tmp/orchestra-s5-runtime-prepare/modules/atlas')
baseline_driver=native/'scripts/genesis-root-isolated.ts'
driver=native/'scripts/genesis-root-isolated-repaired.ts'
out=w/'drill-selection'
root_corpus=w/'drill-corpus'
scope='orchestra.interfaces'
get=lambda p:json.loads(p.read_bytes())
sha=lambda b:sha256(b).hexdigest()
def dump(p,value):p.write_text(json.dumps(value,indent=2,ensure_ascii=False)+'\n')
result=get(w/'evidence/rebuild.json')
assert result['state']=='PASS_S2_ORDINARY_U1_CHANGED_REBUILD'
assert len(result['rebuilt'])==9 and len(result['preserved_artifacts'])==4 and len(result['readback'])==13
original=get(root/'selection-first.json')
old=get(root/'mounts.json')
recovery=get(w/'evidence/recovery-receipt.json')
assert recovery['kind']=='recovered'
before=recovery['generation']
assert original['domains']==[{key:row[key] for key in ['scope','manifest','candidate']} for row in old]
successor=[(row|{'manifest':result['manifest'],'candidate':result['candidate_id'],'root':str(w/'corpus')}) if row['scope']==scope else row for row in old]
wrong=[row|{'root':str(w/'corpus')} if row['scope']==scope else row for row in old]
assert [row['scope'] for row,new in zip(old,successor,strict=True) if row!=new]==[scope]
assert result['baseline']==next(row['manifest'] for row in old if row['scope']==scope)
assert result['manifest']!=result['baseline']
old_mounts=out/'original-mounts.json'; successor_mounts=out/'successor-mounts.json'; incompatible_mounts=out/'incompatible-mounts.json'
for p,data in [(old_mounts,old),(successor_mounts,successor),(incompatible_mounts,wrong)]: dump(p,data)
env={'PATH':os.environ['PATH'],'ATLAS_ACTOR':'/root','LC_ALL':'C'}
def op(label,mode,mounts,*args,error=None):
 command=['bun',str(driver),mode,str(root_corpus),str(mounts),*map(str,args)]
 p=subprocess.run(command,cwd=native,env=env,capture_output=True,timeout=1800)
 (out/(label+'.stdout')).write_bytes(p.stdout)
 (out/(label+'.stderr')).write_bytes(p.stderr)
 if error:
  assert p.returncode!=0 and error in p.stderr.decode(),(label,p.stderr[-1300:])
  return {'reason':error,'exit_code':p.returncode,'stderr_sha256':sha(p.stderr)}
 assert p.returncode==0,(label,p.stderr[-1800:])
 return json.loads(p.stdout)

def proj(root):return (Path(root)/'.atlas/projection.json').read_bytes()
original_donor_projections={row['scope']:sha(proj(row['root'])) for row in old}
assert op('initial','status',old_mounts)['generation']==before
initial_gen=json.loads(proj(root_corpus))['gen']
def stage_choice(label,parent,mounts,domains):
 choice=original|{'parent':parent,'domains':[{key:row[key] for key in ['scope','manifest','candidate']} for row in domains]}
 path=out/(label+'.json');dump(path,choice)
 r=op('stage-'+label,'stage',mounts,path)
 assert r['current']==parent and len(r['scopes'])==5
 print('STAGED',label,r['generation'],flush=True)
 return r['generation'],path

def switch(label,parent,target,mounts):
 observations=[op(label+'-before','status',mounts)['generation']]
 assert observations==[parent]
 with ThreadPoolExecutor(1) as processes:
  writer=processes.submit(op,'activate-'+label,'activate',mounts,target)
  for i in range(9):
   row=op(f'{label}-reader-{i}','status',mounts)
   assert row['generation'] in (parent,target),row
   observations.append(row['generation'])
   if row['generation']==target:break
   time.sleep(0.6)
  written=writer.result()
 assert written['kind']=='active' and not written['reused'] and written['generation']==target and len(written['scopes'])==5
 observations.append(op(label+'-after','status',mounts)['generation'])
 assert observations[-1]==target
 print('ACTIVE',label,target,flush=True)
 return {'governed_emit_receipt':written['receipt'],'observed_generations':observations}

fresh, successor_selection=stage_choice('successor',before,successor_mounts,successor)
assert fresh!=before and op('hidden-target','status',old_mounts)['generation']==before
transition=None
test_error=None
try:
 transition=switch('forward',before,fresh,successor_mounts)
 assert json.loads(proj(root_corpus))['gen']==initial_gen+1
except Exception as error:
 test_error=error
 if op('forward-recovery-state','status',successor_mounts)['generation']!=fresh:
  raise
rollback_choice=original|{'parent':fresh}
rollback_path=out/'rollback.json'; dump(rollback_path,rollback_choice)
with ThreadPoolExecutor(5) as parallel:
 read_target=parallel.submit(op,'target-index','read',successor_mounts,scope)
 historical=parallel.submit(op,'history-initial','historical',old_mounts,before,scope)
 incompatible=parallel.submit(op,'rollback-wrong-source-refused','stage',incompatible_mounts,rollback_path,error='root donor not current: '+scope)
 old_id=parallel.submit(op,'stale-generation-refused','activate',old_mounts,before,error='root generation predecessor mismatch')
 durable=parallel.submit(op,'stage-rollback','stage',old_mounts,rollback_path)
 staged_rollback=durable.result()
 try:
  target_read=read_target.result()
  original_historical=historical.result()
  refuse_incompatible=incompatible.result()
  direct=old_id.result()
  assert target_read['generation']==fresh and target_read['manifest']==result['manifest'] and not target_read['historical']
  assert original_historical['generation']==before and original_historical['manifest']==result['baseline'] and original_historical['historical']
 except Exception as error:
  test_error=test_error or error
rollback=staged_rollback['generation']
assert staged_rollback['current']==fresh and len(staged_rollback['scopes'])==5 and rollback not in (before,fresh)
reversion=switch('rollback',fresh,rollback,old_mounts)
if test_error is not None:
 raise RuntimeError("Original selection restored. A change-control proof failed.") from test_error
with ThreadPoolExecutor(2) as parallel:
 current=parallel.submit(op,'rollback-index','read',old_mounts,scope)
 old_successor=parallel.submit(op,'history-successor','historical',successor_mounts,fresh,scope)
 restored=current.result()
 historical_successor=old_successor.result()
assert restored['generation']==rollback and restored['manifest']==result['baseline'] and not restored['historical']
assert historical_successor['generation']==fresh and historical_successor['manifest']==result['manifest'] and historical_successor['historical']
last_projection=proj(root_corpus)
assert json.loads(last_projection)['gen']==initial_gen+2
assert get(out/'rollback-after.stdout')['generation']==rollback
assert all(sha(proj(row['root']))==original_donor_projections[row['scope']] for row in old)
receipt={
 'schema':'genesis-root-s2-u1-governed-switch-and-rollback/v1','state':'PASS_ACTIVE_ROLLBACK_TO_ORIGINAL_SCOPE_SET',
 'executed_at':datetime.now(ZoneInfo('America/Sao_Paulo')).isoformat(),'exact_selector_sha256':sha(driver.read_bytes()),'original_selector_sha256':sha(baseline_driver.read_bytes()),
 'source_manifest':result['baseline'],'changed_manifest':result['manifest'],'source_U1_candidate':result['candidate_id'],
 'initial_generation':before,'successor_generation':fresh,'rollback_generation':rollback,
 'initial_sidecar_gen':initial_gen,'final_sidecar_gen':json.loads(last_projection)['gen'],'final_projection_sha256':sha(last_projection),
 'same_four_other_donor_identities_and_unchanged_original_projections':True,
 'forward':transition,'rollback':reversion,'stale_generation_refused':direct,'incompatible_rollback_source_refused':refuse_incompatible,
 'forward_read':target_read,'explicit_old_historical_read':original_historical,'rollback_current_read':restored,'explicit_changed_historical_read':historical_successor,
 'reused_original_scope_count':4,'production_activation':False,'ledger_replays':0,
 'isolated_drill':True,'global_restored_generation':before,
}
dump(out/'switch-and-rollback-receipt.json',receipt)
print('PASS_ROLLBACK',rollback,flush=True)
