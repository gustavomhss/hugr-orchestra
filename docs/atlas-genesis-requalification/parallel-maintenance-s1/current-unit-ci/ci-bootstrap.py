#!/usr/bin/env python3
"""One-shot CI bootstrap for actual Genesis V2 admission and bounded controls.

No native state marker is synthesized or edited. Policies and judge binding are
operator-supplied exact files. Export mode performs no native/runtime operation.
"""
from __future__ import annotations
import argparse, datetime, hashlib, json, os, platform, re, shutil, subprocess, sys, tarfile, time, traceback
from pathlib import Path, PurePosixPath

UNIT = Path('/tmp/genesis-current-unit-0aad3fcda615')
C = '96f273df8a5896e6aef0343b60d5a424ba5e2f66'
R = '34da8aa2aa2685324894aa3f8c52cfcf6d525b12'
BUN_SHA = 'a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791'
RUNTIME_ZIP_REFERENCE = 'e462cbb86efbcf1f2c58de0c85bc779cf765c8a6590f047d8a03202b5a581b77'
CONTROL_SHA = '4e8db41c60c303869891ddccfa4bc2ea5cf18399916649585d7515851b31e556'
PLAN_SHA = '85f520672c7bf59e25f9dea010d4a4bb0cbd141db20056a73206c10059747d32'
EXPECTED_INPUTS_SHA = '69be4c6d7c518843f75b1c5b61a8bdc215e76500fde51ed1c7dc9935d9d3948f'

def require(condition, message):
    if not condition: raise RuntimeError(message)

def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def raw_json(value): return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''): h.update(chunk)
    return h.hexdigest()

def save(path, value, exclusive=True):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb' if exclusive else 'wb') as stream: stream.write(raw_json(value))

def relpath(value):
    require(isinstance(value, str) and value and '\\' not in value, 'Relative POSIX path required')
    path = PurePosixPath(value)
    require(not path.is_absolute() and str(path) == value and all(p not in ('', '.', '..') for p in path.parts), 'Unsafe relative path')
    return Path(*path.parts)

def checked(root, ref):
    path = root / relpath(ref['path'])
    require(path.is_file() and not path.is_symlink() and path.resolve().is_relative_to(root.resolve()), 'Input must be a contained regular file')
    require(re.fullmatch('[0-9a-f]{64}', ref['sha256']) is not None and sha(path) == ref['sha256'], 'Input checksum differs: ' + ref['path'])
    return path

