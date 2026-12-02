# r11 first-dispatch continuation source

This package prepares and operates the already authorized V10 continuation after transport to a verified new Actions host. It retains grant `evt_maestro_authorization_55512d65b98297afb0f21fd33c31345a5bf750f14504a167768eec40a4a57e88`. The source host `46811122274/143221740085/1` has ended and is explicitly rejected for execution.

The package contains source and frozen fixtures only. It has received AST/source inspection, **not executed qualification**. The pure regression suite must pass in an actual GitHub Actions Linux job before any native input. The test host, helper bytes and generated proof are synthetic test data and establish no live-host authority. No tests, SSH, operator phases or native API requests were executed while authoring this package.

## Files and phases

| File | Purpose |
| --- | --- |
| `continuation_r11.py` | Offline preparation plus separate remote permissions, first-dispatch and observation phases. It implements no SSH transport and no automatic retry. |
| `immutable-inventory.template.json` | Exact source roster: 251 immutable historical/configuration files, both historical arm inventories and the recovered current case index. Only its mapping/proof SHA fields may be replaced. |
| `fixtures/execution-intent.txt` | Exact approved 5681-byte V10 intent, SHA `29aca99641d3f1e0829f29b2db3ccb33e84129dd252769a4b401e5abeabdc932`. |
| `fixtures/permissions-before.json` | Exact original seven ordered permission rules. |
| `fixtures/permissions-request.json` | Exact authorized ten-rule request, SHA `1e8b70c25d38be0d291599978f15802130533e28077e0a64e51667c4809cee73`. |
| `fixtures/restoration-binding.json` | Preserved restoration metadata used by pure tests. It contains no execution host and is not a bootstrap receipt. |
| `test_continuation_r11.py` | Pure/fake regressions; no native runtime, SSH, network, credentials or real case checkout. |

The four phases are:

1. `prepare` reads explicitly supplied proof files and hashes, validates the actual new host tuple, builds the exact requests and writes an exclusive preparation file. It contacts no native service.
2. `permissions` confirms original head7447, the retained authority/history, idle runtime, zero pending input, fresh durable custody and seven exact ordered rules. It writes an exclusive fsynced attempt marker, repeats preflight, then makes one POST containing the exact authorized ten-rule body. It reads the current rules/projection/event afterward and records the actual post-permission head.
3. `apply-first-dispatch` reconciles the actual permission event and requires that observed new head. It repeats custody/idle/preservation checks and makes one normal queue/resume prompt POST. The prompt directs the current native Maestro to describe relay-arm, arm exactly once and check the actual returned token, then call Task exactly once with the six approved fields. The actual native admission/authorization/context/workflow guards remain authoritative.
4. `observe` reads current evidence, checks preserved inputs and reports actual prompt admissions, native arm facts, Task calls, reservations, the expected child and native failures. Observation never submits or retries a request and never claims C7 completion.

## Actions guard

Place this entire directory at any path within the Actions checkout. Run from its parent:

```bash
python -m unittest discover -s continuation-source -p 'test_continuation_r11.py' -v
```

If the checkout directory has another name, substitute that directory for `continuation-source`. All fixtures resolve relative to the test source; no Mac absolute path is used. The suite checks frozen intent bytes and LF, exact six-field payload construction, actual-host mismatch and ended-host rejection, immutable source roster tampering, source/helper binding, ordered permission changes, duplicate/nonfinite JSON, durable exclusive markers, preflight races, stale ACK, timeout uncertainty without retry, post-permission head reconciliation, redirect refusal and file alias refusal. It does not certify the live native runtime or candidate code.

## Required actual proof inputs

The root controller must produce a new mapping with schema `sol-transport-recovery-map-r11` from actual bootstrap and Actions observations. The actual new run, job, attempt and workflow source are all mandatory; branch is `sol-v10-transport`. No earlier mapping is rewritten and no old `load_state` override is used.

The mapping binds the exact installed bootstrap proof, restoration binding and helper source by SHA. The bootstrap proof schema is `sol-current-state-restoration-r11`; binding schema is `sol-transport-recovery-binding-r11`. Both preserved boundaries and the 12 raw native authority event hashes must match. Required installed paths are:

```text
/home/runner/work/_temp/sol-native-recovery/operator/current-state-restoration-bootstrap-r11.json
/home/runner/work/_temp/sol-native-recovery/operator/rehost-binding-r11.json
/home/runner/work/_temp/sol-native-recovery/operator/sol-native-transport-recovery-r11.py
/home/runner/work/_temp/sol-native-recovery/operator/recovery-r11/cohort-manifest.private.json
/home/runner/work/_temp/sol-native-recovery/operator/recovery-r11/supplement-manifest.private.json
```

The controller chooses and explicitly supplies the installed mapping path under `operator/`. It copies the exact verified source/proof bytes to those installed destinations. Preparation pins its own operator source hash; the installed continuation source must have identical bytes.

Stamp a new copy of `immutable-inventory.template.json` with the actual mapping SHA in `mappingSHA256` and bootstrap proof SHA in `bootstrapProofSHA256`. Do not change any other field. The canonical JSON roster, excluding these two actual-proof fields, must hash to `22c0c86274231051e158d0550c293b3092ed3cf5a3878625f46e3b127df45524`. Then compute the exact stamped file SHA and provide it to `prepare`.

