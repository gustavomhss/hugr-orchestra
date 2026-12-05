#!/usr/bin/env python3
"""Run the reviewed cold operators once, then immediately launch custody; no native input."""
import argparse, datetime, hashlib, importlib.util, json, os, pathlib, re, shlex, shutil, signal, stat, subprocess, sys, time
sys.dont_write_bytecode=True
HERE=pathlib.Path(__file__).resolve().parent
R=pathlib.Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/recovery-20261130')
P10=R/'tutubom-recovery-v10-20261202'
NEW=P10/'transport-recovery-r11'
PREPARED=NEW/'integration-r12'
REMOTE='/home/runner/work/_temp/sol-native-recovery'
SSH=R.parent/'sol-ratified-ssh'
COLD=NEW/'cold-staging-source-r11-r2'
OWNER=NEW/'transport-source'
RESTORE=NEW/'restore-source-r12'
CUSTODY=NEW/'custody-source-r12'
LAUNCHER=NEW/'custody-launch-source-r12'
CIPHER=NEW/'integration/private-reconstruction-r2/approved-v10-reconstruction.zip.age'
PAIRED=P10/'final-host-custody-46811122274/paired-verification-r2/paired-restore-readback.json'
AUDIT=NEW/'operations-46860061545/final-custody-r1/paired-verification/paired-comparison-readback.json'
BINDING_SHA='fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09'
HELPER_SHA='2e931071b34bb85145d1fb193827816906be5b0cb0ce0a574bab3713dabc1bd2'
VENDOR_SHA='2935e9a7fb2c4cbfa6c446c133a08c0ef2b57b69e4a553074d5f3a34cf566823'
COLD_SHA='63c88244a4c35237365f23c5eeb85d03673b01b5b752ce316bf9d463011f239f'
OWNER_SHA='4ba60a0930414572cb28a85b45e81813efb130e5267a1028266fdafd74dca2b0'
RESTORE_SHA='942365fa5b2f8a9f4b4318211aa912b87354144793b42f6c85ff0aff2f82dbbd'
CUSTODY_SHA='c6c0323988e106c5df969e5f7a702a06610dee016220258a24c932e23baabbb2'
PAIRED_SHA='4bc97097b36e10c97ea165a442f4d11b3dbaf17ef6a2bb58ebffcb539700b476'
AUDIT_SHA='7b832538aa7787f8e44a80502352fc4cb4e50edf7aed39d433517e665658858f'
SSH_SHA='6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2'
AGE_SHA='0c2fbcffab91d0af398162a8ed792e096916c8c47c3c400e303904431103f492'
BRANCH='sol-v10-transport'
WAIT_SECONDS=600
POLL_SECONDS=5

def need(ok,message='Cold orchestration evidence differs'):
    if not ok:raise ValueError(message)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def enc(value):return (json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
def regular(path,private=False):
    path=pathlib.Path(path);need(path.is_absolute() and path.resolve(strict=True)==path,'Canonical file required')
    info=path.lstat()
    need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and info.st_uid==os.getuid() and info.st_nlink==1,'Owned regular file required')
    need(not stat.S_IMODE(info.st_mode)&(0o077 if private else 0o022),'File permissions differ')
    return path
def digest(path,private=False):
    path=regular(path,private);before=path.stat();h=hashlib.sha256()
    with path.open('rb') as stream:
        for part in iter(lambda:stream.read(8*1024*1024),b''):h.update(part)
    after=path.stat()
    need((before.st_size,before.st_ino,before.st_mtime_ns)==(after.st_size,after.st_ino,after.st_mtime_ns),'File changed during hashing')
    return h.hexdigest()
def load(path):return json.loads(regular(path).read_bytes())
def save(path,value):
    with pathlib.Path(path).open('xb') as stream:stream.write(enc(value));stream.flush();os.fsync(stream.fileno())
    pathlib.Path(path).chmod(0o400)
