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

## Decision example: preserving old receipts

Assume demand D1 requires an old receipt to reproduce its original total after rate precision changes. In this example, fixture F1 fixes the input and expected total; schema S1 shows an issued total but not whether older rows contain it.

| Option | What could work | What could break it |
| --- | --- | --- |
| Read the issued total | Reuse the immutable value; no historical recalculation | A missing value or mutable history leaves D1 unresolved |
| Replay the original calculation | Recompute from the original rate, rule version and rounding point | A missing version or changed rounding rule can alter a cent |

**Proposal.** Prefer reading the issued value if the data owner confirms completeness and immutability across the required history. A missing legacy value reverses that choice for the affected cohort only if versioned inputs exist and replay matches F1 and boundary cases. Ask for the coverage report and same-input comparison before adoption. Preserve prior data until the recovery path is evidenced. If neither source is trustworthy, hold D1.

**Counterexample.** “Replay is more scalable” has no bearing on D1 without evidence. A demonstration on a new receipt cannot settle the historical case. A single matched fixture is not a population guarantee.
