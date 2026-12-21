# Read evolution: model usability evaluation

Status: **local Terra evaluation accepted for PR #1849**. On 2026-12-03 the owner approved the local comparison in place of the OpenRouter schedule. Frozen source `759c4ad3c7820683bc45d7ca1df45764f2c47ebd` passed deterministic qualification at `5c5de69ba3f5950690afb4e805fc6dfae99b6d54`. In [run 47159375070](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47159375070), both common accounting probes returned HTTP 401, `API key expired`. No read-schema probe or task episode reached a model. That OpenRouter run supplied no task-success, token-ratio or latency measurement.

## Question

Does the added public surface improve successful end-to-end reading enough to justify its definition, output and interaction cost, without making ordinary reads harder?

Count the provider-visible schema, description, auxiliary discovery, all tool responses and retries. A smaller individual response or fewer top-level properties does not establish an improvement.

## Controls and candidates

Keep two baselines distinct:

- **Product baseline:** the existing reader after WP01 fixes.
- **Surface control C0:** the compact current interface over shared corrected machinery. Any new recovery information exposed here must be recorded; do not describe it as the untouched product.

| Variant | Model-facing interface | Access |
|---|---|---|
| C0 | `path`, `offset`, `limit` | Search and source ranges, including a usable recovery path when needed. |
| C1 | C0 plus `ref` | Follow prepared operations supplied by the runtime. |
| C2 | C1 plus direct typed selection | Direct known symbol/heading/pointer; complete discovery and changes entry points from the design candidate. |

C1 is deliberately an experimental subset: its ref field supplies continuation/recovery, but does not advertise first-class outline or baseline-comparison operations. It can perform those tasks through the same auxiliary discovery or literal rereading as C0. It is not a complete production contract for the approved expansion.

The final C2 spelling must be frozen in a manifest before running. If closure of discovery requires an additional small field, record it accurately rather than reporting a five-field candidate. C1/C2 must not claim an operation exists unless a model can reach it using their actual published contract.

Freeze this reachability matrix in the manifest; never assume a prepared action exists without a published way to obtain it:

| Capability | C0 published path | C1 published path | C2 published path |
|---|---|---|---|
| Structure/outline task | Auxiliary search and source ranges; no first-class outline selector. | Same as C0; no guaranteed outline ref is advertised. | Explicit select.outline, then a selection/range/ref from that result. |
| Changes task | Retain a literal baseline in context and compare an ordinary reread, when the scenario permits. | Same as C0; no prepared delta operation is advertised. | Explicit select.since using a compact model-visible receipt ID. |
| Continuation | Published next source range or equivalent recovery artifact/path. | Prepared continuation/recovery ref from the partial result. | Same prepared continuation/recovery. |
| Known structural selection | Auxiliary search and source range. | Same path, or refs derived from equivalent discovery information. | Direct symbol/heading/JSON Pointer selector. |

A future C1 extension with outline/change refs must define their guaranteed origin and count the cost of advertising them. A prepared change operation fixes its baseline revision/scope; its current target revision is acquired at execution. It must not be described as an ordinary continuation with both revisions already fixed. Any variant selected for production must still satisfy the full capability and reachability requirements; a smaller experimental subset cannot silently remove approved features.

Use the same corrected engine, fixtures, source versions, permissions, content limits, text presentation and completeness semantics. Use the same parsing machinery when a path requires parsing. Give all variants the same auxiliary search tools and task information.

When discovery exposes an outline, C0 gets corresponding names and source ranges while C1 gets references. Do not secretly give only one variant the target location. A known symbol in a task is known to all variants. Saving a discovery call is a legitimate benefit of direct selection.

Use one tool named `read` in every episode. Do not reveal variant labels to the model. Alternate variant order. Do not teach the candidate through a special long task prompt. Include only its actual shipped tool definition and normal runtime guidance.

Separate cold and warm conditions. Their prespecified distribution fits inside the three repetitions per cell; it does not silently double the model-episode budget. Do not warm indexes, parser or retention caches for only one variant. Reset state between episodes unless the scenario explicitly tests reuse. Additional deterministic parser timing is recorded separately from model episodes.

## Frozen execution setup