def package(directory,filename,expected,schema):
    need(re.fullmatch('[a-f0-9]{64}',expected) and digest(directory/filename)==expected,'Source manifest SHA differs')
    value=load(directory/filename);need(value.get('schema')==schema,'Source package schema differs');seen=set()
    for row in value['files']:
        name=row.get('path',row.get('file'));rel=pathlib.PurePosixPath(name)
        need(name not in seen and not rel.is_absolute() and '..' not in rel.parts and str(rel)==name,'Source path differs');seen.add(name)
        path=directory/name
        need(digest(path)==row['sha256'] and path.stat().st_size==row['bytes'],'Reviewed source bytes differ')
    return value
def host(a):
    need(all(type(v) is int and v>0 for v in (a.run,a.job,a.attempt,a.route_artifact_id)),'Actual positive host/artifact IDs required')
    need(a.run not in (46773168140,46811122274,46860061545) and a.job not in (143091863607,143221740085,143386940244),'A fresh actual execution host is required')
    need(re.fullmatch('[a-f0-9]{40}',a.workflow_source) and a.branch==BRANCH,'Actual workflow source/branch required')
    need(all(re.fullmatch('[a-f0-9]{64}',v) for v in (a.route_artifact_sha256,a.preparation_sha256,a.launcher_manifest_sha256,a.source_manifest_sha256)),'Explicit digests required')
    return {'runID':a.run,'jobID':a.job,'attempt':a.attempt,'workflowSource':a.workflow_source,'branch':a.branch}

