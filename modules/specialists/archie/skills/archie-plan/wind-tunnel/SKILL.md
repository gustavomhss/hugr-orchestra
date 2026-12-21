---
name: archie-plan-wind-tunnel
description: "Trace dependency shocks to specific acceptance obligations and expose the limits of the model."
when: "A delay, change or missing prerequisite could invalidate several planned outcomes."
not-when: "One independent Task, no credible shock, or the question requires observed execution rather than a hypothetical."
---

# Plan Wind Tunnel

Answer “If this input changes, what do we need to revisit, and why?” Start with one plausible event and the decision it could reverse. Keep the analysis with the assigned plan. This is not a live board query.

## Build a defensible model

1. Pin the proposal version, baseline, assigned scope and evidence for each dependency. Use stable IDs. A consumer lists its prerequisites in `depends_on`; a shock travels **from prerequisite to consumer**. Seed the items directly changed, not everything downstream.
2. Separate hard prerequisites from write collisions, suggested landing order, common ownership or proximity. Show unresolved seams alongside the graph. Do not silently encode a contract assumption as a proven edge. Label candidate graphs as proposals.
3. Use `complete` only for an explicitly accounted bounded graph. If discovery is partial, use `partial` and identify omissions. Even a partial graph must be internally well formed. A referenced but missing prerequisite is an input error, not an invitation to delete the edge. Resolve unknown IDs, duplicates and cycles against source evidence or return the blocker.
4. Follow the parent skill's authorization sequence for `plan-wind-tunnel`. Check the current descriptor and bounds. Do not truncate a large graph or glue disconnected runs into a whole-system claim. If unavailable, preserve the question, referenced edges and missing check as `UNKNOWN`; never imply a run.

## Read and challenge the result

For each scenario separate direct seeds, transitive dependents, unaffected nodes and unknowns. Walk `via` toward a seed, checking each hop against the input and decreasing depth. One shortest witness is not every cause. Check the four groups are disjoint and together account for the declared nodes. On partial coverage, every unreached declared node is unknown, none unaffected. Omitted nodes are outside the count. If the report contradicts these checks, withhold the conclusion and cite the discrepancy.

Translate the most consequential path into an acceptance item, its closure owner, the evidence to refresh and a conditional recommendation. Give counts for the declared scope, not a time estimate or a risk score. To compare alternatives keep the event and acceptance boundary fixed and explain every changed dependency. Do not sum overlapping scenarios as unique impact.

## Worked example, not a run

```json
{
  "graph": {
    "coverage": "complete",
    "nodes": [
      {"id": "rate", "depends_on": []},
      {"id": "quote", "depends_on": ["rate"]},
      {"id": "receipt", "depends_on": ["quote"]},
      {"id": "help", "depends_on": []}
    ]
  },
  "scenarios": [
    {"id": "precision", "seeds": ["rate"]},
    {"id": "copy", "seeds": ["receipt"]}
  ]
}
```

**Decision example.** A precision change reaches three of four nodes: rate directly, quote at depth one, receipt via quote at depth two. Ask the receipt owner to recheck displayed totals against the quote (A2). Help is unaffected **in this model**. A receipt-only copy change does not propagate upstream. With partial coverage, help in the first scenario and all three non-seeds in the second are unknown.

**Counterexample.** A disconnected help node can still share a translation file with receipt. Keep that collision visible. No path means neither permission to dispatch nor proof that previous checks are current. Only the host can establish actual execution, attribution, adoption and currentness.

If the native output bound refuses the result, retry with one scenario at a time against the identical declared graph and baseline. Do not slice away dependencies to fit a budget. If a single scenario still does not fit, keep its impact UNKNOWN and preserve the next decision.