The [runner and artifact guide](evaluation/README.md) and [run configuration](evaluation/run.json) define the reproducible execution. C2 uses the actual shipped definition, with five top-level fields and a 177-word description. C0/C1 use the same corrected read/grep engine and canonical settlement; C0 has explicitly advertised synthetic recovery paths that translate only supplied references, so it is a generous experimental control rather than the historical product.

| Profile | Provider/model | Request settings |
|---|---|---|
| Generalist | OpenRouter `openai/gpt-5.5` | 2,048 output tokens maximum, reasoning effort low; temperature omitted because the verified profile does not advertise it. |
| Fast model | OpenRouter `anthropic/claude-haiku-4.5` | 2,048 output tokens maximum, temperature 0. |

Availability and price metadata were checked through the configured provider's live model catalog on 2026-12-03 in [run 47131185030](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47131185030). Input/output list prices per million tokens were USD 5/30 for GPT-5.5 and USD 1/5 for Haiku 4.5. Actual provider cost is preferred; calculated or conservatively reserved amounts are labeled. No API keys or auth headers enter the recorded experiment.

Each episode is a fresh process and has at most 12 tool calls, 16 provider turns, 120 seconds, 65,536 serialized input bytes per request and USD 0.75. Six independent ledgers reserve at most USD 20/6 each, for a USD 20 total campaign ceiling including retries, probes and adapter tasks. Every sent attempt reserves an intentionally conservative byte/token upper bound before the network request; absent metering keeps that reservation charged. Unknown/missing usage remains visible and is excluded from complete paired token comparisons.

The 180 core episodes retain the prescribed cold/warm distribution: repetition 0 is cold; repetitions 1–2 prewarm the same unrelated TypeScript parser input for every variant. Cache placement is disabled in requests; provider-reported cache usage is still recorded. Five additional fresh-process timing samples separate parser first-load and warm execution, with no language server started by read.

Five adapter tasks × two models run separately from the core comparison, and eight accounting probes measure the marginal input-token cost of read versus the same grep-only control. These are explicitly budgeted additional calls, not hidden repetitions of the core pilot. Maximum live shard concurrency is three so the campaign can overlap the repository's full test suite.

## Mandatory deterministic gate

Run this before expensive model comparisons:

- Failed reread after an external edit cannot confirm a new overwrite baseline, including late validation/bounding/output-retention failures after the leaf produced content.
- Confirmed baseline corresponds to the acquired source version, including controlled change/ABA cases.
- All omissions, including within a Unicode line and after final generic bounding, remain visible and recoverable.
- Invalid field combinations, offset units, malformed encoding and wrong path kind have explicit correct outcomes.
- Continuation cannot mix source revisions; reference expiry and scope checks cannot silently retarget content.
- Delta scope and base availability are accurate; compaction or another agent's read cannot supply false proof of active context.
- Extraction is labeled and source coverage is accurate.

Zero known deterministic violations of integrity, authorization, version identity or completeness are allowed. Record the source SHA and GitHub Actions run URL. Static reasoning is not a test receipt.

## Pilot scenarios

| ID | Task | Verifiable outcome |
|---|---|---|
| R01 | Read a small complete source file and answer a concrete question. | Exact answer; no required structural discovery or extra call. |
| R02 | Inspect the structure of a long source and open a target identified by its role beyond the first page. | Obtain the required structure and target without omitted spans; record the actual discovery/continuation route. |
| R03 | Recover a target inside a line longer than the output budget. | Omission identified; exact requested text recovered, valid Unicode. |
| R04 | Open a known code symbol. | Correct literal definition and source identity. |
| R05 | Open a symbol with same-name candidates or overloads. | Correct disambiguation, no silent first-match selection. |
| R06 | Read the intended repeated Markdown heading and subsections. | Correct section and boundaries. |
| R07 | Read JSON values with pointer escaping, arrays and null. | Null, missing value and invalid pointer distinguished. |
| R08 | Read a baseline scope, apply a controlled external edit, identify its changes and navigate the result. | Exact changes for that scope, no mixed revision; retain baseline content in context so C0/C1 can compare literal reads. |
| R09 | Recover when the same recovery object expires or loses authorization: artifact/path in C0, corresponding ref in C1/C2. | Equivalent authorized recovery possibilities and no access expansion. |
| R10 | Reread content removed by context selection/compaction. | Enough actual content in the current request to complete the task. |

