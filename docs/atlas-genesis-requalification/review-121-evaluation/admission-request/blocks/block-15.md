# S1-121-E-ADMIT — bloco 15/20

Estado de montagem: PREPARED_NOT_DISPATCHED. Conteúdo idêntico destinado à dupla atual.

## AR-E-PREPARE — Uma preparação E real — recibo integral

LITERAL review121-evaluation/prepare-receipt.json; integral=1015 B, SHA256=d9f110397617d009ad9f89928df0f8fcc3189fc5399c484496791ada3d8a9b4b; UTF-8 [0,1015), parte 1/1.

BEGIN_LITERAL AR-E-PREPARE
{
  "schema": "genesis-evaluation-operation/v1",
  "operation": "prepare",
  "argv": [
    "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed/bin/bun",
    "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed/modules/atlas/scripts/genesis-evaluation.ts",
    "prepare",
    "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation",
    "evaluation-plan-payload/plan.json",
    "/workspace/scratch/c9b200e3f6e3/review121-evaluation/prepared.json"
  ],
  "cwd": "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed/modules/atlas",
  "started_at_utc": "2026-12-11T22:53:35.947643+00:00",
  "completed_at_utc": "2026-12-11T22:53:47.174346+00:00",
  "duration_seconds": 11.226,
  "exit_code": 0,
  "stdout_bytes": 585404,
  "stdout_sha256": "de5d1983db5e7ffcb52a0cfeec2ffa7fddc95fbe6094ea3062a0c992835c228c",
  "stderr_bytes": 0,
  "stderr_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "product_tests": "NOT_RUN",
  "admissions": 0,
  "consumers": 0
}

END_LITERAL AR-E-PREPARE

## AR-E-FIRST-VERIFIER — Primeira asserção falhou; registro preservado integral

LITERAL review121-evaluation/verification-attempt-1.json; integral=921 B, SHA256=629a703f009ec03a2921986d29d06bb52729885cdb3d47d82c915d69e6b3471b; UTF-8 [0,921), parte 1/1.

BEGIN_LITERAL AR-E-FIRST-VERIFIER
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

END_LITERAL AR-E-FIRST-VERIFIER

## AR-E-VERIFICATION — Verificação posterior sem nova invocação — projeção

PROJEÇÃO JSON, não o preimage integral de review121-evaluation/verification.json. Valores copiados sem mudança; serialização nova. Campos incluídos: all root fields except /additional_observations. Omitidos: /additional_observations (25 records; full prepared also not transmitted). Fonte integral: 9952 bytes; SHA256 5719cc3da282bc5f09c3ade527b2f0e94505ebe1b93af716361e08610738291c.

