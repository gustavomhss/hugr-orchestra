#!/usr/bin/env python3
"""Attach only an actual new Actions route artifact; no SSH or runtime operation."""
import argparse,base64,datetime,json,os,pathlib,stat,subprocess,sys,zipfile
import cold_stage_common_r11 as c
P=pathlib.Path(__file__).resolve().parent
def api(path):
 run=subprocess.run(['gh','api','repos/'+c.REPO+'/'+path],capture_output=True,timeout=60)
 c.need(run.returncode==0 and len(run.stdout)<16*1024*1024,'GitHub metadata unavailable');return json.loads(run.stdout),run.stdout
def main():
 os.umask(0o077);p=argparse.ArgumentParser(description=__doc__)
 for name in ('run','job','attempt','route-artifact-id'):p.add_argument('--'+name,type=int,required=True)
 for name in ('workflow-source','route-artifact-sha256','package-manifest-sha256','prepared-directory','preparation-sha256','output-directory'):p.add_argument('--'+name,required=True)
 a=p.parse_args();c.package(P,a.package_manifest_sha256);identity=c.host(a.run,a.job,a.attempt,a.workflow_source)
 prepared,b,files=c.prepared(pathlib.Path(a.prepared_directory),a.preparation_sha256)
 out=pathlib.Path(a.output_directory);c.need(not out.exists(),'New exclusive attachment evidence directory required');out.mkdir(mode=0o700)
 c.save(out/'attachment-attempt.json',{'schema':'sol-r11-attachment-attempt','executionHost':identity,'routeArtifactID':a.route_artifact_id,
          'routeArtifactSHA256':a.route_artifact_sha256,'preparationSHA256':a.preparation_sha256,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat()})
 run,runraw=api('actions/runs/'+str(a.run));job,jobraw=api('actions/jobs/'+str(a.job));artifact,araw=api('actions/artifacts/'+str(a.route_artifact_id))
 c.check_api(run,job,artifact,identity,a.route_artifact_id,a.route_artifact_sha256)
 c.save(out/'actual-run.json',runraw);c.save(out/'actual-job.json',jobraw);c.save(out/'actual-route-artifact.json',araw)
 source_receipts=[]
 for relative in ('.github/workflows/sol-native-resume.yml','script/sol-native-transport-recovery-r11.py','script/sol-native-rehost-v10-qualified.py'):
  remote,raw=api('contents/'+relative+'?ref='+a.workflow_source)
  value=base64.b64decode(remote['content'],validate=False);expected=files['repository/'+relative]
  c.need(len(value)==expected['bytes'] and c.sha(value)==expected['sha256'],'Actual workflow commit does not contain prepared source')
  source_receipts.append({'path':relative,'gitBlob':remote['sha'],'bytes':len(value),'sha256':c.sha(value),'apiReadbackSHA256':c.sha(raw)})
 archive_path=out/'route-artifact.zip'
 with archive_path.open('xb') as stream:
  fetched=subprocess.run(['gh','api','repos/'+c.REPO+'/actions/artifacts/'+str(a.route_artifact_id)+'/zip'],stdout=stream,stderr=subprocess.PIPE,timeout=120)
  stream.flush();os.fsync(stream.fileno())
 c.need(fetched.returncode==0 and archive_path.stat().st_size<=1024*1024 and c.digest(archive_path)==a.route_artifact_sha256,'Actual route archive digest differs')
 archive_path.chmod(0o400)
 with zipfile.ZipFile(archive_path) as archive:
  entries=archive.infolist();c.need(len(entries)==7 and {x.filename for x in entries}==c.ROUTE,'Route archive roster differs')
  c.need(all(not x.is_dir() and 0<x.file_size<=8192 and (x.external_attr>>16)&0o170000 in (0,stat.S_IFREG) for x in entries),'Unsafe route member')
  contents={x.filename:archive.read(x) for x in entries}
 route=c.validate_route(contents)
 base=pathlib.Path('/tmp/sol-native-reopen').resolve(strict=True);info=base.lstat()
 c.need(stat.S_ISDIR(info.st_mode) and info.st_uid==os.getuid() and not info.st_mode&0o022,'Existing trusted tunnel root differs')
 target=base/('host-'+str(a.run));c.need(not target.exists() and not target.is_symlink(),'New route directory already exists; reconcile')
 target.mkdir(mode=0o700)
 for name,raw in contents.items():c.save(target/name,raw)
 receipt={'schema':'sol-r11-cold-attachment-readback','executionHost':identity,'routeArtifactID':a.route_artifact_id,
          'routeArtifactSHA256':a.route_artifact_sha256,'routeArtifactBytes':archive_path.stat().st_size,'routeDirectory':str(target),
          'route':route,'routeFiles':[{'name':name,'bytes':len(raw),'sha256':c.sha(raw)} for name,raw in contents.items()],
          'preparationSHA256':a.preparation_sha256,'bindingSHA256':prepared['bindingSHA256'],
          'helperSHA256':files['repository/script/sol-native-transport-recovery-r11.py']['sha256'],
          'qualifiedVendorSHA256':files['repository/script/sol-native-rehost-v10-qualified.py']['sha256'],'workflowSourcesVerified':source_receipts,
          'runAPIReadbackSHA256':c.sha(runraw),'jobAPIReadbackSHA256':c.sha(jobraw),'artifactAPIReadbackSHA256':c.sha(araw),
          'completedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sshExecuted':False,'nativeInputsCreated':False}
 raw=c.encode(receipt);c.save(out/'attachment-readback-r11.json',raw);print(json.dumps({'state':'ACTUAL_NEW_HOST_ROUTE_BOUND','readback':str(out/'attachment-readback-r11.json'),'readbackSHA256':c.sha(raw),'executionHost':identity}))
if __name__=='__main__':
 try:main()
 except Exception:
  print('Cold-host attachment refused; preserve attempt and reconcile without overwrite or automatic retry.',file=sys.stderr);raise SystemExit(2)
