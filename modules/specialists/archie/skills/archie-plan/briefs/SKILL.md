---
name: archie-plan-briefs
description: "Bounded brief authoring: executor-ready proposed briefs from a reviewed proposal or partition."
when: "A reviewed proposal or partition must become executor briefs, or context pressure must be trimmed."
not-when: "No executor will run the work: a small Task may use an inline brief."
---

# Bounded brief authoring

Read to turn a reviewed input proposal/partition into executor-ready **proposed** briefs or to trim context pressure. No workers means no dispatch ceremony. A small Task may use an inline brief. Host supplies real assignment/model/budget/placement, permissions, oracles and lifecycle bindings; author does not dispatch or schedule.

When the deliverable is the actual proposed Task prompt or native Relay sprint, use [Handoff authoring](handoff/SKILL.md) to render supplied obligations and inspect what the executor can see. Skip it for a simple inline brief or a packet-size question.

## Materials

Use goal/acceptance IDs, supplied current baseline/worktree/delta, exact writes/reads, consumers/dependencies, load-bearing anchors, governing facts and actual check status. Include actual host model window/usage/pricing only when supplied. Missing/stale/held canonical Own evidence is `HOLD`; source inspection cannot stand in for GROUNDED evidence.

## Procedure

1. Pin supplied baseline and placement; label observed versus proposed placement. Extract exact target sites, relevant size/complexity, consumer sites, smallest useful verbatim patterns/anchors and source identities. Keep missing acquisition and partial maps visible. Do not ask an executor to rediscover scope or decide shared architecture.
2. Consume `partitionPlan` as symbol/partition material, not durable `PlanRevision`. Under the authorized describe/execute sequence, `context-packer` / `plan-to-briefs` may structure packets and `enrich-plan` may attach proposed accountable metadata. Inspect outputs; generated briefs are neither dispatch receipts nor authority.
3. Write exact targets, writes/reads, acceptance IDs, parent criteria/deltas, bounded patterns, forbidden scope, local implementation latitude, unresolved assumptions and return shape. Epic/WP/governed cards use the five exact headings (`archie-plan-decomposition`), one to three lines each where sufficient; small Task criteria remain implicit. Newly discovered architectural forks go back to Maestro for revision.
4. Carry governing facts the executor needs, with supplied fact IDs and source identities. Do not assume seats can load project skills or infer governing content from project names. Host-supplied T0/T1 facts are binding within their stated scope; T2 advisory facts are unratified proposals, labelled and placed last. Keep the smallest load-bearing set; name omitted context and why it is safe to omit. Go deeper only through actual supplied explicit drill pointers and read permissions.
5. Resolve check commands, cwd, target paths, expected behavior and evidence location from supplied host/project facts. They must be available/copy-pasteable for that checkout, not generic placeholders. If unresolved, record missing runner/oracle/cwd as a blocker rather than fabricating a runnable check. Distinguish proposed check, actual baseline result and later acceptance evidence.
6. Budget packet + working-set reads + reasoning + output + headroom against supplied actual model limits. Account for host whole-context pressure when supplied; trim repetition or re-slice before proposing model escalation. Predicted token/spend estimates are labelled estimates, not observed usage/charges. Unknown limits/prices remain `UNKNOWN`; no fixed model-brand budget.
7. Preserve all acceptance and live invariant obligations while trimming. Use existing artifact/output/resource pointers for large material; do not copy transcripts or invent a new context assembler/store. Keep a complete source proposal available to host; bounded views do not replace it. Refresh stale excerpts or request current evidence.
8. Hand off briefs plus completion/check-binding needs to Maestro. Host owns review/adoption, native Task authorization/dispatch, any arm and actual interception receipts. A generated checklist/policy is a proposal until host binds and runs it; an installed plugin or created arm alone cannot establish enforcement or V1/V2 coverage.

## Brief shape

Use existing project conventions, not a new universal DSL. Proposed packet should carry:

```text
slice + author proposal version + parent/global proposal ref
goal + acceptance IDs + parent criteria refs/deltas
baseline: supplied sha/worktree/preexisting delta + evidence ref
targets: exact paths/sites + source identities + bounded excerpt pointers
writes / reads / materials / forbidden scope
contracts: exact relevant interface/error/wire anchors + consumer obligations
dependencies: hard/contract/write-to-read; conflicts + proposed resolution
latitude: local choices; architectural forks requiring owner decision
governing facts: IDs + scope + source refs; advisory proposals last
checks: host-supplied command/cwd/oracle ref + expected outcome + baseline evidence/status
context: supplied model/limit/pricing basis; estimates separated from observed usage; unknowns
host binding needed: permission/authority/completion needs, no invented receipts
return: local status; baseline; changed paths; evidence refs; blockers; new decisions
```

For governed work, cite host-supplied current scope/grounding/approval/authorization references without manufacturing or persisting them. A packet, generated policy or author hash cannot mint authorization. For a linear native WP, follow archie-work-package (`archie-work-package`); ordered steps remain in the same Session/logical task and host controls reveal.

## Evidence return design

Ask executors for compact baseline/files/check-command-cwd-exit/evidence/blocker/new-decision returns, with skipped/missing configurations named. Propose baseline equality at initial dispatch unless host explicitly supplied an existing delta, then baseline ancestry and complete baseline-to-working-tree diff on return. Multi-commit work need not have baseline as HEAD's immediate parent; nonzero Git exit is failure, not a clean empty result.

Maestro reads compact returns first, then needed evidence, arranges independent acceptance and integration. A worker's local done claim does not close the Task/WP/epic; author does not act as its own acceptance reviewer. Do not prepopulate dispatch, approval, completion, publication, authorship-attestation or execution receipts. Actual identities and evidence are host facts.

`repo-mapper`, `move-in`, `brief-usage-check` and backend toolkit powers are not granted here. Use direct native Atlas context and your own bound Memory within the seat's grants; neither grants authority or Knowledge promotion. Request missing acquisition/context-pressure/oracle evidence from host; missing capability is `UNKNOWN` with a blocker, never simulated output. Do not install external hooks/tools or add Relay token lines.

## Source method and limits

Source pin: `d9cedb165b551cb4b130ad5d6d02160d40598bbe`. The `maestro-plan` playbooks cited below exist at that historical pin: their planning content moved into this tree.

- maestro-plan-pack (`modules/maestro/coordination/playbooks/maestro-plan/pack/SKILL.md`), “Procedure” 1–5/8, “Exact tool sequence and baseline check” and “Output schema”: bounded anchors/facts, context budget, compact returns and baseline/diff rules. Procedure 6–7's dispatch/arm/authority remain host work; unavailable source operations do not transfer.
- maestro-plan-contract (`modules/maestro/coordination/playbooks/maestro-plan/contract/SKILL.md`), “Output schema”: exact bounded consumer anchors and source refresh.
- WP-card method (`modules/atlas/docs/method/wp-template.md`), “The driftless law” / “Two renders, one object” / “Honest limitation”: source-bound views and evidence pointers, without promising a resolver, independent acceptance or zero executor judgment.