def validate_ratification(repo, cfg, files, baseline):
    reference = cfg['principal_ratification']
    require(set(reference) == {'path', 'sha256'}, 'Exact principal ratification reference required')
    original = checked(repo, reference).read_bytes()
    receipt = json.loads(original)
    expected = {'schema':'genesis.current-unit-principal-ratification/v1', 'decision':'RATIFY_THIS_EXACT_ISOLATED_ADMISSION',
        'ratifier':'/root', 'operation':'admit', 'source_C':C, 'runtime_R':R, 'candidate_id':cfg['candidate_id'],
        'generation':cfg['generation'], 'evaluation_plan':cfg['evaluation_plan'], 'obligation_set':cfg['obligation_set'], 'scope':'orchestra.s1'}
    require(all(receipt.get(key) == value for key, value in expected.items()), 'Principal ratification identities or scope differ')
    checked(repo, receipt['prior_attempt_reconciliation'])
    governance = {'kind':'advisory', 'tier':'T2', 'origin':'composed', 'predicate':False, 'contested':False,
        'full_ratification_required':True, 'fast_path_requested':False}
    require(receipt.get('governance_class') == governance and all(type(receipt['governance_class'][key]) is bool
        for key in ('predicate', 'contested', 'full_ratification_required', 'fast_path_requested')), 'Ratification covers only uncontested composed T2 advisory admission')
    names = {'prepared', 'binding', 'ordinary_policy', 'evaluation_policy'}
    require(set(receipt['exact_files']) == names, 'Exact ratified admission files required')
    for name in names:
        require(receipt['exact_files'][name] == cfg['files'][name], 'Ratified file reference differs: ' + name)
        checked(files[name].parent, {'path':files[name].name, 'sha256':cfg['files'][name]['sha256']})
    prepared = json.loads(files['prepared'].read_bytes())
    binding = json.loads(files['binding'].read_bytes())
    require(binding['schema'] == 'genesis-evaluation-binding/v1' and binding['purpose'] == 'isolated-evaluation-admission'
        and binding['candidate_id'] == prepared['candidate_id'] == cfg['candidate_id'], 'Ratified binding candidate or purpose differs')
    reviewers = binding['reviewers']; decisions = binding['decisions']
    require(len(reviewers) == len(set(reviewers)) == len(decisions) == 2
        and [decision['reviewer'] for decision in decisions] == reviewers, 'Two exact distinct ratified reviewers required')
    keys = {entry['key'] for entry in prepared['candidate']['entries']}
    require(len(keys) == 10, 'Ten distinct ratified candidate entries required')
    criteria = {'ADMIT-EXACT-TRANSFORM', 'ADMIT-SOURCE-BINDINGS', 'ADMIT-SEMANTIC-SCOPE', 'ADMIT-ISOLATED-PLAN'}
    review_evidence = []
    for decision in decisions:
        require(decision['verdict'] == 'PASS' and decision['purpose'] == 'isolated-evaluation-admission'
            and decision['candidate_id'] == cfg['candidate_id'], 'Ratified decision is not an exact admission PASS')
        entries = decision['entries']
        require(len(entries) == 10 and {entry['key'] for entry in entries} == keys, 'Ratified decision does not cover the ten entries')
        for entry in entries:
            votes = entry['criteria']
            require(len(votes) == 4 and {vote['id'] for vote in votes} == criteria and all(vote['verdict'] == 'PASS' for vote in votes), 'Ratified admission criteria are incomplete')
        for name in ('request_ref', 'response_ref'):
            ref = decision[name]
            checked(baseline, {'path':ref['payload_path'], 'sha256':ref['sha256']})
        require(decision['decision_id'] == 'sha256:' + decision['response_ref']['sha256'], 'Ratified response identity differs')
        review_evidence.append({key:decision[key] for key in ('reviewer', 'decision_id', 'request_ref', 'response_ref')})
    require(decisions[0]['response_ref']['sha256'] != decisions[1]['response_ref']['sha256'], 'Distinct original review responses required')
    require(receipt['review_evidence'] == review_evidence, 'Principal ratification review evidence differs from actual binding')
    require(receipt['selected_review_cell_count'] == 80, 'Ratified admission must preserve all eighty exact decisions')
    return original

def inventory(root):
    if not root.exists(): return []
    rows = []
    for path in sorted(root.rglob('*')):
        if path.is_symlink(): rows.append({'path': str(path.relative_to(root)), 'kind': 'symlink', 'target': os.readlink(path)})
        elif path.is_file(): rows.append({'path': str(path.relative_to(root)), 'kind': 'file', 'bytes': path.stat().st_size, 'sha256': sha(path)})
    return rows

def ci_environment():
    require(os.environ.get('GITHUB_ACTIONS') == 'true' and platform.system() == 'Linux', 'Linux GitHub Actions only')
    work = Path(os.environ['GENESIS_WORK']); repo = Path(os.environ['GITHUB_WORKSPACE'])
    require(work.is_absolute() and repo.is_absolute(), 'Absolute CI paths required')
    return work, repo

