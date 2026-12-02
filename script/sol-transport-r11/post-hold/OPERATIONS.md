# r11 held observer and shared later-stage transport

This is source preparation. The new bridge, observer and nine pure tests have received AST/source inspection only. No tests, SSH, native input, hosted candidate operation or credential access occurred while creating them. Root is the sole operator. A real bootstrap/map/first-dispatch preparation and a passing separate Linux Actions guard are required before use.

## What remains historical

The existing V10 preparation is preserved byte for byte at SHA `95ff8ed9821d3635e67da32c3641a58d1517eee9ba68be95cbb88614185be9c6` (281608 bytes). Its host remains `46811122274/143221740085/1`. The C6 manifests, C6 result, Standard plan approval, intent, grant, context, plan and old transport maps keep their original attribution. This package never calls, edits or weakens the old `load_state`.

The current host comes from the independently validated first-dispatch bundle, whose mapping schema is `sol-transport-recovery-map-r11`. Every execution also checks the installed actual execution-source/job markers, bootstrap/helper/binding bytes and preserved native authority prefixes. No new run/job/source defaults are provided.

`load_context` returns an unchanged historical state view with only the actual V10 VALID pointer appended, exactly as the earlier observer did. It separately returns:

- `ctx.host`: current `runID`, `jobID`, `attempt`, `runtimeRevision`.
- `ctx.execution_host`: current `runID`, `jobID`, `attempt`, `workflowSource`, `branch`.
- `ctx.mapping`, `ctx.mapping_raw`, `ctx.mapping_descriptor`: verified current mapping, exact raw bytes and its descriptor from the first-dispatch bundle.
- `ctx.state`: original preparation values and the existing VALID ID; its three historical `host*` fields are never replaced.

## Qualified H3 reader and live index

The base is `native-helpers-v10-held-private-index-r1/held_candidate_v10.py`, SHA `0865af9b3c814adce31426633c763b133dcbf84273f9a05c4533fe44e53a41e3`. Its actual earlier Linux fixture is `P10/held-private-index-linux-validation-v10/linux-guard-readback.json`, which records PASS for the two semantic oracles and metadata, cleanup, real-Git-error and hook-isolation controls. That result qualifies the original private-index reader, not this new transport bridge or candidate code.

The private-index Git implementation, native pure reader, Standard plan APPROVE requirement, current V3 challenge, original completed reply, actual arm view, ledger/prepare evidence, file scope and frozen test checks remain unchanged. The post-hold guard validates the live index against **the actual new Task.IndexPinned** and checks its stability. It does not reimpose the bootstrap index hash. The original first-dispatch operator remains byte identical; its predispatch-only `check_immutable` is not called after a Task.

The separate `check_historical_inventory` preserves all 251 historical/configuration files, both old arm rosters, old source manifests and case refs. The current Task's complete H3 reader owns the live index and held overlay validation. Neither path cleans, resets or rewrites the case.

## Narrow adaptation of current transport

All qualified dependency files in `qualified-source/` remain byte exact. The bridge composes derived source in memory using exact one-occurrence anchors and refuses a missing or duplicate anchor. It changes only:

1. The H3 current-host comparison: original preparation host must match the historical V10 source host; current payload must match the verified r11 host.
2. The local saved-held validator's host comparison: actual held host is compared with the verified current host, with every native artifact/approval check retained.
3. Runtime-delta live job/environment/payload checks: they use the actual current host, while historical stage and API proof identities remain historical and are independently required to match their original source host.
4. Read locations of the two unchanged historical transport maps and the unchanged original cohort manifest.

The historical map raw hashes are:

| File | SHA-256 |
| --- | --- |
| `historical-data/transport-map.json` | `8845a7a38dea9776c7f8f7190aa97eb7f9eee249ac9cb2853f191384c930505f` |
| `historical-data/historical-transport-map-v9.json` | `0add8aa8a402d7ab11e139e9f835ba19790bc66df3bb7c482144a63ab0760b5d` |

Their original sources are the same names under `P10/recovery-evidence`. The original cohort manifest is read at `ROOT/operator/recovery-r11/cohort-manifest.private.json`, still SHA `9c52a321c0835e1dfec1a71f321b7bb7ba468a524c98ce94a10b60f2b9677690`. These are documentary path bindings; they do not change restoration history or evidence content.

## Source factory API for C and later native phases

The external owner adapter must verify the complete shared manifest before importing this factory. Manifest filename is `source-manifest.json`, schema `sol-post-hold-source-r11`. All paths in the manifest are relative to its directory. The caller supplies the exact SHA from the separately qualified source package.

```python
bridge.validate_package(shared_directory, actual_shared_manifest_sha256)
ctx = bridge.load_context(first_bundle_path, first_bundle_sha256,
                          original_native_state_path, original_active_review_path)
assert explicit_current_tuple == ctx.execution_host
assert explicit_map_sha256 == ctx.mapping_descriptor['sha256']
assert read_exact(explicit_map_path) == ctx.mapping_raw
held = bridge.checked_held(actual_held_raw, ctx)
payload = bridge.transport_payload(ctx)
source = bridge.remote_prefix(ctx, held, require_no_code_review=True)
```