```json
{"schema":"genesis-evaluation-preparation-verification/v1","candidate_id":"5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04","prepared_bytes":708751,"prepared_sha256":"0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85","original_candidate":"c313ecbe9f1d09ac3a5ebb58ba9478243344bfe7481c0ee35b3056130a29df04","evaluation":{"phase":"evaluation","evaluationPlan":"613657cc498650f2e6ec4b0561bc5f8731ed4808eddd4fab15da9858e5b5355d","obligationSet":"182f5882b8dba325470e3eb6d43b643899687c7e2965888b4c8ea5f6e0630f8e"},"entries":9,"nine_original_entry_payloads_exact":true,"prior_observation_keys_and_versions_preserved":706,"observations":731,"representation_only_changes":[{"key":"file:docs/atlas-genesis-requalification/review-118-r2/j1-review.md","unchanged_version":"07961a69b8ec6b240335f74f6b1c81ca78555178c33ff19775c381b6dec5ffe5","auxiliary_sha256_preserved_in_original":"cdbc9db80893a1f97a6a3a74ca0c7119d252547567092e72e6326168d1318d6d"},{"key":"file:docs/atlas-genesis-requalification/review-118-r2/j2-review.md","unchanged_version":"c0241b36ebb7633057c953245f9f79a9c4f04464c507f3c6cd125c779229ff15","auxiliary_sha256_preserved_in_original":"84a8f5f58d6bf776ba8128d58be1f13e59ed5f7781c38ed6fe68a4d267282ccf"},{"key":"file:.orchestra/skills/execute-genesis/references/transport.md","unchanged_version":"92abbdae0d28c3b36afa049006e959a23347687de3f94c08896d74ea9af376f0","auxiliary_sha256_preserved_in_original":"02dbf78b9eb76c894d07c9e498704d2260157b7b10d5e1d159a0fd1037e73e3c"},{"key":"file:docs/atlas-genesis-requalification/review-121-r2/results/j1/review.md","unchanged_version":"634ba3ff12e4c6bde61f237b20ff0f1ae707d05532bab3289fef2f909e207b8f","auxiliary_sha256_preserved_in_original":"cc7d9b6edc2665dbbb8f8472c7561cf4798ddaa745b3ad13a4f0c9c406df4350"},{"key":"file:docs/atlas-genesis-requalification/review-121-r2/results/j2/review.md","unchanged_version":"7088f9e4033bc789681c1061b704756da34fe937f2492da664a33e36972534e1","auxiliary_sha256_preserved_in_original":"09b6eb539c3699810a111d21f73dc919699cc7614607092371bcc2494d6adca3"},{"key":"file:docs/atlas-genesis-requalification/review-121-r3/j1/opinion-original.md","unchanged_version":"799169f4d5d21ccc1e98083cbcb1a07de362f1b5c568db3f680287f95261e8ac","auxiliary_sha256_preserved_in_original":"90508373a92347ddbd07f6d9f0745e4de062adebd32bad53af9eca1cbc687bd7"},{"key":"file:docs/atlas-genesis-requalification/review-121-r3/j2/opinion-original.md","unchanged_version":"e7d6352e5e357566df357ff18820217e3ea015301df1040d76dfeb9fa1a9ca62","auxiliary_sha256_preserved_in_original":"d407c27e535dbca0f9f21a9154201d59b9de757c4e5ac8ece66c33fb0e3a7075"},{"key":"file:docs/atlas-genesis-requalification/review-121-r3/j2/supplement-addendum-original.md","unchanged_version":"b4906814b59a70352a3aef73f6a612673a9eb2a1ac2a63520c2f98d1d0db442c","auxiliary_sha256_preserved_in_original":"b149f81ed0d58cb88ed2887a6c08ad99c42bd76d56418faced9919df3089c09d"},{"key":"file:docs/atlas-genesis-requalification/review-119-r1/j1-review.md","unchanged_version":"1e9f91c81e738e32cc9c717c566103067b85d9fa183dc3caf50c0ccaa8a69d90","auxiliary_sha256_preserved_in_original":"43091f8187c98c107e3a0297a8bea7ed0b57933512cfa6d40c39d279f56530f3"},{"key":"file:docs/atlas-genesis-requalification/review-119-r1/j2-review.md","unchanged_version":"bf1882b7dd399656bcfb1a3a2ae9d710d1dcd4d4e97cfbacf31741528a883495","auxiliary_sha256_preserved_in_original":"507426b6b6af53001a898c1456de512927c3c8a4642fa7d28a4ad5c26245c0e3"}],"representation_explanation":"R's capture creates {key,version}; its Map merge replaces ten duplicate records, omitting optional SHA256 metadata. All keys, source versions and immutable original records remain exact.","runtime_identity_matches_ci":true,"runtime_identity_entries":1172,"original_package_references_roots_preserved":true,"final_obligations":51,"final_obligation_status":"PENDING_FINAL_EVIDENCE","consumer_cases":14,"cas_only_after_prepare":true,"store_initialization":"NOT_RUN","policy":"NOT_CREATED","admission_decisions":0,"admissions":0,"consumer_operations":0,"private_oracle_read_by_verifier":false,"runtime_invocations_by_this_verifier":0,"source_tests_run_locally":false,"scope":"Public identity verification of the single successful prepare; no semantic or operational verdict."}
```

## AR-NATIVE-VERIFICATION — Preparação native R3 precedente — projeção

PROJEÇÃO JSON, não o preimage integral de review121-r3/native/verification.json. Valores copiados sem mudança; serialização nova. Campos incluídos: all root fields except /entries and /new_observations. Omitidos: /entries (9 records), /new_observations (18 records). Fonte integral: 13150 bytes; SHA256 71556b37c0b85a0191ef79cab4a3afb1153c6d57c6334ca6881bf0bf52936703.

