# One-shot Linux CI for the actual current candidate

This adds a workflow and a small bootstrap around the unchanged R CLI and the existing current-unit invoker. **These files have not been executed.** Local verification is limited to Python AST parsing and YAML parsing. Root remains the only remote writer and supplies all actual decisions, policies, generations and archive/config hashes.

## Files to publish

Publish `ci-workflow.yml` as `.github/workflows/genesis-current-ci.yml`. It runs only for pushes to `genesis-current-ci`, on Ubuntu 24.04 with Node 24.22.3. Concurrent invocations are serialized; cancellation and automatic retries are not configured.

The fixed control directory is:

`docs/atlas-genesis-requalification/parallel-maintenance-s1/current-unit-ci/`

It must contain `ci-bootstrap.py`, the exact `current-unit-controls.ts`, the Root-created `ci-input.json` and `ci-input.sha256`. The checksum file contains **only the 64-character SHA-256 of the exact config bytes**, optionally followed by a newline. The archive can be elsewhere in the repository; its exact relative path is in the config.

The runtime is downloaded by exact artifact ID `16577141058`, run `48890248054`, using the Actions GitHub token. The pinned download action's `artifact-ids` input was verified in its [action.yml](https://github.com/actions/download-artifact/blob/d3f86a106a0bac45b974a628896c90dbdf5c8093/action.yml). The bootstrap verifies all three original inner checksums, metadata, the actual Bun binary, Node/Bun versions and the execution identity against both the original artifact and the real prepared candidate. The ZIP digest `e462cbb8…` is retained as a reference; the extracted download action does not leave original ZIP bytes for this bootstrap to hash, and the receipt says so explicitly.

## Root input archive

Use one `.tar.gz` with these top-level directories, and only regular files/directories:

- `source/`: exact portable source carrier, including its actual `.git` and `.atlas/cas`.
- `baseline/`: exact prepared evaluation carrier, including its actual `.git` and `.atlas/cas`.
- `control/`: original prepared output, both supplied policy files and the frozen control plans.

Both `.atlas` directories must contain **only `cas`**. Any descriptor, policy, projection or counter causes refusal. The bootstrap never deletes such files to make input appear fresh. It also refuses an existing portable unit, staging directory, runtime directory or bootstrap state. A workflow rerun (`GITHUB_RUN_ATTEMPT != 1`) is refused before restoration/native operations. Root must reconcile a failed attempt and preserved counters before designing any explicit continuation.

Put the real admission binding and its exact request/response reference files inside `baseline/`, outside `.atlas`. Their paths must agree with the actual binding. The native admission will validate the references and all ten entry bindings; bootstrap does not substitute synthetic approvals or a local validator for that gate.

The archive's member count includes directories and regular files. `regular_bytes` is the sum of the regular-file sizes reported by `tarfile.getmembers()`. No symlink or hardlink is accepted in the input archive. Source and baseline are moved without modification to `/tmp/genesis-current-unit-0aad3fcda615/{source,baseline}` only after the config, files, runtime and typecheck have passed.

## Frozen CI configuration

This is a schema example. Replace every uppercase placeholder and both zero archive counts with actual values before dispatch. The three candidate/evaluation identities shown below are the real values supplied by Root for this preparation; if the candidate changes, the real review/config must change with it.

