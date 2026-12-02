#!/usr/bin/env python3
"""Stage public inputs, paired ZIP, then the final marker in separate explicit phases."""
import argparse,base64,datetime,json,os,pathlib,shlex,subprocess,sys
import cold_stage_common_v10 as c
P=pathlib.Path(__file__).resolve().parent
def main():
 os.umask(0o077);p=argparse.ArgumentParser(description=__doc__);p.add_argument('phase',choices=('public','checkpoint','complete'))
 for name in ('run','job','attempt','route-artifact-id'):p.add_argument('--'+name,type=int,required=True)
 for name in ('workflow-source','route-artifact-sha256','package-manifest-sha256','attachment-readback','attachment-sha256',
              'prepared-directory','preparation-sha256','output-directory'):p.add_argument('--'+name,required=True)
 p.add_argument('--private-install-readback');p.add_argument('--private-install-sha256')
 p.add_argument('--paired-readback');p.add_argument('--paired-readback-sha256')
 a=p.parse_args();c.package(P,a.package_manifest_sha256);host=c.host(a.run,a.job,a.attempt,a.workflow_source)
 pre,b,files=c.prepared(pathlib.Path(a.prepared_directory),a.preparation_sha256)
 ar=c.read(pathlib.Path(a.attachment_readback));c.need(c.sha(ar)==a.attachment_sha256,'Actual attachment receipt hash required');attachment=json.loads(ar)
 c.need(attachment['schema']=='sol-v10-cold-attachment-readback' and attachment['executionHost']==host
        and attachment['routeArtifactID']==a.route_artifact_id and attachment['routeArtifactSHA256']==a.route_artifact_sha256
        and attachment['preparationSHA256']==a.preparation_sha256 and attachment['bindingSHA256']==pre['bindingSHA256'],'Attachment/prepared source binding differs')
 helper_sha=files['repository/script/sol-native-rehost-v10.py']['sha256'];c.need(helper_sha==attachment['helperSHA256'],'Attached helper source differs')
 route=pathlib.Path(attachment['routeDirectory']);expected=pathlib.Path('/tmp/sol-native-reopen').resolve(strict=True)/('host-'+str(a.run));c.need(route==expected,'Trusted route path differs')
 for row in attachment['routeFiles']:
  value=c.read(route/row['name']);c.need(len(value)==row['bytes'] and c.sha(value)==row['sha256'],'Bound route file changed')
 identity={'executionHost':host,'routeArtifactID':a.route_artifact_id,'routeArtifactSHA256':a.route_artifact_sha256,'bindingSHA256':pre['bindingSHA256'],'helperSHA256':helper_sha}
 private=None;checkpoint=None
 if a.phase!='public':
  c.need(a.private_install_readback is not None and a.private_install_sha256 is not None,'Actual private installation proof required')
  raw=c.read(pathlib.Path(a.private_install_readback));c.need(c.sha(raw)==a.private_install_sha256,'Private installation receipt hash differs');private=json.loads(raw)
  c.need(private['schema']=='sol-private-current-state-restoration-v10' and private['executionHost']==host and private['bindingSHA256']==pre['bindingSHA256']
         and private['cohortManifestSHA256']==b['cohort']['manifestSHA256'] and private['nativeDatabasesPrecreated'] is False
         and private['runtimeStarted'] is False and private['nativeInputsCreated'] is False,'Actual cold private installation did not complete')
  c.need(a.paired_readback is not None and a.paired_readback_sha256 is not None,'Verified paired transport readback required')
  raw=c.read(pathlib.Path(a.paired_readback));c.need(c.sha(raw)==a.paired_readback_sha256,'Paired readback hash differs');paired=json.loads(raw);cp=b['pairedCheckpoint']
  c.need(paired['schema']=='sol-current-paired-transport-v9' and paired['checkpointID']==cp['checkpointID']
         and paired['transportSHA256']==cp['zipSHA256'] and paired['transportBytes']==cp['zipBytes']
         and paired['pairedFiles']==cp['pairedFiles'] and paired['decryptedReadback'] is True
         and paired['credentialIdentities']==9 and paired['credentialValuesAbsent'] is True,'Actual paired transport binding differs')
  checkpoint=c.regular(pathlib.Path(paired['transportPath']),True)
  c.need(checkpoint.stat().st_size==cp['zipBytes'] and c.digest(checkpoint)==cp['zipSHA256'],'Exact private transport bytes changed')
 else:c.need(a.private_install_readback is None and a.paired_readback is None,'Public stage precedes private installation')
 out=pathlib.Path(a.output_directory);c.need(not out.exists(),'Exclusive phase output directory required');out.mkdir(mode=0o700)
 source=c.read(P/'cold-stage-remote-v10.py');source_sha=c.sha(source)
 args=['--phase',a.phase,'--run',str(a.run),'--job',str(a.job),'--attempt',str(a.attempt),'--workflow-source',a.workflow_source,
       '--route-artifact-id',str(a.route_artifact_id),'--route-artifact-sha256',a.route_artifact_sha256,
       '--helper-sha256',helper_sha,'--binding-sha256',pre['bindingSHA256']]
 if a.phase!='public':args+=['--private-readback-sha256',a.private_install_sha256]
 # Only reviewed source and public identity are in argv. Private ZIP travels stdin.
 loader="import base64,hashlib,sys; s=base64.b64decode(sys.argv[1],validate=True); assert hashlib.sha256(s).hexdigest()==sys.argv[2]; sys.argv=['cold-stage-remote-v10.py']+sys.argv[3:]; exec(compile(s,'cold-stage-remote-v10.py','exec'),{'__name__':'__main__'})"
 command=[str(c.SSH),str(a.run),shlex.join(['python3','-c',loader,base64.b64encode(source).decode(),source_sha,*args])]
 c.save(out/'stage-attempt.json',{'schema':'sol-v10-cold-stage-owner-attempt','phase':a.phase,**identity,'attachmentReadbackSHA256':a.attachment_sha256,
        'privateInstallReadbackSHA256':a.private_install_sha256,'pairedTransportReadbackSHA256':a.paired_readback_sha256,
        'remoteSourceSHA256':source_sha,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'nativeInputsCreated':False})
 if a.phase=='public':
  values={}
  for name,pin in c.PUBLIC.items():
   raw=c.read(c.P9/'public-bootstrap-inputs-v10'/name);c.need(len(raw)==pin['bytes'] and c.sha(raw)==pin['sha256'],'Preserved public bootstrap input differs')
   values[name]=base64.b64encode(raw).decode()
  run=subprocess.run(command,input=json.dumps({'identity':identity,'files':values}).encode(),capture_output=True,timeout=120)
 elif a.phase=='checkpoint':
  with checkpoint.open('rb') as stream:run=subprocess.run(command,stdin=stream,capture_output=True,timeout=300)
 else:run=subprocess.run(command,stdin=subprocess.DEVNULL,capture_output=True,timeout=180)
 if run.returncode:
  c.save(out/'stage-error.private.log',run.stderr,0o600);raise ValueError('Cold stage refused; retain evidence without retry')
 try:result=json.loads(run.stdout)
 except Exception:raise ValueError('Cold stage result is uncertain; do not retry') from None
 expected={'public':'sol-v10-public-bootstrap-stage','checkpoint':'sol-v10-paired-checkpoint-upload','complete':'sol-v10-upload-complete-readback'}[a.phase]
 c.need(result['schema']==expected and all(result[k]==v for k,v in identity.items()) and result['nativeInputsCreated'] is False,'Cold stage result identity differs')
 c.need(result['uploadCompleteCreated']==(a.phase=='complete'),'Final marker state differs')
 raw=c.encode(result);c.save(out/('stage-'+a.phase+'-readback-v10.json'),raw)
 print(json.dumps({'state':'COLD_STAGE_'+a.phase.upper()+'_OBSERVED','executionHost':host,'readback':str(out/('stage-'+a.phase+'-readback-v10.json')),
                   'readbackSHA256':c.sha(raw),'uploadCompleteCreated':result['uploadCompleteCreated'],'nativeInputsCreated':False}))
if __name__=='__main__':
 try:main()
 except Exception:
  print('Cold staging stopped for reconciliation; preserve receipts and partial files. No overwrite or automatic retry.',file=sys.stderr);raise SystemExit(2)
