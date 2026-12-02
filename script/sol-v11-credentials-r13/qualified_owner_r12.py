#!/usr/bin/env python3
"""R11 owner transport for the existing authorized inspect/apply rehydration.
No credential is opened during source preparation or inspect. Apply reads only
the previously reviewed owner auth namespace and sends its key through stdin.
"""
import argparse,base64,datetime,hashlib,json,os,pathlib,re,shlex,stat,subprocess,sys,time
P=pathlib.Path(__file__).resolve().parent
OP=pathlib.Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state')
AUTH=pathlib.Path('/Users/gustavoschneiter/.grok/auth.json')
CID='cred_2342217a90011cSCOUs58E33uJ';MIN_VALIDITY=3600
class Refused(Exception):pass
def need(ok,code):
 if not ok:raise Refused(code)
def sha(raw):return hashlib.sha256(raw).hexdigest()

EXPECTED_BRANCH='sol-v10-transport'
RETIRED_RUNS=(46773168140,46811122274)
SESSION_HEADS={
 'ses_ddcdd167effe1eV28PIu3oGtEJ':7447,
 'ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f':38,
 'ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744':125,
}
def validate_host(host):
 need(isinstance(host,dict) and set(host)=={'runID','jobID','attempt','workflowSource','branch'},'exact-actual-host-tuple-required')
 need(all(type(host[k]) is int and host[k]>0 for k in ('runID','jobID','attempt'))
      and host['runID'] not in RETIRED_RUNS and isinstance(host['workflowSource'],str)
      and re.fullmatch('[a-f0-9]{40}',host['workflowSource']) and host['branch']==EXPECTED_BRANCH,'actual-r11-host-required')
def validate_restoration(host,mapping,restored,binding,map_sha,binding_sha):
 validate_host(host)
 need(mapping.get('schema')=='sol-transport-recovery-map-r11'
      and restored.get('schema')=='sol-current-state-restoration-r11'
      and binding.get('schema')=='sol-transport-recovery-binding-r11','r11-proof-schemas-required')
 need(mapping['executionHost']==restored['executionHost']==host and restored['transportMapSHA256']==map_sha
      and restored['bindingSHA256']==mapping['bindingSHA256']==binding_sha
      and restored['nativeInputsCreated'] is False and type(restored['nativeInputsPending']) is int
      and restored['nativeInputsPending']==0,'current-restoration-binding')
 sessions=binding['boundary']['sessions']
 need(isinstance(sessions,list) and len(sessions)==3
      and all(isinstance(s,dict) and isinstance(s.get('id'),str) and type(s.get('head')) is int for s in sessions)
      and {s['id']:s['head'] for s in sessions}==SESSION_HEADS,'exact-7447-38-125-boundary-required')
def enc(x):return (json.dumps(x,sort_keys=True,ensure_ascii=False,allow_nan=False,indent=2)+'\n').encode()
def read(path,private=False):
 need(path.is_absolute() and path.resolve(strict=True)==path,'physical-file-required')
 fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as stream:
  info=os.fstat(stream.fileno());need(stat.S_ISREG(info.st_mode) and info.st_uid==os.getuid() and info.st_nlink==1,'owned-file-required')
  if private:need(not stat.S_IMODE(info.st_mode)&0o077 and info.st_size<1048576,'private-auth-file-required')
  raw=stream.read();after=os.fstat(stream.fileno())
  need((info.st_size,info.st_ino,info.st_mtime_ns,info.st_ctime_ns)==(after.st_size,after.st_ino,after.st_mtime_ns,after.st_ctime_ns),'source-file-changed')
  return raw
def save(path,value):
 raw=enc(value);fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
 with os.fdopen(fd,'wb') as stream:stream.write(raw);stream.flush();os.fsync(stream.fileno())
 return raw
def candidate():
 document=json.loads(read(AUTH,True));need(isinstance(document,dict) and len(document)==1,'auth-account-count-changed')
 namespace,entry=next(iter(document.items()))
 need(re.fullmatch(r'https://auth\.x\.ai::[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}',namespace) and isinstance(entry,dict),'auth-namespace-changed')
 key=entry.get('key');need(isinstance(key,str) and 0<len(key)<16384 and not any(ord(c)<32 or ord(c)==127 for c in key),'auth-key-unavailable')
 expiry=entry.get('expires_at')
 if isinstance(expiry,str):
  parsed=datetime.datetime.fromisoformat(expiry.replace('Z','+00:00'));need(parsed.tzinfo is not None,'auth-expiry-timezone');epoch=parsed.timestamp()
 else:
  need(type(expiry) in (int,float) and expiry>0,'auth-expiry-unavailable');epoch=expiry/1000 if expiry>=100000000000 else expiry
 need(epoch-time.time()>=MIN_VALIDITY,'auth-validity-insufficient');return key,epoch
