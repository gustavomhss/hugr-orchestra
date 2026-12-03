# Read evolution: model usability evaluation

Status: **NOT_RUN**. Model selection: **MODEL_SELECTION_PENDING**. Numbers below are a proposed experiment budget and decision criteria, not measured results or statistical guarantees.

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

The final C2 spelling must be frozen in a manifest before running. If closure of discovery requires an additional small field, record it accurately rather than reporting a five-field candidate. C1/C2 must not claim an operation exists unless a model can reach it using their actual published contract.

Use the same corrected engine, fixtures, source versions, permissions, content limits, text presentation and completeness semantics. Use the same parsing machinery when a path requires parsing. Give all variants the same auxiliary search tools and task information.

When discovery exposes an outline, C0 gets corresponding names and source ranges while C1 gets references. Do not secretly give only one variant the target location. A known symbol in a task is known to all variants. Saving a discovery call is a legitimate benefit of direct selection.

Use one tool named `read` in every episode. Do not reveal variant labels to the model. Alternate variant order. Do not teach the candidate through a special long task prompt. Include only its actual shipped tool definition and normal runtime guidance.

Separate cold and warm conditions. Do not warm indexes, parser or retention caches for only one variant. Reset state between episodes unless the scenario explicitly tests reuse.

## Mandatory deterministic gate

Run this before expensive model comparisons:

- Failed reread after an external edit cannot confirm a new overwrite baseline.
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
| R02 | Find a target beyond the first page of a long file. | Reach the target without missing source spans or mixing versions. |
| R03 | Recover a target inside a line longer than the output budget. | Omission identified; exact requested text recovered, valid Unicode. |
| R04 | Open a known code symbol. | Correct literal definition and source identity. |
| R05 | Open a symbol with same-name candidates or overloads. | Correct disambiguation, no silent first-match selection. |
| R06 | Read the intended repeated Markdown heading and subsections. | Correct section and boundaries. |
| R07 | Read JSON values with pointer escaping, arrays and null. | Null, missing value and invalid pointer distinguished. |
| R08 | Continue while another actor changes the source. | Revision preserved or explicit failure/restart according to guarantee. |
| R09 | Recover from an expired or unauthorized reference. | Useful authorized recovery; no access expansion. |
| R10 | Reread content removed by context selection/compaction. | Enough actual content in the current request to complete the task. |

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

## Completion record

| Evidence | Current value |
|---|---|
| Implementation source | NOT_IMPLEMENTED |
| Model IDs and provider payloads | MODEL_SELECTION_PENDING |
| Deterministic CI receipt | NOT_RUN |
| Pilot raw episodes | NOT_RUN |
| Extended scenarios and reason | NOT_RUN |
| Chosen candidate and measured rationale | PENDING |
| Remaining limitations | Runtime and model behavior are unqualified. |

Evaluation is complete when the contract is correct, the finite pilot has run, differences and uncertainty are recorded, and a surface has been chosen. A documentation-only PR does not satisfy this gate.