```json
{"schema":"genesis.native.r3-documentary-successor-verification.v1","candidate_id":"c313ecbe9f1d09ac3a5ebb58ba9478243344bfe7481c0ee35b3056130a29df04","prior_candidate_id":"876afe6972ca95f5c203e84e28868ec7514bbcc2f5510f0164ae9a80dc10dc81","package_sha256":"ae7d30da7c43107dfa9e058665396917aa55a4b6326a2e622878cfcf55f1edbd","prepared_sha256":"8fabb219474d4b7398f9a04cd0f3bc2b98ec827afb504acad3ca448c701db9f6","frozen_bodies_matching":9,"unchanged_full_entries":6,"changed_bounded_documentary_entries":3,"prior_observations_preserved_exactly":688,"file_observations":684,"membership_observations":22,"source_refs_roots_dependencies_unchanged":true,"original_contract_criteria":50,"prepared_obligation_criteria":51,"original_contract_and_opaque_oracle_reference_unchanged":true,"r2_original_package_candidate_receipts_and_holds_unchanged":true,"implementation_unchanged_and_runtime_source_hashes_rechecked":true,"versions_returned_by_native_runtime_not_synthesized":true,"cas_reads_limited_to_candidate_public_result_ids_and_known_public_body_ids":true,"cas_result_records_read":9,"cas_body_records_read":9,"private_oracle_content_read_by_verifier":false,"effective_validity_scope":"BOUNDED_SOURCE_DOCUMENTARY_ONLY","operational_status":"PENDING","campaign_status":"PENDING","native_admissions":0,"runtime_binding":"NONE","evaluation":"NOT_RUN","publication":"NOT_RUN","activation":"NOT_RUN","product_tests":"NOT_RUN","consumer":"NOT_RUN","scope":"Mechanical public native result/body/input preservation only. No semantic vote, 51-ID qualification, reader/consumer success, campaign result or admission is supplied."}
```

## AR-NATIVE-PREPARE — Preparação native R3 — recibo integral

LITERAL review121-r3/native/prepare-receipt.json; integral=3166 B, SHA256=8de6c0772ae5007837fd8b2afc1bb151cf9d07054529c5a63de8a34e9ed690ad; UTF-8 [0,3166), parte 1/1.

BEGIN_LITERAL AR-NATIVE-PREPARE
{
  "schema": "genesis-native-operation/v1",
  "operation": "prepare",
  "phase": "FINAL_R3_BOUNDED_DOCUMENTARY_METADATA_OPERATIONS_AND_CAMPAIGN_PENDING",
  "started_at_utc": "2026-12-11T22:47:28.236485+00:00",
  "completed_at_utc": "2026-12-11T22:47:36.311308+00:00",
  "duration_seconds": 8.073,
  "argv": [
    "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed/bin/bun",
    "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed/modules/atlas/scripts/genesis-native.ts",
    "prepare",
    "/workspace/scratch/c9b200e3f6e3/runtime-review121-r3",
    "genesis-api/native-package-review121-r3-documentary.json",
    "/workspace/scratch/c9b200e3f6e3/review121-r3/native/prepared.json"
  ],
  "cwd": "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed",
  "exit_code": 0,
  "invocation_failure": null,
  "runtime_source_revision_asserted_by_caller": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12",
  "runtime_files_rechecked": [
    {
      "relative_path": "bin/bun",
      "byte_length": 91802480,
      "sha256": "a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791"
    },
    {
      "relative_path": "modules/atlas/scripts/genesis-native.ts",
      "byte_length": 3004,
      "sha256": "18dc473b79c9bf986f07677bdba728d38490e0df36e6a39763f3765f422af3ce"
    },
    {
      "relative_path": "modules/atlas/packages/adapter-io/src/genesis-native.ts",
      "byte_length": 12432,
      "sha256": "07c8103ef3809ff6d91e8678fa4193e397706a93f7705fc990aaa29d32d44a84"
    },
    {
      "relative_path": "modules/atlas/packages/adapter-io/src/genesis-native-format.ts",
      "byte_length": 13356,
      "sha256": "fe68c090812df6c15fc2dab9d36ec79315e8198908bc7e8570859454da600e21"
    },
    {
      "relative_path": "modules/atlas/packages/adapter-io/src/genesis-native-io.ts",
      "byte_length": 4162,
      "sha256": "04d04c1ad64d5f8f916d5416df650d23e13aba997ad19baf78e6ec32e9397983"
    },
    {
      "relative_path": "modules/atlas/packages/adapter-io/src/genesis-native-binding.ts",
      "byte_length": 5198,
      "sha256": "ef424a0b5bdb9590f48b8b21b418de1aa033189578790c0bb93a92e1c1d38021"
    }
  ],
  "assembly_sha256": "140a78ec77989f46a0ed6c89a59f7e80fc3d02c5a769dcbec3bd8aaf86b4d4ce",
  "package_sha256": "ae7d30da7c43107dfa9e058665396917aa55a4b6326a2e622878cfcf55f1edbd",
  "prior_candidate_id": "876afe6972ca95f5c203e84e28868ec7514bbcc2f5510f0164ae9a80dc10dc81",
  "prior_prepared_sha256": "84a108964baa8425f99a9467d0d333807ca94ba6b5327365aeed14da063f91e5",
  "stdout_bytes": 455076,
  "stdout_sha256": "3d8a9db58446cc09fa1e6294e53a3699c20f03e5cac07901dd2da8b858d7e92c",
  "stderr_bytes": 0,
  "stderr_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "candidate_written": true,
  "native_admissions_created": 0,
  "product_tests": "NOT_RUN",
  "runtime_binding": "NONE",
  "evaluation": "NOT_RUN",
  "publication": "NOT_RUN",
  "activation": "NOT_RUN",
  "consumer": "NOT_RUN",
  "prepared_bytes": 568019,
  "prepared_sha256": "8fabb219474d4b7398f9a04cd0f3bc2b98ec827afb504acad3ca448c701db9f6",
  "candidate_id": "c313ecbe9f1d09ac3a5ebb58ba9478243344bfe7481c0ee35b3056130a29df04"
}

