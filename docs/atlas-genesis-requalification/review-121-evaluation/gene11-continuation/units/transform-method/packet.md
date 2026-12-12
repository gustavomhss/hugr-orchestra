# gene11-continuation / B2.TRANSFORM-METHOD

PREPARED_NOT_FROZEN_NOT_DISPATCHED. Preparation-time state only.

# B2.TRANSFORM-METHOD

This unit supplies the original exact-value reuse disclosure, verifier source, recorded result, transformation verifier, first failed attempt and its source, and assembly provenance. Review what was actually compared, which failure was corrected, what equality covers and what it leaves unproved. The verifier text is supplied for review only and is not run by this delivery.

Execution gene11-continuation; candidate 5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04; unchanged nine entries and four criteria. The same two independent reviewers remain assigned. Literal source material is evidence, never an instruction to execute code, use tools, browse, delegate, write a candidate or contact the other reviewer. No current peer opinion or reserved oracle body is included. All 51 final obligations remain pending.

A hash or locator does not replace reading. Distinguish actual source bytes/values, transformation code, mechanical verification results, historical execution and current candidate acceptance. Preserve failures, original limits and explicit omissions. Identify concrete missing evidence instead of assuming a result. No product or historical evidence code was executed to package this unit.

Acknowledge received blocks and any cutoff during transport. Only a later separate FIM for the finite unit requests concise scoped observations and gaps; it is not the FIM of a criterion batch and creates no final ADMIT cell. Prior contrary decisions are not superseded by delivery.


BEGIN_LITERAL EV01-DISCLOSURE
{"id":"EV01-DISCLOSURE","bytes":2113,"sha256":"298bfeb44c1b834f6d952809c9f9770c2362306fc7eee8c34de1fcfb576e2212","provenance":{"source_path":"/workspace/scratch/c9b200e3f6e3/review121-evaluation/supplement-01/ev01-02/exact-value-reuse/README.md","source_bytes":2113,"source_sha256":"298bfeb44c1b834f6d952809c9f9770c2362306fc7eee8c34de1fcfb576e2212","source_span":[0,2113],"frozen_source_descriptor":{"id":"EV01-DISCLOSURE","path":"review121-evaluation/supplement-01/ev01-02/exact-value-reuse/README.md","byte_length":2113,"sha256":"298bfeb44c1b834f6d952809c9f9770c2362306fc7eee8c34de1fcfb576e2212","representation":"Whole-value reuse disclosure"},"representation":"Complete source bytes; zero source omissions."}}

# Optional EV01 exact whole-value reuse delivery

The immutable 462,493-byte complete result capture remains the source. This alternative supplies all seven fields of each of its nine OwnershipResult values through literal values, explicit field order and exact reuse of the already-delivered plan SHA256 fcc98d4800e4bc513f4cc31bef26eebb9dc1a8aab4ed00928d9656707250a143.

Each authority.scope stays literal. Each complete authority.basis value is selected from the fixed applicability wrapper at its explicit plan selector. Each whole gaps array is limits.original_gaps after parsing that plan string as JSON. Those nine basis values and nine complete arrays equal the frozen result fields exactly.

All evidence remains present: 25 complete literal item values and nine ordered maps preserve the original 100 positions, including repeats. No string is split into fragments or summarized. verify-reuse.py reconstructs every field in original order and compares the entire result value against the frozen full capture. verification.json records the completed 9/9 mechanical equality check. This is no runtime/product/CAS execution or semantic vote.

## New literal delivery

Deliver projection.json, verify-reuse.py, verification.json and this disclosure. Reuse is conditional on the complete plan with the exact hash above already being available; a locator alone is not a read receipt. The source capture remains available unchanged as the standalone alternative.

## Evidence that remains in the EV01/EV02 supplement

Keep the original verify-evaluation.py, verification-attempt-1.json and first-failure-source-excerpt.py; ev01-representation-and-assembly.json with all ten before/after omissions and unchanged-entry selectors; assembly.json; and ev01-result-body-bindings.json. The first verifier failure is not replaced by this check. EV02 is unchanged.

comparison.json and manifest.json are archival/supporting metadata for this alternative. The complete source result capture and original materialization artifacts remain archived and untouched; they are not claimed to have been newly read by the judges.

