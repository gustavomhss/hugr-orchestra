# Findings register

Baseline: `6fd538bb559c0bbb832065f6e5af94dd8026b09c`. Status: OPEN. P0/P1 are proposed go-live priorities, not measured incident frequency. STATIC = code establishes the described condition; HISTORICAL = preserved observation; REPRO REQUIRED = native reproduction not executed. No independent model reviewer invoked; cross-checks are source/receipt/history comparisons by the auditing assistant.

## F01 — No demonstrated cross-surface reconciliation

**P0 · STATIC + HISTORICAL**

**Evidence:** [packages/core/src/atlas-genesis.ts L41-L112](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/core/src/atlas-genesis.ts#L41-L112) reads a configured carrier and mounts; [packages/core/src/atlas-query.ts L31-L170](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/core/src/atlas-query.ts#L31-L170) plans/runs against workspace facts and candidates; [modules/atlas/packages/adapter-io/src/surface/workspace-own.ts L16-L67](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/surface/workspace-own.ts#L16-L67) builds Own from the project store. Historical Mac receipt confirms distinct roots and missing canonical projection. These representations may legitimately differ, but their lineage and consumption are not reconciled.

**Acceptance / falsification:** Map every accepted artifact, observation and governed fact to its typed consumer(s) or explicit exclusion; compare real Library/Facts/Own/agent receipts under one release identity.

## F02 — Global Own assets absent from audited dev

**P0 · TREE + HISTORICAL**

**Evidence:** Root OWN-SNAPSHOT.json, TERRITORY-CATALOG.json and .orchestra/skills/own are absent at the pinned dev tree; root path history searches returned no commits. [modules/atlas/OWN-SNAPSHOT.json](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/OWN-SNAPSHOT.json) covers one unit, with one 1,213-byte skill, one invariant, three source blobs and no relations/advisory/drill. This does not rule out local untracked assets.

**Acceptance / falsification:** Enumerate required canonical ownership units independently; materialize a recovered project corpus in a fresh clone and verify its exact unit/file set and actual consumption.

## F03 — Mining publication does not carry complete native knowledge

**P0 · STATIC**

**Evidence:** [.github/workflows/atlas-genesis.yml L321-L408](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/.github/workflows/atlas-genesis.yml#L321-L408) restores staging/CAS/policy, promotes and builds Own but stages only snapshot, territory and skills in the patch. Other portable export mechanisms exist; this patch does not include native knowledge logs/blobs. No actual historical loss inferred.

**Acceptance / falsification:** Reconcile all promoted IDs with portable export/replay and served facts in a fresh clone, including every refusal and omission; do not copy raw CAS as trusted authority.

## F04 — Own CI watches module scope rather than published project root

**P0 · STATIC**

**Evidence:** [.github/workflows/atlas-guard.yml L23-L80](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/.github/workflows/atlas-guard.yml#L23-L80) and [.github/workflows/atlas-worklist.yml L23-L69](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/.github/workflows/atlas-worklist.yml#L23-L69) use modules/atlas, while Genesis publishes root assets. Historical qualification records a successful no-op guard and nativeOwnProof=false.

**Acceptance / falsification:** Root anchor edit, root skill deletion, new unit, internal module anchor edit must produce required failure or exact worklist. Enable after baseline sync, not before.

## F05 — Self-referential coverage oracle

**P0 · STATIC**

**Evidence:** [modules/atlas/packages/retrieval/src/own-snapshot.ts](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/retrieval/src/own-snapshot.ts) emits graphCoverage COMPLETE from snapshot entries and verifies recomposition against that same declared set. [modules/atlas/packages/adapter-io/src/own-source.ts L83-L90](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/own-source.ts#L83-L90) separately enumerates available spatial units. A one-unit snapshot cannot certify complete repository coverage.

**Acceptance / falsification:** Independently enumerate expected units and reject missing unit, unknown graph/language coverage or malformed graph evidence. Distinguish complete scoped pack from complete project.

## F06 — Authoritative numbered generations versus compatibility mirrors

**P0 · STATIC; REPRO REQUIRED**

**Evidence:** [modules/atlas/packages/adapter-io/src/sidecar.ts L165-L169](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/sidecar.ts#L165-L169) documents mirror lag; [modules/atlas/packages/adapter-io/src/sidecar-commit.ts L145-L225](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/sidecar-commit.ts#L145-L225) publishes mirror best effort after authoritative commit; [modules/atlas/packages/adapter-io/src/surface/read-store.ts L69-L94](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/surface/read-store.ts#L69-L94) reads mirrors. [modules/atlas/packages/adapter-io/src/surface/read-manifest.ts L24-L88](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/surface/read-manifest.ts#L24-L88) explicitly labels independent-domain reads mixed.

**Acceptance / falsification:** Scratch store with authoritative N+1 and mirror N, failed mirror write and concurrent commits; every current read must reconcile or explicitly refuse/historic-label. Measure real incidence separately.

## F07 — Raw inspection is weaker than governed CAS reads

**P0 · STATIC; REPRO REQUIRED**

**Evidence:** [modules/atlas/packages/adapter-io/src/surface/read-store.ts L130-L239](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/surface/read-store.ts#L130-L239) reads sidecar claim and object-shaped JSON named by CAS hash without comparing semantic CAS identity, and filters malformed rows. [modules/atlas/packages/adapter-io/src/surface/read-source.ts L43-L74](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/surface/read-source.ts#L43-L74) captures byte digest, not equality with requested CAS address. [modules/atlas/packages/adapter-io/src/store.ts L211-L276](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/store.ts#L211-L276) enforces native content identity. Raw inspection is legitimate if never elevated to governed truth.

**Acceptance / falsification:** Scratch CAS missing, changed or malformed object, corrupt row and untrusted tracked projection. Governed reading must refuse; inspection must expose partial/error and preserve counts.

## F08 — Freshness false-negative risk for removed and dirty sources

**P0 · STATIC + HISTORICAL; REPRO REQUIRED**

**Evidence:** [modules/atlas/packages/adapter-io/src/surface/read-git.ts L71-L100](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/surface/read-git.ts#L71-L100) marks drift only for two resolved unequal historical/HEAD blobs, not missing HEAD or dirty worktree. [packages/app-shell/src/orchestra/chapters/atlas/v2/knowledge-data.ts L7-L20](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/app-shell/src/orchestra/chapters/atlas/v2/knowledge-data.ts#L7-L20) can classify stored FRESH without drift as current. Historical K1 30-day vs 14-day working-copy mismatch was observed; clarification of copy is not proof of fresh verification.

**Acceptance / falsification:** Deletion, rename, dirty semantic edit, missing revision, Git error, unchanged source. Separate recorded historical freshness, unavailable source, and reverified current anchor.

## F09 — Briefing accepts inspection rows without live validity gate

**P0 · STATIC; REPRO REQUIRED**

**Evidence:** [packages/core/src/atlas-query.ts L97-L128](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/core/src/atlas-query.ts#L97-L128) permits either available projection or staging; briefing filters T0/T1 and non-superseded, not live freshness/proof. This is an inspection API, not proof of actual agent use.

**Acceptance / falsification:** Test staging-only, stale governing row, CAS mismatch and missing source. Operational governing briefing must use verified read or show precise unavailable state.

## F10 — Claim and staged successor visibility collapses

**P1 · STATIC; REPRO REQUIRED**

**Evidence:** [modules/atlas/packages/adapter-io/src/surface/read-store.ts L80-L94](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/surface/read-store.ts#L80-L94) hides staging entries sharing a projection key; factRow uses row.claims[0] (L137–164); pack-shape uses joined claim set. Intended dedup can obscure other claims/revisions.

**Acceptance / falsification:** One node with multiple claims and a distinct staged revision: preserve every claim provenance and candidate identity; count nodes, claims and candidates separately.

## F11 — Own freshness checks differ for role and gotchas

**P0 · STATIC; REPRO REQUIRED**

**Evidence:** [modules/atlas/packages/adapter-io/src/own-source.ts L253-L291](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/own-source.ts#L253-L291) selects lowest-key definition without live freshness check at selection. [modules/atlas/packages/adapter-io/src/own-bands.ts L64-L85](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/own-bands.ts#L64-L85) uses FRESH placeholder for gotcha tier membership and carries stored fact, unlike live invariant freshness. Actual stale production gotcha not observed.

**Acceptance / falsification:** Drift a gotcha and role definition outside selected invariants; compare live oracle, export and host consume. No stale role/gotcha served as current.

## F12 — Own relations and role are limited

**P1 · STATIC**

**Evidence:** [modules/atlas/packages/adapter-io/src/own-source.ts L167-L224](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/adapter-io/src/own-source.ts#L167-L224) intentionally returns no forward dependencies and reverse relations from fact-anchored rows. Role can fall back to path/territory ID; [modules/atlas/packages/retrieval/src/own.ts L56-L78](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/retrieval/src/own.ts#L56-L78) bounds edges, finer and manifest. Not complete impact analysis.

**Acceptance / falsification:** Cross-module graph with fact-free intermediate nodes: compare actual call/dependency graph and ownership pack, with explicit omitted edges and recoverable drill.

## F13 — Unsupported gotcha families can lose rendered meaning

**P1 · STATIC; CONDITIONAL**

**Evidence:** [modules/atlas/packages/retrieval/src/own-artifact.ts L95-L140](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/retrieval/src/own-artifact.ts#L95-L140) returns blank for kinds other than advisory/predicate; snapshot parser accepts additional structured kinds. Normal slot routing may not select them as gotchas; do not infer real occurrence.

**Acceptance / falsification:** Prove routing for every fact family; render meaningful source-bound content or reject unsupported combinations, no ID-only blank claim.

## F14 — Bounded Own packs can become unavailable to host

**P0 · STATIC; REPRO REQUIRED**

**Evidence:** [modules/atlas/packages/retrieval/src/own.ts L160-L245](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/packages/retrieval/src/own.ts#L160-L245) sets overflow/truncated flags; [modules/maestro/coordination/src/v2/atlas-source.ts L221-L262](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/maestro/coordination/src/v2/atlas-source.ts#L221-L262) and complete() (L313–320) hold on truncation, dropped advisory or pullReachable entries. Cost estimate is selected content cost, not exact rendered prompt tokens.

**Acceptance / falsification:** Realistic high-density unit with >12 child pointers, >30 facts, large receipts: prove progressive drill and recoverable bounded access without misleading completeness. Measure actual prompt tokens.

## F15 — Library observation count and search are format-dependent

**P1 · STATIC; REPRO REQUIRED**

**Evidence:** [packages/app-shell/src/orchestra/chapters/atlas/views/genesis-index.ts](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/app-shell/src/orchestra/chapters/atlas/views/genesis-index.ts) parses selected JSON shapes and behavior/contracts/failures_or_limits; unrecognized records skip and Markdown headings are separate. [packages/app-shell/src/orchestra/chapters/atlas/views/genesis-knowledge.tsx L75-L84](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/app-shell/src/orchestra/chapters/atlas/views/genesis-knowledge.tsx#L75-L84) performs substring matching.

**Acceptance / falsification:** Enumerate all formats, unsupported records, exact source claim IDs and parsed observations; benchmark search recall across terms, synonyms, bilingual requests, known keys and abstention.

## F16 — Configuration error may look unconfigured

**P1 · STATIC; REPRO REQUIRED**

**Evidence:** [packages/core/src/atlas-genesis.ts L41-L54](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/core/src/atlas-genesis.ts#L41-L54) collapses certain config read/parse/project-resolution failures into undefined/not-configured.

**Acceptance / falsification:** Deliberately missing opt-in versus unreadable configured file, bad project, wrong generation or mount; distinguish recovery messages.

## F17 — Native currentness is relative to donor, not current product

**P0 · STATIC + HISTORICAL**

**Evidence:** [modules/atlas/scripts/genesis-generation.ts L146-L206](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/scripts/genesis-generation.ts#L146-L206) verifies every entry via native ownership read. Historical pin 34da8aa2 validates review and input/build dependency bindings against donor root. Mac donor HEAD was 1cde2ff7, not current dev. This is valid historical integrity, not present product parity.

**Acceptance / falsification:** Re-read original generation as historical; compute source and dependency impact against new baseline, requalify only affected claims/artifacts; keep immutable historical identity and enforce no mixed generation.

## F18 — Full generation read is all-or-nothing and potentially expensive

**P1 · STATIC; REPRO REQUIRED**

**Evidence:** [modules/atlas/scripts/genesis-generation.ts L196-L206](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/modules/atlas/scripts/genesis-generation.ts#L196-L206) validates every entry and dependency closure; [packages/core/src/atlas-genesis.ts L56-L110](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/packages/core/src/atlas-genesis.ts#L56-L110) then loads all CAS docs after full reader call. Historical transport failures exist, present latency not measured.

**Acceptance / falsification:** Profile real 190-doc corpus cold/warm, no-op refresh, concurrent selection, missing donor and corrupt member. Identity-bound caching and bounded lazy reads must preserve integrity.

## F19 — Mining sample quality gate does not prove population quality

**P1 · STATIC**

**Evidence:** [script/atlas-genesis/judge.mjs L19-L139](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/script/atlas-genesis/judge.mjs#L19-L139) caps sample at 60 with 88% true and 40% true/nonobvious thresholds. [script/atlas-genesis/publish-plan.mjs L47-L75](https://github.com/gustavomhss/hugr-orchestra/blob/6fd538bb559c0bbb832065f6e5af94dd8026b09c/script/atlas-genesis/publish-plan.mjs#L47-L75) promotes unquarantined non-held unsampled rows. Historical ROOT has distinct dual reviews.

**Acceptance / falsification:** Census and deterministic checks where possible, stratified semantic evaluation, all critical governing facts reviewed; explicit duplicates, trivial claims, conflicts, unsupported and missing units.

## F20 — Production end-to-end consumption not demonstrated

**P0 · HISTORICAL; CURRENT UNKNOWN**

**Evidence:** Historical PR 1774 readback of 190 documents is distinct from UX-FIND replay, live transport failure and Facts/Own unavailable. R31 did not recover historical store; K1 used evaluation corpus; native publication test seeds one advisory fixture. These tests are useful but not real-corpus qualification.

**Acceptance / falsification:** Recovered real corpus + installed candidate + actual five seat tool/prompt paths, fresh clone/restart, all identities and delivered/used bytes. No fixture-only success as production proof.

## Positive controls to preserve

- Native Genesis inspect reads every manifest entry and validates its dependency closure; pinned ownership reader verifies content identity, review bindings and input versions. Keep these guarantees.
- Static Own host verifies declared composition, blobs, project identity, canonical paths and read-time stability. Extend its coverage oracle, do not discard it.
- The numbered store commit protocol and native CAS read are materially stronger than the inspection path.
- Sampled historical documents show substantive, actionable content. Do not replace preserved intellectual work indiscriminately.

## Interpretation correction — owner clarification

Codebase churn before stabilization was expected. The source-drift count is an update worklist, not a semantic quality score or proof of knowledge loss. Synchronize at a stable baseline first, then enable merge-driven maintenance and required CI integrity checks. No CI activation or code change in this audit.

## Additional historical custody cross-check (not a new code finding)

F03/F20: the separate, unmerged [November mining campaign](NATIVE-MINING-CUSTODY.md) has recoverable checkpoint material. Exact staging endpoints independently count 9 -> 272 unique node/claim pairs and 18 -> 365 declared CAS paths. The original production run failed and the PR is OPEN; exact historical offline replay is not governed publication. Do not treat candidates as facts or infer the current population. The 295-envelope tree is located; the full independent chain restore and actual installed-store census remain open.


## Subsequent native witness — 47966237548

See [RECOVERED-CONSUMER-WITNESS.md](RECOVERED-CONSUMER-WITNESS.md). F10: 272 historical claim occurrences -> 91 inspection candidate rows; 181 secondary occurrences not individually returned. F06: controlled stale mirror divergence 91 vs 1, not an observed live incident. F02: pinned dev root context blocked, module-only minimal snapshot. F20 remains open. No product repair, production activation or live qualification claimed.


## Follow-up — authority and source freshness negative controls (2026-12-07 BRT)

**Executed on isolated Linux CI; production corpus qualification remains HOLD.** Current reader pin: `df35be4d8466db9eca2dec566b91456891145d2f`. [Run 47967635012](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47967635012), job 147145336626, success; [exact executed verifier](https://github.com/gustavomhss/hugr-orchestra/blob/305fff7d0ca5dd65373b5186c08a034bb118b2f6/docs/audits/atlas-knowledge-forensics/experiments/verify-recovered-consumer.mjs); [receipt](inventory/authority-negative-controls.json). The verifier again restored the historical checkpoint and reproduced F02/F06/F10. The additional cases below are **synthetic negative controls**, not measured incidence in a production store.

- **F07 — reproduced:** valid native CAS read first succeeds; replacement of semantic content at the same CAS address is rejected by `createDiskStore.get`, but the inspection reader returns the replacement kind with the old address, stored FRESH and artifact state available. Restore control passes. A digest of observed bytes is not proof of the native content identity.
- **F08 — reproduced:** of six source cases, the committed changed blob alone yields drift. Unchanged is the positive control; dirty worktree, deleted file, renamed file at the old path, and unresolved revision all return no drift with stored FRESH. The UI's `knowledgeState` classification then has a static false-current path. The UI rendering itself was not executed in this witness.
- **F10a — new cross-revision provenance defect, proposed P0:** a promoted row A and staged row B sharing the same node key but different content hashes produce one promoted inspection row carrying claim/hash A and the reasoning reference from B. The staged row is suppressed; resolving the displayed reasoning returns B's answer. Reproduced with distinct full CAS identities. See pinned `surface/read-store.ts`, `pendingFacts` and `readReasoning`. Distinguish node identity from immutable claim/revision/evidence identity. Acceptance: preserve both rows with their own full evidence references, verify exact content/claim binding and refuse ambiguous or unresolved provenance. Never label B's explanation as the proof of A.

**Repair gate:** no production edits authorized by this audit. Fixes must have isolated regressions that reject the unsafe states and retain legitimate inspection behavior, explicit historical/current distinctions and native read guarantees; then replay the real historical data. The current green run certifies that the problems were reproduced, not that the product is fixed. Original checkpoint remained unchanged; zero model calls, promotions or activations.


## Follow-up — ownership topology, consumer roles and density (2026-12-07 BRT)

**Executed on isolated Linux CI, [run 47968321475](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47968321475), both jobs SUCCESS.** Pinned dev `df35be4d8466db9eca2dec566b91456891145d2f`. [Receipt and call-site census](inventory/ownership-census-and-density.json), [census verifier](tools/ownership-census.py), [density verifier](tools/verify-own-density.mjs). No installed-store examination, model calls, product mutation or production activation.

- **F02/F05 — tracked-tree census:** 22,339 entries, 34 main-workspace packages and 15 internal Atlas packages (independent manifest-derived topology, not a canonical ownership-unit mandate). Root snapshot/catalog/skills absent. The only tracked snapshot is `modules/atlas/OWN-SNAPSHOT.json`; one unit `packages/genesis`, one skill, no module territory catalog. Its three declared anchors match current blobs; 59 of the 62 regular tracked files under the unit are not declared. This is a measured anchor-scope discrepancy, not proof all 59 require distinct facts, nor evidence of installed-store absence. Full per-file census retained in CI artifact 16127220729. The root's three tracked .atlas entries are not a native corpus census.
- **F14 — synthetic native witness:** `createOwn` and `verifyHostContext` executed. With 12 children, manifest and drill contain all 12, the boundary reports READY/COMPLETE and the Maestro completeness predicate passes. At 13, manifest cap 12 sets truncated, although all 13 drill pointers exist; at 17, drill cap 16 omits one; at 64, 48 drill pointers omitted. All these static artifacts verify READY/COMPLETE, yet the pinned Maestro `loadSkill` predicate would hold at 13+; this predicate was mirrored in the witness, not executed as a live Maestro call. At 64 children rendered skill is 9,399 bytes while selected-content estimate remains 215 (not a measured tokenizer count). 31 synthetic invariants (one short + thirty 100-character claims) yield 15 returned and 16 pull-reachable. Do not relax governing eligibility merely to admit incomplete data. Acceptance: explicit whole-vs-scoped coverage, paginated discoverable exact IDs, no stranded child or fact, measured prompt budget, fail closed for required unresolved governing context.
- **F11 — synthetic freshness contrast:** `governingGotchas` returns a stored FRESH object while `governingInvariants` with injected DRIFTED oracle returns DRIFTED for the control. This demonstrates differing code-path inputs, not a drifted live gotcha. Need actual anchor drift witness and role/gotcha/invariant publication/read parity.
- **F21 — new P0 candidate, completeness semantics differ by consumer (STATIC + native fixture):** `modules/maestro/coordination/src/v2/atlas-source.ts:221–235,313–320` and `context-tool-plan.ts:validateUnit` refuse truncation, pullReachable and dropped advisory. `modules/atlas/packages/adapter-io/src/surface/workspace-own.ts:prepareWorkspaceOwn` requires native READY and exact unit but not those conditions. `packages/core/src/atlas-host.ts:compose,execute` may construct a manual Desktop prompt from that unit for an existing non-hidden member and admit it to a session; the preview lists a truncation limitation, but the actual prompt does not carry that limitation; no corresponding preview note for pullReachable/advisoryDropped without truncation. Intentional human inspection/delivery need not have the same policy as execution authorization, but delivered bytes must preserve the distinction between bounded verified evidence and complete governing context. The synthetic READY/truncated witness establishes the boundary precondition, not a reproduced Desktop session. Acceptance: real host prepare/execute tests for complete/partial/stale, truthful in-prompt limitations, explicit delivery mode, and no conversion to governing approval.
- **F20 — native seat/consumer wiring census:** nine native seat definitions: backend (Charlie), Archie, Jimmy and Live own Atlas Memory; Lucy read-only Own; Patty, Billy, Rosie and Frankie are not admitted by the direct native reader. Maestro is a reader. All are static code identities, not an installed availability or model-use receipt. `atlas_context` registers catalog/unit and Archie-only anchor, validates caller/permission/session placement, and returns tool-bound exact identities; `atlas-header-source.ts` and `atlas-restore.ts` are separate automatic memory system-context sources for four owners, not wholesale Genesis injection. Authorized GROUNDED dispatch passes recorded skill bodies through `governance/dispatch.ts:groundedSkills` -> `governance.ts` prompt, with `governance/evidence.ts` checking source/currentness. Relay's `workflow/knowledge.ts` resolves an actual completed Archie anchor call and re-acquires current bytes; `packages/core/src/relay-workflow-binding.ts` validates references, target, project, author, digest and body budget. Binding/admission is not proof the provider actually received or used the bodies. Desktop manual delivery is a separate route. The census finds 104 source and 64 test files mentioning 20 selected identifiers (including type and generated references); this is a search index, not 168 independently reviewed implementations/tests. Follow actual prompt assembly and compaction, prove provider-turn inputs and task outcomes on the real corpus, test every native consumer with a negative as well as positive control. No seat permission expansion proposed.

**Decision:** Q2 remains unqualified. Preserve strict execution gates. Address completeness, bounded discovery and explicit delivery semantics together; do not fix the symptom by declaring partial packs complete or giving every seat blanket access.


## Follow-up — provider request boundary, Relay and compaction (2026-12-07 BRT)

**Executed on isolated Linux CI, [run 47969905078](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47969905078), job 147153063141, SUCCESS.** Dev pin `df35be4d8466db9eca2dec566b91456891145d2f`. [Provider delivery receipt](inventory/provider-delivery-witness.json), [native request probe](experiments/native-own-compaction-probe.ts.txt), [hosted SDK probe](experiments/claude-context-only-probe.ts.txt), [executed workflow](https://github.com/gustavomhss/hugr-orchestra/blob/5736d83a300dc3c87780ace0ec66b88d276af296/.github/workflows/atlas-forensics-delivery.yml). 43 pass, 0 fail across Relay (17), native runner (3), Maestro Atlas permissions/anchor/header/restore (19) and Claude host (4). Only two audit tests appended in disposable checkout; existing fixture suites otherwise unchanged. Omni control passed in the Maestro group (533 spawns, zero delegations); focused non-spawning groups made no Omni claim. No external model invocation or installed-user corpus. Passing defect probes mean the unsafe behavior is reproducible, not fixed.

### Trace and positive controls

1. **Direct Own query:** `modules/maestro/coordination/src/v2/tools/atlas.ts:layer, bound, acquire` gates caller/permission and exact session placement, returns catalog or verified exact unit content, and records an Archie-only anchor in structured output. The anchor's model-visible textual response names references/hashes, not full bodies; downstream binding re-acquires bodies. Generic tool output budgeting refuses oversize rather than silently truncating it.
2. **Approved delegation:** `modules/maestro/coordination/src/v2/governance/evidence.ts:contextIsCurrent` checks recorded context against worktree and verified source. `governance/dispatch.ts:groundedSkills` renders selected skill bodies inside `<skill_content>`, `governance.ts:admit` concatenates them to the task prompt when authorizationID exists, and `packages/core/src/tool/task.ts` admits that exact prompt to the child. Native provider lowering of the child user message is in `session/runner/to-llm-message.ts`. This is not a permanent system-context source.
3. **Relay:** `workflow/knowledge.ts:resolve` verifies an actual completed Archie call and re-acquires identical verified units. `packages/core/src/relay-workflow-binding.ts:validateKnowledge` checks reference/project/author/body hashes and combined budget (8 references, 128 KiB body content). `relay-workflow-currentstep.ts:read` filters the selected anchors to global plus current work-package, JSON-renders the actual bodies as explicitly untrusted source data, and does not expand workflow parameters inside those bytes. `workflow/host.ts:current` revalidates publication/source on each read. `session/runner/llm.ts:runTurnBody` incorporates the current view instructions into native provider system parts or hosted context. Existing real-arm tests prove step isolation, progression, refusal on corrupted/missing/foreign bindings, and exact replay at the arm read boundary; they do not prove all real seats received the actual historic corpus.
4. **Compaction:** Native runner re-reads the Relay step before each ordinary provider turn; it rebuilds the system-context epoch after compaction. `atlas-header-source.ts` separately registers current Atlas Memory header for approved owners; `atlas-restore.ts` restores a previously admitted exact resume fold when evicted, not arbitrary historic Own tool results or delegated skill bodies. Claude adapter `modules/engine-adapters/claude-code/src/v2/host.ts` sends context via UserPromptSubmit on a changed hash and restores current context plus updates on its SessionStart compact hook; PostCompact archives its summary. Existing scripted tests positively exercise those hooks. An SDK hook receipt is not a real Anthropic model-attention or use receipt.

### F22 — delegated Own exact context continuity is unproven (proposed P1; controlled native request witness)

Native session compaction (`session/compaction.ts:serialize,select,summarize`) replaces evicted ordinary user/tool history with model-generated summary and retained recent text; `session/history.ts:messageRows` and `session/runner/to-llm-message.ts` expose that checkpoint. No observed generic rehydration mechanism for the exact `<skill_content>` bytes injected by authorized delegation. The audit fixture admits a synthetic delegated-format prompt, captures the real runner's first LLM request with its exact marker, records a deliberately lossy compaction completion, then captures the following request. Exact marker is absent; the durable system baseline remains present. The fixture did not create an actual authorization, invoke a live summarizer or replay recovered Genesis documents. This establishes the boundary's lack of exact-byte retention for ordinary prompt content, not the frequency of real summarizer loss. Required context must have explicit retention/revalidation policy, a typed reference and exact provider-boundary readback after compaction, or an explicit hold if essential governing context cannot be restored. Avoid unconditional retention of every historical tool output.

### F23 — hosted context-only turn emits success-shaped finish without SDK query (proposed P0; adapter defect reproduced, Relay consequence static)

`modules/engine-adapters/claude-code/src/v2/delivery.ts:select` separates new replayable messages from unsent system updates and filters acknowledged IDs. `src/v2/host.ts:stream` computes lowered pending input and returns step-start + step-finish(reason stop) when it is empty, before computing changed context hash, invoking hooks or calling SDK. The scripted SDK witness sends step A successfully, then calls the real host adapter with the same acknowledged user history and changed step B context: SDK query count remains one, delivery state unchanged, B not delivered, and stop returned. With new user input B is delivered and SDK query count becomes two. This is not merely a prompt truncation risk.

The native runner's `session/runner/llm.ts` accepts host step-finish accounting (`publish-llm-event.ts` creates a settlement even with usage absent), and on a workflow turn calls Relay settlement when the stream and tool fibers settle and finish is not unknown/error/content-filter. The runner loops to next Relay turn with steer promotion even if no new user message exists. Therefore there is a concrete **static risk of grading a Relay step that was never delivered/executed by the hosted engine**, especially where checks are already green. The witness reproduces the adapter's success-shaped no-query behavior, not a full erroneous Relay transition in a live arm. Required next test: actual native workflow-bound child with two steps, first settles, no new user message, second distinct context marker, scripted host SDK request capture and evaluator settlement count; negative control must hold or explicitly run B, never silently settle it as if executed. Preserve ordinary no-input idempotence and prohibit fabricated success/usage. No product fix made.

### Next acceptance gate

Create a remediation worklist prioritizing F23 (full integrated witness and no phantom step settlement), F22 (required knowledge residency and exact post-compaction receipt), F21/F14 (coherent ownership completeness), F06–F11 (reader integrity), then full recovered-corpus publication and actual cross-seat consumption. Keep the historical custody and source requalification gates independent. Q2/F20 remain unqualified until actual installed candidate and real corpus/model-bound delivery receipts exist. Audit branch only; no dev edits, merge, mining, promotion or activation.


## Scope correction — owner clarification (2026-12-07 BRT)

Claude Code is not part of the product under qualification. F23 and hosted-adapter-specific portions of the preceding witness are **OUT_OF_PRODUCT_SCOPE**, retained solely as historical experimental evidence. No further hosted-adapter tests or remediation in this campaign; no launch blocker inferred from that code. Native Relay, delegated Own, compaction, currentness, and recovered-corpus delivery remain in scope. [Native remediation worklist](NATIVE-REMEDIATION-WORKLIST.md) supersedes the preceding prioritization.
