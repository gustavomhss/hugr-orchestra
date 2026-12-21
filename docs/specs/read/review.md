# Read evolution: adversarial design review

Review date: 2026-12-03. Source baseline: `dadb67fa30c18a2cff1c6a7ac50ee1713aa50a33`.

The original three review tracks examined model ergonomics, correctness and evaluation design. Those sections describe design findings; the later implementation-review sections record source and CI evidence for each increment. No model benchmark, UI qualification or production readiness is implied.

## Findings incorporated into the plan

| Concern | Design disposition | Proof still required |
|---|---|---|
| Minimizing fields can increase tool calls | Compare reference-led discovery with direct structural selection; preserve one-call known-symbol access. | Paired tasks with actual supported models. |
| References alone can make outline/delta/ranges unreachable | Specify the complete discovery and invocation workflow before freezing the public schema. Do not call a capability supported merely because an internal adapter exists. | Reachability cases and runtime examples for every operation. |
| New format means another global option | Use private adapters and bounded prepared actions; reject a format-specific top-level field by default. | Provider-visible schema inspection and model tasks. |
| A compact string can hide a complicated DSL | Use typed selectors and supplied references; no model-constructed opaque identifiers. | Invalid-input and ambiguity recovery cases. |
| Action menus can dominate short reads | No fixed menu on ordinary completed text; one required continuation plus at most two useful optional actions when justified. | Actual settled output/token measurements. |
| Capture before success can still observe different bytes | A failed read cannot confirm a baseline; a successful baseline must correspond to the acquired source version. Hash-before/hash-after alone does not prove absence of an ABA race. | Concurrent-change and failed-reread regressions. |
| Producer success does not prove final delivery | Final coverage is determined after generic registry bounding, including disjoint head/tail fragments. | Real filesystem → tool → registry → recovery tests. |
| A file descriptor or batch is not an immutable snapshot | Distinguish retained bytes, optimistic source verification and immutable Git sources; no accidental project-wide snapshot claim. | Change-between-pages and retained-fragment cases. |
| Session history does not prove active model context | Automatic delta requires proof from final request assembly after selection/compaction; otherwise use explicit delta or ordinary content. | Compaction, new-agent and history-selection cases. |
| LSP can be cold, absent or stale | Normal reads remain independent; explicit structural requests may use bounded discovery with revision validation and a useful fallback. | Cold/warm latency and stale-index fixtures. |
| Extraction can appear byte-exact | Label transformed representation and source anchors; source excerpts and extraction have different guarantees. | JSON/CSV/PDF/spreadsheet cases. |
| UI metadata can enlarge every model response | Separate detailed inspection data from concise model-visible decision information. | Provider request and UI inspection. |
| A smaller response can worsen the full task | Measure all calls, input and output tokens, retries, success and latency. | Paired model evaluation and raw results. |
| A new interface could win because its baseline still has bugs | Compare against the same corrected engine and safety properties. | Versioned C0/C1/C2 definitions and fixtures. |

## Review of the committed package

All three review tracks read the concrete package at commit `f10cbd1ca3752a413e3f5b375d2dc55bd75036c8` through immutable file URLs.

| Track | Material findings | Incorporated disposition |
|---|---|---|
| Model ergonomics | A comparison ID was optional; a prepared budget could be mistaken for overriding current limits. | Comparable reads must publish a compact ID; current permission/output limits prevail, and any reduced delivery has accurate coverage/continuation. |
| Correctness | Leaf success did not cover late settlement failure; overwrite fingerprints and delta baselines had ambiguous scope. | Invocation-scoped candidates commit only after canonical settlement, before exposing success; failure discards without rollback over another call. Source fingerprint and retained comparison scope are explicitly separate. |
| Evaluation | C1 outline/delta access was unspecified; outline/delta were not explicit pilot tasks; expiry was not paired fairly for C0. | C1 is a declared experimental subset, with a reachability matrix; R02/R08 exercise discovery/changes; R09 uses equivalent recovery objects or is reported non-pairable. |
| Evaluation details | Cold/warm could silently double the pilot; output-store source link was incorrect. | Distribution stays within the frozen repetition count; the source link now points to the verified file. |