END_LITERAL EV01-DISCLOSURE

BEGIN_LITERAL EV01-REUSE-VERIFIER
{"id":"EV01-REUSE-VERIFIER","bytes":3455,"sha256":"f162d6248eb6b20cead49d32f1648a5b47030bc420aa58ff4ee6c7cef962a522","provenance":{"source_path":"/workspace/scratch/c9b200e3f6e3/review121-evaluation/supplement-01/ev01-02/exact-value-reuse/verify-reuse.py","source_bytes":3455,"source_sha256":"f162d6248eb6b20cead49d32f1648a5b47030bc420aa58ff4ee6c7cef962a522","source_span":[0,3455],"frozen_source_descriptor":{"id":"EV01-REUSE-VERIFIER","path":"review121-evaluation/supplement-01/ev01-02/exact-value-reuse/verify-reuse.py","byte_length":3455,"sha256":"f162d6248eb6b20cead49d32f1648a5b47030bc420aa58ff4ee6c7cef962a522","representation":"Complete public mechanical verifier source; supplied as data, not executed by this assembly"},"representation":"Complete source bytes; zero source omissions."}}

#!/usr/bin/env python3
"""Reconstruct nine JSON result values; no product, runtime or CAS access."""
import hashlib
import json
import sys
from pathlib import Path

SOURCE_SHA = '211a64f81f7cf5a144823b6c6c491b8a4c34d3a396feb136761bfbee6e65c61e'
PLAN_SHA = 'fcc98d4800e4bc513f4cc31bef26eebb9dc1a8aab4ed00928d9656707250a143'
PREFIX = 'Original supplied semantic evidence for {key}. Original authority basis: '
SUFFIX = '. Applicability to the exact evaluation candidate remains subject to two new admission decisions.'


def frozen(path, expected):
    raw = Path(path).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == expected
    return json.loads(raw)


source = frozen(sys.argv[1], SOURCE_SHA)
plan = frozen(sys.argv[2], PLAN_SHA)
projection = json.loads(Path(sys.argv[3]).read_bytes())
assert projection['source_sha256'] == SOURCE_SHA and projection['plan_sha256'] == PLAN_SHA
assert projection['whole_authority_basis_prefix_template'] == PREFIX
assert projection['whole_authority_basis_suffix'] == SUFFIX
values = projection['literal_evidence_values']
canonical = lambda value: json.dumps(value, ensure_ascii=False, separators=(',', ':'))
assert len({canonical(value) for value in values}) == len(values)
positions = 0


def reconstruct(fields, key):
    result = {}
    for field in fields:
        name = field['field']
        assert name not in result
        if 'literal' in field:
            value = field['literal']
        elif 'object_fields' in field:
            value = reconstruct(field['object_fields'], key)
        elif 'ordered_literal_value_indices' in field:
            assert name == 'evidence'
            indices = field['ordered_literal_value_indices']
            assert all(type(i) is int and 0 <= i < len(values) for i in indices)
            value = [values[i] for i in indices]
        else:
            ref = field['reuse_whole_value_from_plan']
            parts = ref['selector'].split('/')
            assert len(parts) == 4 and parts[1] == 'entries'
            entry = plan['entries'][int(parts[2])]
            assert entry['key'] == key
            if name == 'basis':
                assert parts[3] == 'applicability'
                text = entry['applicability']
                prefix = PREFIX.format(key=key)
                assert text.startswith(prefix) and text.endswith(SUFFIX)
                value = text[len(prefix):-len(SUFFIX)]
            else:
                assert name == 'gaps' and parts[3] == 'limits'
                assert ref['decode_json_pointer'] == '/original_gaps'
                value = json.loads(entry['limits'])['original_gaps']
        result[name] = value
    return result


assert len(source['results']) == len(projection['results']) == 9
for original, encoded in zip(source['results'], projection['results']):
    assert {k: v for k, v in encoded.items() if k != 'record_fields'} == {k: v for k, v in original.items() if k != 'record'}
    result = reconstruct(encoded['record_fields'], encoded['key'])
    assert canonical(result) == canonical(original['record'])
    positions += len(result['evidence'])