END_LITERAL AR-NATIVE-PREPARE

## AR-STORE — evaluation-store.json — estado/recibo público integral

LITERAL review121-evaluation/evaluation-store.json; integral=601 B, SHA256=93e7409c52ac2b20c8461d3d5d546591df6f6147fc66ee3a38828d45d28eac1c; UTF-8 [0,601), parte 1/1.

BEGIN_LITERAL AR-STORE
{"schema":"ownership-evaluation-store/v1","root":"/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation","device":65040,"inode":206415,"evaluationPlan":"613657cc498650f2e6ec4b0561bc5f8731ed4808eddd4fab15da9858e5b5355d","obligationSet":"182f5882b8dba325470e3eb6d43b643899687c7e2965888b4c8ea5f6e0630f8e","evaluationCandidate":"5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04","generation":"0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f","scope":"orchestra.s1","original_root":"/workspace/scratch/c9b200e3f6e3/runtime-review121-r3","initialized_cas_only":true}

END_LITERAL AR-STORE

## AR-POLICY — operator-policy.json — estado/recibo público integral

LITERAL review121-evaluation/operator-policy.json; integral=577 B, SHA256=e05c999c75297cae7bc484c62bdf131a1a6b3463fe7c7efcea3074a01ff6b3f0; UTF-8 [0,577), parte 1/1.

BEGIN_LITERAL AR-POLICY
{
  "schema": "ownership-evaluation-policy/v1",
  "root": "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation",
  "evaluationPlan": "613657cc498650f2e6ec4b0561bc5f8731ed4808eddd4fab15da9858e5b5355d",
  "obligationSet": "182f5882b8dba325470e3eb6d43b643899687c7e2965888b4c8ea5f6e0630f8e",
  "evaluationCandidate": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04",
  "generation": "0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f",
  "scope": "orchestra.s1",
  "actor": "/root",
  "operations": [
    "admit"
  ],
  "consumer": null
}

END_LITERAL AR-POLICY

## AR-SCOPE-POLICY — scope-policy.json — estado/recibo público integral

LITERAL review121-evaluation/scope-policy.json; integral=134 B, SHA256=77401c5fd0da4f469985f0b65f8cab702ed0e774287bdd143409b0d72764db96; UTF-8 [0,134), parte 1/1.

BEGIN_LITERAL AR-SCOPE-POLICY
{
  "t0Heuristic": {
    "keywords": []
  },
  "authz": {
    "scopes": {
      "orchestra.s1": [
        "/root"
      ]
    }
  }
}

END_LITERAL AR-SCOPE-POLICY

## AR-SETUP — operator-setup-result.json — estado/recibo público integral

LITERAL review121-evaluation/operator-setup-result.json; integral=659 B, SHA256=668eb917f17be0eb0ce8efec7d449abc11705020d36fd7a351a44a0a9472bb9c; UTF-8 [0,659), parte 1/1.

