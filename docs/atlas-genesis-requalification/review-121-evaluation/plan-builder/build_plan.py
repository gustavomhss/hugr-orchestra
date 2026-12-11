#!/usr/bin/env python3
"""Assemble a public evaluation payload. Never invoke Atlas or touch either carrier.

Only the explicitly supplied native package/prepared JSON, enumerated public R3
records, two public protocols, and the installed implementation files are read.
References inside native metadata are validated and inventoried, NOT dereferenced.
"""
import argparse
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path, PurePosixPath

WORK = Path(__file__).resolve().parent
SESSION = WORK.parent
RUNTIME = SESSION / 'evaluation-runtime/installed/modules/atlas'
R = '34da8aa2aa2685324894aa3f8c52cfcf6d525b12'
PREFIX = 'evaluation-plan-payload'
EXPECTED_CASES_SHA = 'bcfeb4097dfaf6a02e8babc61b8f2dfb47055d7af2ac2620afc4e9517b471c16'
NORMATIVES = {
    'evaluation-admission.md': '1ec5b3e0deb36a0b793621b75263f36fed4e4e94889ae56951de36c66e2c29e3',
    'evaluation-admission-criteria-v1.json': 'fe3d5a382e705da7fb2464bf9c62f52be410313bdbbaae3263d3f158470ac392',
}
IMPLEMENTATION = [
    'scripts/genesis-evaluation.ts',
    'packages/adapter-io/src/genesis-evaluation.ts',
    'packages/adapter-io/src/genesis-evaluation-binding.ts',
    'packages/adapter-io/src/ownership-evaluation-policy.ts',
    'packages/adapter-io/src/evaluation-read-budget.ts',
    'packages/adapter-io/src/evaluation-runtime-identity.ts',
    'packages/adapter-io/src/evaluation-manifest-binding.ts',
    'packages/adapter-io/src/evaluation-state-io.ts',
    'packages/adapter-io/src/store-evaluation-identity.ts',
    'packages/adapter-io/src/genesis-native.ts',
    'packages/adapter-io/src/genesis-native-format.ts',
    'packages/adapter-io/src/genesis-native-io.ts',
    'packages/adapter-io/src/genesis-native-binding.ts',
    'packages/adapter-io/src/ownership-input.ts',
    'packages/knowledge/src/ownership/evaluation.ts',
    'packages/knowledge/src/ownership/read.ts',
    'packages/knowledge/src/ownership/shape.ts',
    'packages/knowledge/src/ownership/types.ts',
]
DIRECT = [f'S1-04-D{i:02d}' for i in range(1, 10)]
DEEP = ['S1-04-P1', 'S1-04-V1', 'S1-O3', 'S1-04-F1', 'S1-04-A1']
LIMITS = {
    'routine': {'index_calls': 2, 'read_calls': 3, 'body_bytes_total': 30000},
    'deep': {'index_calls': 2, 'read_calls': 6, 'body_bytes_total': 80000},
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def text(value, label):
    require(isinstance(value, str) and value.strip() and
            unicodedata.normalize('NFC', value) == value, f'Invalid {label}')
    return value


def hex_id(value, size, label):
    require(isinstance(value, str) and re.fullmatch('[0-9a-f]{' + str(size) + '}', value),
            f'Invalid {label}')
    return value


def native_path(value):
    text(value, 'native path')
    require(not re.search(r'[\\:*?"<>|\x00-\x1f\x7f]', value), 'Unsafe native path')
    require(all(p and p not in ('.', '..') and p.lower() not in ('.git', '.atlas')
                and not p.endswith(('.', ' ')) for p in value.split('/')), 'Unsafe native path segments')
    return value


def reference(value):
    require(isinstance(value, dict), 'Reference must be an object')
    expected = {'payload_path', 'sha256'} if 'payload_path' in value else {'commit', 'path', 'sha256'}
    require(set(value) == expected, 'Reference must retain exact NativeReference fields')
    hex_id(value['sha256'], 64, 'reference SHA256')
    native_path(value.get('payload_path', value.get('path')))
    if 'commit' in value:
        hex_id(value['commit'], 40, 'reference commit')
    return dict(value)


def ref_key(value):
    return json.dumps(reference(value), sort_keys=True, separators=(',', ':'))


def payload_ref(path, data):
    return {'payload_path': native_path(path), 'sha256': digest(data)}


def read_json(path):
    data = path.read_bytes()
    return json.loads(data.decode('utf-8')), data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--original-package', required=True, type=Path)
    parser.add_argument('--original-prepared', required=True, type=Path)
    parser.add_argument('--evaluation-root', required=True, type=Path)
    parser.add_argument('--name', default='r3-evaluation')
    args = parser.parse_args()
    require(re.fullmatch(r'[A-Za-z0-9_-]+', args.name), 'Output name must be a single safe component')
    output = WORK / args.name
    require(not output.exists(), 'Output already exists; choose a fresh name, never overwrite a frozen plan')

    pack, pack_bytes = read_json(args.original_package)
    origin, origin_bytes = read_json(args.original_prepared)
    require(pack.get('schema') == 'genesis-native-package/v1', 'Need the actual native package v1')
    require(origin.get('schema') == 'genesis-native-prepared/v1', 'Need the NEW actual original native prepared v1')
    candidate = origin['candidate']
    require(candidate.get('kind') == 'genesis-native-candidate' and candidate.get('version') == 1,
            'Incorrect original candidate kind/version')
    hex_id(origin['candidate_id'], 64, 'original candidate ID')
    hex_id(candidate['contract'], 64, 'original contract ID')
    require(digest(pack_bytes) == candidate['transport']['sha256'], 'Package bytes differ from original transport')
    package_path = native_path(candidate['transport']['path'])
    require(pack['source_revision'] == candidate['source_revision'], 'Source revision drift')
    original_root = Path(candidate['repo_root'])
    require(original_root.is_absolute() and str(original_root.resolve()) == candidate['repo_root'],
            'Original root must retain its canonical absolute path')
    evaluation_root = args.evaluation_root.resolve()
    require(evaluation_root != original_root and evaluation_root.parent == original_root.parent,
            'Choose a new separate sibling evaluation root')
    require(not (evaluation_root == output or evaluation_root in output.parents or output in evaluation_root.parents),
            'Evaluation root must be separate from builder output')
    require(pack['scope'] == candidate['scope'] == 'orchestra.s1', 'S1 scope must remain unchanged')
    criteria = candidate['criteria']
    require(isinstance(criteria, list) and len(criteria) == len(set(criteria)) == 51,
            'Exactly 51 distinct original obligations are required')
    for criterion in criteria:
        text(criterion, 'criterion')
    expected_criteria = list(dict.fromkeys(pack['contract']['criteria'] + ['runtime-import-binding']))
    require(criteria == expected_criteria, 'Original prepared criteria do not match native preparation rules')

    cases, cases_bytes = read_json(SESSION / 'review121-r3/consumer-public-cases.json')
    result, result_bytes = read_json(SESSION / 'review121-r3/result.json')
    result_md = (SESSION / 'review121-r3/result.md').read_bytes()
    require(digest(cases_bytes) == EXPECTED_CASES_SHA, 'Public consumer projection changed; stop for explicit refreeze')
    require(cases.get('reserved_fields_exported') is False, 'Public cases must exclude reserved fields')
    require([c['id'] for c in cases['cases']] == DIRECT + DEEP and cases['case_count'] == 14,
            'The finite original 14-case inventory changed')
    modes = {key: ('routine' if key in DIRECT else 'deep') for key in DIRECT + DEEP}
    for case in cases['cases']:
        limits = LIMITS[modes[case['id']]]
        require(case['limits'] == {'index_calls': limits['index_calls'], 'read_calls': limits['read_calls'],
                                   'body_bytes': limits['body_bytes_total']}, 'Public case budget drift')
    require(result.get('schema') == 's1-r3-public-result/v1' and result.get('round_id') == 'S1-121-R3',
            'Wrong public R3 result')

    artifacts = pack['artifacts']
    keys = [item['key'] for item in artifacts]
    target_keys = [case['target'] for case in cases['cases'] if case['id'] in DIRECT]
    require(len(keys) == len(set(keys)) == 9 and set(keys) == set(target_keys), 'Expected all and only nine API entries')
    require(set(pack['required_artifact_keys']) == set(candidate['required_artifact_keys']) == set(keys),
            'Required artifact coverage changed')
    require(pack['missing_required_artifact_keys'] == [], 'Original package has missing required artifacts')
    require([entry['key'] for entry in candidate['entries']] == keys, 'Prepared/package entry order or coverage drift')
    require(candidate['roots'] == pack['roots'], 'Roots differ between prepared and package')
    registered = {ref_key(record['reference']) for record in candidate['references']}
    original_protocol = reference(pack['protocol_ref'])
    original_oracle = reference(pack['contract']['oracle_ref'])
    require(ref_key(original_protocol) in registered and ref_key(original_oracle) in registered,
            'Original normative/oracle refs absent from prepared reference inventory')
    r3_subjects = {subject['key']: subject for subject in result['subjects']}
    entries, semantic_map, blocked = [], [], []
    for artifact in artifacts:
        key = artifact['key']
        require(artifact['scope'] == pack['scope'], 'Artifact scope drift')
        refs = [reference(ref) for ref in artifact['semantic_review_refs']]
        require(len(refs) >= 2 and len({ref_key(ref) for ref in refs}) == len(refs)
                and len({ref['sha256'] for ref in refs}) >= 2,
                f'{key}: need at least two actual distinct inherited semantic evidence refs')
        require(all(ref_key(ref) in registered for ref in refs), f'{key}: semantic reference not captured in original prepared')
        if key in r3_subjects:
            subject = r3_subjects[key]
            require(artifact['body']['sha256'] == subject['sha256'] and
                    artifact['body']['byte_length'] == subject['byte_length'], f'{key}: R3 body identity drift')
        if artifact['validity'] != 'supported':
            blocked.append(key)
        basis = text(artifact['authority']['basis'], 'original authority basis')
        limitation = {
            'original_validity': artifact['validity'], 'original_gaps': artifact['gaps'],
            'original_package_known_limits': pack['known_limits'],
            'r3_maintained_obligations': result['maintained_obligations'],
            'admission_status': 'NOT_REQUESTED',
            'final_obligations': 'All 51 original obligations remain PENDING_FINAL_EVIDENCE.',
            'semantic_use': 'Inherited documentary evidence only. No new vote or full qualification inferred.',
            'independence': 'Original evidence references preserved; this mechanical assembler makes no judgment of reviewer independence.',
        }
        entries.append({'key': key, 'semantic_refs': refs,
                        'applicability': f'Original supplied semantic evidence for {key}. Original authority basis: {basis}. '
                                         'Applicability to the exact evaluation candidate remains subject to two new admission decisions.',
                        'limits': json.dumps(limitation, ensure_ascii=False, separators=(',', ':'))})
        semantic_map.append({'key': key, 'semantic_refs': refs, 'reference_count': len(refs),
                             'source': 'Original native package; all refs also enumerated in original prepared',
                             'contents_read_by_builder': False, 'new_votes': 0})

    payload = {}
    source_records = []
    def add(path, data, source=None):
        native_path(path)
        require(path not in payload, 'Duplicate generated payload path')
        require(len(data) <= 2 * 1024 * 1024, 'Payload exceeds the ownership input observation bound')
        data.decode('utf-8')
        payload[path] = data
        source_records.append({'path': path, 'byte_length': len(data), 'sha256': digest(data),
                               'source': str(source) if source else 'Mechanical assembly from enumerated public metadata'})
        return payload_ref(path, data)

    prepared_ref = add(f'{PREFIX}/original-prepared.json', origin_bytes, args.original_prepared.resolve())
    cases_ref = add(f'{PREFIX}/public/consumer-public-cases.json', cases_bytes, SESSION / 'review121-r3/consumer-public-cases.json')
    result_ref = add(f'{PREFIX}/public/result.json', result_bytes, SESSION / 'review121-r3/result.json')
    result_md_ref = add(f'{PREFIX}/public/result.md', result_md, SESSION / 'review121-r3/result.md')
    normative_refs = [original_protocol]
    for name, expected_sha in NORMATIVES.items():
        source = SESSION / 'inspection/evaluation' / name
        data = source.read_bytes()
        require(digest(data) == expected_sha, 'Public evaluation normative bytes changed')
        normative_refs.append(add(f'{PREFIX}/normative/{name}', data, source))
    # Binding the public task inventory as normative preserves its exact questions,
    # targets and original budgets; it adds no acceptance criterion or reserved answer.
    normative_refs.append(cases_ref)
    obligations = {'schema': 'genesis-obligation-set/v1', 'original_candidate': origin['candidate_id'],
                   'original_contract': candidate['contract'], 'criteria': criteria,
                   'normative_refs': normative_refs, 'oracle_refs': [original_oracle],
                   'status': 'PENDING_FINAL_EVIDENCE'}
    obligation_ref = add(f'{PREFIX}/obligations.json', encoded(obligations))
    implementation = {}
    for relative in IMPLEMENTATION:
        source = RUNTIME / relative
        data = source.read_bytes()
        path = f'{PREFIX}/implementation/modules/atlas/{relative}'
        implementation[path] = add(path, data, source)['sha256']
    maintenance = {
        'state': 'NOT_EXECUTED',
        'authorization': 'This payload grants no operation or policy permission.',
        'operations_requested_by_this_plan': [],
        'automatic_promotion': False,
        'source_mutation_or_failure_injection_authorized_by_case_questions': False,
        'read_budget_reset_authorized': False,
        'consumer_context': 'Questions and permitted evaluation reader access only; no producer context, source filesystem or reserved answers.',
        'separate_obligations': [
            'A changed input, membership, recipe, result, authority, validity, gap, applicability or runtime requires applicable fresh identities and proofs.',
            'Evaluation rebuild/recovery controls require separate explicit work and evidence; no maintenance execution or PASS is represented here.',
            'Rebuild uses a fresh isolated target and two new exact target decisions; it does not overwrite active state or promote to operational authority.',
            'Persistent per-case budgets, lock contention, interrupted state and exhaustion cannot be bypassed by silently resetting state.',
            'The omitted original cases and all upper layers retain their obligations. The 69-body campaign scope is unchanged.',
            'The original final matrix remains pending after any evaluation admission; operational publication requires a separate exact candidate and policy.',
        ],
        'excluded_original_case_ids': cases['excluded_original_case_ids'],
        'public_cases_ref': cases_ref,
        'public_r3_result_ref': result_ref,
        'public_r3_result_markdown_ref': result_md_ref,
        'public_r3_operational_scope_note': result['operational_scope_note'],
        'r3_downstream_guardrails': result['downstream_guardrails'],
    }
    plan = {'schema': 'genesis-evaluation-plan/v1', 'package_path': package_path,
            'original_prepared': prepared_ref, 'obligations': obligation_ref, 'entries': entries,
            'consumer_ids': DIRECT + DEEP, 'consumer_modes': modes, 'read_limits': LIMITS,
            'maintenance': maintenance, 'implementation': implementation,
            'isolation': {'root': str(evaluation_root), 'original_root': str(original_root)}}
    plan_ref = add(f'{PREFIX}/plan.json', encoded(plan))
    manifest = {
        'schema': 'mechanical-evaluation-plan-materialization/v1', 'state': 'ASSEMBLED_NOT_EXECUTED_NOT_ADMITTED',
        'declared_runtime_source_revision': R,
        'runtime_identity': 'Not computed by this builder. Actual prepare binds the installed execution tree, dependency closure and engine identity separately.',
        'original_candidate': origin['candidate_id'], 'original_contract': candidate['contract'],
        'original_root': str(original_root), 'evaluation_root': str(evaluation_root), 'plan_ref': plan_ref,
        'final_criteria_count': len(criteria), 'obligations_status': obligations['status'],
        'entry_count': len(entries), 'consumer_count': 14,
        'semantic_evidence': semantic_map, 'original_blocked_entries': blocked,
        'campaign_scope': {'prepared_bodies': 69, 'evaluated_subset_entries': 9, 'scope_expansion': False},
        'generated_files': source_records,
        'materialization': {
            'payload_source': str(output / 'payload'),
            'instruction': 'Custodian copies payload files to the identical relative paths beneath evaluation_root. Builder does not perform the copy.',
            'original_package': {'source': str(args.original_package.resolve()), 'path': package_path,
                                 'byte_length': len(pack_bytes), 'sha256': digest(pack_bytes)},
            'original_package_must_remain_byte_exact': True,
            'original_native_references_metadata_only': candidate['references'],
            'original_observations_metadata_only': candidate['observations'],
            'original_artifact_bodies_metadata_only': [
                {'key': artifact['key'], 'path': str(PurePosixPath(package_path).parent / artifact['body']['path']),
                 'sha256': artifact['body']['sha256'], 'byte_length': artifact['body']['byte_length']}
                for artifact in artifacts],
            'reserved_material': 'Original oracle reference retained as opaque metadata. Only the authorized custodian may materialize it; this builder never opens its path or CAS body.',
            'preserve_membership': 'Materialize exact captured input membership. New public payload is outside original source subtrees; verify it does not alter any captured members observation.',
        },
        'prerequisites': [
            'Use the newly produced genuine R3 original native package/prepared, not an earlier R2 candidate. The builder does not recompute or authenticate the kernel candidate ID.',
            'Custodian must materialize all native references, artifact bodies, file inputs and exact directory membership in the separate root, preserving hashes and original package bytes.',
            'Only explicit isolated initialization is allowed. Existing operational .atlas state/policy/projections must not be imported; no mutable symlink or hardlink aliases.',
            'Actual runtime prepare must validate original candidate ID, observed bytes, package equality and executing runtime identity; this script does not substitute for that check.',
            'Two actual new independent admission decisions must cover all four ADMIT criteria for each of the nine exact entries and the complete prepared evaluation candidate.',
            'A generation, explicit isolated store initialization and matching strict actor/scope/plan/candidate/generation policy are separate later steps, not produced here.',
            'Read/index policy must name the original case ID and frozen mode; preserve actual per-case budget ledgers across invocations.',
            'Blocked original validity remains blocked. Historical semantic refs are documentary evidence and are never converted to current admission votes.',
            'Consumer execution, maintenance evidence, final qualification, publication and campaign completion remain outstanding.',
        ],
        'actions': {'runtime_invocations': 0, 'tests': 0, 'new_votes': 0, 'consumer_dispatches': 0,
                    'oracle_or_private_reads': 0, 'carrier_writes': 0, 'git_writes': 0},
    }
    # All validation and all allowed reads finish before creating output. Every
    # write is confined to this script's designated work directory.
    output.mkdir()
    for relative, data in payload.items():
        destination = output / 'payload' / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
    manifest_bytes = encoded(manifest)
    (output / 'materialization.json').write_bytes(manifest_bytes)
    print(json.dumps({'output': str(output), 'plan': str(output / 'payload' / plan_ref['payload_path']),
                      'plan_sha256': plan_ref['sha256'], 'materialization_sha256': digest(manifest_bytes),
                      'state': manifest['state'], 'blocked_original_entries': blocked}, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as error:
        print('STOP: ' + str(error), file=sys.stderr)
        sys.exit(2)