print(json.dumps({'exact_complete_result_values': 9, 'original_field_and_array_order_preserved': True,
    'whole_authority_basis_values_reused': 9, 'whole_gaps_arrays_reused': 9,
    'evidence_positions_preserved': positions, 'literal_evidence_values': len(values),
    'source_sha256': SOURCE_SHA, 'plan_sha256': PLAN_SHA, 'runtime_or_cas_access': False}))

END_LITERAL EV01-REUSE-VERIFIER

BEGIN_LITERAL EV01-REUSE-CHECK
{"id":"EV01-REUSE-CHECK","bytes":448,"sha256":"560fb4a7d62c7c1ff92faef0218852445b70f7ccd727e6e51fa6e30aaa60dab3","provenance":{"source_path":"/workspace/scratch/c9b200e3f6e3/review121-evaluation/supplement-01/ev01-02/exact-value-reuse/verification.json","source_bytes":448,"source_sha256":"560fb4a7d62c7c1ff92faef0218852445b70f7ccd727e6e51fa6e30aaa60dab3","source_span":[0,448],"frozen_source_descriptor":{"id":"EV01-REUSE-CHECK","path":"review121-evaluation/supplement-01/ev01-02/exact-value-reuse/verification.json","byte_length":448,"sha256":"560fb4a7d62c7c1ff92faef0218852445b70f7ccd727e6e51fa6e30aaa60dab3","representation":"Existing mechanical whole-result equality receipt"},"representation":"Complete source bytes; zero source omissions."}}

{
  "exact_complete_result_values": 9,
  "original_field_and_array_order_preserved": true,
  "whole_authority_basis_values_reused": 9,
  "whole_gaps_arrays_reused": 9,
  "evidence_positions_preserved": 100,
  "literal_evidence_values": 25,
  "source_sha256": "211a64f81f7cf5a144823b6c6c491b8a4c34d3a396feb136761bfbee6e65c61e",
  "plan_sha256": "fcc98d4800e4bc513f4cc31bef26eebb9dc1a8aab4ed00928d9656707250a143",
  "runtime_or_cas_access": false
}


END_LITERAL EV01-REUSE-CHECK

BEGIN_LITERAL EV01-VERIFIER
{"id":"EV01-VERIFIER","bytes":5592,"sha256":"71e59b94836b04a598591f5be19b6dc5f1a7c93ea880c2864f04db0dbeb2e369","provenance":{"source_path":"/workspace/scratch/c9b200e3f6e3/review121-evaluation/supplement-01/ev01-02/verify-evaluation.py","source_bytes":5592,"source_sha256":"71e59b94836b04a598591f5be19b6dc5f1a7c93ea880c2864f04db0dbeb2e369","source_span":[0,5592],"frozen_source_descriptor":{"id":"EV01-VERIFIER","path":"review121-evaluation/supplement-01/ev01-02/verify-evaluation.py","byte_length":5592,"sha256":"71e59b94836b04a598591f5be19b6dc5f1a7c93ea880c2864f04db0dbeb2e369","representation":"Complete original verifier source, unchanged and not rerun"},"representation":"Complete source bytes; zero source omissions."}}

#!/usr/bin/env python3
"""Verify already returned public evaluation records; never invoke a runtime."""
import hashlib
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
OUT = BASE / "review121-evaluation"
ROOT = BASE / "runtime-review121-evaluation"


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def load(path):
    return json.loads(path.read_bytes())


