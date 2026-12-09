# S4 population, governance, automation, and historical evidence

`S4:L1:coverage-governance` · execution `a2095d5a-1464-4c38-a222-6376974fc9c9`; source `gustavomhss/hugr-orchestra@1cde2ff7a71bcf7aecb5d030917b577165135d38`; protocol `ee2521a5b966bd505cc95bd1c733e09e12f33531`. This L1 body distinguishes census, derived output and historical receipts from current acceptance. **Observed** means inspected source/static file structure. **Intended** is documented design. Historical claims stay attributed to their source. No code, local product test, workflow, model call, publication or deployment was executed.

`coverage.json` records path/blob/SHA-256/bytes/mode, class/group, depth, artifact keys and observer limits; `artifacts.json` is the source register. Historical citations use original pin; F = `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`; P = `96f273df8a5896e6aef0343b60d5a424ba5e2f66` (static). AG/H/D = `script/atlas-genesis/`, `modules/atlas/harness/`, `modules/atlas/docs/`.

## Population is complete; semantic depth is deliberately explicit

All **2,220** inventory paths have one matching row and one primary group. Their captured raw bytes were checked against byte length, SHA-256 and Git blob SHA-1 (`blob <length> NUL <bytes>`). This is an integrity/accounting check, not a product test or a claim that every file's behavior was understood. No symlink entries exist. Sorted repository paths, each with a final LF, hash to `0b99735199c8a9a4db61bf506dafe92acb76909dd9f9c48d8f521fb920c6cd1d`. Capture receipt SHA-256 is `a41b96c8633c7f4381eb8c1c21e4db42651bdca4925e0222a0e0a2340cc5d00b`; inventory SHA-256 is `3a24c33385bb1f302bf7136707461935378ce541f3fe15a0ff3a64c4be9c6877`. The generated coverage metadata records these computations and their encodings.

| Primary body/group | Preserved path counts | What the body establishes |
|---|---:|---|
| `atlas-engine` | 318 | Contracts 11; kernel 32; persist 46; index 51; grounding 25; knowledge 100; retrieval 26; memory 27. Selected identity, grounding, lifecycle, retrieval and memory mechanisms. |
| `atlas-host-genesis` | 658 | Adapter I/O 349; Genesis 64; CLI 160; tools 42; MCP 15; boundary 28. Selected composition, provenance, storage/ownership, mining and transport seams. |
| `continuity-rag` | 63 | Continuity 19 and RAG Studio 44, including their assigned specs/guides. Request reduction/archive and document diagnostic contracts. |
| This body, primary governance groups | 1,181 | Automation, harness/integration tests, generated UI design, docs, skills, historical records and repository support. |
| **Union** | **2,220** | Every row also links to this population/governance artifact. Cross-body navigation does not add build dependencies. |

Counts include tests/docs within each group. Classification separates executable components (383), test sources (687), fixtures (25), harness/probes, scripts/guards, generated outputs, design, instructions, historical evidence/data, config and event logs. No “non-code” category is omitted. Exact class totals are in the manifest and coverage summary.

Depth is explicit: excerpts support claims; other executables retain group context; tests retain their validation role; generated outputs retain the generator route; archives retain their origin. Integrity is checked throughout. None of these dispositions grants every branch or caller semantic sufficiency.

## Observer limits are not scope limits

Historical observer rejects excluded path segments, symlinks and files over 256,000 bytes; F raises the size bound to 2 MiB. The eight captured paths below remain in the historical population, not proved absent or now readable. [ownership-input.ts:21-190; F:9-10,174-184]

| Preserved path | Historical observer limitation |
|---|---|
| `.atlas/members/orch/memory/logbook.jsonl` | Refused path segment |
| `.atlas/project/board.jsonl` | Refused path segment |
| `.atlas/project/orientation.jsonl` | Refused path segment |
| `modules/atlas/harness/probes/__fixtures__/bench-driver-corpus/pkg-a/.atlas/index.scip` | Refused path segment; test fixture |
| `modules/atlas/harness/probes/__fixtures__/bench-driver-corpus/pkg-b/.atlas/index.scip` | Refused path segment; test fixture |
| `modules/atlas/boundary/src/generated/mine.js` | 397,146 captured bytes, over limit |
| `modules/atlas/boundary/src/generated/surface.js` | 557,017 captured bytes, over limit |
| `specs/atlas-ui/mock/data-real.js` | 2,302,009 captured bytes, over limit |

Structural inspection found four logbook records, 96 board records and nine orientation records, with event/hash/sequence/payload/supersession envelopes. These are historical committed data, not current session state, approval or publication. Their bytes/origins remain bound in coverage.

For a future runtime binding, a refused observer input must remain unavailable or be handled through an explicitly authorized compatible observer. Silently narrowing membership to omit these files, replacing unavailable with absent, or substituting a transport SHA-256 for a runtime input version would invalidate the comparison. Accepted L1A supplies the precise input/object boundary; the current evidence does not claim such a runtime binding exists. [protocol `references/transport.md`:16-39,105-149; `references/runtime.md`:30-65,74-127]

