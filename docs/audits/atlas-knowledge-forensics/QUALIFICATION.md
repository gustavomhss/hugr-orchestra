# Recovery, synchronization and go-live qualification

Baseline: `6fd538bb559c0bbb832065f6e5af94dd8026b09c`. **Proposed execution contract, not an implementation or production acceptance.**

Owner direction, 2026-12-07: codebase drift during rapid development was expected; establish a synchronized Atlas baseline as development stabilizes, then use merges to maintain knowledge and enable CI integrity gates. Preserve all historical work. Do not enable blocking guards on the unreconciled baseline, and do not treat a changed source hash as a false claim.

## Q0 — Preserve and recover (blocking)

- S1–S4: **108/108** selected bodies independently verified against historical SHA-256, Git blob and byte size; 1,315,429 bytes total, zero missing/duplicate receipt identities. See [custody verification](CUSTODY-VERIFICATION.md). S3 L4 entry must resolve relative to the selected manifest: selected 8,318 bytes (sample hash verified), not older 7,764-byte alternate.
- S5: **112/112** archive wrappers and decoded parts independently verified; ordered 2,679,664-byte stream matches historical SHA-256 `6a394df46b925197ecc1f48f5da71f313ffd8a90d2f3b1782bb313074984373b`. Parsed central directory contains 300/300 entries, no unsafe/duplicate paths or encrypted/symlink entries detected by the central-directory checks. All local headers, inflation and CRC verified. [Full S5 custody proof](inventory/s5-full-custody-proof.json) establishes 82/82 exact selected body paths and hashes, 608/608 exact-path reference occurrences, and 1,278/1,279 exact restoration-lock files in the earlier run by combining four archives (225 parts, 776 member occurrences), partial preparations and donors. [Final lock proof](inventory/s5-complete-restoration-lock-proof.json) closes 1,279/1,279 exact files, 608/608 exact payload occurrences (zero declared commit refs); original approval/runtime bindings remain unverified. No extraction into production. See also [final chained receipt](inventory/s5-archive-verified-through-112.json).
- Original failed November mining: [native mining custody](NATIVE-MINING-CUSTODY.md) locates 295/295 checkpoint names, verifies exact endpoints, 272 unique staged node/claim pairs, all nine original references and 365 declared CAS paths. The [full native scratch restoration](inventory/native-mining-restore-proof.json) passed all 295 envelopes, 103 responses, 365 CAS identities and full byte inventory, with four negative controls; one unresolved dispatch remains. Candidate evaluation, governing binding and publication remain open. Locate other native fact exports, logs, archive/artifact IDs and local stores; do not infer a lost population from document counts or a 404. Retain historical refs, review receipts, failed attempts, source revisions, dependency IDs, CAS closure and exact provenance.
- Request/arrange authorized read-only census from actual installation and project roots, without transmitting private raw stores to unapproved destinations. Record active generation, numbered and mirror state, project and runtime identities, config digest (not secrets), portable event counts, CAS integrity, unique facts/claims/candidates/retired/abstained/quarantined by tier/family/slot, selector rows, native query readback and static Own coverage. Unknown is not zero.
- Do not overwrite production stores, reuse a foreign legacy projection, regenerate absent artifacts blindly, or replay untrusted bytes into governed state.

Exit: every known source has explicit custody disposition; all retrievable selected bodies are independently verified; unresolved objects recorded with search evidence. Historical and current populations remain distinct.

## Q1 — Synchronize to stable source (blocking)

The S1–S4 scan covers 2,582 path references counted by domain in packages/modules/apps/docs: 1,870 unchanged, 680 modified, 32 missing at original path. 388 reference identities outside the scoped comparison were excluded. Directly affected artifacts: 71/108; same-package build closure: 104/108. [S5 source partition drift](inventory/source-drift-s5-partition.json): 927 paths, 669 unchanged and 258 changed, zero missing/unknown; this includes 33 documentary exclusions and is not final artifact dependency closure. [Full frozen-tree worklist](REQUALIFICATION-WORKLIST.md): all 190 documents, 145 direct and 169 affected after 268 declared build edges; 190 with unresolved input/provenance closure, 0 explicit cross-domain edges, 39 changed paths shared between domains. Semantic/cross-scope dependency closure remains unqualified.

1. Freeze target commit/tree after agreed stabilization. Enumerate current file/symbol graph with index coverage by language and explicit unsupported/unresolved states. Map renamed files/symbols by evidence, not guessed basename.
2. Reconcile all source references including S5 and previously excluded roots; distinguish content change, mechanical path migration, semantic change, removal, unverifiable source. Propagate actual declared build and cross-domain dependency closure; navigation links alone do not cause semantic invalidation.
3. Reuse exact accepted bodies when unchanged and revalidated. Repair citations and re-ground mechanical changes through governed mechanisms. Review semantic changes and reconstruct only genuinely affected sections/artifacts. Preserve previous generation with original hashes and decisions.
4. Reconcile document, observation, fact, claim and ownership unit IDs. A document does not have to become a fact, and not every fact has to be injected into a skill. Every mapping or exclusion needs a typed purpose, source and reason.
5. Publish a candidate generation through native prepare/binding/review/publish/read gates. Bind release source identity, documentary manifest roots, governed fact snapshot/export and Own projection. Do not present historical donor freshness as current checkout freshness.

