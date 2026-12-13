#!/usr/bin/env python3
"""CI-only first admission of the new membership candidate, then one bounded control invocation.

All native stdout/stderr, target preparations and custody state remain private.
No target admission, rehosting of an initialized descriptor, automatic retry or budget reset.
"""
from __future__ import annotations
import argparse
import copy
import datetime
import hashlib
import json
import os
import platform
import posixpath
import re
import shutil
import signal
import stat
import subprocess
import tarfile
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath

C = '96f273df8a5896e6aef0343b60d5a424ba5e2f66'
R = '6bbb5dfb61d003b88ae5414a37605b442e95ece9'
UNIT = Path('/tmp/genesis-membership-v2-1324cbe454b9')
OLD_UNIT = Path('/tmp/genesis-current-unit-0aad3fcda615')
IDENTITIES = {
    'original_candidate': '9a2c302fb87b6c36ee19de242be74dd1ba4174ce80a345e6487590599e1e5cb3',
    'candidate_id': 'ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44',
    'evaluation_plan': '3d4067f58d7f995937d7f2f351012c054f79acbfd4360544ac3319de36448a7a',
    'obligation_set': '67a61fcb3816b1d8e75ba5c07def05b4db58ce2d90924ce66ddbb6f9520b0c4c',
}
CONTROL_SHA = '4ce70fc1875d3680c46fbde4af15b7645d7719f5233c9ba833825703fa03b445'
PLAN_SHA = 'd2b47fd235a54a8287aae33ca1f5afc64b3057fd4ed1ae134666d95ea0077251'
EXPECTED_SHA = 'bc8718ed62c474fd8d58dfcc0c6bef19aafb959321bce8aceceb87fd3c9be6ae'
ORDINARY_SHA = '77401c5fd0da4f469985f0b65f8cab702ed0e774287bdd143409b0d72764db96'
IDENTITY_CODE = 'import { evaluationRuntimeIdentity } from "./packages/adapter-io/src/evaluation-runtime-identity.ts"; console.log(JSON.stringify(evaluationRuntimeIdentity()))'
ADMISSION_CRITERIA = {'ADMIT-EXACT-TRANSFORM','ADMIT-SOURCE-BINDINGS','ADMIT-SEMANTIC-SCOPE','ADMIT-ISOLATED-PLAN'}
ADMISSION_PREFIX = 'evaluation-admission-membership-v2/'

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def raw_json(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def sha(path):
    value = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()

def save(path, value, exclusive=True):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb' if exclusive else 'wb') as stream:
        stream.write(raw_json(value))

def relative(value):
    require(isinstance(value, str) and value and not any(c in value for c in ('\\','\n','\r','\0')), 'Invalid relative path')
    path = PurePosixPath(value)
    require(not path.is_absolute() and str(path) == value and all(part not in ('','.','..') for part in path.parts), 'Unsafe relative path')
    return Path(*path.parts)

def regular(root, name):
    path = root / relative(name)
    for item in (path, *path.parents):
        if item == root.parent:
            break
        require(not item.is_symlink(), 'Input alias refused: ' + name)
    require(path.is_file() and path.resolve().is_relative_to(root.resolve()), 'Contained regular file required: ' + name)
    return path

def checked(root, ref):
    require(set(ref) >= {'path','sha256'} and re.fullmatch('[0-9a-f]{64}', ref['sha256']), 'Invalid file reference')
    path = regular(root, ref['path'])
    require(sha(path) == ref['sha256'], 'Checksum differs: ' + ref['path'])
    if 'bytes' in ref:
        require(path.stat().st_size == ref['bytes'], 'Size differs: ' + ref['path'])
    return path

def native_reference_path(ref):
    require(isinstance(ref, dict) and isinstance(ref.get('sha256'), str) and re.fullmatch('[0-9a-f]{64}', ref['sha256']), 'Invalid native reference digest')
    if set(ref) == {'payload_path','sha256'}:
        return str(relative(ref['payload_path']))
    require(set(ref) == {'commit','path','sha256'}, 'Native evidence reference schema differs')
    require(re.fullmatch('[0-9a-f]{40}', ref['commit']), 'Invalid evidence commit')
    return str(relative(ref['path']))

def cas_only(root):
    atlas = root / '.atlas'
    require(atlas.is_dir() and not atlas.is_symlink() and sorted(p.name for p in atlas.iterdir()) == ['cas'], 'Only CAS is permitted in native state')
    require((atlas / 'cas').is_dir() and not (atlas / 'cas').is_symlink(), 'CAS directory required')

def tree_inventory(root, include_cas=True):
    rows = []
    for path in sorted(root.rglob('*')):
        rel = path.relative_to(root).as_posix()
        require(not path.is_symlink(), 'Materialization symlink refused: ' + rel)
        if not include_cas and (rel == '.atlas' or rel.startswith('.atlas/')):
            continue
        require(path.is_dir() or path.is_file(), 'Non-regular materialization entry')
        if path.is_file():
            rows.append({'path': rel, 'bytes': path.stat().st_size, 'sha256': sha(path)})
    return rows

def extract_tar(archive, destination, prefix=None, runtime_links=False, maximum=2*1024*1024*1024):
    require(not destination.exists(), 'Fresh extraction destination required')
    selected = []
    seen = set()
    total = 0
    links = set()
    with tarfile.open(archive, 'r:gz') as tar:
        for member in tar.getmembers():
            name = member.name.rstrip('/')
            if prefix is not None:
                if name == prefix:
                    continue
                if not name.startswith(prefix + '/'):
                    continue
                name = name[len(prefix)+1:]
            relative(name)
            require(name not in seen, 'Repeated archive member')
            seen.add(name)
            require(member.isdir() or member.isfile() or (runtime_links and (member.issym() or member.islnk())), 'Archive entry type refused')
            if member.issym() or member.islnk():
                require(not PurePosixPath(member.linkname).is_absolute() and '\\' not in member.linkname, 'Absolute archive link refused')
                target = posixpath.normpath(posixpath.join(posixpath.dirname(name), member.linkname) if member.issym() else member.linkname)
                relative(target)
                links.add(name)
            if member.isfile():
                total += member.size
                require(total <= maximum, 'Archive expanded-size bound exceeded')
            copy_member = copy.copy(member)
            copy_member.name = name
            selected.append(copy_member)
        for member in selected:
            require(not any(str(p) in links for p in PurePosixPath(member.name).parents), 'Archive member beneath a link refused')
        destination.mkdir(parents=True)
        tar.extractall(destination, members=selected, filter='data')
    for path in destination.rglob('*'):
        if path.is_symlink():
            require(runtime_links and path.resolve().is_relative_to(destination.resolve()), 'Escaping extracted link refused')
    return {'members': len(selected), 'regular_bytes': total}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def acquire_artifact(repo_name, ref, destination):
    require(re.fullmatch('[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo_name), 'Invalid repository')
    if destination.exists():
        require(destination.is_file() and not destination.is_symlink() and destination.stat().st_size == ref['bytes'] and sha(destination) == ref['sha256'], 'Cached artifact differs')
        return destination
    token = os.environ.get('GITHUB_TOKEN')
    require(bool(token), 'Workflow-provided GITHUB_TOKEN required for read-only artifact download')
    url = f'https://api.github.com/repos/{repo_name}/actions/artifacts/{int(ref["artifact_id"])}/zip'
    request = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'})
    try:
        response = urllib.request.build_opener(NoRedirect).open(request, timeout=60)
    except urllib.error.HTTPError as error:
        require(error.code in (301,302,303,307,308), 'Artifact API download refused')
        location = error.headers.get('Location', '')
        parsed = urllib.parse.urlsplit(location)
        require(parsed.scheme == 'https' and parsed.hostname and parsed.username is None, 'Unsafe artifact redirect')
        # Never forward the GitHub credential to signed storage redirects; never log signed URLs.
        response = urllib.request.urlopen(urllib.request.Request(location), timeout=60)
    with response, destination.open('xb') as stream:
        total = 0
        while block := response.read(1024 * 1024):
            total += len(block)
            require(total <= ref['bytes'], 'Artifact exceeds exact expected size')
            stream.write(block)
    require(destination.stat().st_size == ref['bytes'] and sha(destination) == ref['sha256'], 'Downloaded artifact identity differs')
    return destination

def zip_member(archive, ref, destination):
    relative(ref['path'])
    with zipfile.ZipFile(archive) as outer:
        names = outer.namelist()
        require(names.count(ref['path']) == 1, 'Exact unique ZIP member required')
        info = outer.getinfo(ref['path'])
        require(not info.is_dir() and info.file_size == ref['bytes'], 'ZIP member size differs')
        with outer.open(info) as source, destination.open('xb') as target:
            shutil.copyfileobj(source, target)
    require(sha(destination) == ref['sha256'], 'ZIP member checksum differs')

def custody_inventory(root):
    rows=[]
    def visit(directory):
        for path in sorted(directory.iterdir()):
            name=path.relative_to(root).as_posix(); info=path.lstat()
            if stat.S_ISLNK(info.st_mode): rows.append({'path':name,'kind':'symlink','target':os.readlink(path)})
            elif stat.S_ISDIR(info.st_mode): visit(path)
            elif stat.S_ISREG(info.st_mode): rows.append({'path':name,'kind':'file','bytes':info.st_size,'sha256':sha(path)})
            else: rows.append({'path':name,'kind':'other','mode':info.st_mode})
    visit(root)
    return rows

def unresolved(value, path='config'):
    if value is None: return [path]
    if isinstance(value,dict): return [p for key,item in value.items() for p in unresolved(item,path+'.'+key)]
    if isinstance(value,list): return [p for index,item in enumerate(value) for p in unresolved(item,path+f'[{index}]')]
    return []

def validate_binding(cfg, prepared, binding, installed):
    require(set(binding)=={'schema','purpose','candidate_id','reviewers','decisions'},'Native binding schema differs')
    require(binding['schema']=='genesis-evaluation-binding/v1' and binding['purpose']=='isolated-evaluation-admission' and binding['candidate_id']==cfg['identities']['candidate_id'],'Binding purpose/candidate differs')
    reviews=cfg['admission_inputs']['reviews']; reviewers=[item['reviewer'] for item in reviews]
    require(len(reviewers)==len(set(reviewers))==len(binding['reviewers'])==len(binding['decisions'])==2 and set(reviewers)==set(binding['reviewers']) and '/root' not in reviewers,'Two supplied independent reviewer identities required')
    entries={entry['key']:entry for entry in prepared['candidate']['entries']}
    require(len(entries)==10,'Exactly ten prepared entries required')
    seen=set(); responses=set(); evidence=[]
    for decision in binding['decisions']:
        require(set(decision)=={'reviewer','decision_id','purpose','candidate_id','verdict','entries','request_ref','response_ref'},'Native decision schema differs')
        reviewer=decision['reviewer']; require(reviewer in reviewers and reviewer not in seen,'Unknown or repeated reviewer'); seen.add(reviewer)
        require(decision['purpose']==binding['purpose'] and decision['candidate_id']==binding['candidate_id'] and decision['verdict']=='PASS','A supplied decision is not an exact admission PASS')
        supplied=next(item for item in reviews if item['reviewer']==reviewer)
        for name in ('request','response'):
            item=supplied[name]; ref=decision[name+'_ref']
            require(ref=={'payload_path':item['destination_path'],'sha256':item['source']['sha256']},'Effective review reference differs from supplied bytes')
            require(sha(installed[item['destination_path']])==ref['sha256'],'Installed review bytes changed')
        response=decision['response_ref']['sha256']
        require(decision['decision_id']=='sha256:'+response and response not in responses,'Distinct literal response identities required'); responses.add(response)
        rows=decision['entries']; require(len(rows)==10 and {row['key'] for row in rows}==set(entries),'Decision entry coverage differs')
        for row in rows:
            require(set(row)=={'key','contract','result','inputs','criteria'},'Decision entry schema differs')
            entry=entries[row['key']]
            require(row['contract']==entry['contract'] and row['result']==entry['artifact']['result'] and row['inputs']==entry['inputs_id'],'Decision is not bound to the actual prepared entry')
            votes=row['criteria']
            require(len(votes)==4 and {vote['id'] for vote in votes}==ADMISSION_CRITERIA and all(set(vote)=={'id','verdict'} and vote['verdict']=='PASS' for vote in votes),'All forty exact cells per reviewer must already be PASS')
        evidence.append({key:decision[key] for key in ('reviewer','decision_id','request_ref','response_ref')})
    return evidence

def ratified_files(cfg):
    return {'prepared':cfg['files']['prepared'],'binding':cfg['admission_inputs']['binding']['source'],
        'ordinary_policy':cfg['admission_inputs']['ordinary_policy'],'evaluation_policy':cfg['admission_inputs']['evaluation_policy'],
        'control_script':cfg['control_script'],'case_plan':cfg['files']['case_plan'],'expected_inputs':cfg['files']['expected_inputs'],
        'generation_allocation':cfg['generation_allocation_source']}

def validate_ratification(repo, cfg, files, prepared, installed):
    original=checked(repo,cfg['principal_ratification']).read_bytes(); receipt=json.loads(original)
    allocation=cfg['generation_allocation']; identities=cfg['identities']
    expected={'schema':'genesis.membership-admission-principal-ratification/v1','decision':'RATIFY_THIS_EXACT_ISOLATED_ADMISSION',
        'ratifier':'/root','operation':'admit','execution_id':cfg['execution_id'],'source_C':C,'runtime_R':R,
        'candidate_id':identities['candidate_id'],'generation':allocation['baseline_generation'],'target_generation':allocation['target_generation'],
        'evaluation_plan':identities['evaluation_plan'],'obligation_set':identities['obligation_set'],'scope':'orchestra.s1'}
    require(all(receipt.get(key)==value for key,value in expected.items()),'Principal ratification identities or scope differ')
    governance={'kind':'advisory','tier':'T2','origin':'composed','predicate':False,'contested':False,'full_ratification_required':True,'fast_path_requested':False}
    require(receipt.get('governance_class')==governance and all(type(receipt['governance_class'][key]) is bool for key in ('predicate','contested','full_ratification_required','fast_path_requested')),'Only full ratification of this composed T2 advisory is covered')
    require(receipt['exact_files']==ratified_files(cfg) and receipt['generation_allocation']==allocation,'Ratified bytes or allocation differ')
    require(receipt['binding_destination_path']==cfg['admission_inputs']['binding']['destination_path'],'Ratified binding destination differs')
    require(receipt['read_budget_reset_authorized'] is False and receipt['target_admission_authorized'] is False,'Ratification widens this invocation')
    for name in ('prepared','case_plan','expected_inputs'): require(sha(files[name])==cfg['files'][name]['sha256'],'Ratified baseline file changed')
    for name in ('ordinary_policy','evaluation_policy'): checked(repo,cfg['admission_inputs'][name])
    checked(repo,cfg['generation_allocation_source']); checked(repo,cfg['control_script'])
    source_binding=checked(repo,cfg['admission_inputs']['binding']['source'])
    require(source_binding.read_bytes()==installed[cfg['admission_inputs']['binding']['destination_path']].read_bytes(),'Installed binding changed')
    evidence=validate_binding(cfg,prepared,json.loads(source_binding.read_bytes()),installed)
    require(receipt['review_evidence']==evidence and receipt['selected_review_cell_count']==80,'Ratification does not cover the actual eighty supplied cells')
    return original

def export_state(work):
    public=work/'results/public'; private=work/'results/private'
    custody_file=public/'unit-custody.json'
    require(custody_file.exists(),'No unit was restored by this invocation')
    custody=json.loads(custody_file.read_bytes()); info=UNIT.lstat()
    require(not UNIT.is_symlink() and info.st_dev==custody['device'] and info.st_ino==custody['inode'],'Only this invocation\'s owned unit may be exported')
    inventory=custody_inventory(UNIT); inventory_raw=raw_json(inventory); inventory_sha=digest(inventory_raw)
    reference=public/'export-state.json'
    if reference.exists():
        prior=json.loads(reference.read_bytes())
        archive=checked(private,prior['archive'])
        require(prior['inventory_sha256']==inventory_sha,'State changed after export; preserve and reconcile instead of overwriting')
        return prior
    require(not any(row['kind']=='other' for row in inventory),'Unexpected special entry; export refused without modifying it')
    archive=private/'membership-unit-state.tar.gz'; partial=private/f'membership-unit-state.tar.gz.partial-{os.getpid()}'
    require(not archive.exists() and not partial.exists(),'Fresh export paths required')
    save(private/'unit-state-inventory.json',inventory)
    with tarfile.open(partial,'w:gz',dereference=False) as tar:
        for path in sorted(UNIT.iterdir()): tar.add(path,arcname=path.name,recursive=True)
    os.replace(partial,archive)
    budgets=[]
    native=UNIT/'baseline/.atlas'
    if native.is_dir():
        for path in sorted(native.glob('evaluation-budget-*.json')):
            require(path.is_file() and not path.is_symlink(),'Budget alias refused')
            raw=path.read_bytes(); value=json.loads(raw)
            require(value.get('schema')=='evaluation-read-budget/v1','Budget schema differs; preserve private state without public disclosure')
            require(set(value)=={'schema','candidate','generation','consumer','mode','index_calls','read_calls','body_bytes_total'},'Budget has unexpected public fields')
            target=public/'budgets-after'/path.name; target.parent.mkdir(parents=True,exist_ok=True)
            if not target.exists(): target.write_bytes(raw)
            else: require(target.read_bytes()==raw,'Public budget copy changed')
            budgets.append({'path':path.relative_to(UNIT).as_posix(),'sha256':digest(raw),'bytes':len(raw),**value})
    target=UNIT/'target'; target_state=target/'.atlas'
    controls=private/'control-results'; target_outputs=[]
    for name in ('target-prepared.json','target-update.json'):
        path=controls/name
        if path.exists(): target_outputs.append({'path':'control-results/'+name,'bytes':path.stat().st_size,'sha256':sha(path),'classification':'PRIVATE_TARGET_OUTPUT'})
    result={'schema':'genesis.membership-admission-state-export/v1','recorded_utc':now(),'native_operations_in_export':0,
        'archive':{'path':archive.name,'bytes':archive.stat().st_size,'sha256':sha(archive)},'inventory_sha256':inventory_sha,
        'classification':'Principal custody only; contains original opaque CAS/oracle payloads and actual host descriptor/ledgers. Never rehost by editing the descriptor.',
        'target_exists':target.exists(),'target_state_children':sorted(p.name for p in target_state.iterdir()) if target_state.is_dir() else [],
        'target_outputs':target_outputs,'target_finalization':'NOT_RUN','target_admission':'NOT_RUN','budgets':budgets,'budget_reset_performed':False}
    save(reference,result)
    return result

def public_control_metadata(work):
    public=work/'results/public'; private=work/'results/private'; output=private/'control-results'
    if not output.is_dir(): return
    # Raw reads, preparations and target objects stay private. Only labels, boolean
    # observations and exact file identities are exposed, with no payload traversal.
    rows=[]
    for path in sorted(output.glob('*.json')):
        if re.fullmatch(r'\d+-[A-Za-z0-9-]+\.json',path.name):
            value=json.loads(path.read_bytes())
            require(set(value)>={'control','observation','expected','met','actual'},'Control record schema differs')
            require(value['met'] is None or type(value['met']) is bool,'Control result must be literal boolean/null')
            rows.append({key:value[key] for key in ('control','observation','expected','met')} | {
                'private_record':{'path':'control-results/'+path.name,'bytes':path.stat().st_size,'sha256':sha(path)},
                'attribution':'Literal invoker record; no independent maintenance verdict'})
    save(public/'control-observation-metadata.json',rows)
    path=output/'summary.json'
    if path.exists():
        value=json.loads(path.read_bytes())
        allowed={'schema','candidate','manifest','generation','control_plan_sha256','expected_inputs_sha256','run_id','run_attempt',
            'native_read_attempts','native_index_attempts','native_preparation_attempts','recipe_adapter_calls','target_prepared_preserved','observations',
            'unexpected_control_failures','original_m5_preserved','new_semantic_reviews','model_recipe_calls','target_admission','maintenance_acceptance',
            'original_closed_cases_rerun','automatic_retry','limits'}
        require(set(value)==allowed and value['schema']=='genesis.membership-complete-controls/v1','Invoker public-summary fields differ')
        shutil.copyfile(path,public/'control-summary.json')
    save(public/'private-control-output-refs.json',[{'path':'control-results/'+path.name,'bytes':path.stat().st_size,'sha256':sha(path)} for path in sorted(output.iterdir()) if path.is_file() and not path.is_symlink()])

def execute(args):
    require(os.environ.get('GITHUB_ACTIONS')=='true' and platform.system()=='Linux','Linux GitHub Actions only')
    require(os.environ.get('GITHUB_RUN_ATTEMPT')=='1','Rerun refused: preserve and reconcile any prior attempt')
    repo=Path(os.environ['GITHUB_WORKSPACE']).resolve(); work=Path(os.environ['GENESIS_WORK']).resolve()
    require(not work.is_relative_to(UNIT) and not work.is_relative_to(OLD_UNIT),'Control work must be outside both native units')
    cfg_path=checked(repo,{'path':args.config,'sha256':regular(repo,args.config_sha_file).read_text().strip()})
    cfg=json.loads(cfg_path.read_bytes())
    require(cfg['schema']=='genesis.membership-admission-ci/v1' and cfg['operation']=='first-baseline-admission-and-controls-once','Wrong operation scope')
    require(cfg['source_C']==C and cfg['runtime_R']==R and cfg['identities']==IDENTITIES and cfg['actor']=='/root','Frozen source/runtime/candidate identities differ')
    require(cfg['roots']=={name:str(UNIT/name) for name in ('source','baseline','target')},'Native roots differ')
    require(sha(Path(__file__))==cfg['executor_sha256'],'Frozen executor differs')
    require(not unresolved(cfg),'Unresolved configuration fields: '+', '.join(unresolved(cfg)))
    require(isinstance(cfg['execution_id'],str) and cfg['execution_id'].strip(),'Coordinator execution ID required')
    require(not UNIT.exists() and not (work/'results').exists(),'Fresh one-shot restoration required; no active state is deleted')
    public=work/'results/public'; private=work/'results/private'; downloads=work/'downloads'
    public.mkdir(parents=True); private.mkdir(); downloads.mkdir(parents=True,exist_ok=False)
    shutil.copyfile(cfg_path,public/'config-original.json'); shutil.copyfile(Path(__file__),public/'executor.py')
    state={'schema':'genesis.membership-admission-ci-state/v1','phase':'VALIDATING','started_utc':now(),'execution_id':cfg['execution_id'],
        'run_id':os.environ.get('GITHUB_RUN_ID'),'run_attempt':os.environ.get('GITHUB_RUN_ATTEMPT'),'control_commit':os.environ.get('GITHUB_SHA'),
        'commands':[],'native_initialization':'NOT_RUN','native_admission':'NOT_RUN','controls':'NOT_RUN','target_finalization':'NOT_RUN','target_admission':'NOT_RUN',
        'automatic_retry':False,'budget_reset_performed':False,'production_activation':False,'global_acceptance':False}
    def phase(name):
        state['phase']=name; state['updated_utc']=now(); save(public/'state.json',state,False); print(json.dumps({'phase':name}),flush=True)
    def command(label,argv,cwd,timeout=600,extra=None):
        extra=extra or {}
        require(set(extra)<={'ATLAS_RATIFY_TOKEN','GENESIS_CURRENT_CONFIG_SHA256'},'Unexpected subprocess override')
        if 'ATLAS_RATIFY_TOKEN' in extra: require(label=='native-admit' and extra['ATLAS_RATIFY_TOKEN']=='/root','Ratifier limited to this one native admission')
        if 'GENESIS_CURRENT_CONFIG_SHA256' in extra: require(label=='membership-controls','Control hash only for the one invoker')
        operation=private/'operations'/f'{len(state["commands"])+1:02d}-{label}'; operation.mkdir(parents=True)
        receipt={'schema':'genesis.membership-command-attempt/v1','label':label,'argv':[str(x) for x in argv],'cwd':str(cwd),'started_utc':now(),
            'status':'STARTED','automatic_retry':False,'inherited_ratifier_removed':True,'known_github_credentials_removed':True,'explicit_environment':{'ATLAS_ACTOR':'/root',**extra}}
        receipt_path=public/'operations'/operation.name/'receipt.json'; save(receipt_path,receipt)
        state['commands'].append({'label':label,'receipt':str(receipt_path.relative_to(public))}); phase(state['phase'])
        environment=os.environ.copy()
        for key in ('ATLAS_RATIFY_TOKEN','GITHUB_TOKEN','GH_TOKEN','GENESIS_CURRENT_CONFIG_SHA256','GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES'): environment.pop(key,None)
        environment.update(ATLAS_ACTOR='/root',GIT_OPTIONAL_LOCKS='0',GIT_TERMINAL_PROMPT='0'); environment.update(extra)
        start=time.monotonic(); process=None
        with (operation/'stdout.txt').open('xb') as stdout,(operation/'stderr.txt').open('xb') as stderr:
            try:
                process=subprocess.Popen(receipt['argv'],cwd=cwd,env=environment,stdin=subprocess.DEVNULL,stdout=stdout,stderr=stderr,start_new_session=True)
                try: receipt.update(status='COMPLETED',exit_code=process.wait(timeout=timeout))
                except subprocess.TimeoutExpired:
                    try: os.killpg(process.pid,signal.SIGKILL)
                    except ProcessLookupError:
                        receipt.setdefault('cleanup_observations',[]).append({'phase':'timeout','signal':'SIGKILL','result':'PROCESS_GROUP_ALREADY_ABSENT'})
                    process.wait(); receipt.update(status='TIMEOUT_PROCESS_GROUP_KILLED',exit_code=process.returncode)
            except BaseException as error:
                if process is not None and process.poll() is None:
                    try: os.killpg(process.pid,signal.SIGKILL)
                    except ProcessLookupError:
                        receipt.setdefault('cleanup_observations',[]).append({'phase':'execution-error','signal':'SIGKILL','result':'PROCESS_GROUP_ALREADY_ABSENT'})
                    process.wait()
                receipt.update(status='INTERRUPTED_OR_EXECUTION_ERROR',exit_code=None,error=type(error).__name__); raise
            finally:
                stdout.flush(); stderr.flush(); receipt.update(finished_utc=now(),elapsed_seconds=round(time.monotonic()-start,6))
                for name in ('stdout','stderr'):
                    path=operation/(name+'.txt'); receipt[name]={'private_path':str(path.relative_to(private)),'bytes':path.stat().st_size,'sha256':sha(path)}
                save(receipt_path,receipt,False)
        require(receipt['status']=='COMPLETED' and receipt.get('exit_code')==0,'Command failed or incomplete: '+label)
        return operation/'stdout.txt'
    failures=[]; runtime_ready=False; owned=False; source_before=None; descriptor_before=None
    runtime=work/'runtime'; atlas=runtime/'modules/atlas'; bun=runtime/'bin/bun'; identity=None
    try:
        allocation=cfg['generation_allocation']; generation=allocation['baseline_generation']; target_generation=allocation['target_generation']
        require(set(allocation)=={'schema','allocated_by','baseline_generation','target_generation','first_admission_of_this_candidate_generation','reuse_prior_native_state','read_budget_reset_authorized','target_admission_authorized'},'Allocation schema differs')
        require(allocation['schema']=='genesis.membership-generation-allocation/v1' and allocation['allocated_by']=='/root' and allocation['first_admission_of_this_candidate_generation'] is True,'Explicit first-generation allocation required')
        require(all(allocation[key] is False for key in ('reuse_prior_native_state','read_budget_reset_authorized','target_admission_authorized')),'Allocation widens restoration or target authority')
        require(all(isinstance(value,str) and re.fullmatch('[0-9a-f]{64}',value) for value in (generation,target_generation)) and generation!=target_generation and not ({generation,target_generation}&set(IDENTITIES.values())),'Generations must be distinct coordinator names, not candidate/plan IDs')
        require(json.loads(checked(repo,cfg['generation_allocation_source']).read_bytes())==allocation,'Coordinator allocation bytes differ')
        checked(repo,cfg['generation_allocation_provenance']); checked(repo,cfg['principal_ratification'])
        control_source=checked(repo,cfg['control_script']); require(sha(control_source)==CONTROL_SHA,'Reviewed invoker bytes differ')
        inputs=cfg['admission_inputs']; ordinary_source=checked(repo,inputs['ordinary_policy']); policy_source=checked(repo,inputs['evaluation_policy'])
        require(sha(ordinary_source)==ORDINARY_SHA,'Ordinary policy must be the unchanged supplied policy')
        require(json.loads(policy_source.read_bytes())=={'schema':'ownership-evaluation-policy/v1','root':str(UNIT/'baseline'),
            'evaluationPlan':IDENTITIES['evaluation_plan'],'obligationSet':IDENTITIES['obligation_set'],'evaluationCandidate':IDENTITIES['candidate_id'],
            'generation':generation,'scope':'orchestra.s1','actor':'/root','operations':['admit'],'consumer':None},'Initial evaluation policy must permit only this exact admission')
        documents={}
        require(len(inputs['reviews'])==2,'Two actual review records required')
        for item in [inputs['binding'],*[item[name] for item in inputs['reviews'] for name in ('request','response')]]:
            require(set(item)=={'source','destination_path'},'Review transport schema differs')
            destination=str(relative(item['destination_path'])); require(destination.startswith(ADMISSION_PREFIX),'Admission evidence must use its fresh namespace')
            path=checked(repo,item['source'])
            if destination in documents: require(path.read_bytes()==documents[destination].read_bytes(),'Conflicting shared request destination')
            else: documents[destination]=path
        require(inputs['binding']['destination_path']==ADMISSION_PREFIX+'binding.json','Exact binding destination required')
        require(command('control-head',['git','rev-parse','HEAD'],repo,30).read_text().strip()==os.environ['GITHUB_SHA'],'Control checkout identity differs')
        phase('RESTORING_QUALIFIED_RUNTIME')
        runtime_zip=acquire_artifact(cfg['repository'],cfg['runtime_artifact'],downloads/'runtime.zip'); release=work/'runtime-release'; release.mkdir()
        require({r['path'] for r in cfg['runtime_artifact']['files']}=={'genesis-evaluation-runtime.tar.gz','runtime-metadata.json','runtime-identity.json','checksums.sha256'} and len(cfg['runtime_artifact']['files'])==4,'Exact runtime release required')
        for ref in cfg['runtime_artifact']['files']: zip_member(runtime_zip,ref,release/ref['path'])
        metadata=json.loads((release/'runtime-metadata.json').read_bytes()); require(metadata==cfg['runtime_metadata_expected'],'Qualified runtime metadata differs')
        identity=json.loads((release/'runtime-identity.json').read_bytes())
        extract_tar(release/'genesis-evaluation-runtime.tar.gz',runtime,runtime_links=True)
        require(sha(regular(runtime,'bin/bun'))==metadata['bun_sha256'],'Bun differs'); bun.chmod(0o755)
        require(command('node-version',['node','--version'],atlas,30).read_text().strip()==metadata['node_version'],'Node version differs')
        require(command('bun-version',[bun,'--version'],atlas,30).read_text().strip()==metadata['bun_version'],'Bun version differs')
        require(json.loads(command('runtime-identity-before',[bun,'-e',IDENTITY_CODE],atlas,60).read_bytes())==identity,'Restored runtime identity differs'); runtime_ready=True
        shutil.copyfile(release/'runtime-metadata.json',public/'runtime-metadata-original.json')
        phase('RESTORING_NEW_PREPARATION_ONLY')
        prep=cfg['preparation']; public_zip=acquire_artifact(cfg['repository'],prep['public_artifact'],downloads/'preparation-public.zip')
        prior=work/'preparation-public'; prior.mkdir()
        for label,ref in prep['public_files'].items(): zip_member(public_zip,ref,prior/(label+'.json'))
        prior_state=json.loads((prior/'state.json').read_bytes()); prior_result=json.loads((prior/'result.json').read_bytes()); prior_export=json.loads((prior/'export.json').read_bytes())
        require(prior_state['preparation_complete'] is True and prior_state['failures']==[] and prior_state['run_id']==str(prep['run_id']) and prior_state['control_commit']==prep['control_commit'],'Actual preparation did not finish cleanly')
        require(prior_result['status']=='PREPARED_CAS_ONLY_NOT_ADMITTED' and prior_result['source_C']==C and prior_result['runtime_R']==R and prior_result['roots']==cfg['roots'],'Preparation result differs')
        require(prior_result['v1_candidate_id']==IDENTITIES['original_candidate'] and prior_result['v2_candidate_id']==IDENTITIES['candidate_id'] and prior_result['evaluation_plan']==IDENTITIES['evaluation_plan'] and prior_result['obligation_set']==IDENTITIES['obligation_set'],'Prepared native identities differ')
        require(prior_state['native_admission']==prior_state['native_consumption']=='NOT_RUN' and prior_result['generation']=='NOT_ASSIGNED','Cannot replay a previously admitted preparation')
        require(prior_export['source_and_baseline_cas_only'] is True and prior_export['target_exists'] is False and prior_export['descriptor_policy_projection_budget_created'] is False,'Original export was not CAS-only')
        require(json.loads((prior/'runtime_before.json').read_bytes())==json.loads((prior/'runtime_after.json').read_bytes())==identity,'Preparation runtime identity differs')
        private_zip=acquire_artifact(cfg['repository'],prep['private_artifact'],downloads/'preparation-private.zip')
        state_tar=downloads/'prepared-unit-state.tar.gz'; zip_member(private_zip,prep['state_member'],state_tar)
        require(prior_export['bytes']==prep['state_member']['bytes'] and prior_export['sha256']==prep['state_member']['sha256'],'Export and state archive binding differ')
        prior_inventory=work/'preparation-unit-state-inventory.json'; zip_member(private_zip,prep['inventory_member'],prior_inventory)
        staging=work/'restored-cas-only'; extract_tar(state_tar,staging,maximum=prep['state_regular_bytes'])
        require(sorted(path.name for path in staging.iterdir())==['baseline','source'],'Only new source and baseline may be restored')
        require(tree_inventory(staging)==json.loads(prior_inventory.read_bytes()),'Restored state differs from its exact preparation inventory')
        for name in ('source','baseline'): cas_only(staging/name)
        UNIT.mkdir(); info=UNIT.stat(); owned=True
        save(public/'unit-custody.json',{'schema':'genesis.membership-unit-custody/v1','root':str(UNIT),'device':info.st_dev,'inode':info.st_ino,'execution_id':cfg['execution_id'],'candidate_id':IDENTITIES['candidate_id']})
        for name in ('source','baseline'): shutil.move(staging/name,UNIT/name)
        source=UNIT/'source'; baseline=UNIT/'baseline'; source_before=tree_inventory(source)
        for name in ('source','baseline'):
            require(command('head-'+name,['git','rev-parse','HEAD'],UNIT/name,30).read_text().strip()==C,'Restored real Git HEAD differs')
        files={name:checked(UNIT,ref) for name,ref in cfg['files'].items()}
        require(set(files)=={'prepared','original_prepared','plan','obligations','case_plan','expected_inputs'},'Exact prepared input set required')
        for name in ('prepared','original_prepared','plan','obligations'):
            require(files[name].read_bytes()==(prior/(name+'.json')).read_bytes(),'Prepared metadata differs from public preparation output')
        prepared=json.loads(files['prepared'].read_bytes()); candidate=prepared['candidate']; plan=json.loads(files['plan'].read_bytes())
        require(prepared['schema']=='genesis-native-prepared/v2' and prepared['candidate_id']==IDENTITIES['candidate_id'] and candidate['repo_root']==str(baseline) and candidate['source_revision']==candidate['observed_head']==C and candidate['phase']=='evaluation' and candidate['scope']=='orchestra.s1','Prepared candidate scope differs')
        require(candidate['runtime_identity']==identity and candidate['evaluation']=={'phase':'evaluation','evaluationPlan':IDENTITIES['evaluation_plan'],'obligationSet':IDENTITIES['obligation_set']},'Prepared runtime/plan differs')
        require(candidate['original_candidate']==IDENTITIES['original_candidate'],'Original V1 identity differs')
        require(sha(files['case_plan'])==PLAN_SHA and sha(files['expected_inputs'])==EXPECTED_SHA,'Prospective control expectations changed')
        require(plan['maintenance']['control_plan_ref']=={'payload_path':'evaluation-plan-membership-v2/controls-prospective.json','sha256':PLAN_SHA},'Main controls are not bound to the actual plan')
        for path in documents:
            for observation in candidate['observations']:
                key=observation['key']
                require(key!='file:'+path and not (key.startswith('members:') and (path==key[8:] or path.startswith(key[8:]+'/'))),'New admission evidence would change a prepared input selection')
        installed={}
        for path,origin in documents.items():
            destination=baseline/relative(path); destination.parent.mkdir(parents=True,exist_ok=True); require(not destination.exists(),'Admission evidence destination already exists')
            shutil.copyfile(origin,destination); installed[path]=destination
        ratification=validate_ratification(repo,cfg,files,prepared,installed)
        shutil.copyfile(checked(repo,cfg['generation_allocation_source']),public/'generation-allocation-original.json')
        shutil.copyfile(checked(repo,cfg['generation_allocation_provenance']),public/'generation-allocation-provenance-original.json')
        (public/'principal-ratification-original.json').write_bytes(ratification)
        control_target=atlas/'packages/adapter-io/test/current-unit-controls-v2.ts'; require(not control_target.exists(),'Control module destination already exists'); shutil.copyfile(control_source,control_target)
        require(json.loads(command('runtime-identity-after-control-install',[bun,'-e',IDENTITY_CODE],atlas,60).read_bytes())==identity,'Installing the control changed the qualified runtime identity')
        cas_only(source); cas_only(baseline); require(not (UNIT/'target').exists(),'Target must still be absent')
        state['native_initialization']='ATTEMPT_STARTED'; phase('INITIALIZING_NEW_NATIVE_BASELINE')
        cli=atlas/'scripts/genesis-evaluation.ts'
        initialized=json.loads(command('native-init-store',[bun,cli,'init-store',baseline,files['prepared'],generation],atlas,120).read_bytes())
        require(initialized=={'kind':'evaluation-store-initialized','policy':'NOT_CREATED','admission':'NOT_RUN'},'Unexpected initializer result')
        state['native_initialization']='INITIALIZED_BY_NATIVE_CLI'
        descriptor_path=regular(baseline,'.atlas/evaluation-store.json'); descriptor_before=descriptor_path.read_bytes(); descriptor=json.loads(descriptor_before); host=baseline.stat()
        require(descriptor=={'schema':'ownership-evaluation-store/v1','root':str(baseline),'device':host.st_dev,'inode':host.st_ino,
            'evaluationPlan':IDENTITIES['evaluation_plan'],'obligationSet':IDENTITIES['obligation_set'],'evaluationCandidate':IDENTITIES['candidate_id'],
            'generation':generation,'scope':'orchestra.s1','original_root':str(source),'initialized_cas_only':True},'Native descriptor differs from the actual fresh host/allocation')
        (public/'native-descriptor-original.json').write_bytes(descriptor_before)
        phase('INSTALLING_EXACT_ADMISSION_POLICIES')
        for origin,name in ((ordinary_source,'policy.json'),(policy_source,'evaluation-policy.json')):
            with (baseline/'.atlas'/name).open('xb') as stream: stream.write(origin.read_bytes())
        require(validate_ratification(repo,cfg,files,prepared,installed)==ratification,'Ratification or reviewed bytes changed before admission')
        state['native_admission']='ATTEMPT_STARTED'; phase('ADMITTING_ONCE_WITH_ACTUAL_PAIRED_BINDING')
        admitted_path=command('native-admit',[bun,cli,'admit',baseline,files['prepared'],inputs['binding']['destination_path']],atlas,600,{'ATLAS_RATIFY_TOKEN':'/root'})
        admitted=json.loads(admitted_path.read_bytes())
        require(admitted['kind']=='evaluation-admission-attempt' and admitted['phase']=='evaluation' and admitted['candidate_id']==IDENTITIES['candidate_id'] and admitted['generation']==generation and re.fullmatch('[0-9a-f]{64}',admitted['ownership']),'Actual admission identities differ')
        gates=admitted['check']['gates']
        require(admitted['check']['wouldEmit'] is True and len(gates)==4 and {g['gate'] for g in gates}=={'shape','truth','authz','ratify'} and all(g['pass'] is True for g in gates),'Native admission did not pass all four real gates')
        require(admitted['emission']['ok'] is True and admitted['emission']['data']['emitted'] is True,'Native admission did not emit')
        state.update(native_admission='EMITTED',actual_manifest=admitted['ownership'],actual_generation=admitted['generation'])
        save(public/'admission-native-metadata.json',{'kind':admitted['kind'],'phase':admitted['phase'],'candidate_id':admitted['candidate_id'],'ownership':admitted['ownership'],'generation':admitted['generation'],'check':admitted['check'],
            'emission_ok':admitted['emission']['ok'],'emitted':admitted['emission']['data']['emitted'],'private_stdout':{'path':admitted_path.relative_to(private).as_posix(),'bytes':admitted_path.stat().st_size,'sha256':sha(admitted_path)}})
        require(not list((baseline/'.atlas').glob('evaluation-budget-*.json')),'A budget appeared before any authorized consumer invocation; do not reset it')
        invoker={'schema':'genesis.membership-control-input/v1','baseline_is_fresh_admitted_materialization':True,
            'prepared':{'path':str(files['prepared']),'sha256':sha(files['prepared'])},'admission':{'path':str(admitted_path),'sha256':sha(admitted_path)},
            'case_plan':{'path':str(files['case_plan']),'sha256':PLAN_SHA},'expected_inputs':{'path':str(files['expected_inputs']),'sha256':EXPECTED_SHA},
            'baseline_root':str(baseline),'target_root':str(UNIT/'target'),'output':str(private/'control-results'),
            'candidate_id':admitted['candidate_id'],'manifest':admitted['ownership'],'generation':admitted['generation'],'target_generation':target_generation,
            'readme_original_sha256':'076ff76af2dd5dcd98595614613a1d566ee8609acf379d55056905548736e550','omitted_input_key':'file:genesis-stage2/domains/request-original.md'}
        invoker_path=public/'actual-control-input.json'; save(invoker_path,invoker)
        save(public/'actual-control-input-binding.json',{'schema':'genesis.membership-control-input-binding/v1','meaning':'Mechanical binding to actual admission; no new expectation or vote',
            'sha256':sha(invoker_path),'native_admission_stdout_sha256':sha(admitted_path),'invoker_sha256':CONTROL_SHA,'target_generation_allocation':cfg['generation_allocation_source']})
        phase('INVOKING_PROSPECTIVE_CONTROLS_ONCE'); state['controls']='STARTED'; save(public/'state.json',state,False)
        command('membership-controls',[bun,control_target,invoker_path],atlas,900,{'GENESIS_CURRENT_CONFIG_SHA256':sha(invoker_path)})
        state['controls']='PROCESS_COMPLETED'; phase('CONTROL_COLLECTION_COMPLETED_TARGET_NOT_ADMITTED')
    except BaseException as error:
        failures.append({'phase':state['phase'],'error':type(error).__name__+': '+str(error)})
        save(private/'execution-error.json',{'failures':failures,'traceback':traceback.format_exc()}); phase('FAILED_OR_INTERRUPTED_STATE_PRESERVED')
    finally:
        if runtime_ready:
            try:
                after=json.loads(command('runtime-identity-after',[bun,'-e',IDENTITY_CODE],atlas,60).read_bytes())
                save(public/'runtime-identity-comparison.json',{'equal':after==identity,'before_sha256':digest(raw_json(identity)),'after_sha256':digest(raw_json(after))})
                require(after==identity,'Qualified runtime identity changed')
            except BaseException as error: failures.append({'phase':'FINAL_RUNTIME_IDENTITY','error':type(error).__name__+': '+str(error)})
        if owned:
            try:
                if source_before is not None: require(tree_inventory(UNIT/'source')==source_before,'Untouched source carrier changed')
                if descriptor_before is not None: require(regular(UNIT/'baseline','.atlas/evaluation-store.json').read_bytes()==descriptor_before,'Native descriptor changed; do not rewrite or rehost it')
                target_state=UNIT/'target/.atlas'
                if target_state.exists(): require(sorted(path.name for path in target_state.iterdir())==['cas'],'Target gained serving state unexpectedly')
            except BaseException as error: failures.append({'phase':'FINAL_NATIVE_STATE','error':type(error).__name__+': '+str(error)})
            try: public_control_metadata(work)
            except BaseException as error: failures.append({'phase':'PUBLIC_ALLOWLIST_EXPORT','error':type(error).__name__+': '+str(error)})
            try: export_state(work)
            except BaseException as error: failures.append({'phase':'PRIVATE_STATE_EXPORT','error':type(error).__name__+': '+str(error)})
        state.update(finished_utc=now(),failures=failures,collection_complete=not failures,maintenance_acceptance='NOT_CLAIMED')
        if failures: state['phase']='FAILED_OR_INTERRUPTED_STATE_PRESERVED'
        save(public/'state.json',state,False)
    return 1 if failures else 0

def main():
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('mode',choices=['run','export']); parser.add_argument('--config'); parser.add_argument('--config-sha-file')
    args=parser.parse_args()
    if args.mode=='export':
        require(os.environ.get('GITHUB_ACTIONS')=='true' and platform.system()=='Linux','Linux Actions export only')
        work=Path(os.environ['GENESIS_WORK']).resolve()
        if not (work/'results/public/unit-custody.json').exists():
            print(json.dumps({'exported':False,'reason':'No native unit restored by this invocation','native_operations':0})); return 0
        result=export_state(work); print(json.dumps({'exported':True,'archive_sha256':result['archive']['sha256'],'native_operations':0})); return 0
    require(args.config and args.config_sha_file,'Exact configuration references required')
    return execute(args)

if __name__=='__main__':
    raise SystemExit(main())
