# Candidate qualification transport r11

This is a source-only owner adapter for the actual future V10 held candidate. It preserves the qualified candidate diagnostic, hosted gates, official test:ci verifier, protected receipt capture and signing semantics. It does not create a plan, approval, grant, code verdict, Task input or Session event.

## Preserved sources and changes

The three files in `qualified/` are byte-exact copies from `native-helpers-v10-held-private-index-r1`:

| File | SHA-256 |
|---|---|
| candidate-c-v10.py | b76b04f5f1ebbaef458fbfce2af47b7ed2c9369a42e3eda252f9d87787a478dd |
| candidate_c_v10.py | d2e428206d1e4665e2598dd67b6ba55f10d43528ccfc44793aef34bc9bdfe6cd |
| candidate_c_remote.py | 418e04a7855e1c07ec5d4deef72dcf43c49dd92018a577c190a22924775cc3a6 |

The new owner changes transport and provenance only. It requires the actual current run/job/attempt/workflow source/branch, the actual candidate tree and held-observation digest, a pinned current map, the first-dispatch preparation bundle and the separately reviewed post-hold source package.

The original preparation state keeps source host 46811122274/143221740085/1 and runtime 541ca9da4779a96a11eb6e0df36ec3c9aaf14127. The shared bridge derives VALID from the exact preserved active-review pointer without rewriting those source receipts. Current host identity is checked separately against the verified r11 mapping. The original card, intent, plan/context/C6 and authorization remain original evidence.

The original signing function is preserved except that its request-host comparison uses `args.current_host`, the verified four-field tuple {runID,jobID,attempt,runtimeRevision}. It must not use the five-field execution tuple in that location, because the unchanged remote C body emits the four-field form. Owner authentication, independent retained PASS evidence, exact three checks/five cases, public/private signer matching and the Ed25519 signing flow remain unchanged.

## Shared post-hold dependency

Provide the frozen `post-hold-source` package and its actual `source-manifest.json` SHA-256. The initial reviewed dependency is:

- Manifest: `20b12ba2b63231e1d1f6343bd18d1f0066101559581553fb3b32615fc1d6fd64`
- Bridge `r11_later_transport.py`: `36dd4812a15a060187f61b9ac11aea73fab2d5672c27f18a64a69223b055b765`

The owner verifies every dependency file before importing the bridge. Its API is `validate_package`, `load_context(first_bundle_path, first_bundle_sha256, native_state_path, active_review_path)`, `checked_held(raw, ctx)`, `transport_payload(ctx)` and `remote_prefix(ctx, held, require_no_code_review=True)`.

The shared source must already be installed at the bridge's fixed remote path `ROOT/operator/post-hold-r11/source`; historical map copies require mode0400. Installation is a separate root operation. The explicit local `--mapping` bytes must equal the map embedded in the first-dispatch bundle and its SHA/length. The embedded map descriptor's remote path remains distinct from the local source path.

The prefix validates the actual current bootstrap/map/helper/custody and preserved history, and uses the qualified H3 private-index reader after Task. It does not apply the predispatch raw-index pin to a later Task's legitimate live index. No global Git auto-refresh change is made by this package.

## Linux Actions qualification

The author executed no tests locally or on the Mac. Root must qualify this package in Linux GitHub Actions, in the separately selected operator validation workflow:

```sh
python3 script/sol-transport-r11/qualification/test-qualification-transport-r11.py -v
```

The 17 synthetic cases cover exact current tuple/source/branch, explicit map identity, real held candidate binding, immutable remote/config source hashes, unmodified owner-auth/signing logic, framing, exact named-case parsing, evidence preservation and no operational side effects on import. The tests reject local/Mac execution. No real remote operation is used by the tests.

## Invocation

Use a new private qualification output directory directly under the r11 recovery area, then reuse that same directory for the successive explicit phases. It must be separate from both source packages. Every source/proof digest is actual, not predicted.

```sh
python3 candidate-c-r11.py PHASE \
  --source-manifest-sha256 QUALIFICATION_PACKAGE_SHA256 \
  --post-hold-directory POST_HOLD_SOURCE \
  --post-hold-manifest-sha256 POST_HOLD_PACKAGE_SHA256 \
  --first-bundle FIRST_DISPATCH_BUNDLE \
  --first-bundle-sha256 FIRST_DISPATCH_BUNDLE_SHA256 \
  --mapping CURRENT_MAP --mapping-sha256 CURRENT_MAP_SHA256 \
  --native-state ORIGINAL_NATIVE_INPUTS/preparation-state.json \
  --active-review ORIGINAL_NATIVE_INPUTS/active-review.json \
  --held ACTUAL_HELD_OBSERVATION --held-sha256 ACTUAL_HELD_SHA256 \
  --candidate-tree ACTUAL_RESULT_TREE \
  --run ACTUAL_RUN --job ACTUAL_JOB --attempt ACTUAL_ATTEMPT \
  --workflow-source ACTUAL_WORKFLOW_COMMIT --branch sol-v10-transport \
  --out NEW_PRIVATE_QUALIFICATION_OUTPUT
```

The optional SSH helper argument retains the original fixed ratified helper path and requires SHA-256 `6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2`. No branch, host tuple or candidate defaults exist.

## Phases and authority

| Phase | Existing qualified behavior |
|---|---|
| attest | Re-observes the actual strict hold; creates a detached diagnostic commit/worktree with exactly the held tree and original base; checks frozen five-case test bytes; runs the qualified diagnostic. |
| gates | Requires retained diagnostic PASS, then runs the actual qualified lint and typecheck commands on that same attested candidate in the current official Linux campaign. |
| official | Uses the existing owner credential and original `bun run test:ci tui test/util/error.test.ts --os linux --runner bun` uploader. This phase publishes the official test snapshot and may take time; it is an explicit root operation. |
| official-readback | Reconciles an actual already-submitted official run. Requires `--official-run`, `--official-job`, `--official-attempt`; does not silently resubmit. |
| publish | Re-verifies diagnostic/gates/official evidence, requests an exact bound signature from the existing owner key, installs the protected signed envelope and calls the runtime's authenticated verifier. |

The official verifier requires successful completed push workflow `.github/workflows/test-ci.yml`, the exact Linux job and attempt, all five independent named cases with zero failures/skips/todos, and full held-tree checkout equality except the sole generated `.ci-run.json`. Hosted gates report real command outcomes in the still-active campaign; they do not claim that campaign itself has completed.

No PASS is manufactured and no source test is changed. A diagnostic or CI failure remains FAIL; the adapter never bypasses it. The existing private signer stays on the owner Mac; owner GitHub authentication travels only through framed stdin. Receipts, attempts, raw transport stdout and stderr are preserved privately. Existing evidence is never overwritten with different content; uncertain operations require reconciliation.

The remote evidence namespace remains `ROOT/operator/candidate-c-v10/<actual-new-hold-challenge>`, as in the exact qualified body. The genuine new native hold supplies that challenge. Historical failed candidate evidence retains its original namespace and bytes.

After authenticated candidate C publication, code-review admission and later Task continuation are separate root-operated adapters maintained by c7. Candidate C publication itself creates no native Session event or code-review verdict.