`remote_prefix` includes current transport/source/custody preservation, original common, runtime delta, historical readable evidence, current C6 and actual H3 revalidation. It preserves exactly one `payload = json.load(sys.stdin)` anchor so the existing framed C transport can replace that anchor with `_sol_payload`. It does not call any action by itself at source-construction time. The C owner appends byte-exact `REMOTE_CAPTURE` and `candidate_c_remote.py`, retaining the actual qualification/official-CI/signature logic.

`require_no_code_review=True` requires current global idle/pending0 before the phase. A later read-only code observer may use `False` to observe an active independent code round; it does not acquire authority to admit another input. The same-Task admission must add its existing exact idle/current-head check and require the actual Standard code APPROVE. FIX_FIRST/REJECT never become APPROVE or automatic retry authority.

The generated prefix requires the shared package installed at:

```text
/home/runner/work/_temp/sol-native-recovery/operator/post-hold-r11/source
```

Copy the entire frozen package, including its manifest, qualified sources and both historical maps. Its map files must be regular owner files with mode0400, as the retained documentary reader requires. Keep every old helper and receipt unchanged. Installing this source package creates no native input and no qualification receipt.

## First actionable post-Task command

Wait for the real first terminal `WORKFLOW_CODE_REVIEW_REQUIRED` result and an idle parent. Obtain the actual parent head and current host values from live observations. The new output path must not exist. Prepare a private output directory under `ROOT/operator/post-hold-r11` before invoking the observer through the root's qualified transport.

```bash
python /home/runner/work/_temp/sol-native-recovery/operator/post-hold-r11/source/observe_held_r11.py \
  --first-bundle "${R11_FIRST_BUNDLE_HOST_PATH:?}" \
  --first-bundle-sha256 "${R11_FIRST_BUNDLE_SHA256:?}" \
  --mapping "${R11_MAPPING_HOST_PATH:?}" --mapping-sha256 "${R11_MAPPING_SHA256:?}" \
  --native-state /home/runner/work/_temp/sol-native-recovery/operator/native-inputs-v10/preparation-state.json \
  --active-review /home/runner/work/_temp/sol-native-recovery/operator/active-review.json \
  --package-manifest-sha256 "${R11_POST_HOLD_MANIFEST_SHA256:?}" \
  --run "${R11_ACTUAL_RUN:?}" --job "${R11_ACTUAL_JOB:?}" --attempt "${R11_ACTUAL_ATTEMPT:?}" \
  --workflow-source "${R11_ACTUAL_WORKFLOW_SOURCE:?}" --branch sol-v10-transport \
  --expected-head "${R11_ACTUAL_IDLE_POST_TASK_HEAD:?}" \
  --out /home/runner/work/_temp/sol-native-recovery/operator/post-hold-r11/held-candidate-observation.json
```

The observer saves the full actual held record privately and prints a short delivery descriptor. Its result retains the existing held-observation schema and adds `r11Transport` provenance, binding the real first preparation, actual map/bootstrap proof, shared source package and unchanged historical state. The exact resulting raw bytes/hash must be retained and used by subsequent C/code phases.

The reader requires the expected child from the existing grant, expected arm token, current V3 hold, held result tree, complete two-file overlay and no prior C/code review at initial acquisition. It reads the installed native schemas and pure arm view without a ledger key or evaluator. It creates no native events, code review, hosted check, Task continuation or verdict.

## Actions guard and remaining stages

Use a separate workflow/concurrency group from the live recovery host. Run only on actual GitHub Actions Linux:

```bash
python -m unittest discover -s post-hold-source -p 'test_post_hold_r11.py' -v
```

The tests cover byte-exact qualified dependencies/maps, current-versus-historical host boundaries, missing/duplicate adaptation anchors, preservation of the qualified private-index reader and native checks, nonmutation of historical state, package manifests and exclusion of the bootstrap index from post-hold preservation. The tests do not contact native APIs or execute the native held reader.

After first acquisition, use the separately reviewed r11 C owner for `attest`, then `gates`, then `official`/actual `official-readback`, then `publish`. Keep diagnostic source SHA `e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a`, all negative controls and the exact frozen test. Publication must bind the actual hold challenge/result tree and three successful current gates/five package cases.

Only the resulting authenticated C permits the actual Standard code review request. Only the matching native code APPROVE permits one continuation of the original logical Task, with only `task_id` added to the original six fields. The existing retry_budget0, blocking judge, native package verification and actual Relay disposition remain required. Integration, landed Atlas and the final twenty-stage audit are later distinct gates; this package supplies none of their receipts.

## Existing supported provider refresh flow

The preserved readback `P9/provider/cli-refresh-observation-v10-attempt1/readback.json` records the already used CLI command `grok models`, return0, grok-4.7 listed and an automatic owner-token refresh with earlyInvalidationSeconds3600. It records an after-expiry of `2026-12-02T11:45:07.923792Z`. The installed executable resolves to `/Users/gustavoschneiter/.grok/bin/grok`. Neither executable invocation nor owner auth read occurred in this source preparation.

The CLI owner refresh and Orchestra credential update are separate steps. The existing r11 rehydration gate requires at least3600 seconds of remaining validity and performs its supported same-ID update only after root's fresh inspection. The older renewal/rotation packages are bound to their old hosts and cannot be replayed verbatim after later native activity. No expiry, refresh success or current credential state is inferred from the historical readback.
