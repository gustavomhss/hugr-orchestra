# V11 exact permission addition

This operator adds only the three owner-authorized paths for `arm-8c5fdaa34bd75d22f966839ebe46f64e`. It preserves the ten ordered rules and sends the exact 4158-byte thirteen-rule request, SHA-256 `0beec4e5844cc8255b8c2c723a3c4c40247651742d522c80343f3633ae1dcecc`.

Source preparation and static review are not executed qualification. Run the regression suite only in an actual GitHub Actions Linux job and retain its source/run/job/attempt evidence before using the operational phases. No native API, SSH, runtime, tests or permission operation is performed by authoring this package. The test data is synthetic; it cannot prove a live session or grant native authority.

## Supported native route

At runtime `541ca9da4779a96a11eb6e0df36ec3c9aaf14127`:

- GET `/api/session/<sessionID>/permission-rules` returns `{data: rules}`.
- POST to the same path accepts `{permission: rules}` and returns `{data: rules}`.
- The native `Session.setPermission` service publishes `session.next.permission.changed.1` through the normal event path.

The API has **no atomic compare-and-swap field**. Root must remain the exclusive actor. This operator uses an advisory exclusive lock, two complete preflights, a private permanent `O_EXCL` attempt marker and one POST. Other clients do not participate in that lock. A changed head, plan, permissions, active state, pending input, custody or preserved file causes HOLD. An interrupted or uncertain response is never automatically retried.

Primary source locations, all at the exact runtime commit above:

- `packages/protocol/src/groups/session.ts`, `session.getPermission` and `session.setPermission`.
- `packages/server/src/handlers/session.ts`, the two native handlers.
- `packages/core/src/session.ts`, `getPermission` and `setPermission`.

## Preserved source and boundaries

`qualified/continuation_r11.py` is an unchanged copy of the r11 source, SHA-256 `f1e10a8007f87a0f1dae82509e00720fa113eaa45e8b46c9e0e45db6ed1e7ee6`. Only its existing general file/HTTP/custody/host/payload-validation primitives are reused; no function or global is monkeypatched by production code. Its old `preflight`, `unused`, permission operation and dispatch operation are never called.

The original continuation bundle `8013d22b0591c63117d6854ed307a5b831c0f6709826431b7ca98525417bc701` remains a historical and transport input. It does not authorize the new V11 intent. The adapter keeps the 251 immutable source/configuration files, the two earlier arm inventories, old prefix and authority events, all 67 observed V10 events through parent7493/child20, and the 16 V10 arm files plus completion JSON unchanged.

The live native post-Task index is `8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992`; the old bootstrap index is not reimposed. The guard checks detached CASE `3c199f8ba92a808da542b387ef869dacf73cf9a2`, its tree/refs, empty Git diff and no untracked paths, and unchanged raw index before and after read-only Git. It deliberately sets `diff.autoRefreshIndex=false`. This guard alone does not establish the separate raw-byte/mode product parity or C6 qualification required by native admission.

V10 stays `awaiting-human` at `candidate.prepare`; its grant remains reserved and its child stays at20. No release, reset, retry, plan, grant or Task is performed. The new V11 completion, lock, temporary pattern and Relay directory must all be absent.

## Private preparation inputs

Keep these outside the public CI package:

| Input | Required identity |
| --- | --- |
| Preserved `native-progress-observation-r12-003/stdout.private.json` | SHA `c674a7c7bad051ce88e4c7853ab048721d12f669a70a54840426c7c378d4a630` |
| Owner-created `frozen-inputs/v10-arm-files.json` | SHA `c0ab25af70c2ad6f7c5c96200fbfb9288e4023ad3b06a213bed264306ab714b7` |
| Owner-created `frozen-inputs/owner-authorization.json` | SHA `fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6` |
| Exact approved permission request | SHA `0beec4e5844cc8255b8c2c723a3c4c40247651742d522c80343f3633ae1dcecc` |

The owner record binds the current explicit approval to the complete V11 intent and exact permission request. It is not a native decision or grant. The file manifest is a consolidation of already captured and reverified private files, not a replacement arm. The preparation phase only reads these files, validates them and writes a new exclusive preparation file; it does not contact a service.

```bash
python permissions_v11.py --qualified-source /absolute/path/continuation_r11.py prepare \
  --progress /absolute/path/stdout.private.json \
  --file-manifest /absolute/path/v10-arm-files.json \
  --owner-approval /absolute/path/owner-authorization.json \
  --permissions-request /absolute/path/permissions-request-v11.proposed.json \
  --out /new/absolute/path/permissions-v11-preparation.json
```

