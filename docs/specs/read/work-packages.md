# Read evolution: work packages

Status: **WP01–WP06 implemented and qualified within their deterministic scopes; actual-model qualification is blocked by expired credentials; full-epic failures and focused closures are recorded**. This is the approved scope broken into reviewable increments. Evidence is recorded in the increment files linked below. Source baseline: `dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33`.

Each increment must record its source SHA, actual changed paths, invariant coverage, GitHub Actions run URLs, review disposition and remaining limitations. Repository `AGENTS.md` rules apply. Run scoped tests through GitHub Actions on Linux. Run the required full qualification once at integration, not for every documentation change.

## WP00 — Corrected baseline and fixtures

Dependencies: none. Can proceed with WP01.

- T00.1 Capture the current tool definition, provider-visible schema and description, normal outputs, permission ordering and existing overwrite behavior.
- T00.2 Add deterministic fixtures for the four corrective findings, concurrent growth, UTF-8 boundaries and baseline/source races. Exercise the real filesystem reader, tool and registry settlement where their interaction is the defect.
- T00.3 Prepare the task cases and runner in [model evaluation](model-evaluation.md). Record NOT_RUN until actual supported model calls and scoring exist.
- T00.4 Keep the corrected current interface as C0 so new interfaces are not credited for bug fixes absent from the baseline.

Acceptance: fixtures identify the original failures, pass after the corresponding fix, and distinguish producer output from the final model-visible result. Baseline evidence is reproducible from a pinned source revision.

## WP01 — Correctness and recoverability

Dependencies: T00.1–T00.2; not dependent on structural selection or new format adapters.

- T01.1 A failed read cannot advance the full-file overwrite baseline. Bind a successful baseline to the bytes/version actually acquired; a second hash of a changed file must not silently become the observed baseline. Keep the candidate uncommitted through leaf normalization and canonical settlement, including bounding and required output retention. A late settlement failure preserves the prior baseline. Define and test the commit point within the existing lifecycle; preserve permission and write ordering.
- T01.2 Report every omitted span, including truncation inside a single long line. Provide a bounded way to recover the omitted content without skipping the remainder of that line.
- T01.3 Account for the final model representation, including JSON escaping and metadata. Preserve the registry as the sole generic output bound; ensure its recovery output can itself be read without an unrecoverable long-line trap.
- T01.4 Preserve typed, actionable offset, malformed UTF-8 and path-kind errors. Keep permission denials and existing media errors correctly classified.
- T01.5 Bound acquisition while a file grows after its initial stat. Keep Unicode byte/codepoint boundaries valid. State the guarantee for files beyond any overwrite-hash limit rather than implying full coverage.
- T01.6 Update shipped guidance and change-scoped regression tests. Avoid a new public mode for these fixes.

Acceptance: the original four failures have end-to-end regressions; include a late bound/retention failure after reader success, proving the prior baseline remains and no candidate receipt/ref activates. Failures leave the prior observed baseline intact; recovered fragments cover requested content without omissions or duplicates; the final answer never claims complete delivery after any cut. Include an actual scoped CI receipt.

## WP02 — Revision, coverage and prepared references

Dependencies: WP01. Supplies the foundation for advanced capabilities.

Delivered scope: source acquisition and final coverage for text/directories, optimistic verified continuation, and exact retained-rendering replay. WP02 exposed four fields: path, offset, limit and ref; WP03 added the optional select field, retained by subsequent increments. The generic reference and projection contracts are ready for later producers; structural/adapter-specific continuation and coverage are qualified when WP03/WP05 implement those producers. Images retain their existing behavior and do not receive these text/directory receipts. See wp02-evidence.md for limits.

- T02.1 Define source identity, source revision/verification guarantee, representation identity, requested coverage, acquired coverage and final delivered coverage separately.
- T02.2 Finalize delivery receipts after generic output bounding. Support disjoint ranges when head/tail bounding removed a middle section. Do not introduce a second tool executor or settlement path.
- T02.3 Add bounded, expiring references for prepared read operations. Bind operation, source, revision, representation, selection and position. Reauthorize every replay, including cached and cross-agent content.
- T02.4 Support exact retained-fragment replay and optimistic continuation as distinct guarantees. An evicted or changed source returns a typed error and an explicit restart action, never current bytes disguised as an old revision.
- T02.5 Provide progress within huge lines and bounded continuation of structures and adapter output. Keep generic offset/limit semantics unchanged.
- T02.6 Expose only compact decision-relevant provenance to the model; preserve detailed receipt data for UI, audit and tests.
- T02.7 Keep whole-file overwrite preconditions distinct from localized patch conflict handling. Explicit caller preconditions must not be replaced with newer implicit state.

