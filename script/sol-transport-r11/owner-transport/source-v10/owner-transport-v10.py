#!/usr/bin/env python3
"""Owner transport for the exact cold v10 cohort; no provider/native input operation."""
import argparse, datetime, hashlib, json, os, pathlib, re, shlex, stat, subprocess, sys
R=pathlib.Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/recovery-20261130')
REMOTE=pathlib.Path('/home/runner/work/_temp/sol-native-recovery')
SSH=R.parent/'sol-ratified-ssh'
AGE=R/'age-v1.3.2/age'
AGE_SHA='0c2fbcffab91d0af398162a8ed792e096916c8c47c3c400e303904431103f492'
IDENTITY=R/'checkpoint-identity.agekey'
def need(ok,message):
 if not ok:raise ValueError(message)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def enc(x):return (json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode()
def regular(path,private=False):
 info=path.lstat();need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and info.st_uid==os.getuid(),'Expected owned regular file')
 if private:need(not info.st_mode&0o077,'Private source permissions differ')
 return info
def read(path,private=False):regular(path,private);return path.read_bytes()
def save(path,raw,mode=0o400):
 with path.open('xb') as f:f.write(raw);f.flush();os.fsync(f.fileno())
 path.chmod(mode)
def main():
 os.umask(0o077);p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--phase',required=True,choices=('stage','install','readback'))
 for name in ('run','job','attempt'):p.add_argument('--'+name,type=int,required=True)
 for name in ('workflow-source','branch','binding','binding-sha256','helper-sha256','output-directory'):p.add_argument('--'+name,required=True)
 p.add_argument('--cohort-cipher');a=p.parse_args()
 need(a.run>0 and a.job>0 and a.attempt>0 and re.fullmatch('[a-f0-9]{40}',a.workflow_source) and a.branch=='sol-tutubom-v10','Real destination host/source required')
 need(all(re.fullmatch('[a-f0-9]{64}',x) for x in (a.binding_sha256,a.helper_sha256)),'Exact source hashes required')
 raw=read(pathlib.Path(a.binding));need(sha(raw)==a.binding_sha256,'Binding bytes differ');b=json.loads(raw)
 need(b['schema']=='sol-rehost-binding-v10' and b['nativeInputsCreated'] is False and b['candidate']['diagnosticStatus']=='FAIL','Wrong current-state binding')
 out=pathlib.Path(a.output_directory);need(not out.exists(),'Operation directory exists; preserve and reconcile')
 out.mkdir(mode=0o700)
 host={'runID':a.run,'jobID':a.job,'attempt':a.attempt,'workflowSource':a.workflow_source,'branch':a.branch}
 command_args=['--phase',a.phase,'--run',str(a.run),'--job',str(a.job),'--attempt',str(a.attempt),
               '--workflow-source',a.workflow_source,'--branch',a.branch,'--binding-sha256',a.binding_sha256]
 runner="import hashlib,pathlib,runpy,sys; p=pathlib.Path(sys.argv[1]); expected=sys.argv[2]; assert p.is_file() and not p.is_symlink() and hashlib.sha256(p.read_bytes()).hexdigest()==expected; sys.argv=[str(p)]+sys.argv[3:]; runpy.run_path(str(p),run_name='__main__')"
 command=[str(SSH),str(a.run),shlex.join(['python3','-c',runner,str(REMOTE/'operator/sol-native-rehost-v10.py'),a.helper_sha256,*command_args])]
 save(out/'operation-attempt.json',enc({'schema':'sol-rehost-owner-attempt-v10','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
     'phase':a.phase,'executionHost':host,'bindingSHA256':a.binding_sha256,'helperSHA256':a.helper_sha256,'nativeInputsCreated':False}))
 if a.phase=='install':
  need(a.cohort_cipher is not None,'Private ciphertext path is required for install')
  cipher=pathlib.Path(a.cohort_cipher);cipherraw=read(cipher,True)
  need(len(cipherraw)==b['cohort']['cipherBytes'] and sha(cipherraw)==b['cohort']['cipherSHA256'],'Private ciphertext identity differs')
  need(sha(read(AGE))==AGE_SHA,'Pinned age executable differs');regular(IDENTITY,True)
  decrypt=subprocess.Popen([str(AGE),'-d','-i',str(IDENTITY),str(cipher)],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
  transfer=subprocess.Popen(command,stdin=decrypt.stdout,stdout=subprocess.PIPE,stderr=subprocess.PIPE);decrypt.stdout.close()
  try:stdout,stderr=transfer.communicate(timeout=300)
  except BaseException:
   transfer.kill();transfer.wait();decrypt.kill();decrypt.wait();raise
  decrypt_error=decrypt.stderr.read();decrypt_code=decrypt.wait(timeout=15)
  if transfer.returncode or decrypt_code:
   save(out/'transport-error.private.log',stderr+decrypt_error,0o600);raise ValueError('Private install refused; no automatic retry')
  observed=json.loads(stdout)
  need(observed['schema']=='sol-private-current-state-restoration-v10' and observed['executionHost']==host
       and observed['bindingSHA256']==a.binding_sha256 and observed['cohortManifestSHA256']==b['cohort']['manifestSHA256']
       and observed['currentCase']==b['currentCase'] and observed['candidate']==b['candidate']
       and observed['rawIndexRestoredLast'] is True and observed['nativeDatabasesPrecreated'] is False
       and observed['runtimeStarted'] is False and observed['nativeInputsCreated'] is False,'Cold install readback differs')
  save(out/'private-state-restoration-readback-v10.json',enc(observed))
 elif a.phase=='stage':
  result=subprocess.run(command,input=raw,capture_output=True,timeout=60)
  if result.returncode:
   save(out/'transport-error.private.log',result.stderr,0o600);raise ValueError('Binding stage refused')
  observed=json.loads(result.stdout);need(observed['schema']=='sol-rehost-binding-stage-v10' and observed['executionHost']==host and observed['bindingSHA256']==a.binding_sha256,'Stage readback differs')
  save(out/'binding-stage-readback-v10.json',enc(observed))
 else:
  # Read the controller's pre-runtime proof; do not query or observe native state.
  reader="import os,pathlib,stat,sys; p=pathlib.Path(sys.argv[1]); s=p.lstat(); assert stat.S_ISREG(s.st_mode) and not p.is_symlink() and s.st_uid==os.getuid() and s.st_size<4000000; sys.stdout.buffer.write(p.read_bytes())"
  fetch=[str(SSH),str(a.run),shlex.join(['python3','-c',reader,str(REMOTE/'operator/current-state-restoration-bootstrap-v10.json')])]
  result=subprocess.run(fetch,capture_output=True,timeout=60)
  if result.returncode:
   save(out/'transport-error.private.log',result.stderr,0o600);raise ValueError('Controller proof is not available')
  observed=json.loads(result.stdout)
  need(observed['schema']=='sol-current-state-restoration-v10' and observed['executionHost']==host and observed['sourceHost']==b['sourceHost']
       and observed['bindingSHA256']==a.binding_sha256 and observed['boundary']==b['boundary']
       and observed['currentCase']==b['currentCase'] and observed['candidate']==b['candidate']
       and observed['configuration']==b['configuration'] and observed['cohort']==b['cohort']
       and observed['pairedCheckpoint']==b['pairedCheckpoint'] and observed['nativeInputsPending']==0
       and observed['runtimeProcessPresent'] is False and observed['nativeInputsCreated'] is False
       and observed['nativeVerdictCreated'] is False and observed['qualificationComplete'] is False,'Controller proof differs from the preserved boundary')
  need(observed['restoredCredentials']['count']==9 and observed['restoredCredentials']['nonPlaceholderValues']==0 and all(observed['preservation'].values()),'Preservation proof is incomplete')
  save(out/'bootstrap-controller-readback-v10.json',result.stdout)
  mapping={'schema':'sol-native-rehost-transport-v10','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
           'sourceHost':b['sourceHost'],'executionHost':host,'hostRoot':str(REMOTE),'caseDirectory':'/home/runner/work/hugr-orchestra/hugr-orchestra',
           'parentSessionID':b['parentSessionID'],'projectID':b['projectID'],'runtime':b['runtime'],'runtimeRevision':b['runtime']['commit'],
           'case':b['case'],'boundary':b['boundary'],'currentCase':b['currentCase'],'candidate':b['candidate'],
           'configuration':b['configuration'],'cohort':b['cohort'],'pairedCheckpoint':b['pairedCheckpoint'],'arms':b['arms'],
           'bindingSHA256':a.binding_sha256,'bootstrapControllerReadbackSHA256':sha(result.stdout),'helperSHA256':a.helper_sha256,
           'nativeInputsCreated':False,'nativeVerdictCreated':False,'qualificationComplete':False}
  mapraw=enc(mapping);save(out/'transport-map-v10.json',mapraw)
  observed['transportMapSHA256']=sha(mapraw);observed['bootstrapControllerReadbackSHA256']=sha(result.stdout)
  save(out/'current-state-restoration-readback-v10.json',enc(observed))
 print(json.dumps({'phase':a.phase,'executionHost':host,'readbackDirectory':str(out),'bindingSHA256':a.binding_sha256,
                   'nativeInputsCreated':False,'nativeVerdictCreated':False}))
if __name__=='__main__':
 try:main()
 except Exception:
  print('Owner rehost transport refused; preserve the attempt and reconcile. No automatic retry.',file=sys.stderr)
  raise SystemExit(1)
