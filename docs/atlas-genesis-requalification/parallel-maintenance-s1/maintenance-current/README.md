# Current-unit maintenance invocation

`current-unit-controls.ts` records bounded operations against the **actual admitted ten-entry candidate** supplied by the coordinator. It uses the frozen R product APIs and the real filesystem/Git observer. It creates no judge decisions, semantic evidence, initial admission, finalization, target admission, projection or production activation.

The file is ready for coordinator review and Linux CI; it has **not been executed or typechecked locally**. Only TypeScript syntax parsing was performed during authoring. It must be copied into the unpacked R runtime at `modules/atlas/packages/adapter-io/test/current-unit-controls.ts`. The execution-tree identity is checked before and after operations; this control file stays outside `src`/`dist/src`.

## Required preparation

The coordinator must first provide real current documentary decisions, native preparation, an exact evaluation binding, initialization and successful native admission. The input configuration binds their actual bytes and returned identities. No placeholders are executable evidence.

Run only in a fresh Linux Actions restoration at these exact portable roots:

- Source: `/tmp/genesis-current-unit-0aad3fcda615/source`.
- Admitted baseline: `/tmp/genesis-current-unit-0aad3fcda615/baseline`.
- Private target: `/tmp/genesis-current-unit-0aad3fcda615/target`, which must not exist yet.

The baseline is a **disposable CI restoration**, not the original accepted local store. The native descriptor must have been created for this live root/device/inode by the actual initializer. The ordinary policy and evaluation policy must already be complete and correctly bound. Existing counters must be retained. The invoker never resets counters and cannot make a copied invalid host descriptor valid.

Configuration schema (fill every identity/hash from actual coordinator evidence):

```json
{
  "schema": "genesis.current-unit-control-input/v1",
  "baseline_is_disposable_ci_restoration": true,
  "prepared": {"path": "/absolute/actual-prepared.json", "sha256": "ACTUAL_SHA256"},
  "admission": {"path": "/absolute/native-admission-stdout.json", "sha256": "ACTUAL_SHA256"},
  "case_plan": {"path": "/absolute/maintenance-case-plan.json", "sha256": "85f520672c7bf59e25f9dea010d4a4bb0cbd141db20056a73206c10059747d32"},
  "expected_inputs": {"path": "/absolute/maintenance-expected-inputs.json", "sha256": "69be4c6d7c518843f75b1c5b61a8bdc215e76500fde51ed1c7dc9935d9d3948f"},
  "baseline_root": "/tmp/genesis-current-unit-0aad3fcda615/baseline",
  "target_root": "/tmp/genesis-current-unit-0aad3fcda615/target",
  "output": "/absolute/fresh-results/current-unit-controls",
  "candidate_id": "ACTUAL_NATIVE_CANDIDATE",
  "manifest": "ACTUAL_ADMISSION_OWNERSHIP",
  "generation": "ACTUAL_ADMITTED_GENERATION",
  "target_generation": "NEW_OPERATOR_SELECTED_GENERATION",
  "readme_original_sha256": "ACTUAL_SHA256_OF_BASELINE_SDK_README",
  "omitted_input_key": "file:genesis-stage2/domains/request-original.md"
}
```

Freeze the completed configuration SHA before invoking it. From `modules/atlas` in the unchanged unpacked runtime:

```bash
ATLAS_ACTOR=/root \
GENESIS_CURRENT_CONFIG_SHA256="$FROZEN_CURRENT_CONFIG_SHA256" \
"$GENESIS_RUNTIME/bin/bun" packages/adapter-io/test/current-unit-controls.ts "$GENESIS_CONTROL_CONFIG"
```

`GITHUB_ACTIONS=true` and Linux are mandatory. Run the package's normal `bun run typecheck` in CI. Preserve the full output directory and private target CAS/files regardless of invocation exit code. Do not rerun a completed invocation with an empty old budget ledger; the coordinator must reconcile every attempt and any restart first.

## What it records