def preflight(a):
    h=host(a)
    package(HERE,'source-manifest.json',a.source_manifest_sha256,'sol-cold-orchestration-source-r12')
    package(COLD,'source-manifest.json',COLD_SHA,'sol-cold-host-staging-source-package-r11')
    package(OWNER,'source-manifest.json',OWNER_SHA,'sol-owner-transport-source-manifest-r11')
    package(RESTORE,'source-manifest.json',RESTORE_SHA,'sol-transport-recovery-source-manifest-r11')
    package(CUSTODY,'source-manifest-r11.json',CUSTODY_SHA,'sol-custody-source-package-r11')
    launcher=package(LAUNCHER,'source-manifest.json',a.launcher_manifest_sha256,'sol-root-custody-launch-source-r12')
    need(launcher['custodySourceManifestSHA256']==CUSTODY_SHA,'Launcher custody dependency differs')
    regular(LAUNCHER/'source-manifest.json',True)
    regular(PREPARED/'bound-source/rehost-binding-r11.json',True)
    spec=importlib.util.spec_from_file_location('cold_driver_guards',COLD/'cold_stage_common_r11.py')
    c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
    prepared,b,files=c.prepared(PREPARED,a.preparation_sha256)
    need(prepared['bindingSHA256']==BINDING_SHA and b['sourceHost']=={'runID':46811122274,'jobID':143221740085,'attempt':1},'Historical restoration source differs')
    need(files['repository/script/sol-native-transport-recovery-r11.py']['sha256']==HELPER_SHA
         and files['repository/script/sol-native-rehost-v10-qualified.py']['sha256']==VENDOR_SHA,'Current helper/vendor pins differ')
    need(digest(PAIRED,True)==PAIRED_SHA,'Original paired proof differs');paired=load(PAIRED);c.validate_paired(paired,b,PAIRED_SHA)
    zipped=regular(pathlib.Path(paired['transportPath']),True)
    need(zipped.stat().st_size==b['pairedCheckpoint']['zipBytes'] and digest(zipped,True)==b['pairedCheckpoint']['zipSHA256'],'Original paired ZIP differs')
    need(digest(CIPHER,True)==b['installationArchive']['cipherSHA256']
         and CIPHER.stat().st_size==b['installationArchive']['cipherBytes'],'Composed restoration cipher differs')
    need(digest(AUDIT,True)==AUDIT_SHA,'Stopped host comparison proof differs');audit=load(AUDIT)
    need(audit['sourceRunID']==46860061545 and audit['sourceJobID']==143386940244 and audit['sourceAttempt']==1
         and audit['runtimeStarted'] is False and audit['nativeInputSubmitted'] is False
         and audit['qualifiedPairedRestorePassed'] is True and audit['allTablesEqualToV10Final'] is True,'Stopped host made unaccounted native progress')
    for name,pin in c.PUBLIC.items():
        path=c.P9/'public-bootstrap-inputs-v10'/name
        need(digest(path)==pin['sha256'] and path.stat().st_size==pin['bytes'],'Preserved public input differs')
    need(digest(SSH)==SSH_SHA and os.access(SSH,os.X_OK),'Ratified SSH helper differs')
    need(digest(R/'age-v1.3.2/age')==AGE_SHA and os.access(R/'age-v1.3.2/age',os.X_OK),'Pinned age program differs')
    regular(R/'checkpoint-identity.agekey',True) # Metadata only; no private-key read.
    regular(pathlib.Path('/Users/gustavoschneiter/.ssh/id_ed25519'),True) # Metadata only.
    recipient=regular(R/'checkpoint-recipient.txt').read_text().strip()
    need(re.fullmatch('age1[a-z0-9]{58}',recipient),'Checkpoint recipient differs')
    tunnel=pathlib.Path('/tmp/sol-native-reopen').resolve(strict=True);info=tunnel.stat()
    need(stat.S_ISDIR(info.st_mode) and info.st_uid==os.getuid() and not info.st_mode&0o022,'Trusted route root differs')
    cloudflared=regular(tunnel/'cloudflared');need(os.access(cloudflared,os.X_OK),'Cloudflared is unavailable')
    need(not (tunnel/('host-'+str(a.run))).exists() and not (tunnel/('host-'+str(a.run))).is_symlink(),'Attachment route already exists')
    need(not (R/('tutubom-custody-r11-'+str(a.run))).exists(),'Custody launch was already attempted')
    need(pathlib.Path('/usr/local/bin/gh').is_file() and os.access('/usr/local/bin/gh',os.X_OK) and shutil.which('gh'),'GitHub CLI is unavailable')
    qualified=R/'sol-native-checkpoint-watch-d32765ac.py'
    expected_watcher=load(CUSTODY/'source-manifest-r11.json')['qualifiedWatcherSHA256']
    need(digest(qualified)==expected_watcher,'Qualified checkpoint watcher differs')
    minimum=3*b['pairedCheckpoint']['ciphertextBytes']+512*1024*1024
    free=shutil.disk_usage(R).free;need(free>=minimum,'Insufficient custody disk space')
    out=pathlib.Path(a.output_directory)
    need(out.parent==PREPARED and out.parent.resolve(strict=True)==PREPARED and not out.exists() and not out.is_symlink(),'Fresh output directly under integration-r12 required')
    return {'host':h,'binding':b,'c':c,'preparation':prepared,'out':out,
            'provenance':{'executionHost':h,'preparedDirectory':str(PREPARED),'preparationSHA256':a.preparation_sha256,
            'bindingSHA256':BINDING_SHA,'helperSHA256':HELPER_SHA,'sourceManifestSHA256':a.source_manifest_sha256,
            'coldPackageSHA256':COLD_SHA,'ownerPackageSHA256':OWNER_SHA,'restorePackageSHA256':RESTORE_SHA,
            'custodyPackageSHA256':CUSTODY_SHA,'launcherPackageSHA256':a.launcher_manifest_sha256,
            'failedHostComparisonSHA256':AUDIT_SHA,'pairedReadbackSHA256':PAIRED_SHA,'minimumFreeBytes':minimum,'freeBytes':free,
            'cloudflaredSHA256':digest(cloudflared),'nativeInputsCreated':False,'workflowDispatched':False}}