Acceptance: altered files cannot produce mixed-revision pagination; stale, malformed, expired and wrong-scope references fail clearly; exact replay matches retained bytes; output coverage matches the actual settled response. A batch does not claim a project-wide snapshot.

## WP03 — Structural reading

Dependencies: WP02. Grammar discovery can be prototyped earlier without changing runtime behavior.

Delivered: one optional select field for direct symbols, exact Markdown headings, strict JSON Pointers and bounded outlines; revision-bound span/candidate continuations; literal source coverage; warm-only captured-text LSP and lazy existing-parser fallback. T03.1–T03.4 have deterministic implementation evidence in wp03-evidence.md. T03.5 actual-model comparison is being run against the complete five-field C2 contract, with supported model profiles, frozen controls, provider accounting and separate parser cold/warm timing. Deterministic fixtures alone do not qualify that comparison.

- T03.1 Use existing LSP capabilities where appropriate, normalize nested document symbols and bind results to the source revision. Measure cold-start separately. A normal text read must not start or wait for LSP.
- T03.2 Implement direct known-symbol selection with ambiguity candidates and literal source spans. Introduce parser fallback only where the measured coverage or latency justifies it.
- T03.3 Add Markdown heading selection with duplicate-heading handling and JSON Pointer selection including escaping, arrays, missing values and explicit null.
- T03.4 Provide a paginated outline on explicit request. Do not require outline discovery before a known symbol, heading or JSON Pointer can be read.
- T03.5 Compare the compact public candidates using the same implementation, limits and task fixtures. Update the generated runtime description and examples with the chosen contract.

Acceptance: direct structural requests need one read call in unambiguous supported cases; stale indexes cannot select unrelated source; ambiguity is explicit; fallback is useful and bounded. Literal and transformed representations remain distinguishable. The small-file baseline does not regress.

## WP04 — Incremental rereading and context-aware reuse

Dependencies: WP02; integrate structural scopes after WP03.

- T04.1 Make changes against a retained, explicit baseline available through the selected compact contract. Store enough baseline data for the claimed comparison. Every comparable read exposes its compact read ID to the model without a separate discovery call.
- T04.2 Identify the exact scope of a delta. Equality of a selected range cannot be reported as whole-file equality. Cover deletion, insertion, unchanged selection, missing base and oversized diff.
- T04.3 Integrate with the actual request-context assembler if automatic reuse is enabled. Prove that every required baseline fragment is present in the final next request after history selection and compaction; a tool/session cache is insufficient.
- T04.4 Reset or rehydrate on compaction, context selection, agent transfer and missing evidence. Ordinary path reads retain normal content semantics.
- T04.5 Measure saved acquisition separately from reduced model tokens and total task cost.

Acceptance: explicit deltas reconstruct the declared scope from their exact baseline; absent or partial baselines cannot support broader claims; automatic reuse is disabled until context-presence proof is implemented and tested at the final request boundary.

## WP05 — Format adapters

Dependencies: WP02; structural and change support reuse WP03/WP04 when applicable. Add adapters independently behind the same read contract.

| Adapter | Required behavior and edge cases |
|---|---|
| CSV | Header-aware bounded rows; quoted delimiters, embedded newlines and explicit encoding handling; schema/range inspection without loading an unbounded table into context. |
| Spreadsheet | Sheet discovery and range references; explicit distinction between formulas, cached values and any calculated values; no implicit macro execution. |
| PDF | Page references and bounded text extraction; label OCR or rendered-page output and preserve page anchors; distinguish absent extractable text from an empty document. |
| Logs | Bounded windows and continuation; rotation/truncation detection; time filtering only where timestamp interpretation is defined. |
| Git | Read an immutable blob/tree/commit without a checkout mutation; identify the commit and path; reuse repository access boundaries. |