## Harness: useful guard intent, bounded measurement power

The harness is development tooling outside the product dependency path. Its README distinguishes gates that can fail CI, libraries that gates delegate to, and manually invoked probes. Ledgers pin invariant text and requirement clauses. Gate-directory policy requires a gate to fail on missing input and asks for planted-defect tests; a file that succeeds without inspecting anything belongs in a library. These are declared maintenance obligations, not results of this execution. [H/README.md:3-23,31-59]

The captured guards cover layer direction, reference models, specification and command drift, ID/ADR/requirement citation integrity, EARS co-amendment, documented transcripts, transport-service gates and exact Own snapshots. The nested Atlas CI file invokes them and names the reference-model/wiring distinction. Integration packages `e2e` and `e2e-blackbox` are preserved separately from production components; their tests are potential regression evidence, not live proof. [modules/atlas/.github/workflows/ci.yml:39-54; coverage.json groups `governance.harness` and `governance.integration-tests`]

The reference-model guard declares zero-value-caller specification models and named shipped counterparts: tools guard→store, emit→governed emit, pack→retrieval-model; pure reconstruction remains reference. Direct reachability can miss rings/dead exports. P registers host Genesis/Own/impact entries and moves own-impact to live; declared counts are not a current run. [H/gates/reference-model-guard.mjs:4-56,117-136,194-236; P:139-146,278-279]

Probes include staleness/recall, concurrency, metered/fake model and adjudication instruments; captured JSON/JSONL/TSV reports preserve their original context. An old agreement score does not establish fresh independent semantic judgment. The harness README references `.github/workflows/test.yml`; that name is source documentation and was not verified as the currently effective outer CI route here. Likewise nested `modules/atlas/.github/workflows/ci.yml` is a preserved standalone contract; its location must not be confused with a root workflow execution receipt. [H/README.md:9-14,25-29; modules/atlas/.github/workflows/ci.yml:1-34]

## Legacy Genesis automation: fixed inputs, bounded continuation, sampled judgment

The historical 92 `script/atlas-genesis` paths cover indexing, model transport, checkpoints, retained candidates, frontier, judgment, publication, scanning, calibration and tests/data. Historical workflow had six jobs/15 inputs; P declares mine/publish and three inputs. This is not native Genesis import; successor modes/helper review remain open. [S4-R-001]

**Index and baseline identity.** `index-reuse.mjs` has a reviewed-change whitelist and checks a nonempty indexed document set, unchanged normalized paths, exact Git tree bytes and tracked link targets with cycle protection. It binds reuse to an immutable source revision rather than “the latest artifact.” `script/atlas-baseline.mjs` derives the module's historical source root and can create a synthetic comparison commit/tree for CI, including an empty-tree fallback. Such a comparison commit is machinery for a gate, not the original source revision or evidence that this producer ran Git reconstruction. [AG/index-reuse.mjs:15-100; script/atlas-baseline.mjs:1-23]

**Checkpoint contract.** Checkpoint snapshots admit only named staging/CAS/per-arm plan/report/continuation paths, check files and symlinks, bind a revision/run/attempt/index/budget/arms/wrapper/profile identity, and validate canonical base64, file SHA-256, CAS identity, sequence and prior-envelope hash. Compression is bounded and credentials are scanned before packaging. These checks preserve a particular interrupted operation's state; they do not approve its knowledge. [AG/checkpoint.mjs:19-64,67-163,230-246]

Continuation policy requires exact source identity, retry request, budget, arms, index/retained runs, wrapper/profile, settings and seed hashes; a separate completed successful proof receipt must match repository/workflow/event/branch/run/attempt/head and nonexpired artifact identity. It hardcodes pool width eight and subscription auth mode and freezes a clone of the accepted policy. That specificity matters: this function is not a general “resume any successful run” permission. How every HTTP/remote/compiled worker handles all failures remains a semantic gap outside the inspected core. [AG/checkpoint-continuation-policy.mjs:4-48,51-70]

**Historical sampled judge.** All eligible below 20; else 10% clamped 20–60. One JSON verdict line, bounded reason/non-obvious flag; nonempty sample, true ≥0.88, true/non-obvious ≥0.4, failures ≤0.1. Historical indexed witness and claim evidence are not current guarantees: P differs materially, so exact evidence requires defensive revalidation. No measured accuracy. [AG/judge.mjs:24-40,103-145,194-212; S4-R-092]

Historical workflow uses up to three parallel requests, one malformed retry, binding score on publish and no independent-model calibration. P's independence comment is not execution evidence. Neither sampled judge substitutes for native independent J1/J2. [ .github/workflows/atlas-genesis.yml:1323-1338; S4-R-001; S4-R-092]

**Calibration evidence.** The real-data evaluator pins corpus/source Git blobs, evaluator/helper/prompt hashes and a fixed calibration/held-out partition; preparation excludes references and validates the corpus before writing prompts. Reference checking validates ID coverage and verbatim source spans, explicitly not semantic label correctness. Scoring requires distinct reference producer IDs, rechecks prompt reconstruction, maps missing/malformed calls to unverifiable and retains their denominators. Its report says the references are fallible, blinding is instructional rather than access-isolated, proposer/judge are not independently modeled, and one fixed corpus cannot establish general accuracy. Preserved freeze/reference/result JSON records remain historical data with those limits. [AG/realdata-evaluate.mjs:35-72,86-135,185-238]