Review disposition: the plan is ready to begin WP00/WP01 with these targeted corrections incorporated. Exact advanced syntax remains an evaluated implementation choice. This is plan readiness, not implementation or production qualification.

## Decisions to resolve during implementation

- Choose the exact public candidate from the complete examples in design.md; count normalized provider schema and description tokens, not just top-level properties.
- Confirm that outline, baseline comparison and format ranges are reachable without a mandatory discovery call on ordinary reads.
- Confirm unambiguous source selection, stable units for offset/limit and explicit rejection of incompatible fields.
- Choose retention limits and the ownership/transfer policy using existing storage and permission boundaries.

These are implementation decisions with explicit acceptance checks, not requests to reauthorize the approved scope.

## Evidence status

- Static source review: completed at the pinned baseline.
- Independent design challenges: incorporated above.
- Concrete document review: completed on the immutable package above; targeted corrections incorporated in this revision.
- Corrective implementation: WP01 implemented; independent code review findings closed and CI evidence recorded in wp01-evidence.md.
- WP01 deterministic/integration CI: passed.
- WP02 text/directory revision, reference and final-coverage CI: passed; see wp02-evidence.md. WP03 structural implementation review and CI are recorded in wp03-evidence.md. Delta/adapter and UI qualification remain NOT_RUN.
- Model comparison: NOT_RUN.
- UI qualification: NOT_RUN.

A documentation commit may be approved as a plan. It must not be reported as qualification of the read implementation.

## WP01 implementation review

The acquisition/paging and observation/settlement changes received crossed reviews. Two material output findings at `59f031ba1a7598ce0147d2f101a4e5aa755310c9` were corrected: recursion under small configured budgets, and ambiguous directory names containing newlines. Their closure was checked at `b51c209c35130bab4f79d3ed9d8f64c1a42b85d1`. Runtime code remained unchanged through the fixture-only qualification commit `783f4ec67426e65767c42805e4c7143be148980f`.

A final empty-directory-page label was made scope-accurate at `a241c1dc52b83cb0fad3eae2b3c66093ef1345a4` and received its focused gate. Detailed source/CI evidence, limitations and the failed first fixture run are in [wp01-evidence.md](wp01-evidence.md). This closes WP01; it does not qualify the planned expanded interface.

## WP02 implementation review

The implementation received independent reviews of output provenance, reference ownership/retention and the complete model-facing invocation path. Four material findings were fixed before qualification:

1. Activating references before asynchronous cleanup could turn a failed finalizer into a post-activation failure. Activation/release now ends synchronously, with physical cleanup outside the confirmation boundary.
2. A failed write plus failed cleanup could lose artifact ownership and its byte charge. An inert retention cell records exclusive creation before interruptible writing; cleanup failure retains ownership and accounting, including the interruption handoff. The deletion claim also remains held until its indexes are removed.
3. Resolving the canonical path instead of the bound permission resource could reject valid continuations when the Location root was a symlink. Replays now resolve the resource and still verify canonical/resource identity.
4. Parsing before checking the expected digest could mask a changed source as an offset or encoding failure. The same captured bytes are verified before interpretation.

Retention closure was checked at `63a13276f77394e09a821ce97171c47a06afbd5e`; source/authorization closure and integration were checked at `6e04e3d73c94572c2345ae59405ad290c73fc858`. The first integrated CI exposed a separate presentation-codec defect, corrected at `300245fad4ec10a6b07588e7b3ab47f7ef2c4517`. The final 178-test run and core typecheck passed. Exact receipts, the failed first run and scope limitations are in [wp02-evidence.md](wp02-evidence.md). No model-usability or UI qualification is inferred from this result.


## WP03 implementation review

The structural implementation received crossed reviews of selectors, source acquisition/coverage, public input decoding, continuation operations and language-server integration. The review started from `026ec7a7c6520472b9ace0850468f7a94e7008ed`.

Structural findings were closed at `48e4c9096cecab688b9ecb99dcb93b711706128d`:

1. Candidate refs emitted by later outline pages lost the original requested line limit. They now inherit the same limit on every page.
2. Ready candidate metadata retained an outline selector after selecting a source span. It now records the candidate selector when available, otherwise the exact source scope without guessing a selector.
3. Fragment paging counted LF only while structural parsers recognized CR. It now treats CR/LF/CRLF as logical line endings and preserves CRLF atomically.
4. Documentation now explicitly distinguishes completeness of the current rendered page from completeness of the full selected scope.

The LSP review additionally required advertised open/change synchronization, invalidation after ambiguous synchronization failures, and hierarchical definition ranges. Legacy flat symbol locations are not guaranteed declaration ranges by the [LSP document-symbol contract](https://github.com/microsoft/language-server-protocol/blob/gh-pages/_specifications/lsp/3.17/language/documentSymbol.md), so they require conservative fallback. The focused LSP closure passed at `7b167174560fff1145d84039e9984b57de409f48`. Regression receipts are in [wp03-evidence.md](wp03-evidence.md).

The first scoped run passed 234 tests, but the full core typecheck found two parser const-enum import diagnostics and six test typing diagnostics. Those are recorded as a failed gate, not a qualification pass. The parser scanner uses the pinned library's published token codes; no compiler flag or assertion was weakened. Final qualification, exact source hashes and remaining model/latency limitations are recorded in the evidence file.

Final qualification passed at `08b01a3708c4fc7ccee848638586f6235a880208`: the broad runtime suite passed 241 tests across 24 files, the final changed-file gate passed 25 tests across two files, and the full Core typecheck passed. Runtime code was identical between the broad and final gates. The final two diagnostics were confined to typed RPC test overloads and were resolved without weakening the assertions. All prior failed typecheck gates remain recorded in wp03-evidence.md.


## WP04–WP06 implementation review

Crossed reviews covered actual baseline/delta reconstruction, format and Git authorization, reference ownership, final output projection, parent/child Task transfer and the lazy DOM inspection path. The runtime closure at `1fa189fce0ab4ec6604c343113d54a3c2cdf0a0a` passed 147 tests across 13 files and full Core typecheck in [run 47141022484](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141022484). Increment receipts and intentionally unsupported guarantees are in [WP04](wp04-evidence.md), [WP05](wp05-evidence.md) and [WP06](wp06-evidence.md).

Material findings closed before that gate included empty-file retention, explicit positional comparison scope, UTF-16 patch boundaries, visible format actions under tiny budgets, late action preparation to avoid premature eviction, lexical authorization for committed Git paths, inaccessible nested baseline capabilities, and propagation of shared-artifact ownership across retained continuations. The final UI review also required bounded anchor rendering and hiding stale result content in pending/error states. The final app gate exercised the actual registered read renderer, grouped reachability, reactive transitions and zero receipt access while closed.

The full epic run subsequently exposed a Windows Git root spelling issue and test portability/contract mismatches. The root comparison now uses native path equivalence after real-path resolution, while retaining nested-directory rejection. The safety test reconstructs the complete acquired long line and still requires denial for credentials before and across the raw acquisition boundary; the scanner was not changed. Two newly introduced test imports now use explicit public package exports. These changes require the separate integration receipts in WP07; earlier Linux success is not represented as Windows qualification.

## Evaluation harness review

The finite runner was independently reviewed for equal corrected execution machinery, source/fixture freezing, actual provider normalization, all-attempt usage and conservative budget admission, real permission denial in R09 and final-request content in R10. Accounting counts every sent attempt; missing usage is not replaced with a fabricated total.

R08 scoring reconstructs only from an actually visible prior baseline and the model-visible compact patch. It verifies scope, before/after digests, removed text, bounds and the exact resulting scope. The hidden fixture is a verification oracle and cannot supply absent context. [Run 47146920843](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47146920843) passed 11 tests and whole-Core typecheck. A later negative assertion explicitly removes the visible baseline while keeping its receipt; that assertion is included in the integration follow-up.

The eight already-budgeted accounting probes now precede all task jobs. Independent review at component `91c7fb8a38a707580b2eff7cb57e289fdcc3cf72` confirmed fail-closed admission, persistence of failed attempts, original repetition-zero ledger restoration and ordered report reconstruction without duplicate charges. Probe staging does not change the models, schemas, task cases, episode schedule or spending cap. Its runtime receipt and actual-model results remain separate from code-review approval.
