#!/usr/bin/env python3
"""Exclusive cold-host file staging. Does not start runtime or submit native input."""
import argparse,base64,datetime,hashlib,importlib.util,json,os,pathlib,socket,stat,sys,zipfile
ROOT=pathlib.Path('/home/runner/work/_temp/sol-native-recovery')
OUT=ROOT/'operator/cold-staging-r11'
PUBLIC={'recipient.agepub':{'bytes':63,'sha256':'647a4ae36611483d04f2a31234f7df31976ab9140b8896c036dd83fbc735295b'},
        'hosted-review-public-key':{'bytes':60,'sha256':'79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a'}}
def need(ok,message):
 if not ok:raise ValueError(message)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def encoded(x):return (json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode()
def read(path,limit=4000000):
 info=path.lstat();need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and info.st_uid==os.getuid() and info.st_nlink==1 and info.st_size<=limit,'Owned bounded regular file required')
 return path.read_bytes()
def digest(path):
 info=path.lstat();need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and info.st_uid==os.getuid() and info.st_nlink==1,'Owned regular checkpoint required')
 h=hashlib.sha256()
 with path.open('rb') as stream:
  for block in iter(lambda:stream.read(8*1024*1024),b''):h.update(block)
 return h.hexdigest()
def absent():
 for name in ('orchestra.sqlite','orchestra.pid','runtime-ready','server-password','restore-verified','operator/upload-complete','config/orchestra/orchestra.json'):
  path=ROOT/name;need(not path.exists() and not path.is_symlink(),'Cold bootstrap boundary already crossed')
 with socket.socket() as s:s.settimeout(1);need(s.connect_ex(('127.0.0.1',1456))!=0,'Native runtime already listens')