Exit: candidate release readback proves full intended lineage; no unaccounted source references; all required current facts/artifacts requalified or explicitly held/excluded. No historical approval is silently transferred to changed bytes.

## Q2 — Reader coherence and delivery (blocking)

Implement/reproduce F01–F18 in the findings register. Preserve native trust, proof, review, content-addressed identity and authorization semantics.

- Facts and native retrieval: select authoritative generation, reconcile or label mirrors, verify semantic CAS identity, surface partial/unavailable state, preserve all claim and staged revision identities, distinguish historical freshness from live source verification. Do not use inspection-only rows as governing agent instructions.
- Library: distinguish intentional unconfigured state from error; preserve format and unsupported-record counters; qualify actual source excerpts, generation identity and search coverage.
- Own: independent canonical unit oracle, source and relationship coverage, meaningful actionable role/contracts/invariants/gotchas, bounded verified progressive drill. Do not assert COMPLETE from the materialized file set itself. Measure actual serialized and model prompt budgets.
- Consumers: verify shipped seat tool permissions and path binding, actual retrieved content, loaded skill/context identity and agent task outcome; no claims based merely on directory presence.
- Portable publication and restart: verify exact source-to-destination ID reconciliation and refusals on fresh clone/restart, preserving review and authority. Publishing a static briefing is not a full fact export.

Exit: deterministic positive/negative witnesses in CI and actual installed candidate, real recovered corpus, immutable receipts and independent review of critical semantics. No fixture-only qualification as production proof.

## Q3 — Quality and operational value

- Enumerate the entire real corpus; inspect every artifact and fact family, classify true/false/unverifiable, actionable/trivial, duplicate/conflicting, source-grounded/current, granularity and ownership relevance. Independently review every critical governing claim; use explicit statistically grounded sampling only for residual lower-risk population, not as substitute for census or truth proof.
- Measure discovery and use with held-out real tasks; compare equal model/budget baseline without Atlas versus Atlas plus identical underlying tools. Track answer correctness, acceptance/tests, false governing assumptions, token/time/tool cost, retrabalho and abstention. Use each actual seat; collect exact retrieved/consumed identities. Proposed first study: 100 stratified real tasks across domains and seat responsibilities.
- Quality target to settle before benchmark: zero known false governing facts served as current, zero broken required pointers, exact accounting of all omissions, no negative regression in task correctness; establish savings/latency goals prospectively.

## Q4 — Activate merge-driven maintenance only after Q0–Q3

Owner direction is to use merges to update the knowledge and activate CI integrity protection after synchronization. The following is a proposed safe implementation sequence, not a statement of existing behavior.

1. Activate a stable qualified baseline and its complete expected-unit/source dependency inventory. Dry-run the maintenance planner against recent representative merges without writing or activating changes.
2. On each prospective PR merge tree, compute deterministic impact from base -> candidate code (paths, blobs, symbols, source anchors, reverse build dependency closure; handle adds/removes/renames, index holes). Do not let the same generator declare its own expected coverage. Distinguish no-impact proof from skipped/unknown.
3. For affected knowledge, construct incremental candidate updates before merge where practical, including semantic revalidation and source bindings. CI must verify prospective merge tree and derived artifact consistency; if semantic review pending, hold affected current governing claims, not silently approve stale content.
4. After actual merge, reconcile real merged tree/commit and activation identity. Serialize/coalesce maintenance work by target tree; reject stale parent or superseded candidate. Publish updates atomically at generation level; consumers can keep prior historical generation explicitly labeled or refuse affected claims until current generation is verified. No silent stale-current interval.
5. When post-merge work is needed, use the existing governed repair/PR flow (not direct mutation of dev), with explicit activation/readback receipt. Preserve old generation for rollback. Avoid recursive knowledge-only maintenance loops by deterministic change classification.
6. Enable required CI after synchronized baseline and dry-run acceptance: source anchor and reference integrity, expected-unit coverage, no dangling pointers, portable fact closure, exact generated artifacts, source revision binding, proof/authority/freshness semantics, dependency-closure review, all relevant root and embedded module paths. Verify actual required status configuration separately; a skipped/green job is not a pass.
7. Monitor merge-to-current-generation latency, queue lag, blocked units, stale facts, retrieval hit/miss and agent use. Record every unresolved issue. CI must have explicit refusal states; never widen authority to improve coverage.

## Qualification and handoff

| Gate | Required evidence | Current state |
|---|---|---|
| Q0 custody | exact historical bytes + native population census | PARTIAL — 190/190 historical selected bodies exact; 1,279/1,279 S5 restoration lock; original approval provenance, donor input versions and actual native population census open |
| Q1 sync | all five domains and cross-domain closure requalified | PARTIAL — 190-artifact full tracked-tree worklist generated; original donor input versions, semantic dependency closure and requalification open |
| Q2 delivery | native negative/positive tests, real corpus through all consumers | NOT RUN |
| Q3 value | whole-population classification + held-out agent results | NOT RUN |
| Q4 maintenance | dry run, merge/restart qualification, required CI policy | NOT ENABLED |

The present branch is documentation, inventories and read-only verification tools only. A separate branch-scoped Linux custody workflow executed historical scratch recovery, not production activation or required CI guards. No production mutation, no re-mining, no independent model review, no merge. The whole 2,662-file module inventory is retained; it does not assert that every line or every function has been reviewed. Scope expansion and unexecuted evidence remain explicit.
