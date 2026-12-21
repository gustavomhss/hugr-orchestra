---
name: archie-plan-product-design-spec-constraint-change
description: "Find the first input where a changed rule alters behavior and carry the resulting obligations into the handoff."
when: "One requirement changes and its consequences for existing examples, consumers or in-flight work are unclear."
not-when: "Only evidence fingerprints changed, the decision is still ambiguous, or a broad redesign replaces the original goal."
---

# Challenge one changed constraint

Before revising the plan, show the reviewer **one case that must change and one tempting change that would be wrong**. Pin the exact old and new wording, effective scope, decision reference and parent version. If the change is only proposed, keep the result conditional.

1. Hold the inputs fixed. Find the smallest boundary where the old and new rules disagree. Probe just inside and outside it. Check in-flight and historical records separately from new ones.
2. Trace the changed observation to the producer, each known consumer, the user-visible promise and the recovery path. Identify which old examples become wrong, which are still required and which depend on an unresolved transition rule.
3. Give each changed obligation one closure owner and a discriminating check. Show what incorrect shortcut the check rejects. Record missing evidence explicitly; do not demand unrelated rewrites to compensate for a missing source.

## Worked change: returning a purchase

Illustrative decision D12 changes R4 from “within 14 calendar days” to “within 30 calendar days” **for purchases on or after July 1**. The existing policy counts purchase day as day zero and includes the last eligible day, using the store's local date. Other return conditions are satisfied.

| Purchase → request | Expected decision | What this catches |
| --- | --- | --- |
| June 30 → July 15 | Refuse, day 15 under the old rule | Choosing policy by request date |
| July 1 → July 16 | Accept, day 15 | Leaving the old cutoff in place |
| July 1 → July 31 | Accept, day 30 | Exclusive upper bound |
| July 1 → August 1 | Refuse, day 31 | Removing the limit altogether |

The first two cases differ by purchase cohort at the same age. Together they reject a global constant replacement. Preserve the old cohort's day-14 acceptance as a regression case. D12 alone does not authorize reopening previously denied returns.

**Bounded handoff:** propose that the eligibility owner establish the purchase-date rule using these fixed dates. Have the receipt owner show that the displayed last return date matches the decision for both cohorts. Give the integrated customer journey one closure owner. Ask for evidence that refusal creates no return record if that invariant is part of the supplied contract. Do not imply those consumers exist without project evidence or invent a runner.

Carry R4, the effective-date source, changed examples, retained invariants and checks into the assigned successor. Keep unaffected clauses intact and supply the full successor alongside the focused difference. If a downstream brief still says “14 days” without the cohort qualification, flag that exact instruction for replacement. A historical pass against the old wording cannot clear the new cohort. Maestro coordinates independent review and any renewed authorization.
