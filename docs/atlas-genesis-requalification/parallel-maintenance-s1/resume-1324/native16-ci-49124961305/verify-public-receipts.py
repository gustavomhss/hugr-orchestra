from pathlib import Path
import json, hashlib, zipfile
root = Path(__file__).resolve().parents[1]
p = root / 'native16-ci-49124961305/public'
old = root / 'next-native-bindings/sources/membership-preparation'
load = lambda x: json.loads(Path(x).read_text())
sha = lambda b: hashlib.sha256(b).hexdigest()
v1 = load(p/'native-prepared-v1.json')
v2 = load(p/'evaluation-prepared-v2.json')
old1 = load(old/'native-prepared-v1.json')
plan = load(p/'evaluation-plan.json')
ob = load(p/'obligations.json')
ex = load(p/'expected-inputs-original.json')
r = load(p/'preparation-result.json')
state = load(p/'state.json')
transport = load(p/'documents/genesis-stage2/native-package-s1-upper16.json')
assert v1['candidate_id'] == r['v1_candidate_id']
assert v2['candidate_id'] == r['v2_candidate_id']
assert v2['candidate']['original_candidate'] == v1['candidate_id']
assert v1['candidate']['contract'] == ob['original_contract'] == r['v1_contract']
assert len(v2['candidate']['entries']) == 16
assert v1['candidate']['required_artifact_keys'] == v2['candidate']['required_artifact_keys'] == ex['all_keys']
assert [x['key'] for x in transport['artifacts']] == ex['all_keys']
assert v1['candidate']['roots'] == v2['candidate']['roots'] == ex['roots']
assert v1['candidate']['entries'][:10] == old1['candidate']['entries']
assert len(old1['candidate']['entries']) == 10
for a, b in zip(v1['candidate']['entries'], v2['candidate']['entries']):
    for k in ['key', 'artifact', 'inputs', 'dependencies', 'inputs_id']:
        assert a[k] == b[k], (a['key'], k)
    assert b['contract'] == r['entries'][ex['all_keys'].index(a['key'])]['contract']
    assert len(b['semanticEvidence']) >= 2
for name, label in [('native-prepared-v1','06-native-v1-prepare'), ('evaluation-prepared-v2','08-native-v2-prepare')]:
    q = p/'operations'/label
    receipt = load(q/'receipt.json')
    assert receipt['exit_code'] == 0 and receipt['automatic_retry'] is False
    for stream in ['stdout', 'stderr']:
        data = (q/(stream+'.txt')).read_bytes()
        assert len(data) == receipt[stream+'_bytes'] and sha(data) == receipt[stream+'_sha256']
    assert load(q/'stdout.txt') == load(p/(name+'.json'))
assert state['failures'] == [] and state['phase'] == 'PREPARATION_COMPLETE_REVIEW_REQUIRED'
assert len(state['commands']) == 9
assert r['native_prepare_commands'] == 2
assert r['native_admission_commands'] == r['native_read_or_index_commands'] == r['new_votes'] == 0
assert r['generation'] == 'NOT_ASSIGNED'
assert plan['consumer_ids'] == ['S1-04-D11','S1-04-D12','S1-04-D13']
assert set(plan['consumer_modes'].values()) == {'routine'}
assert plan['read_limits']['routine'] == {'index_calls':2,'read_calls':3,'body_bytes_total':30000}
assert plan['maintenance']['operations_requested_by_this_plan'] == []
assert v1['candidate']['criteria'] == ex['final_criteria'] == ob['criteria']
assert len(ob['criteria']) == 51 and ob['status'] == 'PENDING_FINAL_EVIDENCE'
with zipfile.ZipFile(root/'next-native-bindings/membership-public.zip') as archive:
    names = [n for n in archive.namelist() if n == 'obligations.json' or n.endswith('/obligations.json')]
    assert len(names) == 1
    oldob = json.loads(archive.read(names[0]))
    assert oldob['criteria'] == ob['criteria'] and oldob['oracle_refs'] == ob['oracle_refs']
    assert ob['normative_refs'][:len(oldob['normative_refs'])] == oldob['normative_refs']
