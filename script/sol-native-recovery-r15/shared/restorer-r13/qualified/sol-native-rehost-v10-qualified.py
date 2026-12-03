#!/usr/bin/env python3
"""Cold-host current-state restoration only. No native event/credential SQL writes."""
import argparse, datetime, hashlib, hmac, io, json, os, pathlib, re, socket, sqlite3, stat, subprocess, sys, zipfile
ROOT=pathlib.Path('/home/runner/work/_temp/sol-native-recovery')
CASE=pathlib.Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
RUNTIME=ROOT/'runtime'
SID='ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT='6d2de99a197af9c167f4291bc31321b4dd341c0c'
REV='541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
TREE='5151455c82e888bcfdfd019fb46870326bf9de59'
CASE_HEAD='3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_TREE='e31ac27d009ee9112a62ebce499f7f0b12225614'
PARENT_HEAD=6956
PARENT_EVENT='evt_234a6e84f0014Bs8jSjwKDYESx'
OLD_CHILD='ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f'
CURRENT_CHILD='ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744'
HEADS={SID:6956,OLD_CHILD:38,CURRENT_CHILD:125}
SEALS={SID:'1fc2395b2454b9029f490e07c7161a3bc992e403033658c0283bc0e0f515cda5',OLD_CHILD:'271de50e141312bb60c11d804eaa66409318c538e2f0bb4f322548cd93b12f31',CURRENT_CHILD:'27884e329376c018d7c02692dd2c1c9d917bc0538c78f96d59f72a1180ef929b'}
OVERLAYS=('packages/tui/src/util/error.ts','packages/tui/test/util/error.test.ts')
EXPECTED_BLOBS={OVERLAYS[0]:'03153c4bd6d741688e54c41c6b271cf4d575ef5f',OVERLAYS[1]:'d5acaeaed47de9a5500bd62c9887c506f7180ba8'}
CANDIDATE='23df6a9351df48396fb96b0ae2c57d8a04105ae7'
RESULT_TREE='1597b52eefbd131ac840770edea43dd7d4ca7371'
CANDIDATE_PATH='/home/runner/work/_temp/sol-candidate-diagnostic.rvy_myfl'
CREDENTIAL_ID='cred_2342217a90011cSCOUs58E33uJ'
SOURCE_HOST={'runID':46773168140,'jobID':143091863607,'attempt':1}
MAX_ARCHIVE=1024*1024*1024
HEX64=re.compile(r'[a-f0-9]{64}\Z')
OID=re.compile(r'[a-f0-9]{40}\Z')
os.umask(0o077)
def need(ok,message='Cold rehost binding or preserved source differs'):
 if not ok:raise ValueError(message)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def encoded(value):return (json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
def unique(pairs):
 out={}
 for key,value in pairs:need(key not in out,'Duplicate JSON key');out[key]=value
 return out
def parse(raw):return json.loads(raw,object_pairs_hook=unique,parse_constant=lambda _:(_ for _ in ()).throw(ValueError('nonfinite JSON')))
def relative(value):
 need(isinstance(value,str) and value and not any(ord(c)<32 for c in value),'Invalid relative path')
 p=pathlib.PurePosixPath(value)
 need(not p.is_absolute() and '..' not in p.parts and str(p)==value and '\\' not in value,'Unsafe relative path')
 return p
def regular(path,limit=None):
 info=path.lstat();need(stat.S_ISREG(info.st_mode) and not path.is_symlink() and info.st_uid==os.getuid(),'Expected owner regular file')
 if limit is not None:need(info.st_size<=limit,'File exceeds bounded limit')
 return info
def read(path,limit=None):
 regular(path,limit)
 with path.open('rb') as stream:
  a=os.fstat(stream.fileno());raw=stream.read();b=os.fstat(stream.fileno())
 need((a.st_size,a.st_mtime_ns,a.st_ino)==(b.st_size,b.st_mtime_ns,b.st_ino),'File changed during read')
 return raw
def mkdirs(path,base):
 need(path==base or base in path.parents,'Directory escaped restoration root')
 if path==base:need(path.is_dir() and not path.is_symlink());return
 mkdirs(path.parent,base)
 if not path.exists():path.mkdir(mode=0o700)
 info=path.lstat();need(stat.S_ISDIR(info.st_mode) and info.st_uid==os.getuid() and not info.st_mode&0o022 and not path.is_symlink())
def write_new(path,raw,mode=0o600,base=ROOT):
 mkdirs(path.parent,base)
 fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,mode)
 with os.fdopen(fd,'wb') as stream:stream.write(raw);stream.flush();os.fsync(stream.fileno())
 os.chmod(path,mode)
 need(read(path)==raw,'Restored bytes differ')