Install the exact qualified new source at `/home/runner/work/_temp/sol-native-recovery/operator/permissions_v11.py` and the preparation at `operator/permissions-v11-preparation.json`. Keep the old qualified source and bundle at their original paths. Check installed source/preparation hashes through root's existing qualified transport. Do not overwrite any attempt files.

## Operations

All operational phases require the exact current Actions Linux host `46870857460/143434617692/2`, workflow source `646d10c2def2a1df74e8d4ca8f839abcd464b8e2` and branch `sol-v10-transport`. Runtime541 is unchanged. Credentials and placement must be reconciled by the root controller before use; the guard also requires ready runtime, current durable custody, idle runtime, no queued input or scheduler work.

Use the same full prefix for `inspect`, `apply` or `reconcile`:

```bash
python /home/runner/work/_temp/sol-native-recovery/operator/permissions_v11.py \
  --qualified-source /home/runner/work/_temp/sol-native-recovery/operator/continuation_r11.py \
  inspect \
  --preparation /home/runner/work/_temp/sol-native-recovery/operator/permissions-v11-preparation.json \
  --preparation-sha256 ACTUAL_PREPARATION_SHA256
```

`inspect` is read-only and requires parent7493, current ten rules, latest V10 plan and absent V11 arm. `apply` requires that same exact state, writes its permanent marker and makes one POST. It confirms only one new event, sequence7494, exact thirteen rules and an otherwise unchanged state. Root must apply permissions **before** posting the V11 plan; no arbitrary expected-head override exists on the permission operation.

`reconcile` performs no POST. It requires the preserved attempt marker, its exact preparation/request/owner hashes, the one expected native event after7493, exact thirteen current rules and the unchanged historical context. A partial result remains uncertain until these actual records prove it. Neither the attempt nor a failed result may be deleted, renamed or edited to permit another POST.

The marker, result, private response and lock are under `operator/permissions-v11/`. The lock is advisory; root's exclusive operation remains required.

## Shared read-only guard for subsequent V11 preparation

Other qualified operators may import this exact new source after checking its frozen source hash and call:

```python
q, bundle, boundary = load_context(qualified_source_path, preparation_path, preparation_sha256)
readback = preflight(q, bundle, boundary, expected_head, True, expected_plan_id)
```

`load_context` performs only source/data reads. `expected_head` and `expected_plan_id` must be real observed native values. A new plan is not invented or inferred from the label. The shared guard accepts a later current plan while continuing to protect old history and all original V10 records. It requires the V11 arm to remain absent and the case overlay to remain empty; it is a preparation guard, not an observer for a running or held candidate. After the new Task begins, the dedicated qualified workflow observer is required.

After real V11 VALID admission, the separately qualified plan operator may pass the optional seventh argument `active_review`. It has exactly `historicalBackupPath`, `current` (path/bytes/sha256/mode), `expectedValue` (the five native pointer fields), `validationID`, `contextRecordID` and `contextHash`. This one narrow binding preserves the original 410-byte `active-review.json` (`f4df7364…`,0400) at `operator/active-review-v10-before-v11.json`; it verifies the current pointer's exact bytes/value and the actual latest native VALID, card hash, plan and context. The other 250 inventory files remain at their original paths and hashes. This guard does not create or replace the pointer. The plan operator performs a separately reviewed, checked atomic pointer replacement under exclusive ownership, verifies the full C6 evidence before admission and repeats the shared state guard before its POST. Permission `inspect`, `apply` and `reconcile` never pass this override and still require the original pointer.

The public suite generates permission bytes in memory from the public path patterns and uses the approved request SHA as an external byte oracle. The actual API request file, owner approval record, native event snapshot and C6 payloads are private inputs and are not CI fixtures.

## Actual Linux qualification command

```bash
python -m unittest discover -s v11_permission_source -p 'test_permissions_v11.py' -v
```

The suite uses fake databases/API replies, temporary files and synthetic owner/event records. It covers exact10→13 rules, input/boundary corruption, preserved source checks, duplicate/uncertain operations, race-before-POST, one-event reconciliation, dangling-path collisions, later explicit plan/head support, case-index drift and permission changes during preflight. It does not test or qualify the real product, C7 candidate or native runtime.