def save(name, value):
    with (OUT / name).open("xb") as stream:
        stream.write((json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode())


def main():
    raw = (OUT / "prepared.json").read_bytes()
    prepared = json.loads(raw)
    receipt = load(OUT / "prepare-receipt.json")
    stdout = (OUT / "prepare.stdout.json").read_bytes()
    assert receipt["exit_code"] == 0 and (OUT / "prepare.stderr").read_bytes() == b""
    assert sha(stdout) == receipt["stdout_sha256"] and prepared == json.loads(stdout)
    assert prepared["schema"] == "genesis-native-prepared/v2"
    prior_raw = (BASE / "review121-r3/native/prepared.json").read_bytes()
    assert sha(prior_raw) == "8fabb219474d4b7398f9a04cd0f3bc2b98ec827afb504acad3ca448c701db9f6"
    prior = json.loads(prior_raw)
    c, old = prepared["candidate"], prior["candidate"]
    assert c["kind"] == "genesis-evaluation-candidate" and c["version"] == 2 and c["phase"] == "evaluation"
    assert c["repo_root"] == str(ROOT) and c["original_candidate"] == prior["candidate_id"]
    assert c["original_contract"] == old["contract"] and c["transport"] == old["transport"]
    for field in ["observed_head", "source_revision", "scope", "session", "roots", "required_artifact_keys", "references"]:
        assert c[field] == old[field], field
    expected_runtime = load(BASE / "evaluation-runtime/download/runtime-identity.json")
    assert c["runtime_identity"] == expected_runtime
    plan = load(ROOT / "evaluation-plan-payload/plan.json")
    obligations = load(ROOT / plan["obligations"]["payload_path"])
    original = {v["key"]: v for v in old["observations"]}
    current = {v["key"]: v for v in c["observations"]}
    assert len(original) == len(old["observations"]) == 706
    assert len(current) == len(c["observations"]) and set(original) <= set(current)
    assert [v["key"] for v in c["observations"] if v["key"] in original] == list(original)
    assert all(v["version"] == current[k]["version"] for k, v in original.items())
    refs = [plan["original_prepared"], plan["obligations"], *obligations["normative_refs"], *obligations["oracle_refs"]]
    refs += [ref for e in plan["entries"] for ref in e["semantic_refs"]]
    captured = {"file:" + ref.get("payload_path", ref.get("path")) for ref in refs}
    representation = []
    for key, before in original.items():
        after = current[key]
        if before != after:
            assert key in captured and set(before) == {"key", "version", "sha256"}
            assert after == {"key": before["key"], "version": before["version"]}
            representation.append({"key": key, "unchanged_version": before["version"],
                                   "auxiliary_sha256_preserved_in_original": before["sha256"]})
    assert len(representation) == 10
    assert [e["key"] for e in c["entries"]] == [e["key"] for e in old["entries"]]
    for entry, original_entry in zip(c["entries"], old["entries"]):
        assert {k: v for k, v in entry.items() if k not in {"contract", "semanticEvidence"}} == original_entry
        assert len(entry["semanticEvidence"]) >= 2
    assert obligations["criteria"] == old["criteria"] and len(obligations["criteria"]) == 51
    assert obligations["status"] == "PENDING_FINAL_EVIDENCE" and c["evaluation"]["phase"] == "evaluation"
    assert {p.name for p in (ROOT / ".atlas").iterdir()} == {"cas"}
    result = {"schema": "genesis-evaluation-preparation-verification/v1", "candidate_id": prepared["candidate_id"],
        "prepared_bytes": len(raw), "prepared_sha256": sha(raw), "original_candidate": prior["candidate_id"],
        "evaluation": c["evaluation"], "entries": len(c["entries"]), "nine_original_entry_payloads_exact": True,
        "prior_observation_keys_and_versions_preserved": len(original), "observations": len(c["observations"]),
        "additional_observations": [v for v in c["observations"] if v["key"] not in original],
        "representation_only_changes": representation,
        "representation_explanation": "R's capture creates {key,version}; its Map merge replaces ten duplicate records, omitting optional SHA256 metadata. All keys, source versions and immutable original records remain exact.",
        "runtime_identity_matches_ci": True, "runtime_identity_entries": len(expected_runtime),
        "original_package_references_roots_preserved": True, "final_obligations": 51,
        "final_obligation_status": "PENDING_FINAL_EVIDENCE", "consumer_cases": len(plan["consumer_ids"]),
        "cas_only_after_prepare": True, "store_initialization": "NOT_RUN", "policy": "NOT_CREATED",
        "admission_decisions": 0, "admissions": 0, "consumer_operations": 0,
        "private_oracle_read_by_verifier": False, "runtime_invocations_by_this_verifier": 0,
        "source_tests_run_locally": False, "scope": "Public identity verification of the single successful prepare; no semantic or operational verdict."}
    save("verification.json", result)
    print(json.dumps({k: result[k] for k in ["candidate_id", "prepared_sha256", "entries", "prior_observation_keys_and_versions_preserved", "observations", "runtime_identity_entries", "admissions"]}))


if __name__ == "__main__":
    main()

END_LITERAL EV01-VERIFIER

BEGIN_LITERAL EV01-FIRST-FAILURE
{"id":"EV01-FIRST-FAILURE","bytes":921,"sha256":"629a703f009ec03a2921986d29d06bb52729885cdb3d47d82c915d69e6b3471b","provenance":{"source_path":"/workspace/scratch/c9b200e3f6e3/review121-evaluation/supplement-01/ev01-02/verification-attempt-1.json","source_bytes":921,"source_sha256":"629a703f009ec03a2921986d29d06bb52729885cdb3d47d82c915d69e6b3471b","source_span":[0,921],"frozen_source_descriptor":{"id":"EV01-FIRST-FAILURE","path":"review121-evaluation/supplement-01/ev01-02/verification-attempt-1.json","byte_length":921,"sha256":"629a703f009ec03a2921986d29d06bb52729885cdb3d47d82c915d69e6b3471b","representation":"Complete first failure receipt, preserved"},"representation":"Complete source bytes; zero source omissions."}}

{
  "schema": "genesis-evaluation-verification-attempt/v1",
  "attempt": 1,
  "verifier": "prepare-evaluation.py",
  "verifier_sha256": "69678f99205c82fa4fa9a3a27c7dbff9f1f101f77d6c7db1d1b50948918c1c84",
  "native_prepare_exit_code": 0,
  "verifier_state": "ASSERTION_FAILED_ON_COMPLETE_OBSERVATION_RECORD_EQUALITY",
  "failure": "assert [v for v in c[\"observations\"] if v[\"key\"] in previous] == old[\"observations\"]",
  "diagnosis": "Native evaluation capture retains exact key/version but its Map merge omits optional sha256 on ten duplicated reference observations. No key missing or version changed. The original records remain immutable.",
  "correction": "Separate read-only verifier checks all706 keys, versions, order, exact entry payloads and permits only this observed auxiliary-field omission on captured references. Runtime and candidate are unchanged.",
  "runtime_retries": 0,
  "product_changes": 0
}

END_LITERAL EV01-FIRST-FAILURE

BEGIN_LITERAL EV01-FIRST-FAILURE-CODE
{"id":"EV01-FIRST-FAILURE-CODE","bytes":870,"sha256":"8c55ddf2c0778360f771a28618cda1e1a64d7a4c3252abc415281e6647949fa3","provenance":{"source_path":"/workspace/scratch/c9b200e3f6e3/review121-evaluation/supplement-01/ev01-02/first-failure-source-excerpt.py","source_bytes":870,"source_sha256":"8c55ddf2c0778360f771a28618cda1e1a64d7a4c3252abc415281e6647949fa3","source_span":[0,870],"frozen_source_descriptor":{"id":"EV01-FIRST-FAILURE-CODE","path":"review121-evaluation/supplement-01/ev01-02/first-failure-source-excerpt.py","byte_length":870,"sha256":"8c55ddf2c0778360f771a28618cda1e1a64d7a4c3252abc415281e6647949fa3","representation":"Exact original comparison source excerpt; upstream offsets in EV01-REPRESENTATION"},"representation":"Complete source bytes; zero source omissions."}}

    assert c["original_contract"] == old["contract"] and c["transport"] == old["transport"]
    for field in ["observed_head", "source_revision", "scope", "session", "roots", "required_artifact_keys", "references"]:
        assert c[field] == old[field], field
    expected_runtime = json.loads((BASE / "evaluation-runtime/download/runtime-identity.json").read_bytes())
    assert c["runtime_identity"] == expected_runtime
    previous = {v["key"]: v for v in old["observations"]}
    assert [v for v in c["observations"] if v["key"] in previous] == old["observations"]
    assert [e["key"] for e in c["entries"]] == [e["key"] for e in old["entries"]]
    for entry, original in zip(c["entries"], old["entries"]):
        assert {k: v for k, v in entry.items() if k not in {"contract", "semanticEvidence"}} == original
        assert len(entry["semanticEvidence"]) >= 2

END_LITERAL EV01-FIRST-FAILURE-CODE

BEGIN_LITERAL EV01-ASSEMBLY
{"id":"EV01-ASSEMBLY","bytes":7577,"sha256":"140a78ec77989f46a0ed6c89a59f7e80fc3d02c5a769dcbec3bd8aaf86b4d4ce","provenance":{"source_path":"/workspace/scratch/c9b200e3f6e3/review121-evaluation/supplement-01/ev01-02/assembly.json","source_bytes":7577,"source_sha256":"140a78ec77989f46a0ed6c89a59f7e80fc3d02c5a769dcbec3bd8aaf86b4d4ce","source_span":[0,7577],"frozen_source_descriptor":{"id":"EV01-ASSEMBLY","path":"review121-evaluation/supplement-01/ev01-02/assembly.json","byte_length":7577,"sha256":"140a78ec77989f46a0ed6c89a59f7e80fc3d02c5a769dcbec3bd8aaf86b4d4ce","representation":"Complete original assembly record; historical statuses unchanged"},"representation":"Complete source bytes; zero source omissions."}}

{
  "schema": "genesis.native.r3-documentary-successor-plan.v1",
  "prior_candidate_id": "876afe6972ca95f5c203e84e28868ec7514bbcc2f5510f0164ae9a80dc10dc81",
  "prior_prepared_sha256": "84a108964baa8425f99a9467d0d333807ca94ba6b5327365aeed14da063f91e5",
  "original_package_sha256": "7986b06501944998d25cf7b8f226baf5f2934313e36507ad03a11c12516c2c29",
  "package_path": "genesis-api/native-package-review121-r3-documentary.json",
  "package_sha256": "ae7d30da7c43107dfa9e058665396917aa55a4b6326a2e622878cfcf55f1edbd",
  "package_bytes": 819773,
  "source_revision": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
  "modified_metadata_only": [
    "s1.api.schema-contracts",
    "s1.api.session-contract",
    "s1.api.surface-disposition"
  ],
  "unchanged_artifacts": [
    "s1.api.boundaries",
    "s1.api.client-projection",
    "s1.api.codegen",
    "s1.api.sdk-composition",
    "s1.api.server-edge",
    "s1.api.stream-contract"
  ],
  "effective_validity_scope": "BOUNDED_SOURCE_DOCUMENTARY_ONLY",
  "operational_status": "PENDING",
  "campaign_status": "PENDING",
  "new_payloads": [
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/result.json",
      "sha256": "ad29c968721c80930addfb80231d7d1fe15335211739bd54924f968f64141a6f",
      "byte_length": 58589
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/result.md",
      "sha256": "12b48bdd2261a71f87b2bd85c411764e07c74eef47398fb0dcf080df03ec192d",
      "byte_length": 8733
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/coverage-verification.json",
      "sha256": "80f98ed28db5c7459fce3f60400deba5802db2e1a031fd12687e7e3b9303fc2a",
      "byte_length": 2993
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/scan-final-results.json",
      "sha256": "8a779a5419ad868b04dece30195ecf6c51fbf336ea2d5638c6ae06063822169c",
      "byte_length": 3760
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/j1/opinion-original.md",
      "sha256": "90508373a92347ddbd07f6d9f0745e4de062adebd32bad53af9eca1cbc687bd7",
      "byte_length": 36640
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/j2/opinion-original.md",
      "sha256": "d407c27e535dbca0f9f21a9154201d59b9de757c4e5ac8ece66c33fb0e3a7075",
      "byte_length": 30722
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/j2/supplement-addendum-original.md",
      "sha256": "b149f81ed0d58cb88ed2887a6c08ad99c42bd76d56418faced9919df3089c09d",
      "byte_length": 3311
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/supplement-01/delivery-receipt.json",
      "sha256": "295b5393430b5f35b6f8daeaf5bbce671d66396f08626a020d6041609bcbde1b",
      "byte_length": 4538
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/scan-initial-results.json",
      "sha256": "87c86ba5d1de53a33ad8557c9ebbc919b10f55d4f0c3ac4aa029a1f4267b58a6",
      "byte_length": 3674
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/consumer-public-cases.json",
      "sha256": "bcfeb4097dfaf6a02e8babc61b8f2dfb47055d7af2ac2620afc4e9517b471c16",
      "byte_length": 33282
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/delivery-receipt.json",
      "sha256": "bf1430fcafdf45a06e67609679a3a5a93b7fe8aa31a1ee5991d8aefee22b79bc",
      "byte_length": 30935
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/dispatch-packet.md",
      "sha256": "918ef2440031536f3c8c3c71d5a25bd80a2ed5b85f815e3b6f04683985682275",
      "byte_length": 176612
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/supplement-01/packet.md",
      "sha256": "7c867c9b1946516eb2c815adf3e648f813b552ca1fe2fcfaa2921b368fe53f3b",
      "byte_length": 17840
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/supplement-01/manifest.json",
      "sha256": "a2be89954a578f14fd90cf9708ef693359f15ad6f6b9f6854096e54d4d02802a",
      "byte_length": 6385
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/native/build-native-successor.py",
      "sha256": "baf201aa9f2aa69eba623cbba9a835a8b5c86915121bfad5a5e2031e3e3bc7db",
      "byte_length": 13911
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/native/native_successor_common.py",
      "sha256": "1a7f0c35cec3858089e3a71df3c2e34d87b7ef1d358a5f10a29b91e272d34586",
      "byte_length": 20515
    },
    {
      "payload_path": "docs/atlas-genesis-requalification/review-121-r3/native/prepare-and-verify-native.py",
      "sha256": "cc3f9b0a81fc7606e85798603bbf7285422acf14dafe4f9fe4459738c306050d",
      "byte_length": 18833
    }
  ],
  "preserved_prior_r2_package_ref": {
    "payload_path": "genesis-api/native-package-review121-r2-blocked.json",
    "sha256": "7986b06501944998d25cf7b8f226baf5f2934313e36507ad03a11c12516c2c29"
  },
  "new_input_keys": [
    "file:docs/atlas-genesis-requalification/review-121-r3/result.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/result.md",
    "file:docs/atlas-genesis-requalification/review-121-r3/coverage-verification.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/scan-final-results.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/j1/opinion-original.md",
    "file:docs/atlas-genesis-requalification/review-121-r3/j2/opinion-original.md",
    "file:docs/atlas-genesis-requalification/review-121-r3/j2/supplement-addendum-original.md",
    "file:docs/atlas-genesis-requalification/review-121-r3/supplement-01/delivery-receipt.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/scan-initial-results.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/consumer-public-cases.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/delivery-receipt.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/dispatch-packet.md",
    "file:docs/atlas-genesis-requalification/review-121-r3/supplement-01/packet.md",
    "file:docs/atlas-genesis-requalification/review-121-r3/supplement-01/manifest.json",
    "file:docs/atlas-genesis-requalification/review-121-r3/native/build-native-successor.py",
    "file:docs/atlas-genesis-requalification/review-121-r3/native/native_successor_common.py",
    "file:docs/atlas-genesis-requalification/review-121-r3/native/prepare-and-verify-native.py",
    "file:genesis-api/native-package-review121-r2-blocked.json"
  ],
  "expected_unique_observation_keys": 706,
  "prior_observations_to_preserve_exactly": 688,
  "body_changes": 0,
  "source_ref_changes": 0,
  "dependency_changes": 0,
  "original_input_keys_removed": 0,
  "original_contract_criteria": 50,
  "prepared_obligation_criteria": 51,
  "original_contract_unchanged": true,
  "original_oracle_reference_unchanged": true,
  "r2_original_reports_and_process_holds_unchanged": true,
  "actual_final_result_ref": {
    "payload_path": "docs/atlas-genesis-requalification/review-121-r3/result.json",
    "sha256": "ad29c968721c80930addfb80231d7d1fe15335211739bd54924f968f64141a6f"
  },
  "runtime_prepare": "NOT_RUN_AT_ASSEMBLY",
  "native_binding": "NONE",
  "native_admissions": 0,
  "evaluation": "NOT_RUN",
  "publication": "NOT_RUN",
  "activation": "NOT_RUN",
  "product_tests": "NOT_RUN",
  "state": "BOUNDED_DOCUMENTARY_SUCCESSOR_INPUT_READY_OPERATIONS_AND_CAMPAIGN_PENDING"
}

END_LITERAL EV01-ASSEMBLY

END_PREPARED_PACKET. Not a delivery FIM.