## Workflow publication is a separate operation with a concrete output

Historically dispatch-only `atlas-genesis` publishes only on requested publish, successful mining and binding judgment. Actor/ratifier are self-asserted, not identity authentication. Plan holds false/unverifiable parents, excludes quarantine and checks settled output. P changes evidence/eligibility validation; publication held until exact judge/staged/output binding is verified. [ .github/workflows/atlas-genesis.yml:13-27,1396-1410,1455-1480; AG/publish-plan.mjs:79-145; S4-R-093]

Historical flow exports units, materializes Own, checks excluded identities and uploads a binary patch for Maestro's PR; patch ≠ merge/activation. Historical scanner matches supplied values/shapes, refuses unavailable inputs and reports files only. P's planner/scanner differ; require complete output validation and fail-closed synthetic scan receipts before publication. No live secrets or scans used. [ .github/workflows/atlas-genesis.yml:1-11,1495-1529,1552-1568; AG/publish-plan.mjs:120-145,193-208; AG/secret-scan.mjs:11-50,54-69; S4-R-093/094]

`atlas-pilot` is the historical change-scoped regression lane; F adds evaluation/native/recovery/provenance tests, Bun typecheck, maintenance syntax and guard receipts (not executions). `atlas-guard` checks Own anchors; required status is external. `atlas-worklist` uploads stale worklists, not repairs without a store. Nested release is draft, tarballs only, publishing disabled. No live protection, CI or deployment inferred. [.github/workflows/{atlas-pilot,atlas-guard,atlas-worklist}.yml; F/pilot:7-12,31-53,171-180; modules/atlas/.github/workflows/release.yml:1-44]

## Generated UI, design, skills and archives have different authority

The 162 UI-spec paths comprise 143 design/build materials and 19 prototype files. The mock README calls it an interactive design preview: default Illustrated mode adds marked examples, actions are simulated and never touch a store. Its “real” data is generated from a named older local Atlas store; import statements stand in for SCIP dependencies. `extract.py` hardcodes that local repository origin and writes static JS. A display of ratification, memory or health in this prototype is not a live product receipt. [specs/atlas-ui/mock/README.md:1-31,59-71; specs/atlas-ui/mock/extract.py:1-104]

`data-real.js` and `data-spawns.js` are generated datasets; latter from earlier continuity-run evidence. Preserve bulk by origin, not instructions. Historical boundary's 18 JS/declaration outputs are executable bundles with entry mapping/parity generator; P declares ten entries, serial builds and split surface declarations, not a verified output count. Three historical Own artifacts have a separate freshness/membership guard. No generation/parity/freshness run. [specs/atlas-ui/mock/README.md:12-31,64-70; modules/atlas/boundary/script/build.ts:1-85; modules/atlas/packages/retrieval/src/own-snapshot.ts:192-262; P/build.ts:9-32,77-103]

Atlas's 673 documentation paths include 23 ADR files, 75 other design documents, 57 references, 85 requirement files, 17 method files and the historical results/prompts. They preserve decisions, amendments, old baselines and contradictory status text. ADR-0008 records why mining must use staging and later corrections to stale implementation statements. ADR-0011 is still headed Proposed and contains historical measurements plus a later note deleting unwired escalation code. Read a dated measurement as a dated claim; reconcile current behavior with the pinned implementation. Two files have the ADR-0016 prefix, so the full path matters. [D/adr/ADR-0008-mining-writes-to-staging-not-to-knowledge.md:3-25,50-71; D/adr/ADR-0011-the-model-is-an-operator-supplied-command.md:3-19,28-48; coverage.json]

Root Atlas skills coexist with older `.claude` methods and generated Own skills. Historical skills describe caller identity, raw Memory and pending writers; P documents joint decision receipts, revised hosted tests and user-repo policy provenance. Authored instructions do not prove deployment. Historical policy-lock refers to another repo; not today's access settings. [ .orchestra/skills/atlas-ownership/SKILL.md:31-45,58-70; .orchestra/skills/atlas-maintenance/SKILL.md:125-141; D/governance/policy-lock.md:10-58; S4-R-004/005]

Prior campaign result/prompt directories, consultation transcripts and probe/evaluation records remain exact-origin evidence. Their bodies were not imported as new reviewer opinions, instructions or runtime receipts. Accepted L1A is navigation for identity/publication; its exact body remains unchanged. L1B's four bodies have empty build dependencies and fresh request/response references. No L2 result exists in this unit.

## What a maintainer can safely conclude

This finite population is preserved; companion bodies distinguish live paths, reference models, stale evidence, unavailable observation, proved absence, candidates and published carriers. Depth gaps remain for unread historical conversations, tests/recovery branches, generated parity and external host/CI enforcement. Independent review and later runtime binding/publication require their own evidence; this bounded L1 union is not whole-domain completion.
