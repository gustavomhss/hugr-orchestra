# Read integration qualification audit

This ledger records the original epic run, focused follow-ups, and actual baseline reproductions. It does not replace a failed full-suite result with a claim of success. Pending work is identified explicitly. Model pilot evidence belongs in [evaluation/README.md](evaluation/README.md); the deterministic runner tests below are not evidence of model task quality.

## Status at this revision

The original epic run [47144338687](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687) is still active. Its latest observed 100 jobs comprise **72 successful, 21 failed, 2 cancelled, 1 skipped, 2 running, and 2 queued**. Its final conclusion remains pending. An old focus/agent-picker retry is deferred because newer upstream work now directly addresses those failures; its qualification must be assessed on the integrated source.

The read inspection DOM tests are green on Linux and Windows after the public export correction. The whole repository TypeScript check passed 31 of 31 tasks. The module-boundary checker still exits with the same three independently reproduced baseline violations; this is parity evidence, not a waived or green boundary gate. The next Git root, evaluator, and corrected Omni fixture qualification is active as [47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925), with both platforms still pending.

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
| Final read portability follow-up (pending) | Product [5c5de69ba3f5950690afb4e805fc6dfae99b6d54](https://github.com/gustavomhss/hugr-orchestra/commit/5c5de69ba3f5950690afb4e805fc6dfae99b6d54); CI snapshot `f96c43006cd355f3824ab613bb0a1909c2869823`; run [47156183925](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47156183925). Both-platform tests and core typechecks are pending. |
| Executed workflow-authoring baseline | Product `b2437db1424a31351863ceda6c2920119cd4ab83`; CI snapshot `329ce73cd49edff932f5d33b11a6ff530c2fc2b9`, tree `0f58cc72813fc03502abc686c242f22ab88eb9a7`. The only added file is `.ci-run.json`; no runtime, test, or runner source changed. Run [47153124544](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153124544). |

## Original epic attempt: failed and cancelled jobs

These are the original attempt's observations. A later focused passing run closes only the checks it actually executes. Repeated appearances of one cause are identified together in the closure sections.

| Lane and original job | Observed result | Classification or follow-up |
| --- | --- | --- |
| Linux core 4/17, [144390558196](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390558196) | `OMNI_MUTATION_TARGET` for `omni-desktop-smoke.yml: "permissions:"`. | Ambiguous test mutation target; corrected fixture still awaiting final gate at this revision. |
| Linux core 8/17, [144390556326](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556326) | `lean-items.test.ts:59` surfaces core TS2345 at `script/read-evaluation.ts:114`. | Corrected type boundary; whole-repository typecheck closure below. |
| Linux core 9/17, [144390556307](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556307) | `tool-safety-p1.test.ts:67` expects an old aggregate reader shape/crop. | Acquisition assertion updated; credential denial cases preserved and passed in portability follow-up. |
| Linux core 10/17, [144390556493](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556493) | `lean-processor.test.ts:199` surfaces the same TS2345. | Same typecheck closure. |
| Linux core 13/17, [144390556659](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556659) | Owned Cassandra parser case in `tool-safety-loopback.test.ts`: TCP sandbox readiness times out after 5002 ms, with zero ready-prefix and stderr bytes. | Unclassified runtime failure. Unchanged inspected inputs alone do not prove a baseline failure. |
| Linux core 14/17, [144390556509](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556509) | `lean-v2-projection.test.ts:128` cannot find the old recall suffix. | Pinned vendor spelling and exact assertion correction verified below. |
| Windows core 3/16, [144390556905](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390556905) | Immutable Git navigation rejects an actual repository at `read-format-git.ts:51`. | New Git adapter root identity defect. First spelling fix was insufficient; native Git root proof awaits qualification. |
| Windows core 5/16, [144390561510](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390561510) | Lean suffix failure plus `tool-read-acquisition.test.ts` creating illegal Windows filename `a\nname.txt`. | Lean assertion corrected; acquisition fixture portability follow-up below. |
| Windows core 8/16, [144390562052](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390562052) | Oracle test at `tool-read-evaluation.test.ts:192` expects a revision violation but gets a source violation. | POSIX-only fixture root replaced with a native absolute path; oracle validation retained. |
| Windows core 10/16, [144390562358](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390562358) | Same ambiguous Omni mutation target. | Same fixture correction. |
| Windows core 13/16, [144390563618](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390563618) | Old core TS2345 and old safety acquisition assertion. | Same typecheck and safety closures. |
| Windows core 15/16, [144390567801](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390567801) | `lean-items.test.ts` surfaces old core TS2345. | Same typecheck closure. |
| Linux app browser 1/3, [144390567869](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390567869) | `lean-types.test.ts` combined check fails on old core TS2345. All six read-inspection DOM tests pass. | No failed inspection assertion; focused Linux and Windows UI closures below. |
| Linux app browser 2/3, [144390567896](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390567896) | Two `workflow-authoring.test.ts` assertions expect unnormalized template/copy coordinates. | Exact two failures reproduced on the baseline, below. |
| Windows app browser 2/3, [144390579022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390579022) | Same two workflow assertions; native CLI Lean proof also raises `TimeoutError` after 194.4 seconds. | Coordinate failures have executed baseline proof. Native timeout remains unclassified; installed payload verification and six Omni spawns completed before timeout. |
| Linux CLI/server/clients, [144390569760](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390569760) | `apps/cli/test/daemon-password.test.ts:154` expects one exclusive SQLite lock file and receives five. | Unclassified suite interaction; no read change to the inspected test. |
| Linux gates/relay, [144390577411](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390577411) | Boundary checker reports five new R5 imports: two read-inspection imports and three Lean native-product imports. | Own two imports corrected; actual baseline/current parity proves the remaining three. Strict checker remains nonzero. |
| E2E Linux 3/9, [144389519798](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519798) | Agent editor has two columns instead of one at 390/195 CSS pixels and native 200% zoom; then a pending-save workflow case exhausts the 12-minute step. | No baseline execution proof for these E2E failures yet. |
| E2E Linux 4/9, [144389519736](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519736) | `visual-adversarial.spec.ts:58`: compact navigation renders the destination but leaves focus outside `.agent-screen`. | Captured artifact confirms focus loss. New upstream PR #1851 addresses navigation focus; old-job retry deferred for integrated qualification. |
| E2E Linux 7/9, [144389519793](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519793) | `workflow-unsaved.spec.ts:52`: Instructions textbox missing after reload; 86 other tests pass. | Baseline execution/retry unresolved. |
| E2E Linux 9/9, [144389519898](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144389519898) | Several workflow-lifetime cases cannot open node details, child Test hook dialog stays open, and review-state persistence misses the Beta heading; step times out. | Baseline execution/retry unresolved. |
| Windows app browser 1/3, [144390578760](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390578760) — cancelled | Dependency installation cannot initially resolve `@happy-dom/global-registrator@20.12.0`; install retry consumes the job budget before tests start. | No inspection test result from this job. Focused Windows inspection subsequently passes. |
| Windows Maestro 2/14, [144390585557](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47144338687/job/144390585557) — cancelled | Unit tests had started and were still emitting governance/location activity when cancelled; no final suite result. | Incomplete qualification, not a passing or proven baseline lane. |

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

Commit [2137c80c34a03028ac3632124807ae04bb0bac89](https://github.com/gustavomhss/hugr-orchestra/commit/2137c80c34a03028ac3632124807ae04bb0bac89) repairs the actual activity targets with column-zero, newline-delimited `permissions:` matches and reverts the unnecessary sidecar edits. The final diff from the baseline changes only the two intended fixture lines. The exact-match uniqueness guard and expected failure assertions remain. **Final qualification of this correction is pending at this revision.**

### Read portability and raw-secret scanning

Run [47152637250](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250) used product `394ac51a3706b31296f1515556f9bf2f5b04133f` and snapshot `cc8a8e3eab686e76d621546281e097bebda6af35`.

| Platform | Job | Result |
| --- | --- | --- |
| Linux | [144417982446](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250/job/144417982446) | 49 tests passed, 2999 assertions; core typecheck passed. |
| Windows | [144417981914](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250/job/144417981914) | 46 passed, 1 skipped, 2 failed, 2972 assertions across five files; core typecheck passed. |
| Cleanup | [144421348984](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47152637250/job/144421348984) | Succeeded. |

The Windows failures were the component Git-root comparison and acquisition fixture expectations. Actual read-leaf Git cases and both raw-credential denial cases passed. Windows Omni nonce `e96273e561723fc1caaf4dfada248c17` passed: four declaring tests, 50 Omni spawns, zero delegated spawns.

The obsolete safety control assertion was replaced with complete reconstruction and a per-fragment bound; both original raw-credential denial placements remain. The directory fixture preserves newline quoting on platforms that support that filename and uses a legal Unicode/space name on Windows. Fixture expectations must follow the reader's actual quoting and canonical-path contract.

The first Git repair used native `path.relative`, which was insufficient in the observed Windows component test. Commit [72e1d156bee3c96f318e3df68253fbcb4b0d368e](https://github.com/gustavomhss/hugr-orchestra/commit/72e1d156bee3c96f318e3df68253fbcb4b0d368e) instead asks Git to prove that its current directory is the exact worktree root or bare repository root, and rechecks the canonical source after that query. Actual bare, nested, and metadata-directory cases accompany the existing Windows alternate-spelling case. **The native-root correction is pending a successful both-platform qualification at this revision.**

### Evaluator fixture portability

Commit [9bb6e729222887dc8f511e06bddede3dbc9581bf](https://github.com/gustavomhss/hugr-orchestra/commit/9bb6e729222887dc8f511e06bddede3dbc9581bf) changes only the evaluator test's fixture root and canonical path to native absolute paths. It preserves the oracle's independent source, revision, and claimed-delivery validation. The Linux evaluator cases are green in [47153315141](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47153315141); final Windows closure is pending.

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

The remaining original E2E failures, Cassandra readiness timeout, native Windows Lean proof timeout, CLI lock-count failure, and cancelled Maestro lane remain unresolved or unclassified here. A successful focused read gate will not be represented as a successful full epic run.

## Subsequent upstream changes

After these original receipts, live `dev` advanced beyond the baseline even while the PR API still reported the earlier base SHA. The incoming changes are:

| Upstream merge | Scope |
| --- | --- |
| [61a56041875745087d48853ac7b409d4b9397c87](https://github.com/gustavomhss/hugr-orchestra/commit/61a56041875745087d48853ac7b409d4b9397c87), [PR #1848](https://github.com/gustavomhss/hugr-orchestra/pull/1848) | Align core release tests with current contracts. |
| [98b47023d9a55907d922f066e5bd2babd8886c93](https://github.com/gustavomhss/hugr-orchestra/commit/98b47023d9a55907d922f066e5bd2babd8886c93), [PR #1847](https://github.com/gustavomhss/hugr-orchestra/pull/1847) | Narrow the verified Genesis mount. |
| [f3cc2f739bd7e6454b008383dd2d34d73e39903f](https://github.com/gustavomhss/hugr-orchestra/commit/f3cc2f739bd7e6454b008383dd2d34d73e39903f), [PR #1851](https://github.com/gustavomhss/hugr-orchestra/pull/1851) | Restore focus during agent-profile navigation and adjust agent-picker grid styles. |

These upstream changes do not retroactively turn the original epic run green. An old-job retry of focus and agent-picker cases is deferred because the incoming work changes those exact paths. The integrated source and its qualification will be recorded separately. No claim of upstream or integrated E2E success is made before the relevant receipts are examined.

## Remaining qualification at this revision

- Record the final original epic conclusion and any later failed/cancelled jobs.
- Qualify the corrected activity mutation target, native Git root proof, acquisition fixture expectations, and evaluator portability on the requested platforms.
- Assess the incoming upstream fixes on the integrated source; preserve useful targeted results separately from original failures and obtain supported baseline reproduction when needed.
- Link the final actual-model evidence from the evaluation ledger when available. Deterministic fixtures, DOM tests, and typechecks are separate forms of evidence.