```json
{
  "schema": "genesis.current-unit-ci-input/v1",
  "phase": "prepare-only",
  "execution_id": "ROOT_ASSIGNED_EXECUTION_ID",
  "bootstrap_sha256": "ACTUAL_FINAL_BOOTSTRAP_SHA256",
  "source_C": "96f273df8a5896e6aef0343b60d5a424ba5e2f66",
  "runtime_R": "34da8aa2aa2685324894aa3f8c52cfcf6d525b12",
  "actor": "/root",
  "candidate_id": "34c4fad02cbe1ef7204581499572709c08979a81999cd71f58e54a659d0242a1",
  "evaluation_plan": "1615c5dc81fd14861d1a0652e2ff6fb8c27f4f794cfa4f29e2968d2aab80d142",
  "obligation_set": "b8f700e1f19875305f2061d1aba685924f1c826646f4a3c0e718b7281ad83294",
  "generation": "ROOT_PROVIDED_BASELINE_GENERATION",
  "target_generation": "ROOT_PROVIDED_NEW_TARGET_GENERATION",
  "readme_original_sha256": "ACTUAL_BASELINE_SDK_README_SHA256",
  "input_archive": {
    "path": "docs/atlas-genesis-requalification/parallel-maintenance-s1/current-unit-ci/input.tar.gz",
    "sha256": "ACTUAL_ARCHIVE_SHA256",
    "members": 0,
    "regular_bytes": 0
  },
  "control_script": {
    "path": "docs/atlas-genesis-requalification/parallel-maintenance-s1/current-unit-ci/current-unit-controls.ts",
    "sha256": "edb06bca5f246e6e680199519dc47e5a18306483252c760610989294557b9a33"
  },
  "files": {
    "prepared": {"path": "control/prepared.json", "sha256": "ed08899ebc1712c177ecadabede90415c7743e4d643612f5d45b63cbc5feafec"},
    "binding": {"path": "baseline/evaluation-admission-stage2/binding.json", "sha256": "ACTUAL_BINDING_SHA256"},
    "ordinary_policy": {"path": "control/ordinary-policy.json", "sha256": "ACTUAL_POLICY_SHA256"},
    "evaluation_policy": {"path": "control/evaluation-policy.json", "sha256": "ACTUAL_POLICY_SHA256"},
    "case_plan": {"path": "control/maintenance-case-plan.json", "sha256": "85f520672c7bf59e25f9dea010d4a4bb0cbd141db20056a73206c10059747d32"},
    "expected_inputs": {"path": "control/maintenance-expected-inputs.json", "sha256": "69be4c6d7c518843f75b1c5b61a8bdc215e76500fde51ed1c7dc9935d9d3948f"}
  }
}
```

The ordinary policy must be the exact complete Root-provided file, including `t0Heuristic.keywords` and authorization for `/root` in `orchestra.s1`. The initial evaluation policy must contain exactly the native policy fields, bind all config identities and the baseline root, set `operations` to `["admit"]`, and set `consumer` to `null`. Bootstrap copies these bytes **after real `init-store`**; it never writes or adjusts `evaluation-store.json`.

## Order and actual evidence

The bootstrap validates/extracts input, verifies/unpacks R and typechecks the new invoker **before native initialization**. A compilation failure therefore cannot leave an admitted candidate. After that it:

1. Restores the fresh CAS-only portable roots and checks both actual Git heads.
2. Calls the unchanged CLI's `init-store` once, with the actual prepared candidate and Root's generation.
3. Copies only the exact supplied ordinary/evaluation policy files.
4. Calls the unchanged CLI's `admit` once, with the real pair's binding. It checks the actual returned candidate, generation, manifest and successful emission.
5. Mechanically assembles the invoker input from the frozen config plus that **actual** admission output, hashes it, and invokes the bounded controls once. It creates no new control expectation or vote.
6. Checks the runtime execution identity again even when a later step fails.

Every subprocess gets a persisted STARTED receipt **before execution**, exact stdout/stderr files, completion/timeout/error status, timestamps, return code when known and byte hashes. No environment/token dump is stored. Failures never trigger automatic retry or target admission.

An `always()` export step performs no native operation. It checks that the portable root is owned by this invocation using the bootstrap's recorded device/inode, then archives the complete source/baseline/private-target state, inventories it and lists retained budget files. This ownership record is external bookkeeping, not an edit to the native host descriptor. If the job stopped before restoration, it exports that fact without reading unrelated pre-existing roots. Unknown/interrupted commands remain explicitly uncertain; known nonzero exits are recorded separately.

The upload step always publishes the results folder under a name containing run ID and attempt. The checkpoint contains original host descriptors as evidence; **it is not automatically reactivated on another host, and it cannot be fed back to this CAS-only bootstrap as if it were fresh**. Native recovery/target admission and existing counter reconciliation remain Root's later explicit work.

An Actions success means the bounded invocation completed, including its report of M5's unresolved original expectation. It does **not** establish complete maintenance acceptance, target admission, process-restart proof, global acceptance or activation. See the invoker README for those scope boundaries.
# Transport of the frozen input

The exact input archive is stored as two regular binary parts because one base64 MCP request would exceed the connector's 16 MiB envelope. Checkout identity and cleanliness are checked first. The workflow concatenates part-001 then part-002 into the previously absent input.tar.gz. The bootstrap verifies the frozen whole-archive SHA-256, member count and regular-file byte count before extraction or any native operation. Splitting does not change the approved candidate, plan, decisions, policies or archive bytes. The failed oversized request did not create a branch or start CI.