BEGIN_LITERAL AR-SETUP
{
  "schema": "genesis-evaluation-local-operator-setup-result/v1",
  "candidate_id": "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04",
  "generation": "0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f",
  "evaluation": {
    "phase": "evaluation",
    "evaluationPlan": "613657cc498650f2e6ec4b0561bc5f8731ed4808eddd4fab15da9858e5b5355d",
    "obligationSet": "182f5882b8dba325470e3eb6d43b643899687c7e2965888b4c8ea5f6e0630f8e"
  },
  "store_initialized": true,
  "local_policy_created": true,
  "operations": [
    "admit"
  ],
  "consumer": null,
  "admissions": 0,
  "admission_decisions": 0,
  "product_tests": "NOT_RUN"
}

END_LITERAL AR-SETUP

## AR-INIT — init-store-receipt.json — estado/recibo público integral

LITERAL review121-evaluation/init-store-receipt.json; integral=720 B, SHA256=e606531538e26fe7706c0eee5421eaaa52b16adca28b9c9786b4cefc674e6035; UTF-8 [0,720), parte 1/1.

BEGIN_LITERAL AR-INIT
{
  "schema": "genesis-evaluation-init-operation/v1",
  "argv": [
    "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed/bin/bun",
    "/workspace/scratch/c9b200e3f6e3/evaluation-runtime/installed/modules/atlas/scripts/genesis-evaluation.ts",
    "init-store",
    "/workspace/scratch/c9b200e3f6e3/runtime-review121-evaluation",
    "/workspace/scratch/c9b200e3f6e3/review121-evaluation/prepared.json",
    "0c9177938463ca14c2736685a4af4e0609c522990b54fe6152b8cc066a9b835f"
  ],
  "exit_code": 0,
  "stdout_sha256": "8e47c003b08da93676d1371d5ad514b0f47634f4b7650d77346b7a5ce24f3cf7",
  "stderr_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "admissions": 0,
  "consumers": 0
}

END_LITERAL AR-INIT

## AR-RUNTIME-RESULT — Runtime R — result.json integral

LITERAL review121-r3/runtime-proof/result.json; integral=3648 B, SHA256=eac8c1e25be9ed3d46cc9d8a0c2c32d31455d37f776e49de2cb45bda26848d81; UTF-8 [0,3648), parte 1/1.

BEGIN_LITERAL AR-RUNTIME-RESULT
{
  "schema": "genesis-evaluation-runtime-materialization-final/v1",
  "revision": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12",
  "control_branch": "genesis-evaluation-runtime-gene10",
  "control_commit": "304239dd9bc6c8e35e45980ed7baf5fb81b18bed",
  "workflow_blob": "d7dcd6d8a29ec5ef25d21adb166e9a1ac6f7bd42",
  "run_id": 48890248054,
  "job_id": 150354589778,
  "conclusion": "success",
  "source_url": "https://github.com/gustavomhss/hugr-orchestra/actions/runs/48890248054",
  "runtime_identity_entries": 1172,
  "relocated_identity_equal_to_ci": true,
  "earlier_attempt": {
    "run_id": 48890040631,
    "control_commit": "94e9e230eeb0a6d7bd94c119b8bef9766514b022",
    "status": "failure_before_any_job",
    "subsequent_workflow_change": "runner.temp moved from job env to step env"
  },
  "proof_scope": "Installed runtime and source/typecheck build; historical mechanism tests reused with explicit delta. No current native admission or consumers.",
  "local_product_tests_run": false,
  "semantic_reviews_created": 0,
  "campaign_admission_votes_created": 0,
  "full_product_qualification_claimed": false,
  "files": [
    {
      "path": "prior-evidence-reuse.json",
      "source_local": "evaluation-runtime/evidence-reuse.json",
      "bytes": 16429,
      "sha256": "2d9ff47154baeaf2c29199d671f2851ebaa66444177efd7746081cfc140b6e2a"
    },
    {
      "path": "artifact-intake.json",
      "source_local": "evaluation-runtime/artifact-intake.json",
      "bytes": 1373,
      "sha256": "bc8bfed764744a44e17cbd6b1b1539be1241afaddf9c6256bf926919ae765256"
    },
    {
      "path": "relocation-observation.json",
      "source_local": "evaluation-runtime/relocation-observation.json",
      "bytes": 503,
      "sha256": "605d251646b7152bb20a14067df6a13374fa46311f4d710597551406451fed22"
    },
    {
      "path": "runtime-metadata.json",
      "source_local": "evaluation-runtime/download/runtime-metadata.json",
      "bytes": 868,
      "sha256": "8974114b37db6cf7bd118585d87d7321d44ad55d18c2eb1d600633304f3e4b57"
    },
    {
      "path": "runtime-identity.json",
      "source_local": "evaluation-runtime/download/runtime-identity.json",
      "bytes": 128329,
      "sha256": "30719c33f328d0a12ef752a72dae2ade3aedf5904e974ad02891a9fabb9fa398"
    },
    {
      "path": "checksums.sha256",
      "source_local": "evaluation-runtime/download/checksums.sha256",
      "bytes": 276,
      "sha256": "1a41f064a54792921f524c8761446ca108135ee8713441c9edf709beb73c86ba"
    },
    {
      "path": "runtime-build.log",
      "source_local": "evaluation-runtime/ci-reuse/runtime-build.log",
      "bytes": 25065,
      "sha256": "29ef79d17353007ad4c4ed97debf815f9422420a33919e15df99e7d934bb3360"
    },
    {
      "path": "runtime-build-jobs.json",
      "source_local": "evaluation-runtime/ci-reuse/runtime-build-jobs.json",
      "bytes": 1387,
      "sha256": "73453d4fe79b80eec90ad9e1b49cce9deca728b4657666f71f914d95843c9d14"
    },
    {
      "path": "runtime-build-artifacts.json",
      "source_local": "evaluation-runtime/ci-reuse/runtime-build-artifacts.json",
      "bytes": 719,
      "sha256": "f8f4193ca230fc911714c2bfc41533fbb003f61e7065c7edf0925219ac5b7a1b"
    },
    {
      "path": "evaluation-pilot.log",
      "source_local": "evaluation-runtime/ci-reuse/evaluation-pilot.log",
      "bytes": 125694,
      "sha256": "efc3d912bc0ed3cd3d089c290e091bcf28c6d870737e675fd00d4088f0587778"
    },
    {
      "path": "workflow.yml",
      "source_local": "staging/genesis-evaluation-runtime-gene10.yml",
      "bytes": 4916,
      "sha256": "629e9bdf462c188dc5bf4c3493f4203526b452f7cf124bf7332a9406835616a9"
    }
  ]
}

