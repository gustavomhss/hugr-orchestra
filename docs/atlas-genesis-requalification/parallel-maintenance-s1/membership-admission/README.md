# Membership successor: admission and control executor

This directory contains the frozen one-shot CI executor and its concrete input metadata. The same two reviewers returned their final independent 40-cell PASS decisions. ROOT preserved the initial responses, recorded the exact binding and ratification, and froze config.json. This checkpoint authorizes the first Linux CI invocation; it does not assert its future result. The completed preparation and its frozen config remain unchanged.

## Exact prepared unit

| Identity | Value |
|---|---|
| Source C | `96f273df8a5896e6aef0343b60d5a424ba5e2f66` |
| Qualified runtime R | `6bbb5dfb61d003b88ae5414a37605b442e95ece9` |
| Preparation run | `49067655665` |
| Preparation control commit | `75e7876de4a200244b5fdacf51a207aadac7fb32` |
| V1 candidate | `9a2c302fb87b6c36ee19de242be74dd1ba4174ce80a345e6487590599e1e5cb3` |
| V2 candidate | `ea2bae7b52381668c42d1db0120418ba803891d711c51c44e11e088d077a2c44` |
| Native evaluation plan | `3d4067f58d7f995937d7f2f351012c054f79acbfd4360544ac3319de36448a7a` |
| Native obligation set | `67a61fcb3816b1d8e75ba5c07def05b4db58ce2d90924ce66ddbb6f9520b0c4c` |
| Coordinator baseline generation | `2549b45313c89cb916a7dd64eb4888fe040e58ede4de877f6741ae253b529f3b` |
| Coordinator target generation | `0e26bac9173d59ae55c4ff7a1ad922bffe1ba91640853210f7f514e0d0783427` |

The two generations are explicit coordinator allocations, not native candidate or manifest evidence. Their original allocation and provenance files are preserved separately and bound by the config.

The public preparation artifact is `16656696936`, SHA-256 `129ee9a88d6b3b7c8ff6392cef51fc446a6dc12482a4297bd9ecdd10efe48667`. The private preparation artifact is `16657025966`, SHA-256 `11a9d629a7494eb231ae98e0a09aa13c9c15269df4ade8c9b79fb44457e34271`. ZIP metadata confirms the exact members `prepared-unit-state.tar.gz` and `unit-state-inventory.json`. The state tar is 16,887,305 bytes with SHA-256 `7092e3d0f5a5c2e67925f4ccb8ad7691e22c4d35c88e49c5f0b5c542b7d030ba`. Its inventory covers 4,133 files and 89,608,709 regular bytes. Local inspection was limited to ZIP metadata, the inventory and the public preparation outputs; no oracle or CAS payload was examined.

## Concrete activation record

The actual final responses are recorded in final-review-receipt.json. J2-MV2-E1 is explicitly resolved by supplement 01; its original REQUEST_EVIDENCE response remains in the initial file. The binding selects the actual eighty PASS cells and points to the effective requests containing the unchanged original request plus the public supplement. The principal ratification covers only this baseline admission and the bounded controls. Target admission and budget resets remain outside this receipt. See final-input-verification.json for exact config, executor, binding and ratification hashes.

## Configuration and preserved templates

Repository prefix:

`docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/`

`config.template.json` uses schema `genesis.membership-admission-ci/v1`. It already binds the actual preparation artifacts, member names/hashes, native IDs, generations, policies, requests, runtime release and exact control invoker. The remaining null fields are the sizes/hashes of the two actual responses, actual binding and actual principal ratification. Any unresolved field prevents execution before any subprocess or restoration.

ROOT completes a separate `config.json` from the template and records its exact byte SHA-256 in `config.sha256`. The template checksum is not an execution approval. If the executor or any input changes, the final config must bind the new bytes explicitly.

The five installed evidence files are data under the new baseline namespace:

```text
evaluation-admission-membership-v2/J1-request.md
evaluation-admission-membership-v2/J1-response.md
evaluation-admission-membership-v2/J2-request.md
evaluation-admission-membership-v2/J2-response.md
evaluation-admission-membership-v2/binding.json
```

Each config record supplies an exact repository `source` with `path`, `sha256` and `bytes`, plus its `destination_path`. The actual native binding must refer to these effective baseline paths with the same literal byte hashes. The wrapper checks two distinct reviewers and response hashes, the actual prepared candidate, every entry's contract/result/inputs and all four native admission criteria for each of the ten entries. It neither creates votes nor interprets reviewer prose. A byte-identical shared request is permitted; responses must be distinct.

