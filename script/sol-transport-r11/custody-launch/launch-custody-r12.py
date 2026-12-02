#!/usr/bin/env python3
"""Root-only immediate custody launch after the actual owner bootstrap readback."""
import argparse,hashlib,importlib.util,json,os,pathlib,re,shlex,shutil,stat,subprocess,sys,time
sys.dont_write_bytecode=True
BASE=pathlib.Path(__file__).resolve().parent
CUSTODY_DIRECTORY=BASE.parent/'custody-source-r12'
MANIFEST_SHA='c6c0323988e106c5df969e5f7a702a06610dee016220258a24c932e23baabbb2'
COMMON_SHA='0cf94e3c15a37e915a2e289d0064edb50b0f3eea08833d34b1835a843d32e752'
PREFLIGHT_SHA='f35791efb6a3153cf289e4bcf00e3297d76c6388609348d417133a03bd4d7edf'
SSH_SHA='6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2'
BASELINE_WAIT_SECONDS=600
BASELINE_POLL_SECONDS=8

def load_common():
 path=CUSTODY_DIRECTORY/'custody_common_r11.py';info=path.lstat()
 if path.resolve(strict=True)!=path or not stat.S_ISREG(info.st_mode) or info.st_uid!=os.getuid() or info.st_nlink!=1 or info.st_mode&0o022:
  raise ValueError('Pinned custody source placement differs')
 if hashlib.sha256(path.read_bytes()).hexdigest()!=COMMON_SHA:raise ValueError('Pinned custody r12 common source differs')
 spec=importlib.util.spec_from_file_location('root_custody_common_r12',path)
 common=importlib.util.module_from_spec(spec);spec.loader.exec_module(common)
 common.verify_package(MANIFEST_SHA)
 return common

def validate_local_proofs(c,host,mapping,binding,bootstrap,binding_sha,bootstrap_sha,helper_sha):
 c.validate_host(host);c.validate_mapping(mapping,host,mapping['pairedCheckpoint'])
 c.need(mapping.get('schema')=='sol-transport-recovery-map-r11'
        and binding.get('schema')=='sol-transport-recovery-binding-r11'
        and bootstrap.get('schema')=='sol-current-state-restoration-r11','Exact r11 proof schemas required')
 c.need(all(isinstance(value,str) and c.HEX64.fullmatch(value) for value in (binding_sha,bootstrap_sha,helper_sha)),
        'Explicit current binding/bootstrap/helper hashes required')
 c.need(mapping['bindingSHA256']==binding_sha==bootstrap['bindingSHA256']
        and mapping['bootstrapControllerReadbackSHA256']==bootstrap_sha
        and mapping['helperSHA256']==helper_sha,'Actual bootstrap/map/source pins differ')
 c.need(bootstrap['executionHost']==host and 'transportMapSHA256' not in bootstrap,
        'Use the actual raw controller bootstrap, not the later map-linked receipt')
 for key in ('sourceHost','parentSessionID','projectID','runtime','case','boundary','currentCase','candidate',
             'configuration','cohort','supplement','installationArchive','pairedCheckpoint','arms','nativeEvidence','pairedFiles','runtimeObjects'):
  c.need(mapping[key]==binding[key],'Mapping differs from explicit binding: '+key)
 for key in ('sourceHost','parentSessionID','projectID','runtime','case','boundary','currentCase','candidate',
             'configuration','cohort','supplement','pairedCheckpoint','arms','nativeEvidence','pairedFiles'):
  c.need(bootstrap[key]==binding[key],'Raw bootstrap differs from explicit binding: '+key)
 c.need(bootstrap.get('nativeInputsCreated') is False and bootstrap.get('nativeVerdictCreated') is False
        and bootstrap.get('qualificationComplete') is False and bootstrap.get('runtimeProcessPresent') is False
        and type(bootstrap.get('nativeInputsPending')) is int and bootstrap['nativeInputsPending']==0,
        'Actual bootstrap crossed the cold boundary')
 c.need(bootstrap.get('restoredCredentials')=={'count':9,'nonPlaceholderValues':0,'activeCredentialID':'cred_2342217a90011cSCOUs58E33uJ'}
        and bootstrap.get('preservation') and all(value is True for value in bootstrap['preservation'].values()),
        'Cold placeholder/preservation proof differs')
 c.need(mapping.get('nativeInputsCreated') is False and mapping.get('nativeVerdictCreated') is False
        and mapping.get('qualificationComplete') is False,'Mapping cannot claim native authority')

def watcher_argv(c,binding,binding_path,binding_sha,recipient):
 host=binding['executionHost']
 return [sys.executable,str(c.PACKAGE/'custody_watch_r11.py'),'--source-manifest-sha256',MANIFEST_SHA,
  '--binding',str(binding_path),'--binding-sha256',binding_sha,'--ssh-helper',str(c.PACKAGE/'custody_ssh_r11.py'),
  '--run-id',str(host['runID']),'--remote-root',c.REMOTE_ROOT,'--checkpoint-operator-relative','operator/sol-native-checkpoint.py',
  '--directory',binding['checkpointDirectory'],'--recipient',recipient,'--session-id',c.SESSION,'--project-id',c.PROJECT,
  '--interval-seconds','180','--max-runtime-seconds','18000','--max-consecutive-failures','3','--technical-state','running']