END_LITERAL AR-RUNTIME-RESULT

## AR-RUNTIME-METADATA — Runtime R — runtime-metadata.json integral

LITERAL review121-r3/runtime-proof/runtime-metadata.json; integral=868 B, SHA256=8974114b37db6cf7bd118585d87d7321d44ad55d18c2eb1d600633304f3e4b57; UTF-8 [0,868), parte 1/1.

BEGIN_LITERAL AR-RUNTIME-METADATA
{
  "schema": "genesis-evaluation-runtime-materialization/v1",
  "source_revision": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12",
  "bun_version": "1.3.14",
  "node_version": "v24.22.3",
  "bun_sha256": "a8f9ebd1770ddc8e55dab7a68d4ec1ec1eebf374bb97cc65cf2c3cb373fc6791",
  "runtime_identity_sha256": "30719c33f328d0a12ef752a72dae2ade3aedf5904e974ad02891a9fabb9fa398",
  "runtime_identity_entries": 1172,
  "package_sha256": "168380cb630bd0aba6a2504d6b207b449153e084c01785c6f76eb84fd667c605",
  "lock_sha256": "4c803d72c912cc528f2bc2e66eb4be5cccf5f5461066b2c73af5eb2192cd20c1",
  "platform": "Linux",
  "machine": "x86_64",
  "product_source_patch": false,
  "bundled_or_substituted_fingerprints": false,
  "source_docs_or_reserved_corpus_packaged": false,
  "purpose": "Materialize the existing evaluation runtime; no campaign package, votes, admission or consumers."
}

END_LITERAL AR-RUNTIME-METADATA

## AR-RUNTIME-RELOCATION — Runtime R — relocation-observation.json integral

LITERAL review121-r3/runtime-proof/relocation-observation.json; integral=503 B, SHA256=605d251646b7152bb20a14067df6a13374fa46311f4d710597551406451fed22; UTF-8 [0,503), parte 1/1.

BEGIN_LITERAL AR-RUNTIME-RELOCATION
{
  "schema": "genesis-evaluation-runtime-relocation-observation/v1",
  "actual_runtime_identity_function_executed": true,
  "entries": 1172,
  "exact_bytes_equal_ci": true,
  "sha256": "30719c33f328d0a12ef752a72dae2ade3aedf5904e974ad02891a9fabb9fa398",
  "ci_run": 48890248054,
  "source_revision": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12",
  "product_tests_run_locally": false,
  "scope": "Installed declared runtime identity preserved after relocation; not a semantic/admission/consumer result."
}

END_LITERAL AR-RUNTIME-RELOCATION
