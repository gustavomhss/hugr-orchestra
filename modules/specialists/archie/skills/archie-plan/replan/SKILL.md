---
name: archie-plan-replan
description: "Repair a proposal after a changed premise without losing existing obligations or carrying stale proof forward."
when: "New evidence, scope drift, a failed check or an owner decision changes a proposal already under review."
not-when: "First draft, cosmetic edit without changed meaning, or a request to mutate the live board."
---

# Repair the smallest defensible scope

Start with the observation that changed the plan. End with a complete successor, not a patch and not a new approval. Keep a small Task inline.

## Identify what changed

- Pin the exact parent, author, baseline, supplied current delta, reason and triggering evidence. Distinguish what was proposed from what the host actually adopted. If competing parents or missing current context make the base ambiguous, ask Maestro to resolve it before claiming a successor.
- Match old and new obligations by stable acceptance ID and meaning. Map splits, merges and removals explicitly. Preserve invariants by default. A deletion needs a scoped decision reference, not merely a missing row in the new request.
- Trace consumers, contract changes, shared writes, reads of changed material and affected checks. Include impacted packages and their dependents in `area`; reconsider `depends_on` and `order` where overlap changed. Keep unexamined boundaries visible. A graph witness can focus review, not certify safe reuse.

## Decide what survives

For each affected outcome, state the old premise, new fact and resulting action. Distinguish:

- **Preserved obligation:** retain criteria, closure owner and oracle reference. Keep evidence tied to its exact original input and revision. Cite host confirmation separately if it still applies.
- **Invalidated basis:** identify the changed input or assertion, dependent seams and minimum recheck that could establish the new behavior. Old results remain history, not current passes.
- **Unresolved:** name the missing source, decision owner and unblock condition. Extend review where unknown impact crosses the proposed boundary. Missing or stale governed authority remains `HOLD`.

Reconcile each prior acceptance item exactly once against the new coverage map. Check for newly orphaned consumers, duplicate closure owners, incompatible writes and lost recovery cases. Keep new uncertainty explicit. Do not order blanket reruns or exempt checks required by the host.

## Worked example

Proposal v3 assumes quote and receipt round independently. Decision D7 now requires receipt to display the issued quote total. The host supplied a previous receipt check R3 and the write-set change W4.

**Proposed v4, parent v3.** Retain A1 (quote precision) and its owner. Replace A2's independent-rounding expectation with equality to the issued total under D7. R3 remains evidence for v3 only. Add the quote-to-receipt dependency, identify the shared serializer in W4 and propose one writer. Request a half-cent boundary case, replay of an old receipt, and a missing-issued-total case. The data owner must clarify fallback behavior before closing A2. Keep unrelated A3 in the full successor; do not infer a current pass for it.

**Counterexample.** Renaming the old check, dropping A2 or editing v3 in place conceals the change. A complete successor restates the applicable plan, not just this decision note. Keep prior versions intact, return only assigned artifacts and one terminal `upstream-result` card. Maestro owns review, adoption, dispatch and live state.
