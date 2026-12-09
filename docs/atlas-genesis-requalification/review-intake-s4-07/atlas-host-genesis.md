# Atlas host, transports, and candidate Genesis

`S4:L1:atlas-host-genesis` · source `gustavomhss/hugr-orchestra@1cde2ff7a71bcf7aecb5d030917b577165135d38`; execution `a2095d5a-1464-4c38-a222-6376974fc9c9`. This is static L1 evidence. **Observed** means visible in pinned code; **intended** means a source contract or instruction; **inferred** consequences are identified. No product command, model, test, build, runtime observer or publication ran. `artifacts.json` provides revision/Git-blob/SHA-256 identities; `coverage.json` records the preserved population and inspection depth.

Prefixes A/G/L/T/S expand to `modules/atlas/packages/{adapter-io,genesis,cli,tools,mcp-server}/src/`, B to `modules/atlas/boundary/`, N to `modules/atlas/packages/knowledge/src/`. Historical citations use the original pin; F = `34da8aa2aa2685324894aa3f8c52cfcf6d525b12`; P = `96f273df8a5896e6aef0343b60d5a424ba5e2f66` (static). See `S4:L1:atlas-engine`, `S4:L1:ownership-boundaries`.

## Purpose: bind a real repository to the pure engine without handing it authority

The host supplies filesystem/Git/SCIP/AST/model/store adapters while separating candidates, published knowledge, policy and provenance. Historical `composeRuntime` creates the store, applies provenance, conditionally replays committed knowledge and builds shared read access; CLI initializes AST before composition. P binds verification to the shared index view, recovers pending exports for trusted provenance and no longer exposes the historical direct ownership path here. [A/compose.ts:128-174,233-282; L/bin.ts:16-44,52-127; P/compose.ts:243-271,505]

The adapter package is substantially broader than one door: its preserved population includes verification, history/index/model input, ownership publication/rebuild, surface UI ports, native memory, durable logs and diagnostics. Selected consequential seams below have source inspection; uninspected files retain an explicit group/depth reason rather than an assertion that the entire adapter was proved correct.

## Identity, policy and provenance: distinct controls with explicit limits

CLI/MCP actor identity comes from `ATLAS_ACTOR`, else Git user email, else an empty string. Ratification comes from a separate environment value. The source expressly calls this caller-supplied identity and an anti-accident guardrail, not authentication. Keeping actor fields out of model payloads narrows an accidental channel; it does not stop a process owner from selecting environment values or Git configuration. [A/compose.ts:128-174; N/ratify/ratify.ts:94-107,129-145]

Policy defaults have empty authorization scopes, denying writes when absent or unusable. Membership checks use scope declarations; scope selection follows the longest path-segment prefix. An absent/empty anchor binding imposes no additional anchor restriction, while a populated binding requires the exact anchor. A syntactically nonempty scope alone is not authorization. [A/policy.ts:55-105,236-271; N/write/authz.ts:58-60]

| Provenance returned by source | Read/write consequence in captured composition |
|---|---|
| `trusted` | Use the gated local store; allow the composed write/replay path. |
| `tracked-staging` | Refuse reads through the protected access result; no trusted write path. |
| `tracked-provable` | Read only a projection and CAS view filtered through current re-proof; writes remain refused. |

The classifier checks tracked `.atlas/cas/` and projection/staging sidecars, prioritizing staging. Committed logs and `blobs/` are a different population. `git ls-files` failure is caught as `trusted`, and the classification is cached for that constructed callback. This is a concrete limit: “trusted” does not prove an authenticated origin or that a copied store outside Git passed a door. Re-proof filtering is not permission to fall back to the raw store when it fails. [A/store-provenance.ts:94-104,127-155; A/read-access.ts:1-32,140-158,183-203; A/compose.ts:233-282]

## Storage, governed emission and committed replay

`createDiskStore` implements CAS. Reads require a 64-hex address, no symlink following, regular bounded file (64 MiB), containment, parsing and re-hash; invalid/unavailable is undefined. Writes derive identity. Projection decisions run against the generation they settle and may retry; staging is separate. Older unconditional persistence is last-writer-wins. P delegates complete CAS publication and requires guarded readback; projection decisions carry export intentions. Helper correctness is untested here. [A/store.ts:121-148,180-229,240-287,301-325; P:129,215-218]

Historically governed emission validates requests, dispatches families, rederives truth, and checks incumbent authority, ownership attachment and ratification origin in the commit decision. CAS precedes projection references; contention/untrusted/unreadable results refuse. Pure emit/grounding helpers are not the shipped door. P changes the ownership/claim-evidence contract; equivalent current guarantees require defensive review and are held. [A/governed-emit.ts:169-214,246-308,354-378,395-402; modules/atlas/harness/gates/reference-model-guard.mjs:122-127; P/governed-emit.ts; S4-R-027]