def main():
 os.umask(0o077);p=argparse.ArgumentParser(description=__doc__)
 for name in ('mapping','mapping-sha256','source-manifest-sha256','workflow-source','branch',
              'binding','binding-sha256','bootstrap-readback','bootstrap-readback-sha256','helper-sha256'):
  p.add_argument('--'+name,required=True)
 for name in ('run','job','attempt'):p.add_argument('--'+name,required=True,type=int)
 a=p.parse_args();c=load_common()
 package=c.verified_json(BASE/'source-manifest.json',a.source_manifest_sha256,True)
 c.need(package['schema']=='sol-root-custody-launch-source-r12'
        and package['custodySourceManifestSHA256']==MANIFEST_SHA,'Launcher/custody source dependency differs')
 for row in package['files']:
  relative=pathlib.Path(row['path'])
  c.need(not relative.is_absolute() and '..' not in relative.parts and relative.as_posix()==row['path'])
  c.need(c.digest(BASE/relative)==row['sha256'] and c.regular(BASE/relative).stat().st_size==row['bytes'],'Launcher source differs')
 mapping=c.verified_json(a.mapping,a.mapping_sha256,True)
 binding=c.verified_json(a.binding,a.binding_sha256,True)
 bootstrap=c.verified_json(a.bootstrap_readback,a.bootstrap_readback_sha256,True)
 host={'runID':a.run,'jobID':a.job,'attempt':a.attempt,'workflowSource':a.workflow_source,'branch':a.branch}
 validate_local_proofs(c,host,mapping,binding,bootstrap,a.binding_sha256,a.bootstrap_readback_sha256,a.helper_sha256)
 # Resolve every static/local prerequisite before entering the timed baseline path.
 source=c.regular(BASE/'next_host_preflight_r11.py').read_text()
 c.need(c.sha(source.encode())==PREFLIGHT_SHA,'Qualified cold preflight changed')
 ssh=c.CUSTODY_ROOT.parent/'sol-ratified-ssh'
 c.need(c.digest(ssh)==SSH_SHA and os.access(ssh,os.X_OK),'Ratified SSH source or mode differs')
 c.need(pathlib.Path('/usr/local/bin/gh').is_file() and os.access('/usr/local/bin/gh',os.X_OK),'Baseline metadata CLI unavailable')
 qualified=c.CUSTODY_ROOT/'sol-native-checkpoint-watch-d32765ac.py'
 c.need(c.digest(qualified)==c.QUALIFIED_SHA,'Qualified watcher source differs')
 recipient=c.regular(c.CUSTODY_ROOT/'checkpoint-recipient.txt').read_text().strip()
 c.need(re.fullmatch(r'age1[a-z0-9]{58}',recipient),'Actual public checkpoint recipient differs')
 c.regular(c.KEY_PATH,True) # Metadata only; do not open the private key.
 route=pathlib.Path('/private/tmp/sol-native-reopen')/('host-'+str(a.run))
 binary=pathlib.Path('/private/tmp/sol-native-reopen/cloudflared')
 route_binding={'executionHost':host,'routeDirectory':str(route),
  'routeSHA256':{name:c.digest(route/name,True) for name in ('hostname','username','known_hosts')},
  'cloudflaredPath':str(binary),'cloudflaredSHA256':c.digest(binary)}
 c.route(route_binding)
 adapter=c.PACKAGE/'custody_ssh_r11.py';adapter.chmod(0o700)
 c.need(os.access(adapter,os.X_OK),'Qualified custody adapter is not executable')
 minimum=3*mapping['pairedCheckpoint']['ciphertextBytes']+512*1024*1024
 available=shutil.disk_usage(c.CUSTODY_ROOT).free;c.need(available>=minimum,'Insufficient measured custody space')
 out=c.CUSTODY_ROOT/('tutubom-custody-r11-'+str(a.run));out.mkdir(mode=0o700);c.sync_directory(out.parent)
 provenance={'executionHost':host,'mappingSHA256':a.mapping_sha256,'restorationBindingSHA256':a.binding_sha256,
  'bootstrapControllerReadbackSHA256':a.bootstrap_readback_sha256,'helperSHA256':a.helper_sha256,
  'rootLauncherSourceManifestSHA256':a.source_manifest_sha256,'custodySourceManifestSHA256':MANIFEST_SHA}
 c.save_new(out/'root-launch-attempt.json',{'createdAt':c.now(),**provenance,'sourceManifestSHA256':a.source_manifest_sha256,'automaticRetryPermitted':False,'nativeInputSubmitted':False})
 boot='import hashlib,json,sys\ne=json.load(sys.stdin)\nassert hashlib.sha256(e["source"].encode()).hexdigest()=='+repr(PREFLIGHT_SHA)+'\ng={"__name__":"next_host_preflight_r11"}\nexec(compile(e["source"],"<reviewed-cold-preflight-r11>","exec"),g)\nprint(json.dumps(g["inspect"](e["mapping"])),flush=True)\n'
 command=[str(ssh),str(a.run),shlex.join(['python3','-c',boot])]
 deadline=time.monotonic()+BASELINE_WAIT_SECONDS
 while True:
  with (out/'preflight-error.private.log').open('ab') as error:
   r=subprocess.run(command,input=c.encode({'source':source,'mapping':mapping}),stdout=subprocess.PIPE,stderr=error,timeout=60)
   error.flush();os.fsync(error.fileno())
  c.need(r.returncode==0 and len(r.stdout)<4000000,'Cold preflight refused; reconcile without launch retry')
  observed=c.parse(r.stdout);c.need(observed['executionHost']==host)
  if observed['flags']['restore-verified'] and observed['flags']['baseline-accepted.json']:break
  c.need(time.monotonic()<deadline,'Actual baseline wait expired')
  print(json.dumps({'state':'WAITING_FOR_BASELINE','runID':a.run}),flush=True);time.sleep(BASELINE_POLL_SECONDS)
 baseline=observed['baseline']
 c.need(re.fullmatch(r'[1-9][0-9]*',baseline['artifactID']) and c.HEX64.fullmatch(baseline['artifactDigest']))
 r=subprocess.run(['/usr/local/bin/gh','api','repos/gustavomhss/hugr-orchestra/actions/artifacts/'+baseline['artifactID']],capture_output=True,timeout=60)
 c.need(r.returncode==0,'Actual baseline metadata unavailable')
 metadata=c.parse(r.stdout);metadata_path=out/'baseline-artifact-metadata.json';c.save_new(metadata_path,metadata)
 prestart=out/'baseline-prestart-readback-r11.json';c.save_new(prestart,observed)
 custody_binding={'schema':'sol-custody-binding-r11','sourceManifestSHA256':MANIFEST_SHA,**route_binding,
  'mappingPath':a.mapping,'mappingSHA256':a.mapping_sha256,'sourceCheckpoint':mapping['pairedCheckpoint'],
  'newHostBaselineArtifact':baseline,'baselineMetadataPath':str(metadata_path),'baselineMetadataSHA256':c.digest(metadata_path,True),
  'prestartReadbackPath':str(prestart),'prestartReadbackSHA256':c.digest(prestart,True),
  'outputDirectory':str(out),'checkpointDirectory':str(out/('checkpoints-'+str(a.run))),
  'diagnosticDirectory':str(out/'transport-diagnostics'),'qualifiedWatcherPath':str(qualified),
  'intervalSeconds':180,'maxRuntimeSeconds':18000,'maxConsecutiveFailures':3,'nativeAckMaxAgeSeconds':900}
 binding_path=out/'custody-binding-r11.json';c.save_new(binding_path,custody_binding)
 binding_sha=c.digest(binding_path,True);c.load_binding(binding_path,binding_sha,MANIFEST_SHA)
 available=shutil.disk_usage(out).free;c.need(available>=minimum,'Custody free space changed before launch')
 argv=watcher_argv(c,custody_binding,binding_path,binding_sha,recipient)
 c.save_new(out/'watcher-launch-intent-r11.json',{'createdAt':c.now(),**provenance,'bindingSHA256':binding_sha,'sourceManifestSHA256':MANIFEST_SHA,
  'minimumFreeBytes':minimum,'freeBytes':available,'automaticRetryPermitted':False})
 log_path=out/('checkpoint-watch-'+str(a.run)+'.log')
 with log_path.open('xb') as log:child=subprocess.Popen(argv,stdin=subprocess.DEVNULL,stdout=log,stderr=log,start_new_session=True)
 proof={'schema':'sol-root-custody-launch-readback-r11','sourceRevision':'r12','startedAt':c.now(),**provenance,
  'pid':child.pid,'logPath':str(log_path),'bindingPath':str(binding_path),'bindingSHA256':binding_sha,'sourceManifestSHA256':MANIFEST_SHA,
  'mappingPath':a.mapping,'qualifiedWatcherSHA256':c.QUALIFIED_SHA,'newHostBaselineArtifact':baseline,
  'intervalSeconds':180,'firstDurableAcknowledgmentObserved':False,'nativeInputSubmitted':False,'runtimeStartRequestedDirectly':False}
 c.save_new(out/'watcher-launch-readback-r11.json',proof)
 print(json.dumps({'state':'WATCHER_LAUNCHED_ONCE_FIRST_ACK_REQUIRED','executionHost':host,'pid':child.pid,'readbackDirectory':str(out)}),flush=True)

if __name__=='__main__':
 try:main()
 except Exception:
  print('Custody launch refused; preserve its attempt and reconcile without automatic retry.',file=sys.stderr)
  raise SystemExit(1)
