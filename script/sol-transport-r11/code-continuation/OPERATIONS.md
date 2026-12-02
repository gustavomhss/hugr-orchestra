# R11: Standard code review, same-Task continuation, and settlement observation

## State of this deliverable

This is an isolated source package for the sole operator. Creating it submitted no native input, ran no SSH command, and executed no tests or operator phases. The Python files were inspected with AST parsing and hashing only. The twelve pure transport tests must pass in a real GitHub Actions Linux job before use. Use the separate operator guard workflow and concurrency group; the live recovery workflow holds its own group for the lifetime of the host.

The package does not establish that a new host bootstrap succeeded, a first Task ran, a candidate passed C, a code review approved, or settlement completed. Those are required observations from the actual host and native runtime. The source does not contain defaults for the new run, job, attempt, workflow source, or branch.

The intended order is:

1. The existing first-dispatch operator produces the actual held result.
2. The separate `post-hold-source` observer records that first hold before candidate C or code review.
3. The separate qualification operator runs and publishes candidate C for the exact held tree and challenge.
4. This package prepares and admits one actual Standard code review, then observes its native receipt.
5. Only a matching actual Standard `APPROVE` permits preparation of one continuation of the same logical Task.
6. The installed native Task and Relay workflow perform settlement, published checks, package verification, and the blocking judge. This package observes their records.

`FIX_FIRST` and `REJECT` do not qualify for same-Task settlement in this hosted V3 flow. They require the native reviewed-plan workflow appropriate to those verdicts. This operator contains no retry path that turns those verdicts into an approval.

## Source and identity boundaries

The frozen runtime is `541ca9da4779a96a11eb6e0df36ec3c9aaf14127`. The original V10 preparation remains byte exact, SHA256 `95ff8ed9821d3635e67da32c3641a58d1517eee9ba68be95cbb88614185be9c6`. Its historical host remains run `46811122274`, job `143221740085`, attempt `1`. Those historical fields are never rewritten to the current transport.

Every phase requires the real first-dispatch preparation and its SHA256, the actual new mapping and its SHA256, the historical preparation and original active-review pointer, and the full current five-field host identity. The shared factory checks the original native plan, context, card, VALID, retained grant, source proof, bootstrap proof, binding, and helper bytes. The old `load_state` and its tuple assertion are not called.

The required shared source package has manifest SHA256 `20b12ba2b63231e1d1f6343bd18d1f0066101559581553fb3b32615fc1d6fd64`; its factory `r11_later_transport.py` has SHA256 `36dd4812a15a060187f61b9ac11aea73fab2d5672c27f18a64a69223b055b765`. Install the shared package at:

```text
/home/runner/work/_temp/sol-native-recovery/operator/post-hold-r11/source
```

Its two historical map files must retain the required `0400` mode. All shared source members are verified before native observation. Historical source/cohort/C6 evidence and old arms are checked independently of the current host tuple. The post-dispatch guard intentionally does not require the bootstrap index hash. The qualified H3 reader checks the actual native `Task.IndexPinned`, candidate bytes and mode, original hold, and current arm state. Its private-index Git implementation remains byte exact.

This package adds only transport and storage boundaries around qualified code:

| Qualified source | SHA256 | Use |
| --- | --- | --- |
| `code_review_v10.py` | `4246449ed972c449c708065199bd1ee9883b7e64040586728623bd89796071fb` | Exact code request/prompt, plan/C validators, native receipt matcher |
| `candidate_c_v10.py` | `d2e428206d1e4665e2598dd67b6ba55f10d43528ccfc44793aef34bc9bdfe6cd` | Exact public configuration and installed native authenticated-C verifier |
| `admit-code-review-v10.py` | `b56bf2dea543fb8acca4807201186a89fb252e95658efb4b1ed4bb663718aadf` | One-POST admission with durable exclusive marker |
| `observe-code-review-v10.py` | `6f4770b98352c026d46d1f6a93f18108d36d72c4c129ed5e7bca8650081b5973` | Actual code lead/children, prompts and receipt observations |
| `task_continuation_v10.py` | `20e986e72c6aa2f6b03b4b7a86ee3fcd69c2ee6e2a56234d3cd1cd3ba6e7e682` | Actual Standard APPROVE gate, exact original Task input, completion record |
| `task_continuation_remote_v10.py` | `3abe5288be4f5d514af8bc2de4816b6753a27745262b9868406409aa24950f3a` | Native immutable-record checks, one-POST continuation, actual settlement observer |

