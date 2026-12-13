#!/usr/bin/env python3
"""Record one authorized native campaign operation; no retries or test runner."""
from pathlib import Path
import argparse, datetime, hashlib, json, os, subprocess, time

RUNTIME=Path('/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed')
UNIT=Path('/tmp/genesis-current-unit-0aad3fcda615')
SOURCE_C='96f273df8a5896e6aef0343b60d5a424ba5e2f66'
RUNTIME_R='34da8aa2aa2685324894aa3f8c52cfcf6d525b12'
BUN_SHA='a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791'
sha=lambda b:hashlib.sha256(b).hexdigest()

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--phase',choices=['native','evaluation'],required=True)
    p.add_argument('--mode',choices=['prepare','init-store','admit','admit-target','read','index'],required=True)
    p.add_argument('--root',type=Path,required=True)
    p.add_argument('--first',required=True)
    p.add_argument('--second')
    p.add_argument('--record',type=Path,required=True)
    a=p.parse_args()
    root=a.root.resolve(strict=True)
    assert root==a.root and root.is_relative_to(UNIT) and root!=UNIT,'Unexpected materialization root'
    assert a.phase!='native' or a.mode=='prepare','Only CAS preparation uses the original native CLI here'
    assert not a.record.exists(),'Never overwrite an attempt'
    assert not a.record.resolve().is_relative_to(UNIT),'Keep receipts outside candidate inputs'
    bun=RUNTIME/'bin/bun';assert sha(bun.read_bytes())==BUN_SHA
    cli=RUNTIME/f'modules/atlas/scripts/genesis-{a.phase}.ts'
    argv=[str(bun),str(cli),a.mode,str(root),a.first]
    if a.second is not None:argv.append(a.second)
    a.record.mkdir(parents=True,exist_ok=False)
    env=os.environ.copy();env['ATLAS_ACTOR']='/root'
    start=datetime.datetime.now(datetime.timezone.utc).isoformat();t=time.monotonic()
    with (a.record/'stdout-original.json').open('wb') as out,(a.record/'stderr-original.txt').open('wb') as err:
        proc=subprocess.run(argv,cwd=RUNTIME/'modules/atlas',env=env,stdout=out,stderr=err)
    stdout=(a.record/'stdout-original.json').read_bytes();stderr=(a.record/'stderr-original.txt').read_bytes()
    receipt={'schema':'genesis.native-operation/v1','actor':'/root','phase':a.phase,'operation':a.mode,'argv':argv,'cwd':str(RUNTIME/'modules/atlas'),'started_utc':start,'finished_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'elapsed_seconds':round(time.monotonic()-t,6),'exit_code':proc.returncode,'process_outcome':'COMPLETED','automatic_retry':False,'source_C':SOURCE_C,'runtime_R':RUNTIME_R,'bun_sha256':BUN_SHA,'cli_sha256':sha(cli.read_bytes()),'stdout_sha256':sha(stdout),'stdout_bytes':len(stdout),'stderr_sha256':sha(stderr),'stderr_bytes':len(stderr),'usage_tokens':'UNKNOWN','paid_external_calls':0}
    (a.record/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    summary={k:receipt[k] for k in ['operation','exit_code','elapsed_seconds','stdout_bytes','stderr_bytes']}
    try:
        value=json.loads(stdout)
        if isinstance(value, dict):
            summary.update({k:value[k] for k in ['schema','kind','candidate_id','ownership','manifest','reason'] if k in value})
        else:
            summary['stdout_json_type'] = type(value).__name__
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        summary['stdout_parse_error'] = type(error).__name__
    if stderr:summary['stderr']=stderr.decode('utf-8',errors='replace')[:3000]
    print(json.dumps(summary))
    raise SystemExit(proc.returncode)

if __name__=='__main__':main()
