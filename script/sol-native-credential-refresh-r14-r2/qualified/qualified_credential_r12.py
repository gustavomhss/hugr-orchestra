#!/usr/bin/env python3
"""Inspect a post-start sealed-placeholder boundary, then update one existing ID.
All SQL in this file is read-only. Credential.Service.update is the sole native
write. Normal runtime initialization is compared to the restored checkpoint and
reported separately; it is never mislabeled as unchanged credential rows.
R11 binds the new transport and clean case. The native TS, private remote
namespace v10, API schema/tag and credential initialization guards stay exact.
"""
import base64,datetime,fcntl,hashlib,importlib.util,json,os,pathlib,re,sqlite3,stat,subprocess,sys,tempfile,time,urllib.error,urllib.request,zipfile
ROOT=pathlib.Path('/home/runner/work/_temp/sol-native-recovery')
DB=ROOT/'orchestra.sqlite';RUNTIME=ROOT/'runtime';OUT=ROOT/'operator/credential-rehydration-v10'
CID='cred_2342217a90011cSCOUs58E33uJ';LABEL='sol-native-tutubom-46773168140'
REV='541ca9da4779a96a11eb6e0df36ec3c9aaf14127';TREE='5151455c82e888bcfdfd019fb46870326bf9de59'
PROOF_SHA='c54b7b59c7cb4ea2ebc052fbc8161bf71a43c3facfbb75d7f6fb2356835a66a5'
META_SHA='dfdc079a9180eb7b1e4bd2f7364a9eb23efe4a0e9072bc29a19e24ea4ec843b1'
HISTORICAL_RECEIPT_SHA='1b560a1e4c73da9edb8885e8a5158e68aaf211fd1e75762a5701693f5c049e95'
NATIVE_SHA='2076457e7f6b2db73e98c93db32116777a5204d70ef3accd3447f773579390ad'
MIN_VALIDITY=3600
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
def canonical(value):
 return json.dumps(value,sort_keys=True,ensure_ascii=False,allow_nan=False,separators=(',',':'),
                   default=lambda x:{'binaryHex':bytes(x).hex()}).encode()
def encoded(value):return (json.dumps(value,sort_keys=True,ensure_ascii=False,allow_nan=False,indent=2)+'\n').encode()
def regular(path,private=False,limit=1024*1024*1024):
 need(path.is_absolute() and path.resolve(strict=True)==path,'physical-file-required')
 fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as stream:
  info=os.fstat(stream.fileno())
  need(stat.S_ISREG(info.st_mode) and info.st_uid==os.getuid() and info.st_nlink==1 and info.st_size<=limit,'owned-bounded-file-required')
  if private:need(not stat.S_IMODE(info.st_mode)&0o077,'private-file-required')
  raw=stream.read();after=os.fstat(stream.fileno())
  need((info.st_dev,info.st_ino,info.st_size,info.st_mtime_ns,info.st_ctime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns),'source-file-changed')
  return raw,info
def save(path,value):
 raw=encoded(value);fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
 with os.fdopen(fd,'wb') as stream:stream.write(raw);stream.flush();os.fsync(stream.fileno())
 fd=os.open(path.parent,os.O_RDONLY);os.fsync(fd);os.close(fd);return raw
def table_digest(db,name):
 q='"'+name.replace('"','""')+'"';cursor=db.execute('SELECT * FROM '+q);columns=[x[0] for x in cursor.description]
 rows=sorted(hashlib.sha256(canonical(list(x))).digest() for x in cursor)
 return {'columns':columns,'count':len(rows),'sha256':sha(canonical(columns)+b'\n'+b''.join(rows))}