def execute(args):
    work, repo = ci_environment(); results = work / 'results'; results.mkdir(parents=True, exist_ok=True)
    state_path = results / 'bootstrap-state.json'
    require(not state_path.exists(), 'One invocation per restoration; existing state must be reconciled, never reset')
    state = {'schema': 'genesis.current-unit-ci-state/v1', 'started_utc': now(), 'run_id': os.environ.get('GITHUB_RUN_ID'),
        'run_attempt': os.environ.get('GITHUB_RUN_ATTEMPT'), 'control_commit': os.environ.get('GITHUB_SHA'),
        'phase': 'VALIDATING_INPUTS', 'owns_unit_root': False, 'commands': [], 'automatic_retry': False,
        'target_admission': 'NOT_AUTHORIZED_BY_THIS_INVOCATION', 'production_activation': False, 'global_acceptance': False}
    save(state_path, state)
    def phase(name):
        state['phase'] = name; state['updated_utc'] = now(); save(state_path, state, False)
        print(json.dumps({'phase': name}), flush=True)
    def command(label, argv, cwd, timeout=600, env_extra=None):
        if env_extra and 'ATLAS_RATIFY_TOKEN' in env_extra:
            require(label == 'admit' and env_extra['ATLAS_RATIFY_TOKEN'] == '/root', 'Ratifier marker is limited to this principal admission')
        operation = results / 'operations' / f'{len(state["commands"])+1:02d}-{label}'
        operation.mkdir(parents=True, exist_ok=False)
        receipt = {'schema': 'genesis.ci-command-attempt/v1', 'label': label, 'argv': [str(x) for x in argv],
            'cwd': str(cwd), 'started_utc': now(), 'status': 'STARTED', 'automatic_retry': False,
            'stdout': str(operation / 'stdout.txt'), 'stderr': str(operation / 'stderr.txt')}
        if env_extra and 'ATLAS_RATIFY_TOKEN' in env_extra:
            receipt['explicit_environment'] = {'ATLAS_ACTOR':'/root', 'ATLAS_RATIFY_TOKEN':'/root'}
        save(operation / 'receipt.json', receipt)
        state['commands'].append({'label': label, 'receipt': str((operation / 'receipt.json').relative_to(results))}); save(state_path, state, False)
        environment = os.environ.copy(); environment.pop('ATLAS_RATIFY_TOKEN', None)
        environment['ATLAS_ACTOR'] = '/root'; environment.update(env_extra or {})
        start = time.monotonic()
        with (operation / 'stdout.txt').open('xb') as stdout, (operation / 'stderr.txt').open('xb') as stderr:
            try:
                completed = subprocess.run(receipt['argv'], cwd=cwd, env=environment, stdout=stdout, stderr=stderr, timeout=timeout)
                receipt.update(status='COMPLETED', exit_code=completed.returncode)
            except subprocess.TimeoutExpired:
                receipt.update(status='TIMEOUT_KILLED_BY_SUBPROCESS', exit_code=None)
            except BaseException as error:
                receipt.update(status='INTERRUPTED_OR_EXECUTION_ERROR', exit_code=None, error=type(error).__name__ + ': ' + str(error))
                raise
            finally:
                stdout.flush(); stderr.flush()
                receipt.update(finished_utc=now(), elapsed_seconds=round(time.monotonic()-start, 6),
                    stdout_sha256=sha(operation / 'stdout.txt'), stdout_bytes=(operation / 'stdout.txt').stat().st_size,
                    stderr_sha256=sha(operation / 'stderr.txt'), stderr_bytes=(operation / 'stderr.txt').stat().st_size)
                save(operation / 'receipt.json', receipt, False)
        require(receipt.get('exit_code') == 0 and receipt['status'] == 'COMPLETED', 'Command did not complete successfully: ' + label)
        return operation / 'stdout.txt'

    runtime = work / 'runtime'; atlas = runtime / 'modules/atlas'; bun = runtime / 'bin/bun'
    runtime_ready = False; original_identity = None; failures = []
    try:
        require(os.environ.get('GITHUB_RUN_ATTEMPT') == '1', 'Rerun refused: preserve and reconcile the previous state/counters first')
        config_path = repo / relpath(args.config); expected_config = (repo / relpath(args.config_sha_file)).read_text().strip()
        require(re.fullmatch('[0-9a-f]{64}', expected_config) is not None and sha(config_path) == expected_config, 'Frozen CI config checksum differs')
        cfg = json.loads(config_path.read_bytes()); save(results / 'ci-input-original.json', cfg)
        require(cfg['schema'] == 'genesis.current-unit-ci-input/v1' and cfg['phase'] == 'prepare-only', 'Wrong CI input scope')
        require(sha(Path(__file__)) == cfg['bootstrap_sha256'], 'Bootstrap bytes differ from frozen config')
        require(cfg['source_C'] == C and cfg['runtime_R'] == R and cfg['actor'] == '/root', 'Frozen source/runtime/actor differs')
        for name in ('candidate_id', 'evaluation_plan', 'obligation_set', 'generation', 'target_generation'):
            require(re.fullmatch('[0-9a-f]{64}', cfg[name]) is not None, 'Invalid identity: ' + name)
        require(cfg['generation'] != cfg['target_generation'], 'Target generation must be new')
        state['config_sha256'] = expected_config; state['execution_id'] = cfg['execution_id']; save(state_path, state, False)
        archive = checked(repo, cfg['input_archive']); staging = work / 'inputs'
        require(not UNIT.exists() and not staging.exists() and not runtime.exists(), 'Materialization directories must be fresh')
        with tarfile.open(archive, 'r:gz') as tar:
            members = tar.getmembers(); seen = set(); total = 0
            for member in members:
                name = member.name.rstrip('/'); rel = relpath(name)
                require(rel.parts[0] in ('source', 'baseline', 'control') and name not in seen, 'Unexpected or duplicate archive member')
                require(member.isdir() or member.isfile(), 'Input archive may contain only directories and regular files')
                seen.add(name); total += member.size if member.isfile() else 0
            require(len(members) == cfg['input_archive']['members'] and total == cfg['input_archive']['regular_bytes'], 'Archive inventory differs')
            staging.mkdir(); tar.extractall(staging, filter='data')
        files = {name: checked(staging, ref) for name, ref in cfg['files'].items()}
        require(set(files) == {'prepared', 'binding', 'ordinary_policy', 'evaluation_policy', 'case_plan', 'expected_inputs'}, 'Exact six control files required')
        require(cfg['files']['binding']['path'].startswith('baseline/'), 'Native binding must be supplied within baseline, outside .atlas')
        require(not relpath(cfg['files']['binding']['path']).relative_to('baseline').parts[0] == '.atlas', 'Binding is data outside native state')
        prepared = json.loads(files['prepared'].read_bytes()); candidate = prepared['candidate']
        require(prepared['schema'] == 'genesis-native-prepared/v2' and prepared['candidate_id'] == cfg['candidate_id'], 'Prepared identity differs')
        require(candidate['repo_root'] == str(UNIT / 'baseline') and candidate['source_revision'] == candidate['observed_head'] == C and candidate['phase'] == 'evaluation', 'Prepared root/source/phase differs')
        require(candidate['evaluation'] == {'phase':'evaluation', 'evaluationPlan':cfg['evaluation_plan'], 'obligationSet':cfg['obligation_set']}, 'Prepared evaluation identities differ')
        require(len(candidate['entries']) == 10 and candidate['scope'] == 'orchestra.s1', 'Wrong current unit')
        binding = json.loads(files['binding'].read_bytes())
        require(binding['schema'] == 'genesis-evaluation-binding/v1' and binding['candidate_id'] == cfg['candidate_id'], 'Supplied binding differs')
        require(len(binding['decisions']) == len(set(binding['reviewers'])) == 2, 'Two supplied current decisions required')
        ordinary = json.loads(files['ordinary_policy'].read_bytes()); policy = json.loads(files['evaluation_policy'].read_bytes())
        require(isinstance(ordinary.get('t0Heuristic', {}).get('keywords'), list) and '/root' in ordinary.get('authz', {}).get('scopes', {}).get('orchestra.s1', []), 'Complete supplied ordinary policy required')
        require(policy == {'schema':'ownership-evaluation-policy/v1', 'root':str(UNIT / 'baseline'), 'evaluationPlan':cfg['evaluation_plan'], 'obligationSet':cfg['obligation_set'],
            'evaluationCandidate':cfg['candidate_id'], 'generation':cfg['generation'], 'scope':'orchestra.s1', 'actor':'/root', 'operations':['admit'], 'consumer':None}, 'Supplied initial evaluation policy must bind exactly and permit only admission')
        require(cfg['files']['case_plan']['sha256'] == PLAN_SHA and cfg['files']['expected_inputs']['sha256'] == EXPECTED_INPUTS_SHA, 'Control expectations changed')
        control_source = checked(repo, cfg['control_script']); require(cfg['control_script']['sha256'] == CONTROL_SHA, 'Unexpected invoker bytes')
        for name in ('source', 'baseline'):
            carrier = staging / name
            require(carrier.is_dir() and (carrier / '.git').is_dir(), 'Real Git carrier required')
            native = carrier / '.atlas'
            require(native.is_dir() and sorted(p.name for p in native.iterdir()) == ['cas'], 'Archive must be CAS-only: no marker, projection, policy or counters')
            for path in carrier.rglob('*'): require(not path.is_symlink() and (path.is_dir() or path.is_file()), 'Carrier alias or non-regular entry')
        require(sha(staging / 'baseline/packages/sdk-next/README.md') == cfg['readme_original_sha256'], 'README baseline differs')
        ratification_original = validate_ratification(repo, cfg, files, staging / 'baseline')
        phase('RESTORING_QUALIFIED_RUNTIME')
        runtime_archive = work / 'runtime-archive'
        checksums = []
        for line in (runtime_archive / 'checksums.sha256').read_text().splitlines():
            match = re.fullmatch(r'([0-9a-f]{64}) [ *]([A-Za-z0-9._-]+)', line); require(match is not None, 'Invalid runtime checksum line')
            digest, name = match.groups(); require(sha(runtime_archive / name) == digest, 'Runtime archive checksum differs: ' + name); checksums.append(name)
        require({'genesis-evaluation-runtime.tar.gz', 'runtime-identity.json', 'runtime-metadata.json'}.issubset(checksums), 'Required runtime checksums absent')
        meta = json.loads((runtime_archive / 'runtime-metadata.json').read_bytes())
        require(meta['source_revision'] == R and meta['bun_sha256'] == BUN_SHA and meta['bun_version'] == '1.3.14', 'Qualified runtime metadata differs')
        original_identity = json.loads((runtime_archive / 'runtime-identity.json').read_bytes())
        require(original_identity == candidate['runtime_identity'], 'Prepared candidate uses another runtime identity')
        runtime.mkdir()
        with tarfile.open(runtime_archive / 'genesis-evaluation-runtime.tar.gz', 'r:gz') as tar: tar.extractall(runtime, filter='data')
        require(sha(bun) == BUN_SHA, 'Actual Bun bytes differ'); bun.chmod(0o755)
        require(command('node-version', ['node', '--version'], repo, 30).read_text().strip() == 'v24.22.3', 'Node version differs')
        require(command('bun-version', [bun, '--version'], atlas, 30).read_text().strip() == '1.3.14', 'Bun version differs')
        identity_code = 'import { evaluationRuntimeIdentity } from "./packages/adapter-io/src/evaluation-runtime-identity.ts"; console.log(JSON.stringify(evaluationRuntimeIdentity()))'
        observed_identity = json.loads(command('runtime-identity-before', [bun, '-e', identity_code], atlas, 60).read_bytes())
        require(observed_identity == original_identity, 'Restored execution tree differs'); runtime_ready = True
        save(results / 'runtime-source.json', {'source_revision':R, 'artifact_id':16577141058, 'run_id':48890248054, 'zip_digest_reference':RUNTIME_ZIP_REFERENCE,
            'zip_digest_note':'Pinned artifact ID downloaded by Actions. Extracted inner files and actual execution identity verified here; original ZIP bytes are not retained by the download action.', 'metadata':meta})
        control_target = atlas / 'packages/adapter-io/test/current-unit-controls.ts'
        require(not control_target.exists(), 'Control destination already exists'); shutil.copyfile(control_source, control_target)
        phase('TYPECHECKING_CONTROL_PACKAGE')
        command('typecheck', [bun, 'run', 'typecheck'], atlas / 'packages/adapter-io', 300)
        phase('RESTORING_CAS_ONLY_INPUTS')
        UNIT.mkdir(); stat = UNIT.stat(); state.update(owns_unit_root=True, unit_device=stat.st_dev, unit_inode=stat.st_ino); save(state_path, state, False)
        for name in ('source', 'baseline'): shutil.move(staging / name, UNIT / name)
        def materialized(ref):
            path = relpath(ref['path']); root = UNIT if path.parts[0] in ('source', 'baseline') else staging
            return checked(root, ref)
        files = {name: materialized(ref) for name, ref in cfg['files'].items()}
        root = UNIT / 'baseline'
        for name in ('source', 'baseline'):
            require(command('head-' + name, ['git', 'rev-parse', 'HEAD'], UNIT / name, 30).read_text().strip() == C, 'Materialized Git head differs')
        save(results / 'input-inventory.json', inventory(UNIT))
        cli = atlas / 'scripts/genesis-evaluation.ts'
        phase('INITIALIZING_REAL_NATIVE_STORE')
        initialized = json.loads(command('init-store', [bun, cli, 'init-store', root, files['prepared'], cfg['generation']], atlas, 120).read_bytes())
        require(initialized == {'kind':'evaluation-store-initialized', 'policy':'NOT_CREATED', 'admission':'NOT_RUN'}, 'Initializer did not report expected result')
        phase('INSTALLING_SUPPLIED_POLICIES')
        for source, name in (('ordinary_policy', 'policy.json'), ('evaluation_policy', 'evaluation-policy.json')):
            with (root / '.atlas' / name).open('xb') as out: out.write(files[source].read_bytes())
        phase('ADMITTING_WITH_REAL_PAIRED_BINDING')
        binding_rel = str(relpath(cfg['files']['binding']['path']).relative_to('baseline'))
        require(validate_ratification(repo, cfg, files, root) == ratification_original, 'Principal ratification changed after input validation')
        with (results / 'principal-ratification-original.json').open('xb') as out: out.write(ratification_original)
        save(results / 'principal-ratification-binding.json', {'schema':'genesis.current-unit-ratification-binding/v1',
            'source':cfg['principal_ratification'], 'preserved_original':'principal-ratification-original.json',
            'candidate_id':cfg['candidate_id'], 'generation':cfg['generation'], 'operation':'admit', 'ratifier':'/root',
            'marker_scope':'Only this admit subprocess; inherited ratifier markers removed from every subprocess'})
        admitted_path = command('admit', [bun, cli, 'admit', root, files['prepared'], binding_rel], atlas, 600, {'ATLAS_RATIFY_TOKEN':'/root'})
        admitted = json.loads(admitted_path.read_bytes())
        require(admitted['kind'] == 'evaluation-admission-attempt' and admitted['candidate_id'] == cfg['candidate_id'] and admitted['generation'] == cfg['generation'], 'Native admission identity differs')
        require(admitted['emission']['ok'] is True and admitted['emission']['data']['emitted'] is True and re.fullmatch('[0-9a-f]{64}', admitted['ownership']), 'Native admission did not emit')
        state['actual_admitted_manifest'] = admitted['ownership']; save(state_path, state, False)
        def ref(name): return {'path':str(files[name]), 'sha256':cfg['files'][name]['sha256']}
        invoker = {'schema':'genesis.current-unit-control-input/v1', 'baseline_is_disposable_ci_restoration':True,
            'prepared':ref('prepared'), 'admission':{'path':str(admitted_path), 'sha256':sha(admitted_path)}, 'case_plan':ref('case_plan'), 'expected_inputs':ref('expected_inputs'),
            'baseline_root':str(root), 'target_root':str(UNIT / 'target'), 'output':str(results / 'current-unit-controls'), 'candidate_id':cfg['candidate_id'],
            'manifest':admitted['ownership'], 'generation':cfg['generation'], 'target_generation':cfg['target_generation'], 'readme_original_sha256':cfg['readme_original_sha256'],
            'omitted_input_key':'file:genesis-stage2/domains/request-original.md'}
        invoker_path = results / 'current-control-input.json'; save(invoker_path, invoker)
        save(results / 'current-control-input-binding.json', {'kind':'mechanical-binding-to-actual-native-admission', 'sha256':sha(invoker_path), 'admission_stdout_sha256':sha(admitted_path), 'new_expectations':False})
        phase('INVOKING_BOUNDED_CONTROLS_ONCE')
        command('current-controls', [bun, control_target, invoker_path], atlas, 900, {'GENESIS_CURRENT_CONFIG_SHA256':sha(invoker_path)})
        phase('CONTROL_COLLECTION_COMPLETED_TARGET_ADMISSION_PENDING')
    except BaseException as error:
        failures.append({'phase':state['phase'], 'error':type(error).__name__ + ': ' + str(error)})
        save(results / 'bootstrap-error.json', {'failures':failures, 'traceback':traceback.format_exc()})
        phase('FAILED_OR_INTERRUPTED_STATE_PRESERVED')
    finally:
        if runtime_ready:
            try:
                after = json.loads(command('runtime-identity-after', [bun, '-e', identity_code], atlas, 60).read_bytes())
                save(results / 'runtime-identity-comparison.json', {'equal':after == original_identity, 'before':original_identity, 'after':after})
                require(after == original_identity, 'Runtime execution tree changed')
            except BaseException as error: failures.append({'phase':'FINAL_RUNTIME_CHECK', 'error':type(error).__name__ + ': ' + str(error)})
        state.update(finished_utc=now(), failures=failures, process_collection_completed=not failures, maintenance_acceptance='NOT_CLAIMED')
        if failures: state['phase'] = 'FAILED_OR_INTERRUPTED_STATE_PRESERVED'
        save(state_path, state, False)
    return 1 if failures else 0

