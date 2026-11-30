# UX, UI and design remediation

## Scope and evidence boundary

This campaign implements the complete 2026-11-29 audit: **42 findings (3 P1, 27 P2, 12 P3) and 7 separately classified runtime investigations**. The owner authorized all findings, including finishing refinements. The target is `dev`; publishing a production release is outside the request.

The original audit is frozen in [audit.json](audit.json), SHA-256 `f95a30d54d768d0896d16985d5fa9f471769e63f39403d66b99c376b6daf807b`. It is not rewritten to make post-change evidence look like a pre-change reproduction. Every original ID has one owner, an implementation, source/test paths, acceptance notes and proof limits in [status.json](status.json). There are no omitted P3 items or orphan investigation IDs.

The product snapshot used by the initial scoped qualification is remote commit `3f2e62b8735e8cf691db58f793408064444fcf3f` (local commit `6efbc330f47aaac9cbb861f2fe0d589d0f0003fd`), tree `6e322008e7be2b570f01a531095e255c91e38d9a`. The recovery snapshot below continues that work. Git Data publication verified equality of the local and remote trees. Scoped requests add only `.ci-run.json` to the selected product tree; they are recorded separately from product commits.

**This document contains the initial and recovery evidence snapshots prepared before their corresponding full epic gates.** The authoritative full-workflow result, final PR head and merge receipt are recorded on [PR #1769](https://github.com/gustavomhss/hugr-orchestra/pull/1769). A pending gate is not represented as a completed merge in this file, and a failed predecessor workflow is not relabeled green.

## Session recovery — 2026-11-30

The interrupted `xinelo` session had published PR head `16b1900ca3ced2a82681aa03aa669a321a317f87`. Five subsequent repairs survived as ancestors of scoped CI commits, ending at product commit `236dc0ce157fd40c0cad3e5fc0283a576ddad451`: release fixture inputs, toolkit startup synchronization, heartbeat Markdown readiness, Board router context, and settings/Schedule keyboard readiness. All five scoped workflows passed. The [recovery qualification](recovery-qualification.json) records their exact commits and runs.

The original [full test run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46365207456) completed with **98 jobs: 83 success, 14 failure and 1 skipped**. Those failures remain recorded. The recovery includes current `dev` at `75d8bd7e7bad7976936e35d729ea6d01169b9754`, including upstream Monitor/startup, Genesis and desktop/release changes, without attributing them to this campaign.

The recovered product source is **`6e1e66e6d25fc8d534691284fa42a5e8f13b935b`**, tree **`f852e3a25350002e19f8601596f41f3ffbb0d869`**. It completes seven terminal accessibility strings in the 60 previously missing locale files (420 additions; English and existing Brazilian Portuguese unchanged). [Localization notes](recovery-localization-review.md) retain source and language-review limits. Eight oversized changed files now delegate bounded responsibilities to separate modules while preserving public exports, reactive ownership and test assertions. No guard waiver or acceptance criterion was weakened.

The [focused CI receipt](recovery-focused-qualification.json) verifies **71 leaf cases passed** in [units/browser fixtures](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46472591381), and **79 passed / 1 expected skip** in [eight production E2E specs](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46472602182), with one worker and zero retries. The three Board harness wrappers are excluded from the leaf count. The skip is the existing Agents Escape/WIP-tooltip case, unavailable in production. Both CI trees differ from the product only by their request file.

App-shell (including E2E) and session-UI typechecks passed. Canonical client generation produced no diff. Product-head guardrails reported 78 rules, 293 changed paths and zero gate/warn findings or errors. Godfile reported 6,567 source files, 353 existing/allowed warnings and zero errors. No tests ran locally. [Independent source review](recovery-source-review.json) preserves all 49 IDs, all 185 acceptance strings and the original audit digest. [Root visual review](recovery-visual-review.json) records 13 personally inspected original captures and their artifact hashes, covering Agents, Home/KPIs, project pickers, Brazilian Portuguese units and English fallback in RTL.

The fresh integration benchmark pair is preserved in [recovery before](recovery-performance-before.json) and [recovery after](recovery-performance-after.json), with all raw records, [derived comparisons](recovery-performance-comparison.json) and [review limits](recovery-performance-review.md). It compares the recovered integration before the final extractions with the final product on the same dependency lock and benchmark harness. Historical after5 below remains a separate observation. The renewed full epic gate and merge receipt are authoritative on the linked PR; this snapshot does not claim their completion. Both new benchmark runs passed 18/18 executions, with zero retries and all 120 metric records. Streaming medians under artificial 30× CPU throttling were 51.4191/52.8984/65.1485 seconds before and 44.6523/42.9907/51.5425 seconds after. The new after is lower than its integration reference but 6.30–10.25% higher than historical after5; Azure/AWS runner and integration differences prevent a causal speedup or equivalence claim.

## Integration repairs and final candidate — 2026-11-30

The first renewed [full run 46476843744](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46476843744) ended with **98 jobs: 89 success, 6 failure, 2 cancelled and 1 conditional skip**. Its [failed receipt](recovery-full-gate-failed.json) preserves all nine E2E receipts: 694 passed, 3 pre-existing skips, 2 failures and 1 flaky case. The other applicable workflows passed for that earlier head; their [separate receipt](recovery-full-other-gates.json) does not override the failed test gate.

The receipt references its historical Windows Core11 log by exact hash, byte count and immutable source pointer. The [original receipt at ae949d3](https://github.com/gustavomhss/hugr-orchestra/blob/ae949d3dcdfda5847d8d37f32becb670e6dfc70f/docs/qa/ux-ui-design/2026-11-29/recovery-full-gate-failed.json) retains the complete inline log at `/failures/0/log`; UTF-8 encoding that original JSON string without adding a newline reconstructs the preserved `.log` bytes. The manifest records both receipt hashes and explicitly declares this transformation. This evidence-packaging correction follows the final Core3 source-inventory failure; its guard, ledger, runtime and test oracles are unchanged. The full gate remains required.

The six failing jobs reduce to five problem groups: activity test identity on Windows, Replay/live-motion E2E synchronization, the planner inventory on both systems, module ownership/public imports, and compiled CLI fixture layout on Windows. [Repair review](recovery-integration-repairs.json) separates observed evidence from inferred mechanisms. The follow-up production E2E also exposed an unconditional expectation for development-only WIP marks; its failed 37/39 predecessor remains preserved. The corrected test requires WIP absence in production and retains presence/contrast assertions in development.

| Focused qualification | Result |
|---|---|
| Activity observations, Linux and Windows | 11 passed/1 Windows-only skip on Linux; 12 passed on Windows |
| Original 57-file Windows Core11 selection | 550 passed, 22 existing skips, zero failures |
| Planner, Linux and Windows | 28/28 on each system |
| CLI entrypoint and server lifecycle, both systems | 3/3 on each system |
| Compiled Windows CLI | 5/5 |
| Two complete production E2E specs | 39/39, one worker, zero retries/skips/flakes |
| Original cancelled Maestro files, unchanged | 27/27 and 6/6 on Windows |

[Exact run identities and outcomes](recovery-repair-ci-qualification.json), [final E2E evidence](recovery-repair-e2e-qualified.json) and [Maestro evidence](recovery-maestro-qualification.json) preserve the original failures and cancellations. Repeated executions are not added as unique coverage. The Maestro scoped jobs have the existing 45-minute workflow budget; their success does not replace the full workflow's ten-minute gate. No timeout, retry, skip or waiver was added.

The final candidate source is 9cbc959a8447f8a71db23e84c463a44a6b93dc6d, tree 577470987b834fe71fcc743cb0dffdd9a02def14. It integrates current dev b93b5163afa98296b3682cbdac7159d5cd2df70c. That upstream advance changes history only: its tree equals the previous base, and the candidate tree equals the product qualified by the 39/39 E2E run. The [source review](recovery-repair-source-review.json) records 11 repaired files, only two production files, and preserved binding identity. The boundary ledger loses one obsolete entry and gains none.

The [root visual review](recovery-repair-visual-review.json) records eight personally viewed unique images, separately from automated behavior. Eight contrast reports contain 152 target records, all meeting their recorded minimum. Source correctness, static images, automated behavior and native-platform proof remain distinct. The frontend, renderer, benchmark and dependency lock are unchanged by these integration repairs, so the existing performance observations and their unfavorable historical comparisons remain applicable within their recorded scope.

**A new complete epic gate is still required for this candidate and the documentation commit that carries these receipts. That commit also rewords one non-executing test comment after the wip-marker guard matched the product term at the start of the comment; no rule or assertion is changed.** The exact head/base, checkout, complete outcomes, reuse origins and eventual merge are recorded on [PR #1769](https://github.com/gustavomhss/hugr-orchestra/pull/1769). [Integration summary and receipt hashes](recovery-integration-summary.json) connect this snapshot to the immutable audit and prior evidence.

## Interface follow-up and preserved qualification — 2026-11-30

The next [complete run 46490169555](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46490169555) also ended **failure: 98 jobs, 92 success, 4 failure, 1 cancelled and 1 conditional Atlas skip**. Its head was `ae949d3dcdfda5847d8d37f32becb670e6dfc70f`, base `b93b5163afa98296b3682cbdac7159d5cd2df70c`, and verified merge checkout `d1488c4a79098fdddb8ecc131dfb04c84c7d5e53`. The [failed full receipt](recovery-followup-full-gate-failed.json) preserves nine newly executed E2E shards: **700 unique cases, 695 passed, 3 existing skips and 2 flaky**, with 700 attempts across 697 executed cases. All 700 IDs equal the preceding full selection. The clean validator rejected the two unstable shards. The [other applicable gates](recovery-followup-other-gates.json) passed for this predecessor checkout only; they do not qualify a later source or override the failed test workflow.

The two unit failures came from the documentary scope-inventory issue described above. Its [both-OS focused qualification](recovery-followup-evidence-scope.json) passed the same 14 cases on Linux and Windows, without failures or skips. The historical log remains reconstructable from the immutable original receipt and verified bytes; neither the inventory guard nor its allowlist changed.

Two real interface races were repaired. A profile gesture previously requested selection immediately and again after menu closure, so cancelling quickly could reopen the confirmation. Selection is now requested once; opening and remembering the project occurs only in the accepted callback. Deferred tab and focus work retains request, component, selection and route checks. Atlas now captures wheel/pointer intent before its canvas library stops propagation, preventing later automatic fits from resetting a manually chosen view. The affected user guides were clarified.

The [negative control](recovery-followup-negative-control.json) ran the strengthened regression specs against the unfixed product: **38 passed and 3 expected failures, zero retries**. It reproduced the original and forced-order profile failures and the graph transform reset. The [seven-spec positive run](recovery-followup-interface-failed.json) then passed all 41 shared cases once, including those three failures, but the entire selection remained **87 passed / 1 failed**. Its light evidence-dialog keyboard case retained the original draft instead of appending the requested text. That failed predecessor remains unchanged.

Pinned Kobalte source and the trace support a test-readiness race with delayed initial dialog focus. The actual activation target was not instrumented; Cancel activation remains an inference. The correction waits for initial Cancel focus, tabs to Add to draft, asserts that focus, then presses Enter. It preserves all original text, settled-callback, final-focus, accessibility and contrast oracles. The [complete accessibility spec](recovery-followup-keyboard-qualified.json) passed **12/12, one worker, zero retries/skips/flakes**, with successful cleanup and unchanged case identities. Its eight computed-contrast reports contain 152 targets meeting their recorded minimums. The successful spec produced no new PNG, trace or video.

The source candidate is **`e6c83681625d3194ae498fd6f1004e98e8e11f45`**, tree **`80bc15ae364060abd60376a3fdfa3461c2ce621e`**. [Repair and publication evidence](recovery-followup-repairs.json) preserves source identities, reviewed file hashes, independent reviews and canonical local typechecks. No local repository tests ran. [Root visual review](recovery-followup-visual-review.json) separately records three original images from the 87/88 run, including the failed light evidence state; those stills do not prove the temporal behaviors or whole-run success.

Windows Maestro2 was cancelled after 614 seconds, with 345 seconds in setup and only 216 seconds in the test step. Dependency installation took 312.26 seconds; F4 passed, while the following case produced no final result. The [setup diagnosis](recovery-followup-windows-setup.json) distinguishes observed cancellation from the timing-based deadline inference. It proves neither a hang nor completion. The same cold cache key occurred in the passing Maestro1 job with a shorter installation. Setup, cache policy, lifecycle scripts, planner, timeouts and retries remain unchanged; the next full run is not promised a warm cache.

The coverage index now includes the previously omitted VIS-04 criterion 4 limitation, copied verbatim from the existing status object. The existing summary count of 31 was correct for its selected limitation categories; only the 30-entry index was incomplete. **All 185 acceptance objects, all 49 IDs and the original audit digest remain unchanged.** Native-platform limits, P1 partial proofs and source-shared-contract boundaries remain explicit. The benchmark pair still measures source `6e1e66e6`; these later profile and graph repairs are functionally qualified and do not introduce a new performance claim. Unfavorable historical comparisons and runner confounds remain preserved.

[Follow-up summary and hashes](recovery-followup-summary.json) bind these receipts. **The complete gate for the combined source and this documentation is still required.** Its exact head/base, actual checkouts, reuse origins, complete outcomes and any eventual merge are recorded on [PR #1769](https://github.com/gustavomhss/hugr-orchestra/pull/1769). This pre-gate snapshot does not claim a successful full gate or completed merge.

## Product changes

### Continuity and recovery

Plugins now distinguish an unconfirmed catalog from confirmed absence, block writes while the original contents are unknown, support rereading, retain failed edits, and wait for the desktop storage write acknowledgement. Queued writes preserve their owner and ordering across chapter remounts.

Inbox projects saved drafts through the public DTO and restores them after navigation/reload. Drafts have a discoverable filter and clear storage copy. Clean editors adopt remote draft changes; dirty local edits remain protected. Decision and delivery actions open the exact Board target and preserve return context. Resolved, missing and unavailable targets receive contextual recovery.

Skills and MCP retain confirmed cards and search during failed refreshes. Detail reads have their own progress/error surface. Retry restores focus only while it still owns the user's intent. Needs you and response history distinguish loading, unknown, partial, confirmed empty and complete results; one failed project cannot erase another project's confirmed state.

Agents and `.env` editing now offer contextual Save/Download, Discard and Keep editing decisions. The `.env` protection keeps values in memory and introduces no automatic secret persistence. Slow chapter loading has contextual feedback and an error boundary. Models distinguish failed reads from a confirmed empty catalog. Blank server URLs keep their form open and explain the invalid field. Inbox Clear filters removes exactly the promised filters.

### Mutations and interaction

Atlas, Schedule and provider authentication protect pending operations, deduplicate submission, preserve failed input and keep late callbacks scoped to their initiating dialog. Schedule removal names the task and project, uses an explicit destructive verb and focuses Cancel initially. Shared dialog ownership prevents an old completion from closing a later dialog.

Resize separators expose their identity, orientation, values and limits to accessibility APIs; support keyboard sizing/reset/collapse and pointer cancellation; restore global styles on cancellation or unmount; and provide larger coarse-pointer targets. Hooks and Dock modes use standard tab navigation. Workflow N is scoped to the focused plan and excluded from editable fields, menus and dialogs.

Composer suggestions expose the active option while preserving editing focus. Toolbar DOM order follows visual order in LTR and RTL, and the composer reflows in narrow/short windows. Jump to latest leaves the focus and hit-test order when hidden and returns focus safely when it disappears. Reduced motion updates live for scrolling, task indicators and Atlas navigation. Readonly task checkboxes preserve their native state and visible focus.

Hooks condition rows retain DOM identity, selection and full saved values through sequential editing. The terminal has a localized input name, a documented keyboard exit to Read output, a readonly view of the rendered buffer and focus continuity during reconnection. Terminal creation failures use understandable recovery copy while keeping diagnostics available in a collapsed section. The toast is brief while the initiating Dock still owns persistent inline recovery; legacy callers and late failures retain complete guidance in the toast. Dismissing the brief toast leaves the inline action available.

At heights up to 500px, the timeline title participates in normal flow, the obsolete sticky offset is removed, and composer/virtualizer padding leaves room to read. Larger windows keep their existing geometry. Timeline keyboard requests go through the virtualizer so row remeasurement cannot interrupt smooth Home/End; relative destinations are clamped by its existing API. Live resizing, nested scroll ownership and both motion preferences have dedicated receipts.

### Visual system and finishing

Primary actions, selected labels and status fills use semantic foreground/background pairs. The canonical palette generator covers the authored Atlas/Relay/Actions styles, validates base and generated palettes, and preserves dark modal surfaces. Runtime checks measure real enabled, hover, pressed and keyboard-focus states; generator negative controls guard against pale-modal and low-contrast regressions.

Atlas supplies complete default roles and updates mounted canvases when appearance or reduced-motion preference changes. Board progress labels either fit completely or are hidden as decorative duplicates while the adjacent count remains available. Equivalent primary submits in Home, Schedule, replay and provider dialogs share geometry and treatment. Secondary and destructive actions retain their own semantics.

Local pipelines have one masthead and measured spacing. Home labels token consumption accurately in EN/pt-BR, including exports; it introduces no productivity or monetary claim. English fallback text is isolated correctly in RTL layouts. RAG terminology consistently names chunks/trechos, embeddings and the effect of maintenance actions. Title tracking, legacy dialog paint ownership, plural counts, short-window reading space and session recovery text received additional capture-driven finishing passes.

Actual captures exposed a separate paint-order defect: the session glass tint covered unpositioned new-session and recovery content even though computed CSS colors had good contrast. Those content roots now sit above the tint and below the edge layer. The 12 inspected label areas measured 8.50–15.28:1 after normalization; earlier recovery glyphs measured only 1.12–1.63:1. An initial raster oracle had a byte-normalization error, was explicitly rejected and then corrected. Close4 validates the corrected measurement. The sample detects the observed text washout; it does not certify every glyph pixel or the entire gradient.

## Qualification

Tests run through GitHub Actions, as required by this repository. No tests ran on the owner's local machine. Local verification consists of relevant TypeScript checks, canonical code generation, source review, artifact inspection, diff checks and the repository guardrail engine. Canonical palette regeneration produced no unexplained diff. The full epic workflow also qualifies unaffected integrations and Windows unit lanes under the repository's normal policy.

| Scoped run | Workflow result | Recorded cases |
|---|---|---|
| [ux-app1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46347791076) | failure | 26 passed / 0 failed |
| [ux-core1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46347799744) | success | 37 passed / 0 failed |
| [ux-app2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46348724062) | success | 35 passed / 0 failed |
| [ux-desk2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46348727572) | success | 5 passed / 0 failed |
| [ux-intunit1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46349882408) | success | 5 passed / 0 failed |
| [ux-session1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46349886610) | success | 18 passed / 0 failed |
| [ux-flows3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46352134810) | success | 77 passed / 0 failed / 1 skipped |
| [ux-web3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46352140711) | success | 37 passed / 0 failed |
| [ux-vis2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46354002787) | failure | 90 passed / 2 failed |
| [ux-int3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46354006380) | failure | 36 passed / 3 failed |
| [ux-pal2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46354010883) | success | 25 passed / 0 failed |
| [ux-after1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46354016076) | success | 18 passed / 0 failed |
| [ux-close1](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46356448933) | failure | 83 passed / 2 failed |
| [ux-scroll3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46356452318) | failure | 18 passed / 3 failed |
| [ux-after2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46356455850) | success | 18 passed / 0 failed |
| [ux-before-control](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46357466940) | success | 18 passed / 0 failed |
| [ux-close2](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46358715367) | success | 41 passed / 0 failed |
| [ux-scroll4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46358721122) | success | 21 passed / 0 failed |
| [ux-after3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46358724346) | success | 18 passed / 0 failed |
| [ux-close3](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46360114947) | success | 40 passed / 0 failed |
| [ux-after4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46360118487) | success | 18 passed / 0 failed |
| [ux-close4](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46361385372) | success | 27 passed / 0 failed |
| [ux-terminal-final](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46362698041) | success | 4 passed / 0 failed |
| [ux-after5](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46362703262) | success | 18 passed / 0 failed |

The run ledger, exact commits, requests, artifact IDs/digests and correction notes are in [ci-ledger.json](ci-ledger.json). [runtime-receipts.json](runtime-receipts.json) records actual per-case outcomes from the latest report of each relevant file; the original artifacts retain historical traces, screenshots and complete reports. Passing cases in a failed broader run are identified as such. Counts from successive runs are not added together as unique tests.

The failed app1 workflow still contains 26 valid Atlas-state and Inbox-model unit cases. App2 reruns the browser subset, not those units. The failing visual and interaction predecessors remain in the ledger with their concrete source or oracle corrections; their successful sibling cases are not presented as whole-workflow success.

One pre-existing Agents case is marked `fixme`: Escape while a WIP navigation tooltip is shown. Production hides that tooltip, so the scenario is unavailable there. It is recorded as skipped, not as passed and not as a demonstrated unresolved product defect.

## Performance

Session changes are qualified with the same production six-case benchmark before and after: current renderer, one worker, three repetitions, the same fixtures and configuration. The baseline is [run 46346129104](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46346129104) at `42a8083efa107c91967685f12e89f4ca38da0c9b`; product code is the audit base, with only the documented benchmark fixture repair.

[performance-before.json](performance-before.json) and [performance-after.json](performance-after.json) preserve every `BENCHMARK` and `BENCHMARK_PAGE` record losslessly, with exact CI and artifact identity. The unchanged-baseline control and all four intermediate after runs remain separate observations; no favorable run silently replaces an earlier result. The [independent performance report](performance-review.md), [derived comparison](performance-comparison.json) and [source review](performance-source-review.json) document the calculations and limits.

These are CPU-throttled stress scenarios, not normal production response-time promises. Completion and metric collection are gates. The repository does not define a machine-independent timing threshold, and this campaign does not invent one. Cross-run infrastructure differences and any observed timing increase must be reported before drawing a causal performance conclusion.

### Initial production qualification (before recovery)

The initial source snapshot `3f2e62b8735e8cf691db58f793408064444fcf3f` passed the repository's production performance gates in [run 46362703262](https://github.com/gustavomhss/hugr-orchestra/actions/runs/46362703262/job/141661242135): **18/18 executions, zero retries**, with 18 BENCHMARK and 102 BENCHMARK_PAGE records. These gates require scenario completion and metric collection; they do not introduce machine-dependent timing thresholds. The harness, fixtures, renderer, browser configuration and serial execution settings are unchanged.

Streaming values below are the **median of three completion observations, in seconds, under artificial 30× CPU throttling**. They are not normal user-device latency.

| Scenario | Original baseline | Before-control | Final after5 |
|---|---|---|---|
| Review closed, no diffs | 43.6040 | 42.1156 | 40.5024 |
| Review closed, 72 diffs | 42.4065 | 41.8315 | 40.4434 |
| Review open, 72 diffs | 52.6987 | 46.9583 | 47.1644 |

Final streaming differences versus the control are −3.83%, −3.32% and +0.44%. All streams delivered 160 deltas, with no pending deltas, row/markdown replacement, measured blank samples or bottom drift. The larger slowdowns observed in after1/after3 were not reproduced in the final receipt. All seven observations—original, contemporary control and after1–5—remain preserved; the faster after4 does not replace after5.

For session tabs, the primary aggregation is the **median of three within-repeat medians**, each containing five observations. Final medians range from 108.4 to 195.4 ms and are 0.67–5.57% below the control, with overlapping ranges. The pooled15 medians are also reported explicitly; their differences can materially change the comparison, as after4 demonstrated. Raw values, ranges and both aggregations remain in the [comparison](performance-comparison.json).

Runners were not paired: original/control used AWS us-east-1, after1/after3 used different Azure regions, and after4/after5 used AWS us-west-2. Software versions matched, but CPU model and load were not recorded. The evidence supports the stated gates and scenario-specific observations, without attributing causality, claiming statistical equivalence or asserting universal absence of regressions. The [narrative](performance-review.md) documents confounds, source review and limits.


## Interpretation and remaining proof limits

The production frontend is exercised in Linux Chromium with controlled server DTOs and delayed/error responses. Real DOM, focus, hit-testing, canvas pixels, computed CSS, Ghostty rendering and WebSocket behavior are tested where the scenarios require them. These receipts do not claim real external OAuth, provider billing or a successful native filesystem save.

Native macOS VoiceOver, operating-system IME, physical touch/pen and native browser/OS zoom are not qualified by this environment. Chromium accessibility output, CDP composition, coarse-pointer emulation and CSS zoom are useful browser evidence with narrower scope. Dedicated terminal cursor/grid alignment at a larger native font/zoom remains a platform proof limitation.

The legacy `text-20-medium` new-session consumer is unreachable in the current V2 route. Its token is validated as CSS without reactivating dead UI; live 16px consumers and current draft/fallback screens provide rendered evidence. Home has no real Arabic translation for the audited strings, so tests verify English fallback in RTL rather than fabricating translation coverage. The audit's monetary criterion is conditional and not applicable because no monetary metric was introduced.

Some acceptance criteria rely partly on a reviewed shared component contract rather than a separate execution of every variant. [status.json](status.json) preserves those distinctions per criterion. Source correctness, runtime checks, image inspection and native-platform qualification are not treated as interchangeable evidence.

## Review material

- [Recovery qualification](recovery-qualification.json), [focused CI](recovery-focused-qualification.json), [source review](recovery-source-review.json), [visual review](recovery-visual-review.json) and [localization notes](recovery-localization-review.md): continuation of the interrupted session, preserving failed predecessors and original proof boundaries.
- [Recovery performance review](recovery-performance-review.md) and [comparison](recovery-performance-comparison.json): the new integration pair with exact source identity and lossless raw records.
- [Original audit](audit.json): original severity, evidence, proposal and acceptance criteria.
- [Per-item disposition](status.json): all 49 IDs, implementation and qualification limits.
- [Run ledger](ci-ledger.json) and [latest per-case receipts](runtime-receipts.json): exact versions and actual outcomes.
- [Root image review](visual-review-root.json): images personally inspected, artifact hashes and scope notes.
- [Independent image review](visual-review-independent.json) and [flow image review](visual-review-flows.json): inspected originals and narrowly stated visual acceptance.
- [Independent coverage](coverage-review.json) and [source reviews](independent-source-reviews.json): all original acceptance criteria, later corrections and historical review snapshots.
- [Glass paint evidence](glass-paint-evidence.json): actual before counterproof, independent after pixels and the corrected CI oracle.
- [Performance review](performance-review.md) and [derived data](performance-comparison.json): all seven jobs, both references and explicit aggregation methods; raw values remain in the per-run performance JSON files.

The guides and relevant maintenance contracts were updated with the changed behavior. The work does not change PTY engine ownership or publish a release.
