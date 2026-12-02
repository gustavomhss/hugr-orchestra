#!/usr/bin/env python3
"""Root-only orchestration: read cold proof, bind real artifact, launch qualified custody once."""
import argparse,datetime,hashlib,json,os,pathlib,re,shlex,shutil,subprocess,sys,time
sys.dont_write_bytecode=True
BASE=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(BASE.parent/'custody-source'))
import custody_common_r11 as c
MANIFEST_SHA='fcdbf0ab6bd181757f6956bc67682a1b2390d81b477ac207b0cb75662c97e270'
def main():
 os.umask(0o077)
 p=argparse.ArgumentParser()
 for n in ('mapping','mapping-sha256','source-manifest-sha256','workflow-source'):p.add_argument('--'+n,required=True)
 for n in ('run','job','attempt'):p.add_argument('--'+n,required=True,type=int)
 a=p.parse_args()
 package=c.verified_json(BASE/'source-manifest.json',a.source_manifest_sha256,True)
 c.need(package['schema']=='sol-root-custody-launch-source-r11')
 for row in package['files']:c.need(c.digest(BASE/row['path'])==row['sha256'],'Launcher source differs')
 mapping=c.verified_json(a.mapping,a.mapping_sha256,True)
 host={'runID':a.run,'jobID':a.job,'attempt':a.attempt,'workflowSource':a.workflow_source,'branch':'sol-v10-transport'}
 c.validate_host(host);c.validate_mapping(mapping,host,mapping['pairedCheckpoint'])
 c.need(mapping['schema']=='sol-transport-recovery-map-r11')
 out=c.CUSTODY_ROOT/('tutubom-custody-r11-'+str(a.run));out.mkdir(mode=0o700);c.sync_directory(out.parent)
 c.save_new(out/'root-launch-attempt.json',{'createdAt':c.now(),'executionHost':host,'mappingSHA256':a.mapping_sha256,'sourceManifestSHA256':a.source_manifest_sha256,'automaticRetryPermitted':False,'nativeInputSubmitted':False})
 source=c.regular(BASE/'next_host_preflight_r11.py').read_text()
 source_sha=next(row['sha256'] for row in package['files'] if row['path']=='next_host_preflight_r11.py')
 boot='import hashlib,json,sys\ne=json.load(sys.stdin)\nassert hashlib.sha256(e["source"].encode()).hexdigest()=='+repr(source_sha)+'\ng={"__name__":"next_host_preflight_r11"}\nexec(compile(e["source"],"<reviewed-cold-preflight-r11>","exec"),g)\nprint(json.dumps(g["inspect"](e["mapping"])),flush=True)\n'
 ssh=c.CUSTODY_ROOT.parent/'sol-ratified-ssh'
 command=[str(c.regular(ssh)),str(a.run),shlex.join(['python3','-c',boot])]
 deadline=time.monotonic()+600
 while True:
  with (out/'preflight-error.private.log').open('ab') as error:
   r=subprocess.run(command,input=c.encode({'source':source,'mapping':mapping}),stdout=subprocess.PIPE,stderr=error,timeout=60)
   error.flush();os.fsync(error.fileno())
  c.need(r.returncode==0 and len(r.stdout)<4000000,'Cold preflight refused; reconcile without launch retry')
  observed=c.parse(r.stdout);c.need(observed['executionHost']==host)
  if observed['flags']['restore-verified'] and observed['flags']['baseline-accepted.json']:break
  c.need(time.monotonic()<deadline,'Actual baseline wait expired')
  print(json.dumps({'state':'WAITING_FOR_BASELINE','runID':a.run}),flush=True);time.sleep(8)
 baseline=observed['baseline']
 c.need(re.fullmatch(r'[1-9][0-9]*',baseline['artifactID']) and c.HEX64.fullmatch(baseline['artifactDigest']))
 r=subprocess.run(['/usr/local/bin/gh','api','repos/gustavomhss/hugr-orchestra/actions/artifacts/'+baseline['artifactID']],capture_output=True,timeout=60)
 c.need(r.returncode==0,'Baseline metadata unavailable')
 metadata=c.parse(r.stdout)
 metadata_path=out/'baseline-artifact-metadata.json';c.save_new(metadata_path,metadata)
 prestart=out/'baseline-prestart-readback-r11.json';c.save_new(prestart,observed)
 route=pathlib.Path('/private/tmp/sol-native-reopen')/('host-'+str(a.run))
 binary=pathlib.Path('/private/tmp/sol-native-reopen/cloudflared')
 binding={'schema':'sol-custody-binding-r11','sourceManifestSHA256':MANIFEST_SHA,'executionHost':host,
  'mappingPath':a.mapping,'mappingSHA256':a.mapping_sha256,'sourceCheckpoint':mapping['pairedCheckpoint'],
  'newHostBaselineArtifact':baseline,'baselineMetadataPath':str(metadata_path),'baselineMetadataSHA256':c.digest(metadata_path,True),
  'prestartReadbackPath':str(prestart),'prestartReadbackSHA256':c.digest(prestart,True),
  'outputDirectory':str(out),'checkpointDirectory':str(out/('checkpoints-'+str(a.run))),
  'diagnosticDirectory':str(out/'transport-diagnostics'),'qualifiedWatcherPath':str(c.CUSTODY_ROOT/'sol-native-checkpoint-watch-d32765ac.py'),
  'routeDirectory':str(route),'routeSHA256':{n:c.digest(route/n,True) for n in ('hostname','username','known_hosts')},
  'cloudflaredPath':str(binary),'cloudflaredSHA256':c.digest(binary),'intervalSeconds':180,'maxRuntimeSeconds':18000,
  'maxConsecutiveFailures':3,'nativeAckMaxAgeSeconds':900}
 binding_path=out/'custody-binding-r11.json';c.save_new(binding_path,binding)
 binding_sha=c.digest(binding_path,True);c.load_binding(binding_path,binding_sha,MANIFEST_SHA)
 minimum=3*mapping['pairedCheckpoint']['ciphertextBytes']+512*1024*1024;available=shutil.disk_usage(out).free
 c.need(available>=minimum,'Insufficient measured free space for retention and incoming capture')
 recipient=c.regular(c.CUSTODY_ROOT/'checkpoint-recipient.txt').read_text().strip()
 c.need(re.fullmatch(r'age1[a-z0-9]{58}',recipient))
 adapter=c.PACKAGE/'custody_ssh_r11.py';adapter.chmod(0o700)
 argv=[sys.executable,str(c.PACKAGE/'custody_watch_r11.py'),'--source-manifest-sha256',MANIFEST_SHA,'--binding',str(binding_path),'--binding-sha256',binding_sha,
  '--ssh-helper',str(adapter),'--run-id',str(a.run),'--remote-root',mapping['hostRoot'],
  '--checkpoint-operator-relative','operator/sol-native-checkpoint.py','--directory',binding['checkpointDirectory'],
  '--recipient',recipient,'--session-id',mapping['parentSessionID'],'--project-id',mapping['projectID'],
  '--interval-seconds','180','--max-runtime-seconds','18000','--max-consecutive-failures','3','--technical-state','running']
 c.save_new(out/'watcher-launch-intent-r11.json',{'createdAt':c.now(),'executionHost':host,'bindingSHA256':binding_sha,'sourceManifestSHA256':MANIFEST_SHA,'minimumFreeBytes':minimum,'freeBytes':available,'automaticRetryPermitted':False})
 log_path=out/('checkpoint-watch-'+str(a.run)+'.log')
 with log_path.open('xb') as log:child=subprocess.Popen(argv,stdin=subprocess.DEVNULL,stdout=log,stderr=log,start_new_session=True)
 proof={'schema':'sol-root-custody-launch-readback-r11','startedAt':c.now(),'executionHost':host,'pid':child.pid,'logPath':str(log_path),'bindingPath':str(binding_path),'bindingSHA256':binding_sha,'mappingPath':a.mapping,'mappingSHA256':a.mapping_sha256,'qualifiedWatcherSHA256':c.QUALIFIED_SHA,'sourceManifestSHA256':MANIFEST_SHA,'rootLauncherSourceManifestSHA256':a.source_manifest_sha256,'newHostBaselineArtifact':baseline,'intervalSeconds':180,'firstDurableAcknowledgmentObserved':False,'nativeInputSubmitted':False,'runtimeStartRequestedDirectly':False}
 c.save_new(out/'watcher-launch-readback-r11.json',proof)
 print(json.dumps({'state':'WATCHER_LAUNCHED_ONCE_FIRST_ACK_REQUIRED','executionHost':host,'pid':child.pid,'readbackDirectory':str(out)}),flush=True)
if __name__=='__main__':
 try:main()
 except Exception:
  print('Custody launch refused; preserve its attempt and reconcile without automatic retry.',file=sys.stderr)
  raise SystemExit(1)