def main():
 os.umask(0o077);p=argparse.ArgumentParser(description=__doc__);p.add_argument('phase',choices=('inspect','apply'))
 for name in ('run','job','attempt'):p.add_argument('--'+name,type=int,required=True)
 for name in ('workflow-source','branch','package-manifest-sha256','transport-map','transport-map-sha256','restoration-readback','restoration-readback-sha256','binding','binding-sha256','output-directory'):
  p.add_argument('--'+name,required=True)
 p.add_argument('--inspection-readback');p.add_argument('--inspection-sha256');a=p.parse_args()
 host={'runID':a.run,'jobID':a.job,'attempt':a.attempt,'workflowSource':a.workflow_source,'branch':a.branch}
 validate_host(host)
 mraw=read(P/'package-manifest.json');need(sha(mraw)==a.package_manifest_sha256,'reviewed-package-manifest-required');manifest=json.loads(mraw)
 sources={}
 for entry in manifest['files']:
  raw=read(P/entry['path']);need(sha(raw)==entry['sha256'] and len(raw)==entry['bytes'],'reviewed-source-changed');sources[entry['path']]=raw
 payload={'mode':a.phase,'executionHost':host}
 def asset(name,raw,digest):
  need(sha(raw)==digest,'actual-input-hash-differs');payload[name+'B64']=base64.b64encode(raw).decode();payload[name+'SHA256']=digest
 asset('transportMap',read(pathlib.Path(a.transport_map)),a.transport_map_sha256)
 asset('restoration',read(pathlib.Path(a.restoration_readback)),a.restoration_readback_sha256)
 asset('binding',read(pathlib.Path(a.binding)),a.binding_sha256)
 for name,path in (('nativeSource','credential-native-v10.ts'),('sourceProof','source-proof-v9.json'),('metadataProof','historical-key-metadata-proof.json')):
  asset(name,sources[path],sha(sources[path]))
 mapping=json.loads(base64.b64decode(payload['transportMapB64']));restoration=json.loads(base64.b64decode(payload['restorationB64']))
 binding=json.loads(base64.b64decode(payload['bindingB64']));validate_restoration(host,mapping,restoration,binding,a.transport_map_sha256,a.binding_sha256)
 if a.phase=='apply':
  need(a.inspection_readback is not None and a.inspection_sha256 is not None,'actual-inspection-required')
  iraw=read(pathlib.Path(a.inspection_readback));need(sha(iraw)==a.inspection_sha256,'inspection-hash-mismatch');inspection=json.loads(iraw)
  need(inspection['schema']=='sol-native-credential-rehydration-r11' and inspection['state']=='inspected-not-applied'
       and inspection['executionHost']==host and inspection['credentialID']==CID
       and inspection['transportMapSHA256']==a.transport_map_sha256
       and inspection['restorationReadbackSHA256']==a.restoration_readback_sha256
       and inspection['bindingSHA256']==a.binding_sha256,'inspection-binding-mismatch')
  payload['inspectionSHA256']=a.inspection_sha256
 else:need(a.inspection_readback is None and a.inspection_sha256 is None,'inspect-cannot-use-apply-inputs')
 out=pathlib.Path(a.output_directory);need(not out.exists(),'exclusive-operation-directory-required');out.mkdir(mode=0o700)
 remote=sources['rehydrate-credential-remote-r11.py'];remote_sha=sha(remote)
 save(out/'operation-attempt.local.json',{'schema':'sol-credential-rehydration-local-attempt-r11','phase':a.phase,'executionHost':host,
      'packageManifestSHA256':sha(mraw),'remoteSourceSHA256':remote_sha,'transportMapSHA256':a.transport_map_sha256,
      'restorationReadbackSHA256':a.restoration_readback_sha256,'inspectionSHA256':a.inspection_sha256,
      'attemptedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'nativeInputsCreated':False})
 try:
  if a.phase=='apply':
   key,expires=candidate();payload.update(key=key,expiresAtEpoch=expires)
  loader=("import base64,hashlib,io,json,sys; x=json.load(sys.stdin); s=base64.b64decode(x['sourceB64'],validate=True); "
          "assert hashlib.sha256(s).hexdigest()=="+repr(remote_sha)+"; "
          "sys.stdin=io.TextIOWrapper(io.BytesIO(json.dumps(x['payload']).encode()),encoding='utf-8'); "
          "exec(compile(s,'rehydrate-credential-remote-r11.py','exec'),{'__name__':'__main__'})")
  packet=json.dumps({'sourceB64':base64.b64encode(remote).decode(),'payload':payload},separators=(',',':')).encode()
  run=subprocess.run([str(OP/'sol-ratified-ssh'),str(a.run),'python3 -c '+shlex.quote(loader)],input=packet,capture_output=True,timeout=480)
  try:answer=json.loads(run.stdout)
  except Exception:raise Refused('remote-result-uncertain') from None
  need(run.returncode==0 and set(answer)=={'state','receipt','receiptSHA256'},'remote-operation-refused-reconcile')
  receipt=answer['receipt'];expected='inspected-not-applied' if a.phase=='inspect' else 'rehydrated-existing-id'
  need(receipt['schema']=='sol-native-credential-rehydration-r11' and receipt['executionHost']==host and receipt['state']==expected
       and receipt['credentialID']==CID and receipt['transportMapSHA256']==a.transport_map_sha256
       and receipt['restorationReadbackSHA256']==a.restoration_readback_sha256 and sha(enc(receipt))==answer['receiptSHA256'],'remote-receipt-binding')
  filename='inspection-readback.json' if a.phase=='inspect' else 'rehydration-readback.json';saved=save(out/filename,receipt)
  completion={'schema':'sol-credential-rehydration-local-completion-r11','state':expected,'phase':a.phase,'executionHost':host,
              'receiptPath':str(out/filename),'receiptSHA256':sha(saved),'nativeInputSubmitted':False,
              'completedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
  save(out/'operation-completion.local.json',completion);print(json.dumps(completion))
 except Exception as error:
  failure={'state':'stopped-reconcile-without-retry','phase':a.phase,'executionHost':host,
           'errorCode':str(error) if isinstance(error,Refused) else 'private-processing-failure'}
  save(out/'operation-failure.local.json',failure);print(json.dumps(failure));raise SystemExit(2)
if __name__=='__main__':
 try:main()
 except Exception:
  print('{"state":"stopped-reconcile-without-retry","errorCode":"private-processing-failure"}');raise SystemExit(2)