The sources in `qualified-source` are untouched. `checked_publication` is called with a cloned globals dictionary whose `HOST` comes from the verified current transport. `checked_code` is called with its same-host predicate bound to that same verified transport. Their function bodies and other native evidence checks remain unchanged. No original module globals or historical state dictionaries are edited.

The code admission source changes only the marker name and artifact directory. The Task remote source changes two occurrences of its marker name and its artifact directory. Source replacements require exact anchor counts and fail if the qualified source changes. The post-settlement source removes one top-level acquisition of an active hold; it retains all shared transport/history checks and qualified reader definitions, then runs the original post-settlement observer, which validates actual immutable records, current view, ledger, index, candidate and terminal outcomes.

## Files and markers

Recommended location for this complete source package:

```text
/home/runner/work/_temp/sol-native-recovery/operator/review-task-r11/source
```

Keep new preparation bundles and successive readbacks in a private sibling directory with a distinct file name for every acquisition. The operator writes new files exclusively and never overwrites an existing output. Its own source manifest, all qualified dependencies and the separate shared source manifest are checked before use.

Native admission uses these new paths:

| Purpose | Path below the host root |
| --- | --- |
| Code artifacts | `operator/native-code-review-r11` |
| Code attempt/result marker | `operator/recovery-r11-code-review-admission.json` |
| Task artifacts | `operator/native-task-continuation-r11` |
| Task attempt/result marker | `operator/recovery-r11-task-continuation-admission.json` |

An exclusive, flushed and directory-synced attempted marker is created before the only POST. It survives exceptions and transport uncertainty. A later result update preserves the attempt history. No automatic retry, deletion of an attempted marker, or reuse of a retired V10 marker is provided.

## Inputs and six phases

The entry point is `review_task_r11.py`. Native admission and observation phases require Linux and the actual restored host. Preparations are pure construction from explicitly hashed observations; they do not access an API or execute the remote source they compose.

Every phase requires:

```text
--first-bundle PATH --first-bundle-sha256 SHA256
--native-state PATH --active-review PATH
--mapping PATH --mapping-sha256 SHA256
--shared-source PATH --shared-manifest-sha256 SHA256
--package-manifest-sha256 SHA256
--run ACTUAL_RUN --job ACTUAL_JOB --attempt ACTUAL_ATTEMPT
--workflow-source ACTUAL_SOURCE_COMMIT --branch ACTUAL_BRANCH
--out NEW_ABSOLUTE_PRIVATE_FILE
```

The original remote native files are under `operator/native-inputs-v10`; the original active pointer is `operator/active-review.json`. The explicit mapping bytes must equal the verified mapping embedded in the first-dispatch bundle. A CLI tuple cannot override them.

| Phase | Additional required inputs | Result |
| --- | --- | --- |
| `prepare-code` | `--held`, `--held-sha256`, `--publication`, `--publication-sha256` | Deterministic code preparation bundle with exact input/prompt/request and original files |
| `admit-code` | `--prepared`, `--prepared-sha256`, `--expected-head` | One native queued/resumed prompt or a preserved uncertain attempt |
| `observe-code` | `--prepared`, `--prepared-sha256` | Real native code lead, children, current C capture and receipt evidence |
| `prepare-task` | Code `--prepared`, `--prepared-sha256`, `--code-observation`, `--code-observation-sha256` | Deterministic same-Task continuation, only after actual idle Standard APPROVE |
| `admit-task` | Task `--prepared`, `--prepared-sha256`, `--expected-head` | One queued/resumed native Task-continuation prompt or a preserved uncertain attempt |
| `observe-task` | Task `--prepared`, `--prepared-sha256` | Actual native settlement status and complete record only when completion is observed |

For either admission, supply a fresh observed idle parent head. It must be at or after the saved held observation and greater than the old `7447` boundary. Code publication can occur without producing a native parent event, so equality with the saved held head is legitimate. Task admission additionally requires the head to be at or after the actual terminal code observation. The native guard checks the exact supplied head again, global active sessions, pending inputs, current custody ACK, original C6 evidence, actual held candidate and authenticated C before the POST. It does not infer a future head.

The code preparation retains the exact native request object:

