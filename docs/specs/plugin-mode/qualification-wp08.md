# WP08 — Linux qualification and acceptance

Product scope: the universal Plugin Mode foundation, existing Claude integration, and private Gemini/GLM adapter implementations. The [frozen contract](contract.md) remains authoritative. Only Claude is production-registered. Fixture evidence does not qualify real vendor subscription entitlement, actual execution identity, or native pre-effect enforcement.

Current continuation: the foundation is merged and subsequent private adapter deliveries are recorded in the [2026-12-12 addendum](#private-adapter-continuation-2026-12-12). The original foundation report and its source/receipt lineage below remain frozen; later results are not reattributed to that source.

This is Linux qualification through the repository's existing snapshot and native Node smoke workflows, not the mixed-platform epic workflow. Windows/macOS tests were not manually dispatched; the unchanged automatic Nix workflow runs its configured platforms. Native command/environment differences, skips and exclusions remain explicit. Separate, repeated and nested campaigns overlap and must not be added as a unique-test total.

The frozen [lane planner](https://github.com/gustavomhss/hugr-orchestra/blob/e0a9d73d717d227d52c0e5f29c5e5ed6d34c3a78/packages/script/src/test-plan.ts) enables the explicit legacy-backend rollback step only for `windows-process`; the Linux Atlas lane has `rollback: false`. That Windows proof is outside this Linux campaign, rather than a missing Linux dispatch. In [test.yml](https://github.com/gustavomhss/hugr-orchestra/blob/e0a9d73d717d227d52c0e5f29c5e5ed6d34c3a78/.github/workflows/test.yml), the Omni job produces and shares exact-source test binaries already consumed by the qualification harness; it is not another test suite to add to coverage. The corrective cut changes no Atlas product or owning workflow inputs that require a new standalone Atlas product campaign. Existing generated-client and Atlas-boundary receipts retain their separate, recorded scopes.

## Source and decision

The predecessor consumer source is `e0a9d73d717d227d52c0e5f29c5e5ed6d34c3a78`, tree `189cfa1662dc61da2695a7c88f2b15bd68368001`. Earlier evidence is carried through explicit source lineage:

- `7b0096276d2e3b7811aba223f890367f0aafa066`: shared implementation and initial broad qualification.
- `d497f5a2151e36be438fc74fac04315bd26371b4`: only the corrected cold Task integration fixture; exact blob `b1787f4ca4996c23ae6d21623941de8faef022cf`.
- `e29214015e4c382e4448d848a19894a32ca263c7`: only the provider HTTP-exerciser scenarios after a documentation-only predecessor; exact blob `1c7bf8be8a6e5885cbb338eb14483e46111382a9`.
- `e0a9d73d717d227d52c0e5f29c5e5ed6d34c3a78`: only the Lean command-alignment CSS; exact blob `4a0c9ed6e43feb8fb80c69e713a907316edee275`.

The corrective tree `0a274046918160ba1d2d167023713ca77cdbb9b7` is based on `e0a9d73` and changes 13 source, test, Turbo and guide/maintenance paths. It includes the qualified Claude admission repair and structural corrections described below. Its Server, scoped Core, package-native typechecks and corrective repository gates have terminal successful receipts. These are exact tree-based qualifications, not a claim that every predecessor campaign was rerun on a later product commit.

The documentation-only successor `9ac5b8018831b0c9f8b324631a27033c5a45de8c` changes three existing Maestro playbooks and the maintenance cache paragraph, preserving runtime/test/Turbo bytes. Its guide-coverage receipt is recorded separately below. This report and ledger reconciliation likewise do not retroactively change a snapshot's source identity.

The reviewed tree `48426f1bf2dae6af147b85faf89d6fc519ebba59` adds a prose-only playbook follow-up with unchanged frontmatter, coverage headings and stable names, plus the Skills E2E locator correction. The Skills correction retains the original 108 assertions and adds seven; its native 65-case successor is qualified on source tree `227659e865098a79d0cec95823f725447f39f968`, before the prose-only follow-up. Research's locator correction is qualified by 105 native cases on tree `a659a5a92ecadc57e175f933cb6c8990beed913d`. The reviewed file-browser runtime/test repair is consolidated in `a7713a0e422bcb0adc707dc197c2afb73416456a`; its 66-case native browser successor and unchanged-workload production benchmark comparison passed. The subsequent `122c539691241fe0fca2471d5197a70febe56bdf` changes only the existing timeline test helper and passed the original 33-case shard-2 bin, preserving the measured production runtime. Final source tree `813560fb4b5a800fc2f637b2f37d390e3d449fe3` adds eight reviewed E2E test/fixture/helper paths while leaving production bytes identical to `a7713a0e`. Its shard-8 and shard-10 successors, combined App/E2E typing and corrected Godfile request are accepted. This freezes qualification of the 30-path source delta relative to `e0a9d73`; only the qualification report, execution plan and conformance ledger are added in the documentation integration. None of these successors retroactively changes a named predecessor receipt. The exact integrated head and its Guards, Atlas Guard and Nix outcomes are tracked in [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976), without predicting those outcomes or requiring another documentation commit to record them.

The documented Linux source qualification is accepted through the explicit predecessor/correction lineage. The P1 account-admission repair, corrective Server/Core/type/gates, Maestro guide successor and all 11 configured App E2E bins passed their named scopes. The E2E union is **719 pass / 2 existing skips / 0 fail / 0 flaky across 120 selected files**. No authorized subscription account is available for either vendor in this qualification campaign. Live WP06/WP07 qualification is blocked on that availability and the still-required entitlement, execution-identity and pre-effect-authority evidence. The owner approved the [separate foundation delivery](execution-plan.md#foundation-delivery-approved-on-2026-12-11) on 2026-12-11, including the already-qualified WP08 material and private vendor implementations/fixtures. The missing live evidence remains mandatory follow-up and does not block foundation merge after its own acceptance criteria pass. Full-epic acceptance is not asserted.

The final-source receipts below use exactly `813560fb4b5a800fc2f637b2f37d390e3d449fe3`, with only disposable CI requests/proof wrappers added to each snapshot. All three workflows, test jobs and cleanup jobs succeeded; independent branch lookups confirmed deletion. The integration excludes every temporary CI request and proof wrapper.

| Accepted final-source scope | Exact snapshot | Result and run |
| --- | --- | --- |
| Native App E2E shard 8, unchanged original file bin | `7e55b6febec0914e94a26eb4a1543fd3a428bfdd` | 54 pass / 0 skip / 0 fail / 0 flaky, 12 selected of 16 planned files; [48820818579](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820818579). |
| Native App E2E shard 10, unchanged original file bin | `bf62c3ee518831eb1b75cebf36f71f76ecf925c6` | 85 pass / 0 skip / 0 fail / 0 flaky, 11 selected of 16 planned files; [48820825377](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820825377). |
| Corrected Godfile-only request, unchanged source | `f209aa129095764faa381c29f8fc71ef6c074051` | 7,180 files / 386 existing warnings / 0 errors; [48821140659](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48821140659). |

The earlier final-source request [48820604299](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820604299), snapshot `578c9b9f097b99a0ded02dceddc772d52ea3637d`, is retained as **1 wrapper pass / 1 wrapper fail**, with successful cleanup. Its native `bun run typecheck` command (`typecheck:e2e && tsgo -b`) exited 0 with complete output and the explicit completion marker, qualifying App/E2E typing on `813560fb`. The Godfile wrapper failed closed before scanning because the shallow snapshot lacked its target/history; the zero-file result is not size qualification. The accepted Godfile-only successor restores source history and the `origin/dev` target before running the unchanged `bun run check:godfile`: both fetches and the gate exit 0 with complete output. Its three wrapper passes are setup/gate checks, not three additional product cases; there is no new Omni receipt. No product, guard, limit or timeout is changed, and the already-proved typecheck is not repeated. The earlier workflow remains red.

## Previously accepted Core and contract gates

The [historical conformance ledger](conformance-wp02.md) records all individual receipts, baseline failures and exact corrections.

| Gate | Accepted evidence |
| --- | --- |
| Universal Core conformance and reference adapter | 67 passes, including a fourth scripted adapter using existing registry/runner authorities; not a fourth real provider. |
| Package-native typechecks | 12 successful commands across adapters, Core, Schema, Protocol, Client, Plugin, Server, CLI and App. |
| Nine scoped regressions | 651 passes; overlapping with broader campaigns, not additive unique coverage. |
| Full tracked Core | 835 distinct tracked test files, 19 accepted Linux runs, 6,934 pass / 63 skip / 0 fail. Repaired shard 09 uses the exact verified fixture; other 18 receipts remain predecessor evidence. |
| Existing production provider UI | 9 Playwright cases; separate from the complete App E2E suite. |

## Consumer qualification

All accepted runs in this table completed successfully, including their snapshot cleanup.

| Scope | Pass | Skip | Fail | Files | Accepted run |
| --- | ---: | ---: | ---: | ---: | --- |
| Full Server, repaired | 343 | 4 | 0 | 71 | [48692394508](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48692394508) |
| CLI, existing native exclusions | 431 | 3 | 0 | 59 | [48691405552](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691405552) |
| App unit | 2,660 | 0 | 0 | 305 | [48691410016](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691410016) |
| SDK-next | 33 | 1 | 0 | 8 | [48691412644](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691412644) |
| App transport benchmark unit tests | 7 | 0 | 0 | 2 | [48691462594](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691462594) |
| Session UI unit | 122 | 0 | 0 | 18 | [48691466195](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691466195) |
| Session UI browser, separate invocation | 2 | 0 | 0 | 1 | Same run |

SDK-next's nested four-pass subprocess is not added to its outer 33 passes. Session UI's 122 and 2 are separate top-level invocations. The App transport row covers only the two performance unit-test files, not a performance campaign.

The initial Server run [48691402242](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48691402242) was red: 339 pass / 4 skip / 4 fail. Its four wrappers failed the exerciser's global missing-scenario check for browser-login status and cancellation. The accepted repair adds protected scenarios, auth probes, typed 503 decoding and exact service/refusal checks; it does not change runtime authorization, skip policy or the fail-on-missing rule. [Server native typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48692471777) also passed with complete output, an explicit completion marker and Omni Strict.

CLI exclusions preserve the native package's existing six separate lanes: distribution-native, distribution-windows, distribution-musl, the musl guest fixture, artifact-native-lane and artifact-case-alias. Its three skips concern deterministic case-insensitive volumes and Windows path/install cases. Server's four skips concern private custody/process operations; SDK-next skips the private alternate-case pre-SQLite negative control. None are counted as passes.

## Complete App Browser regression and Lean repair

Independent request/tree verification found 127 requested entries, 127 unique files and the complete untruncated 127-file tracked inventory, with no omissions or extras. Each snapshot's Git root tree equals the integrated `e0a9d73` product tree plus only its own `.ci-run.json`.

| Shard | Snapshot | Files | Outer pass / fail | Run |
| --- | --- | ---: | ---: | --- |
| 1 | `2cd8424876bbc266563fe6921b96205bf89ae6a7` | 42 | 286 / 0 | [48694464402](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48694464402) |
| 2 | `977c2effaee5bac8b89e5fdc3fef1837dbe49850` | 43 | 285 / 0 | [48694469158](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48694469158) |
| 3 | `d520cbc66a60dc18a551b344e2c91be5c411569c` | 42 | 297 / 0 | [48694472495](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48694472495) |
| Total | | 127 | 868 / 0 | All test and cleanup jobs succeeded |

The preceding whole-directory run reported 867 pass / 1 fail. The same Lean assertion failed on the pinned dev baseline and candidate: command text started at 478 instead of 465, a 13-pixel offset. The source correction removes 12 pixels of inline padding plus a 1-pixel border, retaining vertical spacing, wrapping, bounded scrolling and visible keyboard focus. Assertions and tolerances remain unchanged.

The [production Chromium capture](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48693919079) and [six Lean DOM/route files](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48693922932) passed before integration (17 outer DOM/route passes). Artifact 16478047559 has SHA-256 `998278d933cd128e3bc0a80e644b4db680f7efdf04db0ec1de84f7c722336b70`; all five 1672×941 PNGs and the manifest were independently inspected/validated. Both detail rows measure textLeft = commandLeft = metadataLeft = 465. Synthetic demo data and loaded fonts are recorded. [Issue #1978](https://github.com/gustavomhss/hugr-orchestra/issues/1978) is closed after acceptance in this PR; it is not a release claim.

At `e0a9d73`, [Guards](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48694529880), [Atlas Guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48694529923) and [Nix including completion](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48694529941) are green. Guards report zero gate findings and 25 dependency warnings; dependency purpose is documented in the PR.

## HTTP modes and committed generated clients

| Mode | Successful scenario executions | Run |
| --- | ---: | --- |
| Coverage | 447 | [48693166502](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48693166502) |
| Auth | 447 | Same run |
| Effect 1/2 | 224 | [48693171022](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48693171022) |
| Effect 2/2 | 223 | [48693175091](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48693175091) |

Every mode reports zero failures, skips, missing scenarios and extras. All jobs and cleanup completed. This is 447 scenario identities across three modes, or 1,341 scenario executions, not 1,341 distinct tests. Each wrapper records actual command completion and successful Omni Strict control.

The official [Client artifact producer](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48693195329) completed with cleanup. Snapshot `230dcd15ec990148b9b8d72e380d83d0d72c1938`, artifact 16476992804, ZIP SHA-256 `8fba7c0135aefb29cf99f0052623b15bf1d805d365bcdf49e26d72ab4a25712c`. Independent archive/provenance verification established:

- Exactly 74 generated files plus provenance, all output byte hashes verified.
- Before, first generation, second generation, installed and artifact inventories/hashes are identical.
- 285 tracked source hashes and the real Git index are unchanged.
- All 11 commands succeeded without truncated output; qualification and joined cleanup are true.

No committed generated output differs, so no regeneration commit is required. This closes the temporary-index ambiguity; a producer exit alone would not have proved committed-byte equality.


## Claude account-admission repair (P1)

Independent review found that modern model admission could still use the legacy account route's cached signed-in boolean after a refreshed observation became unknown. The host now requires the shared observation to report both installed and signed-in. Unknown/failure keeps the exact configured model unavailable and leaves a durable pending prompt unpromoted; an explicit retry after availability returns runs the same admitted input once. Legacy embedding ports that omit the optional observation retain their earlier boolean contract. Account caching itself is unchanged: successful signed-in observations last 10 minutes, other observations/failures 30 seconds, and service-login exit invalidates the shared snapshot.

| Evidence | Exact snapshot | Result |
| --- | --- | --- |
| [Full Claude 48809402871](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809402871) | `2f5e9ae40686a5f5c38d7ae96dcc5fa208e38696` | 235 pass / 0 fail across 22 files; 1,680 assertions. |
| [Intentional negative control 48809419325](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809419325) | `1a8bd45767cdcb145b07908b02425ca55fb79d61` | Original host fails both newly selected regression cases: 0 pass / 2 fail; 33 unrelated cases filtered. Expected red, not acceptance. |
| [Initial typecheck 48809412888](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809412888) | `e5e61180ef250e56bbb6a7d8e27fec917384c877` | Red: two expected fixture objects widened literal strings, producing TS2769. |
| [Corrected native typecheck 48810091214](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810091214) | `28c55450c9a9c548d1a191c9726836d0e747c8de` | Native command exit 0, complete output and completion marker; Omni Strict 1 spawn / 0 delegated. |

All four cleanup jobs succeeded. Full Claude used runtime host blob `717ebfc888f59892f2a25d6ae80bb577ce8ad9b7`. The typecheck successor changes only two fixture expectations to `as const`; it removes no runtime assertion and changes no runtime behavior. The full Claude receipt has no Omni positive-control summary; the strict positive proof belongs to the typecheck wrapper. No live subscription qualification is inferred.

## Corrective repository gates and consumer delta

The first repository-gate campaign [48809299733](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809299733), snapshot `f721630c167cab75b8bbce73c8240b9303c557ee`, remains recorded as **7 wrapper passes / 2 failures**. Source-history, target-branch, Atlas generation, skill inventory, guard tests, spawn-import checks and ripgrep pins passed. Godfile rejected `llm.ts` at 752 LOC and the Server model-execution test at 788 LOC against the 750 limit. Boundaries reported R16 for the three new adapter packages without effective Turbo test tasks. Its nested 43 guard-test passes are not extra unique coverage.

The correction reuses the existing `messageOf` helper, moves three unchanged Plugin Mode HTTP cases to a separate test file and exports their existing helpers, and adds the three package-specific test tasks using the existing `transit` dependency pattern. Independent comparison preserved all 146 assertions and 20 `it.live` sites; the executed Server log preserves the same 28 expanded HTTP case names (25 model-execution, 3 host cases), with no missing, extra or duplicate cases. No guard, workflow, assertion, timeout or waiver was weakened.

All rows below use the same 13-path corrective tree `0a274046918160ba1d2d167023713ca77cdbb9b7`; snapshots add only their CI request and, where needed, the disposable proof wrapper. All test and cleanup jobs succeeded on their first attempt.

| Scope | Exact snapshot | Accepted result | Run |
| --- | --- | --- | --- |
| Corrective repository gates | `5aa376d9ba80e485f28d24150aed6a6d0782360c` | 5 wrapper checks; Godfile 0 errors; boundaries 0 violations/new/stale; native Turbo graph verifies all 3 test commands and transitive Core/LLM/Common inputs. Omni Strict 5 / 0 delegated. | [48812023077](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812023077) |
| Full Server after split | `4eb95ac819e066d565c2c52f411505a1b158513c` | 343 pass / 4 skip / 0 fail across 72 files; 4,281 assertions; Omni 1,542 / 0 delegated. | [48811892316](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48811892316) |
| Scoped Core runtime delta | `193425aa907346ce3a0033fb52a0e44ee4a44771` | 133 pass / 0 fail across 7 runner, tool-event, host-port, conformance, settlement and error-output files; Omni 2 / 0 delegated. | [48812028882](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812028882) |
| Core and Server native typechecks | `2dcdad2555cdd8363ccc2e6c00a18aa9abb5c4f3` | Both `bun run typecheck` commands exit 0 with complete output and completion markers; 2 wrapper checks; Omni Strict 2 / 0 delegated. | [48812037580](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812037580) |

The Server count is a replacement qualification of the same suite after a file split, not 343 additional distinct tests. Its four existing private custody/stop skips remain. The seven-file Core delta is not a second full 835-file campaign. Turbo dry-run evidence establishes task resolution and dependency hashing; it is not represented as a new execution of the adapter suites. The original broad gate's seven successful checks remain predecessor evidence; the corrected gates close its two failures.

## Remaining test-bearing libraries

All 15 package campaigns below use exact predecessor source `e0a9d73` and add only their CI request. Native timeouts and preloads were retained; all workflow and cleanup jobs succeeded on attempt 1, and all disposable branches were independently confirmed absent after cleanup. This library wave alone reports **2,202 pass / 33 skip / 0 fail across 214 tracked files**.

| Package | Run | Snapshot | Pass | Skip | Fail | Files |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| tui | [48808620515](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808620515) | `dcb9566a157a61472343ba995bb57174072c2394` | 368 | 0 | 0 | 62 |
| atlas-boundary | [48808628701](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808628701) | `10ae0841c25f69bff281a96038aeb7f49fdb743e` | 86 | 2 | 0 | 10 |
| app-dock | [48808634612](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808634612) | `bfdadbb1bda229dca2cea2af580d98f06035117b` | 112 | 0 | 0 | 7 |
| capability-assets | [48808645380](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808645380) | `21aa34a10b3e8e8528508b57563eea395594b31a` | 14 | 0 | 0 | 1 |
| llm | [48809176046](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809176046) | `f461f7a8516eaa5085d7cefc06f59a015b8f12f8` | 383 | 30 | 0 | 38 |
| script | [48809183086](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809183086) | `fc7f44b71635d6762ff2ab648b873af14dc2bd8b` | 384 | 0 | 0 | 35 |
| maestro-arsenal | [48809191254](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809191254) | `2c2d6011bd37689aed7bb65fa60ad18d7ef9eb7f` | 150 | 1 | 0 | 22 |
| codemode | [48809544244](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809544244) | `fe2a89b31e724b5d766d9073ad6e4e593b9f6664` | 419 | 0 | 0 | 12 |
| continuity | [48809553284](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809553284) | `444dbaf80bde6e8c0bfb358a540da7733ea6c213` | 23 | 0 | 0 | 3 |
| omni/campaign | [48809684143](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809684143) | `156f0899ee2af6ccfade801d46b6b1862c64846e` | 13 | 0 | 0 | 3 |
| effect-drizzle-sqlite | [48810000326](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810000326) | `19ea1dc5f3ff07d23d1f9c7590b152e4e21a1d2b` | 22 | 0 | 0 | 2 |
| http-recorder | [48810006774](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810006774) | `e91d083509ccc0b08384d1147a4d3abff87c153b` | 33 | 0 | 0 | 1 |
| httpapi-codegen | [48810014954](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810014954) | `2ffd0a82281c821f38e3d8d0adb84a4b4497e35c` | 142 | 0 | 0 | 8 |
| rag-studio | [48810329312](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810329312) | `6110dc1cc24b6020655f78c6d1fab55dd74d3555` | 34 | 0 | 0 | 6 |
| janitor | [48810429660](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810429660) | `f119b24d853d70da18203f2ae7ee246892c15a48` | 19 | 0 | 0 | 4 |

The 33 skips are two existing Windows-only Atlas boundary cases, one existing Windows-only Arsenal case, and 30 ledgered missing LLM recordings (23 renamed and 7 never recorded). LLM replay does not access a live provider. Omni campaign covers Linux inventory/recorder controls in three files; Windows-only broker cases do not register on Linux, and its positive control is not applicable with 0 spawns / 0 delegated. Arsenal's suite control passed with 2 real Omni spawns / 0 delegated. Do not treat the Omni campaign result as native supervisor qualification.

## Relay, retained checks and standalone hosted proofs

These snapshots also use exact predecessor source `e0a9d73`. All test and cleanup jobs succeeded.

| Scope | Exact snapshot | Result | Run |
| --- | --- | --- | --- |
| Relay Bun | `6feacfbb397025d7f165e15deda873293492e648` | 859 pass / 0 fail across 15 files. | [48808602649](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808602649) |
| Relay Python | `77178547a2156724f930b3187f5f0d2b914d4c91` | 1,573 pass / 1 skip; native request retains `--ignore=tests/test_benchmark_runtime.py`. | [48808610179](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808610179) |
| Relay retained checks | `d666efca8bf2bed116bcbbc499959ae27f103698` | 3 successful wrapper checks: arm hook, concurrent gate and generated doc-index check, each with its own exit/completion marker. | [48809307654](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809307654) |
| Hosted sandbox endpoint, read-alias and project-config proofs | `03502fcc4ccab19fecafc6b38bf7f3fc2bd342f5` | 11 pass / 0 fail across 3 files; authenticated Omni verdict pass, 229 spawns / 0 delegated. | [48808617387](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808617387) |
| Process-query hosted proof | `13d66649664290676573d893fe4dbeb3e04f1206` | 13 pass / 0 fail in 1 file; Linux synthetic process controls. | [48808625128](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48808625128) |

The retained shell check's nested 16 passes are not added to its three command wrappers. The process-query filename contains “windows,” but this receipt ran on Linux; its Omni control is explicitly not applicable with 0 spawns / 0 delegated. It proves neither Windows execution nor a native Omni positive control.

## Desktop package scope

Accepted Desktop receipts cover **1,176 pass / 18 skip / 0 fail across 134 files** at predecessor source `e0a9d73`: 121 Bun files, 12 Node files and one browser DOM file. Native file headers match the frozen planner selections exactly; proof wrappers are excluded from file/test counts. Every accepted run and cleanup succeeded.

| Scope | Exact snapshot | Pass / skip / fail | Files | Run |
| --- | --- | ---: | ---: | --- |
| Bun bin 1, corrected request environment | `753923c2764d0bbc021bab60642483c478601ec2` | 511 / 9 / 0 | 61 | [48810290772](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810290772) |
| Bun bin 2 | `01d2db016271c02fa1145b9596bd72ed805669f4` | 7 / 0 / 0 | 1 | [48809293579](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809293579) |
| Bun bin 3 | `fe94bf7276141c256dce48a56fe6cd03f6f11d1e` | 452 / 9 / 0 | 59 | [48809302373](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809302373) |
| Node native commands | `ecd1f095a83c5849890b6cb514be3eb98eb432d6` | 204 / 0 / 0 | 12 | [48809308915](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809308915) |
| Browser DOM command, separate invocation | Same snapshot | 2 / 0 / 0 | 1 | Same run |

The initial bin-1 request [48809286426](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809286426) was red at 510 pass / 9 skip / 1 fail because the Core wrapper's AppProcess environment removed required native CI `HUGR_*` values from the CLI harness. The accepted successor runs the original native command through the Node smoke entry point with the original CI environment; no product or test source changed.

Bins 2/3 and the Node/DOM receipt use native commands inside a Core wrapper and inherit its fixture environment: `ORCHESTRA_DB=:memory:`, `ORCHESTRA_INHERIT_CREDENTIALS=0`, fixture model catalog, disabled model fetch and fixture credential key. They are accepted for this disclosed scope, not claimed identical to every package-native epic environment. Bun bins report 45, 10 and 38 real Omni spawns respectively, all with zero delegated; the DOM invocation's Omni verdict is not applicable.

The native planner excludes five standalone Dock files: `app-dock-live.test.ts`, `app-dock-rpc.test.ts`, `app-dock-security.test.ts`, `app-dock-tools.test.ts` and `app-dock-youtube.test.ts`, all under `apps/desktop/src/main`. They were not silently counted as covered. `test-browser/desktop-zoom.test.ts` is the separate accepted DOM invocation, not an omission.

## Maestro and configured App E2E

All 144 planned native Maestro files ran at predecessor source `e0a9d73`, with exact file-header agreement and no proof wrappers included. The baseline campaign totals **989 pass / 3 skip / 1 fail**; it is not an accepted all-green campaign. All six jobs and cleanup completed.

| Bin | Exact snapshot | Pass / skip / fail | Files | Run |
| --- | --- | ---: | ---: | --- |
| 1 | `f6cc204b66f24142e84f450d35babde8f76444ad` | 205 / 0 / 0 | 21 | [48809841136](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48809841136) |
| 2 | `d4eeef6b1b258f3c0400b399556fa5b816d0f508` | 216 / 0 / 0 | 24 | [48810360486](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810360486) |
| 3 | `642aea7ca2165a47afbedc12000c1023e11f6a92` | 115 / 1 / 0 | 24 | [48810965158](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810965158) |
| 4 | `4fe060a5ae6559a0121115656bc4899396a43041` | 131 / 0 / 0 | 25 | [48810975161](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810975161) |
| 5, guide-coverage failure | `26c3cf80374f5f86ecfce3cdabf4876eec0acfca` | 138 / 0 / 1 | 25 | [48810978605](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48810978605) |
| 6 | `22151bdb7a883d4fd51e7da15a49f746e86b4ac3` | 184 / 2 / 0 | 25 | [48811117826](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48811117826) |

Bins 1/2 inherit the Core fixture environment described for Desktop. Bins 3–6 run the original native command from the CI environment without Core-preload mutation. The three native skips are the C03 public compliance case requiring an explicit campaign flag and two unavailable no-follow capture platform cases. The ordinary workflow does not enable that special C03 flag. Omni spawns for bins 1–6 are 5,213 / 7,737 / 2,570 / 7,097 / 3,395 / 7,245 respectively, all with zero delegated.

Bin 5's single failure is `v2-guide.test.ts`: the existing Maestro guide lacks coverage headings for Common, Gemini and GLM. The documentation-only successor `9ac5b8018831b0c9f8b324631a27033c5a45de8c` adds the missing module coverage to three existing playbooks and corrects the shared account-cache description; runtime/test/Turbo bytes are unchanged. [Guide successor 48813066536](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48813066536), snapshot `66b42d8c5c70c99f15d2c5fbed789a838b86c08a`, passed 206 tests across 31 files with 12,654 assertions, Omni Strict 3,396 spawns / 0 delegated, and successful cleanup. Per-file parsing separates the unchanged 25-file bin (139 pass / 0 fail) from six required playbook-gate files (67 pass / 0 fail). Skill inventory is current at 396 files / 16 source groups. The accepted six-bin Maestro union is **990 pass / 3 skip / 0 fail across 144 files** through this explicit predecessor/correction lineage; the 67 supplemental passes overlap earlier bins and are excluded from that total.

The configured App E2E campaign is accepted through five original green bins and six qualified corrective successors: **719 pass / 2 existing skips / 0 fail / 0 flaky across 120 unique native-selected files**. All 168 immutable planned files match the tracked eligible inventory and reconcile to those 120 selected files plus 48 default-config omissions (47 production Atlas files and one compliance file), with no gaps, foreign files or overlap. Every accepted runtime selection matches its native `--list` output and frozen file bin. Planned files and native exclusions are not executed cases.

The original baseline remains recorded as **706 pass / 11 fail / 2 skip / 1 flaky across 720 cases**. One added accessibility control brings the accepted successor union to 721 cases. Repeated original/corrective runs and outer Node proof cases are not added to this union.

| Shard | Exact snapshot | Runtime result | Native files / planned files | Run |
| --- | --- | --- | ---: | --- |
| 1 | `0511092b361d9917ad9d995b1ba7d1387ba6e2f9` | Accepted: 24 pass / 0 skip / 0 fail / 0 flaky. | 7 / 8 | [48811616431](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48811616431) |
| 2 original (superseded) | `3360516ea931f3830de27ef750521ce3dde8ac32` | Red: 32 pass / 0 skip / 1 fail / 0 flaky. | 11 / 16 | [48812265923](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812265923) |
| 2 correction | `4dd53058344b798d2562477286fdd7b0c80791dc` | Accepted: 33 pass / 0 skip / 0 fail / 0 flaky. | 11 / 16 | [48818917924](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48818917924) |
| 3 original (superseded) | `b0e4e37d487af1bfb3bc725c6e0e40b8d802f8dc` | Red: 64 pass / 0 skip / 1 fail / 0 flaky. | 9 / 15 | [48812272532](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812272532) |
| 3 correction | `cdc1e3ab54e708669a25e4db10fdae097d24ecf9` | Accepted: 65 pass / 0 skip / 0 fail / 0 flaky. | 9 / 15 | [48814040811](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48814040811) |
| 4 original (superseded) | `fdbfcd0a6fa2f39b7e82209216949e9d17393e73` | Red: 65 pass / 0 skip / 1 fail / 0 flaky. | 11 / 16 | [48812279705](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812279705) |
| 4 correction | `23d992a632c00a9370358a171842ff413b05b1b5` | Accepted: 66 pass / 0 skip / 0 fail / 0 flaky. | 11 / 16 | [48817300903](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48817300903) |
| 5 | `7587c9c13e1cccca05fc633b7808f7a3e98ab96d` | Accepted: 80 pass / 0 skip / 0 fail / 0 flaky. | 11 / 16 | [48812489383](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812489383) |
| 6 original (superseded) | `68fa940b9e583b79719c2011f50d9cb643160099` | Red: 102 pass / 0 skip / 3 fail / 0 flaky. | 13 / 17 | [48812574854](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48812574854) |
| 6 correction | `163d87d80eb978a9849a867a8d5fe4ec21ff8332` | Accepted: 105 pass / 0 skip / 0 fail / 0 flaky. | 13 / 17 | [48815608394](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48815608394) |
| 7 | `d48bd2e659f56d1df7ef2c5c4b771050b33f4472` | Accepted: 68 pass / 0 skip / 0 fail / 0 flaky. | 12 / 16 | [48813429620](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48813429620) |
| 8 original (superseded) | `0c2b4c5cbdcc1bff42b3cbdc68158134e39e5062` | Red: 49 pass / 0 skip / 4 fail / 0 flaky. | 12 / 16 | [48813860718](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48813860718) |
| 8 correction | `7e55b6febec0914e94a26eb4a1543fd3a428bfdd` | Accepted: 54 pass / 0 skip / 0 fail / 0 flaky. | 12 / 16 | [48820818579](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820818579) |
| 9 | `bcf0dca466fe339379a1483b24055db8017828ec` | Accepted: 79 pass / 1 skip / 0 fail / 0 flaky. | 12 / 16 | [48814605804](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48814605804) |
| 10 original (superseded) | `09d7a12d8a301f8f42a193caa407f601618ff175` | Red: 83 pass / 0 skip / 1 fail / 1 flaky. | 11 / 16 | [48814614787](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48814614787) |
| 10 correction | `bf62c3ee518831eb1b75cebf36f71f76ecf925c6` | Accepted: 85 pass / 0 skip / 0 fail / 0 flaky. | 11 / 16 | [48820825377](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820825377) |
| 11 | `7bac3486b7557232c9f8b9b169c3ec6435cc9ab0` | Accepted: 60 pass / 1 skip / 0 fail / 0 flaky. | 11 / 16 | [48814621038](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48814621038) |

Every listed run's cleanup succeeded. The original red receipts remain part of the history. Shards 3 and 6 have accepted test-only corrections: Skills [48814040811](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48814040811) used source tree `227659e865098a79d0cec95823f725447f39f968` and passed all 65 cases; research [48815608394](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48815608394) used `a659a5a92ecadc57e175f933cb6c8990beed913d` and passed all 105 cases. The Skills correction scopes the toolbar's Clear filters action and retains its original 108 assertions plus seven additions. Research scopes the intended result controls instead of ambiguous status/busy selectors. These successor receipts do not rewrite the original 64/1 and 102/3 pass/fail results.

Original shard 4 hid the previous file-search result while a replacement response was held. Its minimal repair keeps prior rows visible and disabled only within the existing server/workspace scope, retains the loading and error/retry UI, and prevents stale keyboard/pointer activation. [Successor 48817300903](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48817300903) passed all 66 cases on source tree `a7713a0e422bcb0adc707dc197c2afb73416456a`, preserving the same 11 selected files and existing server-scope controls. All 40 original expectation/poll call sites in the sidebar regression remain, with 13 additive assertions. Test and cleanup succeeded; native runtime was 517.304 seconds. Its production benchmark comparison is recorded separately below.

Original shard 2 exhausted the timeline-history request poll. The passive [diagnostic 48816269474](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48816269474) identified real wheel events trapped by a nested Bash scroller with overscroll containment. The test-only helper correction points to the existing timeline gutter and asserts the nearest scroll owner, preserving real wheel input, the original 28 assertions, held response/SSE controls and budgets. [Successor 48818917924](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48818917924), on source tree `122c539691241fe0fca2471d5197a70febe56bdf`, passed all 33 cases in 215.119 seconds across the same 11 selected files from 16 planned. Test and cleanup succeeded, and its branch was independently absent. Production scroll code is unchanged.

Original shard 8 reported a skill-tree status ambiguity, dark/light activity-label mismatches and the stacked-review filter locator. Original shard 10 reported a hidden agent-picker input and a KPI case that passed only on its third attempt. The reviewed eight-path test/fixture/helper correction preserves production bytes, existing assertions and budgets, and adds one accessibility control case. On final source `813560fb4b5a800fc2f637b2f37d390e3d449fe3`, [shard 8 successor 48820818579](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820818579) passed 54 cases in 329.098 seconds and [shard 10 successor 48820825377](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48820825377) passed 85 cases in 238.768 seconds, both with zero skips, failures or flaky results. Their native file selections remain unchanged, and both workflow/test/cleanup results and branch deletion are confirmed. The original failures and flaky result remain historical evidence.

The 48 default-config exclusions are listed below. Names without a directory prefix are under `e2e/orchestra/`; every entry has the `.spec.ts` suffix. The compliance file is separately enabled; the Atlas cases use the production-channel selection. Discovery and runtime agree, and none of these files is counted as a pass or runtime skip.

| Shard | Omitted files |
| --- | --- |
| 1 | `atlas-v2-translation` |
| 2 | `atlas-measurement`, `atlas-v2-assistive-zoom`, `atlas-v2-execution-race`, `atlas-v2-map-signatures`, `atlas-v2-receipt-refresh` |
| 3 | `e2e/compliance/lucy-c03-axe`, `atlas-own-profile`, `atlas-v2-capture`, `atlas-v2-genesis`, `atlas-v2-migration`, `atlas-v2-unavailable-object` |
| 4 | `atlas-native-finding`, `atlas-v2-budgets`, `atlas-v2-fact-relations`, `atlas-v2-memory-flow`, `atlas-v2-recovery-flow` |
| 5 | `atlas-native-project-switch`, `atlas-v2-canvas`, `atlas-v2-first-use`, `atlas-v2-memory-navigation`, `atlas-v2-screen-route` |
| 6 | `atlas-v2-admission-read`, `atlas-v2-execution-continuity`, `atlas-v2-layout`, `atlas-v2-native-map-entry` |
| 7 | `atlas-v2-activity-intent`, `atlas-v2-english`, `atlas-v2-keyboard-review`, `atlas-v2-modal-finish` |
| 8 | `atlas-snapshot-refresh`, `atlas-v2-continuity`, `atlas-v2-inspector`, `atlas-v2-modal-controls` |
| 9 | `atlas-v2-assistive-input`, `atlas-v2-execution-feedback`, `atlas-v2-map-finish`, `atlas-v2-ownership-flow` |
| 10 | `atlas-ownership-native`, `atlas-v2-coherence`, `atlas-v2-historical-resume`, `atlas-v2-modal-continuation`, `atlas-v2-visual-craft` |
| 11 | `atlas-event-timing`, `atlas-v2-assistive-reader`, `atlas-v2-execution-lifecycle`, `atlas-v2-map-refinement`, `atlas-v2-ownership-write` |

There are two existing runtime skips in accepted shards: `chapter-workspaces.spec.ts` keeps its explicit Escape/tooltip WIP `test.fixme`, and `workflow-review.spec.ts` skips the hidden executions-history case. No new skip is added by this campaign.

Native retries remain 2, workers 1, the suite budget 12 minutes and the default stability reporter retained. The actual Node smoke environment is Node `24.22.3` / Bun `1.3.14`; the ordinary E2E workflow pins Node `24.15`, so the environments are not claimed identical. “Original CI environment” means no Core-preload mutation. Results and selection are retained in logs; this entry point uploads no HTML/trace/screenshot artifacts and has no native E2E Omni receipt gate.

## Production session-tab benchmark

The existing production workload passed before and after the file-browser correction: [baseline 48816093624](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48816093624), snapshot `d58a9f29ae6f5d618f43f45cd315e2ce2f9aa85e` from `e0a9d73`, and [comparison 48817868354](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48817868354), snapshot `43bc5c518398b42556de37a569bbcfb524ce9a45` from source tree `a7713a0e422bcb0adc707dc197c2afb73416456a`. Each run passed two existing cases repeated three times: six executions and 90 diagnostic trials, with no skipped, failed or flaky executions. Both test and cleanup jobs succeeded, and both ephemeral branches were independently absent.

Both runs use identical request/config/scenario/fixture/helper/probe/harness/workflow blobs, the current renderer, production bundle, Node 24.15.0 / Bun 1.3.14, one worker, zero retries and three repetitions. Defaults remain 72 target turns, 12 source turns and 72 review diffs. Every required timing metric is present, and both runs have zero wrong-destination, blank or unknown samples. The medians below each pool 15 native trials (three repetitions of five).

| Scenario | First correct: baseline → candidate, ms | Stable: baseline → candidate, ms |
| --- | ---: | ---: |
| Default cold | 201.2 → 144.5 | 286.4 → 205.2 |
| Default hot | 112.3 → 97.0 | 186.3 → 159.9 |
| Review closed cold | 177.2 → 154.0 | 267.6 → 218.4 |
| Review closed hot | 104.5 → 97.3 | 172.2 → 154.3 |
| Review open cold | 175.6 → 151.5 | 332.2 → 284.0 |
| Review open hot | 133.4 → 105.6 | 204.9 → 176.4 |

Every listed median was lower in the candidate run; this pair shows no observed median slowdown in that workload. The observed ranges overlap, and individual maxima are not uniformly lower. These are sampled DOM timing observations from one CI source pair, not a causal speedup, statistical-significance result or general performance guarantee. The benchmark measures session switching; the held-search behavior is qualified by the separate native browser regression. No extra performance campaign or machine-dependent threshold is introduced.

Raw status-bearing metrics, page records and request/selection/runtime evidence are retained in the workflow artifacts. Downloaded ZIP digests were independently verified: baseline artifact `16539054087`, SHA-256 `e8f37f5dea85a16a68a679313088c6df27468c33c54568be0c2b8512ff88ecf1`; comparison artifact `16538418310`, SHA-256 `9d573e083a72fa908ea1ec8f1c3f2a4f8cb245339bb60e71bc15f28357e527de`. Diagnostic trials and repeated benchmark executions are not added to a unique correctness-test total.

## Integration and acceptance boundary

The documented Linux source scopes are closed at tree `813560fb4b5a800fc2f637b2f37d390e3d449fe3`, through the exact predecessor/correction receipts above. Integration combines its 30 changed source/test/guide paths with only this report, the execution plan and the conformance ledger. Temporary requests and proof wrappers are excluded. [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976) records the resulting head and final Guards, Atlas Guard and Nix outcomes; this frozen report makes no advance claim about those integration checks and needs no follow-up commit to record them.

On 2026-12-11, the owner approved this Common/Core/Claude foundation, its already-qualified WP08 material and private Gemini/GLM implementations/fixtures as a separate delivery. Its [acceptance criteria](execution-plan.md#foundation-delivery-approved-on-2026-12-11) require preservation of the recorded evidence, Claude-only production registration, review and required checks on the exact integrated PR head. This scope decision changes no runtime code or semantic contract and asserts neither a completed merge nor future check results.

These receipts do not establish WP06/WP07 live subscription, attribution or pre-effect enforcement, or mixed-platform epic completion. WP06/WP07 remains mandatory follow-up, and the full epic remains open while its live gates are unresolved.

## Live vendor acceptance

Gemini and GLM remain unregistered. The [execution plan's live gates](execution-plan.md#10-live-provider-admission-checklist-unqualified-until-proven) require official installed-harness/subscription evidence, exact execution attribution, independently effective pre-effect tool authority, continuity and process cleanup. Scripted transports, login completion and requested model intent do not establish these facts.

No authorized subscription account is available for either vendor in this qualification campaign. Live qualification is blocked on that availability as well as the required official entitlement, exact execution-identity and independently effective pre-effect-authority receipts. Keep both vendors unregistered; fixture or browser-login evidence cannot substitute for these missing gates.

The owner-approved foundation may leave draft and merge when its own recorded acceptance criteria are met; unavailable live accounts or outstanding WP06/WP07 evidence do not block that delivery. Gemini and GLM remain private and unregistered until independently qualified. Their live qualification remains mandatory follow-up for full-epic completion, rather than being waived or counted as fixture-only delivery.


## Private adapter continuation (2026-12-12)

The foundation was merged by [PR #1976](https://github.com/gustavomhss/hugr-orchestra/pull/1976) as `cd2f12e432f30f2e8f7e07ac4e66ece719291259`. The preceding report preserves its historical decision and exact-source receipts. The later deliveries below have separate candidate, merge and CI identities.

| Private delivery | Merge in dev | Scoped accepted evidence |
| --- | --- | --- |
| [#1994 — Gemini Core/MCP bridge](https://github.com/gustavomhss/hugr-orchestra/pull/1994) | `83d55dfb50e09af08ec1a9ef2f1978e6b699a4db` | [Linux suite](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48936984573): 63 pass, 0 fail; [Common/Gemini package-native typechecks](https://github.com/gustavomhss/hugr-orchestra/actions/runs/48936988222) and landing guards passed. |
| [#1995 — GLM process/Core/MCP bridge](https://github.com/gustavomhss/hugr-orchestra/pull/1995) | `32494c66a6de0865a0e23dcdb18f3573b9bd5a08` | [GLM Linux suite](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49007329516): 106 pass, 0 fail, 998 assertions; [GLM typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49007333597), [Gemini MCP/runner regressions](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49006789715) (15 pass) and landing guards passed. Common/Gemini typing retains its separate initial-run scope in the PR. |
| [#1996 — GLM main-session tool registration](https://github.com/gustavomhss/hugr-orchestra/pull/1996) | `c9ad352f520fda679c6c678e701c172a71494e04` | [Integrated GLM Linux suite](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011130689): 110 pass, 0 fail, 1,092 assertions, including all 10 runner cases; [GLM typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011134266), [78-rule guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011134242) (0 gates/warnings/errors) and [Atlas guard](https://github.com/gustavomhss/hugr-orchestra/actions/runs/49011134198) passed. |

The #1996 receipts qualify candidate `92b3e12a85f7b997307a7f6123dbbfd16ef764d5`, after integrating the session Core from #1990. Its merged tree `42bf3e7dfca05dadeeb68232902fefedaedccf1d` exactly matches that candidate. The two final CI snapshots are direct children and add only disposable requests/the typecheck wrapper; both test and cleanup workflows succeeded. All six temporary branches for #1996 were independently confirmed absent. Its initial assertion-order failure, one-line test correction and earlier successful candidate remain documented in the PR.

These are actual Core/SQLite/AppProcess/HTTP integrations against scripted protocol peers. Source-supported GLM tool registration is not proof of all installed-vendor native effects. No new authenticated inference, subscription entitlement, actual model attribution or active native-turn lifecycle qualification is claimed. The historical foundation counts and the repeated adapter campaigns must not be added into a unique-test total.

The [current execution checkpoint](execution-plan.md#11-current-continuation-checkpoint-2026-12-12) and [issue #1979](https://github.com/gustavomhss/hugr-orchestra/issues/1979) separate delivered private plumbing from native-effect control, official context/instruction semantics and live A–E admission. Gemini and GLM remain private and unregistered. This addendum changes neither the frozen contract nor its required acceptance evidence.
