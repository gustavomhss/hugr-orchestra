"""Run one isolated governed publication of the approved scope set on Linux."""
import base64, hashlib, json, os, secrets, shutil, socket, subprocess, time, urllib.parse, urllib.request, zipfile
from pathlib import Path

base = Path(os.environ['RUNNER_TEMP'])/'atlas-five'
home = base/'home'
home.mkdir()
results = base/'receipts'
results.mkdir()
product = Path.cwd()
controls = base/'genesis-bindings'
principal = '/root'
env = dict(HOME=str(home), PATH='/usr/bin:/bin', USER='orchestra-ci', XDG_CONFIG_HOME=str(home/'config'),
           XDG_DATA_HOME=str(home/'data'), XDG_CACHE_HOME=str(home/'cache'), XDG_STATE_HOME=str(home/'state'),
           ORCHESTRA_DISABLE_MODELS_FETCH='1')
def sha(data): return hashlib.sha256(data).hexdigest()
def need(ok, error):
    if not ok: raise RuntimeError(error)
def read(path): return json.loads(path.read_bytes())
def put(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as stream:
        stream.write((json.dumps(value, sort_keys=True, ensure_ascii=False, indent=2)+'\n').encode())
    return path
def git(*args, cwd=product):
    return subprocess.check_output(['git','--no-replace-objects',*args],cwd=cwd,env=env)
def identity(root, rev):
    need(git('rev-parse','HEAD',cwd=root).decode().strip()==rev, 'Git revision differs')
def policy(root, scope, prepared=False):
    side = root/'.atlas'
    side.mkdir(exist_ok=True)
    need(side.resolve()==side and not (side/'projection.json').exists(),'unexpected store state')
    put(side/'policy.json',rat['policies'][scope])
    need(read(side/'policy.json')==dict(t0Heuristic=dict(keywords=[]),authz=dict(scopes={scope:[principal]})), 'policy differs')
    (side/'cas').mkdir(exist_ok=True)
    if prepared:
        need((side/'genesis-runtime').read_bytes()==b'orchestra-atlas-genesis/v1\n','missing opt-in')
        return
    generation = scope=='genesis-root'
    key = 'genesis-generation' if generation else 'genesis-runtime'
    with (side/key).open('xb') as f:
        f.write(b'orchestra-atlas-genesis-generation/v1\n' if generation else b'orchestra-atlas-genesis/v1\n')
def run(operation,root,*args):
    child=env.copy()
    if operation in ('publish','generation-activate'):
        need((base/'ratification.json').read_bytes()==rat_bytes,'ratification drift')
        need((operation,str(root)) in authorized,'operation outside ratification')
        authorized.remove((operation,str(root)))
        child.update(ATLAS_ACTOR=principal, ATLAS_RATIFY_TOKEN=principal)
    print(operation,root.name,flush=True)
    p=subprocess.run([desktop['cli'],'genesis',operation,str(root),*map(str,args)],cwd=home,env=child,capture_output=True,timeout=1200)
    if p.returncode:
        print(p.stderr.decode(errors='replace')[-750:],flush=True)
        if operation=='publish' and p.stdout:
            refusal=json.loads(p.stdout)
            print(refusal.get('kind'),refusal.get('stage'),str(refusal.get('refusal',{}))[:350],flush=True)
        raise RuntimeError('installed CLI refused '+operation)
    return json.loads(p.stdout) if operation!='prepare' else None
def bound(root, path, digest):
    need(path.startswith('genesis-bindings/') and '..' not in Path(path).parts,'reference path')
    source=base/path
    need(source.resolve()==source and sha(source.read_bytes())==digest,'reference digest')
    dst=root/path
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not dst.exists(): shutil.copyfile(source,dst)
    need(dst.resolve()==dst and sha(dst.read_bytes())==digest,'staged evidence differs')
    return read(dst)
def prepare(item):
    lane=item['lane']
    scope=item['scope']
    root=base/'stores'/scope
    print('check',lane,flush=True)
    changed=item['incremental']
    if not changed:
        git('worktree','add','--quiet','--detach',str(root),rat['capture'])
    identity(root,item['head'])
    policy(root,scope,changed)
    raw=(base/(lane+'.candidate.json')).read_bytes() if changed else z.read(lane+'.candidate.json')
    record=json.loads(raw)
    c=record['candidate']
    need(sha(raw)==item['candidate_sha256'] and record['candidate_id']==item['candidate_id'],'candidate pin '+lane)
    need((str(root),scope,item['head'],item['source'])==(c['repo_root'],c['scope'],c['observed_head'],c['source_revision']),'candidate origin')
    rel='genesis-import-capture/'+lane+'/native-package.json'
    if not changed: (root/rel).write_bytes(z.read(lane+'.package.json'))
    transport=(root/rel).read_bytes()
    need(c['transport']['path']==rel and sha(transport)==c['transport']['sha256'],'transport')
    apath='genesis-bindings/approvals/'+lane+'.json'
    approval=bound(root,apath,item['approval_sha256'])
    need(approval['reviewers']==item['reviewers'] and len(approval['decisions'])==2,'independent reviewers')
    for who,decision in zip(approval['reviewers'],approval['decisions']):
        req=bound(root,**{'path':decision['request_ref']['payload_path'],'digest':decision['request_ref']['sha256']})
        resp=bound(root,decision['response_ref']['payload_path'],decision['response_ref']['sha256'])
        need(resp['reviewer']==who and resp['verdict']=='PASS' and not resp['blockers'],'review refusal')
        need(resp['request_sha256']==decision['request_ref']['sha256']==item['request_sha256'],'review request')
        need(req['candidate_id']==record['candidate_id']==resp['candidate_id'] and resp['scope']==scope,'candidate')
        need(req['contract']==c['contract']==resp['contract'] and req['criteria']==c['criteria'],'contract')
        need(resp['criteria']==[dict(id=k,verdict='PASS') for k in c['criteria']],'criterion')
        need(req['entries']==resp['entries']==[dict(key=e['key'],inputs=e['inputs_id'],result=e['artifact']['result']) for e in c['entries']],'tuple drift')
        need(all(decision[k]==resp[k] for k in ('reviewer','verdict','contract','candidate_id','purpose','entries','criteria')),'verdict drift')
    prepared=base/(lane+'.prepared.json')
    run('prepare',root,rel,prepared)
    need(prepared.read_bytes()==raw,'re-preparation differs '+lane)
    for art in json.loads(transport)['artifacts']:
        expected[scope,art['key']]=art['body']['sha256']
    return root,prepared,apath,c
def publish(item,data):
    root,prepared,path,c=data
    need(sha(prepared.read_bytes())==item['candidate_sha256'] and sha((root/path).read_bytes())==item['approval_sha256'],'approval drift')
    need(read(root/'.atlas/policy.json')==rat['policies'][item['scope']],'policy drift')
    p=run('publish',root,prepared,path)
    emission=p.get('emission',{})
    if not (p['kind']=='publication-attempt' and p['candidate_id']==item['candidate_id'] and emission.get('ok') and emission['data']['emitted']):
        print('refused',p['kind'],p.get('stage'),str(p.get('check',{}))[:520],str(p.get('refusal',{}))[:360],flush=True)
        raise RuntimeError('scope refused '+item['lane'])
    if item['lane'] not in rat['changed']:
        need(p['ownership']==item['prior_manifest'],'retained manifest differs')
    mount=dict(scope=item['scope'],root=str(root),candidate=p['candidate_id'],manifest=p['ownership'])
    put(results/(item['lane']+'.json'),dict(mount=mount,emitted=True,at=p['at'],publication_sha256=sha(json.dumps(p,sort_keys=True).encode())))
    print('emitted',item['lane'],p['ownership'],flush=True)
    return mount

def relocate(root,dst,c):
    # Preserve the observed files and every Git membership using a standalone local index.
    dst.mkdir(parents=True)
    paths=set()
    for obs in c['observations']:
        prefix,rel=obs['key'].split(':',1)
        need(not Path(rel).is_absolute() and '..' not in Path(rel).parts and '.git' not in Path(rel).parts,'unsafe input')
        if prefix=='members':
            if (root/rel).is_dir(): (dst/rel).mkdir(parents=True,exist_ok=True)
            members=git('ls-files','--cached','--others','--exclude-standard','-z','--',':(literal)'+rel,cwd=root)
            paths.update(p.decode() for p in members.split(b'\0') if p)
        elif prefix=='file': paths.add(rel)
        else: raise RuntimeError('unrecognized input')
    for rel in sorted(paths):
        f=root/rel
        if not f.exists(): continue
        need(f.is_file() and f.resolve()==f and f.is_relative_to(root) and '.git' not in Path(rel).parts,'nonportable source')
        target=dst/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(f,target)
    git('init','--quiet','--template=',cwd=dst)
    git('add','--force','--','.',cwd=dst)
    git('-c','user.name=Genesis','-c','user.email=genesis@localhost','commit','--quiet','-m','Snapshot of observed inputs '+rat['capture'],cwd=dst)
    git('repack','-adq',cwd=dst)
    shutil.copytree(root/'.atlas',dst/'.atlas',dirs_exist_ok=True)
    shutil.copytree(root/'genesis-bindings',dst/'genesis-bindings')
def verify_server(registry, project, generation):
    password=secrets.token_urlsafe(30)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    origin='http://127.0.0.1:'+str(port)
    child=dict(env,ORCHESTRA_ATLAS_GENESIS_CONFIG=registry,ORCHESTRA_CLIENT='desktop',ORCHESTRA_SERVER_USERNAME='orchestra',ORCHESTRA_SERVER_PASSWORD=password)
    server=subprocess.Popen([desktop['cli'],'serve','--hostname','127.0.0.1','--port',str(port)],cwd=home,env=child,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    def get(endpoint):
        auth=base64.b64encode(('orchestra:'+password).encode()).decode()
        req=urllib.request.Request(origin+endpoint, headers={'Authorization':'Basic '+auth})
        with urllib.request.urlopen(req,timeout=900) as res: return json.load(res)
    try:
        for _ in range(150):
            need(server.poll() is None,'server exited')
            try:
                get('/api/health')
                break
            except OSError: time.sleep(.4)
        else: raise RuntimeError('server not ready')
        def library(path):
            return get('/api/atlas/genesis/knowledge?'+urllib.parse.urlencode({'location[directory]':str(path)}))['data']
        data=library(project)
        need(data['kind']=='knowledge' and data['generation']==generation,'wrong generation')
        found={}
        for doc in data['documents']:
            k=doc['scope'],doc['key']
            need(k not in found and sorted(r['reviewer'] for r in doc['reviews'])==expected_reviewers[doc['scope']],'inexact document reviews')
            found[k]=sha(doc['text'].encode())
        need(found==expected,'unexpected bodies or keys')
        other=base/'unrelated'
        other.mkdir()
        need(library(other)['kind']=='not-configured','project isolation')
        put(results/'readback.json',dict(generation=generation,documents=len(found),unrelated='not-configured',rows=[dict(scope=s,key=k,sha256=v) for (s,k),v in sorted(found.items())]))
        print('Desktop HTTP verified',len(found),generation,flush=True)
    finally:
        server.terminate()
        try:server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait()

rat_bytes=(base/'ratification.json').read_bytes()
rat=json.loads(rat_bytes)
desktop=read(base/'desktop.json')
need(rat['principal']==principal and rat['decision']=='RATIFY_EXACT_ISOLATED_SET' and rat['parent']==read(base/'job.json')['parent'] and sha(rat_bytes)==read(base/'job.json')['ratification'],'scope of release')
need(rat['runtime']==desktop['runtimeRevision'] and desktop['source']==rat['product'] and desktop['target']=='linux-x64-baseline','Desktop build')
identity(product,rat['product'])
archive=base/'five.zip'
need(sha(archive.read_bytes())==rat['archive_sha256'],'operator archive')
z=zipfile.ZipFile(archive)
summary=json.loads(z.read('summary.json'))
need(summary['head']==rat['capture'] and summary['source']==rat['baseline'] and not summary['publication'] and not summary['activation'],'operator state')
bundle=base/'capture.bundle'
bundle.write_bytes(z.read('capture.bundle'))
git('bundle','verify',str(bundle))
git('fetch','--quiet','--no-tags',str(bundle),'HEAD')
need(git('rev-parse','FETCH_HEAD').decode().strip()==rat['capture'],'capture anchor')
need(git('rev-parse',rat['capture']+'^1').decode().strip()==rat['baseline'],'source anchor')
items=rat['scopes']
need([i['lane'] for i in items]==['S1','S2','S3','S4','S5'],'five donors')
authorized={('publish',str(base/'stores'/item['scope'])) for item in items}
carrier=base/'carrier'
authorized.add(('generation-activate',str(carrier)))
expected={}
expected_reviewers={item['scope']:item['reviewers'] for item in items}
need(read(base/'review/report.json')['prepare']==rat['changed'],'unexpected delta')
prepared=[prepare(i) for i in items]
need(len(expected)==190,'incomplete set')
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(max_workers=2) as pool:
    mounts=list(pool.map(publish,items,prepared))
carrier.mkdir()
git('init','--quiet','--template=',cwd=carrier)
prior=base/'predecessor.json'
need(sha(prior.read_bytes())==rat['predecessor_sha256'],'predecessor archive mismatch')
for name,value in read(prior).items():
    need(name=='ratification.json' or name.startswith('.atlas/'),'carrier path')
    path=carrier/name
    need(path.resolve().is_relative_to(carrier),'invalid carrier')
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('xb') as f: f.write(base64.b64decode(value,validate=True))
git('add','ratification.json',cwd=carrier)
git('-c','user.name=Genesis','-c','user.email=genesis@localhost','commit','--quiet','-m','Record isolated five-scope release',cwd=carrier)
status=run('generation-status',carrier,put(base/'status.json',{}))
need(status['generation']==rat['parent'],'refuse to replace unexpected generation')
print('verified predecessor',status['generation'],flush=True)
domains=[{k:m[k] for k in ('scope','manifest','candidate')} for m in mounts]
selection=dict(kind='genesis-root-generation',version=1,parent=rat['parent'],runtime_revision=rat['runtime'],domains=domains)
stage=run('generation-stage',carrier,put(base/'stage.json',dict(mounts=mounts,selection=selection)))
need(stage['kind']=='staged' and stage['current']==rat['parent'] and [r['artifacts'] for r in stage['scopes']]==[69,13,11,15,82],'stage mismatch')
gen=stage['generation']
put(results/'staged.json',stage)
need(read(carrier/'.atlas/policy.json')==rat['policies']['genesis-root'],'carrier policy')
active=run('generation-activate',carrier,put(base/'activate.json',dict(mounts=mounts,generation=gen)))
need(active['kind']=='active' and active['generation']==gen and active['previous']==rat['parent'] and active['receipt']['emitted'] and not authorized,'activation refused')
live=run('generation-read',carrier,put(base/'generation.json',dict(mounts=mounts)))
need(live['kind']=='generation' and live['generation']==gen and live['scopes']==stage['scopes'],'live readback')
put(results/'active.json',dict(generation=gen,source=rat['product'],parent=rat['parent'],baseline_capture=rat['capture'],reader=desktop['readerSha256'],ratification=sha(rat_bytes),scopes=live['scopes'],activated=True,emitted=True))
print('active',gen,flush=True)
portable=base/'portable'
portable.mkdir()
shutil.copytree(carrier,portable/'carrier')
for root,_,_,c in prepared: relocate(root,portable/'stores'/c['scope'],c)
put(portable/'bundle.json',dict(schema='orchestra-atlas-genesis-bundle/v1',generation=gen,mounts=domains))
project=base/'project'
project.mkdir()
git('init','--quiet','--template=',cwd=project)
user=base/'user-data'
user.mkdir()
installation=run('install-bundle',project,portable,user)
need(installation['kind']=='installed' and installation['generation']==gen,'bundle installation failed')
registry=installation['registry']
configs=read(Path(registry))['projects']
need(len(configs)==1 and configs[0]['project']==str(project) and configs[0]['executableSha256']==desktop['readerSha256'],'installation identity')
portable.rename(base/'unmounted')
print('installation verified',flush=True)
verify_server(registry,project,gen)