```json
{
  "validationRecordID": "ACTUAL_EXISTING_VALID_EVENT",
  "workCard": "EXACT_ORIGINAL_CARD_TEXT",
  "reviewMethodVersion": "review-v1",
  "stage": "code",
  "profile": "code",
  "tier": "standard"
}
```

The qualified native tool derives the actual `review-v2/code/standard` method. The example above documents field names; the operator reads real values from the preserved inputs. It never substitutes these example strings.

The Task preparation reads the original native Task call from the held evidence, confirms it equals the exact first-dispatch bundle's six-field request, and adds only `task_id` with the observed logical Task ID. The logical ID must match the native Task and workflow bindings and differ from the execution child ID. The authorized prompt/seat/model hash and the retained grant must match. No second worker, new approval, new grant, changed plan, changed candidate or increased retry budget is constructed.

## Concrete operator command shape

The following is a template for the sole operator on the actual Linux host. Every `SOL_*` value comes from a real checked source or observation. It is not an instruction to execute before the shared and package guard jobs pass and the actual restoration is verified.

```bash
sol_root=/home/runner/work/_temp/sol-native-recovery
sol_script="$sol_root/operator/review-task-r11/source/review_task_r11.py"
sol_shared="$sol_root/operator/post-hold-r11/source"

sol_common=(
  --first-bundle "$SOL_FIRST_BUNDLE"
  --first-bundle-sha256 "$SOL_FIRST_BUNDLE_SHA256"
  --native-state "$sol_root/operator/native-inputs-v10/preparation-state.json"
  --active-review "$sol_root/operator/active-review.json"
  --mapping "$SOL_CURRENT_MAPPING"
  --mapping-sha256 "$SOL_CURRENT_MAPPING_SHA256"
  --shared-source "$sol_shared"
  --shared-manifest-sha256 20b12ba2b63231e1d1f6343bd18d1f0066101559581553fb3b32615fc1d6fd64
  --package-manifest-sha256 "$SOL_REVIEW_TASK_MANIFEST_SHA256"
  --run "$SOL_CURRENT_RUN" --job "$SOL_CURRENT_JOB" --attempt "$SOL_CURRENT_ATTEMPT"
  --workflow-source "$SOL_CURRENT_WORKFLOW_SOURCE" --branch "$SOL_CURRENT_BRANCH"
)

python "$sol_script" prepare-code "${sol_common[@]}" \
  --held "$SOL_FIRST_HELD" --held-sha256 "$SOL_FIRST_HELD_SHA256" \
  --publication "$SOL_C_PUBLICATION" --publication-sha256 "$SOL_C_PUBLICATION_SHA256" \
  --out "$SOL_CODE_PREPARATION"

python "$sol_script" admit-code "${sol_common[@]}" \
  --prepared "$SOL_CODE_PREPARATION" --prepared-sha256 "$SOL_CODE_PREPARATION_SHA256" \
  --expected-head "$SOL_FRESH_CODE_ADMISSION_HEAD" --out "$SOL_CODE_ADMISSION_READBACK"

python "$sol_script" observe-code "${sol_common[@]}" \
  --prepared "$SOL_CODE_PREPARATION" --prepared-sha256 "$SOL_CODE_PREPARATION_SHA256" \
  --out "$SOL_FRESH_CODE_OBSERVATION"

python "$sol_script" prepare-task "${sol_common[@]}" \
  --prepared "$SOL_CODE_PREPARATION" --prepared-sha256 "$SOL_CODE_PREPARATION_SHA256" \
  --code-observation "$SOL_TERMINAL_CODE_OBSERVATION" \
  --code-observation-sha256 "$SOL_TERMINAL_CODE_OBSERVATION_SHA256" \
  --out "$SOL_TASK_PREPARATION"

python "$sol_script" admit-task "${sol_common[@]}" \
  --prepared "$SOL_TASK_PREPARATION" --prepared-sha256 "$SOL_TASK_PREPARATION_SHA256" \
  --expected-head "$SOL_FRESH_TASK_ADMISSION_HEAD" --out "$SOL_TASK_ADMISSION_READBACK"

python "$sol_script" observe-task "${sol_common[@]}" \
  --prepared "$SOL_TASK_PREPARATION" --prepared-sha256 "$SOL_TASK_PREPARATION_SHA256" \
  --out "$SOL_FRESH_TASK_OBSERVATION"
```