The roster derives from original cohort manifest SHA `9c52a321c0835e1dfec1a71f321b7bb7ba468a524c98ce94a10b60f2b9677690` and 34-entry supplement source map SHA `a1c5a1bcedbaad062e5c267a7dc546e4a93cee189c5c47989f62a7a3d3de9fb2`. Historical case files and old review pointers use the new helper's historical-files destinations. The 809 MB case bundle is a transport carrier already checked during restoration; the continuation checks actual Git pins, raw case index, refs and preserved readable inputs. It does not re-run restoration after a Task has changed the live case overlay.

## Concrete preparation invocation

The following shell variables must come from actual verified controller observations and exact local files. `:?` deliberately fails on a missing value. A source-only preparation must not substitute a hypothetical host.

```bash
python "${R11_CONTINUATION_SOURCE:?}" prepare \
  --mapping "${R11_MAPPING_FILE:?}" --mapping-sha256 "${R11_MAPPING_SHA256:?}" \
  --mapping-host-path "${R11_MAPPING_HOST_PATH:?}" \
  --proof "${R11_BOOTSTRAP_PROOF_FILE:?}" --proof-sha256 "${R11_BOOTSTRAP_PROOF_SHA256:?}" \
  --binding "${R11_BINDING_FILE:?}" --binding-sha256 "${R11_BINDING_SHA256:?}" \
  --helper "${R11_RESTORE_HELPER_FILE:?}" --helper-sha256 "${R11_RESTORE_HELPER_SHA256:?}" \
  --inventory "${R11_STAMPED_INVENTORY_FILE:?}" --inventory-sha256 "${R11_STAMPED_INVENTORY_SHA256:?}" \
  --run "${R11_ACTUAL_RUN:?}" --job "${R11_ACTUAL_JOB:?}" --attempt "${R11_ACTUAL_ATTEMPT:?}" \
  --workflow-source "${R11_ACTUAL_WORKFLOW_SOURCE:?}" --branch sol-v10-transport \
  --intent "${R11_FROZEN_INTENT_FILE:?}" \
  --permissions-before "${R11_ORIGINAL_PERMISSION_FILE:?}" \
  --permissions-request "${R11_AUTHORIZED_PERMISSION_FILE:?}" \
  --out "${R11_NEW_PREPARATION_FILE:?}"
```

Preparation prints only its output path, SHA, actual host, request SHA and `nativeInputSubmitted:false`. It refuses an existing output file. Root should review the prepared exact Task and normal prompt request and retain this output with the controller evidence.

## Remote commands, invoked by the qualified root transport

Install the exact source as `operator/continuation_r11.py` and the verified preparation as `operator/continuation-preparation-r11.json`. These commands run only on the actual new host, after the Actions guard passes, bootstrap/current-host verification succeeds, the accepted durable baseline and fresh watcher ACK exist, the required credential route is reconciled and the runtime is idle. Root supplies the preparation SHA from offline preparation.

```bash
python /home/runner/work/_temp/sol-native-recovery/operator/continuation_r11.py permissions \
  --bundle /home/runner/work/_temp/sol-native-recovery/operator/continuation-preparation-r11.json \
  --bundle-sha256 "${R11_PREPARATION_SHA256:?}" --expected-head 7447
```

Read back the result and current DB/event evidence. Obtain the actual `permissionEvent.seq`; do not reuse7447. A successful one-event change is expected to yield7448, but the dispatch argument must come from the actual readback.

```bash
python /home/runner/work/_temp/sol-native-recovery/operator/continuation_r11.py apply-first-dispatch \
  --bundle /home/runner/work/_temp/sol-native-recovery/operator/continuation-preparation-r11.json \
  --bundle-sha256 "${R11_PREPARATION_SHA256:?}" \
  --expected-head "${R11_OBSERVED_POST_PERMISSION_HEAD:?}"
```

Observe with the same exact preparation; no expected-head argument is required for observation:

```bash
python /home/runner/work/_temp/sol-native-recovery/operator/continuation_r11.py observe \
  --bundle /home/runner/work/_temp/sol-native-recovery/operator/continuation-preparation-r11.json \
  --bundle-sha256 "${R11_PREPARATION_SHA256:?}"
```

## Uncertain responses and operating limits

The permission API does not provide a compare-and-swap field. Therefore the controller must remain the exclusive actor. This operator holds a local exclusive lock, performs fresh reads twice and writes attempt markers with `O_EXCL`, `fsync` and private mode. It cannot make unrelated clients obey its lock. An event or active/pending change makes preflight hold; no native guard is bypassed.

The permanent markers are under `operator/continuation-r11/`: `permissions-attempt.json` and `dispatch-attempt.json`, with separately written results and private raw responses. Never remove or rename an attempt marker to replay a phase. A timeout or interrupted response is uncertain, not proof of non-admission. `nativeInputSubmitted:null` expresses this after an attempted prompt POST. Reconcile actual session input, events and child/arm state without reposting.

A permission timeout can still be followed by first dispatch only if the matching single native permission event and exact current ten rules are proven, no other events have intervened, the existing grant remains unused and no dispatch marker exists. A dispatch timeout always forbids another dispatch attempt. Observation does not repair an uncertain outcome or create qualification evidence.

The prompt uses exactly `arm-9c59528e87ffa04cd249a27ec150be3d`, contract retryBudget3, unchanged workflow parameters, exact frozen intent, existing grant and the two authorized writePaths in order. It never sends a new `aprovo`, approval, plan, grant or direct child input, and never resumes historical V9 children. The native worker, host gates and actual workflow return determine the code result.
