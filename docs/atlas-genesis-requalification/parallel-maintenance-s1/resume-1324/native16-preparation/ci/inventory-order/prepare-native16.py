#!/usr/bin/env python3
"""CI-only preparation of the exact 16-entry D11/D12/D13 package. Stops before admission."""
from __future__ import annotations
import argparse
import copy
import hashlib
import importlib.util
import json
import os
import platform
import re
import shutil
import signal
import stat
import subprocess
import sys
import tarfile
import time
import traceback
import zipfile
from pathlib import Path

C = '96f273df8a5896e6aef0343b60d5a424ba5e2f66'
R = '6bbb5dfb61d003b88ae5414a37605b442e95ece9'
UNIT = Path('/tmp/genesis-native16-1324cbe454b9')
CASES = ['S1-04-D11', 'S1-04-D12', 'S1-04-D13']
PACKAGE = 'genesis-stage2/native-package-s1-upper16.json'
PREFIX = 'evaluation-plan-native16/'
HELPER_SHA = '1117b83edabe3ecd4dab4c02c56eef5ff35df0a064cd4ebf92b81fe26054fc1a'
HELPER_PATH = 'docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-next/ci/prepare-only.py'

def bootstrap(args):
    if os.environ.get('GITHUB_ACTIONS') != 'true' or platform.system() != 'Linux':
        raise RuntimeError('Linux GitHub Actions only; do not run locally')
    if os.environ.get('GITHUB_RUN_ATTEMPT') != '1':
        raise RuntimeError('Attempt 1 only; reconcile preserved evidence instead of retrying')
    repo = Path(os.environ['GITHUB_WORKSPACE']).resolve()
    paths = [repo / args.config, repo / args.config_sha_file, repo / HELPER_PATH]
    for path in paths:
        if not path.is_file() or not path.resolve().is_relative_to(repo) or any(p.is_symlink() for p in (path, *path.parents) if p.is_relative_to(repo)):
            raise RuntimeError('Contained regular configuration/helper file required')
    raw = paths[0].read_bytes()
    expected_sha = paths[1].read_text().strip()
    if not re.fullmatch('[0-9a-f]{64}', expected_sha) or hashlib.sha256(raw).hexdigest() != expected_sha:
        raise RuntimeError('Configuration checksum differs')
    cfg = json.loads(raw)
    if hashlib.sha256(Path(__file__).read_bytes()).hexdigest() != cfg['executor_sha256']:
        raise RuntimeError('Executor checksum differs')
    if cfg['helper'] != {'path': HELPER_PATH, 'bytes': 40800, 'sha256': HELPER_SHA} or paths[2].stat().st_size != 40800 or hashlib.sha256(paths[2].read_bytes()).hexdigest() != HELPER_SHA:
        raise RuntimeError('Reviewed helper identity differs')
    spec = importlib.util.spec_from_file_location('native16_reviewed_prepare_helpers', paths[2])
    if spec is None or spec.loader is None:
        raise RuntimeError('Unable to load the exact reviewed standard-library helper')
    sys.dont_write_bytecode = True
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    # Only generic file/archive/download helpers are reused. helper.run/main are never called.
    return repo, cfg, paths[0], helper

