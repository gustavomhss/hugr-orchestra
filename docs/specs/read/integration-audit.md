# Read integration qualification audit

This ledger records the original epic run, focused follow-ups, and actual baseline reproductions. It does not replace a failed full-suite result with a claim of success. Pending work is identified explicitly. Model pilot evidence belongs in [evaluation/README.md](evaluation/README.md); the deterministic runner tests below are not evidence of model task quality.

## Status at this revision

The original epic attempt [47144338687 / 1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/attempts/1) is complete with conclusion **failure**. Its 100 jobs comprise **74 successful, 21 failed, 4 cancelled, and 1 skipped**. Two later, individually authorized job retries are recorded separately below: the Cassandra shard failed again, while the CLI lock-count case passed on its one retry. An isolated Cassandra baseline check passed, so that failure is **not proven pre-existing**. The focus/agent-picker follow-up uses the independently qualified upstream correction described below; qualification of the combined read integration remains a separate claim.

The read inspection DOM tests are green on Linux and Windows after the public export correction. The whole repository TypeScript check passed 31 of 31 tasks. The module-boundary checker still exits with the same three independently reproduced baseline violations; this is parity evidence, not a waived or green boundary gate. The final Git root, evaluator, and corrected Omni fixture tests and Core typechecks pass on both platforms in [47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925); cleanup also passed.

## Source provenance

