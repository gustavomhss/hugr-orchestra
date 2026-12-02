#!/usr/bin/env python3
"""Owner transport for approved V10 recovery r11; preserves historical facts and sends no native input."""
import argparse, datetime, hashlib, json, os, pathlib, re, shlex, stat, subprocess, sys
R=pathlib.Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/recovery-20261130')
REMOTE=pathlib.Path('/home/runner/work/_temp/sol-native-recovery')
SSH=R.parent/'sol-ratified-ssh'
AGE=R/'age-v1.3.2/age'
AGE_SHA='0c2fbcffab91d0af398162a8ed792e096916c8c47c3c400e303904431103f492'
IDENTITY=R/'checkpoint-identity.agekey'
VENDOR_SHA='2935e9a7fb2c4cbfa6c446c133a08c0ef2b57b69e4a553074d5f3a34cf566823'
SOURCE_HOST={'runID':46811122274,'jobID':143221740085,'attempt':1}
def filehash(path):
 before=regular(path);digest=hashlib.sha256()
 with path.open('rb') as stream:
  first=os.fstat(stream.fileno())
  for block in iter(lambda:stream.read(8*1024*1024),b''):digest.update(block)
  last=os.fstat(stream.fileno())
 need((before.st_ino,before.st_size,before.st_mtime_ns)==(first.st_ino,first.st_size,first.st_mtime_ns)==(last.st_ino,last.st_size,last.st_mtime_ns),'Source changed during hash')
 return digest.hexdigest()