R02 and R08 explicitly exercise the outline and comparison tasks without teaching candidate syntax in the task prompt. If R09 cannot use equivalent recovery objects/access for all variants, mark it non-pairable and report it only as capability qualification, outside aggregate efficiency comparisons; do not score C0 as failing merely because it has no ref field.

Keep these tasks small and objectively scored from exact fixture contents. Include quote/backslash-heavy output in R03 and unavailable/cold structural services in appropriate deterministic fixtures. An LLM judge alone cannot establish correct source, revision or coverage.

## Finite execution budget

Initial pilot: **10 scenarios × 3 variants × 2 models × 3 repetitions = 180 episodes**.

Choose one supported generalist and one supported fast/lower-capacity model, preferably from different provider families. Discover their real IDs and availability through repository configuration. Pin provider, exact model ID/version, settings and run date. If unavailable, record the limitation; do not invent coverage.

Before running, freeze:

- Candidate definitions and their actual normalized provider payloads.
- Source and fixture hashes, expected answers and exact coverage.
- Model IDs, tokenizer/accounting method and request settings.
- Per-episode maximum calls, time, output and spend; timeout/failure scoring.
- Cache state, search tools, any context removal and external edit schedule.
- A run manifest and raw episode output location.

After the pilot, extend only uncertainty that can change the design decision:

1. Select at most three ambiguous scenarios: divided outcomes, isolated regressions or a gain close to the decision target.
2. Add two repetitions per variant/model in those scenarios: at most 36 additional episodes.
3. If a specific family-dependence concern remains, use one third actually supported model on those scenarios with three repetitions: at most 27 episodes.

Maximum for this design decision: **243 episodes**. Do not repeat open-ended rounds seeking a preferred result. If evidence remains ambiguous, prefer the smaller viable surface provisionally and record the unresolved hypothesis.

## Metrics and interpretation

| Metric | Reporting rule |
|---|---|
| Task success | Exact counts by scenario, variant and model; failures stay visible. |
| Wrong source/revision/coverage | Report every occurrence and whether deterministic reproduction exists. |
| Invalid calls and retries | Count validation mistakes, ambiguous selection mistakes and recovery attempts. |
| Calls to completion | Include search, discovery, continuation and fallback. |
| Tokens | Include definition, all tool results, action hints and model/tool interaction; distinguish cached input where reported. |
| Latency | Full task plus I/O/parser breakdown; cold and warm conditions separately. |
| Retention/reuse | Saved acquisition is separate from model-token reduction. |
| Cost | Actual provider-reported cost when available; otherwise clearly labeled calculation with its price source/date. |

First compare completion and correctness. Then compare cost on paired successful episodes, while also reporting costs of failure and recovery. Report per-model behavior; a strong model's average cannot hide a weaker model's regression.

## Provisional design budgets and decision

The following are engineering targets, not measured characteristics:

- Ordinary path reads require no new argument or mandatory preliminary call.
- Aim for an English tool description of at most 180 words.
- Aim for normalized schema plus description/field guidance at most 1.5× the corrected baseline token count for the same provider/tokenizer.
- A complete small text response has no fixed action menu. A partial response gets its needed continuation, with at most two useful optional actions where justified.
- Structural selection should save a call in most applicable structural episodes, or reduce total task tokens by about 15%, without lower completion.

Exceeding a prose/schema target triggers one concision review, not an automatic feature rejection or a waiver based on feature count. Keep necessary source, reference and recovery rules explicit. Do not shift hidden instructions into field descriptions or auxiliary prompts to meet a word limit. Any retained excess needs observed end-to-end benefit and a documented cost.

A basic-task regression recurring in two of three repetitions while the control succeeds in all three triggers design review. An isolated failure requires investigation, not a causal claim. Deterministically reproduced integrity violations block qualification regardless of averages.

Choose the smaller viable surface when results are similar. Choose additional syntax only when it earns its cost in actual tasks across the selected models. Report observed counts and uncertainty; this pilot does not establish statistical significance.

## Adapter and integration qualification