| Control | Exact operation and evidence |
| --- | --- |
| M0 | A governed baseline Domains read and an unchanged V2 preparation returning reuse with zero recipe calls. |
| M1 | Append one LF byte to the isolated target SDK README. Literal expected affected keys are SDK, surface and Domains; literal expected calls are SDK and surface. The script checks unchanged complete result IDs, unchanged Domain input identity, one changed source observation and zero new semantic-evidence requests. |
| M2 | Remove the actual SDK dependency from Domains' recipe registry. The real V2 path must reject it before recipes execute. |
| M3 | Remove the frozen real Domains producer-request input from both registry lists while the accepted receipt retains it. Its non-membership-covered identity is verified against the independent expected-input record. |
| M4 | Substitute an actual symlink for the target README. The real observer must report unavailable and the V2 operation must HOLD before recipe calls. The original bytes are restored. |
| M5-v1 | Preserve and observe the original frozen expectation, including independent and historical reads inside a source-drifted candidate. This is recorded without silently changing the expectation. |
| M5 additional | Separately observe a valid baseline while the distinct target is changed; separately read a labelled historical result after the baseline checkpoint is restored. These do not replace M5-v1 or establish stale-history acceptance. |
| M6 preparation only | Verify that the staged target has only CAS state and preserve actual `target-update.json`/`target-prepared.json`. New exact decisions and native target admission remain subsequent work. |
| M7 | Governed wrong-scope refusal, a missing real required CAS artifact, mismatched generation policy, corruption of every projection generation/fallback, and a restored checkpoint read. Every destructive negative is confined to the disposable CI restoration and restored in `finally`. |

All consumer reads use `composeRuntime(...).ownership.read` after `loadEvaluationAccess`; no raw knowledge reader substitutes for the governed door. Cases use the frozen `MAINT-*` IDs and their cumulative budgets of two indexes, three reads and 100,000 body bytes. The invoker uses at most three reads per case and records host-rejected attempts separately from charged calls. No D10 model trial runs here.

### The M5 contract distinction

Read-only source inspection found that R's `evaluation-manifest-binding.ts` validates **all candidate observations** before any selected current or historical read. The preserved admission contract explicitly requires all required entries/current inputs to be checked. Consequently, one stale input is expected to withhold all reads within that exact evaluation candidate. The frozen M5-v1 expectation of a same-candidate independent Session read is not silently relabelled PASS.

The script records every actual response and reports `NOT_MET_RECONCILIATION_REQUIRED` if M5-v1 is unmet. The additional observations have separate identities and narrower claims: the **distinct, valid baseline materialization** remains usable while its private target differs, and historical labeling is observed only on a compatible restored checkpoint. The coordinator and the same judge pair reconcile the original AC-09 “independent valid scope” obligation. This invoker does not declare a runtime bug or amend that obligation.

## Recipe and completion limits

The registry is a frozen, bounded reuse adapter for this one-LF control. It verifies the original declared recipe identity and every other captured observation, then returns the exact existing body and result decorations. It does not run the original model producer, manufacture a new semantic opinion or claim a general interpreter for source changes. Its own control bytes must be pinned by the CI commit alongside the frozen input configuration. The permitted semantic reuse must remain within the coordinator's reviewed narrow scope.

Original baseline files are hashed before and after, excluding the explicitly mutable evaluation policy and cumulative budget files; the original policy is restored, and budget snapshots remain available. Baseline CAS/projection/source bytes must be identical. Private target objects are separate. No previous closed candidate, 40-call history or 21-call correction ledger is touched.

Exit code zero means **operation collection completed with no unexpected control failure**, not maintenance acceptance. M5 reconciliation and the unexecuted part of M6 remain explicit. A control mismatch outside M5 sets exit code 2; an invocation/input exception sets exit code 1. Raw results, partial results and fatal error evidence are retained when available. No aggregate PASS, concurrent reader/writer experiment, durable-process recovery, target consumption, global acceptance or activation is claimed by this file.