def replace_case(path,raw,mode):
 need(path==CASE/'.git/index' or str(path.relative_to(CASE)) in OVERLAYS,'Case replacement outside exact allowlist')
 regular(path);need(not path.is_symlink())
 temporary=path.with_name(path.name+'.sol-rehost-v10-new')
 write_new(temporary,raw,mode,CASE)
 os.replace(temporary,path)
 need(read(path)==raw and stat.S_IMODE(path.stat().st_mode)==mode,'Raw case restoration differs')
def git(directory,*args):
 return subprocess.run(['git','--no-optional-locks','--no-replace-objects','-C',str(directory),*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True).stdout
def valid_sha(value):return isinstance(value,str) and HEX64.fullmatch(value) is not None
def validate_binding(b):
 need(b.get('schema')=='sol-rehost-binding-v10' and b.get('sourceHost')==SOURCE_HOST,'Wrong source host binding')
 need(b.get('parentSessionID')==SID and b.get('projectID')==PROJECT)
 need(b.get('runtime')=={'commit':REV,'tree':TREE} and b.get('case')=={'head':CASE_HEAD,'tree':CASE_TREE})
 need(type(b.get('nativeInputsPending')) is int and b.get('nativeInputsPending')==0)
 sessions=b['boundary']['sessions'];need(isinstance(sessions,list) and len(sessions)==3 and len({x['id'] for x in sessions})==len(sessions))
 lookup={x['id']:x for x in sessions}
 for sid,head in HEADS.items():
  row=lookup[sid];need(type(row['head']) is int and row['head']==head and row['eventCount']==head+1 and row['sealHash']==SEALS[sid])
  need(row['encoding']=='canonical-json-array-id-seq-type-raw-data-lf' and valid_sha(row['rawEventsSHA256']) and valid_sha(row['headRawDataSHA256']))
 need(lookup[SID]['headEventID']==PARENT_EVENT)
 case=b['currentCase'];need(case['head']==CASE_HEAD and case['tree']==CASE_TREE)
 for key in ('indexSHA256','refsSHA256','statusSHA256'):need(valid_sha(case[key]))
 need(case['indexSHA256']=='4ff0b5491ec3b75364ab7a2448d6b6ee2a49d5eb21ab9adca55e385f19c0c90c')
 overlays=case['overlays'];need([x['path'] for x in overlays]==list(OVERLAYS))
 for item in overlays:
  need(item['blob']==EXPECTED_BLOBS[item['path']] and item['mode']==0o644 and type(item['bytes']) is int and item['bytes']>0 and valid_sha(item['sha256']))
 candidate=b['candidate'];need(candidate['commit']==CANDIDATE and candidate['tree']==RESULT_TREE and candidate['path']==CANDIDATE_PATH and candidate['diagnosticStatus']=='FAIL')
 need(candidate['attestationSHA256']=='be75c4b810966d7ff16f25d94d292cb6cdb99381d5fb9ac757399c18d01ac296' and candidate['diagnosticLogSHA256']=='8213954c4b3d001fadae5f76e06a242988310d6eb09e61cd1860be67b56c37e5')
 configuration=b['configuration'];need(configuration['sha256']=='a06c7f0f010baf6609b475724ae1e9e2840e0d02e2309a8cef7dcb53293a3ede')
 need(configuration['paths']==[str(ROOT/'operator/orchestra.json'),str(ROOT/'config/orchestra/orchestra.json')])
 judge=configuration['judge'];need(judge=={'backend':'orchestra','providerID':'xai','model':'grok-4.7','credentialID':CREDENTIAL_ID,'maxTokens':32768,'votes':1,'variant':None})
 cohort=b['cohort'];need(valid_sha(cohort['manifestSHA256']) and valid_sha(cohort['cipherSHA256']) and type(cohort['cipherBytes']) is int and cohort['cipherBytes']>0)
 cp=b['pairedCheckpoint']
 need(cp['sourceKind'] in ('owner-periodic','final-artifact') and re.fullmatch('[a-f0-9]{32}',cp['checkpointID']) is not None)
 need(valid_sha(cp['zipSHA256']) and type(cp['zipBytes']) is int and cp['zipBytes']>0 and cp['credentialCount']==9)
 if cp['sourceKind']=='final-artifact':need(type(cp['artifactID']) is int and cp['artifactID']>0 and valid_sha(cp['artifactDigest']))
 else:need(cp['artifactID'] is None and cp['artifactDigest'] is None and valid_sha(cp['ownerCustodyReadbackSHA256']))
 need(isinstance(b['gitSymbolicRefs'],list) and len({x['name'] for x in b['gitSymbolicRefs']})==len(b['gitSymbolicRefs']) and all(set(x)=={'name','target'} and re.fullmatch(r'refs/[A-Za-z0-9._/-]+',x['name']) and re.fullmatch(r'refs/[A-Za-z0-9._/-]+',x['target']) for x in b['gitSymbolicRefs']))
 need(isinstance(b['arms'],list) and len(b['arms'])==2 and len({a['token'] for a in b['arms']})==2)
 for arm in b['arms']:
  need(re.fullmatch(r'arm-[a-f0-9]{32}',arm['token']) is not None and type(arm['ledger']['headSequence']) is int and valid_sha(arm['ledger']['headHMAC']))
  need(isinstance(arm['stateFileAbsent'],bool) and (arm['state'] is None if arm['stateFileAbsent'] else isinstance(arm['state'],str)))
 need(any(a['token']=='arm-e83a7339a5cc27d800e9ea1ab1349f47' and a['state']=='awaiting-human' for a in b['arms']))
 return b
def host(args):
 need(args.run>0 and args.job>0 and args.attempt>0 and OID.fullmatch(args.workflow_source) and args.branch=='sol-tutubom-v10')
 need(git(RUNTIME,'rev-parse','HEAD').decode().strip()==REV and git(RUNTIME,'rev-parse','HEAD^{tree}').decode().strip()==TREE)
 need(read(ROOT/'operator/actions-job-id').decode().strip()==str(args.job))
 actual=parse(read(ROOT/'operator/execution-source.json'))
 expected={'runID':args.run,'attempt':args.attempt,'workflowSource':args.workflow_source,'branch':args.branch}
 need(actual==expected,'Actual workflow/run binding differs')
 return {**actual,'jobID':args.job}
def binding(args):
 raw=read(ROOT/'operator/rehost-binding-v10.json',2*1024*1024)
 need(sha(raw)==args.binding_sha256,'Public rehost binding hash differs')
 return validate_binding(parse(raw))
def cold():
 for rel in ('orchestra.sqlite','orchestra.pid','server-password','runtime-ready','restore-verified','operator/upload-complete','config/orchestra/orchestra.json'):
  need(not (ROOT/rel).exists() and not (ROOT/rel).is_symlink(),'Cold bootstrap crossed the runtime boundary')
 with socket.socket() as s:s.settimeout(1);need(s.connect_ex(('127.0.0.1',1456))!=0,'Runtime already listens')
 need(git(CASE,'rev-parse','HEAD').decode().strip()==CASE_HEAD and git(CASE,'rev-parse','HEAD^{tree}').decode().strip()==CASE_TREE)
 need(git(CASE,'status','--porcelain=v1','--untracked-files=all')==b'' and git(RUNTIME,'status','--porcelain=v1','--untracked-files=all')==b'','Initial cold checkouts are not clean')
 need((CASE/'.git').is_dir() and not (CASE/'.git').is_symlink(),'Raw case index requires the expected main Git directory')
def role(entries,name):
 matches=[e for e in entries if e.get('role')==name];need(len(matches)==1,'Missing or ambiguous cohort role: '+name)
 return matches[0]
def ledger(key,raw,expected):
 need(re.fullmatch(b'[0-9a-f]{64}',key) is not None,'Ledger key format differs')
 previous='GENESIS';lines=[x for x in raw.decode().splitlines() if x.strip()]
 need(len(lines)==expected['headSequence']+1,'Ledger length differs')
 for index,line in enumerate(lines):
  row=parse(line);need(list(row)[-1]=='h' and row['seq']==index and row['prev']==previous and row['mac']=='hmac-sha256')
  pivot=line.rfind(',"h":');need(pivot>=0 and parse('{'+line[pivot+1:])=={'h':row['h']})
  need(hmac.compare_digest(hmac.new(key,(line[:pivot]+'}').encode(),hashlib.sha256).hexdigest(),row['h']),'Ledger authentication differs')
  previous=row['h']
 need(previous==expected['headHMAC'])
 return {'verified':True,'entries':len(lines),'headSequence':len(lines)-1,'headHMAC':previous,'finalEvent':row['event']}
def target(entry,b):
 cls=entry['destinationClass'];rel=entry.get('destinationRelative')
 if cls=='documentary-only':
  return ROOT/'operator/rehost-v10/documentary'/str(relative(entry['name']))
 if cls=='diagnostic-bundle':
  need(entry.get('role') in ('repository-refs-bundle','candidate-bundle'))
  return ROOT/'operator/rehost-v10/bundles'/str(relative(entry['name']))
 if cls=='case-relative':
  need(rel in OVERLAYS or rel=='.git/index','Unapproved case destination')
  return CASE/rel
 need(cls=='root-relative','Unknown destination class')
 relative(rel)
 if entry.get('role')=='effective-config':
  need(rel=='operator/orchestra.json');return ROOT/rel
 tokens=[a['token'] for a in b['arms']]
 allowed=(rel=='data/orchestra/relay/'+PROJECT+'/ledger.key'
          or any(rel.startswith('data/orchestra/relay/'+PROJECT+'/arms/'+t+'/') for t in tokens)
          or rel.startswith('data/orchestra/maestro-arsenal/')
          or rel.startswith('operator/')
          or rel.startswith('data/orchestra/tool-output/')
          or rel.startswith('hosted-review-receipts/'))
 need(allowed and not rel.startswith('operator/rehost-v10/') and rel not in ('operator/upload-complete','operator/actions-job-id','operator/execution-source.json','operator/rehost-binding-v10.json','operator/sol-native-rehost-v10.py','operator/host-control.py','operator/stop.json','operator/current-state-restoration-bootstrap-v10.json','operator/current-private-state-restored-v10.json','operator/recipient.agepub','operator/hosted-review-public-key'),'Root destination outside preserved cohort scope')
 if rel.startswith('data/orchestra/maestro-arsenal/'):
  need('/'+PROJECT+'/completion/' in rel and any(rel.endswith('/'+t+'.json') for t in tokens),'Unapproved completion destination')
 return ROOT/rel
def verify_cohort_files(b):
 manifest_raw=read(ROOT/'operator/rehost-v10/cohort-manifest.private.json',8*1024*1024)
 need(sha(manifest_raw)==b['cohort']['manifestSHA256'])
 manifest=parse(manifest_raw)
 seen=set()
 for entry in manifest['entries']:
  destination=target(entry,b);need(str(destination) not in seen,'Duplicate restoration target');seen.add(str(destination))
  value=read(destination)
  need(len(value)==entry['bytes'] and sha(value)==entry['sha256'] and stat.S_IMODE(destination.stat().st_mode)==entry['mode'],'Restored cohort file changed')
 return {'manifestSHA256':sha(manifest_raw),'entriesVerified':len(seen)}
def state(b,require_database):
 case={'head':git(CASE,'rev-parse','HEAD').decode().strip(),'tree':git(CASE,'rev-parse','HEAD^{tree}').decode().strip(),
       'indexSHA256':sha(read(CASE/'.git/index')),'refsSHA256':sha(git(CASE,'show-ref','--head')),
       'statusSHA256':sha(git(CASE,'status','--porcelain=v1','--untracked-files=all')),'overlays':[]}
 for expected in b['currentCase']['overlays']:
  path=CASE/expected['path'];raw=read(path)
  item={'path':expected['path'],'mode':stat.S_IMODE(path.stat().st_mode),'bytes':len(raw),'sha256':sha(raw),'blob':git(CASE,'hash-object','--no-filters','--',expected['path']).decode().strip()}
  need(item==expected,'Held case overlay differs');case['overlays'].append(item)
 need(case==b['currentCase'],'Raw held case index/refs/status differs')
 symbolic=[]
 for line in git(CASE,'for-each-ref','--format=%(refname)\t%(symref)').decode().splitlines():
  name,_,target_ref=line.partition('\t')
  if target_ref:symbolic.append({'name':name,'target':target_ref})
 need(symbolic==b['gitSymbolicRefs'],'Preserved symbolic refs differ')
 need(sha(read(CASE/'.git/index'))==case['indexSHA256'],'Readback refreshed the held raw index')
 path=pathlib.Path(b['candidate']['path'])
 need(git(path,'rev-parse','HEAD').decode().strip()==CANDIDATE and git(path,'rev-parse','HEAD^{tree}').decode().strip()==RESULT_TREE)
 need(git(path,'status','--porcelain=v1','--untracked-files=all')==b'','Diagnostic checkout source is not clean')
 key=read(ROOT/'data/orchestra/relay'/PROJECT/'ledger.key',4096)
 arm_proofs=[]
 for arm in b['arms']:
  directory=ROOT/'data/orchestra/relay'/PROJECT/'arms'/arm['token']
  statefile=directory/'state';need((not statefile.exists())==arm['stateFileAbsent'])
  if not arm['stateFileAbsent']:need(read(statefile).decode().strip()==arm['state'])
  need(read(directory/'position').decode().strip()==arm['position'])
  actual_ledger=ledger(key,read(directory/'ledger.jsonl'),arm['ledger']);need(actual_ledger==arm['ledger'])
  arm_proofs.append({'token':arm['token'],'state':arm['state'],'stateFileAbsent':arm['stateFileAbsent'],'position':arm['position'],'ledger':actual_ledger})
 del key
 configuration=ROOT/'config/orchestra/orchestra.json' if require_database else ROOT/'operator/orchestra.json'
 rawconfig=read(configuration);need(sha(rawconfig)==b['configuration']['sha256'],'Preserved configuration bytes differ')
 need(sha(read(ROOT/'operator/orchestra.json'))==b['configuration']['sha256'])
 parsed=parse(rawconfig);j=parsed['relay']['judge']
 actual_judge={k:j.get(k) for k in ('backend','providerID','model','credentialID','maxTokens','votes','variant')}
 need(actual_judge==b['configuration']['judge'] and j.get('projectID')==PROJECT and j.get('projectDirectory')==str(CASE))
 result={'currentCase':case,'arms':arm_proofs,'configuration':b['configuration']}
 if not require_database:return result
 result['restoredCohortFiles']=verify_cohort_files(b)
 db=sqlite3.connect((ROOT/'orchestra.sqlite').as_uri()+'?mode=ro',uri=True);db.execute('PRAGMA query_only=ON');db.execute('BEGIN')
 try:
  need(db.execute('SELECT project_id,directory FROM session WHERE id=?',(SID,)).fetchone()==(PROJECT,str(CASE)))
  need(db.execute('SELECT COUNT(*) FROM credential').fetchone()[0]==9 and db.execute('SELECT COUNT(*) FROM credential WHERE value IS NOT ?',('{}',)).fetchone()[0]==0,'Restored credentials must remain nine redacted placeholders')
  need(db.execute('SELECT COUNT(*) FROM credential WHERE id=?',(CREDENTIAL_ID,)).fetchone()[0]==1,'Preserved active credential identity missing')
  sessions=[]
  for expected in b['boundary']['sessions']:
   rows=db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq',(expected['id'],)).fetchall()
   need(len(rows)==expected['eventCount'] and [r[1] for r in rows]==list(range(expected['head']+1)),'Restored event range differs')
   digest=hashlib.sha256()
   for eid,seq,kind,data,seal in rows:digest.update((json.dumps([eid,seq,kind,data],ensure_ascii=False,separators=(',',':'))+'\n').encode())
   last=rows[-1]
   actual={'id':expected['id'],'head':last[1],'headEventID':last[0],'eventCount':len(rows),'rawEventsSHA256':digest.hexdigest(),'encoding':'canonical-json-array-id-seq-type-raw-data-lf','sealHash':last[4],'headRawDataSHA256':sha(last[3].encode())}
   need(actual==expected,'Restored source event fingerprint differs')
   need(db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?',(expected['id'],)).fetchone()==(expected['head'],))
   sessions.append(actual)
  pending=db.execute('SELECT COUNT(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0];need(pending==0,'Pending native inputs prevent cold restoration')
  tail=db.execute('SELECT type,data FROM event WHERE aggregate_id=? AND id=?',(SID,PARENT_EVENT)).fetchone()
  need(tail and tail[0]=='session.next.step.ended.2' and parse(tail[1]).get('finish')=='stop')
  result.update(boundary={'sessions':sessions},nativeInputsPending=pending)
 finally:db.close()
 with sqlite3.connect((ROOT/'data/orchestra/relay'/PROJECT/'authoring.sqlite3').as_uri()+'?mode=ro',uri=True) as authoring:
  authoring.execute('PRAGMA query_only=ON');need(authoring.execute('PRAGMA quick_check').fetchall()==[('ok',)])
 return result
def install(args,b,host_identity):
 cold();need(not (ROOT/'operator/rehost-v10-install-attempt.json').exists(),'A prior install must be reconciled, never replayed')
 raw=sys.stdin.buffer.read(MAX_ARCHIVE+1);need(0<len(raw)<=MAX_ARCHIVE)
 with zipfile.ZipFile(io.BytesIO(raw)) as archive:
  members=archive.infolist();names=[x.filename for x in members]
  need(len(names)==len(set(names)) and all(not x.is_dir() and 0<=x.file_size<=MAX_ARCHIVE for x in members) and sum(x.file_size for x in members)<=MAX_ARCHIVE)
  for name in names:relative(name)
  manifest_raw=archive.read('manifest.json');need(sha(manifest_raw)==b['cohort']['manifestSHA256'],'Private cohort manifest pin differs')
  m=parse(manifest_raw);need(m.get('schema')=='sol-current-private-filesystem-cohort-v9')
  need(m.get('sourceHost')==SOURCE_HOST and m.get('host')==SOURCE_HOST,'Private cohort source host differs')
  need(m.get('sessionID')==SID and m.get('projectID')==PROJECT and m.get('runtime')==b['runtime'])
  need(m['case']['head']==CASE_HEAD and m['case']['tree']==CASE_TREE and m['case']['directory']==str(CASE))
  need(m['boundary']['sessions']==b['boundary']['sessions'] and m['boundary']['pendingInputs']==0)
  need(m['configSHA256']==b['configuration']['sha256'] and m['nativeMutation'] is False and m['qualificationComplete'] is False)
  need(m['git']['case']['state']['head']==b['currentCase']['head'] and m['git']['case']['state']['tree']==b['currentCase']['tree'])
  for field in ('indexSHA256','refsSHA256','statusSHA256'):need(m['git']['case']['state'][field]==b['currentCase'][field])
  need(m['git']['case']['symbolicRefs']==b['gitSymbolicRefs'])
  for arm in b['arms']:
   need(m['arms'][arm['token']]['state']==arm['state'] and m['arms'][arm['token']]['stateFileAbsent']==arm['stateFileAbsent'] and m['arms'][arm['token']]['position']==arm['position'])
   need(m['ledgers'][arm['token']]==arm['ledger'])
  entries=m['entries'];need(len({e['name'] for e in entries})==len(entries) and set(names)=={'manifest.json'}|{e['name'] for e in entries})
  values={};targets={}
  for entry in entries:
   value=archive.read(entry['name']);need(len(value)==entry['bytes'] and sha(value)==entry['sha256'])
   need(type(entry['mode']) is int and 0<=entry['mode']<=0o777 and not entry['mode']&0o022,'Unsafe restoration mode')
   destination=target(entry,b);need(str(destination) not in targets,'Duplicate restoration target')
   values[entry['name']]=value;targets[str(destination)]=(entry,destination,value)
  config=role(entries,'effective-config');need(sha(values[config['name']])==b['configuration']['sha256'])
  index=role(entries,'case-index');need(index['destinationRelative']=='.git/index' and sha(values[index['name']])==b['currentCase']['indexSHA256'])
  refsentry=role(entries,'case-refs-snapshot');refsraw=values[refsentry['name']];need(sha(refsraw)==b['currentCase']['refsSHA256'])
  statusentry=role(entries,'case-status-snapshot');need(sha(values[statusentry['name']])==b['currentCase']['statusSHA256'])
  refs={}
  for line in refsraw.decode().splitlines():
   oid,ref=line.split(' ',1);need(OID.fullmatch(oid) and (ref=='HEAD' or ref.startswith('refs/')) and re.fullmatch(r'[A-Za-z0-9._/-]+',ref));need(ref not in refs);refs[ref]=oid
  need(refs.pop('HEAD')==CASE_HEAD)
  att=role(entries,'candidate-attestation');attbytes=values[att['name']];need(sha(attbytes)==b['candidate']['attestationSHA256'])
  attested=parse(attbytes);need(attested['status']=='FAIL' and attested['commit']==CANDIDATE and attested['tree']==RESULT_TREE and attested['diagnostic']['returnCode']==1)
  logentry=role(entries,'candidate-diagnostic-log');need(sha(values[logentry['name']])==b['candidate']['diagnosticLogSHA256'])
  keyentry=role(entries,'relay-ledger-key');key=values[keyentry['name']]
  for arm in b['arms']:
   ledgerentries=[e for e in entries if e.get('armToken')==arm['token'] and e.get('armRelative')=='ledger.jsonl'];need(len(ledgerentries)==1)
   need(ledger(key,values[ledgerentries[0]['name']],arm['ledger'])==arm['ledger'])
   states=[e for e in entries if e.get('armToken')==arm['token'] and e.get('armRelative')=='state']
   need((len(states)==0)==arm['stateFileAbsent'])
  del key
  for entry,destination,value in targets.values():
   if entry['destinationClass']=='case-relative':regular(destination)
   elif destination.exists():need(entry.get('role')=='effective-config' and read(destination)==value,'Unexpected preexisting cold-host target')
  need(not pathlib.Path(CANDIDATE_PATH).exists(),'Diagnostic destination already exists')
  write_new(ROOT/'operator/rehost-v10-install-attempt.json',encoded({'schema':'sol-rehost-install-attempt-v10','createdAt':now(),'executionHost':host_identity,'bindingSHA256':args.binding_sha256,'cohortManifestSHA256':b['cohort']['manifestSHA256'],'nativeInputsCreated':False}))
  for entry,destination,value in targets.values():
   if entry['destinationClass']=='case-relative':continue
   if not destination.exists():write_new(destination,value,entry['mode'])
  repo=role(entries,'repository-refs-bundle');candidate=role(entries,'candidate-bundle')
  for entry in (repo,candidate):
   bundle=target(entry,b);git(CASE,'bundle','verify',str(bundle));git(CASE,'bundle','unbundle',str(bundle))
  for oid in set(refs.values())|{CASE_HEAD,CANDIDATE}:need(git(CASE,'cat-file','-t',oid).decode().strip() in ('commit','tag'))
  symbolic={x['name']:x['target'] for x in b['gitSymbolicRefs']}
  for line in git(CASE,'for-each-ref','--format=%(refname)\t%(symref)').decode().splitlines():
   ref,_,target_ref=line.partition('\t')
   if target_ref:git(CASE,'symbolic-ref','--delete',ref)
  existing={}
  for line in git(CASE,'show-ref').decode().splitlines():
   oid,ref=line.split(' ',1);existing[ref]=oid
  commands=['start']
  for ref,oid in sorted(existing.items()):
   if ref not in refs or ref in symbolic:commands.append('delete '+ref+' '+oid)
  for ref,oid in sorted(refs.items()):
   if ref not in symbolic:commands.append('update '+ref+' '+oid)
  commands+=['prepare','commit']
  subprocess.run(['git','--no-optional-locks','--no-replace-objects','-C',str(CASE),'update-ref','--stdin'],input=('\n'.join(commands)+'\n').encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
  for ref,target_ref in symbolic.items():
   need(ref in refs and target_ref in refs and refs[ref]==refs[target_ref]);git(CASE,'symbolic-ref',ref,target_ref)
  git(CASE,'worktree','add','--detach',CANDIDATE_PATH,CANDIDATE)
  for path in OVERLAYS:
   e=next(e for e in entries if e['destinationClass']=='case-relative' and e['destinationRelative']==path)
   replace_case(CASE/path,values[e['name']],e['mode'])
  replace_case(CASE/'.git/index',values[index['name']],index['mode'])
  need(sha(git(CASE,'show-ref','--head'))==b['currentCase']['refsSHA256'],'Restored ref snapshot differs')
  observed=state(b,False)
  need(not (ROOT/'orchestra.sqlite').exists() and not (ROOT/'config/orchestra/orchestra.json').exists() and not (ROOT/'operator/upload-complete').exists())
  write_new(ROOT/'operator/rehost-v10/cohort-manifest.private.json',manifest_raw,0o400)
  proof={'schema':'sol-private-current-state-restoration-v10','completedAt':now(),'executionHost':host_identity,'sourceHost':SOURCE_HOST,'bindingSHA256':args.binding_sha256,'cohortManifestSHA256':b['cohort']['manifestSHA256'],'restoredEntries':len(entries),'currentCase':observed['currentCase'],'arms':observed['arms'],'candidate':b['candidate'],'configuration':observed['configuration'],'rawIndexRestoredLast':True,'diagnosticWorktreeRecreatedFromPreservedCommit':True,'gitWorktreeAdministrativeBytesClaimedEqual':False,'nativeDatabasesPrecreated':False,'runtimeStarted':False,'nativeInputsCreated':False,'nativeVerdictCreated':False}
  write_new(ROOT/'operator/current-private-state-restored-v10.json',encoded(proof),0o400)
  print(json.dumps(proof))
def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--phase',required=True,choices=('stage','inspect','install','verify'))
 p.add_argument('--run',type=int,required=True);p.add_argument('--job',type=int,required=True);p.add_argument('--attempt',type=int,required=True)
 p.add_argument('--workflow-source',required=True);p.add_argument('--branch',required=True);p.add_argument('--binding-sha256',required=True)
 args=p.parse_args();need(valid_sha(args.binding_sha256));actual=host(args)
 if args.phase=='stage':
  cold();raw=sys.stdin.buffer.read(2*1024*1024+1);need(len(raw)<=2*1024*1024 and sha(raw)==args.binding_sha256)
  validate_binding(parse(raw));write_new(ROOT/'operator/rehost-binding-v10.json',raw,0o400)
  print(json.dumps({'schema':'sol-rehost-binding-stage-v10','executionHost':actual,'bindingSHA256':args.binding_sha256,'nativeInputsCreated':False}));return
 b=binding(args)
 if args.phase=='inspect':
  cold();print(json.dumps({'schema':'sol-rehost-cold-inspection-v10','executionHost':actual,'bindingSHA256':args.binding_sha256,'runtimeStarted':False,'nativeInputsCreated':False}));return
 if args.phase=='install':install(args,b,actual);return
 private=parse(read(ROOT/'operator/current-private-state-restored-v10.json'))
 need(private['bindingSHA256']==args.binding_sha256 and private['cohortManifestSHA256']==b['cohort']['manifestSHA256'] and private['executionHost']==actual)
 observed=state(b,True)
 result={'schema':'sol-current-state-restoration-v10','observedAt':now(),'sourceHost':SOURCE_HOST,'executionHost':actual,'runtime':b['runtime'],'case':b['case'],'parentSessionID':SID,'projectID':PROJECT,**observed,'candidate':b['candidate'],'cohort':b['cohort'],'pairedCheckpoint':b['pairedCheckpoint'],'bindingSHA256':args.binding_sha256,'restoredCredentials':{'count':9,'nonPlaceholderValues':0,'activeCredentialID':CREDENTIAL_ID},'preservation':{'nativeEventsUnchanged':True,'rawIndexUnchanged':True,'refsUnchanged':True,'overlayUnchanged':True,'oldArmPreserved':True,'currentArmPreserved':True},'runtimeProcessPresent':(ROOT/'orchestra.pid').exists(),'nativeInputsCreated':False,'nativeVerdictCreated':False,'qualificationComplete':False}
 print(json.dumps(result))
if __name__=='__main__':
 try:main()
 except Exception:
  print('Cold current-state restoration refused; preserve attempt and reconcile private diagnostics. No automatic retry.',file=sys.stderr)
  raise SystemExit(1)