def snapshot(path,proof,binding):
 need(path.resolve(strict=True)==path,'database-placement')
 with sqlite3.connect(path.as_uri()+'?mode=ro',uri=True) as db:
  db.execute('PRAGMA query_only=ON');db.execute('BEGIN')
  journal_mode=db.execute('PRAGMA journal_mode').fetchone()[0]
  need(db.execute('PRAGMA quick_check').fetchall()==[('ok',)],'database-integrity')
  names=[r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
  tables={name:table_digest(db,name) for name in names if name!='credential'}
  schema=list(db.execute('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name'))
  cursor=db.execute('SELECT * FROM credential ORDER BY id');columns=[x[0] for x in cursor.description]
  credentials=[]
  for values in cursor:
   row=dict(zip(columns,values));value=row.pop('value');need(isinstance(value,str),'credential-value-shape')
   credentials.append({**row,'valueClass':'placeholder' if value=='{}' else 'sealed' if value.startswith('enc:v1:') else 'other','valueSHA256':sha(value.encode())})
  need(len(credentials)==9 and len({r['id'] for r in credentials})==9,'credential-roster-count')
  target=[r for r in credentials if r['id']==CID]
  need(len(target)==1 and target[0]['integration_id']=='xai' and target[0]['label']==LABEL
       and all(target[0].get(k) is None for k in ('connector_id','method_id','active')),'existing-credential-identity')
  need(db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()==(0,),'pending-native-input')
  need(db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone()==(0,)
       and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()==(0,),'scheduled-native-work')
  for expected in binding['boundary']['sessions']:
   rows=db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq',(expected['id'],)).fetchall()
   digest=hashlib.sha256()
   for row in rows:digest.update(json.dumps(list(row[:4]),ensure_ascii=False,separators=(',',':')).encode()+b'\n')
   need(len(rows)==expected['eventCount'] and rows[-1][1]==expected['head'] and rows[-1][0]==expected['headEventID']
        and rows[-1][4]==expected['sealHash'] and digest.hexdigest()==expected['rawEventsSHA256'],'native-session-boundary-changed')
  journal=list(db.execute('SELECT id,time_completed FROM migration ORDER BY id'));applied={x[0] for x in journal};required=set(proof['migrationIDs'])
  need(required<=applied<=required|{'20260530232709_lovely_romulus'},'pending-native-migration')
  if '__drizzle_migrations' in names:
   cursor=db.execute('SELECT * FROM __drizzle_migrations');legacy_names=[x[0] for x in cursor.description]
   for values in cursor:
    item=dict(zip(legacy_names,values));identity=item.get('name')
    if identity is None:
     timestamp=item.get('created_at');need(type(timestamp) in (int,float),'legacy-migration-date-unrecognized')
     prefix=datetime.datetime.fromtimestamp(timestamp/1000,datetime.timezone.utc).strftime('%Y%m%d%H%M%S')
     matches=[x for x in applied if x.startswith(prefix+'_')];need(len(matches)==1,'legacy-migration-map-unrecognized');identity=matches[0]
    need(identity in applied,'legacy-migration-journal-would-change')
 return {'journalMode':journal_mode,'schemaSHA256':sha(canonical(schema)),'nonCredentialTables':tables,'migrationJournalSHA256':sha(canonical(journal)),
         'credentials':credentials,'parentHead':7447,'currentChildHead':125,'oldChildHead':38,'pendingInputs':0}
def without_credentials(s):return {k:v for k,v in s.items() if k!='credentials'}
def initialization_delta(restored,started):
 need({k:v for k,v in without_credentials(restored).items() if k!='journalMode'}=={k:v for k,v in without_credentials(started).items() if k!='journalMode'},'normal-startup-changed-unrelated-storage')
 need(restored['journalMode'] in ('delete','wal') and started['journalMode']=='wal','normal-startup-journal-boundary')
 old={r['id']:r for r in restored['credentials']};new={r['id']:r for r in started['credentials']}
 need(len(restored['credentials'])==len(started['credentials'])==9 and set(old)==set(new) and len(old)==9,'normal-startup-credential-identities-changed')
 changed=[]
 for identity,row in old.items():
  current=new[identity]
  need(row['valueClass']=='placeholder' and current['valueClass']=='sealed','post-runtime-sealing-not-observed')
  exempt={'valueSHA256','valueClass','time_updated'}
  need({k:v for k,v in row.items() if k not in exempt}=={k:v for k,v in current.items() if k not in exempt},'normal-startup-credential-metadata-changed')
  need(type(current['time_updated']) is int and current['time_updated']>row['time_updated'],'normal-startup-sealing-time-not-advanced')
  changed.append({'credentialID':identity,'columns':['value','time_updated'],'restoredValueSHA256':row['valueSHA256'],
                  'startedCiphertextSHA256':current['valueSHA256'],'restoredTimeUpdated':row['time_updated'],'startedTimeUpdated':current['time_updated']})
 return {'source':'actual paired checkpoint compared with observed post-normal-runtime-start database',
         'restoredJournalMode':restored['journalMode'],'startedJournalMode':started['journalMode'],
         'credentialRowsChangedByObservedInitialization':9,'changes':changed,'otherTablesUnchanged':True,
         'nativeHistoryUnchanged':True,'sealingAuthorNotSeparatelyInstrumented':True,
         'placeholderPlaintextVerification':'performed by supported Cipher.open in the native inspection',
         'otherCredentialRowsUnchangedClaimStartsAt':'post-sealing inspection boundary'}
def same_id_delta(before,after):
 need(without_credentials(before)==without_credentials(after),'rehydration-changed-unrelated-storage')
 old={r['id']:r for r in before['credentials']};new={r['id']:r for r in after['credentials']}
 need(len(before['credentials'])==len(after['credentials'])==9 and set(old)==set(new) and len(old)==9,'credential-roster-changed')
 need(all(old[k]==new[k] for k in old if k!=CID),'other-credential-row-changed')
 changed=sorted(k for k in set(old[CID])|set(new[CID]) if old[CID].get(k)!=new[CID].get(k))
 need(changed==['time_updated','valueSHA256'] and old[CID]['valueClass']==new[CID]['valueClass']=='sealed','target-columns-changed')
 need(type(new[CID]['time_updated']) is int and new[CID]['time_updated']>old[CID]['time_updated']
      and new[CID]['time_updated']<=int(time.time()*1000)+1000,'native-update-time-invalid')
 return ['value','time_updated']
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,request,response,code,message,headers,new_url):return None
def idle():
 raw,_=regular(ROOT/'server-password',True,4096);password=raw.decode().strip();need(password and '\n' not in password,'loopback-auth-unavailable')
 opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
 request=urllib.request.Request('http://127.0.0.1:1456/api/session/active',headers={'Authorization':'Basic '+base64.b64encode(('orchestra:'+password).encode()).decode()})
 try:
  with opener.open(request,timeout=15) as response:need(response.status==200 and json.loads(response.read(65537))=={'data':{}},'native-runtime-active')
 except Refused:raise
 except Exception:raise Refused('native-idle-unavailable') from None