The sole operator advances one phase at a time after reviewing the preceding output, not by running this whole block unattended. Preparation output reports its raw SHA256 for the next explicit input. Each observation needs a fresh output path. The current source package hash comes from its separately pinned source manifest. No code or Task admission occurs merely by preparing the bundle.

## Admission and uncertainty

Both native deliveries retain `{"prompt":{"text":"..."},"delivery":"queue","resume":true}` and use the original session's `/api/session/{id}/prompt` route. The protocol at the frozen runtime returns a `data` envelope containing the admitted input identity, original prompt, delivery and `admittedSeq`. The controller verifies HTTP 200/202, the actual session, nonempty input ID, exact prompt, `queue` delivery and a strictly later integer `admittedSeq` before reporting confirmed admission.

`nativeInputSubmitted: true` means that exact response contract was observed. `null` means the transport or response is uncertain and admission might have occurred. The attempted marker is authoritative evidence of the one attempted POST and must remain. A successful HTTP call or the older marker's `admitted` label alone does not prove that the controller's stricter response check passed. The private response envelope remains in the marker/readback for reconciliation.

An observation's `nativeInputSubmitted: false` describes that observation phase only. It does not deny a prior admission. An exception after admission can still leave an actual native review or Task running; do not restart the admission script to obtain a cleaner response.

After uncertainty, inspect the permanent marker and actual native input/events through the supported read-only path. `observe-code` can report whether the real code lead and receipts exist while the worker result remains held. `observe-task` uses the durable Task attempt marker and reads actual outcomes even after the arm advances. If a guard failed before a marker was created, preserve the failure evidence and establish from native state what, if anything, occurred before selecting a further action. This package does not perform automatic reconciliation writes.

## Acceptance and readback scope

`observe-code` preserves the complete native event and child/prompt readback privately. Its small printed summary includes actual receipt IDs, sequence, verdict, method, execution tier and whether each receipt matches the held artifact/C. The same-Task preparation is stricter than a textual `APPROVE`: it requires one matching actual code receipt, native method `review-v2/code/standard`, `hostRound.executionTier == standard`, the unchanged held evidence and authenticated C, actual idle state with zero pending inputs, and event order after the original hold. Conflicting, missing or mismatched receipts stop preparation.

`observe-task` preserves the original qualified observer. Completion requires all of the following actual observations together:

- Stable native DB/arm readback, no active sessions or pending input, unchanged candidate/index and original held reply.
- Exactly one matching Task call and successful outcome returning the original execution child; no additional worker turn or workflow rebound.
- Current arm state `complete` with the original attempt and zero retry budget.
- One matching native workflow disposition for the original held reply and expected position, with a complete outcome and no failing controls.
- Passed controls in the original declared order: `tui-typecheck`, `repo-guards`, `diagnostic-regression-judge`, `package-verification`, and `cold-review`.
- Exactly one native package-verification record bound to the original reply, target, expected position, actual code review and authenticated C digest.

Only then is `completeObserved` true and the qualified `completionRecord` included. Otherwise the actual status remains `in-progress` or `terminal-not-complete`; it is not converted into success. The judge evidence is the actual native checklist ledger with its `graded_by`/`oracle` fields. No provider receipt is invented. The observer explicitly retains `ledgerCryptographicVerification: not-performed-no-secret-key-read`; native execution remains responsible for its own workflow authority.

## Qualification of this transport source

Run only in the separate real Actions Linux operator job:

```bash
python -m unittest discover -s code-continuation-source -p 'test_review_task_r11.py' -v
```

The twelve tests cover the source pins, tampered preparation bytes/paths, exact admitted source substitutions, exclusive marker ordering, unchanged Task native guards, post-settlement active-hold acquisition removal, clone isolation between current host and historical evidence, required Standard APPROVE, exact original Task plus only `task_id`, native response/uncertainty semantics, and mandatory host/proof arguments. Their synthetic fixtures are unit-test data, not evidence of a real native review or execution. They make no network request and do not execute C7, C, product tests, the native runtime, or the composed native operation source.

This package does not read, refresh or update provider credentials. A provider update uses the separately reviewed credential operator and the supported owner CLI refresh flow. Credential work and its current expiry are independent prerequisites, not assumptions embedded in this source.