Historically the wrapper appends changed rows after settlement with actor/time/source and CAS blobs; staging and deleted rows are not logged. Reads require entry/seat-folder/key consistency, not authenticated actor identity. P retains pending export intentions with the projection, recovers original events and selects ancestry before timestamp/content tie-break. Full delegated recovery is unverified. [A/knowledge-log.ts:49-83,91-120; .orchestra/skills/atlas-ownership/SKILL.md:40-45,66-70; P/knowledge-log.ts:43-119,127-168]

Historical replay compares rows excluding `derivedAt`, restores referenced blobs and applies proven, authorized, re-proved facts; other resolved rows stage, and missing/rejected/unreadable/refused cases remain reported. Existing local CAS can satisfy restoration; raw commit avoids re-logging. P adds row/claim support, scope/anchor, ancestry and concurrent-incumbent preservation checks. This is a distinct trust path; no full helper correctness or execution is inferred. [A/knowledge-replay.ts:41-105; A/compose.ts:233-282; P/knowledge-replay.ts:50-157]

**Impact.** Composition may reconstruct state by replay. A portable log is not an approved projection or ownership publication. Historical Memory reads sequence-ordered records, orientation keys its payload; P Memory additionally composes joint decision receipts. Do not generalize knowledge replay to them. [ .orchestra/skills/atlas-usage/SKILL.md:28-32; A/memory-store.ts:45-70; A/orientation-store.ts:59-76; P/memory-store.ts:59-66]

## Ownership publication, observation and rebuild

Historical ownership access selects exactly one provenance-filtered scoped advisory carrier matching tier, slot and claim/receipt, excluding retired carriers; missing/ambiguous holds. F adds evaluation-only carrier/context, manifest binding, budgets and labels. P host composition no longer installs that direct historical path. CAS/evaluation is not operational publication. [A/ownership-access.ts:18-48; N/ownership/read.ts:16,36-95; F/access:24-72, policy:28-100, manifest binding:10-34; P/compose.ts; S4-R-024]

The host observer distinguishes present version, corroborated absence and unavailable; the older version callback loses the latter distinction. Historical input limit is 256,000 bytes; F raises it to inclusive 2 MiB, retaining path/symlink exclusions. Limits do not shrink coverage. Transport SHA-256/Git blob is not the runtime input version. [A/ownership-input.ts:21-190; F:9-10,174-184; S4:L1:ownership-boundaries]

Rebuild checks registered recipes, declared inputs/contracts/predecessors, complete membership, captured bytes/lists and observations around work. Missing required/unavailable inputs HOLD; affected topological work can reuse unchanged input/dependency hashes and rechecks the candidate graph. No-change can return without calls. F refuses v2 on ordinary rebuild and has a separate evaluation preparation/finalization path with new exact evidence; neither is activation. Fixture evaluator output and structural reviews do not establish independent judgment. [A/ownership-rebuild.ts:1-300; F:107-109; F/evaluation-rebuild.ts:51-228,232-282]

The fresh native transport protocol at `ee2521a5b966bd505cc95bd1c733e09e12f33531` carries exact body files, source identity and bounded request/response/review references. That does not make this producer a runtime importer. The historical `scripts/ownership-pilot.ts` consumes a specific previous campaign corpus and reviewer/runtime-binding layout; it is not a generic adapter for these four L1 bodies. Its predecessor bindings cannot be silently reused. [modules/atlas/scripts/ownership-pilot.ts:1-158; .orchestra/skills/execute-genesis/references/transport.md:16-39,105-149; .orchestra/skills/execute-genesis/references/runtime.md:30-65,74-127]

## Tools, CLI and MCP: shared dispatch does not mean identical surface

The current handler's `GOVERNANCE_SURFACE` names six tools: init, query, emit, reconcile, link and memory-emit. `WRITE_PATHS` names three: emit, link and memory-emit. Read/planner entries separately include anchors, slots, draft, check, doctor, node and four memory reads. `atlas-diff` is explicitly declared unreached rather than silently counted as shipped. Older five/two prose must not override these arrays. Governed refusal, malformed call and internal failure have distinct handler envelopes; an internal fault is not attributed to caller syntax. [T/handler.ts:35-62,101-112,390-428]

CLI adds command-specific paths beyond shared tools. It parses help/commands, refuses a failed composed read-access result except initialization, routes mining/specialized legs, then marshals common handler calls; init also writes the ignore rule. MCP declares schemas and dispatches shared handlers plus specialized reads, serving over stdio. The MCP README describes Orchestra integration as in-process through the boundary rather than through this standalone server. Source presence proves those entry points exist, not that an external client in this execution used either transport. [L/cli.ts:300-343,575-615; S/server.ts:44-55,262-316; modules/atlas/packages/mcp-server/README.md:6-17]