def process_boundary(host):
 pid=int(regular(ROOT/'orchestra.pid',limit=100)[0]);os.kill(pid,0);proc=pathlib.Path('/proc')/str(pid)
 need(os.readlink(proc/'cwd')==str(RUNTIME),'server-working-directory')
 selected={};allowed={'HOME','PATH','XDG_DATA_HOME','XDG_CONFIG_HOME','XDG_STATE_HOME','XDG_CACHE_HOME','ORCHESTRA_DB','ORCHESTRA_INHERIT_CREDENTIALS','ORCHESTRA_CONFIG_DIR','ORCHESTRA_CREDENTIAL_KEY_FILE','GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT','DBUS_SESSION_BUS_ADDRESS'}
 for item in (proc/'environ').read_bytes().split(b'\0'):
  key,sep,value=item.partition(b'=')
  if sep and key.decode(errors='replace') in allowed:selected[key.decode()]=value.decode()
 expected={'XDG_DATA_HOME':str(ROOT/'data'),'XDG_CONFIG_HOME':str(ROOT/'config'),'XDG_STATE_HOME':str(ROOT/'state'),'XDG_CACHE_HOME':str(ROOT/'cache'),
           'ORCHESTRA_DB':str(DB),'ORCHESTRA_INHERIT_CREDENTIALS':'0','GITHUB_RUN_ID':str(host['runID']),'GITHUB_RUN_ATTEMPT':str(host['attempt'])}
 need(all(selected.get(k)==v for k,v in expected.items()) and not selected.get('DBUS_SESSION_BUS_ADDRESS'),'server-environment-binding')
 keyfile=ROOT/'data/orchestra/credential.key'
 need(selected.get('ORCHESTRA_CREDENTIAL_KEY_FILE') in (None,str(keyfile)) and selected.get('ORCHESTRA_CONFIG_DIR') in (None,str(ROOT/'config/orchestra')),'native-storage-path')
 args=[x.decode() for x in (proc/'cmdline').read_bytes().split(b'\0') if x]
 need(args[-6:]==['apps/cli/src/index.ts','serve','--hostname','127.0.0.1','--port','1456'],'server-command')
 binary=pathlib.Path(os.readlink(proc/'exe'));keyraw,keyinfo=regular(keyfile,True,4096)
 need(stat.S_IMODE(keyinfo.st_mode)==0o600,'cipher-file-mode')
 for relative in ('data/orchestra','config/orchestra','state/orchestra','cache/orchestra','data/orchestra/log','data/orchestra/repos','cache/orchestra/bin'):
  path=ROOT/relative;need(path.resolve(strict=True)==path and path.is_dir(),'native-init-directory-absent')
 need(pathlib.Path('/tmp/orchestra').resolve(strict=True)==pathlib.Path('/tmp/orchestra'),'native-temp-root-absent')
 env={k:v for k,v in selected.items() if k in {'HOME','PATH','XDG_DATA_HOME','XDG_CONFIG_HOME','XDG_STATE_HOME','XDG_CACHE_HOME','ORCHESTRA_DB','ORCHESTRA_INHERIT_CREDENTIALS','ORCHESTRA_CONFIG_DIR'}}
 env.update(ORCHESTRA_CREDENTIAL_KEY_FILE=str(keyfile),NO_COLOR='1')
 evidence={'pid':pid,'startTimeTicks':(proc/'stat').read_text().rsplit(')',1)[1].split()[19],
           'executableSHA256':sha(binary.read_bytes()),'commandSHA256':sha(canonical(args)),'selectedEnvironmentSHA256':sha(canonical(selected)),
           'cipherFile':{'sha256':sha(keyraw),'bytes':len(keyraw),'inode':keyinfo.st_ino,'device':keyinfo.st_dev,'mode':0o600},
           'cwdMatches':True,'sameDatabaseAndCipherPaths':True}
 return evidence,str(binary),env