`ordinary-policy.json` is the byte-exact 134-byte historical public policy, SHA-256 `77401c5fd0da4f469985f0b65f8cab702ed0e774287bdd143409b0d72764db96`. `evaluation-policy.json` is the new 565-byte admission-only policy, SHA-256 `613d2c5e8c0cb230a382b3a9f310ec470ea8f07fcbfbc42cc332b1174eaf2bca`. It binds the new root, candidate, plan, obligations, coordinator generation and `/root`; `operations` is exactly `["admit"]`, and `consumer` is null. These files are authored inputs, not an installed native state.

`principal-ratification.template.json` documents schema `genesis.membership-admission-principal-ratification/v1`. Its decision and ratifier are intentionally null. An actual receipt must be supplied by ROOT with decision `RATIFY_THIS_EXACT_ISOLATED_ADMISSION`, ratifier `/root`, operation `admit`, the exact identities, allocation, input refs and actual review evidence. Its eighty-cell field is required coverage, not a claim that a pending template contains decisions. The wrapper checks full, uncontested, composed T2 advisory ratification with no fast path. It forwards `ATLAS_RATIFY_TOKEN=/root` only to that one native admit subprocess, after rechecking the exact receipt and files. Every other child has inherited ratifier and known GitHub token variables removed.

## Execution sequence

The executor restores the exact qualified runtime and checks metadata, binary versions and execution identity. It then restores only the **new preparation's** source and baseline into their original fixed paths, compares every file with the preserved inventory, and requires CAS-only native state in both. It never restores the historical admitted baseline, a prior native descriptor or prior budgets.

It installs the reviewed evidence outside native state and checks that this namespace cannot alter any prepared file or membership selection. The exact invoker `current-unit-controls-v2.ts`, SHA-256 `4ce70fc1875d3680c46fbde4af15b7645d7719f5233c9ba833825703fa03b445`, is copied into the runtime's test directory. A repeated runtime fingerprint must remain equal. There is no runtime patch, build, test-suite execution or extra consumer call in this wrapper.

The native effect sequence is fixed:

1. `genesis-evaluation.ts init-store` creates the new baseline descriptor on the actual fresh host. The wrapper verifies the native descriptor, including real device/inode and allocated generation; it never synthesizes or edits it.
2. The two exact supplied policies are installed exclusively into the new baseline.
3. `genesis-evaluation.ts admit` executes once with the real paired binding and scoped principal marker. All four real gates and actual emission must succeed.
4. The invoker config takes `manifest` and `generation` from that actual admission response. `target_generation` remains the separate coordinator allocation. The exact supplied invoker executes once.

There is no `admit-target`, target finalization, target initialization, production activation or automatic promotion. Existing historical ledgers remain untouched. Any new budgets are those actually charged by the new candidate's finite prospective cases and are retained with their literal counters. A GitHub rerun attempt or an existing unit/results root is refused; this first-admission config is not a recovery or rehosting mechanism.

## Public and private outputs

All native stdout/stderr, raw invoker outputs, the target preparation/update and full state archive stay under `results/private/`. The public side receives command receipts with private file identities, actual admission metadata, exact allocation/ratification metadata, a literal allowlisted control summary, observation labels/booleans and cumulative budget records. Raw preparation/read objects are not copied to the public packet.

The invoker's boolean observations remain attributed to that invoker. The wrapper does not turn them into an independent verdict or full maintenance/campaign acceptance. The original M5 remains separately unmet as recorded by the frozen plan and invoker.

The private state export contains source, baseline and any target, preserving the actual descriptor, policies, CAS, budgets and transient failure state. Target files remain private. The archive is custody evidence; its existing host-bound descriptor is not permission to rewrite identity fields or reactivate the store elsewhere. Subsequent target review, finalization, admission and durable recovery require their own exact operations and evidence.

The `export` mode performs no native/runtime operation. It permits an Actions `always()` step to preserve an owned unit after a failed invocation. An already completed matching export is reused; changed state is not silently overwritten. No retries or counter resets are performed.

## Command and workflow

The workflow template reuses the exact checkout/setup-node/upload-artifact action pins from the completed preparation workflow. It targets a separate proposed branch `genesis-admission-1324`, so publishing the later invocation need not retrigger the preparation branch. ROOT chooses and publishes the final workflow only after all exact inputs exist.

```bash
python3 docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/ci-admit-controls.py run \
  --config docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/config.json \
  --config-sha-file docs/atlas-genesis-requalification/parallel-maintenance-s1/membership-admission/config.sha256
```

Use Linux Actions, Node `24.22.3`, Python 3.12 or later, `GITHUB_TOKEN` with read permissions and `GENESIS_WORK` outside both native units. Preserve public and private outputs as separate artifacts even when the run fails. The `metadata/` directory here contains a local custodied private ZIP/inventory used only for metadata confirmation; it is **not** an upload list for Git or the public review package. `assemble-binding.py` belongs to ROOT and was not edited or executed by this author.
