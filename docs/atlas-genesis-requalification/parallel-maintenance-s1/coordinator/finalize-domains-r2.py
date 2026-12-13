#!/usr/bin/env python3
"""Bind actual R2 documentary evidence without manufacturing native decisions."""
from pathlib import Path
import copy, datetime, hashlib, json

BASE = Path('/workspace/scratch/0aad3fcda615/genesis-parallel')
ROOT = Path('/tmp/genesis-current-unit-0aad3fcda615/source')
PREFIX = 'genesis-stage2/domains'
sha = lambda b: hashlib.sha256(b).hexdigest()
enc = lambda o: (json.dumps(o, ensure_ascii=False, indent=2)+'\n').encode()

def main():
    dest = ROOT/'genesis-stage2/native-package-domains-v1.json'
    receipt_path = BASE/'coordinator/domains-r2-transport-receipt.json'
    assert not dest.exists() and not receipt_path.exists()
    staged_path = ROOT/'genesis-stage2/native-package-domains-staged-v1.json'
    staged_raw = staged_path.read_bytes(); pack = json.loads(staged_raw)
    assert sha(staged_raw) == '9c05b9b812f24ef91e2f64c2da1efdbc1652108afd6286ccbb10a30defde68de'
    assert len(pack['artifacts']) == 10
    previous_nine = copy.deepcopy(pack['artifacts'][:9])
    artifact = pack['artifacts'][-1]
    assert artifact['key'] == 's1.subslice04.domains' and artifact['validity'] == 'blocked'
    prior_artifact = copy.deepcopy(artifact)
    release_raw = (BASE/'coordinator/documentary-release.json').read_bytes()
    release = json.loads(release_raw)
    assert release['state'] == 'PAIRED_DOCUMENTARY_PASS'
    assert release['reviewers'] == ['/root/genesis_parallel_j1','/root/genesis_parallel_j2']
    body = (BASE/'s1/first-unit/r2/body-domains-r2.md').read_bytes()
    assert sha(body) == release['body_sha256'] and len(body) == release['body_bytes']
    body_path = ROOT/'genesis-stage2'/artifact['body']['path']
    old_body = body_path.read_bytes()
    assert sha(old_body) == release['predecessor_body_sha256']
    payloads = {}
    def new(name, raw):
        rel = PREFIX+'/'+name
        assert not (ROOT/rel).exists(), rel
        payloads[rel] = raw
        return {'payload_path':rel,'sha256':sha(raw)}
    original_refs = {}
    for name in ['assembly-recipe.json','request-original.md','producer-response.md']:
        original_refs[name] = new('predecessors/r1/'+name, (ROOT/PREFIX/name).read_bytes())
    original_refs['body'] = new('predecessors/r1/body.md', old_body)
    original_refs['artifact'] = new('predecessors/r1/artifact.json', enc(prior_artifact))
    patch_ref = new('r2/literal-patches.json', (BASE/'s1/first-unit/r2/literal-patches.json').read_bytes())
    delta_ref = new('r2/review-delta-r2.md', (BASE/'s1/first-unit/r2/review-delta-r2.md').read_bytes())
    assert delta_ref['sha256'] == release['packet_sha256']
    verification_ref = new('r2/mechanical-verification.json', (BASE/'coordinator/r2-patch-verification.json').read_bytes())
    release_ref = new('r2/documentary-release.json', release_raw)
    normalized_request_ref = new('r2/producer-request-record.md', (BASE/'s1/first-unit/r2/producer-request.md').read_bytes())
    producer_response_ref = new('r2/producer-response.md', (BASE/'s1/first-unit/r2/producer-response.md').read_bytes())
    review_refs = []
    for i, review in enumerate(release['reviews'], 1):
        assert review['reviewer'] == release['reviewers'][i-1] and review['verdict'] == 'PASS'
        response = Path(review['response_path']).read_bytes()
        request = Path(review['request_path']).read_bytes()
        assert sha(response) == review['response_sha256'] and sha(request) == review['request_sha256']
        new(f'r2/J{i}-request.txt',request)
        review_refs.append(new(f'r2/J{i}-response.md',response))
    # The stable request input is a transparent assembled record, not a claim
    # that a host-attested original prompt was recovered.
    request = ('# Domains R2 production request record\n\n'
        'This coordinator-assembled record preserves the initial visible request and the normalized R2 corrective request below. '
        'It is not a host-byte attestation of either collaboration tool call. Exact predecessor files and separate R2 records remain referenced by the recipe.\n\n'
        '## Initial visible assembly request\n\n').encode() + payloads[original_refs['request-original.md']['payload_path']] + b'\n## R2 corrective production request record\n\n' + payloads[normalized_request_ref['payload_path']]
    response = ('# Domains R2 production response record\n\n'
        'The initial assembly response is preserved below as dated history, followed by the actual R2 producer response record. '
        'Both current independent documentary PASS reports are separate semantic-review references. No native preparation, admission or consumer result is asserted by this file.\n\n'
        '## Initial assembly response — predecessor state\n\n').encode() + payloads[original_refs['producer-response.md']['payload_path']] + b'\n## R2 producer response record\n\n' + payloads[producer_response_ref['payload_path']]
    request_ref = {'payload_path':PREFIX+'/request-original.md','sha256':sha(request)}
    response_ref = {'payload_path':PREFIX+'/producer-response.md','sha256':sha(response)}
    old_recipe = json.loads(payloads[original_refs['assembly-recipe.json']['payload_path']])
    recipe = {
        'schema':'genesis.s1-domains-r2-assembly/v1','key':artifact['key'],
        'method':'Reuse checkpoint-103 body, then apply the three literal R2 corrections judged by the same current pair. Preserve all nine API records and the three build dependencies exactly.',
        'source_C':pack['source_revision'],'historical_source':old_recipe['historical_source'],
        'original_assembly':original_refs,'original_prepared_ledger':old_recipe['prepared_ledger'],
        'request_record':request_ref,'request_record_provenance':'Coordinator assembled visible initial request plus normalized R2 corrective request; no host-byte attestation.',
        'response_record':response_ref,'patches':patch_ref,'review_delta':delta_ref,
        'mechanical_verification':verification_ref,'documentary_release':release_ref,
        'body_sha256':sha(body),'body_byte_length':len(body),
        'build_predecessors':old_recipe['build_predecessors'],'public_contract':old_recipe['public_contract'],
        'oracle_custody':old_recipe['oracle_custody'],'semantic_review_refs':review_refs,
        'semantic_scope':'21 local documentary criteria for the dated Domains L1 and scoped source compatibility only; no native authority, consumer, maintenance or global acceptance.',
        'case':old_recipe['case'],'budget':old_recipe['budget']
    }
    recipe_raw = enc(recipe)
    artifact['body'] = {**artifact['body'],'byte_length':len(body),'sha256':sha(body)}
    artifact['authority'] = {'scope':artifact['scope'],'basis':json.dumps({
        'kind':'PAIRED_R2_BOUNDED_SOURCE_DOCUMENTARY_SUPPORT','source_C':pack['source_revision'],
        'body_sha256':sha(body),'body_byte_length':len(body),
        'actual_reviewers':release['reviewers'],'semantic_review_refs':review_refs,
        'scope':'Dated L1 for 24 domains and 190 historical occurrences; current compatibility by the preserved deltas. 21 local documentary criteria only.',
        'predecessor_compatibility':old_recipe['build_predecessors'],
        'predecessor_authority_record':prior_artifact['authority'],
        'r1_decision':'FIX-FIRST retained. R2 corrects endpoint count and factory-only initialization, and withdraws unproved vendor agreement.',
        'r2_release':release_ref,'native_admission':False,'consumer_D10':'NOT_RUN','global_acceptance':False,
        'scope_limit':'This result metadata is evidence data. It grants no executable authority and does not close dependent implementation/runtime, L2-L4 or campaign duties.'
    },ensure_ascii=False,separators=(',',':'))}
    artifact['validity'] = 'supported'
    pending = 'Current documentary review of Domains and its C-source mapping is pending.'
    assert artifact['gaps'].count(pending) == 1
    artifact['gaps'] = [g for g in artifact['gaps'] if g != pending]
    artifact['gaps'].append('The observed Lean stamp is hugr-lean@0.6.0:72b237195ec3fc2; agreement with the vendor is not proved by this package.')
    artifact['recipe_ref'] = {'payload_path':PREFIX+'/assembly-recipe.json','sha256':sha(recipe_raw)}
    artifact['producer_request_ref'] = request_ref
    artifact['producer_response_ref'] = response_ref
    artifact['semantic_review_refs'] = review_refs
    artifact['evidence'] += [json.dumps(r,separators=(',',':')) for r in [patch_ref,delta_ref,verification_ref,release_ref,*review_refs]]
    # Keep complete provenance in the live input set for this new artifact only.
    for rel in list(payloads)+[response_ref['payload_path']]:
        key = 'file:'+rel
        if key not in artifact['input_keys']: artifact['input_keys'].append(key)
    pack['package_state'] = 'TEN_ENTRY_DOCUMENTARY_R2_PREPARED_FOR_NATIVE_BINDING'
    pack['known_limits'] = [s for s in pack['known_limits'] if not s.startswith('Domains body is an exact prepared candidate;')]
    pack['known_limits'].append('Domains R2 has two actual current documentary PASS reports after three corrections. Its supported result is bounded to that documentary scope; native binding and all later gates remain separate.')
    assert pack['artifacts'][:9] == previous_nine
    assert artifact['build_dependencies'] == prior_artifact['build_dependencies']
    assert artifact['source_refs'] == prior_artifact['source_refs'] and artifact['navigation'] == prior_artifact['navigation']
    for a in previous_nine:
        raw = (ROOT/'genesis-stage2'/a['body']['path']).read_bytes()
        assert len(raw) == a['body']['byte_length'] and sha(raw) == a['body']['sha256']
    for rel,raw in payloads.items():
        p=ROOT/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(raw)
    (ROOT/PREFIX/'request-original.md').write_bytes(request)
    (ROOT/PREFIX/'producer-response.md').write_bytes(response)
    (ROOT/PREFIX/'assembly-recipe.json').write_bytes(recipe_raw)
    body_path.write_bytes(body)
    raw = enc(pack);dest.write_bytes(raw)
    receipt = {'schema':'genesis.domains-r2-transport/v1','recorded_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'root':str(ROOT),'package_path':str(dest.relative_to(ROOT)),'package_sha256':sha(raw),'package_bytes':len(raw),
        'predecessor_package_sha256':sha(staged_raw),'preserved_nine_artifact_records':True,'preserved_nine_body_bytes':True,
        'domains_body_sha256':sha(body),'domains_bytes':len(body),'real_semantic_review_refs':review_refs,
        'source_refs_unchanged':True,'build_dependencies_unchanged':True,'source_occurrences':len(artifact['source_refs']),
        'documentary_scope_only':True,'native_operations_executed':0,'global_acceptance':False,
        'r1_transport_note':'The blocked staged package remains historical evidence. Its referenced stable paths in this new portable root now carry R2; the original staged source is preserved separately and unchanged.',
        'new_provenance_files':[{'path':rel,'bytes':len(v),'sha256':sha(v)} for rel,v in payloads.items()]}
    receipt_path.write_bytes(enc(receipt))
    print(json.dumps({k:receipt[k] for k in ['package_path','package_sha256','package_bytes','domains_body_sha256','preserved_nine_artifact_records','native_operations_executed']}))

if __name__ == '__main__': main()