def run(args):
    repo, cfg, cfg_path, h = bootstrap(args)
    h.require(cfg['schema'] == 'genesis.native16-preparation-ci/v1' and cfg['operation'] == 'native-prepare-only', 'Operation scope differs')
    h.require(cfg['source_C'] == C and cfg['runtime_R'] == R, 'Frozen source/runtime differs')
    h.require(cfg['repository'] == os.environ.get('GITHUB_REPOSITORY') == 'gustavomhss/hugr-orchestra', 'Repository differs')
    h.require(os.environ.get('GITHUB_REF_NAME') == cfg['branch'] == 'genesis-native16-1324', 'Execution branch differs')
    h.require(cfg['roots'] == {name: str(UNIT/name) for name in ('source','baseline','target')}, 'Fresh root allocation differs')
    h.require(not UNIT.exists() and not UNIT.is_symlink() and UNIT.resolve() == UNIT, 'Fresh native16 unit required')
    work = Path(os.environ['GENESIS_WORK']).resolve()
    h.require(not work.is_relative_to(UNIT) and not UNIT.is_relative_to(work) and not work.is_relative_to(repo), 'Disjoint work directory required')
    h.require(not (work/'results').exists(), 'One-shot result directory required')
    expected = json.loads(h.checked(repo, cfg['expected_inputs']).read_bytes())
    h.require(expected['schema'] == 'genesis.native16-preparation-expected/v1' and expected['source_C'] == C and expected['runtime_R'] == R, 'Expected-input schema or pins differ')
    h.require(expected['new_package']['path'] == PACKAGE and len(expected['all_keys']) == len(set(expected['all_keys'])) == 16, 'Exact 16-entry package required')
    h.require(expected['consumer_ids'] == CASES and expected['consumer_modes'] == {key:'routine' for key in CASES}, 'Only original D11/D12/D13 routine consumers are allowed')
    h.require(expected['routine_limits'] == {'index_calls':2,'read_calls':3,'body_bytes_total':30000}, 'Original consumer ceilings differ')
    h.require(len(expected['final_criteria']) == len(set(expected['final_criteria'])) == 51, 'All 51 original criteria required')
    h.require(all(h.relative(path).as_posix().startswith(PREFIX) for path in cfg['paths'].values()) and len(set(cfg['paths'].values())) == len(cfg['paths']), 'Generated namespaces overlap or differ')
    public = work/'results/public'; private = work/'results/private'; downloads = work/'downloads'
    public.mkdir(parents=True); private.mkdir(); downloads.mkdir(parents=True, exist_ok=False)
    for origin, name in [(cfg_path,'config-original.json'),(Path(__file__),'executor.py'),(h.checked(repo,cfg['helper']),'reviewed-helper.py'),(h.checked(repo,cfg['expected_inputs']),'expected-inputs-original.json'),(h.checked(repo,cfg['input_manifest']),'input-manifest-original.json')]:
        shutil.copyfile(origin, public/name)
    state = {'schema':'genesis.native16-preparation-state/v1','phase':'VALIDATING','started_utc':h.now(),
             'run_id':os.environ['GITHUB_RUN_ID'],'run_attempt':os.environ['GITHUB_RUN_ATTEMPT'],'control_commit':os.environ['GITHUB_SHA'],
             'commands':[],'automatic_retry':False,'native_admission':'NOT_RUN','native_consumption':'NOT_RUN',
             'generation':'NOT_ASSIGNED','target_prepared':False,'production_activation':False,'global_acceptance':False}
    failures = []; runtime_ready = False; owned = False; identity = None; summary = None
    runtime = work/'runtime'; atlas = runtime/'modules/atlas'; bun = runtime/'bin/bun'
    source = UNIT/'source'; baseline = UNIT/'baseline'

    def phase(name):
        state.update(phase=name,updated_utc=h.now()); h.save(public/'state.json',state,False)
        print(json.dumps({'phase':name}),flush=True)

    def failure(stage, error):
        # Network/tool exception text can contain locators; keep complete traceback private.
        failures.append({'phase':stage,'error_type':type(error).__name__,'message':re.sub(r'https?://\S+','[URL omitted]',str(error))})
        with (private/'failure-traces.txt').open('a') as stream:
            stream.write('\n'+stage+'\n'+traceback.format_exc())

    def command(label, argv, cwd, timeout=600):
        operation = public/'operations'/f'{len(state["commands"])+1:02d}-{label}'
        operation.mkdir(parents=True)
        receipt = {'label':label,'argv':[str(x) for x in argv],'cwd':str(cwd),'status':'STARTED','started_utc':h.now(),
                   'automatic_retry':False,'ratifier_not_forwarded':True,'github_tokens_not_forwarded':True}
        h.save(operation/'receipt.json',receipt)
        state['commands'].append({'label':label,'receipt':str((operation/'receipt.json').relative_to(public))}); phase(state['phase'])
        env = {key:os.environ[key] for key in ('PATH','HOME','LANG','LC_ALL','TMPDIR','TEMP','TMP') if key in os.environ}
        env.update(ATLAS_ACTOR='/root',GIT_OPTIONAL_LOCKS='0',GIT_TERMINAL_PROMPT='0')
        started = time.monotonic()
        with (operation/'stdout.txt').open('xb') as stdout, (operation/'stderr.txt').open('xb') as stderr:
            process = None
            try:
                process = subprocess.Popen(receipt['argv'],cwd=cwd,env=env,stdin=subprocess.DEVNULL,stdout=stdout,stderr=stderr,start_new_session=True)
                receipt['pid'] = process.pid
                h.save(operation/'receipt.json',receipt,False)
                try:
                    receipt.update(status='COMPLETED',exit_code=process.wait(timeout=timeout))
                except subprocess.TimeoutExpired:
                    try:
                        os.killpg(process.pid,signal.SIGKILL)
                    except ProcessLookupError:
                        receipt.setdefault('cleanup_observations',[]).append({'phase':'timeout','signal':'SIGKILL','result':'PROCESS_GROUP_ALREADY_ABSENT'})
                    process.wait()
                    receipt.update(status='TIMEOUT_PROCESS_GROUP_KILLED',exit_code=process.returncode)
            except BaseException as error:
                if process is not None and process.poll() is None:
                    try:
                        os.killpg(process.pid,signal.SIGKILL)
                    except ProcessLookupError:
                        receipt.setdefault('cleanup_observations',[]).append({'phase':'execution-error','signal':'SIGKILL','result':'PROCESS_GROUP_ALREADY_ABSENT'})
                    process.wait()
                receipt.update(status='EXECUTION_ERROR',exit_code=None,error_type=type(error).__name__)
                raise
            finally:
                stdout.flush(); stderr.flush()
                receipt.update(finished_utc=h.now(),elapsed_seconds=round(time.monotonic()-started,6))
                for name in ('stdout','stderr'):
                    path=operation/(name+'.txt');receipt[name+'_bytes']=path.stat().st_size;receipt[name+'_sha256']=h.sha(path)
                h.save(operation/'receipt.json',receipt,False)
        h.require(receipt.get('exit_code') == 0 and receipt['status'] == 'COMPLETED','Command failed or incomplete: '+label)
        return operation/'stdout.txt'

    try:
        phase('VALIDATING_PUBLIC_INPUTS')
        overlay_zip = h.checked(repo,cfg['public_inputs'])
        manifest = json.loads(h.checked(repo,cfg['input_manifest']).read_bytes())
        h.require(manifest['schema'] == 'genesis.native16-public-inputs/v1' and manifest['status'] == 'AUTHORED_FOR_CI_PREPARATION_NOT_EXECUTED', 'Public input manifest differs')
        rows = manifest['files']; names = [row['path'] for row in rows]
        h.require(len(names)==len(set(names)) and sum(row['bytes'] for row in rows)==manifest['regular_bytes']==cfg['public_regular_bytes'], 'Input inventory differs')
        h.require(manifest['forbidden_payloads_included'] is False and manifest['native_ids_created'] is False,'Public input provenance differs')
        overlay = work/'public-inputs';overlay.mkdir()
        with zipfile.ZipFile(overlay_zip) as z:
            h.require(len(z.namelist())==len(names) and set(z.namelist())==set(names),'Public ZIP must contain exactly the declared files')
            for info in z.infolist():
                path=h.relative(info.filename)
                h.require(path.parts[0] not in ('.atlas','.git') and not info.is_dir() and stat.S_IFMT(info.external_attr >> 16) in (0,stat.S_IFREG),'Public ZIP entry type/path refused')
                h.require(info.compress_type in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED) and not (info.flag_bits & 1),'Public ZIP compression/encryption refused')
        for row in rows:
            destination=overlay/h.relative(row['path']);destination.parent.mkdir(parents=True,exist_ok=True)
            h.zip_member(overlay_zip,row,destination)
        h.require(sorted(h.tree_inventory(overlay),key=lambda row:row['path'])==sorted(rows,key=lambda row:row['path']),'Public ZIP expanded inventory differs')
        h.require(command('control-head',['git','rev-parse','HEAD'],repo,30).read_text().strip()==os.environ['GITHUB_SHA'],'Control checkout differs')

        phase('RESTORING_QUALIFIED_RUNTIME')
        h.require({x['path'] for x in cfg['runtime_artifact']['files']}=={'genesis-evaluation-runtime.tar.gz','runtime-metadata.json','runtime-identity.json','checksums.sha256'} and len(cfg['runtime_artifact']['files'])==4,'Qualified runtime release file set differs')
        runtime_zip=h.acquire_artifact(cfg['repository'],cfg['runtime_artifact'],downloads/'runtime.zip')
        release=work/'runtime-release';release.mkdir()
        for row in cfg['runtime_artifact']['files']:h.zip_member(runtime_zip,row,release/row['path'])
        metadata=json.loads((release/'runtime-metadata.json').read_bytes())
        h.require(metadata==cfg['runtime_metadata_expected'] and metadata['source_revision']==R and metadata['tests_passed']==96 and metadata['tests_failed']==metadata['tests_pending']==0 and metadata['runtime_identity_unchanged_during_tests'] is True,'Qualified runtime metadata differs')
        identity=json.loads((release/'runtime-identity.json').read_bytes())
        h.extract_tar(release/'genesis-evaluation-runtime.tar.gz',runtime,runtime_links=True)
        h.require(h.sha(h.regular(runtime,'bin/bun'))==metadata['bun_sha256'],'Qualified Bun differs');bun.chmod(0o755)
        h.require(command('node-version',['node','--version'],atlas,30).read_text().strip()==metadata['node_version'],'Node version differs')
        h.require(command('bun-version',[bun,'--version'],atlas,30).read_text().strip()==metadata['bun_version'],'Bun version differs')
        observed=json.loads(command('runtime-identity-before',[bun,'-e',h.IDENTITY_CODE],atlas,60).read_bytes())
        h.require(observed==identity,'Runtime identity before preparation differs');runtime_ready=True
        h.save(public/'runtime-identity-before.json',observed);shutil.copyfile(release/'runtime-metadata.json',public/'runtime-metadata-original.json')

        phase('RESTORING_ORIGINAL_SOURCE_CAS_ONLY')
        seed_public=h.acquire_artifact(cfg['repository'],cfg['seed']['public_artifact'],downloads/'seed-public.zip')
        originals=work/'original-public';originals.mkdir()
        for label,row in cfg['seed']['public_files'].items():h.zip_member(seed_public,row,originals/(label+'.json'))
        old_state=json.loads((originals/'state.json').read_bytes());old_export=json.loads((originals/'export.json').read_bytes());old_result=json.loads((originals/'result.json').read_bytes())
        h.require(old_state['preparation_complete'] is True and old_state['failures']==[] and old_state['run_id']==str(cfg['seed']['run_id']) and old_state['control_commit']==cfg['seed']['control_commit'],'Seed preparation did not complete')
        h.require(old_export['source_and_baseline_cas_only'] is True and old_export['descriptor_policy_projection_budget_created'] is False and old_export['target_exists'] is False,'Seed has operational state')
        h.require(old_export['sha256']==cfg['seed']['state_member']['sha256'] and old_export['bytes']==cfg['seed']['state_member']['bytes'],'Seed tar export differs')
        old_v1=json.loads((originals/'original_prepared.json').read_bytes());old_plan=json.loads((originals/'plan.json').read_bytes());old_obligations=json.loads((originals/'obligations.json').read_bytes())
        h.require(old_v1['candidate_id']==expected['original_v1'] and old_result['v2_candidate_id']==expected['original_v2'],'Seed candidate identities differ')
        h.require(set(old_plan)==h.PLAN_KEYS and set(old_obligations)==h.OBLIGATION_KEYS and old_obligations['criteria']==expected['final_criteria'],'Original native schemas/criteria differ')
        h.require(old_plan['read_limits']['routine']==expected['routine_limits'],'Original routine ceiling differs')
        seed_zip=h.acquire_artifact(cfg['repository'],cfg['seed']['private_artifact'],downloads/'seed-private.zip')
        seed_tar=downloads/'prepared-unit-state.tar.gz';h.zip_member(seed_zip,cfg['seed']['state_member'],seed_tar)
        UNIT.mkdir();owned=True;state.update(unit_device=UNIT.stat().st_dev,unit_inode=UNIT.stat().st_ino)
        stats=h.extract_tar(seed_tar,source,prefix='source',maximum=cfg['seed']['state_regular_bytes'])
        h.require(stats['members']>0,'Source selection is empty');h.cas_only(source)
        original_inventory=json.loads((originals/'source_inventory.json').read_bytes())
        h.require(h.tree_inventory(source,False)==original_inventory,'Original source inventory differs')
        h.require((source/'.git').is_dir() and not (source/'.git/commondir').exists() and not (source/'.git/objects/info/alternates').exists(),'Self-contained source Git required')
        h.require(command('source-head',['git','rev-parse','HEAD'],source,30).read_text().strip()==C,'Source C checkout differs')
        old_pack=json.loads(h.checked(source,expected['original_package']).read_bytes())
        for row in rows:
            origin=h.regular(overlay,row['path']);destination=source/h.relative(row['path']);destination.parent.mkdir(parents=True,exist_ok=True)
            if destination.exists():
                h.require(destination.is_file() and not destination.is_symlink() and h.sha(destination)==row['sha256'],'Overlay would replace existing source bytes: '+row['path'])
            else:
                shutil.copyfile(origin,destination)
        pack=json.loads(h.checked(source,expected['new_package']).read_bytes())
        h.require(pack['artifacts'][:10]==old_pack['artifacts'] and len(pack['artifacts'])==16,'Ten original NativeArtifact records changed')
        h.require(pack['contract']==old_pack['contract'] and pack['protocol_ref']==old_pack['protocol_ref'] and pack['source_revision']==old_pack['source_revision']==C,'Original contract/protocol/source changed')
        h.require([a['key'] for a in pack['artifacts']]==expected['all_keys'] and pack['required_artifact_keys']==expected['all_keys'] and pack['missing_required_artifact_keys']==[],'Artifact closure differs')
        h.require(pack['roots']==expected['roots'],'Prospective root hooks differ')
        for row in expected['current_source_files']:h.checked(source,row)
        for row in expected['new_bodies']:h.checked(source,row)
        for a in pack['artifacts'][10:]:
            h.require(not any(key.startswith('members:') for key in a['input_keys']),'Unexpected new membership scope')
        additions=json.loads(h.checked(source,expected['entry_additions']).read_bytes())
        cases=json.loads(h.checked(source,expected['selected_cases']).read_bytes())
        h.require([e['key'] for e in additions]==expected['all_keys'][10:] and all(set(e)=={'key','semantic_refs','applicability','limits'} for e in additions),'Six evaluation-entry schemas differ')
        h.require([x['public_case']['id'] for x in cases['cases']]==CASES and cases['consumer_modes']==expected['consumer_modes'] and cases['read_limits']==expected['routine_limits'],'Selected original cases differ')
        h.require(cases['reserved_fields_exported'] is False and cases['maintenance_operations_requested']==[] and cases['budget_reset_authorized'] is False and cases['D10_replay_authorized'] is False,'Consumer scope widened')

        phase('PREPARING_REAL_V1')
        v1_rel=cfg['paths']['prepared_v1'];v1_path=source/h.relative(v1_rel);v1_path.parent.mkdir(parents=True,exist_ok=True)
        h.require(not v1_path.exists(),'New V1 output must not exist')
        stdout=command('native-v1-prepare',[bun,atlas/'scripts/genesis-native.ts','prepare',source,PACKAGE,v1_path],atlas)
        v1=json.loads(v1_path.read_bytes());h.require(v1==json.loads(stdout.read_bytes()) and v1['schema']=='genesis-native-prepared/v1','Native V1 output differs')
        h.require(v1['candidate_id']!=old_v1['candidate_id'] and v1['candidate']['repo_root']==str(source) and v1['candidate']['source_revision']==v1['candidate']['observed_head']==C,'V1 identity/root/source differs')
        h.require(v1['candidate']['transport']['sha256']==expected['new_package']['sha256'] and v1['candidate']['criteria']==expected['final_criteria'] and v1['candidate']['contract']==old_v1['candidate']['contract'],'V1 transport or preserved final contract differs')
        old_entries={e['key']:e for e in old_v1['candidate']['entries']};v1_entries={e['key']:e for e in v1['candidate']['entries']}
        h.require(list(v1_entries)==expected['all_keys'],'V1 entry coverage differs')
        comparison=[]
        for key,before in old_entries.items():
            after=v1_entries[key]
            h.require(all(after[field]==before[field] for field in ('artifact','inputs','dependencies','inputs_id')),'Preserved native entry changed: '+key)
            comparison.append({'key':key,'artifact_equal':True,'inputs_equal':True,'dependencies_equal':True,'inputs_id_equal':True,'result':after['artifact']['result'],'inputs_id':after['inputs_id']})
        protocol_key='file:'+h.native_reference_path(pack['protocol_ref'])
        wanted={a['key']:list(dict.fromkeys(a['input_keys']+[protocol_key])) for a in pack['artifacts']}
        for key,entry in v1_entries.items():h.require([x['key'] for x in entry['inputs']]==wanted[key],'V1 declared input transform differs: '+key)
        h.save(public/'ten-entry-native-comparison.json',{'schema':'genesis.native16-preserved-native-comparison/v1','original_v1':old_v1['candidate_id'],'new_v1':v1['candidate_id'],'entries':comparison})
        h.cas_only(source);shutil.copyfile(v1_path,public/'native-prepared-v1.json')
        source_after=h.tree_inventory(source,False);h.save(public/'source-after-v1-inventory.json',source_after)

        phase('INSTANTIATING_FINITE_PLAN')
        shutil.copytree(source,baseline);h.cas_only(baseline)
        h.require(command('baseline-head',['git','rev-parse','HEAD'],baseline,30).read_text().strip()==C,'Baseline source C differs')
        qualification_rel=cfg['paths']['runtime_qualification'];shutil.copyfile(release/'runtime-metadata.json',baseline/h.relative(qualification_rel))
        implementation={}
        for path in expected['runtime_implementation_paths']:
            origin=h.regular(runtime,path);relative=cfg['paths']['implementation_prefix']+'/'+path;destination=baseline/h.relative(relative)
            destination.parent.mkdir(parents=True,exist_ok=True);h.require(not destination.exists(),'Implementation snapshot already exists')
            shutil.copyfile(origin,destination);implementation[relative]=h.sha(destination)
        obligations=copy.deepcopy(old_obligations)
        obligations.update(original_candidate=v1['candidate_id'],original_contract=v1['candidate']['contract'])
        normative=[expected['selected_cases']['path'],expected['transformation_checks']['path'],expected['public_provenance']['path'],qualification_rel]
        obligations['normative_refs'] += [h.native_ref(baseline,path) for path in normative]
        h.require(set(obligations)==h.OBLIGATION_KEYS and obligations['criteria']==old_obligations['criteria'] and obligations['oracle_refs']==old_obligations['oracle_refs'] and obligations['normative_refs'][:len(old_obligations['normative_refs'])]==old_obligations['normative_refs'] and obligations['status']=='PENDING_FINAL_EVIDENCE','Original obligations or provenance changed')
        obligation_rel=cfg['paths']['obligations'];h.save(baseline/h.relative(obligation_rel),obligations)
        plan=copy.deepcopy(old_plan)
        plan.update(package_path=PACKAGE,original_prepared=h.native_ref(baseline,v1_rel),obligations=h.native_ref(baseline,obligation_rel),
                    entries=old_plan['entries']+additions,consumer_ids=CASES,consumer_modes=expected['consumer_modes'],implementation=implementation,
                    isolation={'root':str(baseline),'original_root':str(source)})
        plan['maintenance'].update(state='NOT_EXECUTED',operations_requested_by_this_plan=[],control_plan_ref=h.native_ref(baseline,expected['selected_cases']['path']),
            selected_cases_ref=h.native_ref(baseline,expected['selected_cases']['path']),
            authorization='CAS-only preparation for D11/D12/D13. No admission or consumer authority is granted. Any later admission requires exact paired binding and principal ratification.',
            source_mutation_scope='NONE. Only the fixed public overlay is added. No fault injection or maintenance replay is requested.',
            remaining_duties='Three original direct-use consumers remain unexecuted. D10 and prior maintenance evidence remain preserved without replay; campaign obligations retain their own disposition.')
        h.require(set(plan)==h.PLAN_KEYS and plan['entries'][:10]==old_plan['entries'] and len(plan['entries'])==16 and plan['read_limits']==old_plan['read_limits'],'Native plan schema or preserved entries/ceilings differ')
        h.require(plan['maintenance']['read_budget_reset_authorized'] is False and plan['maintenance']['automatic_promotion'] is False and plan['maintenance']['production_activation'] is False,'Authority widened')
        # Byte-identity verification only; reserved payloads are never decoded or copied to public export.
        for reference in [plan['original_prepared'],plan['obligations'],*obligations['normative_refs'],*obligations['oracle_refs'],*[r for e in plan['entries'] for r in e['semantic_refs']]]:
            h.check_native_ref(baseline,reference)
        plan_rel=cfg['paths']['plan'];h.save(baseline/h.relative(plan_rel),plan)

        phase('PREPARING_REAL_V2')
        v2_path=baseline/h.relative(cfg['paths']['prepared_v2'])
        stdout=command('native-v2-prepare',[bun,atlas/'scripts/genesis-evaluation.ts','prepare',baseline,plan_rel,v2_path],atlas)
        v2=json.loads(v2_path.read_bytes());h.require(v2==json.loads(stdout.read_bytes()) and v2['schema']=='genesis-native-prepared/v2','Native V2 output differs')
        candidate=v2['candidate']
        h.require(v2['candidate_id']!=expected['original_v2'] and candidate['repo_root']==str(baseline) and candidate['source_revision']==candidate['observed_head']==C and candidate['runtime_identity']==identity,'V2 identity/source/runtime differs')
        h.require(candidate['original_candidate']==v1['candidate_id'] and candidate['original_contract']==v1['candidate']['contract'] and candidate['transport']['sha256']==expected['new_package']['sha256'] and candidate['phase']=='evaluation','V2 original binding differs')
        h.require([e['key'] for e in candidate['entries']]==expected['all_keys'],'V2 entry coverage differs')
        for entry in candidate['entries']:
            h.require(all(entry[field]==v1_entries[entry['key']][field] for field in ('inputs','dependencies','inputs_id','artifact')),'V2 entry transform differs: '+entry['key'])
        expected_observations={x['key'] for x in v1['candidate']['observations']}|{'file:'+plan_rel,'file:'+v1_rel,'file:'+obligation_rel}
        expected_observations.update('file:'+h.native_reference_path(r) for r in [*obligations['normative_refs'],*obligations['oracle_refs'],*[r for e in plan['entries'] for r in e['semantic_refs']]])
        expected_observations.update('file:'+p for p in implementation)
        h.require(len(candidate['observations'])==len(expected_observations) and {x['key'] for x in candidate['observations']}==expected_observations,'V2 observation scope differs')
        h.require(h.tree_inventory(source,False)==source_after,'V2 changed source data')
        h.cas_only(source);h.cas_only(baseline);h.require(not (UNIT/'target').exists(),'Target must remain absent')
        for origin,name in [(v2_path,'evaluation-prepared-v2.json'),(baseline/h.relative(plan_rel),'evaluation-plan.json'),(baseline/h.relative(obligation_rel),'obligations.json')]:shutil.copyfile(origin,public/name)
        # Explicit public allowlist: never export every normative/oracle reference from the restored seed.
        for row in cfg['public_export_files']:
            origin=h.checked(baseline,row);destination=public/'documents'/h.relative(row['path']);destination.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(origin,destination)
        summary={'schema':'genesis.native16-preparation-result/v1','status':'PREPARED_CAS_ONLY_NOT_ADMITTED','source_C':C,'runtime_R':R,'runtime_qualification':metadata['qualification'],
                 'v1_candidate_id':v1['candidate_id'],'v1_contract':v1['candidate']['contract'],'v2_candidate_id':v2['candidate_id'],'evaluation_plan':candidate['evaluation']['evaluationPlan'],'obligation_set':candidate['evaluation']['obligationSet'],
                 'transport':expected['new_package'],'roots':cfg['roots'],'generation':'NOT_ASSIGNED','native_prepare_commands':2,'native_admission_commands':0,'native_read_or_index_commands':0,
                 'new_votes':0,'ratification':'NOT_RUN','consumer_ids':CASES,'consumer_modes':plan['consumer_modes'],'read_limits':plan['read_limits'],'maintenance_operations':[],
                 'criteria_preserved':obligations['criteria'],'ten_prior_entries_native_equal':True,'historical_budget_reset':False,'D10_replayed':False,'target_prepared':False,'global_acceptance':False,
                 'entries':[{'key':e['key'],'result':e['artifact']['result'],'contract':e['contract'],'inputs':e['inputs_id'],'input_count':len(e['inputs'])} for e in candidate['entries']]}
        h.save(public/'preparation-result.json',summary)
        packet=['# Native16 preparation — exact review inputs','','CAS-only preparation. No admission, ratification, generation or consumer operation.',
                '',f'Source C: `{C}`',f'Runtime R2: `{R}`',f'V1: `{v1["candidate_id"]}`',f'V2: `{v2["candidate_id"]}`',f'Plan: `{candidate["evaluation"]["evaluationPlan"]}`',f'Obligations: `{candidate["evaluation"]["obligationSet"]}`',
                '','| Entry | Result | Inputs | Contract |','|---|---|---|---|']
        packet += [f'| {e["key"]} | `{e["result"]}` | `{e["inputs"]}` | `{e["contract"]}` |' for e in summary['entries']]
        packet += ['','The ten existing native entries preserve artifact/result, inputs and dependencies exactly. The six added bodies are documentary outputs, not an admission verdict.',
                   'D11/D12/D13 are the only prospective consumers, each routine 2 index / 3 reads / 30000 body bytes. D10 and maintenance are not replayed.',
                   'L4 producer_response_ref identifies its exact output artifact named by the recipe, not a chat transcript or provider attestation. Review this transposition explicitly.',
                   'Next step: two real exact binding decisions for these 16 entries, followed by coordinator generation/policies/ratification. No future PASS is presumed.']
        (public/'review-packet.md').write_text('\n'.join(packet)+'\n')
        phase('PREPARATION_COMPLETE_REVIEW_REQUIRED')
    except BaseException as error:
        failure(state['phase'],error);phase('FAILED_OR_INTERRUPTED_PRESERVED')
    finally:
        if runtime_ready:
            try:
                after=json.loads(command('runtime-identity-after',[bun,'-e',h.IDENTITY_CODE],atlas,60).read_bytes())
                h.save(public/'runtime-identity-after.json',after)
                h.save(public/'runtime-identity-comparison.json',{'equal':after==identity,'before_sha256':h.digest(h.raw_json(identity)),'after_sha256':h.digest(h.raw_json(after))})
                h.require(after==identity,'Preparation changed the qualified runtime')
            except BaseException as error:
                failure('RUNTIME_FINAL_CHECK',error)
        if owned:
            try:
                h.require(UNIT.is_dir() and not UNIT.is_symlink() and UNIT.stat().st_dev==state['unit_device'] and UNIT.stat().st_ino==state['unit_inode'],'Unit ownership differs before export')
                cas_checks={}
                for name in ('source','baseline'):
                    try:
                        h.cas_only(UNIT/name);cas_checks[name]=True
                    except BaseException as error:
                        cas_checks[name]=False;failure('FINAL_CAS_ONLY_'+name,error)
                target_exists=(UNIT/'target').exists()
                if target_exists:failures.append({'phase':'FINAL_NATIVE_STATE','error_type':'UnexpectedTarget','message':'Target exists although preparation cannot create it'})
                try:
                    h.save(private/'unit-state-inventory.json',h.tree_inventory(UNIT))
                except BaseException as error:
                    failure('PRIVATE_INVENTORY',error)
                archive=private/'native16-prepared-unit-state.tar.gz'
                with tarfile.open(archive,'w:gz',dereference=False) as target:
                    for path in sorted(UNIT.iterdir()):target.add(path,arcname=path.name,recursive=True)
                h.save(public/'private-state-export-reference.json',{'path':'private/native16-prepared-unit-state.tar.gz','bytes':archive.stat().st_size,'sha256':h.sha(archive),
                    'classification':'principal-custodied source/CAS including original reserved payloads; not a reviewer packet','cas_only_by_root':cas_checks,
                    'source_and_baseline_cas_only':all(cas_checks.values()),'target_exists':target_exists,
                    'descriptor_policy_projection_budget_created':False if all(cas_checks.values()) and not target_exists else 'INCOMPLETE_OR_UNEXPECTED_STATE_PRESERVED'})
            except BaseException as error:
                failure('PRESERVATION_EXPORT',error)
        else:
            h.save(private/'no-unit-created.json',{'unit_created':False,'native_admission':False,'reason':'Failure before ownership of a fresh unit'})
        state.update(finished_utc=h.now(),failures=failures,preparation_complete=not failures)
        if failures:state['phase']='FAILED_OR_INTERRUPTED_PRESERVED'
        h.save(public/'state.json',state,False)
        if failures:
            h.save(public/'failure.json',{'failures':failures,'private_trace':'failure-traces.txt'})
            if summary is not None:
                summary.update(status='PREPARATION_NOT_REVIEW_READY',final_integrity_or_export_failures=failures)
                h.save(public/'preparation-result.json',summary,False)
                with (public/'review-packet.md').open('a') as packet:packet.write('\nFinal integrity/export did not complete. This output is NOT REVIEW READY. Preserve and reconcile the failure before any next native operation.\n')
    return 1 if failures else 0

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--config',required=True)
    parser.add_argument('--config-sha-file',required=True)
    return run(parser.parse_args())

if __name__=='__main__':
    raise SystemExit(main())