def load_bootstrap_module(mapping):
 helper=ROOT/'operator/sol-native-transport-recovery-r11.py';raw=regular(helper,limit=200000)[0]
 need(sha(raw)==mapping['helperSHA256'],'restoration-helper-source-changed')
 spec=importlib.util.spec_from_file_location('bound_rehost_helper',helper);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
def filesystem_readback(module,binding):
 # Scope only the qualified helper's full-patch filesystem reads. Git inherits
 # this process environment; no repository/global configuration is changed.
 count_raw=os.environ.get('GIT_CONFIG_COUNT')
 need(count_raw is None or re.fullmatch('[0-9]+',count_raw),'git-config-count-unrecognized')
 count=0 if count_raw is None else int(count_raw)
 key='GIT_CONFIG_KEY_'+str(count);value='GIT_CONFIG_VALUE_'+str(count)
 prior={name:os.environ.get(name) for name in ('GIT_CONFIG_COUNT',key,value)}
 try:
  os.environ[key]='diff.autoRefreshIndex';os.environ[value]='false'
  os.environ['GIT_CONFIG_COUNT']=str(count+1)
  filesystem=module.state(binding,False);cohort=module.verify_cohort_files(binding)
  return filesystem,cohort
 finally:
  # Restore presence and exact values, including an inherited dormant slot,
  # before process/native environment inspection, provider probes or native API.
  for name,old in prior.items():
   if old is None:os.environ.pop(name,None)
   else:os.environ[name]=old