def main():
 os.umask(0o077);p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--phase',required=True,choices=('public','checkpoint','complete'))
 for name in ('run','job','attempt','route-artifact-id'):p.add_argument('--'+name,type=int,required=True)
 for name in ('workflow-source','route-artifact-sha256','helper-sha256','binding-sha256'):p.add_argument('--'+name,required=True)
 p.add_argument('--private-readback-sha256');a=p.parse_args()
 a.branch='sol-v10-transport'
 host={'runID':a.run,'jobID':a.job,'attempt':a.attempt,'workflowSource':a.workflow_source,'branch':a.branch}
 need(all(type(host[k]) is int and host[k]>0 for k in ('runID','jobID','attempt')) and a.run not in (46773168140,46811122274) and a.job not in (143091863607,143221740085),'Actual distinct host required')
 actual=json.loads(read(ROOT/'operator/execution-source.json'))
 need(actual=={k:host[k] for k in ('runID','attempt','workflowSource','branch')},'Actual workflow/run binding differs')
 helper=ROOT/'operator/sol-native-transport-recovery-r11.py';need(sha(read(helper))==a.helper_sha256,'Reviewed helper source differs')
 spec=importlib.util.spec_from_file_location('cold_rehost',helper);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
 need(m.git(m.RUNTIME,'rev-parse','HEAD').decode().strip()==m.REV and m.git(m.RUNTIME,'rev-parse','HEAD^{tree}').decode().strip()==m.TREE,'Runtime commit/tree differs from reviewed pins')
 identity={'executionHost':host,'routeArtifactID':a.route_artifact_id,'routeArtifactSHA256':a.route_artifact_sha256,
           'bindingSHA256':a.binding_sha256,'helperSHA256':a.helper_sha256}
 absent()
 if a.phase=='public':
  m.cold();need(not OUT.exists() and not OUT.is_symlink(),'Public staging already attempted')
  raw=sys.stdin.buffer.read(65537);need(len(raw)<=65536,'Public input envelope too large');payload=json.loads(raw)
  need(payload['identity']==identity,'Public attachment identity differs')
  values={}
  for name,pin in PUBLIC.items():
   value=base64.b64decode(payload['files'][name],validate=True);need(len(value)==pin['bytes'] and sha(value)==pin['sha256'],'Original public input bytes differ');values[name]=value
  values['actions-job-id']=(str(a.job)+'\n').encode()
  for name in values:need(not (ROOT/'operator'/name).exists() and not (ROOT/'operator'/name).is_symlink(),'Public destination already exists')
  OUT.mkdir(mode=0o700)
  m.write_new(OUT/'public-stage-attempt.json',encoded({**identity,'state':'attempted','nativeInputsCreated':False}),0o400)
  for name,value in values.items():m.write_new(ROOT/'operator'/name,value,0o400)
  observed=m.host(a);need(observed==host,'Public staging readback host identity differs')
  receipt={'schema':'sol-r11-public-bootstrap-stage',**identity,'files':[{'path':str(ROOT/'operator'/name),'bytes':len(value),'sha256':sha(value)} for name,value in values.items()],
           'completedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'uploadCompleteCreated':False,'nativeInputsCreated':False}
  m.write_new(OUT/'public-stage-readback.json',encoded(receipt),0o400);print(json.dumps(receipt));return
 need(m.host(a)==host,'Existing marker/source identity differs')
 public=json.loads(read(OUT/'public-stage-readback.json'));need(all(public[k]==v for k,v in identity.items()),'Public stage proof differs')
 for row in public['files']:
  value=read(pathlib.Path(row['path']));need(len(value)==row['bytes'] and sha(value)==row['sha256'],'Staged public bytes changed')
 braw=read(ROOT/'operator/rehost-binding-r11.json');need(sha(braw)==a.binding_sha256,'Restored binding bytes differ from reviewed binding')
 b=m.validate_binding(json.loads(braw))
 private_raw=read(ROOT/'operator/current-private-state-restored-r11.json');need(a.private_readback_sha256 is not None and sha(private_raw)==a.private_readback_sha256,'Actual private install proof required')
 private=json.loads(private_raw)
 need(private['schema']=='sol-private-current-state-restoration-r11' and private['executionHost']==host and private['bindingSHA256']==a.binding_sha256
      and private['sourceHost']==b['sourceHost'] and private['historicalCohortSourceHost']==b['cohort']['sourceHost']
      and private['cohortManifestSHA256']==b['cohort']['manifestSHA256'] and private['supplementManifestSHA256']==b['supplement']['manifestSHA256']
      and private['installationArchiveSHA256']==b['installationArchive']['sha256'] and private['currentCase']==b['currentCase']
      and private['fullSourceFilesystemCaptureClaimed'] is False and private['finalHostIndexByteIdentityClaimed'] is False
      and private['nativeDatabasesPrecreated'] is False and private['runtimeStarted'] is False and private['nativeInputsCreated'] is False,'Private cohort was not restored at this boundary')
 m.state(b,False);cohort=m.verify_cohort_files(b);cp=b['pairedCheckpoint'];destination=ROOT/'checkpoint.zip'
 need(set(cohort)=={'historicalManifestSHA256','historicalEntriesVerified','supplementManifestSHA256','supplementEntriesVerified'}
      and cohort['historicalManifestSHA256']==b['cohort']['manifestSHA256'] and cohort['historicalEntriesVerified']==218
      and cohort['supplementManifestSHA256']==b['supplement']['manifestSHA256'] and cohort['supplementEntriesVerified']==b['supplement']['entryCount']==34,'Composed filesystem verification differs')
 need(cp['sourceKind']=='final-artifact' and cp['pairedReadbackSHA256']=='4bc97097b36e10c97ea165a442f4d11b3dbaf17ef6a2bb58ebffcb539700b476','Final checkpoint provenance differs')
 if a.phase=='checkpoint':
  need(not destination.exists() and not destination.is_symlink(),'Paired checkpoint destination already exists')
  m.write_new(OUT/'checkpoint-upload-attempt.json',encoded({**identity,'privateInstallReadbackSHA256':a.private_readback_sha256,'checkpointID':cp['checkpointID'],'zipSHA256':cp['zipSHA256'],'zipBytes':cp['zipBytes'],'state':'attempted'}),0o400)
  partial=OUT/'checkpoint.upload.partial';fd=os.open(partial,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
  checksum=hashlib.sha256();count=0
  with os.fdopen(fd,'wb') as stream:
   while True:
    block=sys.stdin.buffer.read(min(8*1024*1024,cp['zipBytes']+1-count))
    if not block:break
    count+=len(block);checksum.update(block);stream.write(block);need(count<=cp['zipBytes'],'Paired upload exceeds exact bound')
   stream.flush();os.fsync(stream.fileno())
  need(count==cp['zipBytes'] and checksum.hexdigest()==cp['zipSHA256'],'Paired upload digest/size differs')
  with zipfile.ZipFile(partial) as archive:
   names=archive.namelist();need(len(names)==2 and set(names)==set(cp['pairedFiles'])=={'orchestra.sqlite','authoring.sqlite3'},'Paired archive member roster differs')
   for name,pin in cp['pairedFiles'].items():
    h=hashlib.sha256();size=0
    with archive.open(name) as source:
     for block in iter(lambda:source.read(8*1024*1024),b''):size+=len(block);h.update(block)
    need(size==pin['bytes'] and h.hexdigest()==pin['sha256'],'Paired database member differs')
  absent();partial.chmod(0o400);os.link(partial,destination,follow_symlinks=False);partial.unlink()
  fd=os.open(ROOT,os.O_RDONLY);os.fsync(fd);os.close(fd)
  receipt={'schema':'sol-r11-paired-checkpoint-upload',**identity,'checkpointID':cp['checkpointID'],'sourceKind':cp['sourceKind'],
           'privateInstallReadbackSHA256':a.private_readback_sha256,'zipSHA256':digest(destination),'zipBytes':destination.stat().st_size,
           'pairedFiles':cp['pairedFiles'],'sourceHost':b['sourceHost'],'pairedReadbackSHA256':cp['pairedReadbackSHA256'],
           'cohortManifestSHA256':cohort['historicalManifestSHA256'],'supplementManifestSHA256':cohort['supplementManifestSHA256'],
           'composedFilesystem':cohort,'fullSourceFilesystemCaptureClaimed':False,'nativeDatabasesCreated':False,'uploadCompleteCreated':False,'nativeInputsCreated':False}
  m.write_new(OUT/'checkpoint-upload-readback.json',encoded(receipt),0o400);print(json.dumps(receipt));return
 uploaded_raw=read(OUT/'checkpoint-upload-readback.json');uploaded=json.loads(uploaded_raw)
 need(uploaded['schema']=='sol-r11-paired-checkpoint-upload' and uploaded['sourceKind']==cp['sourceKind']
      and uploaded['sourceHost']==b['sourceHost'] and uploaded['pairedReadbackSHA256']==cp['pairedReadbackSHA256']
      and uploaded['pairedFiles']==cp['pairedFiles'] and uploaded['composedFilesystem']==cohort
      and uploaded['cohortManifestSHA256']==cohort['historicalManifestSHA256'] and uploaded['supplementManifestSHA256']==cohort['supplementManifestSHA256']
      and uploaded['fullSourceFilesystemCaptureClaimed'] is False and uploaded['nativeDatabasesCreated'] is False
      and uploaded['uploadCompleteCreated'] is False and uploaded['nativeInputsCreated'] is False
      and all(uploaded[k]==v for k,v in identity.items()) and uploaded['privateInstallReadbackSHA256']==a.private_readback_sha256
      and uploaded['checkpointID']==cp['checkpointID'] and uploaded['zipSHA256']==cp['zipSHA256'] and uploaded['zipBytes']==cp['zipBytes'],'Actual paired upload proof differs')
 need(destination.stat().st_size==cp['zipBytes'] and digest(destination)==cp['zipSHA256'],'Staged paired checkpoint changed')
 absent()
 ready={'schema':'sol-r11-cold-inputs-ready',**identity,'privateInstallReadbackSHA256':a.private_readback_sha256,
        'checkpointUploadReadbackSHA256':sha(uploaded_raw),'checkpointID':cp['checkpointID'],'zipSHA256':cp['zipSHA256'],
        'sourceHost':b['sourceHost'],'pairedReadbackSHA256':cp['pairedReadbackSHA256'],
        'cohortManifestSHA256':cohort['historicalManifestSHA256'],'supplementManifestSHA256':cohort['supplementManifestSHA256'],
        'composedFilesystem':cohort,'fullSourceFilesystemCaptureClaimed':False,
        'observedBeforeMarker':{'nativeDatabasesAbsent':True,'runtimeAbsent':True,'globalConfigAbsent':True,'approvedCleanCasePreserved':True},
        'nativeInputsCreated':False,'observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
 m.write_new(OUT/'inputs-ready-readback.json',encoded(ready),0o400)
 # Last cold-host write. The workflow owns DB restore and idle startup after this.
 marker=b'paired current-state inputs complete\n'
 m.write_new(ROOT/'operator/upload-complete',marker,0o400)
 print(json.dumps({**ready,'schema':'sol-r11-upload-complete-readback','uploadCompleteCreated':True,'markerSHA256':sha(marker),'workflowControllerMayProceed':True}))
if __name__=='__main__':
 try:main()
 except Exception:
  print('Cold staging refused; retain partial files and attempt evidence. No overwrite or automatic retry.',file=sys.stderr);raise SystemExit(2)