def export_state():
    work, _ = ci_environment(); results = work / 'results'; results.mkdir(parents=True, exist_ok=True)
    state_file = results / 'bootstrap-state.json'; state = json.loads(state_file.read_bytes()) if state_file.exists() else None
    own = bool(state and state.get('owns_unit_root') and UNIT.exists() and not UNIT.is_symlink() and UNIT.stat().st_dev == state.get('unit_device') and UNIT.stat().st_ino == state.get('unit_inode'))
    evidence = {'schema':'genesis.current-unit-ci-export/v1', 'recorded_utc':now(), 'run_id':os.environ.get('GITHUB_RUN_ID'), 'run_attempt':os.environ.get('GITHUB_RUN_ATTEMPT'),
        'native_operations_in_export':0, 'unit_owned_by_this_invocation':own, 'phase':state.get('phase') if state else 'BOOTSTRAP_NOT_REACHED', 'uncertain_commands':[], 'failed_commands':[]}
    for path in sorted((results / 'operations').glob('*/receipt.json')):
        row = json.loads(path.read_bytes())
        if row['status'] != 'COMPLETED': evidence['uncertain_commands'].append({'receipt':str(path.relative_to(results)), 'status':row['status']})
        elif row.get('exit_code') != 0: evidence['failed_commands'].append({'receipt':str(path.relative_to(results)), 'exit_code':row.get('exit_code')})
    if own:
        save(results / 'unit-state-inventory.json', inventory(UNIT))
        archive = results / 'current-unit-state.tar.gz'
        require(not archive.exists(), 'Export archive already exists')
        with tarfile.open(archive, 'w:gz', dereference=False) as tar:
            for path in sorted(UNIT.iterdir()): tar.add(path, arcname=path.name, recursive=True)
        evidence['archive'] = {'path':archive.name, 'bytes':archive.stat().st_size, 'sha256':sha(archive)}
        evidence['target_exists'] = (UNIT / 'target').exists()
        evidence['target_state_children'] = sorted(p.name for p in (UNIT / 'target/.atlas').iterdir()) if (UNIT / 'target/.atlas').is_dir() else []
        evidence['baseline_budget_files'] = [str(p.relative_to(UNIT)) for p in sorted((UNIT / 'baseline/.atlas').glob('evaluation-budget-*.json'))]
    save(results / 'export-state.json', evidence)
    print(json.dumps({k:v for k,v in evidence.items() if k != 'baseline_budget_files'}))

def main():
    parser = argparse.ArgumentParser(description=__doc__); parser.add_argument('mode', choices=['run', 'export'])
    parser.add_argument('--config'); parser.add_argument('--config-sha-file'); args = parser.parse_args()
    if args.mode == 'export': export_state(); return 0
    require(args.config and args.config_sha_file, 'Frozen config and checksum file required')
    return execute(args)

if __name__ == '__main__': raise SystemExit(main())