- T05.1 Define a private adapter interface for inspect, read, continuation and source anchors; optional changes only when exact semantics are available.
- T05.2 Resolve required extraction dependencies and supported formats in the repository before choosing libraries. Keep adapters lazy and fail clearly when a dependency is unavailable.
- T05.3 Return useful initial content plus only necessary discovery. Sheet/page/range requests must have a reachable entry point, without a special global parameter for each format or an undocumented selector language.
- T05.4 Mark extraction/normalization and page/cell/row provenance. Generic text offset/limit must not silently become PDF pages or spreadsheet cells.
- T05.5 Add representative end-to-end fixtures and whole-task model cases. All adapters remain within shared output and retention limits.

Acceptance: every supported representation is accurately labeled and recoverable within budget; each intended range is accessible through a documented model workflow; unsupported extraction does not claim the source is empty or complete.

## WP06 — Shared evidence and inspection UI

Dependencies: WP02; consume WP03–WP05 features incrementally.

- T06.1 Permit authorized agents to reuse exact source evidence through references with explicit workspace/session transfer policy. Receiving a ref never grants permission.
- T06.2 Keep evidence transfer distinct from the receiver actually having the bytes in its model context.
- T06.3 Add inspection cards for source/revision, requested and delivered ranges, continuation, representations and diffs. Show loading, failure, expiry and conflict states.
- T06.4 Use existing UI architecture, theme tokens, accessibility and localization conventions. Keep runtime guidance in the shipped surfaces.
- T06.5 Keep detailed metadata out of ordinary model output while retaining decision-critical incompleteness, revision conflicts and extraction labels.

Acceptance: an authorized second agent can recover exact evidence; an unauthorized agent cannot; UI coverage agrees with settled output; the UI never claims the model understood or remembers delivered content.

## WP07 — Qualification and integration

Dependencies: all required increments, with no feature silently marked complete because a related foundation shipped.

- T07.1 Run change-scoped CI and required typechecks/architecture guards. Complete the repository-required full integration qualification once for the epic.
- T07.2 Run the paired model evaluation, publish raw counts and uncertainty, and resolve ordinary-task regressions before integration.
- T07.3 Reconcile tool description, schemas, runtime examples, generated clients when public protocols changed, and these documents.
- T07.4 Obtain independent review of actual implementation, not only the design. Record addressed issues and remaining limitations with source and CI references.
- T07.5 Prepare reviewable integration PRs against dev. Merge/release status must reflect actual actions; production deployment is outside this plan.

Acceptance: deterministic invariants pass, basic model workflows have no material regression, advanced workflows justify their exposed complexity, and all source/CI/evaluation evidence is attached. Any deferred item remains explicitly incomplete.

## Progress ledger

| Package | Implementation | Runtime evidence | Model/UI evidence |
|---|---|---|---|
| WP00 | Corrected shared engine, deterministic fixtures and finite model runner implemented | Runtime and final evaluation-harness gates passed on Linux and Windows | Profiles/payloads frozen; both common probes failed with expired credentials before task execution |
| WP01 | IMPLEMENTED | Qualified; 136-test suite, final 26-test presentation gate, core typecheck | Model comparison not part of this corrective increment |
| WP02 | IMPLEMENTED; structural and adapter producers integrated by WP03/WP05 | Qualified: 178-test foundation gate plus later integrated regressions, full Core typecheck | Shared inspection implemented in WP06; model evaluation pending |
| WP03 | IMPLEMENTED; common model comparison in WP07 | Qualified: 241-test broad gate, final 25-test gate, full Core typecheck; independent review closed | Actual-model comparison and separate parser timing qualifying |
| WP04 | IMPLEMENTED: explicit retained scoped baselines and reconstructable changes; automatic omission disabled | 13 comparison cases plus store/settlement regressions; integrated 147-test gate passed | Baseline, mutation and compaction episodes in the frozen pilot |
| WP05 | IMPLEMENTED: all five adapters with typed ranges and prepared navigation | 11 component cases and 14 canonical-leaf cases passed; full Core typecheck | Five actual-model tasks × two models prepared separately |
| WP06 | IMPLEMENTED: explicit same-workspace parent/child Task grants and lazy inspection | 65-test sharing/Task gate and final 147-test combined gate passed | Nine decoder tests; seven app DOM/benchmark tests; package/app typechecks passed |
| WP07 | IN_PROGRESS: final integration PR #1849 | Read gates passed on both platforms; full epic attempt failed, with focused closure and baseline comparisons in integration-audit.md | 190 task episodes skipped after two common probes returned expired-key errors; candidate decision remains pending |