def run_once(out,name,argv,timeout):
    logs=out/'logs'
    save(logs/(name+'.attempt.json'),{'startedAt':now(),'argv':argv,'timeoutSeconds':timeout,'automaticRetryPermitted':False})
    started=time.monotonic();status=None
    with (logs/(name+'.stdout.private.json')).open('xb') as stdout,(logs/(name+'.stderr.private.log')).open('xb') as stderr:
        child=subprocess.Popen(argv,stdin=subprocess.DEVNULL,stdout=stdout,stderr=stderr,start_new_session=True,
                               env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
        try:status=child.wait(timeout=timeout)
        except BaseException:
            try:os.killpg(child.pid,signal.SIGKILL)
            except ProcessLookupError:
                if child.poll() is None: raise
            child.wait()
            save(logs/(name+'.outcome.json'),{'finishedAt':now(),'completed':False,'uncertain':True,'automaticRetryPermitted':False})
            raise
        finally:
            stdout.flush();stderr.flush();os.fsync(stdout.fileno());os.fsync(stderr.fileno())
    save(logs/(name+'.outcome.json'),{'finishedAt':now(),'returncode':status,'elapsedSeconds':time.monotonic()-started,'automaticRetryPermitted':False})
    need(status==0,'Operator failed; preserve phase and reconcile: '+name)
    path=logs/(name+'.stdout.private.json');need(path.stat().st_size<=4*1024*1024,'Operator response exceeds bound')
    lines=path.read_bytes().splitlines()
    need(bool(lines),'Missing operator response: '+name)
    return json.loads(lines[-1])

BOOTSTRAP_PROBE=r"""
import hashlib,json,os,pathlib,stat,sys
root=pathlib.Path('/home/runner/work/_temp/sol-native-recovery')
expected=json.loads(sys.argv[1])
def regular(path):
 s=path.lstat()
 assert stat.S_ISREG(s.st_mode) and not path.is_symlink() and s.st_uid==os.getuid() and not s.st_mode&0o022 and 0<s.st_size<4000000
 return path
actual=json.loads(regular(root/'operator/execution-source.json').read_bytes())
assert actual=={k:expected[k] for k in ('runID','attempt','workflowSource','branch')}
assert regular(root/'operator/actions-job-id').read_text().strip()==str(expected['jobID'])
assert hashlib.sha256(regular(root/'operator/rehost-binding-r11.json').read_bytes()).hexdigest()==sys.argv[2]
assert hashlib.sha256(regular(root/'operator/sol-native-transport-recovery-r11.py').read_bytes()).hexdigest()==sys.argv[3]
assert not any((root/name).exists() or (root/name).is_symlink() for name in ('orchestra.pid','runtime-ready','checkpoint-ack.json'))
flags={}
for name in ('restore-verified','operator/current-state-restoration-bootstrap-r11.json'):
 path=root/name
 if path.exists() or path.is_symlink():
  regular(path);flags[name]=True
 else:flags[name]=False
print(json.dumps({'state':'READY' if all(flags.values()) else 'WAITING','executionHost':expected,'flags':flags}))
"""

def wait_bootstrap(a,ctx,invoke):
    started=time.monotonic();attempt=0
    while True:
        remaining=WAIT_SECONDS-(time.monotonic()-started);need(remaining>0,'Cold bootstrap marker wait expired')
        attempt+=1
        command=[str(SSH),str(a.run),shlex.join(['python3','-c',BOOTSTRAP_PROBE,json.dumps(ctx['host'],separators=(',',':')),BINDING_SHA,HELPER_SHA])]
        result=invoke('07-bootstrap-wait-'+str(attempt).zfill(3),command,min(45,remaining))
        need(result.get('executionHost')==ctx['host'] and result.get('state') in ('READY','WAITING'),'Read-only bootstrap probe differs')
        flags=result.get('flags')
        need(isinstance(flags,dict) and set(flags)=={'restore-verified','operator/current-state-restoration-bootstrap-r11.json'}
             and all(type(v) is bool for v in flags.values()) and (result['state']=='READY')==all(flags.values()),'Bootstrap flags differ')
        if result['state']=='READY':return result
        remaining=WAIT_SECONDS-(time.monotonic()-started);need(remaining>0,'Cold bootstrap marker wait expired')
        time.sleep(min(POLL_SECONDS,remaining))

def run_chain(a,ctx,invoke,wait=wait_bootstrap,read_json=load,file_digest=digest):
    h=ctx['host'];out=ctx['out'];b=ctx['binding']
    common=['--run',str(a.run),'--job',str(a.job),'--attempt',str(a.attempt),'--workflow-source',a.workflow_source]
    cold=common+['--route-artifact-id',str(a.route_artifact_id),'--route-artifact-sha256',a.route_artifact_sha256,
                 '--package-manifest-sha256',COLD_SHA,'--prepared-directory',str(PREPARED),'--preparation-sha256',a.preparation_sha256]
    owner=common+['--branch',BRANCH,'--binding',str(PREPARED/'bound-source/rehost-binding-r11.json'),
                  '--binding-sha256',BINDING_SHA,'--helper-sha256',HELPER_SHA]
    def checked(result,key,value):
        need(result.get(key)==value and result.get('executionHost')==h,'Operator phase/result identity differs')
    def owner_phase(phase,number,timeout):
        directory=out/(number+'-owner-'+phase)
        argv=[sys.executable,str(OWNER/'owner-transport-r11.py'),'--phase',phase,*owner,'--output-directory',str(directory)]
        if phase=='install':argv+=['--installation-cipher',str(CIPHER)]
        result=invoke(number+'-owner-'+phase,argv,timeout);checked(result,'phase',phase)
        need(result.get('readbackDirectory')==str(directory) and result.get('bindingSHA256')==BINDING_SHA
             and result.get('nativeInputsCreated') is False,'Owner result boundary differs')
        return directory
    attachment_dir=out/'01-attach'
    result=invoke('01-attach',[sys.executable,str(COLD/'attach-cold-host-r11.py'),*cold,'--output-directory',str(attachment_dir)],600)
    checked(result,'state','ACTUAL_NEW_HOST_ROUTE_BOUND')
    attachment=attachment_dir/'attachment-readback-r11.json';attachment_sha=file_digest(attachment)
    need(result.get('readback')==str(attachment) and result.get('readbackSHA256')==attachment_sha,'Attachment receipt differs')
    staged=cold+['--attachment-readback',str(attachment),'--attachment-sha256',attachment_sha]
    def stage(phase,number,timeout,proof=None):
        directory=out/(number+'-'+phase)
        argv=[sys.executable,str(COLD/'stage-cold-inputs-r11.py'),phase,*staged,'--output-directory',str(directory)]
        if proof:
            argv+=['--private-install-readback',str(proof),'--private-install-sha256',file_digest(proof),
                   '--paired-readback',str(PAIRED),'--paired-readback-sha256',PAIRED_SHA]
        result=invoke(number+'-'+phase,argv,timeout);checked(result,'state','COLD_STAGE_'+phase.upper()+'_OBSERVED')
        receipt=directory/('stage-'+phase+'-readback-r11.json')
        need(result.get('readback')==str(receipt) and result.get('readbackSHA256')==file_digest(receipt)
             and result.get('uploadCompleteCreated')==(phase=='complete') and result.get('nativeInputsCreated') is False,'Cold stage receipt differs')
        return receipt
    stage('public','02',180)
    owner_phase('stage','03',120)
    installed=owner_phase('install','04',380)
    private=installed/'private-state-restoration-readback-r11.json'
    ctx['c'].validate_private(read_json(private),b,h,BINDING_SHA)
    stage('checkpoint','05',360,private)
    complete=stage('complete','06',240,private)
    wait(a,ctx,invoke)
    readback=owner_phase('readback','08',90)
    mapping=readback/'transport-map-r11.json';bootstrap=readback/'bootstrap-controller-readback-r11.json'
    mapping_sha=file_digest(mapping);bootstrap_sha=file_digest(bootstrap);m=read_json(mapping)
    need(m['executionHost']==h and m['bindingSHA256']==BINDING_SHA and m['helperSHA256']==HELPER_SHA
         and m['bootstrapControllerReadbackSHA256']==bootstrap_sha,'Actual readback/source mapping differs')
    # No further preparation, large-file hashing or manual boundary occurs here.
    launched=invoke('09-custody-launch',[sys.executable,str(LAUNCHER/'launch-custody-r12.py'),*common,'--branch',BRANCH,
        '--mapping',str(mapping),'--mapping-sha256',mapping_sha,'--binding',str(PREPARED/'bound-source/rehost-binding-r11.json'),
        '--binding-sha256',BINDING_SHA,'--bootstrap-readback',str(bootstrap),'--bootstrap-readback-sha256',bootstrap_sha,
        '--helper-sha256',HELPER_SHA,'--source-manifest-sha256',a.launcher_manifest_sha256],780)
    checked(launched,'state','WATCHER_LAUNCHED_ONCE_FIRST_ACK_REQUIRED')
    need(type(launched.get('pid')) is int and launched['pid']>0
         and launched.get('readbackDirectory')==str(R/('tutubom-custody-r11-'+str(a.run))),'Custody launch receipt differs')
    return {'schema':'sol-cold-orchestration-readback-r12','completedAt':now(),**ctx['provenance'],
            'state':'COLD_RESTORED_AND_CUSTODY_WATCHER_LAUNCHED','attachmentReadback':str(attachment),
            'privateInstallReadback':str(private),'uploadCompleteReadback':str(complete),'ownerReadbackDirectory':str(readback),
            'mappingPath':str(mapping),'mappingSHA256':mapping_sha,'bootstrapControllerReadbackSHA256':bootstrap_sha,
            'custodyReadbackDirectory':launched['readbackDirectory'],'watcherPID':launched['pid'],
            'firstDurableAcknowledgmentObserved':False,'nativeInputsCreated':False,'nativePermissionsChanged':False,
            'runtimeStartRequestedDirectly':False,'automaticMutationRetryPermitted':False}

def orchestrate(a,prepare=preflight):
    ctx=prepare(a) # Every static prerequisite must succeed before output/first phase.
    out=ctx['out'];out.mkdir(mode=0o700);(out/'logs').mkdir(mode=0o700)
    save(out/'driver-attempt.json',{'startedAt':now(),**ctx['provenance'],'automaticMutationRetryPermitted':False})
    try:
        result=run_chain(a,ctx,lambda name,argv,timeout:run_once(out,name,argv,timeout))
        save(out/'driver-readback-r12.json',result);return result
    except BaseException as error:
        save(out/'driver-failure-r12.json',{'failedAt':now(),**ctx['provenance'],'errorType':type(error).__name__,
             'state':'STOPPED_FOR_RECONCILIATION','automaticMutationRetryPermitted':False,'nativeInputsCreated':False})
        raise

def main():
    os.umask(0o077);p=argparse.ArgumentParser(description=__doc__)
    for name in ('run','job','attempt','route-artifact-id'):p.add_argument('--'+name,type=int,required=True)
    for name in ('workflow-source','branch','route-artifact-sha256','preparation-sha256','launcher-manifest-sha256',
                 'source-manifest-sha256','output-directory'):p.add_argument('--'+name,required=True)
    a=p.parse_args();need(sys.platform=='darwin','This source-only prepared owner driver runs only on the authorized Mac')
    result=orchestrate(a)
    print(json.dumps({'state':result['state'],'executionHost':result['executionHost'],'readback':str(pathlib.Path(a.output_directory)/'driver-readback-r12.json'),
                      'watcherPID':result['watcherPID'],'firstDurableAcknowledgmentObserved':False,'nativeInputsCreated':False}))
if __name__=='__main__':
    try:main()
    except Exception:
        print('Cold orchestration stopped; preserve all phase receipts and private logs. No mutation retry or native input.',file=sys.stderr)
        raise SystemExit(1)
