"""Pure guards and owner-file utilities for explicit v10 cold-host staging."""
import base64,hashlib,json,os,pathlib,re,stat
ROOT='/home/runner/work/_temp/sol-native-recovery'
CASE='/home/runner/work/hugr-orchestra/hugr-orchestra'
REV='541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
CASE_HEAD='3c199f8ba92a808da542b387ef869dacf73cf9a2'
REPO='gustavomhss/hugr-orchestra'
WORKFLOW='.github/workflows/sol-native-resume.yml'
BRANCH='sol-tutubom-v10'
P9=pathlib.Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/recovery-20261130/tutubom-recovery-v9-20261201')
SSH=P9.parents[1]/'sol-ratified-ssh'
PUBLIC={'recipient.agepub':{'bytes':63,'sha256':'647a4ae36611483d04f2a31234f7df31976ab9140b8896c036dd83fbc735295b'},
        'hosted-review-public-key':{'bytes':60,'sha256':'79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a'}}
ROUTE={'hostname','username','known_hosts','runtime-revision','case-revision','work-directory','recovery-directory'}
def need(ok,message):
 if not ok:raise ValueError(message)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def encode(value):return (json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
def regular(path,private=False):
 path=pathlib.Path(path);need(path.is_absolute() and path.resolve(strict=True)==path,'Canonical physical owner source required')
 info=path.lstat();need(stat.S_ISREG(info.st_mode) and info.st_uid==os.getuid() and info.st_nlink==1,'Owned regular file required')
 need(not stat.S_IMODE(info.st_mode)&(0o077 if private else 0o022),'Unsafe source permissions');return path
def read(path,private=False):return regular(path,private).read_bytes()
def digest(path):
 result=hashlib.sha256()
 with regular(path).open('rb') as stream:
  for block in iter(lambda:stream.read(8*1024*1024),b''):result.update(block)
 return result.hexdigest()
def save(path,raw,mode=0o400):
 if not isinstance(raw,bytes):raw=encode(raw)
 fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,mode)
 with os.fdopen(fd,'wb') as stream:stream.write(raw);stream.flush();os.fsync(stream.fileno())
 return sha(raw)
def package(directory,expected):
 raw=read(directory/'package-manifest.json');need(sha(raw)==expected,'Exact reviewed source package required');m=json.loads(raw)
 for e in m['files']:need(digest(directory/e['path'])==e['sha256'],'Source helper changed')
 need(digest(SSH)==m['trustedSSHHelperSHA256'] and os.access(SSH,os.X_OK),'Existing trusted SSH helper changed')
 return m
def prepared(directory,expected):
 raw=read(directory/'source-preparation-v10.json');need(sha(raw)==expected,'Prepared source manifest differs');m=json.loads(raw)
 need(m['schema']=='sol-rehost-source-preparation-v10' and m['futureExecutionHost'] is None and m['workflowDispatched'] is False,'Wrong source preparation')
 values={}
 for e in m['files']:
  path=directory/e['path'];need(digest(path)==e['sha256'] and path.stat().st_size==e['bytes'],'Prepared repository bytes changed');values[e['path']]=e
 braw=read(directory/'rehost-binding-v10.json');need(sha(braw)==m['bindingSHA256'],'Prepared binding differs')
 return m,json.loads(braw),values
def host(run,job,attempt,source):
 need(all(type(x) is int and x>0 for x in (run,job,attempt)) and run!=46773168140 and job!=143091863607 and re.fullmatch('[a-f0-9]{40}',source),'Actual distinct new host required')
 return {'runID':run,'jobID':job,'attempt':attempt,'workflowSource':source,'branch':BRANCH}
def check_api(run,job,artifact,identity,artifact_id,artifact_sha):
 need(type(artifact_id) is int and artifact_id>0 and re.fullmatch('[a-f0-9]{64}',artifact_sha),'Real route artifact required')
 need(run.get('id')==identity['runID'] and job.get('id')==identity['jobID'] and job.get('run_id')==identity['runID']
      and run.get('run_attempt')==job.get('run_attempt')==identity['attempt'],'Actual run/job/attempt differs')
 need(run.get('repository',{}).get('full_name')==REPO and run.get('path')==WORKFLOW and run.get('head_branch')==BRANCH
      and run.get('head_sha')==job.get('head_sha')==identity['workflowSource'],'Actual workflow source differs')
 need(run.get('status')==job.get('status')=='in_progress' and run.get('conclusion') is None and job.get('conclusion') is None and job.get('name')=='campaign','New campaign is not active')
 need(any(isinstance(x,str) and ('linux' in x.lower() or 'ubuntu' in x.lower()) for x in job.get('labels',[])),'Linux runner required')
 need(artifact.get('id')==artifact_id and artifact.get('name')=='sol-native-resume-route-'+str(identity['runID'])+'-'+str(identity['attempt'])
      and artifact.get('expired') is False and artifact.get('digest')=='sha256:'+artifact_sha
      and artifact.get('workflow_run',{}).get('id')==identity['runID'] and artifact['workflow_run'].get('head_sha')==identity['workflowSource'],'Route artifact source identity differs')
def validate_route(files):
 need(set(files)==ROUTE and all(isinstance(raw,bytes) and 0<len(raw)<=8192 for raw in files.values()),'Exact seven public route files required')
 values={name:raw.decode().strip() for name,raw in files.items()}
 hostname=values['hostname'];need(re.fullmatch(r'[a-z0-9-]+\.trycloudflare\.com',hostname) and values['username']=='runner','Approved tunnel/account required')
 need(values['runtime-revision']==REV and values['case-revision']==CASE_HEAD and values['work-directory']==CASE and values['recovery-directory']==ROOT,'Route runtime/case/path pins differ')
 lines=files['known_hosts'].decode().splitlines();need(len(lines)==1,'One exact host key line required');parts=lines[0].split()
 need(len(parts)>=3 and parts[0]==hostname and parts[1]=='ssh-ed25519' and re.fullmatch('[A-Za-z0-9+/=]+',parts[2]),'Host-key target/type differs')
 key=base64.b64decode(parts[2],validate=True);need(32<len(key)<1024,'Host key shape differs')
 return {'hostname':hostname,'username':'runner','knownHostsSHA256':sha(files['known_hosts']),'hostKeyBlobSHA256':sha(key)}