| Purpose | Immutable source and execution |
| --- | --- |
| Baseline | [b2437db1424a31351863ceda6c2920119cd4ab83](https://github.com/gustavomhss/hugr-orchestra/commit/b2437db1424a31351863ceda6c2920119cd4ab83); tree `02763d86712752ceeddf5173f119d12f56441505`. A complete baseline suite was not run by this audit. |
| Original epic product | [baa920be35a79482eeaa23bb3048ebbd57a35664](https://github.com/gustavomhss/hugr-orchestra/commit/baa920be35a79482eeaa23bb3048ebbd57a35664); tree `7b1598b4a83d1073070b203ed135559e80f3b15d`. |
| Original Actions checkout | Synthetic PR merge [6a233ac2ab19fd1f10758fef5c5f34043d743e2b](https://github.com/gustavomhss/hugr-orchestra/commit/6a233ac2ab19fd1f10758fef5c5f34043d743e2b), whose parents are exactly the baseline and epic product above. Its tree equals the epic product tree, so the checkout adds no other product changes. |
| First portability follow-up | Product [394ac51a3706b31296f1515556f9bf2f5b04133f](https://github.com/gustavomhss/hugr-orchestra/commit/394ac51a3706b31296f1515556f9bf2f5b04133f); CI snapshot `cc8a8e3eab686e76d621546281e097bebda6af35`; run [47152637250](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250). |
| Typecheck, evaluator, Lean, Omni, and boundary comparison | Product [443d007b85cac6e3cd3313f480f2d13f7a11a8a3](https://github.com/gustavomhss/hugr-orchestra/commit/443d007b85cac6e3cd3313f480f2d13f7a11a8a3); CI snapshot `be05b40dfd1b5d318cf85177ff1c3a12a99ae26f`; run [47153315141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141). |
| Linux inspection follow-up | Same product `443d007b85cac6e3cd3313f480f2d13f7a11a8a3`; CI snapshot `9ec14102ab20d74b8dd1ea33bf3f87ad9f5770a4`; run [47153439016](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153439016). |
| Windows inspection follow-up | Product [08c01dd3ffd1ada0f4b92a5f5c401daa75f227d2](https://github.com/gustavomhss/hugr-orchestra/commit/08c01dd3ffd1ada0f4b92a5f5c401daa75f227d2), with the same inspection UI; CI snapshot `5a0b57a4d4bc853fe607dfc441057d54f846a06e`; run [47154070652](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47154070652). |
| Final read portability follow-up | Product [5c5de69ba3f5950690afb4e805fc6dfae99b6d54](https://github.com/gustavomhss/hugr-orchestra/commit/5c5de69ba3f5950690afb4e805fc6dfae99b6d54); CI snapshot `f96c43006cd355f3824ab613bb0a1909c2869823`; run [47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925). Each platform passed 59 tests and core typecheck; Windows recorded 2999 assertions and Linux 2998. Cleanup also passed. |
| Executed workflow-authoring baseline | Product `b2437db1424a31351863ceda6c2920119cd4ab83`; CI snapshot `329ce73cd49edff932f5d33b11a6ff530c2fc2b9`, tree `0f58cc72813fc03502abc686c242f22ab88eb9a7`. The only added file is `.ci-run.json`; no runtime, test, or runner source changed. Run [47153124544](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153124544). |

## Original epic attempt: failed and cancelled jobs

These are the original attempt's observations. A later focused passing run closes only the checks it actually executes. Repeated appearances of one cause are identified together in the closure sections.

| Lane and original job | Observed result | Classification or follow-up |
| --- | --- | --- |
| Linux core 4/17, [144390558196](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390558196) | `OMNI_MUTATION_TARGET` for `omni-desktop-smoke.yml: "permissions:"`. | Ambiguous test mutation target; corrected fixture passes the final Linux and Windows gates. |
| Linux core 8/17, [144390556326](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556326) | `lean-items.test.ts:59` surfaces core TS2345 at `script/read-evaluation.ts:114`. | Corrected type boundary; whole-repository typecheck closure below. |
| Linux core 9/17, [144390556307](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556307) | `tool-safety-p1.test.ts:67` expects an old aggregate reader shape/crop. | Acquisition assertion updated; credential denial cases preserved and passed in portability follow-up. |
| Linux core 10/17, [144390556493](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556493) | `lean-processor.test.ts:199` surfaces the same TS2345. | Same typecheck closure. |
| Linux core 13/17, [144390556659](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556659) | Owned Cassandra parser case in `tool-safety-loopback.test.ts`: TCP sandbox readiness times out after 5002 ms, with zero ready-prefix and stderr bytes. | Same readiness failure on one exact job retry; isolated baseline case passes. Cause remains unclassified; see scope comparison below. |
| Linux core 14/17, [144390556509](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556509) | `lean-v2-projection.test.ts:128` cannot find the old recall suffix. | Pinned vendor spelling and exact assertion correction verified below. |
| Windows core 3/16, [144390556905](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556905) | Immutable Git navigation rejects an actual repository at `read-format-git.ts:51`. | New Git adapter root identity defect. First spelling fix was insufficient; native Git root proof passes the final Linux and Windows gates. |
| Windows core 5/16, [144390561510](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390561510) | Lean suffix failure plus `tool-read-acquisition.test.ts` creating illegal Windows filename `a\nname.txt`. | Lean assertion corrected; acquisition fixture portability follow-up below. |
| Windows core 8/16, [144390562052](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390562052) | Oracle test at `tool-read-evaluation.test.ts:192` expects a revision violation but gets a source violation. | POSIX-only fixture root replaced with a native absolute path; oracle validation retained. |
| Windows core 10/16, [144390562358](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390562358) | Same ambiguous Omni mutation target. | Same fixture correction. |
| Windows core 13/16, [144390563618](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390563618) | Old core TS2345 and old safety acquisition assertion. | Same typecheck and safety closures. |
| Windows core 15/16, [144390567801](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390567801) | `lean-items.test.ts` surfaces old core TS2345. | Same typecheck closure. |
| Linux app browser 1/3, [144390567869](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390567869) | `lean-types.test.ts` combined check fails on old core TS2345. All six read-inspection DOM tests pass. | No failed inspection assertion; focused Linux and Windows UI closures below. |
| Linux app browser 2/3, [144390567896](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390567896) | Two `workflow-authoring.test.ts` assertions expect unnormalized template/copy coordinates. | Exact two failures reproduced on the baseline, below. |
| Windows app browser 2/3, [144390579022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390579022) | Same two workflow assertions; native CLI Lean proof also raises `TimeoutError` after 194.4 seconds. | Coordinate failures have executed baseline proof. Native timeout remains unclassified; installed payload verification and six Omni spawns completed before timeout. |
| Linux CLI/server/clients, [144390569760](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390569760) | `apps/cli/test/daemon-password.test.ts:154` expects one exclusive SQLite lock file and receives five. | Fresh CLI execution passes on its one exact job retry. Original failure retained; a shared lock-directory fixture assumption is a static hypothesis, not proven cause. |
| Linux gates/relay, [144390577411](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390577411) | Boundary checker reports five new R5 imports: two read-inspection imports and three Lean native-product imports. | Own two imports corrected; actual baseline/current parity proves the remaining three. Strict checker remains nonzero. |
| E2E Linux 3/9, [144389519798](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519798) | Agent editor has two columns instead of one at 390/195 CSS pixels and native 200% zoom; then a pending-save workflow case exhausts the 12-minute step. | Agent-picker layout has a qualified upstream correction below. The pending-save workflow failure remains unclassified. |
| E2E Linux 4/9, [144389519736](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519736) | `visual-adversarial.spec.ts:58`: compact navigation renders the destination but leaves focus outside `.agent-screen`. | Captured artifact confirms focus loss. New upstream PR #1851 has a passing focused Chromium receipt; old-job retry deferred for integrated qualification. |
| E2E Linux 7/9, [144389519793](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519793) | `workflow-unsaved.spec.ts:52`: Instructions textbox missing after reload; 86 other tests pass. | Baseline execution/retry unresolved. |
| E2E Linux 9/9, [144389519898](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519898) | Several workflow-lifetime cases cannot open node details, the child Test hook dialog stays open, and a separate session review-state regression misses the Beta heading; step times out. | Baseline execution/retry unresolved. |
| Windows app browser 1/3, [144390578760](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390578760) — cancelled | Dependency installation cannot initially resolve `@happy-dom/global-registrator@20.12.0`; install retry consumes the job budget before tests start. | No inspection test result from this job. Focused Windows inspection subsequently passes. |
| Windows Maestro 2/14, [144390585557](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390585557) — cancelled | Unit tests had started and were still emitting governance/location activity when cancelled; no final suite result. | Incomplete qualification, not a passing or proven baseline lane. |
| Windows Maestro 13/14, [144390592969](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390592969) — cancelled | Tests ran for approximately 106 seconds after setup, then the job was cancelled at approximately ten minutes elapsed. Last active file: `packages/maestro/test/lucy-history-boundaries.test.ts`, after the H05 graft-state history check passed. No failed assertion appears in the log. | Incomplete qualification; no final suite count or baseline proof. |
| Windows Script, [144390591261](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390591261) — cancelled | Bun setup took 9 minutes 3 seconds. Turbo then selected `@orchestra/script` but emitted no test result before cancellation, approximately 15 minutes after the job began. No failed assertion appears in the log. | Incomplete qualification; no test count or baseline proof. |

Ancillary run [47144338509](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338509) is `.github/workflows/typecheck.yml`, despite its display name being the PR title. Job [144388112020](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338509/job/144388112020) failed on the same evaluator TS2345; it was not a PR-title validation failure.

## Executed baseline evidence

### Workflow-authoring coordinates

Run [47153124544](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153124544), test job [144419753964](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153124544/job/144419753964), executed only `packages/app-shell/test-browser/orchestra/workflow-authoring.test.ts` on the baseline through the existing Solid/Happy DOM browser path: **32 passed, 2 failed, 34 total**.

The failures exactly match the epic run:

- Line 154: saved template fields include normalized positions such as `[240,132]` instead of `[100,0]`, and normalized fields including `tags: []`.
- Line 370: copying the local flow sends `[96,132]` instead of the assertion's `[7,7]`.

The source test blob `6d042f2244304f0d6183af9c89be6dc2057742de` is identical in baseline and epic, but the executed reproduction—not that equality alone—is the evidence that these two failures predate this integration. Cleanup job [144420620349](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153124544/job/144420620349) succeeded. Omni nonce `781920de23afb0587d085542dd63e9d5` is explicitly not applicable: no declaring test, no Omni spawn, and no delegated spawn.

### Module-boundary parity

Follow-up job [144420439959](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141/job/144420439959) ran the unchanged checker against the baseline worktree and the current source. Its `READ_BOUNDARY_COMPARISON` receipt reports:

```json
{"baselineExit":1,"currentExit":1,"added":[],"comparable":true}
```

Both sides identify exactly these three R5 imports in `packages/app-shell/test-browser/lean-native-product.test.ts`:

| Imported private path | Reason |
| --- | --- |
| `../../../apps/cli/script/distribution-npm` | Relative import leaves `packages/app-shell`. |
| `../../../apps/cli/script/distribution-payload` | Relative import leaves `packages/app-shell`. |
| `../../../apps/cli/test/fixture/distribution-host` | Relative import leaves `packages/app-shell`. |

The read-inspection violations no longer occur. The CLI package has no supported public export for these three helpers; no public CLI APIs, concealed dynamic imports, dependency edges, ledger entries, or waivers were introduced to make this unrelated baseline condition disappear. **The strict boundary command still exits 1.**

## Focused closure mapping

### Evaluator types and whole-repository TypeScript

The evaluator passed an unknown request body into a helper requiring a record. Its corrected boundary accepts unknown input and validates before inspecting tool fields. The original error is retained in the failed receipts above.

At product `443d007b85cac6e3cd3313f480f2d13f7a11a8a3`, follow-up [47153315141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141) completed **31 successful TypeScript tasks out of 31**. This is a whole-repository typecheck result, not a claim that all runtime tests passed.

The same test job ran 45 tests across five files: **44 passed, 1 failed, 499 assertions**. All twelve evaluator cases and the Lean cases passed. The only remaining failed test was the still-ambiguous Omni mutation target. Its positive control passed with nonce `313be5dd9ddeede7e295f314acfd96cc`, three Omni spawns, zero delegated spawns.

### Lean recall spelling

The repository pins `hugr-lean` commit `aa1535d9d9252cf19b90f9cbe98af98431987ef9`; its recovery line says `[full output: hugr-lean recall <id>]`. The Orchestra fixture expected `lean recall` instead. Commit [8b5fe19113111891de03dfa9867c5946e64f032f](https://github.com/gustavomhss/hugr-orchestra/commit/8b5fe19113111891de03dfa9867c5946e64f032f) updates that exact assertion while retaining byte-exact original retrieval and telemetry assertions. Its Linux closure is the passing Lean cases in [47153315141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141).

### Omni mutation fixture

The desktop-smoke workflow contains both root and job-level `permissions:` mappings. The fixture's uniqueness guard correctly refused a bare substring target.

The first attempted repair, `c4aa890e861698f7262374fd30c9a6254f50d1dd`, modified `sidecarWorkflow` targets, but the failing file is bound to `activityWorkflow`; that attempt did not fix the observed failure. The failed follow-up above preserves this fact.

Commit [2137c80c34a03028ac3632124807ae04bb0bac89](https://github.com/gustavomhss/hugr-orchestra/commit/2137c80c34a03028ac3632124807ae04bb0bac89) repairs the actual activity targets with column-zero, newline-delimited `permissions:` matches and reverts the unnecessary sidecar edits. The final diff from the baseline changes only the two intended fixture lines. The exact-match uniqueness guard and expected failure assertions remain. The exact mutation test passes in final Linux job [144430723005](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925/job/144430723005) and Windows job [144430723452](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925/job/144430723452).

### Read portability and raw-secret scanning

Run [47152637250](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250) used product `394ac51a3706b31296f1515556f9bf2f5b04133f` and snapshot `cc8a8e3eab686e76d621546281e097bebda6af35`.

| Platform | Job | Result |
| --- | --- | --- |
| Linux | [144417982446](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250/job/144417982446) | 49 tests passed, 2999 assertions; core typecheck passed. |
| Windows | [144417981914](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250/job/144417981914) | 46 passed, 1 skipped, 2 failed, 2972 assertions across five files; core typecheck passed. |
| Cleanup | [144421348984](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250/job/144421348984) | Succeeded. |

The Windows failures were the component Git-root comparison and acquisition fixture expectations. Actual read-leaf Git cases and both raw-credential denial cases passed. Windows Omni nonce `e96273e561723fc1caaf4dfada248c17` passed: four declaring tests, 50 Omni spawns, zero delegated spawns.

The obsolete safety control assertion was replaced with complete reconstruction and a per-fragment bound; both original raw-credential denial placements remain. The directory fixture preserves newline quoting on platforms that support that filename and uses a legal Unicode/space name on Windows. Fixture expectations must follow the reader's actual quoting and canonical-path contract.

The first Git repair used native `path.relative`, which was insufficient in the observed Windows component test. Commit [72e1d156bee3c96f318e3df68253fbcb4b0d368e](https://github.com/gustavomhss/hugr-orchestra/commit/72e1d156bee3c96f318e3df68253fbcb4b0d368e) instead asks Git to prove that its current directory is the exact worktree root or bare repository root, and rechecks the canonical source after that query. Actual bare, nested, and metadata-directory cases accompany the existing Windows alternate-spelling case. The native-root correction passes final Linux job [144430723005](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925/job/144430723005) and Windows job [144430723452](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925/job/144430723452), including the actual Git acquisition and read-leaf cases.

### Evaluator fixture portability

Commit [9bb6e729222887dc8f511e06bddede3dbc9581bf](https://github.com/gustavomhss/hugr-orchestra/commit/9bb6e729222887dc8f511e06bddede3dbc9581bf) changes only the evaluator test's fixture root and canonical path to native absolute paths. It preserves the oracle's independent source, revision, and claimed-delivery validation. The Linux evaluator cases are green in [47153315141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141); the final Windows evaluator cases also pass in [47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925).

### Final read qualification on Linux and Windows

At product `5c5de69ba3f5950690afb4e805fc6dfae99b6d54`, snapshot `f96c43006cd355f3824ab613bb0a1909c2869823`, run [47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925) passed the requested tests and whole-Core typecheck on both platforms:

| Platform | Job | Tests and assertions | Omni positive control |
| --- | --- | --- | --- |
| Linux | [144430723005](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925/job/144430723005) | 59 passed, 0 failed, 2998 assertions; Core typecheck passed. | Nonce `6f91474e5131d6831691ecf2ce06ab87`; five declaring tests, 93 Omni spawns, zero delegated; passed. |
| Windows | [144430723452](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925/job/144430723452) | 59 passed, 0 failed, 2999 assertions; Core typecheck passed. | Nonce `24f0eba8172baaae4d681501c3d0a1b2`; five declaring tests, 100 Omni spawns, zero delegated; passed. |

The exact files are `tool-read-formats.test.ts`, `tool-read-format-output.test.ts`, `tool-read-acquisition.test.ts`, `test-omni-control.test.ts`, and `tool-read-evaluation.test.ts`. They close the native Git-root, portable directory fixture, exact activity-mutation target, and evaluator-oracle fixture failures. Evaluator assertions also cover probe staging, natural grep evidence, independently reconstructed compact deltas, and the read-specific revocation/compaction lifecycle.

Cleanup job [144439667852](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925/job/144439667852) succeeded; the overall focused run is **successful**. This focused result does not close unrelated full-suite failures.

## Inspection UI after the boundary correction

Commit [9784a15aaed0ce8cf72342a4b108db3a616fe8d1](https://github.com/gustavomhss/hugr-orchestra/commit/9784a15aaed0ce8cf72342a4b108db3a616fe8d1) routes the grouped component through its existing `@orchestra/session-ui/message-part` export and adds one explicit `@orchestra/session-ui/read-inspection-card` export. It changes no rendering behavior or test assertions.

| Platform | Source / snapshot | Test and cleanup jobs | Result |
| --- | --- | --- | --- |
| Linux | Product `443d007b85cac6e3cd3313f480f2d13f7a11a8a3`; snapshot `9ec14102ab20d74b8dd1ea33bf3f87ad9f5770a4` | [144420873069](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153439016/job/144420873069); cleanup [144422458365](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153439016/job/144422458365) | 6 passed, 0 failed, 42 assertions; cleanup succeeded. |
| Windows | Product `08c01dd3ffd1ada0f4b92a5f5c401daa75f227d2`; snapshot `5a0b57a4d4bc853fe607dfc441057d54f846a06e` | [144423163041](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47154070652/job/144423163041); cleanup [144427429664](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47154070652/job/144427429664) | 6 passed, 0 failed, 42 assertions; cleanup succeeded. |

The real registered read renderer, reachable grouped disclosure, loading/failure/expiry/conflict replacement, acquired-versus-visible rendering coordinates, closed-state lazy access, and 10,000-anchor omission behavior all run through Solid and Happy DOM. These are not real-model memory tests and do not prove pixels or keyboard behavior in Chromium. The UI jobs explicitly report Omni as not applicable, with no spawns (Linux nonce `8e4c64df624f7b5fccbfcaad9e7482a2`; Windows `c47d600ffab5142d67ea4638ca489ded`).

The original full run also passed all six inspection cases in Linux app browser 1/3. Linux app browser 3/3, [144390567959](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390567959), passed 311 tests including the descriptive production-renderer benchmark:

| Full-run Happy DOM measurement | Samples | Median | p95 |
| --- | --- | --- | --- |
| Closed | 20 | 1.5152875 ms | 2.446507 ms |
| Open | 20 | 3.2547315 ms | 4.281521 ms |

These are descriptive samples, not a timing acceptance threshold or a controlled cross-run comparison. [wp06-evidence.md](wp06-evidence.md) retains the original before/after component measurements and their limits.

## E2E artifact and unresolved observations

The original E2E 4/9 artifact `15746881651` (`playwright-linux-4-1`) was downloaded read-only. Its 18,448,949 ZIP bytes have SHA-256 `f988e00df6a2a7543085f46124624f7674e0dba14392d090c0d1bd1c92355ec4`, matching GitHub's artifact digest. Its screenshot and error-context snapshot show the fully rendered Backend specialist profile while the page/root generic remains active. This confirms the observed focus loss; it does not establish why it happened or that it also occurs on the baseline.

An attempted single-job retry was rejected by GitHub with 403 because the original workflow was still running. No retry started from that request. No speculative agent/workflow UI fix or E2E config allowlist extension was made.

Static comparisons found identical baseline/epic blobs for the inspected agent route, detail, roster, dialog, and CSS files; the affected workflow specs; the Cassandra test/startup helper; and the CLI lock-count fixture. Those comparisons narrow the investigation but **do not establish a baseline runtime failure**. Only the executed workflow-authoring and boundary reproductions above are labeled as such.

The workflow E2E failures, Cassandra readiness timeout, native Windows Lean proof timeout, and cancelled Maestro and Script lanes remain unresolved or unclassified here. The CLI lock-count case passed on its single retry, with its original failure and uncertain cause preserved below. Agent focus and picker layout have a separately qualified upstream correction, recorded below. A successful focused read gate will not be represented as a successful full epic run.

## Authorized individual retries and Cassandra baseline check

These are additional observations, not replacements for attempt 1. Both job retries use the unchanged epic product `baa920be35a79482eeaa23bb3048ebbd57a35664`; their checkout logs independently show synthetic merge `6a233ac2ab19fd1f10758fef5c5f34043d743e2b`, whose product tree is recorded above. The API operation was `rerun_workflow_job` for each selected lane. No whole-workflow or all-failed-jobs retry was requested.

GitHub carries old results into later attempts using new job IDs and their original execution timestamps. Those carried-forward rows are not counted as new executions. After the Cassandra retry, GitHub rejected the original CLI job ID because it belonged to an older attempt. The corresponding current-attempt row `144450799609` was verified against the same lane name, head SHA, original start and completion times before requesting the one CLI execution.

| Observation | Exact execution | Result |
| --- | --- | --- |
| Original Cassandra failure | Attempt 1, job [144390556659](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556659) | `sandbox-tcp-proxy-listen-acquisition`, `ready-timeout` after 5002 ms; zero ready-prefix bytes, zero stderr bytes, stderr still open. |
| One Cassandra shard retry | Attempt 2, job [144450812673](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144450812673) | **368 passed, 1 failed, 7 skipped**, 2673 assertions across 55 files. The same named case fails at the same acquisition boundary after 5006 ms with the same zero-byte observations. |
| Isolated baseline Cassandra case | Run [47163179557](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47163179557), job [144456002558](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47163179557/job/144456002558) | **1 passed, 0 failed, 18 assertions**, one file; named case took 25.19 seconds. Cleanup [144458543251](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47163179557/job/144458543251) also succeeded. |
| One CLI/server/clients retry | Attempt 3, job [144453766547](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144453766547) | **Successful job**. Fresh CLI suite: **430 passed, 0 failed, 3 skipped**, 9786 assertions across 58 files, including the exact paused-rotation case. Turbo reports seven successful tasks, **six reused from cache**; only CLI is a fresh task execution. |

### Cassandra scope and limits

The original and retried Cassandra shard's Bun command is byte-identical. It includes the complete 55-file scope shown here, and the failing case is `owned cassandra4 parser consumes real broker routes and rejects malformed map, undeclared port and foreign addresses`.

```sh
bun test --timeout 30000 --only-failures --preload ./test/file-start.ts test/actions/config-environment-reviewers.test.ts test/actions/gitlab-command-launch.test.ts test/actions/output-targets.test.ts test/activity-disk.test.ts test/activity-quarantine.test.ts test/backend-toolkit-project-version.test.ts test/board-queue-red.test.ts test/capability-artifact-bootstrap.test.ts test/capability-child-stores.test.ts test/capability-connection-setup-bot.test.ts test/capability-materialization.test.ts test/capability-tools.test.ts test/client-generated-artifact.test.ts test/config/agent.test.ts test/credential-refuse-new-key.test.ts test/database-migration.test.ts test/effect/cross-spawn-spawner-pipeline.test.ts test/file-mutation-format.test.ts test/guarded-network-bundle.test.ts test/http-guarded-client.test.ts "test/inbox/qa-mock-2.test.ts" test/knowledge-replay-negation.test.ts test/maestro-arsenal.test.ts test/mcp/identity-authority.test.ts test/mcp/oauth-manager-authority.test.ts test/migration-generator-config.test.ts test/patch.test.ts test/plugin/provider-cloudflare-ai-gateway.test.ts test/plugin/provider-opencode.test.ts test/prompt-context-compaction.test.ts test/reference.test.ts test/research-process-capture.test.ts test/research-toolkit/code-index-tree-sitter.test.ts test/review-code-plan.test.ts test/review-toolkit/actionlint-report.test.ts test/review-toolkit/ast-grep.test.ts test/review-toolkit/engagement-evidence.test.ts test/review-toolkit/native-informational-acceptance.test.ts test/review-toolkit/ruff-analyze.test.ts test/review/actionlint.test.ts test/scheduled-task-model.test.ts test/session-diagnostics.test.ts test/session-recovery-crash.test.ts test/session-revert-concurrency.test.ts test/session-runner-cache.test.ts test/session-stop-runs.test.ts test/session-todo.test.ts test/skill/guidance.test.ts test/tool-live-look.test.ts test/tool-read-observation.test.ts test/tool-safety-git-host.test.ts test/tool-safety-loopback.test.ts test/tool-safety-sandbox.test.ts test/tool-skill-bounds.test.ts test/tool-todowrite.test.ts
```

The retry's suite-wide Omni positive control passed with **1744 Omni spawns and 4 delegated spawns**. No guard or test timeout was changed.

The baseline check's product is `b2437db1424a31351863ceda6c2920119cd4ab83`. Its snapshot [590972100984dc9bfe2fb1cccf854143330ee9d6](https://github.com/gustavomhss/hugr-orchestra/commit/590972100984dc9bfe2fb1cccf854143330ee9d6), tree `89b5d8213b5a9f3db3cffd33e095fd166e17c9e3`, adds only `.ci-run.json`. The test blob is `c6d911b6c0bace7ba82dc8f57199315ef39d704d`. It ran on Ubuntu 24.04 through the existing test-ci workflow, with its Linux sandbox dependencies, native Omni enabled, and this exact request:

```json
{
  "package": "core",
  "directory": "packages/core",
  "args": [
    "./test/tool-safety-loopback.test.ts",
    "--timeout",
    "30000",
    "-t",
    "^owned cassandra4 parser consumes real broker routes and rejects malformed map, undeclared port and foreign addresses$"
  ],
  "runner": "bun",
  "env": {
    "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER": "1"
  }
}
```

The filtered request uses the runner's existing declared control scope. Its nonce `cdd3b56a99a11cca48ecb2aea44e5ffa` reports a focused pass with no declaring test and **12 actual Omni spawns, zero delegated**. It is not the same control aggregation or test selection as the 55-file suite.

**The isolated baseline passes; the candidate shard fails twice.** This does not prove a baseline defect or establish a read regression, because the test selections and process histories differ. The original readiness failure remains unresolved. No additional candidate retry, broader protocol suite, timeout extension, or product edit was performed.

### Hosted 55-file comparison after dev reconciliation

The existing `test-ci` workflow ran the historical 55-file command and arguments on the original baseline and on reconciled source `61f16185c1b253f2289b392a9115dab4def14119`. Each snapshot adds only the same [.ci-run.json](https://github.com/gustavomhss/hugr-orchestra/blob/e06badd65fad009ac5c9b1ad4c9d5a1ed4597436/.ci-run.json) to its source. Both jobs used Ubuntu 24.04 image `20261129.29.1`, Bun `1.3.14`, the same Omni binary cache key and the suite-wide Omni positive control.

| Source | Snapshot | Hosted result |
| --- | --- | --- |
| Original baseline `b2437db1424a31351863ceda6c2920119cd4ab83` | `e06badd65fad009ac5c9b1ad4c9d5a1ed4597436` | [47190448063 / 144554160321](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47190448063/job/144554160321) |
| Reconciled Read `61f16185c1b253f2289b392a9115dab4def14119` | `b6d7fd77f7758b5a550c9954656403dd4485e7a3` | [47190449283 / 144554165620](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47190449283/job/144554165620) |

Both fresh jobs passed **369 tests**, with **7 skipped, 0 failed and 2,690 assertions**. The nonce-matched Omni control passed in both jobs with **1,750 Omni spawns and four delegated spawns** each. The baseline resolved files in the original epic order, with the Cassandra file 27th. The candidate resolved the same 55 command filters with the Cassandra file 14th. The complete observed orders, hashed as newline-delimited paths relative to `packages/core` with a final newline, are `13418f76648e6f9dd2e2b3f12c6edfa5302cb914122d5fcda3a02924dc45ceb4` for the baseline and `d0d4595ce4745bbead579d049529addf21ae3fe17a4460690453242d022e8ebd` for the candidate.

The follow-up [47197086158 / 144578079930](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197086158/job/144578079930) ran product `b2e80703d439f1788a9761420320a251cccd824a` from snapshot `a48451153118bc958700dc03989e253eaa2a25d8`. Its request used the same arguments with 55 explicit `./test/…` paths in the original resolved order. The observed order hash matched `13418f76…`, with the Cassandra file 27th. On the same Ubuntu image, Bun version and Omni cache identity, the candidate matched the baseline's 369 passes, seven skips, zero failures, 2,690 assertions and nonce-matched Omni pass with 1,750 spawns and four delegated. Cleanup passed and the temporary branch was removed. The five-second startup budget remained in force. This qualifies that candidate against the historical process order and leaves the cause of the original failures unclassified.

### CLI lock-count observation

The retry freshly executed the CLI task (cache miss `f39f88d7a5437433`), including `daemon password file > a startup waits for a paused rotation and then binds the newly published credential`, which passed in 95.37 ms. The CLI suite's Omni positive control passed with seven Omni spawns and zero delegated spawns. The other six successful Turbo tasks replayed cache results; their logs are not represented as newly executed runtime evidence.

The static fixture check remains fragile: `apps/cli/test/daemon-password.test.ts` counts every `*.exclusive.sqlite` file in the global lock directory. `Flock.exclusive` deliberately retains a stable SQLite file per key, while the daemon's key is `daemon-password`. `Global.Path.state` is captured when its module loads, and the CLI runner does not isolate every test file, so changing `XDG_STATE_HOME` after another import cannot guarantee a private already-loaded Global module. This is a plausible explanation for the original count of five, **not a demonstrated runtime cause**. No lock implementation or assertion was changed.

The inspected baseline blobs are `0f22acd43b103fbca54c542b46015e74bf04c09d` (password test), `d6be255947b4445ff5f3d41606be267526c143c0` (Flock), `ba7790536b60c6075ff37854c4db14909b779183` (Global), `7d66031d7d727dc2e35ccdae6d99786679512f35` (daemon), and `2b53afa24ab9cc4d70d12d7c75431be6f337a1e2` (CLI runner).

## Static workflow producer/test contradictions

Inspection compared baseline [b2437db1424a31351863ceda6c2920119cd4ab83](https://github.com/gustavomhss/hugr-orchestra/commit/b2437db1424a31351863ceda6c2920119cd4ab83) with frozen integration [759c4ad3c7820683bc45d7ca1df45764f2c47ebd](https://github.com/gustavomhss/hugr-orchestra/commit/759c4ad3c7820683bc45d7ca1df45764f2c47ebd). The relevant producer and test blobs are identical. This establishes that the source contradictions already exist in the baseline; **it is not an executed baseline-browser reproduction**.

| Assertion in `workflow-lifetime.spec.ts` | Existing producer behavior |
| --- | --- |
| The node Test-dialog case expects zero Test hook dialogs immediately after **Run test** (line 292). The original job receives one. | `TestDialog.run` stores and renders the result, then calls `onResult`. The editor callback stores the preview without closing the dialog. The dialog offers **Done** after a result. |
| The hook-observations case expects pending/error/empty activity inside separate **Input** and **Output** regions while no decision exists (line 394 onward). | `HookDetails` passes `runs={!!decision}`. Without a decision, `NodeDetails` omits those regions and the producer renders the activity state in the parameters summary instead. |

| Identical source path under `packages/app-shell/` | Blob SHA |
| --- | --- |
| [e2e/orchestra/workflow-lifetime.spec.ts](https://github.com/gustavomhss/hugr-orchestra/blob/759c4ad3c7820683bc45d7ca1df45764f2c47ebd/packages/app-shell/e2e/orchestra/workflow-lifetime.spec.ts) | `7932c1684e9c9ff59c9acd19fec4041aa6e3e5ad` |
| [src/orchestra/relay/hook-activity.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/759c4ad3c7820683bc45d7ca1df45764f2c47ebd/packages/app-shell/src/orchestra/relay/hook-activity.tsx) | `a1ee9e3ba14720f868b8660618c71156eea73d30` |
| [src/orchestra/relay/details-hook.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/759c4ad3c7820683bc45d7ca1df45764f2c47ebd/packages/app-shell/src/orchestra/relay/details-hook.tsx) | `9804aa9332dc4ae500ac77b313b2c9d452d297e1` |
| [src/orchestra/relay/details.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/759c4ad3c7820683bc45d7ca1df45764f2c47ebd/packages/app-shell/src/orchestra/relay/details.tsx) | `400206931b94897394f26785592bb5f3e65bcabf` |
| [src/orchestra/relay/editor.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/759c4ad3c7820683bc45d7ca1df45764f2c47ebd/packages/app-shell/src/orchestra/relay/editor.tsx) | `d98f7cb0ff22f946674e75c912193809788853cb` |
| [src/orchestra/relay/editor-overlays.tsx](https://github.com/gustavomhss/hugr-orchestra/blob/759c4ad3c7820683bc45d7ca1df45764f2c47ebd/packages/app-shell/src/orchestra/relay/editor-overlays.tsx) | `a9b76b82163a624dbb08760ba7ce03c97cf2d5dd` |

These source findings do not establish the cause of the separate missing-node-modal, pending-save timeout, reload, or session-review navigation failures. The latter lives in `e2e/regression/review-state-persistence.spec.ts`, independently of the workflow editor. No assertions or producer behavior were changed, and no additional production-config browser build was launched: that would use a built bundle rather than the original Vite execution path.

## Subsequent upstream changes

After these original receipts, live `dev` advanced beyond the baseline even while the PR API still reported the earlier base SHA. The incoming changes are:

| Upstream merge | Scope |
| --- | --- |
| [61a56041875745087d48853ac7b409d4b9397c87](https://github.com/gustavomhss/hugr-orchestra/commit/61a56041875745087d48853ac7b409d4b9397c87), [PR #1848](https://github.com/gustavomhss/hugr-orchestra/pull/1848) | Align core release tests with current contracts. |
| [98b47023d9a55907d922f066e5bd2babd8886c93](https://github.com/gustavomhss/hugr-orchestra/commit/98b47023d9a55907d922f066e5bd2babd8886c93), [PR #1847](https://github.com/gustavomhss/hugr-orchestra/pull/1847) | Narrow the verified Genesis mount. |
| [f3cc2f739bd7e6454b008383dd2d34d73e39903f](https://github.com/gustavomhss/hugr-orchestra/commit/f3cc2f739bd7e6454b008383dd2d34d73e39903f), [PR #1851](https://github.com/gustavomhss/hugr-orchestra/pull/1851) | Restore focus during agent-profile navigation and adjust agent-picker grid styles. |

The focused upstream Agents run [47153530806](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153530806), job [144421218169](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153530806/job/144421218169), succeeded. Its workflow snapshot is `498cb469c27b06ddede04088a666cc08bfd779b2`; the job explicitly checks out and verifies candidate `07c4d77042f547606d4abe471b6bfe3e62f4f564`, the exact PR #1851 head. Logs show **27 Chromium tests passed** across `visual-adversarial.spec.ts`, `agent-picker.browser.test.ts`, and `agents-tools-design.spec.ts`, then **12 keyboard repetitions passed**. Both commands use `--retries=0` and the ordinary Vite server path; the second uses `--repeat-each=3`. Artifact `15751071343` retains its Playwright evidence. The same head's App Shell typecheck [47153530865](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153530865) and guards also pass.

These upstream changes and their focused qualification do not retroactively turn the original epic run green. An old-job retry of focus and agent-picker cases is deferred because the incoming work directly addresses those paths and has the focused receipt above. The integrated source and its qualification will be recorded separately; upstream success is not represented as a test run on the combined read integration.

## Remaining qualification at this revision

- Preserve the unresolved cause of the historical Cassandra readiness failures. Fresh baseline and candidate runs cover the complete 55-file selection. Their differing resolved file order limits the process-history comparison.

- Assess the incoming upstream fixes on the integrated source; preserve useful targeted results separately from original failures and obtain supported baseline reproduction when needed.
- Link the final actual-model evidence from the evaluation ledger when available. Deterministic fixtures, DOM tests, and typechecks are separate forms of evidence.

## Final reconciliation

[Combined epic run 47209851538](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209851538) checked out synthetic merge `8ff692b6008d4fd099c177615b520945a2bcb3e4` of `d0ba856b5a3d6c467f1c5dc916cbd5906b746f25` and `df89c06b12ab82c588703e89ce0d8755fcae0c3a`. Its tree equals the Read candidate tree `ec070a7c378242b6c90397dc5e678d4e9ccc673e`. The companion [workspace typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209851287), [Guardrail](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209851241) and [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47209800532) passed.

While the epic ran, `dev` advanced to `4a5ffc84410a08639fa39fb1b00f293790d53d3b`. Its tree matches `fcd7e96678427b7da525e1e522ebdd82b170afa5`, which incorporates the same Review fix (#1856), cross-spawn and backend-toolkit recipe updates (#1857), a desktop installer workflow correction (#1859), the isolated daemon lock fixture (#1861) and the Agents refocus correction (#1862). The merge took all incoming changes and retained the Read campaign. Exact candidate, scoped follow-up, and merge receipts are tracked in [PR #1849](https://github.com/gustavomhss/hugr-orchestra/pull/1849).

The owner accepted the [local Terra model qualification](model-evaluation.md#terra-local-pilot-2026-12-03). The raw 35 receipts and the original OpenRouter preflight are tracked in this repository.
