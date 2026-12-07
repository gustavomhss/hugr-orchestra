# Internal modularity qualification

This packet records the implementation of the [frozen modularity contracts](../../modularity-contracts.md) for [PR #1900](https://github.com/gustavomhss/hugr-orchestra/pull/1900). It distinguishes source review, actual CI execution, validated cache reuse and diagnostic observations. It does not claim a fully green repository E2E suite.

The original baseline is `96433910c3c3ba1f72f336e830d6576e1971f79a`. The first composed full Linux run tested `f7c70ab38a3bc58545d45e7e7fe65e9d35f59618`. The later reviewed source `f766a88f64253e20adce47362723ea856af7228b`, tree `d368b11365030f902e4f2b539d930b8ce748696a`, differs from that product only in the append-only A7–A9 contract and three corrected tests. Every execution below keeps its actual source identity; a source equality argument is not a new execution.

## Delivered architecture

| Requirement | Implemented change | Preservation boundary |
| --- | --- | --- |
| Plugin declarations must not load the boot assembler. | A canonical definition leaf serves the 39 declarators; the assembler retains the ordered composition. | Plugin identities, registration order, rollback, locks and child scopes remain with the original owner. |
| Domain contracts must not load their consuming implementation. | Six Core contract/facade cuts and five retargeted public readers remove reverse value edges. | Existing public namespace properties, constructors, branded data and error identities remain compatible. |
| Safety adapters must not load the policy orchestrator. | Contract and inspection leaves serve the twelve adapters. | Policy, authority, lazy hook lookup, canonical References, private maps and cleanup remain unchanged. |
| UI and Desktop code need cohesive private owners. | Board controller, Session actions, Session projection, sync event routing and owned Activity transport have explicit private boundaries. | Original reactive ownership, live getters, event order, authenticated request regimes and teardown stay in their original scopes. |
| A workspace entry needs a real runnable test path. | R16 validates actual test commands/Turbo tasks or a connected independent runner. Rag and five existing modules join the real task graph. | No declaration-only substitute, added admission waiver or new dependency. External producer inputs participate in cache identity. |
| Public export policy must be complete and reproducible. | R17 derives Schema/Protocol entries from the existing source inventory and adds five missing mappings. | All 190 prior mappings and all Schema/Protocol source definitions are preserved. |
| Extracted boundaries must remain enforceable. | R18 uses the existing registry and resolver to check 21 explicit dependency rules. | No parallel registry or new boundary waiver; calculated loaders are reported as limits, not guessed. |
| Contributors need clear placement and verification instructions. | Existing contribution and package guides describe ownership, exports, test admission and applicable commands. | New features start inside a cohesive existing owner unless they need an independently justified package. |

The changes follow the independence axiom by separating contracts from composition and retaining one owner for each lifetime or mutable resource. They reduce coupling without adding service layers, runtime registrations or duplicate canonical values. Structural constraints compose after their corresponding production cuts.

## Measured structural result

| Measure | Before | Reviewed result |
| --- | ---: | ---: |
| Core file-level static value-import/reexport strongly connected components | 8 | 0 |
| Static value cycles between the 34 packages | 0 | 0 |
| Explicit boundary debt | 89 | 82 |
| New boundary waivers | — | 0 |
| Preserved existing Schema/Protocol export mappings | 190 | 190 |
| Added missing mappings | — | 5 |

Exactly two R5 and five R7 ledger rows disappeared because the corresponding source imports were corrected. The full boundary gate reported 82 ledgered findings, zero new findings and zero stale entries. Three calculated provider loaders remain explicit analysis limits. Aggregating files into Core domains still produces two domain-level cycles; that is a different graph and is not presented as eliminated. Dynamic/lazy execution cycles are outside the static SCC claim.

Several facades became smaller while retaining their original entry points. Nonblank lines changed as follows: ToolSafety 688→405, ReviewAnalyze 816→803, Session page 2,168→1,855, ServerSession 1,086→737, ServerSync 741→666, Board 1,302→1,013 and owned server 1,044→446. Large legacy files remain. The existing 500-line target and 750-line hard limit were not changed.

The independent preservation review compared path, mode and blob identity. It retained all 194 Schema/Protocol source files, 99 Client files including generated output, 3,719 native files, 118 storage/database/migration/SQL files, five lockfiles and 251 shipped specialist/Maestro payload files. The 394 skill bodies outside the two explicitly allowed maintenance locators are unchanged. Those two locators reflect source ownership; they do not change operational instructions.

See the [original composed source review](source-review-f7c70ab3.json), the [A7–A9 source closure](source-review-f766a88f.json) and the [current-dev integration closure](source-review-9fc6c298.json). These retain their original capture identifiers and are source proofs, not runtime test claims.

## Linux qualification and bounded corrections

All tests, installs, builds, typechecks and repository gates in this campaign ran on Linux CI. Local work was limited to source/Git inspection, artifact analysis and reviewed edits. Temporary qualification commits contain a sole product parent plus their declared request/wrapper or workflow delta; temporary drivers are not part of the product PR.

The [full Linux run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47723152136) completed 54 jobs: **50 succeeded and four failed**. It selected all 39 canonical Linux unit rows, all eleven E2E shards and four preparation/Atlas/Omni jobs. Windows was not selected. The full result remains failed in the evidence, even after narrower corrections.

Three failures were reproduced on the original baseline and corrected under frozen A7–A9:

| Failure | Bounded correction | Focused actual result |
| --- | --- | --- |
| Core control discovery classified two immutable archived log fields as an operational source. | Require the exact complete receipt bytes and exact fields before excluding that one historical artifact; retain the closed operational map and add negative mutations. | Entire control file: 15 passed, zero failed. |
| Script expected two artifact jobs to use one checkout role, although the existing native job deliberately uses a validated immutable proof head. | Assert the exact two roles, active preflight/HEAD checks, read-only cache and disabled credential persistence; add 19 negative YAML mutations. | Four tests passed, zero failed; all negative variants executed inside the fourth case. |
| Three Atlas browser tests used a shared mount fixture that omitted a required coverage prop. | Add the same explicit partial-coverage fixture already supplied by the real caller and sibling test component. | Three passed, zero failed; original assertions retained. |

The remaining unresolved finding from the full run is the old nine-case Atlas E2E file. Its source, Atlas implementation and default configuration are unchanged by this refactor. An original-baseline production diagnostic passed one case and failed eight. A separate original-baseline diagnostic under the exact default/dev configuration reproduced two selected failures, with three attempts each: the removed context-rail selector and the old no-Atlas server message. That second result establishes those two same-configuration baseline failures; it does not pretend to execute all nine cases.

The legacy Atlas file remains tracked, admitted and unmodified. Its migration requires a separate functional coverage contract because old navigation and route expectations do not map one-for-one to the current interface. Existing V2 specs do not by themselves prove equivalent execution: several are restricted to the production channel. This campaign does not delete, skip, rename or weaken those tests.

The remainder qualification is explicitly partial: the real planner must reproduce the original fifteen paths; the command receives the fourteen other paths, including four production-only files that the unchanged default configuration filters out. Its real listing and execution are compared by case ID/file. It neither reads nor publishes a full-shard PASS cache. The earlier full-run verdict and omitted legacy coverage remain visible.

The [current-dev recovery run](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47729964943) completed seven successful jobs and one E2E job that failed only at receipt upload. Its actual executions are recorded in [linux-recovery.json](linux-recovery.json):

| Current-product execution | Observed result | Attribution |
| --- | --- | --- |
| Core 4/17 | 485 passed, three skipped, zero failed; 670 native spawns, zero delegation. | Actual Turbo MISS. The changed size weighting moved the A7 file elsewhere, so this row alone was not accepted as its proof. |
| App browser 3/3 | 307 passed, zero failed across 43 files. | A9's three cases actually executed. Nested child-runner results are not added again. |
| Other packages | Seventeen tasks, all MISS; 2,151 passed, 31 skipped, zero failed. | A8's four cases and all five newly admitted A6 tasks actually executed. These totals overlap the earlier focused receipts. |
| Atlas product lane | 4,603 passed, seventeen skipped, three todo. | Separate runner result; it does not qualify the old Atlas UI E2E contract. |
| Partial E2E remainder | Sixty passed; zero skips, retries or flaky cases. | Real execution of the ten default-channel files, with no PASS cache reuse/publication. |

The last E2E upload selected a hidden evidence directory while hidden-file upload was disabled. The Playwright artifact itself was retained and its ZIP digest verified. Its original HTML and embedded JSON independently retain all sixty unique case IDs, one passing attempt each, and the separate product/driver identities. The [reconstructed case receipt](e2e-remainder-cases.json) and [observed CI events](e2e-remainder-events.json) state their origins explicitly. The original auxiliary `list.json` and `stability.json` were not retained; only their observed hash/validation and the retained report support this reconstruction. The job remains failed on upload. No successful test lane was rerun merely to replace that job color.

A7 received a separate [actual canonical Core 8/17 execution](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47731469577/job/146341724422). The real CI planner and effective command selected the same 55 files, loaded the complete A7 file, and recorded a Turbo MISS. The containing invocation passed 424 tests, skipped two and failed none, with 346 native spawns and zero delegation. The source has fifteen unconditional A7 cases and no name filter was applied; no individual footer suppressed by `--only-failures` is invented. [a7-current-lane.json](a7-current-lane.json) closes this obligation separately from the earlier nominal Core 4 recovery. Neither partial run replaces the original full-suite result.

The five newly admitted A6 module tasks executed in the full other-packages lane with actual cache misses: app-dock 112, capability-assets 14, continuity 23, janitor 19 and Omni campaign 13 passing tests, for 181 passes in eighteen files. Four platform-specific cases are not registered on Linux. The overall lane still failed its separate old Script assertion; a passing subtask is not a passing lane. The campaign suite made zero Omni spawns and does not prove native enforcement.

Earlier scoped suites cover plugin boot, canonical contract identity, safety/sandbox, Server/SDK consumers, Board, Session actions and projection, Desktop transport, Rag, Schema, Protocol, admission and producer cache invalidation. The [historical slice receipt](historical-slices.json) names their exact commits, jobs and results without adding overlapping or nested test counts into an invented unique total. The [A6–A9 receipt](a6-a9-receipt.json) preserves the earlier failures, baseline reproductions and focused corrections. Core safety and canonical Core shard evidence distinguish actual Omni spawning from tests for which it is not applicable.

A5 also fixed a real pre-existing Desktop cancellation hang, first reproduced through the public API on both original and extracted source. The existing request promise now observes its own deadline's abort and removes the listener in `finally`. Transport cancellation, authentication, body limits, catch behavior and 25,000/12,000 ms deadlines remain unchanged. The real transport case requires the public call to settle with refusal (`undefined`) while the authenticated server response is still held, then verifies a subsequent normal request. The full eight-file Desktop selection passed 42 tests, the public-API diagnostic passed and the owning typecheck passed.

Nine owner typechecks passed on the composed implementation. Relevant Desktop/Script typechecks were repeated for A5/A6, and Script, Core and App commands all exited zero after A7–A9. Final contract review identified two explicitly required consumers absent from the nine-owner selection. [Maestro and CLI then both passed](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47730817031/job/146339527634) their actual canonical `tsgo --noEmit` commands on product `9fc6c298`: 24,907 ms and 45,621 ms, respectively, each exit zero. The campaign therefore has actual typecheck receipts for all eleven named owners. These receipts retain their tested parents; they are not relabeled as new executions after documentation changes.

## Production benchmark interpretation

The baseline and candidate each completed the same 33 production benchmark cases, including streaming history, research payload and navigation. All candidate cases passed without retries. The nine timeline repetitions per product recorded all 160 delivered events with none pending. The research cases reached stream index 160 and their spec asserted zero pending events, but their shared stream does not emit a delivered-event counter. Bottom anchoring remained zero. Two candidate measurements differed by 56 pixels in total/virtual height, so pixel identity and absence of flicker are not claimed.

Initial and repeated separate-runner Home measurements showed slower tab closing. A bounded bisection found similarly high values before the final Session cuts, and one same-runner A1–B1–B2–A2 observation then measured all four builds under the same request, nine cases each. All 36 cases passed without skips or retries, and their 72 raw metric records match the retained logs and artifact.

The two paired contrasts for the first complete DOM observation after closing point in opposite directions: A1→B1 was 199.1→219.3 ms (+10.1%); B2 compared with A2 was 151.2 versus 212.3 ms (−28.8%). Close-to-stable medians were 273.6→272.0 ms (−0.6%) and 216.6 versus 276.3 ms (−21.6%). The earlier roughly 40% first-observation increase was not consistent in this paired observation. These probes observe DOM milestones with animation-frame and timer scheduling; they do not measure the first painted frame.

These observations do not establish a causal speedup, statistical equivalence or a universal latency bound. The benchmark contract requires correct completion and metric collection, not an invented machine-dependent threshold. The [complete comparison](benchmark-comparison.md) and [benchmark receipt](benchmark-receipt.json) retain all samples, both pair directions, the earlier slower observations, workload/config/source identities and build hashes. This bounded ABBA observation closes the authorized timing diagnostic.

The paired product B is exactly `f766a88f`; later incoming CI/site tooling and the evidence files are not silently substituted as its build identity. Runtime source equality is a separate argument. Broad CSS/build input scanning also prevents claiming that a later documentation tree necessarily produces identical bundles.

## Integration, guardrails and review limits

Dev advanced to `7ca84d9793bbdf990944c702795f2e23c028bc94` during qualification. The clean merge `9fc6c298021183992c82fbf7ee2af9572af5b9ab`, tree `84c648cd9f413601c8e50e348dc905044bff6a78`, retains both that dev and `f766a88f` as parents. The independent Git proof confirms exactly seven inherited CI/site-tooling paths, no overlap with the authored changes, and unchanged Apps, Packages, Modules and Native source trees. No product conflict was resolved by replacing either side.

The inherited Omni action partitions native caches by its own source, the observed Linux image and glibc ABI. In the new recovery run, the producer restored an exact v3 entry for `ubuntu24-glibc-2.39` and uploaded the two binaries as same-run artifact `16020503391`; this is a cache HIT, not a new build. Consumer execution and native-control receipts remain separate from the producer's preparation success. Native source equality does not relabel an old binary receipt as a new execution.

The earlier composed technical gate run on `f7c70ab3` passed with the fixed 82-entry boundary ledger, unchanged source limits, unchanged spawn policy, the 396-skill/16-group inventory and actual Schema/Protocol export derivation. The guard checker correctly reports three protected script changes until an authorized reviewer clears them: `script/check-module-admission.ts`, `script/check-module-boundaries.ts` and `script/check-module-dependencies.ts`. No approval label or approval environment is fabricated. The PR review binds the final published evidence commit and its last gate run; earlier executions keep their original source pins.

Two temporary driver errors are retained: the first ABBA submission failed before any job or measurement; placing the unavailable `runner` context in job-level environment is the explanation supported by source and GitHub's context documentation, but no diagnostic annotation was obtained. The first remainder submission selected two display names instead of canonical planner IDs and failed before any unit/E2E lane executed. Both were corrected with narrow, independently reviewed diffs. They are not product failures or successful tests.

One intermediate A6 author commit disabled a local hook for that commit. The lead rejected that process as qualification, imported the reviewed delta into a normal integration commit without a hook override, verified exact tree equality and required the actual CI receipts. No persistent hook configuration, guard policy or approval state was changed. The source review and runtime evidence, rather than that author commit, support the integrated change.

No database migration, native release, npm publication or installed-runtime switch is part of this delivery. New Windows/macOS execution, the old Atlas UI migration and global dynamic acyclicity are not claimed. The remaining 82 boundary debts and legacy large files remain explicit future work in the existing architecture plan.

## Authorized integration with the current Atlas delivery base (A10–A13)

After human approval of the three protected scripts, dev advanced to `11a76d7e7e7176f7c5286dfe2b64eb5e066367e8` through the Atlas delivery work. Composition `8bf5273b1e2eb79461c4e792b8c0086081e3f61e` retained the 63 incoming paths and the 140 authored paths. Two overlapping files were composed without dropping either change: the canonical Core contract import and the Desktop journey's public Schema import coexist with the new runtime/index observations. Source review and CI execution remain separate evidence.

The implementation qualified by this integration packet is `1976c610d6224ecc88b648e1901ea11d28387556`, tree `62539ff41e0647b7c84afa584f861bea21aca946`. The [integration receipt](integration-receipt.json) retains commit ancestry, freezes, independent reviews, initial failures, corrections and actual run/job identities. It is a derived summary; the linked CI logs retain the full emitted records.

### Frozen corrections

- **A10**, frozen in `022b566f`: include the inherited runtime workflow as the eighteenth operational source while retaining the closed map, negative controls and exact historical receipt classification. The focused runtime step is byte-identical to the incoming base.
- **A11**, frozen in `7607b5aa`: resolve only current approvals attributable to the exact conventional merge/PR and an authorized actor; execute the complete guard engine archived from the base. Five source-review findings were corrected before execution. The initial Script type failure was then corrected by describing only the private HTTP response members actually consumed and by typing the existing mutation pairs; validation logic is unchanged.
- **A12**, frozen in `81e59b71`: replace the inherited observer's private cross-package import with the existing public manifest and retain the same canonical Node object. The entire observer function remains byte-identical. The adjunct in `aa727acf` requires the actual Node driver linkage proof.
- **A13**, frozen in `8ceb3930`: after that proof found a real Node import error, add a restricted build resolver for exactly the public Core runtime-manifest and Schema Atlas-screen entries. Fourteen lines preserve the public imports while bundling their local data dependencies. Other packages remain external; all builder options, output assertions, exclusive write and receipt shape are unchanged.

### Observed Linux executions

| Product and execution | Actual result |
| --- | --- |
| `073a67aa`, [Core run 47814480210](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47814480210/job/146613027250) | 134 pass, one existing Windows-only quarantine skip, zero failures; 11 files and all 15 A10 cases. The real invocation control observed three spawns and zero delegation, with no declaring test in this focused selection. |
| `073a67aa`, [Script run 47814483293](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47814483293/job/146613037253) | 19 pass, zero failures: 14 approval groups, four admission cases and one real cache regression proof. |
| `073a67aa`, [types run 47814697857](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47814697857/job/146613760708) | Core, Desktop and the Atlas delivery harness passed. Script failed on 22 Response-type mismatches and one mutation-pair type error; the run remains FAIL. |
| `073a67aa`, [full gates run 47814700640](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47814700640/job/146613769518) | FAIL: 83 boundary violations, 82 ledgered, one new R5, zero stale; guard also failed on the three protected scripts. Other six commands passed. Tracked source and 22 artifacts remained intact. |
| `bf085ffb`, [types recovery 47817149108](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47817149108/job/146622101999) | Script and the delivery harness passed with the corrected private types/public import. Core and Desktop retain their earlier source-bound type receipts. |
| `bf085ffb`, [first driver probe 47818614838](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47818614838/job/146627054094) | 19 Script tests passed; the probe failed before any builder/Node process because CI normalized away the request's trailing LF. The request was corrected to canonical bytes; source-preservation assertions were not weakened. |
| `bf085ffb`, [canonical driver probe 47819287587](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47819287587/job/146629329300) | 19 Script tests passed; the real builder produced 109702 bytes, but Node 24.15.0 failed with a missing local Schema import before the entry assertion. Cleanup and source preservation passed. This is a real linkage FAIL. |
| `1976c610`, [delivery harness types 47820638441](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47820638441/job/146633945667) | PASS after the A13 builder correction. |
| `1976c610`, [real driver probe 47820641037](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47820641037/job/146633956690) | PASS: actual Bun 1.3.14 build, Node 24.15.0 reaches the exact first entry assertion with CI disabled, no module-resolution error, cleanup succeeds and source is intact. |

The final driver has 522503 bytes and SHA-256 `bffca547eec4b658ad2106a3151ef074b2ad581bb41885666904c01edf036a2d`; build, post-load and final receipt hashes agree. Exit 1 is expected only for the deliberately selected entry assertion, and the probe verifies its complete identity. This proves build/import linkage before receipt, profile or evidence access and application launch. It does not claim an installed native journey, index execution, performance result or new Windows/macOS qualification.

The commits after the initial product preserve the three protected script blobs, policy/allowlist/ledger files, limits 500/750, public exports, schema/manifest data and earlier source bodies outside their explicitly reviewed write-sets. No approval was injected into a qualification snapshot. The final complete technical gate and the official PR guard with the user's authorized label are bound to the documentation head in [PR #1900](https://github.com/gustavomhss/hugr-orchestra/pull/1900), avoiding a claim that an earlier run executed later documentation. The final boundary gate must retain 82 ledgered violations with zero new or stale entries.

The original full Linux result, its partial recoveries, nine legacy Atlas UI cases and bounded benchmark observations above remain unchanged. These integration receipts neither overwrite those failures nor claim a fully green repository suite.

## A14–A17 follow-through — 7 December 2026

The [frozen A14–A17 contract](../../modularity-contracts.md#a14a17--next-scaffolding-cuts-after-pr-1900) continues the internal cuts after PR #1900. The reviewed base is `7ed64a97bcb93fb3b8120e280f39a5f231745514`. The four independent changes are [A14 #1908](https://github.com/gustavomhss/hugr-orchestra/pull/1908), [A15 #1909](https://github.com/gustavomhss/hugr-orchestra/pull/1909), [A16 #1910](https://github.com/gustavomhss/hugr-orchestra/pull/1910) and [A17 #1911](https://github.com/gustavomhss/hugr-orchestra/pull/1911).

### Changes and independent source review

- **A14:** the existing native-control source test now pins the complete reviewed Atlas runtime command inherited from the base. It retains all fifteen cases and adds two negative mutations for the new signing-test selection. The workflow itself is unchanged.
- **A15:** the two existing HTTP witnesses move from Core to Server. Reversing the ten declared import substitutions per file recovers both original bodies exactly. Only their fourteen obsolete R5 ledger entries are removed; the other sixty-eight entries keep their content and order.
- **A16:** the existing source map points to the current ledger and pinned historical qualification; the existing tooling README gains task-oriented command navigation. Independent review found one sentence that incorrectly generalized this campaign's CI-only typechecks. Correction `70f975a95deb473893cd00a3718e4c39c3718260` now defers package typechecks to the linked cadence and the active contract.
- **A17:** Board navigation delegates the existing individual-issue presentation to one private sibling component. Exact source mapping preserves markup, state ownership, reactive reads, callback ordering, local picker lifetime and the lazy document. The controller is byte-identical. Board's entry is 1,013 → 683 nonblank lines; the new detail has 390. Total source grows by sixty nonblank lines for explicit imports, types and props; this is not a code-volume or performance claim.

The [A14/A16 review](source-review-a14-a16.json), [A15 review](source-review-a15.json) and [A17 review](source-review-a17.json) identify the independent reviewers, exact blobs, source transformations and limits. The [derived qualification receipt](a14-a17-receipt.json) links the actual executions. These are independent agent reviews, not invented formal GitHub approvals.

### Actual executions and source identity

Product `4b969f2c0d4bd97d775bced734bd1a5f17222bc5`, tree `613b96e0236f7d51ae335844f0b7dacd45e72627`, supplied the product-test and package-type executions. Composition `1159cea7507192e6f68a5d9d7fb3e2236eb3bac0`, tree `9dbeacfaaf0c9b86e01e150d033cb3e67acaef49`, adds only the reviewed A16 sentence. All other root entries and all other Script entries retain their Git identities. Previous tests keep their original product pins; source equality does not rename an old run as a new execution.

| Source-bound Linux execution | Result |
| --- | --- |
| [HTTP witnesses and existing controls, run 47829206873](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47829206873/job/146663339574), snapshot `0a6d947d0d6a788b06131268b6fe5c9c5cdec794` | 25 pass, zero fail across four files; all four moved HTTP cases executed. Native control: 94 spawns, zero delegation. |
| [Board, run 47829209786](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47829209786/job/146663348358), snapshot `3f59478d306cb9428b60dbba54aa74c98c468e5f` | Six requested browser files; outer footer 23 pass/zero fail. Three child suites report 26, five and six pass, each with zero fail. These nested results are kept separate, not added into an inflated total. Omni was not applicable. |
| [Package types, run 47830303798](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47830303798/job/146667133897), snapshot `c0469154e0b4afb2fe232b7a3b106fd1b3493633` | Core, Server and App package commands each exited zero. |
| [Initial gates, run 47831192671](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47831192671/job/146670253071), snapshot `4d2b24501487225866910ff4ae395ef1170eb3c6` | FAIL retained: three historical references in two documents lacked classification, so A15 discovery stopped before completion. Other gate commands passed. |
| [Reviewed discovery and composed gates, run 47838369749](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47838369749/job/146695200035), snapshot `f57e2ef9e9a767182973a918f90823382d8ca469`, parent `1159cea7507192e6f68a5d9d7fb3e2236eb3bac0` | PASS: all nine required commands executed with exit zero and valid evidence. |

### Discovery correction and complete result

The snapshot-only wrapper classifies only three exact path/line/text occurrences from two independently reviewed immutable historical blobs, equal in the base and candidate. Their documents are unchanged. A literal-reader scan across nine operational roots found no references to those two document basenames. Unknown occurrences and operational readers still fail; no directory-wide exception, new waiver or policy relaxation was introduced.

The real planner found 814 Core files in seventeen groups, with both old paths absent and unselected. Server discovery found 71 files, including each new path exactly once. Exactly one canonical Linux package lane selects Server; the complement excludes it. Both packages resolve the same three physical preloads. Four old Core timing measurements remain unchanged and are not represented as Server measurements.

The full boundary gate observed 6,892 parsed files, 6,947 cross-package edges and **68 ledgered debts, zero new and zero stale**. Godfile retained limits 500/750, with 380 existing warnings and zero errors. Spawn imports, the 396-file/16-group skill inventory and complete Schema/Protocol exports passed. Guards observed 78 rules and twelve snapshot paths, with zero findings/errors and no approval injection. Tracked source and all 22 observed artifacts remained intact.

The wrapper SHA-256 recorded in CI is `e95872c0f7edd50678403b6155f4cdafef955f781decaa6252c5fba86fcd1156`. The initial local review copy had one extra trailing LF; the independent review records both hashes and verifies that single-byte difference. The request and wrapper remain only in qualification snapshots.

### Publication, integration and limits

This packet adds evidence and documentation to the reviewed composition. At packet publication, final documentation-head checks and serial merges are pending. The four PRs will record their subsequent results with each actual head, base and source tree. Reversibility remains the normal revert of each independent change.

The earlier full-suite result, nine legacy Atlas UI cases, installed-platform campaign and bounded performance observations above remain historical and separate. These focused tests, static source proofs and gates do not establish a new full-suite pass, global dynamic acyclicity, a performance improvement or installed-platform qualification.

## A18–A19 — Public test contracts and Board decision ownership — 7 December 2026

The [frozen contract](../../modularity-contracts.md#a18a19--public-test-consumers-and-board-decisions) was committed as `a48c76de59baac9c854e93c29c4c875378be3bd6` before implementation. The target is `d7faf0c8f69a13691c105ff01006896fee21e588`; all 22 paths inherited from the separately owned Atlas polishing PR #1912 remain intact. [A18 #1913](https://github.com/gustavomhss/hugr-orchestra/pull/1913) and [A19 #1914](https://github.com/gustavomhss/hugr-orchestra/pull/1914) are separate, independently reversible changes.

### Source changes and independent review

A18 uses already declared public package entries in six test/fixture files. Nine literal substitutions replace seven boundary identities; reversing them recovers the complete original files. Removing exactly seven obsolete R5 ledger rows leaves every other entry, order and byte intact. No test body, assertion, fixture behavior, package export, dependency or production source changes in A18.

A19 moves the existing DecisionsPanel and shared Sheet into private siblings. The money entry directly reexports the same component function. Literal source comparison preserves all component bodies, four decision signals, reactive reads, requestAnimationFrame, Sheet onMount, callback order, markup, copy, callers and CSS. Money moves from 637 to 434 nonblank lines; the two leaves contain 178 and 31. Total source is 637 → 643 nonblank lines because of explicit imports and reexport. This changes presentation ownership; it does not establish less total code or better performance.

The [A18 source review](source-review-a18.json) and [A19 source review](source-review-a19.json) retain their original static-review scope. The lead and another agent subsequently read all ten candidate blobs back from GitHub and matched them to those reviews. The [derived qualification receipt](a18-a19-receipt.json) binds those readbacks, exact requests, actual command exits, source identities and coverage limits. These are independent agent reviews, not fabricated formal GitHub approvals.

### Actual Linux qualification

The product supplying all focused tests and package types is `67c1269fbb183e4efaaf771f92364df92545432c`, tree `09f5c9d6410188426aaf11a4ef6024e2da96a60d`. Every qualification snapshot has that sole parent. Runtime snapshots add only the exact normalized `.ci-run.json`; types/gates additionally contain their declared temporary wrapper. No snapshot wrapper or request is included in the product.

| Source-bound execution | Observed result |
| --- | --- |
| [Initial inventory, run 47847694939](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47847694939/job/146727757332), snapshot `d13bed199becaf55e7966bdad7ec6944cb3710fa` | FAIL retained: five runtime readers plus the ledger were initially treated as six readers; stopped before the seven repository checks. |
| [Recovered inventory and gates, run 47849238600](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47849238600/job/146733191656), snapshot `e93a29f6b30088134e05d7c2dee464831459fe58` | PASS: exact five-reader closure after explicit metadata classification; eight required receipts, all exit zero. |
| [Package types, run 47847731121](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47847731121/job/146727886809), snapshot `913334cf346c2ce4604c170b3399614c80ef22c0` | Client, Server and App canonical package commands each exited zero. |
| [Client transfer, run 47849872662](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47849872662/job/146735402927), snapshot `51c513dfb1ed4f63de7154073e76c0dae5b61528` | 23 pass, zero fail, 148 assertions across the two requested files: five download and eighteen upload cases. Client's existing preload is test-guard only; no Omni verdict is emitted or claimed. |
| [Server consumers, run 47849870384](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47849870384/job/146735390877), snapshot `25c448f2bd94c991216af70a42e1359261cda94e` | 23 pass, zero fail, 950 assertions across all five consumers. Native control passed: 23 declaring tests, 528 Omni spawns, zero delegation. |
| [App browser tests, run 47849876941](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47849876941/job/146735414365), snapshot `4f870436106fa503bd0b7b2ccf26b1bc02d3a3fb` | Outer footer: six pass, zero fail, four files. Child suites separately report six Board-money cases, 26 Board cases and two Lean runs of one case each, all zero fail. Prompt has two direct passing cases included in the outer six. Four Omni controls were not applicable: no declaring test, spawn or delegation. |

### Inventory correction and unchanged repository rules

The first inventory failed before the seven repository checks: its unclassified literal scan found the five expected Server tests plus the retained ledger reference. The verified target fetch was the only completed command. The failure remains recorded as a wrapper inventory error, not a successful gate or a demonstrated product-test failure.

The independently reviewed recovery keeps the same nine operational roots. It requires exactly the five consumers plus `script/boundary-ledger.json`, fixes that ledger to blob `016021dd2ff10a2dd2cb90c47aa8df6f7d8210df`, and verifies its one literal occurrence and complete R5 row for `../../core/test/actions/assembly-fixture`. This is metadata for a current preserved debt. Only after this exact classification does the wrapper derive the five runtime consumers. Any other reference still fails; no directory exclusion, waiver or policy change was added. The recovered inventory completed before the three focused suites were dispatched.

Recovery observed 6,894 parsed files, 6,947 cross-package edges and **61 ledgered debts (53 R5, eight R7), zero new and zero stale**. Godfile reported 7,030 source files, 380 existing warnings and zero errors with limits 500/750. Spawn imports reported 4,653 files and 66 allowlisted sites. Skills retained 396 tracked files in 16 groups. Complete Schema/Protocol export checks passed. Guards reported 78 rules and 14 snapshot paths, with findings, errors and approvals all empty. Three existing R18 dynamic-import limits remain explicit; this is not a global dynamic-acyclicity proof.

All eight recovery command receipts, including target fetch, exited zero. Tracked source remained unchanged and all 22 observed untracked/ignored artifacts retained their identities during that gate run; node_modules is the declared exclusion. The type wrapper separately verifies tracked source, parent, tree and delta and explicitly does not inspect untracked artifacts.

### Coverage and limits

Client's canonical typecheck includes src only. App's canonical source/E2E typecheck configurations also exclude the changed Lean and Prompt browser tests. Therefore the three passing package commands are not represented as TypeScript coverage of those changed test files. Prompt's changed import is type-only and erased by Bun: its public-path equivalence is supported by the existing export-to-file mapping and exact source reversal, while its test execution covers the attachment helper's behavior.

The Server suites exercise the public Client entry and the same exported Orchestra binding. That entry also evaluates existing function/class definitions; an identical evaluation graph to the old direct generated import is not claimed. Lean's value imports execute through the unchanged Solid DOM loader and preserved import order. Board mounts real components and a real Client over a loopback fixture, not a production backend. Board-money's decision case verifies the POST and selected option; it does not test an overturn refusal. Its data-focus assertion does not prove actual scrolling or Sheet activeElement. The unchanged focus/scroll operations are backed by literal source preservation.

Nested subprocess results are reported separately from their outer wrappers. Existing negative cases and native controls retain the observed verdicts in the receipt. These runs do not establish a new whole-suite pass, installed Desktop journey, Windows/macOS qualification or production benchmark. Earlier full-suite failures, nine legacy Atlas UI cases and installed-platform work remain historical and separate.

### Publication and integration

This packet adds exactly four evidence/documentation paths to the tested product. Final documentation-head gates and serial integration are pending at packet creation. The PRs record their subsequent actual heads, checks, target readbacks, ordered merge parents and resulting trees, without introducing a self-referential evidence commit. Runtime/type receipts retain their actual product pin; a later documentation-only head is not renamed as an earlier test execution.