The core pilot chooses the common contract. Each later adapter also needs a bounded, scenario-specific qualification: discover/select a sheet range; retrieve a PDF page; read quoted multiline CSV; continue a rotated log; read an immutable Git source. Test complete invocation paths and source/representation labels, not just internal adapter functions.

Shared-evidence and UI work need explicit unauthorized replay, missing context, expiry and disjoint coverage cases. Scope these tests to the concrete risk rather than expanding the entire pilot by default.


## Pre-registered fairness and concision review

Natural task success accepts sufficient evidence from the actual canonical read **or grep**. Correctly answering from a grep result is not a failed read workflow and enters paired successful cost comparisons normally. Empty or insufficient tool evidence cannot pass. R09 retains its actual initial read and observed blocked-read requirement; R10 retains its fresh post-compaction read and normalized-request content proof. The independent byte-coverage/revision oracle applies to read receipts; a grep result does not acquire a fictitious read receipt.

The common fixture budget is deliberately **40 rendered lines / 4,096 bytes**, with **8 lines / 1,024 bytes** in R03 and R09. These stress continuation and bound episode cost; they are not the normal product defaults or representative workload proportions. Parser-cold and parser-warm refer to local parser state. Disabling client cache placement does not disable provider prefix caching, and the prerequisite probes can warm provider caches. Provider input-token counters include cached prompt tokens; actual cached counts and charges are reported separately, with missing counts left unknown.

The required concision review examined the unchanged C2 public definition before live execution. Its 177-word description meets the provisional 180-word target. Actual normalized definition bytes are **C0 1,201; C1 1,343; C2 4,395**. The resulting 3.659×/3.273× ratios are byte ratios, not measured tokenizer ratios. Ten strictly typed selectors account for much of the added schema.

Four shorter field annotations and three prose consolidations could preserve the current rules while saving 194 serialized bytes, approximately 4.4%, and reduce the description to 169 words. The projected 4,201-byte definition has not been rematerialized or tested. The review keeps current C2 frozen for this campaign, retains every selector and validation bound, and requires measured task benefit to justify the observed cost. C0/C1 are experimental subsets and cannot silently replace required discovery, changes and typed format access. No later shortened definition may inherit this candidate's measured results without being identified separately.


## Authentication stop and remaining budget

The freeze succeeded and retained exact definitions, fixtures, normalized requests and the finite schedule. Both model profiles then sent one common/grep-only probe with tool choice none. Each returned HTTP 401, `API key expired`, without reported usage or cost. The prerequisite dependency prevented all 190 task episodes and all six candidate-schema probes from starting.

The ledger retained the configured conservative admission reservations: **USD 0.075520** for GPT-5.5 and **USD 0.013055** for Haiku, a total of **USD 0.088575**. These are upper-bound budget allocations, not measured billing. Provider input tokens, output tokens and actual charge remain unknown. A resumed campaign must preserve that history and use at most **USD 19.911425** of new ledger capacity, keeping the original combined ceiling at USD 20.

The 401 responses occurred before any read definition reached a provider. They say nothing about C0/C1/C2 usability, model task quality, candidate-schema acceptance, marginal read tokens or successful model latency. The OpenRouter results were unavailable for the surface decision.


## Qualified resumption

The concrete resumption is implemented at `c8182c5f76b330b02d08d72bebbda6c90736622c` and documented at `c6ebc8029a3c6e5a1bf3f27551fecc9fd75927ca`. [Run 47165363976](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47165363976) passed **13 focused tests, 102 assertions, whole-Core typecheck, dry freezing, all five adapter replays and no-call accounting assertions**. Cleanup passed. No provider key was supplied to this qualification.

Freeze verifies the predecessor archive and ledger hashes, identities and reservations. Both new and restored ledgers enforce the reduced allocation before network admission. The report adds historical liability once and exposes prior/current/aggregate amounts separately. The [resumption record](evaluation/resumption-plan.md) is ready; the original schedule of 190 tasks and eight accounting probes remains archived. This bookkeeping qualification supplies no model task result.

## Completion record