def preflight(host,binding,mapping,proof,module):
 need(sys.platform.startswith('linux'),'linux-required')
 actual=json.loads(regular(ROOT/'operator/execution-source.json',limit=16384)[0])
 need(actual=={k:host[k] for k in ('runID','attempt','workflowSource','branch')}
      and regular(ROOT/'operator/actions-job-id',limit=100)[0].decode().strip()==str(host['jobID']),'actual-host-mismatch')
 need((ROOT/'runtime-ready').is_file() and (ROOT/'baseline-accepted.json').is_file(),'normal-runtime-not-ready')
 baseline=json.loads(regular(ROOT/'baseline-accepted.json',limit=16384)[0])
 need(re.fullmatch('[1-9][0-9]*',baseline.get('artifactID','')) and re.fullmatch('[a-f0-9]{64}',baseline.get('artifactDigest','')),'new-host-baseline-artifact-missing')
 ack=json.loads(regular(ROOT/'checkpoint-ack.json',limit=16384)[0]);age=time.time()-ack.get('receivedAt',0)
 need(ack.get('operatorFilesDurable') is True and 0<=age<=900,'owner-custody-not-current')
 need(not os.path.lexists(str(DB)+'.migration-backups.json') and not os.path.lexists(str(DB)+'.migration-work'),'pending-migration-recovery')
 for item in proof['files']:
  raw=regular(RUNTIME/item['path'],limit=1000000)[0];need(sha(raw)==item['sha256'] and len(raw)==item['bytes'],'qualified-source-file-changed')
 need(module.git(RUNTIME,'rev-parse','HEAD').decode().strip()==REV and module.git(RUNTIME,'rev-parse','HEAD^{tree}').decode().strip()==TREE
      and module.git(RUNTIME,'status','--porcelain=v1','--untracked-files=all')==b'','qualified-runtime-changed')
 filesystem,cohort=filesystem_readback(module,binding)
 need(sha(regular(ROOT/'config/orchestra/orchestra.json',limit=200000)[0])==binding['configuration']['sha256'],'effective-config-changed')
 process,binary,env=process_boundary(host);idle();db=snapshot(DB,proof,binding)
 need(db['journalMode']=='wal' and all(r['valueClass']=='sealed' for r in db['credentials']),'post-runtime-sealing-not-observed')
 info=DB.stat()
 return {'filesystem':filesystem,'cohort':cohort,'process':process,'databaseIdentity':{'path':str(DB),'device':info.st_dev,'inode':info.st_ino},'database':db,'baselineArtifact':baseline,
         'custody':{'checkpointID':ack.get('checkpointID'),'receivedAt':ack['receivedAt'],'ageSeconds':age}},binary,env
def stable(value):return {k:v for k,v in value.items() if k!='custody'}
def checkpoint_snapshot(binding,proof):
 checkpoint=ROOT/'checkpoint.zip';raw,_=regular(checkpoint,True)
 cp=binding['pairedCheckpoint'];need(sha(raw)==cp['zipSHA256'] and len(raw)==cp['zipBytes'],'restored-source-checkpoint-differs')
 with zipfile.ZipFile(checkpoint) as archive:
  names=archive.namelist();need(len(names)==2 and set(names)=={'orchestra.sqlite','authoring.sqlite3'},'paired-checkpoint-shape')
  rawdb=archive.read('orchestra.sqlite');pin=cp['pairedFiles']['orchestra.sqlite']
  need(len(rawdb)==pin['bytes'] and sha(rawdb)==pin['sha256'],'paired-native-database-digest')
 with tempfile.TemporaryDirectory(prefix='restore-comparison-',dir=OUT) as directory:
  path=pathlib.Path(directory)/'orchestra.sqlite';fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
  with os.fdopen(fd,'wb') as stream:stream.write(rawdb);stream.flush();os.fsync(stream.fileno())
  result=snapshot(path,proof,binding)
 need(all(x['valueClass']=='placeholder' for x in result['credentials']),'restored-source-is-not-nine-redactions')
 return result
def native(mode,source,binary,env,inspection_sha=None,key=None):
 request={'mode':mode,'credentialID':CID,'providerID':'xai','label':LABEL,'keyMetadata':{'type':'key'},'metadataSHA256':META_SHA}
 if key is not None:request['key']=key
 if inspection_sha is not None:request['inspectionSHA256']=inspection_sha
 run=subprocess.run([binary,'--eval',source.decode()],cwd=RUNTIME/'packages/core',env=env,input=canonical(request),capture_output=True,timeout=120)
 # Native logs may mention an intentionally undecodable placeholder ID; ignore
 # all untagged output and never store or emit raw provider/native stderr.
 prefix=b'SOL_CREDENTIAL_READBACK_V10=';rows=[x[len(prefix):] for x in run.stdout.splitlines() if x.startswith(prefix)]
 need(run.returncode==0 and len(rows)==1,'native-operation-uncertain')
 try:result=json.loads(rows[0])
 except Exception:raise Refused('native-readback-unrecognized') from None
 need(result.get('schema')=='sol-native-credential-rehydration-api-v10' and result.get('mode')==mode
      and result.get('credentialID')==CID and result.get('metadataSHA256')==META_SHA
      and result.get('nativeUpdateCount')==(1 if mode=='apply' else 0)
      and result.get('otherCredentialCiphertextsUnchanged') is True and result.get('identityPreserved') is True,'native-readback-mismatch')
 if mode!='inspect':need(result.get('storedKeyMatchesCandidate') is True and result.get('sourceMetadataReconstituted') is True,'native-key-metadata-readback')
 return result
