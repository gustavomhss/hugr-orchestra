#!/usr/bin/env python3
"""CI-only native V1/V2 preparation. No admission, policy, consumer or ratification operation."""
from __future__ import annotations
import argparse
import base64
import copy
import datetime
import hashlib
import json
import os
import platform
import posixpath
import re
import signal
import shutil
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
PLAN_KEYS = {'schema','package_path','original_prepared','obligations','entries','consumer_ids','consumer_modes','read_limits','maintenance','implementation','isolation'}
OBLIGATION_KEYS = {'schema','original_candidate','original_contract','criteria','normative_refs','oracle_refs','status'}
IDENTITY_CODE = 'import { evaluationRuntimeIdentity } from "./packages/adapter-io/src/evaluation-runtime-identity.ts"; console.log(JSON.stringify(evaluationRuntimeIdentity()))'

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

def native_ref(root, path):
    return {'payload_path': path, 'sha256': sha(regular(root, path))}

def check_native_ref(root, ref):
    return checked(root, {'path': native_reference_path(ref), 'sha256': ref['sha256']})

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

def run(args):
    require(os.environ.get('GITHUB_ACTIONS') == 'true' and platform.system() == 'Linux', 'Linux GitHub Actions only')
    require(os.environ.get('GITHUB_RUN_ATTEMPT') == '1', 'Reconcile prior attempt instead of automatic rerun')
    repo = Path(os.environ['GITHUB_WORKSPACE']).resolve()
    work = Path(os.environ['GENESIS_WORK']).resolve()
    require(work.is_absolute() and not work.is_relative_to(UNIT) and not work.is_relative_to(OLD_UNIT), 'Disjoint work directory required')
    expected_sha = regular(repo, args.config_sha_file).read_text().strip()
    cfg_path = checked(repo, {'path': args.config, 'sha256': expected_sha})
    cfg = json.loads(cfg_path.read_bytes())
    require(cfg['schema'] == 'genesis.membership-preparation-ci/v1' and cfg['operation'] == 'native-prepare-only', 'Wrong operation scope')
    require(cfg['source_C'] == C and cfg['runtime_R'] == R and cfg['roots'] == {name: str(UNIT/name) for name in ('source','baseline','target')}, 'Frozen identities or roots differ')
    require(sha(Path(__file__)) == cfg['executor_sha256'], 'Frozen executor differs')
    expected = json.loads(checked(repo, cfg['expected_inputs']).read_bytes())
    require(expected['schema'] == 'genesis.membership-preparation-expected/v1' and expected['source_C'] == C, 'Expected-inputs schema differs')
    public = work / 'results/public'; private = work / 'results/private'; downloads = work / 'downloads'
    require(not (work/'results').exists() and not UNIT.exists(), 'Fresh one-shot state required; old state is never deleted')
    public.mkdir(parents=True); private.mkdir(); downloads.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(cfg_path,public/'config-original.json')
    shutil.copyfile(checked(repo,cfg['expected_inputs']),public/'expected-inputs-original.json')
    shutil.copyfile(Path(__file__),public/'executor.py')
    state = {'schema': 'genesis.membership-preparation-state/v1', 'phase': 'VALIDATING', 'started_utc': now(),
             'run_id': os.environ.get('GITHUB_RUN_ID'), 'run_attempt': os.environ.get('GITHUB_RUN_ATTEMPT'),
             'control_commit': os.environ.get('GITHUB_SHA'), 'commands': [], 'automatic_retry': False,
             'native_admission': 'NOT_RUN', 'native_consumption': 'NOT_RUN', 'generation': 'NOT_ASSIGNED',
             'target_prepared': False, 'production_activation': False, 'global_acceptance': False}
    def phase(name):
        state['phase'] = name; state['updated_utc'] = now(); save(public/'state.json', state, False)
        print(json.dumps({'phase': name}), flush=True)
    def command(label, argv, cwd, timeout=600):
        operation = public/'operations'/f'{len(state["commands"])+1:02d}-{label}'; operation.mkdir(parents=True)
        receipt = {'label': label, 'argv': [str(x) for x in argv], 'cwd': str(cwd), 'status': 'STARTED', 'started_utc': now(),
                   'automatic_retry': False, 'ratifier_removed': True, 'github_credentials_not_forwarded': True}
        save(operation/'receipt.json', receipt)
        state['commands'].append({'label': label, 'receipt': str((operation/'receipt.json').relative_to(public))}); phase(state['phase'])
        environment = os.environ.copy()
        for name in ('ATLAS_RATIFY_TOKEN','GITHUB_TOKEN','GH_TOKEN','GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES'):
            environment.pop(name, None)
        environment.update(ATLAS_ACTOR='/root', GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0')
        start = time.monotonic()
        with (operation/'stdout.txt').open('xb') as stdout, (operation/'stderr.txt').open('xb') as stderr:
            process = None
            try:
                process = subprocess.Popen(receipt['argv'], cwd=cwd, env=environment, stdin=subprocess.DEVNULL, stdout=stdout, stderr=stderr, start_new_session=True)
                try:
                    exit_code = process.wait(timeout=timeout)
                    receipt.update(status='COMPLETED', exit_code=exit_code)
                except subprocess.TimeoutExpired:
                    try: os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        receipt.setdefault('cleanup_observations',[]).append({'phase':'timeout','signal':'SIGKILL','result':'PROCESS_GROUP_ALREADY_ABSENT'})
                    process.wait()
                    receipt.update(status='TIMEOUT_PROCESS_GROUP_KILLED', exit_code=process.returncode)
            except BaseException as error:
                if process is not None and process.poll() is None:
                    try: os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        receipt.setdefault('cleanup_observations',[]).append({'phase':'execution-error','signal':'SIGKILL','result':'PROCESS_GROUP_ALREADY_ABSENT'})
                    process.wait()
                receipt.update(status='EXECUTION_ERROR', exit_code=None, error=type(error).__name__)
                raise
            finally:
                stdout.flush(); stderr.flush()
                receipt.update(finished_utc=now(), elapsed_seconds=round(time.monotonic()-start,6))
                for stream in ('stdout','stderr'):
                    path = operation/(stream+'.txt'); receipt[stream+'_sha256']=sha(path); receipt[stream+'_bytes']=path.stat().st_size
                save(operation/'receipt.json', receipt, False)
        require(receipt.get('exit_code') == 0 and receipt['status'] == 'COMPLETED', 'Command incomplete or failed: ' + label)
        return operation/'stdout.txt'
    failures=[]; runtime_ready=False; owned=False; identity=None
    runtime=work/'runtime'; atlas=runtime/'modules/atlas'; bun=runtime/'bin/bun'
    try:
        # Every externally supplied document is fixed before either native preparation.
        external_documents={}
        for ref in [cfg['compatibility_decision'],cfg['overlay_manifest'],*cfg['overlay']['parts']]:
            checked(repo,ref)
        for item in cfg['additional_documents']:
            require(set(item)=={'source','destination_path'},'Additional document configuration differs')
            destination_path=str(relative(item['destination_path']))
            require(destination_path.startswith('evaluation-plan-membership-v2/') and destination_path not in external_documents,'Additional document destination differs')
            external_documents[destination_path]=checked(repo,item['source'])
        for path in cfg['paths'].values():
            require(str(relative(path)).startswith('evaluation-plan-membership-v2/'),'Generated path outside prospective namespace')
        require(len(set(cfg['paths'].values()))==len(cfg['paths']) and not (set(cfg['paths'].values()) & set(external_documents)),'Generated and supplied document paths overlap')
        require(cfg['maintenance_control_path'] in external_documents,'Main maintenance plan must be explicitly supplied')
        controls=json.loads(external_documents[cfg['maintenance_control_path']].read_bytes())
        require(controls['schema']=='genesis.membership-complete-maintenance-controls/v1' and controls['state']=='PROSPECTIVE_NOT_EXECUTED','Control plan schema/state differs')
        require(controls['source_C']==C and controls['runtime_R']==R and controls['roots']==cfg['roots'],'Control plan identity differs')
        require([operation['id'] for operation in controls['operations']]==cfg['maintenance_operations'] and len(set(cfg['maintenance_operations']))==len(cfg['maintenance_operations']),'Control operation identities differ')
        require(cfg['additional_consumers']==[{'id':'MAINT-SHARED','mode':'deep'},{'id':'MAINT-MANIFEST','mode':'deep'}],'Only the two prospective shared-authority cases may be added')
        require(controls['new_case_ids']==[row['id'] for row in cfg['additional_consumers']],'Prospective consumer additions differ')
        require({ref['path'] for ref in cfg['runtime_artifact']['files']}=={'genesis-evaluation-runtime.tar.gz','runtime-metadata.json','runtime-identity.json','checksums.sha256'} and len(cfg['runtime_artifact']['files'])==4,'Exact four runtime release files required')
        require(command('control-head',['git','rev-parse','HEAD'],repo,30).read_text().strip() == os.environ['GITHUB_SHA'], 'Control checkout identity differs')
        phase('RESTORING_QUALIFIED_RUNTIME')
        runtime_zip=acquire_artifact(cfg['repository'],cfg['runtime_artifact'],downloads/'runtime.zip')
        runtime_files=work/'runtime-files'; runtime_files.mkdir()
        for ref in cfg['runtime_artifact']['files']:
            zip_member(runtime_zip,ref,runtime_files/ref['path'])
        metadata=json.loads((runtime_files/'runtime-metadata.json').read_bytes())
        require(metadata == cfg['runtime_metadata_expected'], 'Qualified runtime metadata differs')
        require(metadata['source_revision']==R and metadata['tests_passed']==96 and metadata['tests_failed']==metadata['tests_pending']==0 and metadata['runtime_identity_unchanged_during_tests'] is True, 'Runtime qualification gate incomplete')
        identity=json.loads((runtime_files/'runtime-identity.json').read_bytes())
        extract_tar(runtime_files/'genesis-evaluation-runtime.tar.gz',runtime,runtime_links=True)
        require(sha(regular(runtime,'bin/bun'))==metadata['bun_sha256'], 'Bun binary differs'); bun.chmod(0o755)
        require(command('node-version',['node','--version'],atlas,30).read_text().strip()==metadata['node_version'], 'Node version differs')
        require(command('bun-version',[bun,'--version'],atlas,30).read_text().strip()==metadata['bun_version'], 'Bun version differs')
        observed=json.loads(command('runtime-identity-before',[bun,'-e',IDENTITY_CODE],atlas,60).read_bytes())
        require(observed==identity,'Restored runtime identity differs'); runtime_ready=True
        save(public/'runtime-identity-before.json',observed)
        shutil.copyfile(runtime_files/'runtime-metadata.json',public/'runtime-metadata-original.json')
        phase('RESTORING_SOURCE_CAS_ONLY')
        source_zip=acquire_artifact(cfg['repository'],cfg['source_artifact'],downloads/'source.zip')
        state_tar=downloads/'current-unit-state.tar.gz'; zip_member(source_zip,cfg['source_artifact']['state_member'],state_tar)
        UNIT.mkdir(); owned=True; state['unit_device']=UNIT.stat().st_dev; state['unit_inode']=UNIT.stat().st_ino
        source=UNIT/'source'; baseline=UNIT/'baseline'
        source_stats=extract_tar(state_tar,source,prefix='source',maximum=cfg['source_artifact']['source_regular_bytes'])
        require(source_stats['regular_bytes']==cfg['source_artifact']['source_regular_bytes'] and source_stats['members']==cfg['source_artifact']['source_members_without_root'], 'Source archive inventory differs')
        cas_only(source); tree_inventory(source,False)
        require((source/'.git').is_dir() and not (source/'.git/commondir').exists() and not (source/'.git/objects/info/alternates').exists(), 'Self-contained source Git required')
        require(command('source-head',['git','rev-parse','HEAD'],source,30).read_text().strip()==C,'Real source HEAD differs')
        inputs=work/'metadata-inputs'; inputs.mkdir()
        with tarfile.open(state_tar,'r:gz') as archive:
            for label,ref in expected['original_metadata'].items():
                relative(ref['archive_path'])
                member=archive.getmember(ref['archive_path']); require(member.isfile() and not member.issym() and member.size==ref['bytes'],'Original metadata must match the expected regular file')
                raw=archive.extractfile(member).read(); require(digest(raw)==ref['sha256'],'Original metadata differs: '+label)
                (inputs/(label+'.json')).write_bytes(raw)
        original_plan=json.loads((inputs/'plan.json').read_bytes()); original_obligations=json.loads((inputs/'obligations.json').read_bytes()); original_prepared=json.loads((inputs/'prepared_v1.json').read_bytes())
        require(set(original_plan)==PLAN_KEYS and set(original_obligations)==OBLIGATION_KEYS,'Original native schemas differ')
        require(original_obligations['criteria']==expected['final_criteria'],'Final criteria differ')
        prospective_consumers=original_plan['consumer_ids']+[row['id'] for row in cfg['additional_consumers']]
        prospective_modes={**original_plan['consumer_modes'],**{row['id']:row['mode'] for row in cfg['additional_consumers']}}
        require(len(set(prospective_consumers))==len(prospective_consumers),'Prospective consumer already exists')
        require(controls['consumer_cases']==[{'id':key,'mode':prospective_modes[key],'limits':original_plan['read_limits'][prospective_modes[key]]} for key in prospective_consumers],'Control consumers or preserved ceilings differ')
        original_pack=json.loads(checked(source,expected['original_package']).read_bytes())
        overlay_bytes=b''.join(checked(repo,ref).read_bytes().strip() for ref in cfg['overlay']['parts'])
        require(re.fullmatch(rb'[A-Za-z0-9+/=]+',overlay_bytes) is not None,'Invalid overlay encoding')
        raw=base64.b64decode(overlay_bytes,validate=True)
        require(len(raw)==cfg['overlay']['bytes'] and digest(raw)==cfg['overlay']['sha256'],'Overlay identity differs')
        overlay_tar=downloads/'overlay.tar.gz'; overlay_tar.write_bytes(raw)
        overlay=work/'overlay'; extract_tar(overlay_tar,overlay,maximum=cfg['overlay']['maximum_regular_bytes'])
        manifest=json.loads(checked(repo,cfg['overlay_manifest']).read_bytes())
        require(tree_inventory(overlay)==manifest['files'],'Exact overlay inventory differs')
        for row in manifest['files']:
            origin=regular(overlay,row['path']); target=source/relative(row['path']); target.parent.mkdir(parents=True,exist_ok=True)
            if target.exists(): require(not target.is_symlink() and target.is_file() and sha(target)==row['sha256'],'Overlay would change an existing source file')
            else: shutil.copyfile(origin,target)
        package=checked(source,expected['new_package']); pack=json.loads(package.read_bytes())
        require({k:v for k,v in pack.items() if k!='artifacts'}=={k:v for k,v in original_pack.items() if k!='artifacts'},'Transport top-level semantics changed')
        additions=0
        for before,after in zip(original_pack['artifacts'],pack['artifacts'],strict=True):
            require({k:v for k,v in before.items() if k not in ('input_keys','source_refs')}=={k:v for k,v in after.items() if k not in ('input_keys','source_refs')},'Artifact result/evidence fields changed')
            require(after['input_keys'][:len(before['input_keys'])]==before['input_keys'] and after['source_refs'][:len(before['source_refs'])]==before['source_refs'],'Original declaration lost')
            additions+=len(after['input_keys'])-len(before['input_keys'])
        require(additions==expected['added_entry_bindings'],'Membership expansion differs')
        phase('PREPARING_REAL_V1')
        v1_rel=cfg['paths']['prepared_v1']; v1_path=source/relative(v1_rel); v1_path.parent.mkdir(parents=True,exist_ok=True)
        stdout=command('native-v1-prepare',[bun,atlas/'scripts/genesis-native.ts','prepare',source,expected['new_package']['path'],v1_path],atlas,600)
        v1=json.loads(v1_path.read_bytes()); require(v1==json.loads(stdout.read_bytes()) and v1['schema']=='genesis-native-prepared/v1','V1 output differs')
        require(v1['candidate_id']!=original_prepared['candidate_id'],'The changed root/transport must yield a new V1 identity')
        require(v1['candidate']['repo_root']==str(source) and v1['candidate']['source_revision']==v1['candidate']['observed_head']==C,'V1 source/root differs')
        require(v1['candidate']['transport']['sha256']==expected['new_package']['sha256'] and v1['candidate']['criteria']==expected['final_criteria'],'V1 transport/criteria differs')
        old_results={e['key']:e['artifact']['result'] for e in original_prepared['candidate']['entries']}
        require({e['key']:e['artifact']['result'] for e in v1['candidate']['entries']}==old_results,'Result changed; new semantic review required')
        require(controls['expected_complete_result_ids']==old_results and controls['direct_input_readers']==expected['readme_direct_readers'],'Public control expectations differ from preserved results/input mapping')
        protocol_key='file:'+native_reference_path(pack['protocol_ref'])
        wanted_inputs={a['key']:list(dict.fromkeys([*a['input_keys'],protocol_key])) for a in pack['artifacts']}
        for entry in v1['candidate']['entries']:
            require([i['key'] for i in entry['inputs']]==wanted_inputs[entry['key']],'V1 exact input transform differs')
        cas_only(source); shutil.copyfile(v1_path,public/'native-prepared-v1.json')
        source_after=tree_inventory(source,False); save(public/'source-after-v1-inventory.json',source_after)
        phase('INSTANTIATING_EXACT_EVALUATION_PLAN')
        shutil.copytree(source,baseline); cas_only(baseline)
        require(command('baseline-head',['git','rev-parse','HEAD'],baseline,30).read_text().strip()==C,'Baseline real Git head differs')
        case_template=checked(baseline,expected['case_template']); case=json.loads(case_template.read_bytes())
        require(case['direct_input_readers']==expected['readme_direct_readers'] and case['expected_recipe_calls']==3 and case['expected_domains_recipe_calls']==0,'Prospective expectations differ')
        case['runtime_candidate_revision']=R; case['runtime_qualification']=metadata['qualification']
        case['prepared_v1']={'candidate_id':v1['candidate_id'],**native_ref(baseline,v1_rel)}
        for name in ('prepared_v2','candidate_id','evaluation_plan'):
            case[name]='BOUND_EXTERNALLY_BY_NATIVE_PREPARED_OUTPUT_TO_AVOID_SELF_REFERENCE'
        case['generation']='NOT_ASSIGNED_DURING_PREPARATION'
        case_rel=cfg['paths']['instantiated_case']; save(baseline/relative(case_rel),case)
        compatibility=checked(repo,cfg['compatibility_decision']); compatibility_rel=cfg['paths']['compatibility_decision']
        destination=baseline/relative(compatibility_rel); destination.parent.mkdir(parents=True,exist_ok=True); require(not destination.exists(),'Compatibility destination exists'); shutil.copyfile(compatibility,destination)
        for path,origin in external_documents.items():
            destination=baseline/relative(path); destination.parent.mkdir(parents=True,exist_ok=True)
            require(not destination.exists(),'Additional document would replace source bytes'); shutil.copyfile(origin,destination)
        metadata_rel=cfg['paths']['runtime_qualification']; shutil.copyfile(runtime_files/'runtime-metadata.json',baseline/relative(metadata_rel))
        implementation={}
        for path in expected['runtime_implementation_paths']:
            origin=regular(runtime,path); destination_rel=cfg['paths']['implementation_prefix']+'/'+path
            destination=baseline/relative(destination_rel); destination.parent.mkdir(parents=True,exist_ok=True); require(not destination.exists(),'Implementation snapshot exists')
            shutil.copyfile(origin,destination); implementation[destination_rel]=sha(destination)
        obligations=copy.deepcopy(original_obligations)
        obligations['original_candidate']=v1['candidate_id']; obligations['original_contract']=v1['candidate']['contract']
        added_normative_paths=[expected['case_template']['path'],case_rel,compatibility_rel,metadata_rel,*external_documents]
        require(len(set(added_normative_paths))==len(added_normative_paths),'Duplicate new normative path')
        obligations['normative_refs'] += [native_ref(baseline,path) for path in added_normative_paths]
        require(set(obligations)==OBLIGATION_KEYS and obligations['criteria']==original_obligations['criteria'] and obligations['oracle_refs']==original_obligations['oracle_refs'],'Obligation semantics changed')
        require(obligations['status']=='PENDING_FINAL_EVIDENCE','Final acceptance must remain pending')
        obligation_rel=cfg['paths']['obligations']; save(baseline/relative(obligation_rel),obligations)
        plan=copy.deepcopy(original_plan)
        plan.update(package_path=expected['new_package']['path'],original_prepared=native_ref(baseline,v1_rel),obligations=native_ref(baseline,obligation_rel),
                    implementation=implementation,isolation={'root':str(baseline),'original_root':str(source)},consumer_ids=prospective_consumers,consumer_modes=prospective_modes)
        plan['maintenance'].update(state='NOT_EXECUTED',operations_requested_by_this_plan=cfg['maintenance_operations'],
            control_plan_ref=native_ref(baseline,cfg['maintenance_control_path']),source_mutation_scope='Prospective disposable baseline/target fault injection exactly as the main control plan specifies; no source mutation during preparation.',
            authorization='Principal-authorized CAS-only preparation. Future admission requires new exact paired binding and principal ratification. This plan grants no consumer authority.')
        require(set(plan)==PLAN_KEYS and plan['entries']==original_plan['entries'] and plan['read_limits']==original_plan['read_limits'] and plan['consumer_ids'][:len(original_plan['consumer_ids'])]==original_plan['consumer_ids'] and all(plan['consumer_modes'][key]==mode for key,mode in original_plan['consumer_modes'].items()),'Plan schema or preserved semantics differ')
        require(plan['maintenance']['read_budget_reset_authorized'] is False and plan['maintenance']['automatic_promotion'] is False and plan['maintenance']['production_activation'] is False,'Plan authority widened')
        for ref in [plan['original_prepared'],plan['obligations'],*obligations['normative_refs'],*obligations['oracle_refs']]:
            check_native_ref(baseline,ref)  # byte identity only; oracle payload is never decoded or printed by this wrapper
        plan_rel=cfg['paths']['plan']; save(baseline/relative(plan_rel),plan)
        phase('PREPARING_REAL_V2')
        v2_path=baseline/relative(cfg['paths']['prepared_v2'])
        stdout=command('native-v2-prepare',[bun,atlas/'scripts/genesis-evaluation.ts','prepare',baseline,plan_rel,v2_path],atlas,600)
        v2=json.loads(v2_path.read_bytes()); require(v2==json.loads(stdout.read_bytes()) and v2['schema']=='genesis-native-prepared/v2','V2 output differs')
        candidate=v2['candidate']; require(candidate['repo_root']==str(baseline) and candidate['source_revision']==candidate['observed_head']==C and candidate['runtime_identity']==identity,'V2 source/root/runtime differs')
        require(candidate['original_candidate']==v1['candidate_id'] and candidate['original_contract']==v1['candidate']['contract'],'V2 original binding differs')
        require(candidate['transport']['sha256']==expected['new_package']['sha256'] and candidate['phase']=='evaluation','V2 transport/phase differs')
        require({e['key']:e['artifact']['result'] for e in candidate['entries']}==old_results,'V2 result identity differs')
        v1_entries={e['key']:e for e in v1['candidate']['entries']}
        for entry in candidate['entries']:
            for field in ('inputs','dependencies','inputs_id','artifact'):
                require(entry[field]==v1_entries[entry['key']][field],'V2 native transform differs: '+field)
        expected_observations={i['key'] for i in v1['candidate']['observations']}|{'file:'+plan_rel,'file:'+v1_rel,'file:'+obligation_rel}
        for ref in [*obligations['normative_refs'],*obligations['oracle_refs'],*[ref for e in plan['entries'] for ref in e['semantic_refs']]]:
            expected_observations.add('file:'+native_reference_path(ref))
        expected_observations.update('file:'+path for path in implementation)
        require(len(candidate['observations'])==len(expected_observations) and {i['key'] for i in candidate['observations']}==expected_observations,'V2 observation scope differs')
        require(tree_inventory(source,False)==source_after,'V2 preparation changed source metadata')
        cas_only(source); cas_only(baseline); require(not (UNIT/'target').exists(),'Target must not be created by preparation')
        for path,name in [(v2_path,'evaluation-prepared-v2.json'),(baseline/relative(plan_rel),'evaluation-plan.json'),(baseline/relative(obligation_rel),'obligations.json'),(baseline/relative(case_rel),'maintenance-case-instantiated.json')]:
            shutil.copyfile(path,public/name)
        for path in [compatibility_rel,expected['case_template']['path'],*external_documents]:
            destination=public/'normative-documents'/relative(path); destination.parent.mkdir(parents=True,exist_ok=True); shutil.copyfile(regular(baseline,path),destination)
        summary={'schema':'genesis.membership-native-preparation-result/v1','status':'PREPARED_CAS_ONLY_NOT_ADMITTED','source_C':C,'runtime_R':R,
            'runtime_artifact':cfg['runtime_artifact']['artifact_id'],'runtime_qualification':metadata['qualification'],
            'transport':expected['new_package'],'v1_candidate_id':v1['candidate_id'],'v1_contract':v1['candidate']['contract'],
            'v2_candidate_id':v2['candidate_id'],'evaluation_plan':candidate['evaluation']['evaluationPlan'],'obligation_set':candidate['evaluation']['obligationSet'],
            'roots':cfg['roots'],'generation':'NOT_ASSIGNED','native_prepare_commands':2,'native_admission_commands':0,'native_read_or_index_commands':0,
            'new_votes':0,'ratification':'NOT_RUN','historical_current_run_budgets_preserved':expected['historical_current_run_budget_contribution'],
            'consumer_ids':plan['consumer_ids'],'consumer_modes':plan['consumer_modes'],'read_limits':plan['read_limits'],'new_prospective_cases':cfg['additional_consumers'],
            'maintenance_control_plan':plan['maintenance']['control_plan_ref'],'maintenance_operations':cfg['maintenance_operations'],
            'criteria_preserved':obligations['criteria'],'entries':[{'key':e['key'],'result':e['artifact']['result'],'contract':e['contract'],'inputs':e['inputs_id'],'input_count':len(e['inputs'])} for e in candidate['entries']],
            'target_prepared':False,'maintenance_acceptance':'NOT_CLAIMED','global_acceptance':False}
        save(public/'preparation-result.json',summary)
        packet=['# New native preparation — review packet','', 'State: CAS-only; no admission, ratification, generation assignment or consumer operation.',
                '',f'Source C: `{C}`',f'Runtime R: `{R}`',f'V1 candidate: `{v1["candidate_id"]}`',f'V2 candidate: `{v2["candidate_id"]}`',
                f'Evaluation plan: `{candidate["evaluation"]["evaluationPlan"]}`',f'Obligations: `{candidate["evaluation"]["obligationSet"]}`','',
                '| Entry | Result | Inputs | Contract |','|---|---|---|---|']
        packet += [f'| {e["key"]} | `{e["result"]}` | `{e["inputs"]}` | `{e["contract"]}` |' for e in summary['entries']]
        packet += ['', 'All result identities match the preserved documentary predecessor. Membership/input declarations changed explicitly.',
                   'M0/M1/M5 predecessor failures remain preserved. The three direct README readers and Domains are prospective expectations, not executed maintenance evidence.',
                   'The public JSON files contain exact transformation metadata; private CAS/oracle payloads are excluded from this packet.',
                   'Next gate: two new independent exact admission decisions and separate principal ratification, followed by native initialization/admission.']
        (public/'review-packet.md').write_text('\n'.join(packet)+'\n')
        phase('PREPARATION_COMPLETE_REVIEW_REQUIRED')
    except BaseException as error:
        failures.append({'phase':state['phase'],'error':type(error).__name__+': '+str(error)})
        save(public/'failure.json',{'failures':failures,'traceback':traceback.format_exc()})
        phase('FAILED_OR_INTERRUPTED_PRESERVED')
    finally:
        if runtime_ready:
            try:
                after=json.loads(command('runtime-identity-after',[bun,'-e',IDENTITY_CODE],atlas,60).read_bytes())
                save(public/'runtime-identity-after.json',after)
                save(public/'runtime-identity-comparison.json',{'equal':after==identity,'before_sha256':digest(raw_json(identity)),'after_sha256':digest(raw_json(after))})
                require(after==identity,'Preparation changed the qualified runtime')
            except BaseException as error:
                failures.append({'phase':'RUNTIME_FINAL_CHECK','error':type(error).__name__+': '+str(error)})
        if owned:
            try:
                require(UNIT.stat().st_dev==state['unit_device'] and UNIT.stat().st_ino==state['unit_inode'] and not UNIT.is_symlink(),'Unit ownership differs')
                cas_checks={}
                for name in ('source','baseline'):
                    try:
                        cas_only(UNIT/name); cas_checks[name]=True
                    except BaseException as error:
                        cas_checks[name]=False
                        failures.append({'phase':'FINAL_NATIVE_STATE','root':name,'error':type(error).__name__+': '+str(error)})
                target_exists=(UNIT/'target').exists()
                if target_exists: failures.append({'phase':'FINAL_NATIVE_STATE','error':'Unexpected target exists'})
                inventory=tree_inventory(UNIT)
                save(private/'unit-state-inventory.json',inventory)
                archive=private/'prepared-unit-state.tar.gz'
                with tarfile.open(archive,'w:gz',dereference=False) as target:
                    for path in sorted(UNIT.iterdir()): target.add(path,arcname=path.name,recursive=True)
                save(public/'private-state-export-reference.json',{'path':'private/prepared-unit-state.tar.gz','bytes':archive.stat().st_size,'sha256':sha(archive),
                    'classification':'custodied source/CAS for principal; not reviewer packet; contains original oracle payloads',
                    'cas_only_by_root':cas_checks,'source_and_baseline_cas_only':all(cas_checks.values()),'target_exists':target_exists,
                    'descriptor_policy_projection_budget_created':False if all(cas_checks.values()) and not target_exists else 'UNEXPECTED_OR_INCOMPLETE_STATE_PRESERVED'})
            except BaseException as error:
                failures.append({'phase':'PRESERVATION_EXPORT','error':type(error).__name__+': '+str(error)})
        state.update(finished_utc=now(),failures=failures,preparation_complete=not failures)
        if failures: state['phase']='FAILED_OR_INTERRUPTED_PRESERVED'
        save(public/'state.json',state,False)
        if failures and (public/'preparation-result.json').exists():
            summary['status']='PREPARATION_NOT_REVIEW_READY'; summary['final_integrity_or_export_failures']=failures
            save(public/'preparation-result.json',summary,False)
            with (public/'review-packet.md').open('a') as packet:
                packet.write('\nFinal integrity/export did not complete successfully. This preparation is NOT REVIEW READY; inspect state.json and preserve the failure before any next operation.\n')
    return 1 if failures else 0

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config',required=True); parser.add_argument('--config-sha-file',required=True)
    return run(parser.parse_args())

if __name__=='__main__':
    raise SystemExit(main())