def need(ok,message):
 if not ok:raise ValueError(message)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def enc(x):return (json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode()
def regular(path,private=False):
 need(path.is_absolute() and path.resolve(strict=True)==path,'Canonical source path required')
 info=path.lstat();need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and info.st_uid==os.getuid() and info.st_nlink==1,'Expected owned regular file')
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
 p.add_argument('--installation-cipher');a=p.parse_args()
 need(a.run>0 and a.job>0 and a.attempt>0 and re.fullmatch('[a-f0-9]{40}',a.workflow_source) and a.branch=='sol-v10-transport','Real destination host/source required')
 need(all(re.fullmatch('[a-f0-9]{64}',x) for x in (a.binding_sha256,a.helper_sha256)),'Exact source hashes required')
 raw=read(pathlib.Path(a.binding));need(sha(raw)==a.binding_sha256,'Binding bytes differ');b=json.loads(raw)
 need(b['schema']=='sol-transport-recovery-binding-r11' and b['sourceHost']==SOURCE_HOST and b['nativeInputsCreated'] is False and b['candidate']['diagnosticStatus']=='FAIL','Wrong approved V10 transport binding')
 out=pathlib.Path(a.output_directory);need(out.is_absolute() and out.parent.resolve(strict=True)==out.parent and R in out.parents and not out.exists(),'Fresh isolated operation directory required; preserve and reconcile existing attempts')
 out.mkdir(mode=0o700)
 host={'runID':a.run,'jobID':a.job,'attempt':a.attempt,'workflowSource':a.workflow_source,'branch':a.branch}
 command_args=['--phase',a.phase,'--run',str(a.run),'--job',str(a.job),'--attempt',str(a.attempt),
               '--workflow-source',a.workflow_source,'--branch',a.branch,'--binding-sha256',a.binding_sha256]
 runner="import hashlib,pathlib,runpy,sys; p=pathlib.Path(sys.argv[1]); expected=sys.argv[2]; assert p.is_file() and not p.is_symlink() and hashlib.sha256(p.read_bytes()).hexdigest()==expected; sys.argv=[str(p)]+sys.argv[3:]; runpy.run_path(str(p),run_name='__main__')"
 command=[str(SSH),str(a.run),shlex.join(['python3','-c',runner,str(REMOTE/'operator/sol-native-transport-recovery-r11.py'),a.helper_sha256,*command_args])]
 save(out/'operation-attempt.json',enc({'schema':'sol-transport-recovery-owner-attempt-r11','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
     'phase':a.phase,'executionHost':host,'bindingSHA256':a.binding_sha256,'helperSHA256':a.helper_sha256,'nativeInputsCreated':False}))
 if a.phase=='install':
  need(a.installation_cipher is not None,'The composed recovery ciphertext path is required for install')
  cipher=pathlib.Path(a.installation_cipher);info=regular(cipher,True)
  need(info.st_size==b['installationArchive']['cipherBytes'] and filehash(cipher)==b['installationArchive']['cipherSHA256'],'Composed ciphertext identity differs; the historical cohort alone is not an installation archive')
  need(sha(read(AGE))==AGE_SHA,'Pinned age executable differs');regular(IDENTITY,True)
  decrypt=subprocess.Popen([str(AGE),'-d','-i',str(IDENTITY),str(cipher)],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
  transfer=subprocess.Popen(command,stdin=decrypt.stdout,stdout=subprocess.PIPE,stderr=subprocess.PIPE);decrypt.stdout.close()
  try:stdout,stderr=transfer.communicate(timeout=300)
  except BaseException:
   transfer.kill();transfer.wait();decrypt.kill();decrypt.wait();raise
  decrypt_error=decrypt.stderr.read();decrypt_code=decrypt.wait(timeout=15)
  save(out/'install-transport.stdout.private.json',stdout,0o600)
  if transfer.returncode or decrypt_code:
   save(out/'transport-error.private.log',stderr+decrypt_error,0o600);raise ValueError('Private install refused; no automatic retry')
  observed=json.loads(stdout)
  need(observed['schema']=='sol-private-current-state-restoration-r11' and observed['executionHost']==host
       and observed['bindingSHA256']==a.binding_sha256 and observed['cohortManifestSHA256']==b['cohort']['manifestSHA256']
       and observed['supplementManifestSHA256']==b['supplement']['manifestSHA256']
       and observed['installationArchiveSHA256']==b['installationArchive']['sha256']
       and observed['sourceHost']==b['sourceHost'] and observed['historicalCohortSourceHost']==b['cohort']['sourceHost']
       and observed['fullSourceFilesystemCaptureClaimed'] is False and observed['finalHostIndexByteIdentityClaimed'] is False
       and observed['currentCase']==b['currentCase'] and observed['candidate']==b['candidate']
       and observed['configuration']==b['configuration'] and observed['arms']==b['arms']
       and observed['rawIndexRestoredLast'] is True and observed['nativeDatabasesPrecreated'] is False
       and observed['runtimeStarted'] is False and observed['nativeInputsCreated'] is False,'Cold install readback differs')
  save(out/'private-state-restoration-readback-r11.json',enc(observed))
 elif a.phase=='stage':
  result=subprocess.run(command,input=raw,capture_output=True,timeout=60)
  save(out/'stage-transport.stdout.private.json',result.stdout,0o600)
  if result.returncode:
   save(out/'transport-error.private.log',result.stderr,0o600);raise ValueError('Binding stage refused')
  observed=json.loads(result.stdout);need(observed['schema']=='sol-transport-recovery-binding-stage-r11' and observed['executionHost']==host and observed['bindingSHA256']==a.binding_sha256,'Stage readback differs')
  save(out/'binding-stage-readback-r11.json',enc(observed))
 else:
  # Read the controller's pre-runtime proof; do not query or observe native state.
  reader="import os,pathlib,stat,sys; p=pathlib.Path(sys.argv[1]); s=p.lstat(); assert stat.S_ISREG(s.st_mode) and not p.is_symlink() and s.st_uid==os.getuid() and s.st_size<4000000; sys.stdout.buffer.write(p.read_bytes())"
  fetch=[str(SSH),str(a.run),shlex.join(['python3','-c',reader,str(REMOTE/'operator/current-state-restoration-bootstrap-r11.json')])]
  result=subprocess.run(fetch,capture_output=True,timeout=60)
  if result.returncode:
   save(out/'transport-error.private.log',result.stderr,0o600);raise ValueError('Controller proof is not available')
  observed=json.loads(result.stdout)
  need(observed['schema']=='sol-current-state-restoration-r11' and observed['executionHost']==host and observed['sourceHost']==b['sourceHost']
       and observed['bindingSHA256']==a.binding_sha256 and observed['boundary']==b['boundary']
       and observed['currentCase']==b['currentCase'] and observed['candidate']==b['candidate']
       and observed['configuration']==b['configuration'] and observed['cohort']==b['cohort']
       and observed['supplement']==b['supplement'] and observed['nativeEvidence']==b['nativeEvidence']
       and observed['pairedFiles']==b['pairedFiles'] and observed['arms']==b['arms']
       and observed['fullSourceFilesystemCaptureClaimed'] is False and observed['finalHostIndexByteIdentityClaimed'] is False
       and observed['pairedCheckpoint']==b['pairedCheckpoint'] and observed['nativeInputsPending']==0
       and observed['runtimeProcessPresent'] is False and observed['nativeInputsCreated'] is False
       and observed['nativeVerdictCreated'] is False and observed['qualificationComplete'] is False,'Controller proof differs from the preserved boundary')
  need(observed['restoredCredentials']=={'count':9,'nonPlaceholderValues':0,'activeCredentialID':'cred_2342217a90011cSCOUs58E33uJ'} and observed['preservation'] and all(value is True for value in observed['preservation'].values()),'Preservation proof is incomplete')
  need(observed['absentV10Arm']=={'token':'arm-9c59528e87ffa04cd249a27ec150be3d','relayStateAbsent':True,'completionStateAbsent':True,'lockAbsent':True,'temporaryStateAbsent':True},'New approved V10 arm was not absent at bootstrap')
  save(out/'bootstrap-controller-readback-r11.json',result.stdout)
  mapping={'schema':'sol-transport-recovery-map-r11','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
           'sourceHost':b['sourceHost'],'historicalCohortSourceHost':b['cohort']['sourceHost'],'executionHost':host,'hostRoot':str(REMOTE),'caseDirectory':'/home/runner/work/hugr-orchestra/hugr-orchestra',
           'parentSessionID':b['parentSessionID'],'projectID':b['projectID'],'runtime':b['runtime'],'runtimeRevision':b['runtime']['commit'],
           'case':b['case'],'boundary':b['boundary'],'currentCase':b['currentCase'],'candidate':b['candidate'],
           'configuration':b['configuration'],'cohort':b['cohort'],'supplement':b['supplement'],
           'installationArchive':b['installationArchive'],'pairedCheckpoint':b['pairedCheckpoint'],'arms':b['arms'],
           'nativeEvidence':b['nativeEvidence'],'pairedFiles':b['pairedFiles'],'absentV10Arm':observed['absentV10Arm'],
           'fullSourceFilesystemCaptureClaimed':False,'finalHostIndexByteIdentityClaimed':False,
           'qualifiedVendorSHA256':VENDOR_SHA,'runtimeObjects':b['runtimeObjects'],
           'bindingSHA256':a.binding_sha256,'bootstrapControllerReadbackSHA256':sha(result.stdout),'helperSHA256':a.helper_sha256,
           'nativeInputsCreated':False,'nativeVerdictCreated':False,'qualificationComplete':False}
  mapraw=enc(mapping);save(out/'transport-map-r11.json',mapraw)
  observed['transportMapSHA256']=sha(mapraw);observed['bootstrapControllerReadbackSHA256']=sha(result.stdout)
  save(out/'current-state-restoration-readback-r11.json',enc(observed))
 print(json.dumps({'phase':a.phase,'executionHost':host,'readbackDirectory':str(out),'bindingSHA256':a.binding_sha256,
                   'nativeInputsCreated':False,'nativeVerdictCreated':False}))
if __name__=='__main__':
 try:main()
 except Exception:
  print('Owner approved V10 transport recovery refused; preserve the attempt and reconcile. No automatic retry.',file=sys.stderr)
  raise SystemExit(1)