def probe(key,expires):
 need(type(expires) in (int,float) and expires-time.time()>=MIN_VALIDITY,'key-expiry-insufficient')
 need(isinstance(key,str) and 0<len(key)<16384 and not any(ord(c)<32 or ord(c)==127 for c in key),'key-shape')
 opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
 req=urllib.request.Request('https://api.x.ai/v1/models',headers={'Authorization':'Bearer '+key,'Accept':'application/json'})
 try:
  with opener.open(req,timeout=25) as response:status=response.status;raw=response.read(2097153)
 except urllib.error.HTTPError as error:raise Refused('provider-probe-http-'+str(error.code)) from None
 except Exception:raise Refused('provider-probe-unavailable') from None
 need(status==200 and len(raw)<=2097152,'provider-probe-size-or-status')
 data=json.loads(raw);need(isinstance(data,dict) and isinstance(data.get('data'),list) and any(isinstance(x,dict) and x.get('id')=='grok-4.7' for x in data['data']),'model-not-present')
 return {'url':'https://api.x.ai/v1/models','httpStatus':200,'model':'grok-4.7','modelPresent':True}
def main():
 os.umask(0o077);payload=json.load(sys.stdin);mode=payload.get('mode');need(mode in ('inspect','apply'),'mode-required')
 host=payload['executionHost'];validate_host(host)
 def asset(name):
  raw=base64.b64decode(payload[name+'B64'],validate=True);need(sha(raw)==payload[name+'SHA256'],'prepared-input-changed');return raw
 mapping_raw=asset('transportMap');mapping=json.loads(mapping_raw);restored_raw=asset('restoration');restored=json.loads(restored_raw)
 binding_raw=asset('binding');binding=json.loads(binding_raw);source=asset('nativeSource');proof_raw=asset('sourceProof');proof=json.loads(proof_raw)
 metadata_raw=asset('metadataProof');metadata=json.loads(metadata_raw)
 need(sha(source)==NATIVE_SHA and sha(proof_raw)==PROOF_SHA and proof['runtimeRevision']==REV and proof['runtimeTree']==TREE,'qualified-source-proof')
 need(metadata['sourceReceiptSHA256']==HISTORICAL_RECEIPT_SHA and metadata['credentialID']==CID and metadata['label']==LABEL
      and metadata['metadata']=={'type':'key'} and metadata['metadataSHA256']==META_SHA and sha(canonical(metadata['metadata']))==META_SHA,'historical-key-metadata-not-proven')
 validate_restoration(host,mapping,restored,binding,sha(mapping_raw),sha(binding_raw))
 need(regular(ROOT/'operator/rehost-binding-r11.json',limit=2000000)[0]==binding_raw,'host-binding-bytes-changed')
 module=load_bootstrap_module(mapping);module.validate_binding(binding)
 actual=json.loads(regular(ROOT/'operator/execution-source.json',limit=16384)[0])
 need(actual=={k:host[k] for k in ('runID','attempt','workflowSource','branch')} and regular(ROOT/'operator/actions-job-id',limit=100)[0].decode().strip()==str(host['jobID']),'actual-host-mismatch-before-operation')
 need(OUT.parent.resolve(strict=True)==OUT.parent,'operator-root-not-physical')
 if mode=='inspect':OUT.mkdir(mode=0o700)
 need(OUT.resolve(strict=True)==OUT and OUT.is_dir(),'rehydration-directory-not-physical')
 lock=os.open(OUT/'operation.lock',os.O_WRONLY|os.O_CREAT|os.O_NOFOLLOW,0o600);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 try:
  base={'schema':'sol-native-credential-rehydration-r11','executionHost':host,'runtimeRevision':REV,'runtimeTree':TREE,
        'credentialID':CID,'providerID':'xai','label':LABEL,'sourceMetadataSHA256':META_SHA,
        'historicalMetadataReceiptSHA256':HISTORICAL_RECEIPT_SHA,'transportMapSHA256':sha(mapping_raw),
        'restorationReadbackSHA256':sha(restored_raw),'bindingSHA256':sha(binding_raw),'sourceProofSHA256':PROOF_SHA,
        'nativeProgramSHA256':NATIVE_SHA,'operation':'Credential.Service.update(value)',
        'observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
  save(OUT/('inspection-attempt.json' if mode=='inspect' else 'rehydration-attempt.json'),{**base,'mode':mode,'state':'attempted'})
  try:
   before,binary,env=preflight(host,binding,mapping,proof,module)
   if mode=='inspect':
    original=checkpoint_snapshot(binding,proof);init=initialization_delta(original,before['database'])
    native_read=native('inspect',source,binary,env)
    after,_,_=preflight(host,binding,mapping,proof,module);need(stable(before)==stable(after),'native-inspection-changed-storage')
    receipt={**base,'state':'inspected-not-applied','before':before,'after':after,'restoredCheckpointDatabase':original,
             'normalRuntimeInitialization':init,'nativeInspectionReadback':native_read,'nativeUpdateCount':0,
             'nativeInitializationEffectsDuringInspection':['connection PRAGMAs','passive WAL checkpoint','complete-journal check','zero-row legacy sealing'],
             'nativeHistoryUnchanged':True,'nativeInputSubmitted':False,'providerTurnSubmitted':False}
    name='inspection-readback.json'
   else:
    raw=regular(OUT/'inspection-readback.json',True,4000000)[0];need(sha(raw)==payload['inspectionSHA256'],'real-inspection-sha-required');inspection=json.loads(raw)
    need(inspection['state']=='inspected-not-applied' and stable(inspection['after'])==stable(before),'post-sealing-boundary-changed')
    need(not (OUT/'native-update-attempt.json').exists() and not (OUT/'rehydration-readback.json').exists(),'update-already-attempted')
    provider=probe(payload['key'],payload['expiresAtEpoch']);again,_,_=preflight(host,binding,mapping,proof,module)
    need(stable(before)==stable(again) and payload['expiresAtEpoch']-time.time()>=MIN_VALIDITY,'boundary-changed-before-update')
    changed=native('apply',source,binary,env,payload['inspectionSHA256'],payload['key'])
    verified=native('verify',source,binary,env,key=payload['key']);after,_,_=preflight(host,binding,mapping,proof,module)
    need({k:v for k,v in stable(before).items() if k!='database'}=={k:v for k,v in stable(after).items() if k!='database'},'host-or-filesystem-changed')
    columns=same_id_delta(before['database'],after['database'])
    need(payload['expiresAtEpoch']-time.time()>=MIN_VALIDITY,'key-expiry-insufficient-after-update')
    receipt={**base,'state':'rehydrated-existing-id','inspectionSHA256':payload['inspectionSHA256'],
             'normalRuntimeInitialization':inspection['normalRuntimeInitialization'],'before':before,'after':after,
             'providerProbe':provider,'nativeUpdateReadback':changed,'freshProcessReadback':verified,
             'changedCredentialColumns':columns,'candidateExpiresAtEpoch':payload['expiresAtEpoch'],'minimumRemainingValiditySeconds':MIN_VALIDITY,
             'remainingValiditySeconds':payload['expiresAtEpoch']-time.time(),'credentialIDPreserved':True,'labelPreserved':True,
             'historicalKeyMetadataRestored':True,'otherCredentialRowsUnchangedSincePostSealingInspection':True,
             'unrelatedDatabaseTablesUnchanged':True,'nativeHistoryUnchanged':True,'configurationUnchanged':True,
             'nativeUpdateCount':1,'credentialCreated':False,'credentialRemoved':False,'nativeInputSubmitted':False,
             'providerTurnSubmitted':False,'judgeProviderCallPerformed':False,'runtimeRestarted':False,'configReloaded':False}
    name='rehydration-readback.json'
   receipt['completedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat();raw=save(OUT/name,receipt)
   print(json.dumps({'state':receipt['state'],'receipt':receipt,'receiptSHA256':sha(raw)}))
  except Exception as error:
   failure={**base,'state':'stopped-reconcile-without-retry','mode':mode,'errorCode':str(error) if isinstance(error,Refused) else 'private-processing-failure',
            'nativeUpdateMarkerExists':(OUT/'native-update-attempt.json').exists()}
   save(OUT/(mode+'-failure.json'),failure);print(json.dumps(failure));raise SystemExit(2)
 finally:os.close(lock)
if __name__=='__main__':
 try:main()
 except Exception:
  print('{"state":"stopped-reconcile-without-retry","errorCode":"private-processing-failure"}');raise SystemExit(2)
