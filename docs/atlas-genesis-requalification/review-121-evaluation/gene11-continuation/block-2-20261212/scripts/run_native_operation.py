#!/usr/bin/env python3
"""Record an explicitly requested isolated Atlas operation without automatic retry."""
import argparse
import hashlib
import json
import os
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent
RUNTIME = Path('/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed')
CARRIER = Path('/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation')
BUN = RUNTIME / 'bin/bun'
ENTRY = RUNTIME / 'modules/atlas/scripts/genesis-evaluation.ts'

def sha(data):
    return hashlib.sha256(data).hexdigest()

def now():
    return datetime.now(timezone.utc).isoformat()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('record_name')
    parser.add_argument('operation', choices=['prepare', 'init-store', 'admit'])
    parser.add_argument('first')
    parser.add_argument('second')
    parser.add_argument('--ratify', action='store_true')
    args = parser.parse_args()
    assert '/' not in args.record_name and args.record_name not in {'.','..'}
    assert sha(BUN.read_bytes()) == 'a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791'
    assert sha(ENTRY.read_bytes()) == '3f7477b37400c1ffeea550ca0d48b328b16dedcea4deb015ad190128ff63b94c'
    out = BASE / 'restoration-operations' / args.record_name
    out.mkdir(parents=True, exist_ok=False)
    argv = [str(BUN), str(ENTRY), args.operation, str(CARRIER), args.first, args.second]
    environment = os.environ.copy()
    environment['ATLAS_ACTOR'] = '/root'
    environment.pop('ATLAS_RATIFY_TOKEN', None)
    if args.ratify:
        environment['ATLAS_RATIFY_TOKEN'] = '/root'
    started = now()
    declaration = {'operation':args.operation, 'purpose':'Reconstitute the exact previously admitted isolated candidate after loss of temporary store', 'argv':argv, 'cwd':str(RUNTIME/'modules/atlas'), 'started_at_utc':started, 'actor':'/root', 'explicit_nominal_ratification':args.ratify, 'automatic_retry':False, 'new_semantic_decisions':0, 'block1_reopened':False}
    (out/'started.json').write_text(json.dumps(declaration,indent=2)+'\n')
    before = time.monotonic()
    try:
        result = subprocess.run(argv,cwd=RUNTIME/'modules/atlas',env=environment,capture_output=True,timeout=180)
        stdout,stderr,code = result.stdout,result.stderr,result.returncode
        outcome = 'COMPLETED'
    except subprocess.TimeoutExpired as error:
        stdout,stderr,code = error.stdout or b'',error.stderr or b'',None
        outcome = 'TIMEOUT_STATE_REQUIRES_INSPECTION'
    (out/'stdout-original.json').write_bytes(stdout)
    (out/'stderr-original.txt').write_bytes(stderr)
    receipt = {**declaration,'completed_at_utc':now(),'duration_seconds':round(time.monotonic()-before,3),'process_outcome':outcome,'exit_code':code,'stdout_bytes':len(stdout),'stdout_sha256':sha(stdout),'stderr_bytes':len(stderr),'stderr_sha256':sha(stderr),'product_tests':'NOT_RUN','consumer_cases_executed':0}
    (out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    parsed = json.loads(stdout) if stdout and outcome=='COMPLETED' else None
    summary = {k:receipt[k] for k in ['operation','process_outcome','exit_code','duration_seconds','stdout_bytes','stderr_bytes']}
    if isinstance(parsed,dict):
        summary['kind']=parsed.get('kind');summary['candidate_id']=parsed.get('candidate_id')
        if args.operation!='prepare':summary['result']=parsed
    if stderr:summary['stderr']=stderr.decode('utf-8',errors='replace')
    print(json.dumps(summary,ensure_ascii=False))
    if code != 0:raise SystemExit(code or 1)

if __name__=='__main__':main()