For dependency/trigger query, the host rebuilds a retrieval model from current projection rows, excludes retired facts, maps all facts per anchor, computes reverse dependency closure, and keeps an empty trigger map in this construction. It uses current-node identity to locate returned facts before minting a pack. The shared bands function separates governing tiers from T2 advisory and enforces an advisory prefix cap of 2,000 measured **claim string units**; off-lattice tiers enter neither band. This is more precise than calling every cap model tokens or claiming the reference pack assembler is the live query path. [A/retrieval-model.ts:48-105,124-147; T/bands.ts:36-56,85-107]

## Candidate Genesis: bounded extraction is not publication or semantic understanding

Historical extraction orders by PageRank/rank, caps visited sites at min(frontier,200) by default, stops on a trailing 20 with fewer than four admits, and permits one to four proposals per collection. P interface accepts a single proposal, tagged abstention or null per site. Admission is mechanical, not model confidence; adapter compatibility remains held. The admit harness routes advisory, predicate, relation, negation, transition and test-vacuity with optional verifier ports. [G/extract.ts:25-26,168-216; G/admit-harness.ts:132-163,216-239; P/extract.ts:116,177-195]

The controller holds pending closure state, returns counters/outcomes/failures, resumes remaining rank or an empty report, reruns changed buckets and hands off via callback. P drops the separate `admittedClaims` metric; do not compare site counts as claim counts. Closure state is not durable continuation; see `coverage-governance` for historical checkpoint orchestration. [G/run-controller.ts:246-365; P/run-controller.ts; S4-R-049]

Seeding does not invent ratified policy: missing T0 constitution/conventions or mission/terrain/ontology inputs produce explicit UN-SEEDED results; mission stub information is unratified. Mining binds separate `commitStaging` storage under reserved `atlas:mined`/T2. A tracked/unreadable/contended staging store has a concrete refusal and is not overwritten into apparent success. Staging/admission is not a semantic-review receipt, and promotion still crosses a governed door. [G/seed.ts:82-119; L/mine-staging.ts:15-46; modules/atlas/docs/adr/ADR-0008-mining-writes-to-staging-not-to-knowledge.md:50-71]

Model config is external to the analyzed repository; in-repo commands refuse. Missing config means no model; unreadable/invalid/malformed have errors. It requires propose command/args, integer timeout and exact integer cost ratio; version probe has five-second bound. Historical CLI arms: advisory, dependency, count, definition, semantic; captured workflow allowlist narrower. P workflow has mine/publish jobs, not all historical modes. Prompts/parsers produce candidates, not authority. [A/model-config.ts:96-201; L/mine-proposer.ts:43-67,90-109; .github/workflows/atlas-genesis.yml:1107-1115; P/workflow; S4-R-001]

## The generated boundary is a host package with traceable owners

The boundary exports checked-in JS and declaration bundles. Its build script maps each public subpath to a source entry, resolves Atlas packages to source, builds node-targeted ESM with Bun, generates declarations, and can compare exact output bytes with `--check`. No generation or parity check ran here. The two oversized bundles remain in coverage even though the ownership file observer refuses their size. [B/package.json:1-63; B/script/build.ts:1-85]

| Public boundary subpath | Source entry |
|---|---|
| root | `retrieval/src/host-context.ts` |
| `materialize` | `retrieval/src/own-snapshot.ts` |
| `native-header` | `adapter-io/src/native-header.ts` |
| `native-memory` | `adapter-io/src/native-bound.ts` |
| `surface` | `adapter-io/src/surface/index.ts` |
| `mine` | `cli/src/surface-mine.ts` |
| `context` | `adapter-io/src/context-log.ts` |
| `record` | `persist/src/host-adapter.ts` |
| `record-log` | `adapter-io/src/record-log.ts` |

All table entries are relative to `modules/atlas/packages/`. This mapping identifies the edit/regeneration starting point. A checked-in bundle is an executable consumer artifact, not independent proof of source parity or host invocation. The Continuity archive imports the context subpath, whose source is available here; external Orchestra Session/board authorization and lifecycle remain separate integration boundaries. [B/script/build.ts:1-85; modules/continuity/src/v2/archive.ts:7-13]

## Maintenance and remaining uncertainty

Review governance across compose/policy/read-access/emit/commit; portable knowledge across layout/log/replay; ownership across observer/access/rebuild/shape/read/update-plan; mining across config/proposer/controller/admission/staging. P boundary declares ten entries including genesis-knowledge, split surface declarations and serial builds; no generated parity or caller execution proved. Verify current policy provenance and deployed consumers independently. [P/boundary/package.json:27-30; P/boundary/script/build.ts:9-32,77-103; P/reference-model-guard.mjs:139-146]

Semantic gaps remain in uninspected verifier families, concurrency failure branches, full UI surface port behavior, generated/source parity, all model transport recovery variants, and external host enforcement. Recorded policies and exported factories do not prove that an uninspected host invokes them. The captured source permits precise bounded statements above; it does not establish a successful run, current source freshness, complete solver soundness, live authenticated ratification or completed S4 ownership. Build dependencies are empty because this is direct-source evidence; navigation to other L1 units is not an accepted predecessor for L2.
