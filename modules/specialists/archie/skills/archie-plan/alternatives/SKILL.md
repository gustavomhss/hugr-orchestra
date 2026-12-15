---
name: archie-plan-alternatives
description: "Compare viable designs on the same acceptance boundary and identify the evidence that could change the choice."
when: "Two feasible approaches differ in migration, recovery, ownership or exposure to change."
not-when: "The owner already settled the choice and no applicable premise changed, or a small Task has one clear route."
---

# Show what would change the recommendation

Lead with the choice in product terms. Give a second option only if a reasonable owner could choose it. Compare against keeping the current behavior when that is allowed; do not present doing nothing as viable when it violates a requirement.

1. Freeze the shared question: demand reference, applicable decisions, boundary, acceptance IDs, preserved invariants and failure/recovery case. Separate observed facts from proposed behavior.
2. Eliminate options that violate a hard constraint. Name the failed obligation and supporting evidence. If all fail, state the smallest decision that could reopen the choice instead of silently weakening acceptance.
3. For each remaining option trace the same input through producer, consumer and failure path. Compare changed owners, shared writes, seam evidence, irreversible steps and the last safe reversal point. Use counts only with matching units and coverage. Unknown cost is not zero.
4. Find a discriminating observation. Give the owner, exact question or existing oracle, expected answers and which answer flips the choice. Prefer a reversible proposal while evidence is missing; leave a material unresolved fork blocked for Maestro. No synthetic weighted score.

## When every declared option appears blocked

Freeze the accepted revision and bind each option to the bytes actually being compared. Build a table of the same hard obligations for every option, with one cited observation or named gap per cell. Exclude preferences and softer tradeoffs from this table. A missing observation is unknown, not a violation.

If `plan-option-core` is installed and authorized, describe it and use it on that declared table. Report separately:

- **What proves the dead end:** a smallest set of requirements whose explicit violations rule out the options in this table. An alternative used as a witness for dropping one requirement from that set can still violate requirements outside it.
- **What would reopen a candidate:** the full set of known violations for that candidate, reduced only when a different option has a strict subset. This is not a feasibility ranking: an omitted option may have better evidence than one with fewer known violations. If observations are missing, show the gap and retain the better-evidenced alternative from the full table. These are hypothetical changes, not permission or a recommendation to waive a requirement.

If a candidate has no demonstrated violation, do not claim that all options are impossible. Say whether it's unrefuted on the supplied evidence or needs a specific check; new or unexamined options remain outside the result. When a binding rule would have to change, use the decision-fork skill to give Maestro the decision owner, exact constraint IDs and a safe stop. Do not dispatch or revise the accepted baseline on the owner's behalf.

## Decision example: preserving old receipts

Assume demand D1 requires an old receipt to reproduce its original total after rate precision changes. In this example, fixture F1 fixes the input and expected total; schema S1 shows an issued total but not whether older rows contain it.

| Option | What could work | What could break it |
| --- | --- | --- |
| Read the issued total | Reuse the immutable value; no historical recalculation | A missing value or mutable history leaves D1 unresolved |
| Replay the original calculation | Recompute from the original rate, rule version and rounding point | A missing version or changed rounding rule can alter a cent |

**Proposal.** Prefer reading the issued value if the data owner confirms completeness and immutability across the required history. A missing legacy value reverses that choice for the affected cohort only if versioned inputs exist and replay matches F1 and boundary cases. Ask for the coverage report and same-input comparison before adoption. Preserve prior data until the recovery path is evidenced. If neither source is trustworthy, hold D1.

**Counterexample.** “Replay is more scalable” has no bearing on D1 without evidence. A demonstration on a new receipt cannot settle the historical case. A single matched fixture is not a population guarantee.