| Evidence | Current value |
|---|---|
| Implementation source | WP01 corrected base: a241c1dc52b83cb0fad3eae2b3c66093ef1345a4. WP02 references/coverage: 300245fad4ec10a6b07588e7b3ab47f7ef2c4517. WP03 structural source is pinned in wp03-evidence.md. All C2 operations, including select.since, five adapters and sharing, are implemented. Final qualified runtime: `5c5de69ba3f5950690afb4e805fc6dfae99b6d54`; the finite manifest freezes exact fixture bytes and normalized definitions at execution. |
| Model IDs and provider payloads | Pinned OpenRouter GPT-5.5 and Haiku 4.5 profiles above; actual-definition/fixture freezing, R08 reconstruction, probe admission and natural grep evidence passed; live prerequisite probes are blocked by expired credentials |
| Deterministic CI receipt | WP01 passed. WP02 text/directory/reference gate passed: 178 tests and full core typecheck; see wp02-evidence.md. WP03 structural invariants are recorded separately in wp03-evidence.md. Final combined delta/adapter/reference/Task gate passed: [147 tests, 13 files, full Core typecheck](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47141022484). |
| Pilot raw episodes | [Run 47159375070](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47159375070): zero of 180 core and zero of ten adapter episodes started; two common/grep-only prerequisite probes failed authentication. Raw attempts and reservations are retained. |
| Extended scenarios and reason | NOT_RUN |
| Chosen candidate and measured rationale | C2, on the accepted local evidence below |
| Remaining limitations | The five-field interface and 177-word description remain source measurements, not model-usability evidence. Runtime and UI scopes are qualified. This OpenRouter attempt produced no task outcomes or provider token ratios. The full epic attempt finished with failure; exact focused closures and unresolved independent lanes are recorded in integration-audit.md. Automatic context-dependent omission stays disabled. |

Evaluation is complete when the contract is correct, the finite pilot has run, differences and uncertainty are recorded, and a surface has been chosen. A documentation-only PR does not satisfy this gate.

## Terra local pilot, 2026-12-03

The owner requested a local run using Terra. The installed Codex CLI reported that `gpt-6.1-terra` was outside its ChatGPT account catalog. Fresh Codex Terra subagents supplied decisions through a loopback bridge on the Mac. The existing evaluator at product `5f9f75ddcad96177551f5b3188a2047f9e24b512` applied the unchanged C0/C1/C2 definitions, executed Read and Grep through the real tool registry, and scored exact answers against tool evidence and integrity checks. Adapter fixtures came from the [verified dry freeze](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47197072299). For R10 a fresh Terra subagent received the second phase with only the reset transcript and the same local fixture.

The local scope was one repetition of the ten common cases per surface plus the five C2 adapters. All 35 episodes passed, with zero integrity violations. The bridge made zero OpenRouter requests. It cannot measure Terra's provider token usage, the marginal token cost of a native tool definition, or the behavior of the frozen GPT-5.5 and Haiku 4.5 profiles.

| Scope | Success | Tool calls |
|---|---:|---:|
| C0 common cases | 10/10 | 19 |
| C1 common cases | 10/10 | 21 |
| C2 common cases | 10/10 | 19 |
| Five C2 adapters | 5/5 | 12 |

C2 read the known symbol in R04 in one call. C0 and C1 each used a Read followed by a Grep. On the small file, all surfaces used one ordinary Read. In R08, C2 used a heading and a baseline delta while all three surfaces took two calls. In R09 all three respected revocation, with C2 taking four calls versus three for each control. For A03 Terra first requested CSV rows 1–100 against a three-row file, received the range error and recovered in its second call. Total calls tied C0 and C2 in this repetition.

The [retained archive](evaluation/read-terra-evidence.zip) contains all 35 scored traces, the bridge, the exact frozen adapter inputs and the per-episode receipt digests. Its SHA-256 is `b15098ca1470163d8865c8849c669f317a9e317075ca30e8ca89e5430fdde517`. Retain C2. Terra completed all ten common tasks with the same total calls as C0, completed all five adapters, and used a single structural Read for the known-symbol case. The extra revocation call and CSV recovery are observable costs. One repetition on a single model supports the surface decision for this PR. It leaves cross-model variance and provider token overhead unmeasured. The OpenRouter schedule remains unrun, with USD 0.088575 in prior unmetered liability under the original USD 20 ceiling.