oldinv = {x['path']:x for x in load(old/'source-after-v1-inventory.json')}
newinv = {x['path']:x for x in load(p/'source-after-v1-inventory.json')}
assert all(newinv[k] == v for k, v in oldinv.items())
added = sorted(set(newinv)-set(oldinv))
rows = load(p/'input-manifest-original.json')['files']
assert len(rows) == 83
assert set(added) == {x['path'] for x in rows} | {'evaluation-plan-native16/native-prepared-v1.json'}
assert all(newinv[x['path']] == x for x in rows)
private_inventory = root/'native16-custody-49124961305/unit-state-inventory.json'
inv = load(private_inventory)
idict = {x['path']:x for x in inv}
assert len(idict) == len(inv) == 4373
byroot = {}
for prefix in ['source', 'baseline']:
    rowsroot = [x for x in inv if x['path'].startswith(prefix+'/')]
    atlas_paths = [x['path'] for x in rowsroot if x['path'].startswith(prefix+'/.atlas/')]
    assert all(x.startswith(prefix+'/.atlas/cas/') for x in atlas_paths)
    byroot[prefix] = {'regular_files':len(rowsroot),'regular_bytes':sum(x['bytes'] for x in rowsroot),'atlas_cas_only':True}
observation_checks = {}
for candidate, prefix in [(v1['candidate'],'source'),(v2['candidate'],'baseline')]:
    counts = {'file_observations':0,'sha256_matches':0,'version_only_no_independent_sha_claim':0}
    for obs in candidate['observations']:
        if not obs['key'].startswith('file:'):
            continue
        path = prefix+'/'+obs['key'][5:]
        assert path in idict, (prefix,path)
        counts['file_observations'] += 1
        if 'sha256' in obs:
            assert idict[path]['sha256'] == obs['sha256'], path
            counts['sha256_matches'] += 1
        else:
            counts['version_only_no_independent_sha_claim'] += 1
    observation_checks[prefix] = counts
runtime_before = (p/'runtime-identity-before.json').read_bytes()
assert runtime_before == (p/'runtime-identity-after.json').read_bytes()
assert sha(runtime_before) == 'b2366ad143c38d6dddd87f4d8ef16ecc71f7674a006116c65bced9923ff914b9'
for body in ex['new_bodies']:
    data = (p/'documents'/body['path']).read_bytes()
    assert len(data) == body['bytes'] and sha(data) == body['sha256']
report = {
    'schema':'genesis.native16-ci-qualification/v1',
    'status':'PREPARATION_SUCCESS_CAS_ONLY_REVIEW_REQUIRED',
    'run_id':49124961305, 'job_id':151114524548, 'run_attempt':1,
    'control_commit':'0dd01ae25da759e78821c066042197ea3dd8ec1d',
    'first_failed_run_preserved':49124222793,
    'one_line_inventory_order_revision':True,
    'preparation_result_sha256':sha((p/'preparation-result.json').read_bytes()),
    'v1_candidate':v1['candidate_id'], 'v2_candidate':v2['candidate_id'],
    'plan':r['evaluation_plan'], 'obligations':r['obligation_set'],
    'native_commands':2, 'native_command_stdout_equals_prepared_json':True,
    'ten_prior_entries_fully_equal':True, 'six_documentary_body_bytes_exact':True,
    'all_16_v1_to_v2_artifacts_inputs_dependencies_equal':True,
    'source_before_files':len(oldinv), 'source_after_files':len(newinv),
    'added_public_input_files':len(rows), 'additional_generated_v1_file':1,
    'every_previous_source_inventory_row_preserved':True,
    'file_observation_cross_checks':observation_checks,
    'runtime_before_after_exact':True, 'original_51_criteria_preserved':True,
    'original_oracle_refs_preserved_without_oracle_payload_access':True,
    'historical_normative_refs_preserved':True,
    'private_inventory':{'path':'unit-state-inventory.json','bytes':private_inventory.stat().st_size,'sha256':sha(private_inventory.read_bytes()),'roots':byroot},
    'public_artifact':{'id':16680402766,'bytes':1826452,'sha256':'98bfb6554bf759c4e97e5b5912663b96af9cdf21e2df2c87fd8bcf5824a72f50'},
    'private_artifact':{'id':16680677717,'bytes':20656590,'sha256':'1e291f32866a15d653c214ea2e618c1a4da64b05ac613f48196acc290479be4c'},
    'native_identity_basis':'Actual pinned native CLI output; no JSON SHA256 substitute for native CAS identity.',
    'new_admission':False, 'new_consumer_accesses':0, 'new_generation':None,
    'historical_budget_reset':False, 'D10_replayed':False, 'global_acceptance':False,
    'local_operations':'Data/hash/archive metadata only; no product import, tests, source execution or private-state restoration.'
}
(root/'native16-ci-49124961305/qualification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False))
